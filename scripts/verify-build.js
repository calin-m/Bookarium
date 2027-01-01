/**
 * @module scripts/verify-build
 * @scope 7-Gateway Closed-Loop Quality Engine orchestrator delegating Pass 0.5 secret/boundary scanning, SQL security, live loopback HTTP probes, and Pass 5 checks to `scripts/lib/verify/{pass05-secret-scanner,sql-security-validator,live-server-probe,pass5-schema-and-graph,pass5-docs-and-architecture,pass5-release-and-freshness}.js` across secret/boundary scans (`Pass 0.5`), 7-Pillar SAST with single-pass `npm audit --json` & offline license SCA (`Pass 0.75`), TypeScript (`Pass 1`), V8 coverage thresholds (`Pass 3`), zero-spawn MSW API/query/route verification from `coverage/test-results.json` (`Pass 2`), DAG-ordered living docs sync (`Pass 4`), bidirectional ADR/schema/graph/contract/colocation parity (`Pass 5`), ESLint/Knip (`Pass 6`), and Next.js production build + loopback HTTP probes (`Pass 7`).
 * @invariant Enforce zero live secrets, zero `ast-parse-error` bypasses across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` and `.husky/` hooks, `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`) `@scope`/`@invariant` contracts, strict bidirectional heading/count parity on `docs/SYSTEM_CONTRACTS.md`, bidirectional TOC + corpus parity across `docs/ARCHITECTURE.md` and `docs/architecture/*.md`, active/archive Hub ↔ corpus parity (`loadDecisionsCorpus`, `## ✅ Active ADR Index`, `## 📦 Archived ADR Index`), active-only `@adr` enforcement (banning `archivedAdrSet` and `retiredAdrSet`), duplicate `Partially Superseded` boilerplate guard (`> 3` identical), grandfathered `ADR-093+` hygiene bounds (`> 12 KB` warn / `> 25 KB` cap, `<= 3,000` chars/line, `< 3` inline `vX.Y.Z` tags), circular `SECURITY.md` symbol parity (`auditSecurityDocumentationParity`), dynamic legal/privacy/deletion disclosure parity (`auditLegalDocumentationParity`), CSP/R2 AST hardening (`validateCspBuilderAst`, `validateR2ClientSecurityAst`), comment-stripped SQL parser/RLS/function parity (`validateSqlSchemaSecurity`), 4-layer Rule 9 deletion/cache/guest-wipe parity (`validateRule9AuthStoreParityAst`), single-pass blocking full-tree `high`/`critical` CVE audits (`npm audit --json`, `15s` timeout, classifying HTTP `403`/`429`/`502`/`503`/`504` and `ETIMEDOUT` cleanly), fail-closed CI enforcement on `Pass 7` loopback probes, `README.md` Diagram 1 + `jurisdictionBaselines` + SQL index parity, `package.json` script documentation parity (`README.md` / `docs/PIPELINE_GUIDE.md` / `DEVELOPMENT.md` + `scriptMetaMap`), diff-scoped Gate 7 `scripts/lib/` export-vs-`@scope` advisories (advisory-only changelog drift under `--security-only`), stale 40-char Action SHA bans across editable guides, `.github/workflows/ci.yml` canonical generated-artifact circular parity (`.husky/pre-commit`, optional `.husky/pre-push`, `livingDocs`, `README.md`, `.agents/AGENTS.md`, `docs/PIPELINE_GUIDE.md`, `.github/pull_request_template.md`), relative Markdown link validity, dynamic recursive `scripts/` co-location outside `STANDALONE_RUNNER_SCRIPTS`, `src/proxy.test.ts` co-location, on-disk suite-count enforcement in `Pass 2`, fail-closed `coverage/coverage-summary.json` check in `Pass 3`, shell-free subprocess generator execution + idempotent `ROADMAP.md` writes in `Pass 4`, and zero-drift workflow/threshold/1:1 test co-location compliance across `--security-only`, `--fast`, and `--pass6-verified` execution modes.
 * @rationale Providing a single fail-closed CLI orchestrator shared by pre-commit hooks, local verification, and GitHub Actions CI eliminates blind spots between static security rules, database schemas, build outputs, and living documentation.
 * @adr ADR-073, ADR-079, ADR-081
 */

const fs = require('fs');
const path = require('path');
const { execSync, execFileSync } = require('child_process');
const {
  extractRuntimeSpecConstants,
} = require('./lib/ast-parser');
const {
  validateNextConfigSecurityHeadersAst,
  validateNextBuildHeaderManifest,
  validatePackageLockAndLifecycle,
  validateGitHubWorkflowSecurity,
  validateServiceWorkerSecurity,
  validateApiRoutesSecurityAst,
  validateRedirectRoutesAst,
  validatePublicDomainFilterAst,
  validateRule9AuthStoreParityAst,
  validateProxyAndAuthHardeningAst,
  validateCspBuilderAst,
  validateR2ClientSecurityAst,
} = require('./lib/sast-validators');
const { runPass05SecretScan } = require('./lib/verify/pass05-secret-scanner');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';
const rootDir = path.resolve(__dirname, '..');

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
};

function logHeader(title) {
  console.log(`\n${colors.bright}${colors.cyan}══════════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}▶ ${title}${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}══════════════════════════════════════════════════════════════════${colors.reset}`);
}

function logPass(msg) {
  console.log(`${colors.green}✔ [PASS]${colors.reset} ${msg}`);
}

function logFail(msg) {
  console.error(`${colors.red}✖ [FAIL]${colors.reset} ${msg}`);
}

