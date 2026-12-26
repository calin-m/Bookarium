/**
 * Bookarium Custom ESLint & AST Security Plugin (`bookarium-security`)
 *
 * Enforces AST-level security invariants, intra-procedural request taint analysis,
 * client/server boundary isolation, project-level environment variable rules,
 * and test suite anti-tautology standards across both the IDE (VS Code ESLint)
 * and CI/Pre-Commit pipelines (`npm run lint`, `npm run security:audit`, `npm run verify`).
 *
 * @module scripts/eslint-rules/bookarium-security
 * @scope Unified 9-rule ESLint plugin registry and standalone zero-IDE Babel AST runner delegating rule implementations to `scripts/eslint-rules/{network-and-redirect-rules,dom-exec-and-taint-rules,boundary-policy-and-test-rules}.js` and shared taint helpers in `scripts/eslint-rules/security-taint-helpers.js`.
 * @invariant Keep all 9 rules synchronized cleanly across both IDE ESLint plugin listeners (`rules`) and the standalone zero-IDE Babel AST auditor (`runStandaloneAstSecurityAudit`) scanning `src/`, `scripts/`, `public/sw.js`, and root JS/TS config files (`next.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `postcss.config.mjs`) across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` (reporting parse failures explicitly), including Node HTTP client (`https.get`/`http.get`) and global alias/`OptionalCallExpression` `fetch` checks, strict `{ shell: false }` enforcement & non-`false` `shell:` ban in `scripts/`, `'local-dev-url'` narrow `spawn` arg checks, `setHTMLUnsafe`/`parseHTMLUnsafe` & `DOMParser.parseFromString` allowlisting, `permanentRedirect`/`Location` header & JSX `href`/`src`/`action`/`formAction` sinks, per-handler HOF/specifier API route header & rate-limiter auditing, client/response `{ ...process.env }` guards (without breaking CLI `scripts/`), `CWE-116` chained XML/HTML entity `.replace()` detection, and `process.argv` CLI taint into shell/URL/redirect sinks.
 * @invariant Track intra-procedural taint flows across sanitized helper boundaries (`FETCH_SANITIZER_FUNCTIONS`, `REDIRECT_SANITIZER_FUNCTIONS`, `DB_AND_QUERY_SANITIZER_FUNCTIONS`), compound assignments, stale-sanitization evictions, and De Morgan guard checks without reporting false positives on allowlisted wrappers, CLI `--cache-file` flags, or static single-slash client routes.
 * @rationale Sharing one AST rule suite across IDE linting and CI Pass 0.75 guarantees developers catch request-taint, client/server boundary leaks, response header/cookie omissions, entity double-escaping, and weak assertions in real time before commit.
 * @adr ADR-073, ADR-080, ADR-082, ADR-083, ADR-084
 */

const fs = require('fs');
const path = require('path');

const {
  noUnsafeFetchRule,
  noUnvalidatedRedirectRule,
} = require('./network-and-redirect-rules');
const {
  noDangerousExecutionRule,
  noUnsafeDomInjectionRule,
  noTaintedRequestSinkRule,
} = require('./dom-exec-and-taint-rules');
const {
  noClientServerBoundaryViolationRule,
  noSecretEnvOrPublicRouteLeakRule,
  noFocusedOrTautologicalTestsRule,
  enforceGutenbergAndCopyrightPolicyRule,
} = require('./boundary-policy-and-test-rules');

// ============================================================================
// RULE DEFINITIONS (exact 1..9 insertion order preserved for SECURITY.md parity)
// ============================================================================

const rules = {
  'no-unsafe-fetch': noUnsafeFetchRule,
  'no-unvalidated-redirect': noUnvalidatedRedirectRule,
  'no-client-server-boundary-violation': noClientServerBoundaryViolationRule,
  'no-dangerous-execution': noDangerousExecutionRule,
  'no-unsafe-dom-injection': noUnsafeDomInjectionRule,
  'no-tainted-request-sink': noTaintedRequestSinkRule,
  'no-secret-env-or-public-route-leak': noSecretEnvOrPublicRouteLeakRule,
  'no-focused-or-tautological-tests': noFocusedOrTautologicalTestsRule,
  'enforce-gutenberg-and-copyright-policy': enforceGutenbergAndCopyrightPolicyRule,
};

/**
 * Standalone Babel AST runner used by `scripts/verify-build.js` (`Pass 0.75`) so
 * `npm run security:audit` executes the exact same 9 AST & taint rules even outside ESLint CLI.
 */
function runStandaloneAstSecurityAudit(rootDir) {
  const parser = require('@babel/parser');
  const traverseModule = require('@babel/traverse');
  const traverse = traverseModule.default || traverseModule;

  const srcDir = path.join(rootDir, 'src');
  const violations = [];

  function collectFiles(dir, list = []) {
    if (!fs.existsSync(dir)) return list;
    for (const entry of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, entry);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        if (entry !== 'node_modules' && entry !== '.next') {
          collectFiles(fullPath, list);
        }
      } else if (/\.(?:[cm]?[tj]s|[tj]sx)$/.test(entry) && !entry.endsWith('.d.ts')) {
        list.push(fullPath);
      }
    }
    return list;
  }

  const scriptsDir = path.join(rootDir, 'scripts');
  const rootTargets = [
    'next.config.ts',
    'vitest.config.mts',
    'eslint.config.mjs',
    'postcss.config.mjs',
    path.join('public', 'sw.js'),
  ]
    .map((rel) => path.join(rootDir, rel))
    .filter((abs) => fs.existsSync(abs));
  const files = [...collectFiles(srcDir), ...collectFiles(scriptsDir), ...rootTargets];

  for (const filePath of files) {
    const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const code = fs.readFileSync(filePath, 'utf-8');
    let ast;
    try {
      ast = parser.parse(code, {
        sourceType: 'unambiguous',
        allowReturnOutsideFunction: true,
        plugins: ['typescript', 'jsx'],
      });
    } catch (err) {
      violations.push({
        file: relPath,
        line: err && err.loc && err.loc.line ? err.loc.line : 1,
        ruleId: 'bookarium-security/ast-parse-error',
        message: `Failed to parse AST for security inspection: ${err && err.message ? err.message : 'syntax error'}`,
      });
      continue;
    }

    const activeListeners = [];
    for (const [ruleName, ruleDef] of Object.entries(rules)) {
      const context = {
        filename: relPath,
        getFilename: () => relPath,
        report({ node, message }) {
          const line = node && node.loc && node.loc.start ? node.loc.start.line : 1;
          violations.push({
            file: relPath,
            line,
            ruleId: `bookarium-security/${ruleName}`,
            message,
          });
        },
      };
      activeListeners.push(ruleDef.create(context));
    }

    traverse(ast, {
      enter(pathNode) {
        const type = pathNode.node.type;
        for (const listener of activeListeners) {
          if (typeof listener[type] === 'function') {
            listener[type](pathNode.node);
          }
        }
      },
      exit(pathNode) {
        const exitKey = `${pathNode.node.type}:exit`;
        for (const listener of activeListeners) {
          if (typeof listener[exitKey] === 'function') {
            listener[exitKey](pathNode.node);
          }
        }
      },
    });
  }

  return violations;
}

const plugin = {
  meta: {
    name: 'eslint-plugin-bookarium-security',
    version: '1.0.0',
  },
  rules,
  runStandaloneAstSecurityAudit,
};

module.exports = plugin;

