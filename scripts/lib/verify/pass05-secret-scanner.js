/**
 * Pass 0.5 Secret, File/Path, Env-Var & Client-Server Graph Scanner - Bookarium
 *
 * Extracted pure/hermetic scanner engine executed by `scripts/verify-build.js`
 * (`Pass 0.5`) and covered directly by `scripts/lib/verify/pass05-secret-scanner.test.ts`.
 *
 * @module scripts/lib/verify/pass05-secret-scanner
 * @scope Layer-1 Pass 0.5 security verification helper exporting `SECRET_PATTERNS`, `FORBIDDEN_FILE_REGEX`, `FORBIDDEN_ENV_FILE_REGEX`, `FORBIDDEN_OS_ARTIFACT_REGEX`, `ALLOWED_ROOT_TS_FILES`, `MAX_WORKSPACE_FILE_BYTES`, `RUNTIME_PLATFORM_ENV_VARS`, `AUDITED_ROOT_CONFIG_FILES`, `SERVER_ONLY_TARGETS`, `FORBIDDEN_EXTERNAL_SERVER_PACKAGES`, `scanFileContentForSecretsAndControls`, `auditTransitiveClientServerBoundaries`, and `runPass05SecretScan`.
 * @invariant Use shell-free `execFileSync('git', ['ls-files'], { shell: false })` when inspecting tracked files (zero `execSync`/`exec`), reject exposed credentials, Trojan Source BiDi / zero-width control characters, `service_role` JWT payloads, tracked `.env*`/`.pem`/`.sqlite` artifacts, oversized files (`> 5 MB`), undocumented `process.env.*` variables via `validateEnvAndPrivilegeBoundariesAst`, and direct/transitive client-to-server AST dependency leaks without self-scanning excluded scanner files.
 * @rationale Isolating Pass 0.5 scanning logic from the `scripts/verify-build.js` CLI runner enables deterministic, hermetic Vitest coverage across every secret pattern, Unicode control check, `.gitignore` guard, and transitive client-to-server boundary leak without triggering full build verification.
 * @adr ADR-073, ADR-079, ADR-081
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { analyzeDependencyGraph } = require('../ast-parser');
const { validateEnvAndPrivilegeBoundariesAst } = require('../sast-validators');

const SECRET_PATTERNS = [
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

const FORBIDDEN_FILE_REGEX = /\.(?:pem|key|p12|pfx|sqlite|sqlite3|db)$/i;
const FORBIDDEN_ENV_FILE_REGEX = /^\.env(?:\.(?!example$).+)?$/i;
const FORBIDDEN_OS_ARTIFACT_REGEX = /^(?:Thumbs\.db|\.DS_Store)$/i;
const ALLOWED_ROOT_TS_FILES = new Set([
  'next.config.ts',
  'tailwind.config.ts',
  'vitest.config.mts',
]);
const MAX_WORKSPACE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB general workspace file ceiling

const RUNTIME_PLATFORM_ENV_VARS = new Set([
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
  'GITHUB_ACTIONS',
  'GITHUB_REF',
  'GITHUB_REPOSITORY',
  'GITHUB_STEP_SUMMARY',
  'GITHUB_OUTPUT',
  'VERCEL_GIT_REPO_OWNER',
  'VERCEL_GIT_REPO_SLUG',
]);

const AUDITED_ROOT_CONFIG_FILES = new Set([
  'next.config.ts',
  'vitest.config.mts',
  'eslint.config.mjs',
  'postcss.config.mjs',
]);

const SERVER_ONLY_TARGETS = new Set([
  'src/lib/supabase/server.ts',
  'src/lib/supabase/middleware.ts',
  'src/lib/server-rsc-nav.ts',
  'src/lib/r2-client.ts',
  'src/lib/og-card-renderer.ts',
  'src/lib/server-data-cache.ts',
  'src/lib/server-error-reporter.ts',
  'src/lib/catalog/seo-hub-data.ts',
  'src/app/api/profiles/card/profile-card-render.ts',
  'src/app/api/books/content/asset-renders.ts',
  'src/app/api/books/content/cover-asset.ts',
  'src/proxy.ts',
  'src/instrumentation.ts',
]);

const FORBIDDEN_EXTERNAL_SERVER_PACKAGES = new Set([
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

const JWT_CANDIDATE_REGEX =
  /\beyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}\b/g;
const TROJAN_BIDI_REGEX = /[\u202A-\u202E\u2066-\u2069]/;
const ZERO_WIDTH_CODE_REGEX = /[\u200B-\u200F]|(?<=.)\uFEFF/;

function scanFileContentForSecretsAndControls(content, relPath) {
  const violations = [];
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(content)) {
      violations.push({ file: relPath, issue: pattern.name });
    }
  }

  // Scan for Unicode Trojan Source bidirectional control characters (CVE-2021-42574) & invisible zero-width codepoints
  if (TROJAN_BIDI_REGEX.test(content)) {
    violations.push({
      file: relPath,
      issue:
        'Unicode Trojan Source bidirectional control character (U+202A..U+202E / U+2066..U+2069, CVE-2021-42574) detected.',
    });
  }
  if (
    (/\.(?:[cm]?[tj]s|[tj]sx|sql|ya?ml|sh)$/.test(relPath) || relPath.startsWith('.husky/')) &&
    ZERO_WIDTH_CODE_REGEX.test(content)
  ) {
    violations.push({
      file: relPath,
      issue:
        'Hidden zero-width or mid-file BOM control character (U+200B..U+200F / U+FEFF) detected in executable/config file.',
    });
  }

  // Inspect any JWT token payload for encoded Supabase service_role keys
  const jwtRegex = new RegExp(JWT_CANDIDATE_REGEX.source, JWT_CANDIDATE_REGEX.flags);
  let jwtMatch;
  while ((jwtMatch = jwtRegex.exec(content)) !== null) {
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

  return violations;
}

function auditTransitiveClientServerBoundaries(targetRootDir) {
  const violations = [];
  const srcDir = path.join(targetRootDir, 'src');
  if (!fs.existsSync(srcDir)) {
    return violations;
  }

  try {
    const graph = analyzeDependencyGraph(srcDir, targetRootDir);
    for (const [entryFile] of graph.entries()) {
      const fileContent = fs.readFileSync(path.join(targetRootDir, entryFile), 'utf-8');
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
          if (FORBIDDEN_EXTERNAL_SERVER_PACKAGES.has(rawImp)) {
            violations.push({
              file: entryFile,
              issue: `Transitive server package "${rawImp}" imported into client graph via ${current.chain.join(' -> ')}.`,
            });
          }
        }

        for (const nextFile of currentData.resolvedRuntimeImports || []) {
          if (SERVER_ONLY_TARGETS.has(nextFile)) {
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

  return violations;
}

function resolveTrackedGitFiles(targetRootDir) {
  try {
    const gitOut = execFileSync('git', ['ls-files'], {
      cwd: targetRootDir,
      encoding: 'utf-8',
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return new Set(
      gitOut
        .split(/\r?\n/)
        .map((s) => s.trim().replace(/\\/g, '/'))
        .filter(Boolean)
    );
  } catch {
    return null;
  }
}

function runPass05SecretScan(options = {}) {
  const targetRootDir = options.rootDir || path.resolve(__dirname, '..', '..', '..');
  const excludeFiles =
    options.excludeFiles instanceof Set ? options.excludeFiles : new Set([__filename]);
  const trackedGitFiles =
    options.trackedGitFiles !== undefined
      ? options.trackedGitFiles
      : resolveTrackedGitFiles(targetRootDir);
  const skipClientServerGraph = Boolean(options.skipClientServerGraph);

  const scannedFiles = [];
  const violations = [];

  // Verify .gitignore protects local .env* files while allowing .env.example
  const gitignorePath = path.join(targetRootDir, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    const gitignoreContent = fs.readFileSync(gitignorePath, 'utf-8');
    if (!gitignoreContent.includes('.env*') || !gitignoreContent.includes('!.env.example')) {
      violations.push({
        file: '.gitignore',
        issue: '.gitignore must enforce ".env*" and "!.env.example" to prevent accidental secret commits.',
      });
    }
  }

  function scanDir(dir) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      if (['node_modules', '.git', '.next', 'coverage'].includes(file)) continue;
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      const relPath = path.relative(targetRootDir, fullPath).replace(/\\/g, '/');

      if (stat.isDirectory()) {
        if (relPath === '.husky/_') continue;
        scanDir(fullPath);
        continue;
      }

      // Skip gitignored local .env* files (e.g. .env.local), but fail if they are tracked/staged in Git
      if (FORBIDDEN_ENV_FILE_REGEX.test(file)) {
        if (trackedGitFiles && trackedGitFiles.has(relPath)) {
          violations.push({
            file: relPath,
            issue: `Forbidden environment secret file (${file}) is tracked/staged in Git.`,
          });
        }
        continue;
      }

      // 1. File / Path & Binary Size Restrictions
      if (FORBIDDEN_FILE_REGEX.test(file) || FORBIDDEN_OS_ARTIFACT_REGEX.test(file)) {
        violations.push({
          file: relPath,
          issue: `Forbidden file or local secret artifact present in workspace (${file}).`,
        });
      }

      if (
        dir === targetRootDir &&
        /\.(ts|tsx|mts)$/.test(file) &&
        !file.endsWith('.d.ts') &&
        !ALLOWED_ROOT_TS_FILES.has(file)
      ) {
        violations.push({
          file: relPath,
          issue: 'Unsanctioned TypeScript source file in repository root.',
        });
      }

      if (
        stat.size > MAX_WORKSPACE_FILE_BYTES &&
        !relPath.startsWith('supabase/seed_') &&
        !relPath.startsWith('scripts/data/') &&
        relPath !== 'package-lock.json'
      ) {
        violations.push({
          file: relPath,
          issue: `Oversized file (${(stat.size / (1024 * 1024)).toFixed(2)} MB > 5 MB limit).`,
        });
      }

      if (
        /\.(?:[cm]?[tj]s|[tj]sx|json|md|env|ya?ml|sql|sh)$/.test(file) ||
        relPath.startsWith('.husky/')
      ) {
        if (!excludeFiles.has(fullPath)) {
          scannedFiles.push(fullPath);
        }
      }
    }
  }

  scanDir(targetRootDir);

  // 2. Parse .env.example for all documented environment variables (both NEXT_PUBLIC_* and server/CLI vars)
  const envExamplePath = path.join(targetRootDir, '.env.example');
  const documentedEnvVars = new Set();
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

  for (const filePath of scannedFiles) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const relPath = path.relative(targetRootDir, filePath).replace(/\\/g, '/');
    violations.push(...scanFileContentForSecretsAndControls(content, relPath));

    // AST validation of process.env.* parity (.env.example + NEXT_PUBLIC_* secret ban)
    // and client-bundle privilege isolation (SUPABASE_SERVICE_ROLE_KEY)
    const isAuditedEnvFile =
      AUDITED_ROOT_CONFIG_FILES.has(relPath) ||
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
        runtimePlatformEnvVars: RUNTIME_PLATFORM_ENV_VARS,
        auditEnvVars: isAuditedEnvFile,
        checkClientServiceRole: isClientTreeFile,
      });
      violations.push(...envBoundaryViolations);
    }
  }

  // 3. Transitive Client -> Server AST Dependency Graph Isolation
  if (!skipClientServerGraph) {
    violations.push(...auditTransitiveClientServerBoundaries(targetRootDir));
  }

  return { scannedFilesCount: scannedFiles.length, violations };
}

module.exports = {
  SECRET_PATTERNS,
  FORBIDDEN_FILE_REGEX,
  FORBIDDEN_ENV_FILE_REGEX,
  FORBIDDEN_OS_ARTIFACT_REGEX,
  ALLOWED_ROOT_TS_FILES,
  MAX_WORKSPACE_FILE_BYTES,
  RUNTIME_PLATFORM_ENV_VARS,
  AUDITED_ROOT_CONFIG_FILES,
  SERVER_ONLY_TARGETS,
  FORBIDDEN_EXTERNAL_SERVER_PACKAGES,
  scanFileContentForSecretsAndControls,
  auditTransitiveClientServerBoundaries,
  runPass05SecretScan,
};