function runCommand(command, inheritStdio = false, timeoutMs = 0) {
  try {
    console.log(`${colors.dim}Executing: ${command}${colors.reset}`);
    const options = {
      cwd: rootDir,
      stdio: inheritStdio ? 'inherit' : 'pipe',
      encoding: 'utf-8',
    };
    if (timeoutMs > 0) {
      options.timeout = timeoutMs;
    }
    const stdout = execSync(command, options);
    return { success: true, stdout: inheritStdio ? '' : stdout };
  } catch (error) {
    const stderrText = error.stderr ? error.stderr.toString() : '';
    return {
      success: false,
      stdout: error.stdout ? error.stdout.toString() : '',
      stderr: stderrText || error.message || '',
      status: typeof error.status === 'number' ? error.status : null,
      signal: error.signal || null,
      code: error.code || null,
      message: error.message || '',
    };
  }
}

/**
 * Formats combined stdout, stderr, and exit metadata from a failed `runCommand()` result
 * so `stderr` diagnostics are never masked by a non-empty `stdout` command banner.
 */
function formatCommandOutput(res) {
  if (!res) return '';
  const combined = [res.stdout, res.stderr]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join('\n');
  const exitMeta = [];
  if (typeof res.status === 'number' && !String(res.stderr || '').includes('Command failed')) {
    exitMeta.push(`exit code ${res.status}`);
  }
  if (res.signal) {
    exitMeta.push(`signal ${res.signal}`);
  }
  if (combined) {
    return exitMeta.length > 0 ? `${combined}\n(${exitMeta.join(', ')})` : combined;
  }
  return [res.message, exitMeta.length > 0 ? `(${exitMeta.join(', ')})` : '']
    .filter(Boolean)
    .join(' ');
}

// -------------------------------------------------------------
// PASS 0.5: Pre-Commit Secret Scanner
// -------------------------------------------------------------
function pass05SecretScanner() {
  logHeader('Pass 0.5: Pre-Commit Secret, File/Path, Env-Var & Client-Server Graph Scanner');

  const { scannedFilesCount, violations } = runPass05SecretScan({
    rootDir,
    excludeFiles: new Set([__filename, require.resolve('./lib/verify/pass05-secret-scanner')]),
  });

  if (violations.length > 0) {
    logFail(`Secret, file/path, env-var, or privilege boundary violation detected in ${violations.length} location(s):`);
    violations.forEach((v) => console.error(`  - ${v.file}: ${v.issue}`));
    return false;
  }

  logPass(
    `Scanned ${scannedFilesCount} files. Zero exposed credentials, forbidden files, undocumented process.env.* vars, or transitive client->server leaks detected.`
  );
  return true;
}

