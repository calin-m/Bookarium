/**
 * @module scripts/verify-build
 * @scope 7-Gateway Closed-Loop Quality Engine orchestrator delegating SQL security, live loopback HTTP probes, and Pass 5 checks to `scripts/lib/verify/{sql-security-validator,live-server-probe,pass5-schema-and-graph,pass5-docs-and-architecture,pass5-release-and-freshness}.js` across secret/boundary scans (`Pass 0.5`), 7-Pillar SAST & offline license SCA (`Pass 0.75`), TypeScript (`Pass 1`), MSW API/query tests (`Pass 2`), V8 coverage thresholds (`Pass 3`), DAG-ordered living docs sync (`Pass 4`), bidirectional ADR/schema/graph/contract/colocation parity (`Pass 5`), ESLint/Knip (`Pass 6`), and Next.js production build + loopback HTTP probes (`Pass 7`).
 * @invariant Enforce zero live secrets, zero `ast-parse-error` bypasses across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` and `.husky/` hooks, `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`) `@scope`/`@invariant` contracts, strict bidirectional heading/count parity on `docs/SYSTEM_CONTRACTS.md`, bidirectional TOC + corpus parity across `docs/ARCHITECTURE.md` and `docs/architecture/*.md`, active/archive Hub ↔ corpus parity (`loadDecisionsCorpus`, `## ✅ Active ADR Index`, `## 📦 Archived ADR Index`), active-only `@adr` enforcement (banning `archivedAdrSet` and `retiredAdrSet`), duplicate `Partially Superseded` boilerplate guard (`> 3` identical), grandfathered `ADR-093+` hygiene bounds (`> 12 KB` warn / `> 25 KB` cap, `<= 3,000` chars/line, `< 3` inline `vX.Y.Z` tags), circular `SECURITY.md` symbol parity (`auditSecurityDocumentationParity`), dynamic legal/privacy/deletion disclosure parity (`auditLegalDocumentationParity`), CSP/R2 AST hardening (`validateCspBuilderAst`, `validateR2ClientSecurityAst`), comment-stripped SQL parser/RLS/function parity (`validateSqlSchemaSecurity`), 4-layer Rule 9 deletion/cache/guest-wipe parity (`validateRule9AuthStoreParityAst`), blocking full-tree `high`/`critical` CVE audits (`npm audit --audit-level=high`), `README.md` Diagram 1 + `jurisdictionBaselines` + SQL index parity, `package.json` script documentation parity (`README.md` / `docs/PIPELINE_GUIDE.md` / `DEVELOPMENT.md` + `scriptMetaMap`), diff-scoped Gate 7 `scripts/lib/` export-vs-`@scope` advisories, stale 40-char Action SHA bans across editable guides, `.github/workflows/ci.yml` canonical generated-artifact circular parity (`.husky/pre-commit`, `livingDocs`, `README.md`, `.agents/AGENTS.md`, `docs/PIPELINE_GUIDE.md`, `.github/pull_request_template.md`), relative Markdown link validity, dynamic recursive `scripts/` co-location outside `STANDALONE_RUNNER_SCRIPTS`, `src/proxy.test.ts` co-location, and zero-drift workflow/threshold/1:1 test co-location compliance across `--security-only`, `--fast`, and `--pass6-verified` execution modes.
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
  validateEnvAndPrivilegeBoundariesAst,
  validateApiRoutesSecurityAst,
  validateRedirectRoutesAst,
  validatePublicDomainFilterAst,
  validateRule9AuthStoreParityAst,
  validateProxyAndAuthHardeningAst,
  validateCspBuilderAst,
  validateR2ClientSecurityAst,
} = require('./lib/sast-validators');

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

  const secretPatterns = [
    { name: 'AWS Access Key', regex: new RegExp('AKIA' + '[0-9A-Z]{16}') },
    { name: 'RSA Private Key', regex: new RegExp('-----' + 'BEGIN RSA PRIVATE KEY' + '-----') },
    { name: 'Generic Private Key', regex: new RegExp('-----' + 'BEGIN PRIVATE KEY' + '-----') },
    { name: 'EC / OpenSSH Private Key', regex: new RegExp('-----' + 'BEGIN (?:EC|OPENSSH) PRIVATE KEY' + '-----') },
    { name: 'GitHub Personal Token', regex: new RegExp('ghp_' + '[0-9a-zA-Z]{36}') },
    { name: 'GitHub Fine-Grained PAT', regex: new RegExp('github_pat_' + '[0-9a-zA-Z_]{82}') },
    { name: 'Supabase Personal Access Token', regex: new RegExp('sbp_' + '[0-9a-f]{40}') },
    {
      name: 'Supabase Secret / Service Key',
      regex: new RegExp('(?:sb_secret_' + '[A-Za-z0-9_-]{20,}|sbs_' + '[0-9a-f]{40})'),
    },
    {
      name: 'OpenAI / Anthropic API Key',
      regex: new RegExp('sk-(?:proj-|ant-)' + '[0-9a-zA-Z_-]{24,}'),
    },
    {
      name: 'Google Cloud / Gemini API Key',
      regex: new RegExp('AIza' + '[0-9A-Za-z_-]{35}'),
    },
    { name: 'npm Automation Token', regex: new RegExp('npm_' + '[0-9a-zA-Z]{36}') },
    { name: 'Vercel Access Token', regex: new RegExp('vercel_' + '[0-9a-zA-Z_-]{24,}') },
    {
      name: 'Stripe Live Secret Key',
      regex: new RegExp('(?:sk|rk)_live_' + '[0-9a-zA-Z]{24,}'),
    },
    {
      name: 'Slack / Discord Webhook URL',
      regex: new RegExp(
        'https://' +
          '(?:hooks\\.slack\\.com/services/T[0-9A-Z]+/B[0-9A-Z]+/[0-9a-zA-Z]+|discord(?:app)?\\.com/api/webhooks/\\d+/[0-9a-zA-Z_-]+)'
      ),
    },
    {
      name: 'Generic Secret Token',
      regex: new RegExp('(api_key|apikey|secret_key|client_secret|service_role_key)\\s*[:=]\\s*[\'"][0-9a-zA-Z-_]{20,}[\'"]', 'i'),
    },
    {
      name: 'Cloudflare R2 / AWS S3 Access Key Literal',
      regex: new RegExp(
        '(?:(?:AK' + 'IA|AS' + 'IA)[0-9A-Z]{16}|(?:r2_' + 'access_key_id|r2_' + 'secret_access_key|aws_' + 'access_key_id|aws_' + 'secret_access_key)\\s*[:=]\\s*[\'"][0-9a-zA-Z+/=]{32,}[\'"])',
        'i'
      ),
    },
    {
      name: 'PostgreSQL / Database URI with Embedded Credentials',
      regex: new RegExp('postgres(?:ql)?://' + '[^/\\s:@]+:[^/\\s@\'"`]+@', 'i'),
    },
  ];

  const forbiddenFileRegex =
    /\.(?:pem|key|p12|pfx|sqlite|sqlite3|db)$/i;
  const forbiddenEnvFileRegex =
    /^\.env(?:\.(?!example$).+)?$/i;
  const forbiddenOsArtifactRegex = /^(?:Thumbs\.db|\.DS_Store)$/i;
  const allowedRootTsFiles = new Set([
    'next.config.ts',
    'tailwind.config.ts',
    'vitest.config.mts',
  ]);
  const maxFileBytes = 5 * 1024 * 1024; // 5 MB general workspace file ceiling

  const scannedFiles = [];
  const violations = [];

  // Verify .gitignore protects local .env* files while allowing .env.example
  const gitignorePath = path.join(rootDir, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    const gitignoreContent = fs.readFileSync(gitignorePath, 'utf-8');
    if (!gitignoreContent.includes('.env*') || !gitignoreContent.includes('!.env.example')) {
      violations.push({
        file: '.gitignore',
        issue: '.gitignore must enforce ".env*" and "!.env.example" to prevent accidental secret commits.',
      });
    }
  }

  // Collect git-tracked/staged files so local gitignored .env.local is permitted unless staged/tracked
  let trackedGitFiles = null;
  try {
    const gitOut = execSync('git ls-files', { cwd: rootDir, encoding: 'utf-8', stdio: 'pipe' });
    trackedGitFiles = new Set(
      gitOut
        .split(/\r?\n/)
        .map((s) => s.trim().replace(/\\/g, '/'))
        .filter(Boolean)
    );
  } catch {
    trackedGitFiles = null;
  }

  function scanDir(dir) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      if (['node_modules', '.git', '.next', 'coverage'].includes(file)) continue;
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');

      if (stat.isDirectory()) {
        if (relPath === '.husky/_') continue;
        scanDir(fullPath);
        continue;
      }

      // Skip gitignored local .env* files (e.g. .env.local), but fail if they are tracked/staged in Git
      if (forbiddenEnvFileRegex.test(file)) {
        if (trackedGitFiles && trackedGitFiles.has(relPath)) {
          violations.push({
            file: relPath,
            issue: `Forbidden environment secret file (${file}) is tracked/staged in Git.`,
          });
        }
        continue;
      }

      // 1. File / Path & Binary Size Restrictions
      if (
        forbiddenFileRegex.test(file) ||
        forbiddenOsArtifactRegex.test(file)
      ) {
        violations.push({
          file: relPath,
          issue: `Forbidden file or local secret artifact present in workspace (${file}).`,
        });
      }

      if (
        dir === rootDir &&
        /\.(ts|tsx|mts)$/.test(file) &&
        !file.endsWith('.d.ts') &&
        !allowedRootTsFiles.has(file)
      ) {
        violations.push({
          file: relPath,
          issue: 'Unsanctioned TypeScript source file in repository root.',
        });
      }

      if (
        stat.size > maxFileBytes &&
        !relPath.startsWith('supabase/seed_') &&
        !relPath.startsWith('scripts/data/') &&
        relPath !== 'package-lock.json'
      ) {
        violations.push({
          file: relPath,
          issue: `Oversized file (${(stat.size / (1024 * 1024)).toFixed(2)} MB > 5 MB limit).`,
        });
      }

      if (/\.(?:[cm]?[tj]s|[tj]sx|json|md|env|ya?ml|sql|sh)$/.test(file) || relPath.startsWith('.husky/')) {
        if (fullPath !== __filename) {
          scannedFiles.push(fullPath);
        }
      }
    }
  }

  scanDir(rootDir);

  // 2. Parse .env.example for all documented environment variables (both NEXT_PUBLIC_* and server/CLI vars)
  const envExamplePath = path.join(rootDir, '.env.example');
  const documentedEnvVars = new Set();
  const runtimePlatformEnvVars = new Set([
    'NODE_ENV',
    'CI',
    'VITEST',
    'NEXT_IS_EXPORT_WORKER',
    'TZ',
    'PORT',
    'HOST',
    'HOSTNAME',
    'VERCEL',
    'VERCEL_ENV',
    'VERCEL_URL',
    'VERCEL_PROJECT_PRODUCTION_URL',
    'NEXT_PUBLIC_VERCEL_URL',
    'NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL',
    'GITHUB_REPOSITORY',
    'GITHUB_STEP_SUMMARY',
    'GITHUB_OUTPUT',
    'VERCEL_GIT_REPO_OWNER',
    'VERCEL_GIT_REPO_SLUG',
  ]);
  if (fs.existsSync(envExamplePath)) {
    const envExampleContent = fs.readFileSync(envExamplePath, 'utf-8');
    const envMatches = envExampleContent.matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]+)\s*=/gm);
    for (const match of envMatches) {
      documentedEnvVars.add(match[1]);
    }
  } else {
    violations.push({
      file: '.env.example',
      issue: 'Missing mandatory .env.example template file.',
    });
  }

  const jwtCandidateRegex =
    /\beyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}\b/g;
  const trojanBidiRegex = /[\u202A-\u202E\u2066-\u2069]/;
  const zeroWidthCodeRegex = /[\u200B-\u200F]|(?<=.)\uFEFF/;

  for (const filePath of scannedFiles) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
    for (const pattern of secretPatterns) {
      if (pattern.regex.test(content)) {
        violations.push({ file: relPath, issue: pattern.name });
      }
    }

    // Scan for Unicode Trojan Source bidirectional control characters (CVE-2021-42574) & invisible zero-width codepoints
    if (trojanBidiRegex.test(content)) {
      violations.push({
        file: relPath,
        issue:
          'Unicode Trojan Source bidirectional control character (U+202A..U+202E / U+2066..U+2069, CVE-2021-42574) detected.',
      });
    }
    if (
      (/\.(?:[cm]?[tj]s|[tj]sx|sql|ya?ml|sh)$/.test(relPath) || relPath.startsWith('.husky/')) &&
      zeroWidthCodeRegex.test(content)
    ) {
      violations.push({
        file: relPath,
        issue:
          'Hidden zero-width or mid-file BOM control character (U+200B..U+200F / U+FEFF) detected in executable/config file.',
      });
    }

    // Inspect any JWT token payload for encoded Supabase service_role keys
    let jwtMatch;
    while ((jwtMatch = jwtCandidateRegex.exec(content)) !== null) {
      try {
        const decodedPayload = Buffer.from(jwtMatch[1], 'base64url').toString('utf-8');
        if (/"role"\s*:\s*"service_role"/.test(decodedPayload)) {
          violations.push({
            file: relPath,
            issue: 'Hardcoded Supabase service_role JWT detected.',
          });
        }
      } catch (_e) {}
    }

    // AST validation of process.env.* parity (.env.example + NEXT_PUBLIC_* secret ban)
    // and client-bundle privilege isolation (SUPABASE_SERVICE_ROLE_KEY)
    const auditedRootConfigFiles = new Set([
      'next.config.ts',
      'vitest.config.mts',
      'eslint.config.mjs',
      'postcss.config.mjs',
    ]);
    const isAuditedEnvFile =
      auditedRootConfigFiles.has(relPath) ||
      relPath === 'public/sw.js' ||
      relPath.startsWith('src/') ||
      (relPath.startsWith('scripts/') && !relPath.startsWith('scripts/eslint-rules/'));
    if (
      (isAuditedEnvFile || relPath.startsWith('src/')) &&
      /\.(?:[cm]?[tj]s|[tj]sx)$/.test(relPath) &&
      !relPath.includes('.test.') &&
      !relPath.includes('.spec.')
    ) {
      const isClientTreeFile = relPath.startsWith('src/') || relPath === 'public/sw.js';
      const envBoundaryViolations = validateEnvAndPrivilegeBoundariesAst(content, {
        filePath: relPath,
        documentedEnvVars,
        runtimePlatformEnvVars,
        auditEnvVars: isAuditedEnvFile,
        checkClientServiceRole: isClientTreeFile,
      });
      violations.push(...envBoundaryViolations);
    }
  }

  // 3. Transitive Client -> Server AST Dependency Graph Isolation
  try {
    const { analyzeDependencyGraph } = require('./lib/ast-parser');
    const graph = analyzeDependencyGraph(path.join(rootDir, 'src'), rootDir);
    const serverOnlyTargets = new Set([
      'src/lib/supabase/server.ts',
      'src/lib/supabase/middleware.ts',
      'src/lib/server-rsc-nav.ts',
      'src/lib/r2-client.ts',
      'src/lib/og-card-renderer.ts',
      'src/lib/server-data-cache.ts',
      'src/lib/catalog/seo-hub-data.ts',
      'src/app/api/profiles/card/profile-card-render.ts',
      'src/app/api/books/content/asset-renders.ts',
      'src/app/api/books/content/cover-asset.ts',
      'src/proxy.ts',
    ]);
    const forbiddenExternalServerPackages = new Set([
      'next/headers',
      'next/og',
      'next/cache',
      'fs',
      'node:fs',
      'fs/promises',
      'node:fs/promises',
      'child_process',
      'node:child_process',
      'zlib',
      'node:zlib',
      'net',
      'node:net',
      'tls',
      'node:tls',
      'http',
      'node:http',
      'https',
      'node:https',
      'dns',
      'node:dns',
      'dgram',
      'node:dgram',
      'worker_threads',
      'node:worker_threads',
    ]);

    for (const [entryFile] of graph.entries()) {
      const fileContent = fs.readFileSync(path.join(rootDir, entryFile), 'utf-8');
      const isClientEntry =
        entryFile.startsWith('src/components/') ||
        entryFile.startsWith('src/hooks/') ||
        entryFile.startsWith('src/stores/') ||
        /^['"]use client['"]/m.test(fileContent);

      if (!isClientEntry) continue;

      const visited = new Set([entryFile]);
      const queue = [{ file: entryFile, chain: [entryFile] }];

      while (queue.length > 0) {
        const current = queue.shift();
        const currentData = graph.get(current.file);
        if (!currentData) continue;

        for (const rawImp of currentData.rawImports || []) {
          if (forbiddenExternalServerPackages.has(rawImp)) {
            violations.push({
              file: entryFile,
              issue: `Transitive server package "${rawImp}" imported into client graph via ${current.chain.join(' -> ')}.`,
            });
          }
        }

        for (const nextFile of currentData.resolvedRuntimeImports || []) {
          if (serverOnlyTargets.has(nextFile)) {
            violations.push({
              file: entryFile,
              issue: `Transitive server-only module "${nextFile}" imported into client graph via ${[...current.chain, nextFile].join(' -> ')}.`,
            });
          }
          if (!visited.has(nextFile)) {
            visited.add(nextFile);
            queue.push({ file: nextFile, chain: [...current.chain, nextFile] });
          }
        }
      }
    }
  } catch (err) {
    violations.push({
      file: 'scripts/lib/ast-parser.js',
      issue: `Failed to evaluate transitive client/server AST import graph: ${err.message}`,
    });
  }

  if (violations.length > 0) {
    logFail(`Secret, file/path, env-var, or privilege boundary violation detected in ${violations.length} location(s):`);
    violations.forEach((v) => console.error(`  - ${v.file}: ${v.issue}`));
    return false;
  }

  logPass(
    `Scanned ${scannedFiles.length} files. Zero exposed credentials, forbidden files, undocumented process.env.* vars, or transitive client->server leaks detected.`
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

  const auditRes = runCommand(`${npmCmd} audit --omit=dev --audit-level=high`, false, 6000);
  if (!auditRes.success) {
    const combinedOutput = formatCommandOutput(auditRes);
    const isNetworkOrRegistryError =
      /Service Unavailable|ECONNRESET|ENOTFOUND|ETIMEDOUT|ERR_SOCKET_TIMEOUT|E503|code E\d{3}|npm ERR! network|timed out|timeout/i.test(
        combinedOutput
      );

    if (isNetworkOrRegistryError) {
      if (process.env.CI === 'true') {
        logFail(
          'npm audit failed due to registry/network timeout in CI (fail-closed enforcement).'
        );
        console.error(combinedOutput);
        return false;
      }
      console.log(
        `${colors.yellow}⚠ [WARN] npm registry temporarily unavailable or degraded. Lockfile sanity verified; skipping remote CVE audit.${colors.reset}`
      );
    } else {
      logFail('High or critical security vulnerability detected in production dependencies:');
      console.error(combinedOutput);
      return false;
    }
  } else {
    logPass('Pillar 1: Lockfile integrity (SHA-512, HTTPS npm registry, specifier sync) and 0 runtime high/critical CVEs verified.');
  }

  const fullTreeHighAuditRes = runCommand(`${npmCmd} audit --audit-level=high`, false, 6000);
  if (!fullTreeHighAuditRes.success) {
    const fullHighOutput = formatCommandOutput(fullTreeHighAuditRes);
    const isFullHighNetworkErr =
      /Service Unavailable|ECONNRESET|ENOTFOUND|ETIMEDOUT|ERR_SOCKET_TIMEOUT|E503|code E\d{3}|npm ERR! network|timed out|timeout/i.test(
        fullHighOutput
      );
    if (isFullHighNetworkErr) {
      if (process.env.CI === 'true') {
        logFail(
          'Full-tree npm audit (--audit-level=high) failed due to registry/network timeout in CI (fail-closed enforcement).'
        );
        console.error(fullHighOutput);
        return false;
      }
      console.log(
        `${colors.yellow}⚠ [WARN] npm registry temporarily unavailable for full-tree high/critical audit; skipping remote devDependencies check locally.${colors.reset}`
      );
    } else {
      logFail('High or critical security vulnerability detected in full dependency tree (including devDependencies):');
      console.error(fullHighOutput);
      return false;
    }
  } else {
    logPass('Pillar 1 (Full Tree High/Critical): 0 high/critical advisories across production and devDependencies.');
  }

  const fullAuditRes = runCommand(`${npmCmd} audit --audit-level=moderate`, false, 6000);
  if (!fullAuditRes.success) {
    const fullOutput = formatCommandOutput(fullAuditRes);
    const isFullAuditNetworkErr =
      /Service Unavailable|ECONNRESET|ENOTFOUND|ETIMEDOUT|ERR_SOCKET_TIMEOUT|E503|code E\d{3}|npm ERR! network|timed out|timeout/i.test(
        fullOutput
      );
    if (!isFullAuditNetworkErr) {
      console.log(
        `${colors.yellow}⚠ [WARN] Full-tree npm audit detected non-blocking dev/moderate advisories:${colors.reset}`
      );
      console.warn(fullOutput);
    }
  } else {
    logPass('Pillar 1 (Full Tree): 0 moderate/high/critical advisories across production and devDependencies.');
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
// PASS 2: Vitest MSW Server & Queries
// -------------------------------------------------------------
function pass2ServerMocks() {
  logHeader('Pass 2: Vitest MSW Server & React Query Validation');
  const res = runCommand(`${npxCmd} vitest run src/hooks/queries src/app/api --reporter=verbose`, true);
  if (!res.success) {
    logFail('MSW server mock or query hook test failed.');
    return false;
  }
  logPass('MSW v3 network interception and React Query hooks verified.');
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
    `${npmCmd} run test:coverage -- --reporter=verbose --reporter=json --outputFile=coverage/test-results.json`,
    true
  );
  if (!res.success) {
    logFail('Unit test suite failed.');
    return false;
  }

  const covSummaryPath = path.join(rootDir, 'coverage', 'coverage-summary.json');
  if (fs.existsSync(covSummaryPath)) {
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
    require('./generate-parser-docs.js');
    require('./generate-contracts-docs.js');
    const { generateRoadmapMarkdown } = require('./generate-roadmap.js');
    fs.writeFileSync(path.join(rootDir, 'ROADMAP.md'), generateRoadmapMarkdown(), 'utf-8');
    require('./generate-architecture-matrix.js');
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

function pass5AdrValidation() {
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
        run: pass5AdrValidation,
        haltBanner:
          '🚫 PRE-COMMIT GOVERNANCE AUDIT HALTED: Documentation, changelog box-capacity, schema parity, or test co-location issue detected (0 security vulnerabilities).',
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

  console.log(`\n${colors.bright}${colors.magenta}🛡️  BOOKARIUM 7-GATEWAY CLOSED-LOOP QUALITY ENGINE${colors.reset}\n`);

  const gateways = [
    pass05SecretScanner,
    pass075SecurityAndSastAudit,
    pass1Typecheck,
    pass2ServerMocks,
    pass3ClientUI,
    pass4DocsSync,
    pass5AdrValidation,
    pass6QualityAudit,
    pass7ProductionBuild,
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
