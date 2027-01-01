/**
 * @module scripts/lib/verify/sql-security-validator
 * @scope Pure comment-stripped PostgreSQL DDL and security-audit engine exporting `stripSqlComments`, `extractSqlFunctions`, and `validateSqlSchemaSecurity`.
 * @invariant Strip single-line, block, and dollar-quoted SQL comments safely before auditing RLS enablement, DDL/policy/trigger idempotency, InitPlan `(select auth.uid())` predicates, write-policy isolation, `SECURITY DEFINER` `SET search_path = ''`, `REVOKE EXECUTE`, and Rule-9 account-deletion parity with zero I/O or `child_process` usage.
 * @rationale Extracting pure SQL parsing out of `verify-build.js` enables direct unit testing and shrinks the main 7-Gateway runner while preserving all `verify-build.js` exports.
 * @adr ADR-073, ADR-079, ADR-080, ADR-081
 */

function stripSqlComments(sql) {
  if (typeof sql !== 'string') return '';
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-quoted SQL string literal (supports '' escaping)
    if (ch === "'") {
      const start = i;
      i += 1;
      while (i < len) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      out += sql.slice(start, i);
      continue;
    }

    // Double-quoted SQL identifier (supports "" escaping)
    if (ch === '"') {
      const start = i;
      i += 1;
      while (i < len) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      out += sql.slice(start, i);
      continue;
    }

    // Dollar-quoted SQL body / literal ($tag$...$tag$)
    if (ch === '$') {
      const tagMatch = sql.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        const closeIdx = sql.indexOf(tag, i + tag.length);
        if (closeIdx !== -1) {
          out += sql.slice(i, closeIdx + tag.length);
          i = closeIdx + tag.length;
          continue;
        }
      }
    }

    // Single-line `--` comment
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n' && sql[i] !== '\r') {
        i += 1;
      }
      continue;
    }

    // Nested `/* ... */` block comment
    if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      out += ' ';
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function extractSqlFunctions(cleanSql) {
  const functions = [];
  if (typeof cleanSql !== 'string') return functions;
  const fnRegex = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.([a-z0-9_]+)\s*\(/gi;
  let match;

  while ((match = fnRegex.exec(cleanSql)) !== null) {
    const fnName = match[1];
    let i = match.index + match[0].length;
    let parenDepth = 1;
    const len = cleanSql.length;

    while (i < len && parenDepth > 0) {
      const ch = cleanSql[i];
      if (ch === "'") {
        i += 1;
        while (i < len) {
          if (cleanSql[i] === "'" && cleanSql[i + 1] === "'") i += 2;
          else if (cleanSql[i] === "'") {
            i += 1;
            break;
          } else i += 1;
        }
        continue;
      }
      if (ch === '"') {
        i += 1;
        while (i < len) {
          if (cleanSql[i] === '"' && cleanSql[i + 1] === '"') i += 2;
          else if (cleanSql[i] === '"') {
            i += 1;
            break;
          } else i += 1;
        }
        continue;
      }
      if (ch === '(') parenDepth += 1;
      else if (ch === ')') parenDepth -= 1;
      i += 1;
    }

    let attrClause = '';
    while (i < len) {
      const ch = cleanSql[i];
      if (ch === ';') {
        i += 1;
        break;
      }
      if (ch === '$') {
        const tagMatch = cleanSql.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
        if (tagMatch) {
          const tag = tagMatch[0];
          const closeIdx = cleanSql.indexOf(tag, i + tag.length);
          if (closeIdx !== -1) {
            attrClause += ' ';
            i = closeIdx + tag.length;
            continue;
          }
        }
      }
      if (ch === "'") {
        const start = i;
        i += 1;
        while (i < len) {
          if (cleanSql[i] === "'" && cleanSql[i + 1] === "'") i += 2;
          else if (cleanSql[i] === "'") {
            i += 1;
            break;
          } else i += 1;
        }
        // Skip single-quoted SQL function bodies (after `AS`) while preserving attribute clauses (`SET search_path = ''`)
        if (/\bAS\s*$/i.test(attrClause)) {
          attrClause += ' ';
        } else {
          attrClause += cleanSql.slice(start, i);
        }
        continue;
      }
      attrClause += ch;
      i += 1;
    }

    functions.push({
      name: fnName,
      fullStatement: cleanSql.slice(match.index, i),
      attributesClause: attrClause,
    });
  }

  return functions;
}

function validateSqlSchemaSecurity(
  schemaSql,
  { checkProjectInvariants = true, outMeta = null } = {}
) {
  const cleanSql = stripSqlComments(schemaSql);
  const rlsViolations = [];

  const tableMatches = [
    ...cleanSql.matchAll(
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:public|supabase_migrations)\.[a-z0-9_]+)/gi
    ),
  ];
  const dbTables = [...new Set(tableMatches.map((m) => m[1]))];
  if (outMeta) {
    outMeta.dbTables = dbTables;
    outMeta.userScopedTables = [];
  }

  for (const tableName of dbTables) {
    const escapedTable = tableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rlsRegex = new RegExp(
      `ALTER\\s+TABLE\\s+${escapedTable}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
      'i'
    );
    if (!rlsRegex.test(cleanSql)) {
      rlsViolations.push(`Table "${tableName}" is missing ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`);
    }
  }

  const nonIdempotentTableMatches = [
    ...cleanSql.matchAll(/CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)([a-z0-9_.]+)/gi),
  ];
  for (const m of nonIdempotentTableMatches) {
    rlsViolations.push(
      `Non-idempotent CREATE TABLE "${m[1]}" in supabase/schema.sql (must use CREATE TABLE IF NOT EXISTS).`
    );
  }

  const nonIdempotentIndexMatches = [
    ...cleanSql.matchAll(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS\b)([a-z0-9_]+)/gi),
  ];
  for (const m of nonIdempotentIndexMatches) {
    rlsViolations.push(
      `Non-idempotent CREATE INDEX "${m[1]}" in supabase/schema.sql (must use IF NOT EXISTS).`
    );
  }

  const createPolicyMatches = [
    ...cleanSql.matchAll(
      /CREATE\s+POLICY\s+"([^"]+)"\s+ON\s+public\.([a-z0-9_]+)([\s\S]*?);/gi
    ),
  ];
  const policyRoleCmdMap = new Map();
  for (const m of createPolicyMatches) {
    const policyName = m[1];
    const tblName = m[2];
    const policyClause = m[3] || '';
    const escapedPolicy = policyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dropPolicyRegex = new RegExp(
      `DROP\\s+POLICY\\s+IF\\s+EXISTS\\s+"${escapedPolicy}"\\s+ON\\s+public\\.${tblName}\\s*;`,
      'i'
    );
    if (!dropPolicyRegex.test(cleanSql)) {
      rlsViolations.push(
        `Policy "${policyName}" on public.${tblName} is missing preceding DROP POLICY IF EXISTS "${policyName}" ON public.${tblName};`
      );
    }

    if (/(?<!\(\s*select\s+)\b(?:auth\.[a-z0-9_]+|current_setting)\s*\(/i.test(policyClause)) {
      rlsViolations.push(
        `RLS Policy "${policyName}" on public.${tblName} invokes bare auth.<fn>() or current_setting() without an InitPlan scalar subquery wrapper — use "(select auth.uid())" (Supabase 0003_auth_rls_initplan).`
      );
    }

    const forMatch = policyClause.match(/\bFOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\b/i);
    const rawCmd = forMatch ? forMatch[1].toUpperCase() : 'ALL';
    const headerBeforeExpr = policyClause.split(/\b(?:USING|WITH\s+CHECK)\b/i)[0] || '';
    const toMatch = headerBeforeExpr.match(/\bTO\s+([a-z0-9_,\s]+)$/i);
    const rawRoles = toMatch
      ? toMatch[1]
          .split(',')
          .map((r) => r.trim().toLowerCase())
          .filter(Boolean)
      : ['public'];

    if (
      rawCmd !== 'SELECT' &&
      /(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/i.test(policyClause) &&
      !(rawRoles.length === 1 && rawRoles[0] === 'service_role')
    ) {
      rlsViolations.push(
        `Permissive write RLS policy "${policyName}" on public.${tblName} (${rawCmd}) uses unrestricted (true) without exclusive TO service_role.`
      );
    }

    if (!/\bAS\s+RESTRICTIVE\b/i.test(policyClause)) {
      const commands =
        rawCmd === 'ALL' ? ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] : [rawCmd];
      const clientRoles = new Set();
      for (const r of rawRoles) {
        if (r === 'public') {
          clientRoles.add('anon');
          clientRoles.add('authenticated');
        } else if (r === 'anon' || r === 'authenticated') {
          clientRoles.add(r);
        }
      }

      for (const role of clientRoles) {
        for (const cmd of commands) {
          const key = `${tblName}:${role}:${cmd}`;
          const existing = policyRoleCmdMap.get(key);
          if (existing && existing !== policyName) {
            rlsViolations.push(
              `Multiple permissive RLS policies on public.${tblName} for role "${role}" and action "${cmd}": "${existing}" and "${policyName}" (Supabase 0006_multiple_permissive_policies).`
            );
          } else {
            policyRoleCmdMap.set(key, policyName);
          }
        }
      }
    }
  }

  const createTriggerMatches = [...cleanSql.matchAll(/CREATE\s+TRIGGER\s+([a-z0-9_]+)/gi)];
  for (const m of createTriggerMatches) {
    const trigName = m[1];
    const dropTriggerRegex = new RegExp(`DROP\\s+TRIGGER\\s+IF\\s+EXISTS\\s+${trigName}\\b`, 'i');
    if (!dropTriggerRegex.test(cleanSql)) {
      rlsViolations.push(
        `Trigger "${trigName}" in supabase/schema.sql is missing preceding DROP TRIGGER IF EXISTS ${trigName}.`
      );
    }
  }

  const fnEntries = extractSqlFunctions(cleanSql);
  for (const fnEntry of fnEntries) {
    const fnName = fnEntry.name;
    const attrBlock = fnEntry.attributesClause;
    const isSecurityDefiner = /\bSECURITY\s+DEFINER\b/i.test(attrBlock);
    const isTriggerFunction = /\bRETURNS\s+TRIGGER\b/i.test(attrBlock);

    if (isSecurityDefiner && !/\bSET\s+search_path\s*=\s*''/i.test(attrBlock)) {
      rlsViolations.push(
        `SECURITY DEFINER function "public.${fnName}" must explicitly set "SET search_path = ''".`
      );
    }

    if (isSecurityDefiner || isTriggerFunction) {
      const escapedFn = fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const revokeRegex = new RegExp(
        `REVOKE\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${escapedFn}\\s*\\([^)]*\\)\\s+FROM\\s+([^;]+);`,
        'gi'
      );
      const revokedRoles = new Set();
      let revMatch;
      while ((revMatch = revokeRegex.exec(cleanSql)) !== null) {
        for (const role of revMatch[1].split(',')) {
          const cleanedRole = role.trim().toLowerCase();
          if (cleanedRole) revokedRoles.add(cleanedRole);
        }
      }

      if (isTriggerFunction) {
        for (const requiredRole of ['public', 'anon', 'authenticated']) {
          if (!revokedRoles.has(requiredRole)) {
            rlsViolations.push(
              `Trigger function "public.${fnName}()" must explicitly REVOKE EXECUTE FROM ${requiredRole === 'public' ? 'PUBLIC' : requiredRole} so it is never exposed via PostgREST RPC.`
            );
          }
        }
      } else if (isSecurityDefiner) {
        const publicAnonReadOnlyRpcs = new Set([
          'get_public_reading_habits',
          'get_public_profile_by_username',
          'get_public_scholar_directory',
        ]);
        const requiredRevokeRoles = publicAnonReadOnlyRpcs.has(fnName)
          ? ['public']
          : ['public', 'anon'];
        for (const requiredRole of requiredRevokeRoles) {
          if (!revokedRoles.has(requiredRole)) {
            rlsViolations.push(
              `SECURITY DEFINER function "public.${fnName}" must explicitly REVOKE EXECUTE FROM ${requiredRole === 'public' ? 'PUBLIC' : requiredRole}.`
            );
          }
        }
      }
    }
  }

  const deleteFnEntry = fnEntries.find((f) => f.name === 'delete_current_user');
  const deleteUserFnBody = deleteFnEntry ? deleteFnEntry.fullStatement : '';
  const tableDefRegex =
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.([a-z0-9_]+)\s*\(([\s\S]*?)\r?\n\);/gi;
  let tblDefMatch;
  while ((tblDefMatch = tableDefRegex.exec(cleanSql)) !== null) {
    const tblName = tblDefMatch[1];
    const tblBody = tblDefMatch[2];
    const userFkMatches = [...tblBody.matchAll(/REFERENCES\s+auth\.users\s*\(\s*id\s*\)([^\r\n,]*)/gi)];
    if (userFkMatches.length > 0) {
      if (outMeta) {
        outMeta.userScopedTables.push(tblName);
      }
      for (const fkMatch of userFkMatches) {
        if (!/ON\s+DELETE\s+CASCADE/i.test(fkMatch[1] || '')) {
          rlsViolations.push(
            `Rule 9 Account Deletion Parity: Foreign key to auth.users(id) in "public.${tblName}" must specify ON DELETE CASCADE.`
          );
        }
      }
      if (checkProjectInvariants || deleteUserFnBody) {
        const rpcDeleteRegex = new RegExp(`DELETE\\s+FROM\\s+public\\.${tblName}\\b`, 'i');
        if (!rpcDeleteRegex.test(deleteUserFnBody)) {
          rlsViolations.push(
            `Rule 9 Account Deletion Parity: User-scoped table "public.${tblName}" is missing explicit DELETE FROM public.${tblName} in public.delete_current_user() (supabase/schema.sql).`
          );
        }
      }
    }
  }

  if (checkProjectInvariants) {
    if (!cleanSql.includes('public.enforce_fellowship_update_guard')) {
      rlsViolations.push(
        'Missing trigger function public.enforce_fellowship_update_guard() in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('trg_reader_circles_update_guard')) {
      rlsViolations.push(
        'Missing trigger trg_reader_circles_update_guard on public.reader_circles in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('trg_symposium_sessions_update_guard')) {
      rlsViolations.push(
        'Missing trigger trg_symposium_sessions_update_guard on public.symposium_sessions in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('public.cascade_delete_symposium_on_circle_removal')) {
      rlsViolations.push(
        'Missing trigger function public.cascade_delete_symposium_on_circle_removal() in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('trg_reader_circles_cascade_symposiums')) {
      rlsViolations.push(
        'Missing trigger trg_reader_circles_cascade_symposiums on public.reader_circles in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('public.enforce_profile_immutability')) {
      rlsViolations.push(
        'Missing trigger function public.enforce_profile_immutability() in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('trg_profiles_immutability_guard')) {
      rlsViolations.push(
        'Missing trigger trg_profiles_immutability_guard on public.profiles in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('public.enforce_user_row_quota')) {
      rlsViolations.push(
        'Missing trigger function public.enforce_user_row_quota() in supabase/schema.sql.'
      );
    }
    const mandatoryQuotaTriggers = [
      'trg_bookshelves_row_quota',
      'trg_bookshelf_items_row_quota',
      'trg_user_favorites_row_quota',
      'trg_user_annotations_row_quota',
      'trg_user_accolades_row_quota',
      'trg_reading_progress_row_quota',
      'trg_user_book_curation_row_quota',
      'trg_reader_circles_row_quota',
      'trg_symposium_sessions_row_quota',
      'trg_reader_circles_invite_rate_limit',
      'trg_symposium_sessions_invite_rate_limit',
      'trg_symposium_sessions_decline_cooldown',
      'trg_user_accolades_pinned_limit',
      'trg_bookshelves_immutability_guard',
    ];
    for (const triggerName of mandatoryQuotaTriggers) {
      if (!cleanSql.includes(triggerName)) {
        rlsViolations.push(
          `Missing per-user storage quota or rate-limit trigger "${triggerName}" in supabase/schema.sql.`
        );
      }
    }
    if (!cleanSql.includes('public.enforce_bookshelf_immutability')) {
      rlsViolations.push(
        'Missing bookshelf immutability guard function public.enforce_bookshelf_immutability() in supabase/schema.sql.'
      );
    }
    const mandatoryCeilingConstraints = [
      'chk_profiles_bio_length',
      'chk_profiles_bio_book_id_positive',
      'chk_profiles_bio_book_title_length',
      'chk_profiles_bio_book_author_length',
      'chk_profiles_preferences_bound',
      'chk_profiles_username_format',
      'chk_user_accolades_metadata_bound',
      'chk_user_accolades_id_length',
      'chk_reading_progress_bounds',
      'chk_symposium_sessions_title_length',
      'chk_symposium_sessions_chapter_bounds',
      'chk_user_annotations_note_length',
      'chk_user_annotations_selected_text_length',
      'chk_user_annotations_position_bounds',
      'chk_user_reading_habits_active_dates_bound',
      'chk_user_reading_habits_bounds',
    ];
    for (const constraint of mandatoryCeilingConstraints) {
      if (!cleanSql.includes(constraint)) {
        rlsViolations.push(
          `Missing payload/array ceiling constraint "${constraint}" in supabase/schema.sql.`
        );
      }
    }
    if (!/array_ndims\s*\(\s*active_dates\s*\)/i.test(cleanSql) || !/cardinality\s*\(\s*active_dates\s*\)/i.test(cleanSql)) {
      rlsViolations.push(
        'chk_user_reading_habits_active_dates_bound must enforce array_ndims(active_dates) <= 1 AND cardinality(active_dates) <= 5000 (H-3 2D array DoS guard).'
      );
    }
    if (!cleanSql.includes('public.request_account_deletion_challenge') || !/deletion_requested_at/i.test(deleteUserFnBody)) {
      rlsViolations.push(
        'Account deletion must enforce server-side request_account_deletion_challenge() and deletion_requested_at binding inside public.delete_current_user() (M-7).'
      );
    }
    if (!cleanSql.includes('public.cancel_account_deletion_challenge')) {
      rlsViolations.push(
        'Missing server-side deletion cancellation RPC public.cancel_account_deletion_challenge() in supabase/schema.sql.'
      );
    }
    if (!cleanSql.includes('public.get_public_profile_by_username')) {
      rlsViolations.push(
        'Missing indexed public profile lookup RPC public.get_public_profile_by_username(TEXT) in supabase/schema.sql (M-11).'
      );
    }
    const quotaTriggerTables = [
      ['trg_bookshelves_row_quota', 'bookshelves'],
      ['trg_bookshelf_items_row_quota', 'bookshelf_items'],
      ['trg_user_favorites_row_quota', 'user_favorites'],
      ['trg_user_annotations_row_quota', 'user_annotations'],
      ['trg_user_accolades_row_quota', 'user_accolades'],
      ['trg_reading_progress_row_quota', 'reading_progress'],
      ['trg_user_book_curation_row_quota', 'user_book_curation'],
      ['trg_reader_circles_row_quota', 'reader_circles'],
      ['trg_symposium_sessions_row_quota', 'symposium_sessions'],
    ];
    for (const [triggerName, tableName] of quotaTriggerTables) {
      const statementTriggerRe = new RegExp(
        `CREATE\\s+TRIGGER\\s+${triggerName}\\s+AFTER\\s+INSERT\\s+ON\\s+public\\.${tableName}\\s+REFERENCING\\s+NEW\\s+TABLE\\s+AS\\s+inserted_rows\\s+FOR\\s+EACH\\s+STATEMENT\\b`,
        'i'
      );
      if (!statementTriggerRe.test(cleanSql)) {
        rlsViolations.push(
          `Quota trigger "${triggerName}" on public.${tableName} must fire AFTER INSERT REFERENCING NEW TABLE AS inserted_rows FOR EACH STATEMENT (O(N) transition-table enforcement without O(N^2) FOR EACH ROW overhead).`
        );
      }
    }
    if (!/IF\s+v_current_count\s*>\s*v_max_rows\s+THEN/i.test(cleanSql)) {
      rlsViolations.push(
        'enforce_user_row_quota() must enforce strict v_current_count > v_max_rows under AFTER INSERT triggers.'
      );
    }
  }

  return rlsViolations;
}

module.exports = {
  stripSqlComments,
  extractSqlFunctions,
  validateSqlSchemaSecurity,
};