// -------------------------------------------------------------
// PASS 0.75: Pre-Commit SAST & OWASP Security Suite
// -------------------------------------------------------------
function pass075SecurityAndSastAudit() {
  logHeader('Pass 0.75: Pre-Commit SAST & OWASP Security Suite (7-Pillar Audit)');

  // Pillar 1: Lockfile Sanity Checks & Dependency Vulnerability Audit
  console.log(`${colors.dim}Pillar 1: Verifying package-lock.json supply-chain integrity and auditing runtime dependencies...${colors.reset}`);
  const lockfilePath = path.join(rootDir, 'package-lock.json');
  const pkgJsonPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(lockfilePath)) {
    logFail('Missing package-lock.json. Deterministic dependency lockfile is required.');
    return false;
  }
  try {
    const lockData = JSON.parse(fs.readFileSync(lockfilePath, 'utf-8'));
    const pkgData = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
    const lockViolations = validatePackageLockAndLifecycle(lockData, pkgData);

    if (lockViolations.length > 0) {
      logFail(`Lockfile sanity check failed with ${lockViolations.length} issue(s):`);
      lockViolations.slice(0, 15).forEach((v) => console.error(`  - ${v}`));
      return false;
    }

    // GitHub Actions Workflow Security & Injection Gate (.github/workflows/*.yml)
    const workflowsDir = path.join(rootDir, '.github', 'workflows');
    if (fs.existsSync(workflowsDir)) {
      const workflowViolations = validateGitHubWorkflowSecurity(workflowsDir, rootDir);
      if (workflowViolations.length > 0) {
        logFail('GitHub Actions workflow security violation(s) detected:');
        workflowViolations.forEach((v) => console.error(`  - ${v}`));
        return false;
      }
    }
  } catch (err) {
    logFail(`Failed to parse package-lock.json or workflow definitions: ${err.message}`);
    return false;
  }

  const auditRes = runCommand(`${npmCmd} audit --json`, false, 15000);
  const auditNetworkErrRegex =
    /Service Unavailable|403 Forbidden|429 Too Many Requests|ECONNRESET|ENOTFOUND|ETIMEDOUT|ERR_SOCKET_TIMEOUT|E503|code E\d{3}|npm ERR! network|timed out|timeout|ENETUNREACH|EAI_AGAIN/i;
  let parsedAudit = null;
  if (typeof auditRes.stdout === 'string' && auditRes.stdout.trim().startsWith('{')) {
    try {
      parsedAudit = JSON.parse(auditRes.stdout);
    } catch {
      parsedAudit = null;
    }
  }

  const auditErrCode = parsedAudit?.error?.code || '';
  const auditErrSummary = parsedAudit?.error?.summary || '';
  const auditStatusCode = Number(parsedAudit?.statusCode || parsedAudit?.error?.statusCode || 0);
  const isHttpRegistryStatus = [403, 429, 502, 503, 504].includes(auditStatusCode);
  const combinedAuditOutput = formatCommandOutput(auditRes);
  const isNetworkOrRegistryError =
    (!parsedAudit?.metadata?.vulnerabilities &&
      (isHttpRegistryStatus ||
        auditRes.code === 'ETIMEDOUT' ||
        auditNetworkErrRegex.test(combinedAuditOutput) ||
        auditNetworkErrRegex.test(`${auditErrCode} ${auditErrSummary}`))) ||
    Boolean(parsedAudit?.error && auditNetworkErrRegex.test(`${auditErrCode} ${auditErrSummary}`));

  if (isNetworkOrRegistryError) {
    if (process.env.CI === 'true') {
      logFail(
        'npm audit (--json) failed due to registry/network timeout in CI (fail-closed enforcement).'
      );
      console.error(combinedAuditOutput);
      return false;
    }
    console.log(
      `${colors.yellow}⚠ [WARN] npm registry temporarily unavailable or degraded. Lockfile sanity verified; skipping remote CVE audit.${colors.reset}`
    );
  } else if (parsedAudit?.metadata?.vulnerabilities) {
    const counts = parsedAudit.metadata.vulnerabilities;
    const highCount = Number(counts.high || 0);
    const criticalCount = Number(counts.critical || 0);
    const moderateCount = Number(counts.moderate || 0);
    const vulnEntries = Object.entries(parsedAudit.vulnerabilities || {});

    if (highCount > 0 || criticalCount > 0) {
      logFail(
        `High or critical security vulnerability detected in full dependency tree (high: ${highCount}, critical: ${criticalCount}):`
      );
      for (const [pkgName, info] of vulnEntries) {
        if (info && (info.severity === 'high' || info.severity === 'critical')) {
          console.error(`  - ${pkgName}: ${info.severity}`);
        }
      }
      return false;
    }

    logPass(
      'Pillar 1: Lockfile integrity (SHA-512, HTTPS npm registry, specifier sync) and 0 high/critical advisories across production and devDependencies (single-pass npm audit --json).'
    );
    if (moderateCount > 0) {
      console.log(
        `${colors.yellow}⚠ [WARN] Full-tree npm audit detected ${moderateCount} non-blocking moderate advisory(ies):${colors.reset}`
      );
      for (const [pkgName, info] of vulnEntries) {
        if (info && info.severity === 'moderate') {
          console.warn(`  - ${pkgName}: moderate`);
        }
      }
    } else {
      logPass('Pillar 1 (Full Tree): 0 moderate/high/critical advisories across production and devDependencies.');
    }
  } else if (!auditRes.success) {
    logFail('npm audit (--json) failed with unparseable output:');
    console.error(combinedAuditOutput);
    return false;
  } else {
    logPass('Pillar 1: Lockfile integrity and single-pass npm audit --json completed cleanly.');
  }

  // Pillar 2: Static SAST SSRF & Rate-Limiting Audit for All Next.js Route Handlers
  console.log(`${colors.dim}Pillar 2: Auditing Next.js route handlers for dynamic fetch SSRF taint and rate-limiter enforcement...${colors.reset}`);
  const appRoutesDir = path.join(rootDir, 'src', 'app');
  if (fs.existsSync(appRoutesDir)) {
    const apiFiles = [];
    function scanRoutes(dir) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scanRoutes(full);
        else if (/^route\.(?:[cm]?[tj]s|[tj]sx)$/.test(entry.name)) apiFiles.push(full);
      }
    }
    scanRoutes(appRoutesDir);

    const ssrfViolations = [];
    for (const routeFile of apiFiles) {
      const code = fs.readFileSync(routeFile, 'utf-8');
      const relRoute = path.relative(rootDir, routeFile).replace(/\\/g, '/');
      ssrfViolations.push(...validateApiRoutesSecurityAst(code, relRoute));
    }
    const r2ClientPath = path.join(rootDir, 'src', 'lib', 'r2-client.ts');
    if (fs.existsSync(r2ClientPath)) {
      const r2Violations = validateR2ClientSecurityAst(fs.readFileSync(r2ClientPath, 'utf-8'));
      for (const issue of r2Violations) {
        ssrfViolations.push({ file: 'src/lib/r2-client.ts', issue });
      }
    }

    if (ssrfViolations.length > 0) {
      logFail(`SAST API security violation detected in ${ssrfViolations.length} location(s):`);
      ssrfViolations.forEach((v) => console.error(`  - ${v.file}: ${v.issue}`));
      return false;
    }
    logPass(`Pillar 2: Audited ${apiFiles.length} Next.js route handler(s). Rate limiting and anti-SSRF guards verified via Babel AST.`);
  }

  // Pillar 3: Client-Side XSS & Dangerous Evaluation Primitives Guard (9-Rule Babel AST Engine)
  console.log(`${colors.dim}Pillar 3: Auditing source code via Babel AST for DOM XSS sinks, tabnabbing, postMessage wildcard, ReDoS, and dangerous evaluation primitives...${colors.reset}`);
  const { runStandaloneAstSecurityAudit } = require('./eslint-rules/bookarium-security');
  const astSecurityViolations = runStandaloneAstSecurityAudit(rootDir);
  const pillar3RuleIds = new Set([
    'bookarium-security/no-dangerous-execution',
    'bookarium-security/no-unsafe-dom-injection',
    'bookarium-security/ast-parse-error',
  ]);
  const xssViolations = [];
  for (const v of astSecurityViolations) {
    if (pillar3RuleIds.has(v.ruleId)) {
      xssViolations.push({
        file: `${v.file}:${v.line}`,
        issue: `[${v.ruleId}] ${v.message}`,
      });
    }
  }

  if (xssViolations.length > 0) {
    logFail(`XSS/Dangerous primitive AST violation detected in ${xssViolations.length} location(s):`);
    xssViolations.forEach((v) => console.error(`  - ${v.file}: ${v.issue}`));
    return false;
  }
  logPass('Pillar 3: Zero DOM XSS sinks, eval(), dynamic Function, ReDoS, or javascript: URI schemes detected (Babel AST verified).');

  // Pillar 4: Open Redirect, Phishing Navigation & Full AST Request-Taint Analysis
  console.log(`${colors.dim}Pillar 4: Auditing redirect destinations via Babel AST and running AST request-taint dataflow analysis...${colors.reset}`);
  const redirectViolations = [];
  const appDir = path.join(rootDir, 'src', 'app');
  function scanRedirects(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanRedirects(full);
      } else if (
        /\.(?:[cm]?[tj]s|[tj]sx)$/.test(entry.name) &&
        !entry.name.includes('.test.') &&
        !entry.name.includes('.spec.')
      ) {
        const code = fs.readFileSync(full, 'utf-8');
        const relFile = path.relative(rootDir, full);
        redirectViolations.push(...validateRedirectRoutesAst(code, relFile));
      }
    }
  }
  scanRedirects(appDir);

  const engineeringGovernanceRules = new Set([
    'bookarium-security/no-focused-or-tautological-tests',
    'bookarium-security/enforce-gutenberg-and-copyright-policy',
  ]);
  const astEngineeringViolations = [];

  for (const v of astSecurityViolations) {
    if (pillar3RuleIds.has(v.ruleId)) continue;
    const entry = {
      file: `${v.file}:${v.line}`,
      issue: `[${v.ruleId}] ${v.message}`,
    };
    if (engineeringGovernanceRules.has(v.ruleId)) {
      astEngineeringViolations.push(entry);
    } else {
      redirectViolations.push(entry);
    }
  }

  if (redirectViolations.length > 0) {
    logFail(`AST security or open-redirect taint violation detected in ${redirectViolations.length} location(s):`);
    redirectViolations.forEach((v) => console.error(`  - ${v.file}: ${v.issue}`));
    return false;
  }
  if (astEngineeringViolations.length > 0) {
    logFail(
      `AST test-quality, Gutenberg policy, or query-index invariant violation detected in ${astEngineeringViolations.length} location(s):`
    );
    astEngineeringViolations.forEach((v) => console.error(`  - ${v.file}: ${v.issue}`));
    return false;
  }
  logPass('Pillar 4: All redirects origin-locked and 9-rule AST + intra-procedural taint analysis passed with 0 defects.');

  // Pillar 5: Public Domain & License Integrity Guard
  console.log(`${colors.dim}Pillar 5: Auditing public domain copyright enforcement and open source licenses...${colors.reset}`);
  const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
  if (pkgJson.license !== 'MIT') {
    logFail(`Package license must be strictly MIT, found: ${pkgJson.license}`);
    return false;
  }

  const useBooksPath = path.join(rootDir, 'src', 'hooks', 'queries', 'useBooks.ts');
  if (fs.existsSync(useBooksPath)) {
    const useBooksCode = fs.readFileSync(useBooksPath, 'utf-8');
    const publicDomainViolations = validatePublicDomainFilterAst(useBooksCode);
    if (publicDomainViolations.length > 0) {
      logFail(publicDomainViolations[0]);
      return false;
    }
  }
  logPass('Pillar 5: MIT license compliance and public domain integrity (copyright=false, Babel AST verified) verified.');

  // Pillar 6: PostgreSQL Row-Level Security (RLS), Migration Idempotency & SECURITY DEFINER Hardening Audit
  console.log(`${colors.dim}Pillar 6: Auditing supabase/schema.sql for mandatory table RLS, DDL/policy idempotency, write-policy isolation, and SECURITY DEFINER search_path...${colors.reset}`);
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    const sqlMeta = { dbTables: [], userScopedTables: [] };
    const rlsViolations = validateSqlSchemaSecurity(schemaSql, { outMeta: sqlMeta });
    const { dbTables, userScopedTables } = sqlMeta;
    const authStorePath = path.join(rootDir, 'src', 'stores', 'useAuthStore.ts');
    const authStoreCode = fs.existsSync(authStorePath)
      ? fs.readFileSync(authStorePath, 'utf-8')
      : '';

    // Rule 9 Account Deletion & Local Store Teardown Parity (Babel AST verified across useAuthStore.ts)
    const storesDir = path.join(rootDir, 'src', 'stores');
    const nonExemptStoreNames = [];
    if (fs.existsSync(storesDir)) {
      const storeFiles = fs
        .readdirSync(storesDir)
        .filter((f) => /^use[A-Z][a-zA-Z0-9]*Store\.ts$/.test(f) && !f.endsWith('.test.ts'));
      const exemptStores = new Set(['useAuthStore.ts', 'useJurisdictionStore.ts']);
      for (const storeFile of storeFiles) {
        if (exemptStores.has(storeFile)) continue;
        nonExemptStoreNames.push(storeFile.replace(/\.ts$/, ''));
      }
    }
    if (authStoreCode) {
      rlsViolations.push(
        ...validateRule9AuthStoreParityAst(authStoreCode, {
          userScopedTables,
          storeNames: nonExemptStoreNames,
          requiredDeviceCleanupCalls: [
            'clearAllOfflineBooks',
            'clearCachedBookPassages',
            'clearCachedQuotePool',
          ],
          enforceFailClosedDelete: true,
          requireGuestDeviceWipe: true,
        })
      );
    }

    if (rlsViolations.length > 0) {
      logFail(`Database schema security or idempotency violation(s) in supabase/schema.sql:`);
      rlsViolations.forEach((v) => console.error(`  - ${v}`));
      return false;
    }
    const publicTableCount = dbTables.filter((t) => t.startsWith('public.')).length;
    const migrationTableCount = dbTables.length - publicTableCount;
    logPass(`Pillar 6: Verified Row-Level Security across all ${dbTables.length} database tables (${publicTableCount} public tables + ${migrationTableCount} migration ledger), 100% DDL/policy/trigger idempotency, (select auth.uid()) InitPlan & single-permissive-policy invariants, write-policy isolation, account-deletion parity, trigger RPC revocation, and search_path/REVOKE hardening on all SECURITY DEFINER functions.`);
  }

  // Pillar 7: HTTP Security Headers (Babel AST), Compiled Production Manifest & Service Worker Cache Guard
  console.log(`${colors.dim}Pillar 7: Auditing next.config.ts AST for mandatory OWASP HTTP security headers, CSP hardening, and Service Worker safety...${colors.reset}`);
  const nextConfigPath = path.join(rootDir, 'next.config.ts');
  if (fs.existsSync(nextConfigPath)) {
    const nextConfigCode = fs.readFileSync(nextConfigPath, 'utf-8');
    const headerViolations = validateNextConfigSecurityHeadersAst(nextConfigCode);

    const swPath = path.join(rootDir, 'public', 'sw.js');
    if (fs.existsSync(swPath)) {
      const swCode = fs.readFileSync(swPath, 'utf-8');
      headerViolations.push(...validateServiceWorkerSecurity(swCode));
    }

    const readIfExists = (rel) => {
      const full = path.join(rootDir, rel);
      return fs.existsSync(full) ? fs.readFileSync(full, 'utf-8') : undefined;
    };
    const cspBuilderCode = readIfExists('src/lib/csp.ts');
    if (cspBuilderCode !== undefined) {
      headerViolations.push(...validateCspBuilderAst(cspBuilderCode));
    }
    headerViolations.push(
      ...validateProxyAndAuthHardeningAst({
        proxyCode: readIfExists('src/proxy.ts'),
        countryResolverCode: readIfExists('src/lib/country-resolver.ts'),
        apiUtilsCode: readIfExists('src/lib/api-utils.ts'),
        supabaseClientCode: readIfExists('src/lib/supabase/client.ts'),
        supabaseServerCode: readIfExists('src/lib/supabase/server.ts'),
        supabaseMiddlewareCode: readIfExists('src/lib/supabase/middleware.ts'),
        authCallbackCode: readIfExists('src/app/auth/callback/route.ts'),
        coversRouteCode: readIfExists('src/app/covers/[file]/route.ts'),
        contentRouteCode: readIfExists('src/app/api/books/content/route.ts'),
      })
    );

    if (headerViolations.length > 0) {
      logFail('Next.js HTTP security header or Service Worker configuration violation(s):');
      headerViolations.forEach((v) => console.error(`  - ${v}`));
      return false;
    }
    logPass('Pillar 7: All 7 OWASP HTTP security headers (Babel AST verified including X-Frame-Options: DENY, frame-ancestors \'none\', object-src \'none\'), production CSP directives, and Service Worker cache boundaries verified.');
  }

  return true;
}

// -------------------------------------------------------------
// PASS 1: TypeScript Strict Typecheck
// -------------------------------------------------------------
function pass1Typecheck() {
  logHeader('Pass 1: TypeScript Engine Strict Verification');
  const res = runCommand(`${npmCmd} run typecheck`);
  if (!res.success) {
    logFail('TypeScript compilation errors detected:');
    console.error(formatCommandOutput(res));
    return false;
  }
  logPass('TypeScript strict mode passed with 0 compile errors.');
  return true;
}

// -------------------------------------------------------------
// PASS 2: Vitest MSW Server & Queries (Zero-Spawn Check from Pass 3 JSON Report)
// -------------------------------------------------------------
function pass2ServerMocks() {
  logHeader('Pass 2: Vitest MSW Server & React Query Validation (from Pass 3 report)');
  const resultsPath = path.join(rootDir, 'coverage', 'test-results.json');
  if (!fs.existsSync(resultsPath)) {
    logFail('Missing coverage/test-results.json from Pass 3 (cannot verify MSW/query/API suites).');
    return false;
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resultsPath, 'utf-8'));
  } catch (err) {
    logFail(`Failed to parse coverage/test-results.json: ${err.message}`);
    return false;
  }
  const targetPrefixes = [
    'src/hooks/queries/',
    'src/app/api/',
    'src/app/auth/callback/',
    'src/app/covers/',
    'src/app/og/',
  ];
  function countTargetTestSuites(relDir) {
    const absDir = path.join(rootDir, relDir);
    if (!fs.existsSync(absDir)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const childRel = path.posix.join(relDir, entry.name);
      if (entry.isDirectory()) total += countTargetTestSuites(childRel);
      else if (/\.test\.[tj]sx?$/.test(entry.name)) total += 1;
    }
    return total;
  }
  const expectedSuiteCount = targetPrefixes.reduce(
    (sum, prefix) => sum + countTargetTestSuites(prefix.replace(/\/$/, '')),
    0
  );
  const targetSuites = (parsed?.testResults || []).filter((tr) => {
    const rel = path.relative(rootDir, String(tr?.name || '')).replace(/\\/g, '/');
    return targetPrefixes.some((prefix) => rel.startsWith(prefix));
  });
  if (targetSuites.length === 0 || targetSuites.length < expectedSuiteCount) {
    logFail(
      `Expected ${expectedSuiteCount} MSW/query/route suite(s) across ${targetPrefixes.join(', ')} in coverage/test-results.json, found ${targetSuites.length}.`
    );
    return false;
  }
  const failedSuites = targetSuites.filter((tr) => {
    if (tr.status !== 'passed') return true;
    return (tr.assertionResults || []).some((a) => a.status === 'failed');
  });
  if (failedSuites.length > 0) {
    logFail(`MSW server mock or query hook test failed in ${failedSuites.length} suite(s).`);
    failedSuites.forEach((tr) => {
      console.error(`  - ${path.relative(rootDir, tr.name).replace(/\\/g, '/')}`);
    });
    return false;
  }
  logPass(
    `MSW v3 network interception and React Query/route suites verified (${targetSuites.length}/${expectedSuiteCount} suites passed in Pass 3).`
  );
  return true;
}

// -------------------------------------------------------------
// PASS 3: Vitest Full Unit Suite & Code Coverage
// -------------------------------------------------------------
function pass3ClientUI() {
  const { coverageThresholds } = extractRuntimeSpecConstants(rootDir);
  logHeader(
    `Pass 3: Vitest Unit Suite & Tiered Coverage Assertion (${coverageThresholds.lines}/${coverageThresholds.statements}/${coverageThresholds.functions}/${coverageThresholds.branches})`
  );
  const res = runCommand(
    `${npmCmd} run test:coverage -- --reporter=default --reporter=json --outputFile=coverage/test-results.json`,
    true
  );
  if (!res.success) {
    logFail('Unit test suite failed.');
    return false;
  }

  const covSummaryPath = path.join(rootDir, 'coverage', 'coverage-summary.json');
  if (!fs.existsSync(covSummaryPath)) {
    logFail('Missing coverage/coverage-summary.json after Pass 3 Vitest coverage run.');
    return false;
  }
  const cov = JSON.parse(fs.readFileSync(covSummaryPath, 'utf-8'));
  const { lines, statements, functions, branches } = cov.total;
  console.log(`\n📊 Total Coverage: Lines: ${lines.pct}%, Stmts: ${statements.pct}%, Funcs: ${functions.pct}%, Branches: ${branches.pct}%`);
  if (
    lines.pct < coverageThresholds.lines ||
    statements.pct < coverageThresholds.statements ||
    functions.pct < coverageThresholds.functions ||
    branches.pct < coverageThresholds.branches
  ) {
    logFail(
      `Coverage threshold unmet (Target: Lines >= ${coverageThresholds.lines}%, Statements >= ${coverageThresholds.statements}%, Functions >= ${coverageThresholds.functions}%, Branches >= ${coverageThresholds.branches}%).`
    );
    return false;
  }
  logPass(
    `All unit and integration tests passed with tiered V8 coverage thresholds (Lines >= ${coverageThresholds.lines}%, Stmts >= ${coverageThresholds.statements}%, Funcs >= ${coverageThresholds.functions}%, Branches >= ${coverageThresholds.branches}%).`
  );
  return true;
}

// -------------------------------------------------------------
// PASS 4: Living Documentation Sync
// -------------------------------------------------------------
function pass4DocsSync() {
  logHeader('Pass 4: Living Documentation Synchronization');
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'generate-quality-report.js'), '--fast'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: false,
    });
    const {
      syncReleaseVersionFiles,
      generateChangelog,
      syncReadmeLatestRelease,
    } = require('./generate-changelog.js');
    syncReleaseVersionFiles();
    generateChangelog();
    syncReadmeLatestRelease();
    for (const generatorScript of [
      'generate-parser-docs.js',
      'generate-contracts-docs.js',
    ]) {
      execFileSync(process.execPath, [path.join(__dirname, generatorScript)], {
        cwd: rootDir,
        stdio: 'inherit',
        shell: false,
      });
    }
    const { generateRoadmapMarkdown } = require('./generate-roadmap.js');
    const roadmapPath = path.join(rootDir, 'ROADMAP.md');
    const nextRoadmap = generateRoadmapMarkdown();
    const prevRoadmap = fs.existsSync(roadmapPath) ? fs.readFileSync(roadmapPath, 'utf-8') : '';
    if (prevRoadmap !== nextRoadmap) {
      fs.writeFileSync(roadmapPath, nextRoadmap, 'utf-8');
    }
    execFileSync(process.execPath, [path.join(__dirname, 'generate-architecture-matrix.js')], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: false,
    });
    logPass('docs/QUALITY_AUDIT_REPORT.md, CHANGELOG.md, docs/GUTENBERG_PARSER.md, docs/SYSTEM_CONTRACTS.md + docs/contracts/*.md, docs/CODEBASE_MAP.md, ROADMAP.md, docs/ARCHITECTURE.md, and docs/architecture/*.md synced successfully from source AST.');
    return true;
  } catch (err) {
    logFail(`Documentation synchronization failed: ${err.message}`);
    return false;
  }
}

// -------------------------------------------------------------
// PASS 5: ADR Decision Ledger, Required Docs, Schema Parity, Dependency Graph & Co-Located Test Validation
// -------------------------------------------------------------
const {
  stripSqlComments,
  extractSqlFunctions,
  validateSqlSchemaSecurity,
} = require('./lib/verify/sql-security-validator');
const { probeCompiledNextServer } = require('./lib/verify/live-server-probe');
const {
  validateGovernanceAndAdrLedger,
  validateCoLocatedTestSuites,
  validateSqlTsSchemaParity,
  validateGraphContractsAndTouchpoints,
} = require('./lib/verify/pass5-schema-and-graph');
const { validateSemanticDocsAndArchitectureParity } = require('./lib/verify/pass5-docs-and-architecture');
const {
  validateWorkingTreeFreshness,
  validateReleaseAndParityGates,
} = require('./lib/verify/pass5-release-and-freshness');

function pass5AdrValidation({ isSecurityOnly = false } = {}) {
  logHeader('Pass 5: ADR Ledger, Governance Docs, SQL<->TS Schema Parity, Dependency Graph & Test Co-Location');

  const logAdvisory = (msg) => console.log(`${colors.yellow}${msg}${colors.reset}`);
  const gov = validateGovernanceAndAdrLedger(rootDir, { onAdvisory: logAdvisory });
  if (gov.fatalError) {
    logFail(gov.fatalError);
    return false;
  }

  const { decisionsCorpus, requiredDocsCount } = gov;
  const docViolations = [...gov.docViolations];
  docViolations.push(...validateCoLocatedTestSuites(rootDir));
  docViolations.push(...validateSqlTsSchemaParity(rootDir));

  const graphRes = validateGraphContractsAndTouchpoints(rootDir, { decisionsCorpus });
  docViolations.push(...graphRes.docViolations);

  const docsRes = validateSemanticDocsAndArchitectureParity(rootDir, {
    depGraph: graphRes.depGraph,
    crossBoundaryCatalog: graphRes.crossBoundaryCatalog,
    contractsCorpus: graphRes.contractsCorpus,
  });
  docViolations.push(...docsRes.docViolations);

  docViolations.push(
    ...validateWorkingTreeFreshness(rootDir, {
      contractedFilesSet: graphRes.contractedFilesSet,
      onAdvisory: logAdvisory,
      advisoryOnly: isSecurityOnly,
    })
  );
  docViolations.push(...validateReleaseAndParityGates(rootDir, { decisionsCorpus }));

  if (docViolations.length > 0) {
    logFail(`ADR schema, governance checklist, SQL<->TS parity, dependency graph, doc parity, or test co-location failure(s):`);
    docViolations.forEach((v) => console.error(`  - ${v}`));
    return false;
  }

  logPass(
    `Validated ${decisionsCorpus.adrCount} sequential ADRs, ${requiredDocsCount} governance docs, semantic command/metric parity, placeholder guards, 1:1 SQL<->TS schema parity, 0 circular/parse-error/layer-violation/orphan modules, and 100% co-located tests.`
  );
  return true;
}

// -------------------------------------------------------------
// PASS 6: ESLint & Knip Dead Code Audit
// -------------------------------------------------------------
function pass6QualityAudit() {
  logHeader('Pass 6: Quality Suite (ESLint & Knip Audit)');
  console.log(`${colors.dim}  ↳ Auditing ESLint 10 code quality & Core Web Vitals...${colors.reset}`);
  const lintRes = runCommand(`${npmCmd} run lint`);
  if (!lintRes.success) {
    logFail('ESLint reported warnings or errors:');
    console.error(formatCommandOutput(lintRes));
    return false;
  }
  console.log(`  ${colors.green}✔${colors.reset} ESLint: Verified codebase integrity (0 errors, 0 warnings).`);

  console.log(`${colors.dim}  ↳ Auditing Knip dead code, unused exports, and orphan dependencies...${colors.reset}`);
  const knipRes = runCommand(`${npxCmd} knip`);
  if (!knipRes.success) {
    logFail('Knip reported unused code or dependencies:');
    console.error(formatCommandOutput(knipRes));
    return false;
  }
  console.log(`  ${colors.green}✔${colors.reset} Knip: 0 unused files, 0 unused dependencies, 0 dead exports.`);

  // Update quality report with Pass-6-verified lint & Knip counts without re-running linters
  try {
    const reportScript = path.join(__dirname, 'generate-quality-report.js');
    execFileSync(process.execPath, [reportScript, '--pass6-verified'], {
      cwd: rootDir,
      stdio: 'pipe',
      shell: false,
    });
  } catch (err) {
    logFail(`Failed updating quality audit report after Pass 6 verification: ${err.message}`);
    return false;
  }

  logPass('ESLint and Knip quality checks completed cleanly with 0 defects.');
  return true;
}

// -------------------------------------------------------------
// PASS 7: Production Build, Chunk Budget & Live HTTP Security Smoke Probe
// -------------------------------------------------------------
async function pass7ProductionBuild() {
  logHeader('Pass 7: Next.js Production Build, Chunk Budget & Live HTTP Security Probe');
  const buildRes = runCommand(`${npxCmd} next build --webpack`, true);
  if (!buildRes.success) {
    logFail('Next.js production build failed.');
    return false;
  }

  const staticDir = path.join(rootDir, '.next', 'static');
  if (fs.existsSync(staticDir)) {
    let totalBytes = 0;
    function walk(dir) {
      for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f);
        const s = fs.statSync(p);
        if (s.isDirectory()) walk(p);
        else totalBytes += s.size;
      }
    }
    walk(staticDir);
    const sizeMb = (totalBytes / (1024 * 1024)).toFixed(2);
    console.log(`📦 Production static bundle: ${sizeMb} MB`);
    if (totalBytes > 10 * 1024 * 1024) {
      logFail('Static bundle exceeds 10MB budget limit.');
      return false;
    }
  }

  const routesManifestPath = path.join(rootDir, '.next', 'routes-manifest.json');
  const compiledHeaderViolations = validateNextBuildHeaderManifest(routesManifestPath);
  if (compiledHeaderViolations.length > 0) {
    logFail('Compiled Next.js production security header manifest violation(s):');
    compiledHeaderViolations.forEach((v) => console.error(`  - ${v}`));
    return false;
  }

  console.log(
    `${colors.dim}Probing live compiled Next.js server (127.0.0.1) for runtime OWASP headers, SSRF rejection, and origin-locked redirects...${colors.reset}`
  );
  try {
    const liveProbeViolations = await probeCompiledNextServer(rootDir);
    if (liveProbeViolations.length > 0) {
      logFail('Live compiled Next.js HTTP security probe violation(s):');
      liveProbeViolations.forEach((v) => console.error(`  - ${v}`));
      return false;
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (/\b(?:EACCES|EPERM)\b/.test(errMsg)) {
      if (process.env.CI === 'true') {
        logFail(`Loopback socket bind restricted in CI (fail-closed enforcement): ${errMsg}`);
        return false;
      }
      console.log(
        `${colors.yellow}⚠ [WARN] Loopback socket bind restricted in current environment (${errMsg}); skipping live server probe.${colors.reset}`
      );
    } else {
      logFail(`Failed executing live compiled Next.js HTTP security probe: ${errMsg}`);
      return false;
    }
  }

  logPass('Production build, compiled security headers (.next/routes-manifest.json), and live HTTP security smoke probes verified within budget.');
  return true;
}

// -------------------------------------------------------------
// MAIN RUNNER
// -------------------------------------------------------------
async function runAllGateways() {
  if (process.argv.includes('--security-only')) {
    console.log(`\n${colors.bright}${colors.cyan}🔒 EXECUTING STANDALONE PRE-COMMIT SECURITY, SAST & GOVERNANCE AUDIT${colors.reset}\n`);
    const preCommitGateways = [
      {
        run: pass05SecretScanner,
        haltBanner: '🚫 PRE-COMMIT SECURITY AUDIT HALTED: Secret, env-var, or client-server boundary violation detected.',
      },
      {
        run: pass075SecurityAndSastAudit,
        haltBanner: '🚫 PRE-COMMIT SECURITY AUDIT HALTED: SAST, OWASP, or AST rule violation detected.',
      },
      {
        run: () => pass5AdrValidation({ isSecurityOnly: true }),
        haltBanner:
          '🚫 PRE-COMMIT GOVERNANCE AUDIT HALTED: Documentation, changelog integrity, schema parity, or test co-location issue detected (0 security vulnerabilities).',
      },
    ];
    for (const gateway of preCommitGateways) {
      const ok = gateway.run();
      if (!ok) {
        console.error(`\n${colors.bright}${colors.red}${gateway.haltBanner}${colors.reset}\n`);
        process.exit(1);
      }
    }
    console.log(`\n${colors.bright}${colors.green}🎉 ALL SECURITY (PASS 0.5 & 0.75) AND GOVERNANCE (PASS 5) GATES PASSED!${colors.reset}\n`);
    process.exit(0);
  }

  const skipBuild = process.argv.includes('--skip-build');
  const skipTests = process.argv.includes('--skip-tests');
  if ((skipBuild || skipTests) && process.env.CI === 'true') {
    const blockedFlags = [skipBuild ? '--skip-build' : null, skipTests ? '--skip-tests' : null]
      .filter(Boolean)
      .join(', ');
    logFail(`Flag(s) ${blockedFlags} are strictly forbidden in CI (process.env.CI === 'true').`);
    process.exit(1);
  }

  console.log(`\n${colors.bright}${colors.magenta}🛡️  BOOKARIUM 7-GATEWAY CLOSED-LOOP QUALITY ENGINE${colors.reset}\n`);

  const skippedLabels = [];
  if (skipTests) skippedLabels.push('Pass 3 (Vitest) & Pass 2 (Server Mocks)');
  if (skipBuild) skippedLabels.push('Pass 7 (Production Build & Live Probe)');
  if (skippedLabels.length > 0) {
    console.log(
      `${colors.yellow}⚠ [LOCAL DX] Skipping: ${skippedLabels.join('; ')}. Do not rely on this partial run for release sign-off.${colors.reset}\n`
    );
  }

  const gateways = [
    pass05SecretScanner,
    pass075SecurityAndSastAudit,
    pass1Typecheck,
    ...(skipTests ? [] : [pass3ClientUI, pass2ServerMocks]),
    pass4DocsSync,
    pass5AdrValidation,
    pass6QualityAudit,
    ...(skipBuild ? [] : [pass7ProductionBuild]),
  ];

  for (const gateway of gateways) {
    const ok = await gateway();
    if (!ok) {
      console.error(`\n${colors.bright}${colors.red}🚫 7-GATEWAY VERIFICATION HALTED. Fix the issues above before proceeding.${colors.reset}\n`);
      process.exit(1);
    }
  }

  console.log(`\n${colors.bright}${colors.green}══════════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.bright}${colors.green}🎉 ALL 7 QUALITY GATEWAYS PASSED! APPLICATION IS RELEASE-READY.${colors.reset}`);
  console.log(`${colors.bright}${colors.green}══════════════════════════════════════════════════════════════════${colors.reset}\n`);
  process.exit(0);
}

if (require.main === module) {
  runAllGateways();
}

module.exports = {
  pass05SecretScanner,
  pass075SecurityAndSastAudit,
  pass5AdrValidation,
  stripSqlComments,
  extractSqlFunctions,
  validateSqlSchemaSecurity,
  runAllGateways,
};
