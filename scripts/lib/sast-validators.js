/**
 * Pure Stateless SAST, Workflow, Supply-Chain & Header Security Validators
 *
 * Extracted from `scripts/verify-build.js` so every static AST/manifest/workflow/lockfile/SW
 * security rule can be verified deterministically with both positive and adversarial negative
 * fixtures inside Vitest without circular execution of the 7-Gateway runner.
 *
 * @module scripts/lib/sast-validators
 * @scope Stateless Babel AST header, CSP builder (`validateCspBuilderAst`), R2 SigV4 client (`validateR2ClientSecurityAst`), compiled Next routes manifest, npm lockfile/lifecycle/license SCA, GitHub Actions YAML security, Service Worker, env/privilege boundary, API route, redirect, public-domain filter, 4-layer Rule 9 auth-store/guest-wipe parity, circular `SECURITY.md` parity, dynamic legal/privacy/deletion disclosure parity, and live HTTP response validators.
 * @invariant Enforce `REQUIRED_SECURITY_HEADERS` (`X-Frame-Options: DENY`, `nosniff`, `same-origin` COOP, conditional `!isDev` HSTS, CSP directives with `worker-src 'self' blob:`, zero production `'unsafe-inline'` in `script-src`, and non-inverted `isDev`-gated `'unsafe-eval'` across both `next.config.ts` and `src/lib/csp.ts` via `validateCspBuilderAst`), private Cloudflare R2 host allowlisting + `redirect: 'manual'` + `isGlobalFetchCall` + zero PG host fallback via `validateR2ClientSecurityAst`, immutable 40-char commit-SHA `uses:` pinning, read-only top-level permissions, `write-all` ban, full-span `${{ ... }}` untrusted context & comment-resilient `run:` scanning, per-job zero-checkout `gh` `--repo`/`GH_REPO` scoping, `!cancelled()` gating alongside `always()`, `refs/heads/master` cache-publish protection, `release.yml` verification vs. write-job isolation, and Dependabot `cooldown` enforcement (`validateGitHubWorkflowSecurity`), banned `BANNED_LIFECYCLE_HOOKS` (including `'dependencies'`), mandatory HTTPS/SHA-512 SRI for non-bundled lockfile entries, & `BANNED_PACKAGE_LICENSES` (`GPL`/`AGPL`), `validateLiveHttpSecurityResponse` runtime response & per-request CSP nonce contracts, `auditSecurityDocumentationParity` (`SECURITY.md` marker/ESLint-rule/SAST-export/RLS-count/rsync `expectedBytes` + `.sha256` feed-integrity checks), `auditLegalDocumentationParity` (`privacy/page.tsx`, `copyright/page.tsx`, and `AccountDeleteModal.tsx` sync/cookie/cache/TTL and PGLAF non-affiliation parity), and fail-closed Babel AST validation across `validateServiceWorkerSecurity` (`/auth/`, `/api/`, `/covers/`, `/og/` isolation), `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst` (per-method rate-limit checks, HOF/specifier exports, & control-flow-dominating `isAllowedR2EndpointUrl` guards), `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateProxyAndAuthHardeningAst` (rejecting hardcoded falsy `secure` attributes), and `validateRule9AuthStoreParityAst` (`deleteAccount()` RPC error capture, non-store cache resets, and device-local `clearGuestDeviceData()`) without executing external shells.
 * @rationale Isolating pure validators away from top-level CLI runners allows direct unit testing against intentionally vulnerable fixtures while keeping `Pass 0.75` and `Pass 7` fast and deterministic.
 * @adr ADR-073, ADR-080, ADR-081, ADR-082, ADR-084, ADR-089
 */

const fs = require('fs');
const path = require('path');

const REQUIRED_SECURITY_HEADERS = [
  'Content-Security-Policy',
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
  'Cross-Origin-Opener-Policy',
];

const BANNED_LIFECYCLE_HOOKS = [
  'preinstall',
  'install',
  'postinstall',
  'preprepare',
  'postprepare',
  'prepublish',
  'prepublishOnly',
  'prepack',
  'postpack',
  'preuninstall',
  'uninstall',
  'postuninstall',
  'dependencies',
];

const ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES = new Set(['node_modules/fsevents']);

const BANNED_PACKAGE_LICENSES = [
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
];

const BANNED_COPYLEFT_TOKEN_REGEX =
  /(?:^|[^A-Z0-9-])(A?GPL(?:-\d+(?:\.\d+)?)?(?:-(?:only|or-later))?)(?=$|[^A-Z0-9-])/i;

function findBannedPackageLicense(pkgMeta) {
  if (!pkgMeta || typeof pkgMeta !== 'object') return null;
  const candidates = [];
  if (typeof pkgMeta.license === 'string') {
    candidates.push(pkgMeta.license);
  } else if (pkgMeta.license && typeof pkgMeta.license.type === 'string') {
    candidates.push(pkgMeta.license.type);
  }
  if (Array.isArray(pkgMeta.licenses)) {
    for (const entry of pkgMeta.licenses) {
      if (typeof entry === 'string') candidates.push(entry);
      else if (entry && typeof entry.type === 'string') candidates.push(entry.type);
    }
  }
  for (const rawLicense of candidates) {
    const match = String(rawLicense).match(BANNED_COPYLEFT_TOKEN_REGEX);
    if (match && match[1]) {
      return rawLicense.trim();
    }
  }
  return null;
}

const NON_AST_METADATA_KEYS = new Set([
  'type',
  'start',
  'end',
  'loc',
  'extra',
  'comments',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'errors',
]);

/**
 * Parses JS/TS/JSX module or script source with Babel AST without modifying behavior.
 */
function parseSecurityModuleAst(code, options = {}) {
  if (typeof code !== 'string') {
    return { ast: null, error: new Error('Source input must be a string.') };
  }
  try {
    const parser = require('@babel/parser');
    const ast = parser.parse(code, {
      sourceType: options.sourceType || 'unambiguous',
      allowReturnOutsideFunction: Boolean(options.allowReturnOutsideFunction),
      plugins: Array.isArray(options.plugins)
        ? options.plugins
        : ['typescript', 'jsx', 'decorators-legacy'],
    });
    return { ast, error: null };
  } catch (err) {
    return { ast: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

function unwrapTsExpressions(node) {
  let curr = node;
  while (
    curr &&
    (curr.type === 'TSAsExpression' ||
      curr.type === 'TSTypeAssertion' ||
      curr.type === 'TSNonNullExpression' ||
      curr.type === 'TSSatisfiesExpression' ||
      curr.type === 'TSTypeCastExpression' ||
      curr.type === 'ParenthesizedExpression')
  ) {
    curr = curr.expression;
  }
  return curr;
}

function getAstStringLiteralValue(node) {
  const unwrapped = unwrapTsExpressions(node);
  if (!unwrapped) return null;
  if (
    (unwrapped.type === 'StringLiteral' || unwrapped.type === 'Literal') &&
    typeof unwrapped.value === 'string'
  ) {
    return unwrapped.value;
  }
  if (
    unwrapped.type === 'TemplateLiteral' &&
    Array.isArray(unwrapped.quasis) &&
    unwrapped.expressions.length === 0
  ) {
    return unwrapped.quasis.map((q) => String(q.value.cooked ?? q.value.raw ?? '')).join('');
  }
  if (unwrapped.type === 'BinaryExpression' && unwrapped.operator === '+') {
    const leftVal = getAstStringLiteralValue(unwrapped.left);
    const rightVal = getAstStringLiteralValue(unwrapped.right);
    if (leftVal !== null && rightVal !== null) {
      return `${leftVal}${rightVal}`;
    }
  }
  if (
    unwrapped.type === 'TemplateLiteral' &&
    Array.isArray(unwrapped.quasis) &&
    unwrapped.expressions.length > 0
  ) {
    let out = '';
    for (let i = 0; i < unwrapped.quasis.length; i++) {
      out += String(unwrapped.quasis[i].value.cooked ?? unwrapped.quasis[i].value.raw ?? '');
      if (i < unwrapped.expressions.length) {
        const exprVal = getAstStringLiteralValue(unwrapped.expressions[i]);
        if (exprVal === null) return null;
        out += exprVal;
      }
    }
    return out;
  }
  return null;
}

function getAstPropertyName(propNode, computed = false) {
  if (!propNode) return null;
  if (!computed) {
    if (propNode.type === 'Identifier') return propNode.name;
    if (propNode.type === 'StringLiteral' || propNode.type === 'Literal') {
      return typeof propNode.value === 'string' ? propNode.value : null;
    }
  }
  return getAstStringLiteralValue(propNode);
}

function getMemberPropertyName(memberNode) {
  if (!memberNode || memberNode.type !== 'MemberExpression') return null;
  return getAstPropertyName(memberNode.property, Boolean(memberNode.computed));
}

function getCallCalleeParts(callNode) {
  if (!callNode || !callNode.callee) return { objectNode: null, objectName: null, methodName: null };
  const callee = unwrapTsExpressions(callNode.callee);
  if (!callee) return { objectNode: null, objectName: null, methodName: null };
  if (callee.type === 'Identifier') {
    return { objectNode: null, objectName: null, methodName: callee.name };
  }
  if (callee.type === 'MemberExpression') {
    const obj = unwrapTsExpressions(callee.object);
    const methodName = getMemberPropertyName(callee);
    const objectName = obj && obj.type === 'Identifier' ? obj.name : null;
    return { objectNode: obj, objectName, methodName };
  }
  return { objectNode: null, objectName: null, methodName: null };
}

function visitAstNodes(rootNode, callback, parent = null) {
  if (!rootNode || typeof rootNode !== 'object') return;
  if (Array.isArray(rootNode)) {
    for (const item of rootNode) {
      visitAstNodes(item, callback, parent);
    }
    return;
  }
  if (typeof rootNode.type === 'string') {
    const shouldDescend = callback(rootNode, parent);
    if (shouldDescend === false) return;
  }
  for (const key of Object.keys(rootNode)) {
    if (NON_AST_METADATA_KEYS.has(key)) continue;
    const child = rootNode[key];
    if (child && typeof child === 'object') {
      visitAstNodes(child, callback, typeof rootNode.type === 'string' ? rootNode : parent);
    }
  }
}

function isAstFunctionNode(node) {
  return Boolean(
    node &&
      (node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'ObjectMethod')
  );
}

function collectModuleFunctionsMap(ast) {
  const fnMap = new Map();
  visitAstNodes(ast, (node) => {
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name) {
      fnMap.set(node.id.name, node);
    } else if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      const init = unwrapTsExpressions(node.init);
      if (isAstFunctionNode(init)) {
        fnMap.set(node.id.name, init);
      }
    }
  });
  return fnMap;
}

function collectReachableFunctionNodes(entryNodes, fnMap) {
  const visitedFns = new Set();
  const queue = [];
  for (const entry of entryNodes) {
    if (entry && !visitedFns.has(entry)) {
      visitedFns.add(entry);
      queue.push(entry);
    }
  }
  while (queue.length > 0) {
    const fnNode = queue.shift();
    visitAstNodes(fnNode, (node) => {
      if (node.type === 'CallExpression') {
        const callee = unwrapTsExpressions(node.callee);
        if (callee && callee.type === 'Identifier' && fnMap.has(callee.name)) {
          const target = fnMap.get(callee.name);
          if (!visitedFns.has(target)) {
            visitedFns.add(target);
            queue.push(target);
          }
        }
        for (const arg of node.arguments || []) {
          const unwrappedArg = unwrapTsExpressions(arg);
          if (unwrappedArg && unwrappedArg.type === 'Identifier' && fnMap.has(unwrappedArg.name)) {
            const target = fnMap.get(unwrappedArg.name);
            if (!visitedFns.has(target)) {
              visitedFns.add(target);
              queue.push(target);
            }
          }
        }
      }
    });
  }
  return Array.from(visitedFns);
}

/**
 * Extracts a single directive body (e.g. `script-src`) from a Content-Security-Policy string.
 */
function extractCspDirective(cspString, directiveName) {
  const normalizedTarget = String(directiveName || '').toLowerCase();
  const directives = String(cspString || '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  for (const directive of directives) {
    const tokens = directive.split(/\s+/);
    if (tokens[0] && tokens[0].toLowerCase() === normalizedTarget) {
      return tokens.slice(1).join(' ');
    }
  }
  return '';
}

/**
 * Audits `next.config.ts` via Babel AST for OWASP HTTP security headers and strict CSP directives.
 */
function validateNextConfigSecurityHeadersAst(nextConfigCode) {
  const violations = [];
  let ast;
  try {
    const parser = require('@babel/parser');
    ast = parser.parse(nextConfigCode, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
  } catch (err) {
    violations.push(`Failed to parse next.config.ts AST for Pillar 7 header verification: ${err.message}`);
    return violations;
  }

  const traverse = require('@babel/traverse').default;
  let foundHeadersMethod = false;
  let hasGlobalCatchAllSource = false;
  let cspStaticJoined = '';
  let hasUngatedUnsafeEval = false;
  let hasProductionScriptUnsafeInline = false;
  const allowedPublicIsrSources = new Set([
    '/genres',
    '/genres/:path*',
    '/collections',
    '/collections/:path*',
    '/authors',
    '/authors/:path*',
    '/eras',
    '/eras/:path*',
    '/popular',
    '/popular/:path*',
    '/languages',
    '/languages/:path*',
  ]);
  let publicIsrCspStaticJoined = '';
  let hasPublicIsrUngatedUnsafeEval = false;
  let foundPublicIsrHeaderRules = false;
  let publicIsrPrefixArrayOk = true;
  const headerEntries = new Map();

  function recordHeaderPair(objNode, isConditionalNonDev = false) {
    if (!objNode || objNode.type !== 'ObjectExpression') return;
    let hdrKey = null;
    let hdrValNode = null;
    for (const prop of objNode.properties) {
      if (prop.type !== 'ObjectProperty' || !prop.key) continue;
      const propName = prop.key.name || prop.key.value;
      if (propName === 'key') {
        hdrKey = getAstStringLiteralValue(prop.value);
      } else if (propName === 'value') {
        hdrValNode = prop.value;
      }
    }
    if (!hdrKey) return;
    const hdrValStr = getAstStringLiteralValue(hdrValNode);
    const hdrIdentifier = hdrValNode && hdrValNode.type === 'Identifier' ? hdrValNode.name : null;
    headerEntries.set(hdrKey, {
      value: hdrValStr,
      identifier: hdrIdentifier,
      isConditionalNonDev,
    });
  }

  function inspectCspTemplateNode(node) {
    if (!node) return;
    if (node.type === 'TemplateLiteral') {
      cspStaticJoined = node.quasis
        .map((q) => String(q.value.cooked ?? q.value.raw ?? ''))
        .join(' ');
      for (const expr of node.expressions || []) {
        if (expr.type === 'ConditionalExpression') {
          const testIsDev =
            expr.test && expr.test.type === 'Identifier' && expr.test.name === 'isDev';
          const consVal = getAstStringLiteralValue(expr.consequent) || '';
          const altVal = getAstStringLiteralValue(expr.alternate) || '';
          if ((consVal.includes("'unsafe-eval'") || altVal.includes("'unsafe-eval'")) && (!testIsDev || altVal.includes("'unsafe-eval'"))) {
            hasUngatedUnsafeEval = true;
          }
          if ((consVal.includes("'unsafe-inline'") || altVal.includes("'unsafe-inline'")) && (!testIsDev || altVal.includes("'unsafe-inline'"))) {
            hasProductionScriptUnsafeInline = true;
          }
        } else {
          const exprText = getAstStringLiteralValue(expr) || '';
          if (exprText.includes("'unsafe-eval'")) {
            hasUngatedUnsafeEval = true;
          }
          if (exprText.includes("'unsafe-inline'")) {
            hasProductionScriptUnsafeInline = true;
          }
        }
      }
      if (cspStaticJoined.includes("'unsafe-eval'")) {
        hasUngatedUnsafeEval = true;
      }
      const staticScriptSrc = extractCspDirective(cspStaticJoined, 'script-src');
      if (staticScriptSrc.includes("'unsafe-inline'")) {
        hasProductionScriptUnsafeInline = true;
      }
    }
  }

  traverse(ast, {
    ObjectMethod(pathNode) {
      if (pathNode.node.key && (pathNode.node.key.name || pathNode.node.key.value) === 'headers') {
        foundHeadersMethod = true;
        pathNode.traverse({
          VariableDeclarator(varPath) {
            if (varPath.node.id && varPath.node.id.name === 'cspHeader') {
              let init = varPath.node.init;
              while (init && init.type === 'CallExpression' && init.callee && init.callee.type === 'MemberExpression') {
                init = init.callee.object;
              }
              inspectCspTemplateNode(init);
            } else if (varPath.node.id && varPath.node.id.name === 'publicIsrCspHeader') {
              let init = varPath.node.init;
              while (init && init.type === 'CallExpression' && init.callee && init.callee.type === 'MemberExpression') {
                init = init.callee.object;
              }
              if (init && init.type === 'TemplateLiteral') {
                publicIsrCspStaticJoined = init.quasis
                  .map((q) => String(q.value.cooked ?? q.value.raw ?? ''))
                  .join(' ');
                if (publicIsrCspStaticJoined.includes("'unsafe-eval'")) {
                  hasPublicIsrUngatedUnsafeEval = true;
                }
                for (const expr of init.expressions || []) {
                  if (expr.type === 'ConditionalExpression') {
                    const testIsDev =
                      expr.test && expr.test.type === 'Identifier' && expr.test.name === 'isDev';
                    const consVal = getAstStringLiteralValue(expr.consequent) || '';
                    const altVal = getAstStringLiteralValue(expr.alternate) || '';
                    if ((consVal.includes("'unsafe-eval'") || altVal.includes("'unsafe-eval'")) && (!testIsDev || altVal.includes("'unsafe-eval'"))) {
                      hasPublicIsrUngatedUnsafeEval = true;
                    }
                  } else if ((getAstStringLiteralValue(expr) || '').includes("'unsafe-eval'")) {
                    hasPublicIsrUngatedUnsafeEval = true;
                  }
                }
              }
            } else if (
              varPath.node.id &&
              varPath.node.id.name === 'publicIsrPrefixes' &&
              varPath.node.init &&
              varPath.node.init.type === 'ArrayExpression'
            ) {
              foundPublicIsrHeaderRules = true;
              for (const el of varPath.node.init.elements || []) {
                const prefixVal = getAstStringLiteralValue(el);
                if (!prefixVal || !allowedPublicIsrSources.has(prefixVal)) {
                  publicIsrPrefixArrayOk = false;
                }
              }
            }
          },
          ObjectExpression(objPath) {
            let sourceVal = null;
            for (const prop of objPath.node.properties) {
              if (prop.type === 'ObjectProperty' && prop.key && (prop.key.name || prop.key.value) === 'source') {
                sourceVal = getAstStringLiteralValue(prop.value);
                if (sourceVal === '/(.*)') {
                  hasGlobalCatchAllSource = true;
                }
              }
            }
            if (sourceVal && !allowedPublicIsrSources.has(sourceVal)) {
              for (const prop of objPath.node.properties) {
                if (
                  prop.type === 'ObjectProperty' &&
                  prop.key &&
                  (prop.key.name || prop.key.value) === 'headers' &&
                  prop.value &&
                  prop.value.type === 'ArrayExpression'
                ) {
                  for (const hObj of prop.value.elements || []) {
                    if (hObj && hObj.type === 'ObjectExpression') {
                      for (const hp of hObj.properties || []) {
                        if (
                          hp.type === 'ObjectProperty' &&
                          hp.key &&
                          (hp.key.name || hp.key.value) === 'value' &&
                          hp.value &&
                          hp.value.type === 'Identifier' &&
                          hp.value.name === 'publicIsrCspHeader'
                        ) {
                          publicIsrPrefixArrayOk = false;
                        }
                      }
                    }
                  }
                }
              }
            }
            const inNonDevIf = Boolean(
              objPath.findParent(
                (p) =>
                  p.isIfStatement() &&
                  p.node.test &&
                  p.node.test.type === 'UnaryExpression' &&
                  p.node.test.operator === '!' &&
                  p.node.test.argument &&
                  p.node.test.argument.name === 'isDev'
              )
            );
            recordHeaderPair(objPath.node, inNonDevIf);
          },
        });
      }
    },
  });

  if (!foundHeadersMethod) {
    violations.push('next.config.ts must export async headers() returning OWASP HTTP security headers.');
    return violations;
  }
  if (!hasGlobalCatchAllSource) {
    violations.push('next.config.ts headers() must apply global security headers to wildcard source "/(.*)".');
  }

  for (const hdr of REQUIRED_SECURITY_HEADERS) {
    if (!headerEntries.has(hdr)) {
      violations.push(`Missing mandatory OWASP HTTP security header: ${hdr}`);
    }
  }

  const xFrame = headerEntries.get('X-Frame-Options');
  if (xFrame && xFrame.value !== 'DENY') {
    violations.push(
      `Clickjacking policy violation: X-Frame-Options must be "DENY" to match frame-ancestors 'none' (found "${xFrame.value || 'dynamic'}").`
    );
  }
  const nosniff = headerEntries.get('X-Content-Type-Options');
  if (nosniff && nosniff.value !== 'nosniff') {
    violations.push(`X-Content-Type-Options must be "nosniff" (found "${nosniff.value || 'dynamic'}").`);
  }
  const coop = headerEntries.get('Cross-Origin-Opener-Policy');
  if (coop && coop.value !== 'same-origin') {
    violations.push(`Cross-Origin-Opener-Policy must be "same-origin" (found "${coop.value || 'dynamic'}").`);
  }
  const hsts = headerEntries.get('Strict-Transport-Security');
  if (hsts && (!hsts.isConditionalNonDev || !String(hsts.value || '').includes('max-age=63072000'))) {
    violations.push('Strict-Transport-Security must enforce max-age=63072000; includeSubDomains; preload inside (!isDev).');
  }

  if (
    !cspStaticJoined.includes("default-src 'self'") ||
    !cspStaticJoined.includes("object-src 'none'") ||
    !cspStaticJoined.includes("frame-ancestors 'none'") ||
    !cspStaticJoined.includes("form-action 'self'") ||
    !cspStaticJoined.includes("base-uri 'self'")
  ) {
    violations.push(
      "CSP header must enforce \"default-src 'self'\", \"object-src 'none'\", \"frame-ancestors 'none'\", \"form-action 'self'\", and \"base-uri 'self'\"."
    );
  }
  const staticWorkerSrc = extractCspDirective(cspStaticJoined, 'worker-src');
  if (!staticWorkerSrc.includes("'self'") || !staticWorkerSrc.includes('blob:')) {
    violations.push(
      "CSP header must declare \"worker-src 'self' blob:\" so strict-dynamic script-src does not break Service Worker or Web Worker execution."
    );
  }
  if (hasUngatedUnsafeEval) {
    violations.push("CSP 'unsafe-eval' must be strictly gated behind isDev (never active in production).");
  }
  if (hasProductionScriptUnsafeInline) {
    violations.push(
      "CSP script-src must not contain 'unsafe-inline' in production (use per-request nonces in src/proxy.ts)."
    );
  }
  if (foundPublicIsrHeaderRules) {
    if (!publicIsrPrefixArrayOk) {
      violations.push(
        "publicIsrCspHeader ('unsafe-inline') may only target explicit zero-auth (public) discovery hub prefixes."
      );
    }
    if (hasPublicIsrUngatedUnsafeEval) {
      violations.push(
        "publicIsrCspHeader 'unsafe-eval' must be strictly gated behind isDev (never active in production)."
      );
    }
    if (
      publicIsrCspStaticJoined &&
      (!publicIsrCspStaticJoined.includes("default-src 'self'") ||
        !publicIsrCspStaticJoined.includes("object-src 'none'") ||
        !publicIsrCspStaticJoined.includes("frame-ancestors 'none'") ||
        !publicIsrCspStaticJoined.includes("form-action 'self'") ||
        !publicIsrCspStaticJoined.includes("base-uri 'self'"))
    ) {
      violations.push(
        "publicIsrCspHeader must enforce default-src 'self', object-src 'none', frame-ancestors 'none', form-action 'self', and base-uri 'self'."
      );
    }
  }

  return violations;
}

function auditProductionSecurityHeaderMap(headerMap, prefixLabel, options = {}) {
  const requirePrivacyHeaders = Boolean(options.requirePrivacyHeaders);
  const allowPublicIsrScriptInline = Boolean(options.allowPublicIsrScriptInline);
  const violations = [];

  if (headerMap.get('x-frame-options') !== 'DENY') {
    violations.push(
      `${prefixLabel} X-Frame-Options must be "DENY" (got "${headerMap.get('x-frame-options') || 'missing'}").`
    );
  }
  if (headerMap.get('x-content-type-options') !== 'nosniff') {
    violations.push(`${prefixLabel} X-Content-Type-Options must be "nosniff".`);
  }
  if (headerMap.get('cross-origin-opener-policy') !== 'same-origin') {
    violations.push(`${prefixLabel} Cross-Origin-Opener-Policy must be "same-origin".`);
  }
  if (!String(headerMap.get('strict-transport-security') || '').includes('max-age=63072000')) {
    violations.push(
      `${prefixLabel} must include production Strict-Transport-Security (max-age=63072000).`
    );
  }
  if (requirePrivacyHeaders) {
    if (!headerMap.get('referrer-policy')) {
      violations.push(`${prefixLabel}: missing Referrer-Policy header.`);
    }
    if (!headerMap.get('permissions-policy')) {
      violations.push(`${prefixLabel}: missing Permissions-Policy header.`);
    }
  }
  const csp = String(headerMap.get('content-security-policy') || '');
  if (
    !csp.includes("default-src 'self'") ||
    !csp.includes("object-src 'none'") ||
    !csp.includes("frame-ancestors 'none'") ||
    !csp.includes("form-action 'self'") ||
    !csp.includes("base-uri 'self'")
  ) {
    violations.push(
      `${prefixLabel} CSP is missing required default-src/object-src/frame-ancestors/form-action/base-uri directives.`
    );
  }
  const workerSrc = extractCspDirective(csp, 'worker-src');
  if (!workerSrc.includes("'self'") || !workerSrc.includes('blob:')) {
    violations.push(`${prefixLabel} CSP must declare "worker-src 'self' blob:".`);
  }
  if (csp.includes("'unsafe-eval'")) {
    violations.push(`${prefixLabel} production CSP must not contain 'unsafe-eval'.`);
  }
  const scriptSrc = extractCspDirective(csp, 'script-src');
  if (!allowPublicIsrScriptInline && scriptSrc.includes("'unsafe-inline'")) {
    violations.push(`${prefixLabel} production CSP script-src must not contain 'unsafe-inline'.`);
  }
  if (headerMap.has('x-powered-by')) {
    violations.push(`${prefixLabel} must not expose "X-Powered-By" framework header.`);
  }

  return violations;
}

/**
 * Verifies compiled `.next/routes-manifest.json` preserves production HTTP security headers.
 */
function validateNextBuildHeaderManifest(manifestPath, rootDir = path.resolve(__dirname, '../..')) {
  const violations = [];
  if (!fs.existsSync(manifestPath)) {
    violations.push(`Missing compiled Next.js routes manifest at ${path.relative(rootDir, manifestPath)}.`);
    return violations;
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  } catch (err) {
    violations.push(`Failed to parse ${path.relative(rootDir, manifestPath)}: ${err.message}`);
    return violations;
  }

  const catchAllRule = Array.isArray(manifest.headers)
    ? manifest.headers.find((entry) => entry && entry.source === '/(.*)')
    : null;
  if (!catchAllRule || !Array.isArray(catchAllRule.headers)) {
    violations.push('Compiled .next/routes-manifest.json is missing global source "/(.*)" security headers rule.');
    return violations;
  }

  const headerMap = new Map();
  for (const h of catchAllRule.headers) {
    if (h && typeof h.key === 'string') {
      headerMap.set(h.key.toLowerCase(), String(h.value || ''));
    }
  }

  return auditProductionSecurityHeaderMap(headerMap, 'Compiled manifest', {
    requirePrivacyHeaders: false,
  });
}

/**
 * Audits `package-lock.json` and `package.json` for SHA-512 SRI integrity, HTTPS npm registry
 * origins, specifier synchronization, and forbidden lifecycle execution hooks.
 */
function validatePackageLockAndLifecycle(lockData, pkgData) {
  const lockViolations = [];
  if (!lockData || typeof lockData !== 'object') {
    lockViolations.push('Missing or invalid package-lock.json payload.');
    return lockViolations;
  }
  if (!pkgData || typeof pkgData !== 'object') {
    lockViolations.push('Missing or invalid package.json payload.');
    return lockViolations;
  }

  if (typeof lockData.lockfileVersion !== 'number' || lockData.lockfileVersion < 3) {
    lockViolations.push(`package-lock.json lockfileVersion must be >= 3 (found ${lockData.lockfileVersion}).`);
  }

  for (const hookName of BANNED_LIFECYCLE_HOOKS) {
    if (pkgData.scripts && pkgData.scripts[hookName]) {
      lockViolations.push(
        `Unauthorized npm lifecycle script "${hookName}" in package.json (Supply-chain execution risk). Only "prepare": "husky" is permitted.`
      );
    }
  }
  if (pkgData.scripts && pkgData.scripts.prepare && pkgData.scripts.prepare !== 'husky') {
    lockViolations.push(
      `Unexpected "prepare" script in package.json: "${pkgData.scripts.prepare}" (expected "husky").`
    );
  }

  const packagesMap = lockData.packages || {};
  const rootLockEntry = packagesMap[''] || {};
  const expectedDeps = {
    ...(pkgData.dependencies || {}),
    ...(pkgData.devDependencies || {}),
  };
  const lockedRootDeps = {
    ...(rootLockEntry.dependencies || {}),
    ...(rootLockEntry.devDependencies || {}),
  };

  for (const [depName, spec] of Object.entries(expectedDeps)) {
    if (lockedRootDeps[depName] !== spec) {
      lockViolations.push(
        `package.json specifier for "${depName}" (${spec}) is out of sync with package-lock.json (${lockedRootDeps[depName] || 'missing'}).`
      );
    }
  }

  const isWorkspaceDeclare =
    Boolean(pkgData.workspaces) &&
    (!Array.isArray(pkgData.workspaces) || pkgData.workspaces.length > 0);

  function hasVerifiedBundledAncestor(pkgKey, pkgMeta) {
    if (!pkgMeta || (pkgMeta.inBundle !== true && pkgMeta.bundled !== true)) {
      return false;
    }
    let curKey = pkgKey;
    const seen = new Set([curKey]);
    while (true) {
      const nestedMarkerIdx = curKey.lastIndexOf('/node_modules/');
      if (nestedMarkerIdx <= 0) return false;
      const parentKey = curKey.slice(0, nestedMarkerIdx);
      if (seen.has(parentKey)) return false;
      seen.add(parentKey);
      const parentMeta = packagesMap[parentKey];
      if (!parentMeta || typeof parentMeta !== 'object') return false;
      if (parentMeta.inBundle === true || parentMeta.bundled === true) {
        curKey = parentKey;
        continue;
      }
      return (
        Boolean(parentMeta.resolved) &&
        String(parentMeta.resolved).startsWith('https://registry.npmjs.org/') &&
        Boolean(parentMeta.integrity) &&
        String(parentMeta.integrity).startsWith('sha512-')
      );
    }
  }

  for (const [pkgKey, pkgMeta] of Object.entries(packagesMap)) {
    if (pkgKey === '' || !pkgMeta || typeof pkgMeta !== 'object') continue;
    if (
      pkgMeta.hasInstallScript === true &&
      !ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES.has(pkgKey)
    ) {
      lockViolations.push(
        `Package "${pkgKey}" declares an unexpected npm install script ("hasInstallScript": true). Audit and allowlist explicitly if required.`
      );
    }
    const deniedLicense = findBannedPackageLicense(pkgMeta);
    if (deniedLicense) {
      lockViolations.push(
        `Package "${pkgKey}" uses denied copyleft license "${deniedLicense}" (denied policy: GPL/AGPL).`
      );
    }
    const isExemptWorkspaceLink = pkgMeta.link === true && isWorkspaceDeclare;
    const isExemptBundledChild = hasVerifiedBundledAncestor(pkgKey, pkgMeta);
    if (!isExemptWorkspaceLink && !isExemptBundledChild) {
      if (!pkgMeta.resolved || !String(pkgMeta.resolved).startsWith('https://registry.npmjs.org/')) {
        lockViolations.push(
          `Package "${pkgKey}" ${pkgMeta.resolved ? `resolves from untrusted or non-HTTPS registry: ${pkgMeta.resolved}` : 'is missing a registry "resolved" URL.'}`
        );
      }
      if (!pkgMeta.integrity || !String(pkgMeta.integrity).startsWith('sha512-')) {
        lockViolations.push(
          `Package "${pkgKey}" is missing a valid SHA-512 SRI integrity digest.`
        );
      }
    }
  }

  return lockViolations;
}

/**
 * Audits `.github/workflows/*.yml` definitions for explicit `permissions:`, anti-`pull_request_target`
 * escalation, immutable 40-char commit-SHA `uses:` pins, and safe shell input handling.
 */
function validateGitHubWorkflowSecurity(workflowsDir, rootDir = path.resolve(__dirname, '../..')) {
  const workflowViolations = [];
  if (!fs.existsSync(workflowsDir)) {
    return workflowViolations;
  }

  for (const wfEntry of fs.readdirSync(workflowsDir)) {
    if (!/\.ya?ml$/i.test(wfEntry)) continue;
    const wfPath = path.join(workflowsDir, wfEntry);
    const relWf = path.relative(rootDir, wfPath).replace(/\\/g, '/');
    const wfContent = fs.readFileSync(wfPath, 'utf-8');

    if (!/^permissions\s*:/m.test(wfContent)) {
      workflowViolations.push(
        `${relWf}: Missing explicit top-level "permissions:" block (least-privilege GitHub token scope required).`
      );
    }
    if (
      /\bpull_request_target\b/.test(wfContent) &&
      (/(?:contents|pull-requests|security-events):\s*write\b/i.test(wfContent) ||
        /\bgithub\.event\.pull_request\.head\b/i.test(wfContent))
    ) {
      workflowViolations.push(
        `${relWf}: Combining "pull_request_target" with write permissions or PR head checkout risks untrusted fork escalation.`
      );
    }
    if (
      (wfEntry === 'r2-sync.yml' || wfEntry === 'r2-content-scan.yml') &&
      /\bSUPABASE_SERVICE_ROLE_KEY\b/.test(wfContent)
    ) {
      workflowViolations.push(
        `${relWf}: Least-privilege violation — "${wfEntry}" must not inject SUPABASE_SERVICE_ROLE_KEY (use NEXT_PUBLIC_SUPABASE_ANON_KEY or R2-only credentials).`
      );
    }
    if (wfEntry === 'dependency-review.yml') {
      for (const requiredSpdx of ['GPL-2.0-only', 'GPL-3.0-only', 'AGPL-3.0-only', 'AGPL-3.0-or-later']) {
        if (!wfContent.includes(requiredSpdx)) {
          workflowViolations.push(
            `${relWf}: deny-licenses must include explicit SPDX identifier "${requiredSpdx}".`
          );
        }
      }
    }

    const lines = wfContent.split(/\r?\n/);
    const jobsStartIdx = lines.findIndex((l) => /^jobs\s*:/i.test(l));
    const topLevelSection =
      jobsStartIdx >= 0 ? lines.slice(0, jobsStartIdx).join('\n') : wfContent;
    const topLevelHasGhRepo = /\bGH_REPO\s*:/.test(topLevelSection);
    const workflowJobs = new Map();
    if (jobsStartIdx >= 0) {
      let currentJobName = null;
      let currentJobLines = [];
      for (let i = jobsStartIdx + 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() && !line.trim().startsWith('#') && !/^\s/.test(line)) {
          break;
        }
        const jobHeaderMatch = line.match(/^  ([A-Za-z0-9_-]+)\s*:/);
        if (jobHeaderMatch) {
          if (currentJobName) {
            workflowJobs.set(currentJobName, currentJobLines.join('\n'));
          }
          currentJobName = jobHeaderMatch[1];
          currentJobLines = [line];
        } else if (currentJobName) {
          currentJobLines.push(line);
        }
      }
      if (currentJobName) {
        workflowJobs.set(currentJobName, currentJobLines.join('\n'));
      }
    }

    if (workflowJobs.size > 0) {
      for (const [jobName, jobBlock] of workflowJobs.entries()) {
        const jobHasCheckout = /\buses\s*:\s*actions\/checkout@/i.test(jobBlock);
        if (!jobHasCheckout) {
          const ghContextCmdMatch = jobBlock.match(/\bgh\s+(release|issue|pr|run|workflow|cache)\b/i);
          if (
            ghContextCmdMatch &&
            !topLevelHasGhRepo &&
            !/\bGH_REPO\s*:/.test(jobBlock) &&
            !/(?:^|\s)(?:--repo|-R)(?:\s|=)/m.test(jobBlock)
          ) {
            workflowViolations.push(
              `${relWf}: Zero-checkout workflow runs "gh ${ghContextCmdMatch[1]}" without "GH_REPO:" or "--repo"/"-R" (job "${jobName}" fails outside a .git workspace).`
            );
          }
        }
      }
    } else {
      const hasCheckout = /\buses\s*:\s*actions\/checkout@/i.test(wfContent);
      if (!hasCheckout) {
        const ghContextCmdMatch = wfContent.match(/\bgh\s+(release|issue|pr|run|workflow|cache)\b/i);
        if (
          ghContextCmdMatch &&
          !/\bGH_REPO\s*:/.test(wfContent) &&
          !/(?:^|\s)(?:--repo|-R)(?:\s|=)/m.test(wfContent)
        ) {
          workflowViolations.push(
            `${relWf}: Zero-checkout workflow runs "gh ${ghContextCmdMatch[1]}" without "GH_REPO:" or "--repo"/"-R" (fails outside a .git workspace).`
          );
        }
      }
    }

    const usesMatches = [...wfContent.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)];
    for (const m of usesMatches) {
      const actionRef = m[1];
      if (actionRef.startsWith('./') || actionRef.startsWith('.\\')) continue;
      if (!/@[0-9a-f]{40}$/i.test(actionRef)) {
        workflowViolations.push(
          `${relWf}: Unpinned mutable GitHub Action reference "${actionRef}" in uses:. Pin to an immutable 40-character commit SHA.`
        );
      }
    }

    // Enforce `persist-credentials: false` on every `actions/checkout@` step
    for (let i = 0; i < lines.length; i++) {
      const checkoutMatch = lines[i].match(/^(\s*)(?:-\s*)?uses:\s*actions\/checkout@/i);
      if (!checkoutMatch) continue;
      const stepBaseIndent = checkoutMatch[1].length;
      let hasPersistFalse = false;
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        if (!nextLine.trim() || nextLine.trim().startsWith('#')) continue;
        const nextIndent = nextLine.match(/^(\s*)/)[1].length;
        if (nextIndent < stepBaseIndent) break;
        if (nextIndent === stepBaseIndent && /^\s*-\s+/.test(nextLine)) break;
        if (nextIndent <= stepBaseIndent && /^\s*(?:-\s*)?(?:name|uses|run):/.test(nextLine)) break;
        if (/^\s*persist-credentials:\s*false\b/i.test(nextLine)) {
          hasPersistFalse = true;
          break;
        }
      }
      if (!hasPersistFalse) {
        workflowViolations.push(
          `${relWf}:${i + 1}: actions/checkout step must set "persist-credentials: false" to prevent GITHUB_TOKEN persistence in .git/config.`
        );
      }
    }

    if (/\bpermissions\s*:\s*write-all\b/i.test(wfContent)) {
      workflowViolations.push(
        `${relWf}: Broad "permissions: write-all" is forbidden. Declare least-privilege read/write scopes explicitly.`
      );
    }
    const topLevelPermLines = [];
    const wfLinesForPerm = wfContent.split(/\r?\n/);
    for (let pi = 0; pi < wfLinesForPerm.length; pi++) {
      const pLine = wfLinesForPerm[pi];
      if (/^jobs\s*:/i.test(pLine)) break;
      const topPermMatch = pLine.match(/^permissions\s*:(.*)$/i);
      if (topPermMatch) {
        if (topPermMatch[1].trim()) {
          topLevelPermLines.push(topPermMatch[1].trim());
        }
        for (let pj = pi + 1; pj < wfLinesForPerm.length; pj++) {
          const nextP = wfLinesForPerm[pj];
          if (!nextP.trim() || nextP.trim().startsWith('#')) continue;
          if (!/^\s/.test(nextP)) break;
          topLevelPermLines.push(nextP.replace(/#.*$/, '').trim());
        }
        break;
      }
    }
    const topLevelPermBlock = topLevelPermLines.join('\n');
    const topHasAnyWrite = /(?:^|[\s{,])(?:[a-z-]+)\s*:\s*write\b|\bwrite-all\b/im.test(
      topLevelPermBlock
    );
    const topHasContentsWrite = /(?:^|[\s{,])contents\s*:\s*write\b/im.test(topLevelPermBlock);
    if (topHasAnyWrite) {
      workflowViolations.push(
        `${relWf}: Top-level permissions must remain read-only (grant write permissions strictly to the isolated job).`
      );
    }

    let inRunBlock = false;
    let runIndent = 0;
    let runBufferLines = [];
    const untrustedExprInnerPattern =
      /(?:^|[^A-Za-z0-9_.])(?:inputs\.|steps\.[A-Za-z0-9_-]+\.outputs\.|needs\.[A-Za-z0-9_-]+\.outputs\.|github\.(?:ref\b|head_ref\b|ref_name\b|event\.(?:inputs|issue|pull_request|comment|discussion|commits|head_commit|workflow_run|review|release|pages|client_payload|label|sender)\b))/i;

    function flushRunBuffer(isBlockScalar) {
      if (runBufferLines.length === 0) return;
      const combinedRun = runBufferLines.map((entry) => entry.text).join('\n');
      const kindLabel = isBlockScalar ? 'script block' : 'command';
      for (const exprMatch of combinedRun.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
        const inner = exprMatch[1] || '';
        if (untrustedExprInnerPattern.test(inner)) {
          const offsetBefore = combinedRun.slice(0, exprMatch.index).split('\n').length - 1;
          const reportLine = runBufferLines[Math.min(offsetBefore, runBufferLines.length - 1)].lineNum;
          workflowViolations.push(
            `${relWf}:${reportLine}: Direct untrusted GitHub context expression inside "run:" ${kindLabel} (Shell Injection risk). Bind to "env:" first.`
          );
        }
      }
      runBufferLines = [];
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const runMatch = line.match(/^(\s*)(-\s+)?run:\s*(.*)$/);
      if (runMatch) {
        flushRunBuffer(inRunBlock);
        const inlineRun = runMatch[3].trim();
        if (/^[|>](?:[+-]?\d*|\d+[+-]?)(?:\s+#.*)?$/.test(inlineRun)) {
          inRunBlock = true;
          runIndent = runMatch[1].length + (runMatch[2] ? runMatch[2].length : 0);
          continue;
        }
        inRunBlock = false;
        runBufferLines = [{ lineNum: i + 1, text: inlineRun }];
        flushRunBuffer(false);
      } else if (inRunBlock) {
        const currentIndentMatch = line.match(/^(\s*)\S/);
        if (currentIndentMatch && currentIndentMatch[1].length <= runIndent) {
          inRunBlock = false;
          flushRunBuffer(true);
          i -= 1;
          continue;
        }
        runBufferLines.push({ lineNum: i + 1, text: line });
      }
    }
    flushRunBuffer(inRunBlock);

    // Reject bare `always()` conditions without `!cancelled()` so aborted workflows cannot still execute post/publish steps
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*(?:-\s*)?if\s*:/.test(line) && /\balways\s*\(\s*\)/.test(line) && !/\bcancelled\s*\(\s*\)/.test(line)) {
        workflowViolations.push(
          `${relWf}:${i + 1}: Bare "always()" in if: without "!cancelled()" allows cancelled runs to execute cleanup/publish steps.`
        );
      }
    }

    // Require --require-checksum and refs/heads/master gating when catalog-sync consumes/publishes catalog-cache
    if (wfEntry === 'catalog-sync.yml') {
      if (wfContent.includes('--reconcile-formats=') && !wfContent.includes('--require-checksum')) {
        workflowViolations.push(
          `${relWf}: Restored catalog snapshot consumption must enforce --require-checksum.`
        );
      }
      const publishCacheBlock = workflowJobs.get('publish-cache');
      if (publishCacheBlock && !publishCacheBlock.includes('refs/heads/master')) {
        workflowViolations.push(
          `${relWf}: publish-cache job must restrict catalog-cache updates strictly to refs/heads/master.`
        );
      }
    }

    // Ensure release.yml never runs `npm run verify` inside a job with contents: write permissions
    if (wfEntry === 'release.yml' && workflowJobs.size > 0) {
      for (const [jobName, jobBlock] of workflowJobs.entries()) {
        if (
          /\bnpm\s+run\s+verify\b/.test(jobBlock) &&
          (topHasContentsWrite || /\bcontents\s*:\s*write\b/.test(jobBlock))
        ) {
          workflowViolations.push(
            `${relWf}: Verification job "${jobName}" running "npm run verify" must not execute with contents: write permissions.`
          );
        }
      }
    }
  }

  // Validate Dependabot cooldown policy when dependabot.yml exists beside workflows/
  const dependabotPath = path.join(path.dirname(workflowsDir), 'dependabot.yml');
  if (fs.existsSync(dependabotPath)) {
    const relDependabot = path.relative(rootDir, dependabotPath).replace(/\\/g, '/');
    const depContent = fs.readFileSync(dependabotPath, 'utf-8');
    const ecosystemBlocks = depContent.split(/^\s*-\s+package-ecosystem\s*:/m).slice(1);
    ecosystemBlocks.forEach((block, idx) => {
      if (!/^\s*cooldown\s*:/m.test(block) || !/^\s*default-days\s*:\s*[1-9]\d*/m.test(block)) {
        workflowViolations.push(
          `${relDependabot}: package-ecosystem entry #${idx + 1} must configure cooldown.default-days >= 1.`
        );
      }
    });
  }

  return workflowViolations;
}

function statementContainsEarlyReturn(stmt) {
  let hasReturn = false;
  let hasRespondWith = false;
  visitAstNodes(stmt, (node) => {
    if (node.type === 'ReturnStatement') {
      hasReturn = true;
    } else if (node.type === 'CallExpression') {
      const { methodName } = getCallCalleeParts(node);
      if (methodName === 'respondWith') {
        hasRespondWith = true;
      }
    }
  });
  return hasReturn && !hasRespondWith;
}

function statementBypassesAppShellCache(stmt) {
  let hasReturn = false;
  let hasCacheAccess = false;
  const cacheCallNames = new Set([
    'open',
    'put',
    'add',
    'addAll',
    'match',
    'putDynamicCacheEntry',
    'warmStaticAssetsFromHtmlResponse',
  ]);
  visitAstNodes(stmt, (node) => {
    if (node.type === 'ReturnStatement') {
      hasReturn = true;
    } else if (node.type === 'CallExpression') {
      const { objectName, methodName } = getCallCalleeParts(node);
      if (
        objectName === 'caches' ||
        ((objectName === 'cache' || objectName === null) && cacheCallNames.has(methodName))
      ) {
        hasCacheAccess = true;
      }
    }
  });
  return hasReturn && !hasCacheAccess;
}

function expressionContainsSubnode(expr, predicate) {
  let matched = false;
  visitAstNodes(expr, (node) => {
    if (predicate(node)) {
      matched = true;
      return false;
    }
  });
  return matched;
}

function isOriginEqualityOrInequality(node, expectNegation = true) {
  if (!node || node.type !== 'BinaryExpression') return false;
  const op = node.operator;
  const isNeq = op === '!==' || op === '!=';
  const isEq = op === '===' || op === '==';
  if (expectNegation ? !isNeq : !(isNeq || isEq)) return false;

  const isMemberNamed = (n, propName) => {
    const u = unwrapTsExpressions(n);
    return u && u.type === 'MemberExpression' && getMemberPropertyName(u) === propName;
  };
  const isLocationOrigin = (n) => {
    const u = unwrapTsExpressions(n);
    if (!u || u.type !== 'MemberExpression' || getMemberPropertyName(u) !== 'origin') return false;
    const obj = unwrapTsExpressions(u.object);
    if (!obj) return false;
    if (obj.type === 'Identifier' && obj.name === 'location') return true;
    if (obj.type === 'MemberExpression' && getMemberPropertyName(obj) === 'location') {
      const root = unwrapTsExpressions(obj.object);
      return Boolean(root && root.type === 'Identifier' && root.name === 'self');
    }
    return false;
  };

  return (
    (isMemberNamed(node.left, 'origin') && isLocationOrigin(node.right)) ||
    (isMemberNamed(node.right, 'origin') && isLocationOrigin(node.left))
  );
}

function isGetMethodGuardTest(testNode) {
  return expressionContainsSubnode(testNode, (node) => {
    if (
      node.type === 'BinaryExpression' &&
      (node.operator === '!==' || node.operator === '!=')
    ) {
      const checkPair = (memberSide, strSide) => {
        const m = unwrapTsExpressions(memberSide);
        return (
          m &&
          m.type === 'MemberExpression' &&
          getMemberPropertyName(m) === 'method' &&
          getAstStringLiteralValue(strSide) === 'GET'
        );
      };
      return checkPair(node.left, node.right) || checkPair(node.right, node.left);
    }
    if (node.type === 'UnaryExpression' && node.operator === '!') {
      const arg = unwrapTsExpressions(node.argument);
      if (
        arg &&
        arg.type === 'BinaryExpression' &&
        (arg.operator === '===' || arg.operator === '==')
      ) {
        const checkPair = (memberSide, strSide) => {
          const m = unwrapTsExpressions(memberSide);
          return (
            m &&
            m.type === 'MemberExpression' &&
            getMemberPropertyName(m) === 'method' &&
            getAstStringLiteralValue(strSide) === 'GET'
          );
        };
        return checkPair(arg.left, arg.right) || checkPair(arg.right, arg.left);
      }
    }
    return false;
  });
}

function isPathnameStartsWithTest(testNode, prefix) {
  return expressionContainsSubnode(testNode, (node) => {
    if (node.type !== 'CallExpression') return false;
    const { objectNode, methodName } = getCallCalleeParts(node);
    if (methodName !== 'startsWith' || !objectNode || objectNode.type !== 'MemberExpression') {
      return false;
    }
    if (getMemberPropertyName(objectNode) !== 'pathname') return false;
    return getAstStringLiteralValue(node.arguments && node.arguments[0]) === prefix;
  });
}

/**
 * Audits `public/sw.js` via Babel AST for mandatory GET-only interception, `/auth/callback`
 * isolation, cross-origin pass-through, bounded `CACHE_URLS` sanitization, and dangerous primitive bans.
 */
function validateServiceWorkerSecurity(swCode) {
  const swViolations = [];
  if (typeof swCode !== 'string') {
    swViolations.push('Service Worker (public/sw.js) source must be a string.');
    return swViolations;
  }

  const { ast, error } = parseSecurityModuleAst(swCode, {
    sourceType: 'unambiguous',
    plugins: [],
  });
  if (error || !ast) {
    swViolations.push(
      `Failed to parse Service Worker (public/sw.js) AST: ${error ? error.message : 'Unknown error'}`
    );
    return swViolations;
  }

  const moduleFns = collectModuleFunctionsMap(ast);
  const numericConsts = new Map();
  const fetchHandlers = [];
  const messageHandlers = [];

  visitAstNodes(ast, (node) => {
    if (
      node.type === 'VariableDeclarator' &&
      node.id &&
      node.id.type === 'Identifier' &&
      node.init &&
      node.init.type === 'NumericLiteral'
    ) {
      numericConsts.set(node.id.name, node.init.value);
    }

    if (node.type === 'CallExpression') {
      const { objectName, methodName } = getCallCalleeParts(node);
      if (
        methodName === 'addEventListener' &&
        (objectName === null || objectName === 'self' || objectName === 'globalThis') &&
        Array.isArray(node.arguments) &&
        node.arguments.length >= 2
      ) {
        const eventType = getAstStringLiteralValue(node.arguments[0]);
        const handler = unwrapTsExpressions(node.arguments[1]);
        const resolvedHandler =
          isAstFunctionNode(handler)
            ? handler
            : handler && handler.type === 'Identifier'
              ? moduleFns.get(handler.name)
              : null;

        if (eventType === 'fetch' && resolvedHandler) {
          fetchHandlers.push(resolvedHandler);
        } else if (eventType === 'message' && resolvedHandler) {
          messageHandlers.push(resolvedHandler);
        }
      }
    }
  });

  const reachableFetchNodes = collectReachableFunctionNodes(fetchHandlers, moduleFns);
  let hasGetBypassGuard = false;
  let hasCrossOriginBypassGuard = false;
  let hasAuthPathBypassGuard = false;
  let hasCoversBypassGuard = false;
  let hasOgBypassGuard = false;

  for (const fnNode of reachableFetchNodes) {
    visitAstNodes(fnNode, (node) => {
      if (node.type === 'IfStatement' && statementContainsEarlyReturn(node.consequent)) {
        if (isGetMethodGuardTest(node.test)) {
          hasGetBypassGuard = true;
        }
        if (expressionContainsSubnode(node.test, (n) => isOriginEqualityOrInequality(n, true))) {
          hasCrossOriginBypassGuard = true;
        }
        if (isPathnameStartsWithTest(node.test, '/auth/')) {
          hasAuthPathBypassGuard = true;
        }
      }
      if (node.type === 'IfStatement' && statementBypassesAppShellCache(node.consequent)) {
        if (isPathnameStartsWithTest(node.test, '/covers/')) {
          hasCoversBypassGuard = true;
        }
        if (isPathnameStartsWithTest(node.test, '/og/')) {
          hasOgBypassGuard = true;
        }
      }
    });
  }

  let hasAuthCallbackCacheRisk = false;
  visitAstNodes(ast, (node, parent) => {
    if (node.type === 'StringLiteral' || node.type === 'TemplateLiteral' || node.type === 'BinaryExpression') {
      const strVal = getAstStringLiteralValue(node);
      if (typeof strVal === 'string' && strVal.includes('/auth/callback')) {
        const isSafeStartsWithArg =
          parent &&
          parent.type === 'CallExpression' &&
          getCallCalleeParts(parent).methodName === 'startsWith';
        if (!isSafeStartsWithArg) {
          hasAuthCallbackCacheRisk = true;
        }
      }
    }
  });
  if (fetchHandlers.length > 0 && !hasAuthPathBypassGuard) {
    hasAuthCallbackCacheRisk = true;
  }

  const reachableMessageNodes = collectReachableFunctionNodes(messageHandlers, moduleFns);
  let hasCacheUrlsTypeBranch = false;
  let hasBoundedMessageSlice = false;
  let hasMessageOriginGuard = false;
  let hasMessageAuthExclude = false;
  let hasMessageApiExclude = false;
  let hasMessageCoversExclude = false;
  let hasMessageOgExclude = false;

  for (const fnNode of reachableMessageNodes) {
    visitAstNodes(fnNode, (node) => {
      if (
        node.type === 'StringLiteral' ||
        node.type === 'Literal' ||
        node.type === 'TemplateLiteral'
      ) {
        if (getAstStringLiteralValue(node) === 'CACHE_URLS') {
          hasCacheUrlsTypeBranch = true;
        }
      }
      if (node.type === 'CallExpression') {
        const { methodName } = getCallCalleeParts(node);
        if (methodName === 'slice' && Array.isArray(node.arguments) && node.arguments.length >= 2) {
          const boundArg = unwrapTsExpressions(node.arguments[1]);
          if (boundArg && boundArg.type === 'Identifier' && boundArg.name === 'MAX_MESSAGE_PRECACHE_URLS') {
            hasBoundedMessageSlice = true;
          } else if (
            boundArg &&
            boundArg.type === 'Identifier' &&
            numericConsts.has(boundArg.name) &&
            numericConsts.get(boundArg.name) <= 100
          ) {
            hasBoundedMessageSlice = true;
          } else if (boundArg && boundArg.type === 'NumericLiteral' && boundArg.value > 0 && boundArg.value <= 100) {
            hasBoundedMessageSlice = true;
          }
        }
      }
      if (isOriginEqualityOrInequality(node, false)) {
        hasMessageOriginGuard = true;
      }
      if (isPathnameStartsWithTest(node, '/auth/')) {
        hasMessageAuthExclude = true;
      }
      if (isPathnameStartsWithTest(node, '/api/')) {
        hasMessageApiExclude = true;
      }
      if (isPathnameStartsWithTest(node, '/covers/')) {
        hasMessageCoversExclude = true;
      }
      if (isPathnameStartsWithTest(node, '/og/')) {
        hasMessageOgExclude = true;
      }
    });
  }

  let hasDangerousPrimitive = false;
  visitAstNodes(ast, (node) => {
    if (node.type === 'CallExpression') {
      const { objectName, methodName } = getCallCalleeParts(node);
      if (
        (methodName === 'importScripts' && (objectName === null || objectName === 'self' || objectName === 'globalThis')) ||
        (methodName === 'eval' && (objectName === null || objectName === 'self' || objectName === 'window' || objectName === 'globalThis')) ||
        (methodName === 'Function' && (objectName === null || objectName === 'self' || objectName === 'window' || objectName === 'globalThis'))
      ) {
        hasDangerousPrimitive = true;
      }
      if (
        (methodName === 'setTimeout' || methodName === 'setInterval') &&
        (objectName === null || objectName === 'self' || objectName === 'window' || objectName === 'globalThis') &&
        node.arguments &&
        getAstStringLiteralValue(node.arguments[0]) !== null
      ) {
        hasDangerousPrimitive = true;
      }
    } else if (node.type === 'NewExpression') {
      const { objectName, methodName } = getCallCalleeParts(node);
      if (
        methodName === 'Function' &&
        (objectName === null || objectName === 'self' || objectName === 'window' || objectName === 'globalThis')
      ) {
        hasDangerousPrimitive = true;
      }
    }
  });

  if (!hasGetBypassGuard) {
    swViolations.push('Service Worker (public/sw.js) must bypass non-GET requests.');
  }
  if (hasAuthCallbackCacheRisk) {
    swViolations.push('Service Worker (public/sw.js) must never cache /auth/callback endpoints.');
  }
  if (!hasCrossOriginBypassGuard) {
    swViolations.push(
      'Service Worker (public/sw.js) must enforce strict cross-origin pass-through (url.origin !== self.location.origin).'
    );
  }
  if (fetchHandlers.length > 0 && (!hasCoversBypassGuard || !hasOgBypassGuard)) {
    swViolations.push(
      'Service Worker (public/sw.js) fetch handler must bypass /covers/ and /og/ routes.'
    );
  }
  if (
    !hasCacheUrlsTypeBranch ||
    !hasBoundedMessageSlice ||
    !hasMessageOriginGuard ||
    !hasMessageAuthExclude ||
    !hasMessageApiExclude ||
    !hasMessageCoversExclude ||
    !hasMessageOgExclude
  ) {
    swViolations.push(
      'Service Worker (public/sw.js) CACHE_URLS handler must sanitize URLs to bounded same-origin non-/auth/, non-/api/, non-/covers/, non-/og/ paths.'
    );
  }
  // Verify HTML-extracted static asset warmups reject `..` traversal and stay within `/_next/static/`
  const extractFn = moduleFns.get('extractStaticAssetUrlsFromHtml');
  if (extractFn) {
    const reachableExtractNodes = collectReachableFunctionNodes([extractFn], moduleFns);
    let hasTraversalReject = false;
    let hasStaticPrefixCheck = false;
    for (const fnNode of reachableExtractNodes) {
      visitAstNodes(fnNode, (node) => {
        if (node.type === 'CallExpression') {
          const { methodName } = getCallCalleeParts(node);
          const firstArg = node.arguments && getAstStringLiteralValue(node.arguments[0]);
          if (methodName === 'includes' && firstArg === '..') {
            hasTraversalReject = true;
          }
          if (methodName === 'startsWith' && firstArg === '/_next/static/') {
            hasStaticPrefixCheck = true;
          }
        }
      });
    }
    if (!hasTraversalReject || !hasStaticPrefixCheck) {
      swViolations.push(
        'Service Worker (public/sw.js) HTML asset extraction must reject ".." path traversal and enforce a resolved "/_next/static/" pathname prefix.'
      );
    }
  }

  let hasPrecacheCredentialsOmit = false;
  let hasUnsafeCredentialsInclude = false;
  let hasDynamicCacheCap = false;
  let hasDynamicCacheEviction = false;

  const fetchPrecacheFn = moduleFns.get('fetchPrecacheAsset');
  if (fetchPrecacheFn) {
    visitAstNodes(fetchPrecacheFn, (node) => {
      if (
        node.type === 'ObjectProperty' &&
        getAstPropertyName(node.key, Boolean(node.computed)) === 'credentials' &&
        getAstStringLiteralValue(node.value) === 'omit'
      ) {
        hasPrecacheCredentialsOmit = true;
      }
    });
  }
  visitAstNodes(ast, (node) => {
    if (
      node.type === 'ObjectProperty' &&
      getAstPropertyName(node.key, Boolean(node.computed)) === 'credentials' &&
      getAstStringLiteralValue(node.value) === 'include'
    ) {
      hasUnsafeCredentialsInclude = true;
    }
  });
  if (numericConsts.has('MAX_DYNAMIC_CACHE_ENTRIES') && numericConsts.get('MAX_DYNAMIC_CACHE_ENTRIES') <= 100) {
    hasDynamicCacheCap = true;
  }
  for (const fnNode of reachableFetchNodes) {
    visitAstNodes(fnNode, (node) => {
      if (node.type === 'CallExpression' && getCallCalleeParts(node).methodName === 'delete') {
        hasDynamicCacheEviction = true;
      }
    });
  }

  if (fetchPrecacheFn && !hasPrecacheCredentialsOmit) {
    swViolations.push(
      "Service Worker (public/sw.js) fetchPrecacheAsset() must use credentials: 'omit' to prevent caching authenticated responses."
    );
  }
  if (hasUnsafeCredentialsInclude) {
    swViolations.push(
      "Service Worker (public/sw.js) must never use credentials: 'include' on cached precache fetches."
    );
  }
  if (fetchHandlers.length > 0 && (!hasDynamicCacheCap || !hasDynamicCacheEviction)) {
    swViolations.push(
      'Service Worker (public/sw.js) must enforce bounded MAX_DYNAMIC_CACHE_ENTRIES dynamic cache eviction.'
    );
  }

  if (hasDangerousPrimitive) {
    swViolations.push('Service Worker (public/sw.js) must never invoke importScripts() or eval().');
  }

  return swViolations;
}

const SECRET_NEXT_PUBLIC_ENV_REGEX =
  /^NEXT_PUBLIC_.*(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN|PAT|ACCESS_KEY_ID|ACCESS_KEY|R2_ACCOUNT_ID|R2_BUCKET_NAME|R2_ACCESS_KEY|R2_SECRET)(?:_|$)/i;
const CLIENT_FORBIDDEN_SECRET_ENV_VARS = new Set([
  'SUPABASE_SERVICE_ROLE_KEY',
  'R2_ACCOUNT_ID',
  'R2_BUCKET_NAME',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_READ_ACCESS_KEY_ID',
  'R2_READ_SECRET_ACCESS_KEY',
  'VERCEL_API_TOKEN',
]);

function isProcessEnvMemberExpr(node) {
  const n = unwrapTsExpressions(node);
  if (!n || (n.type !== 'MemberExpression' && n.type !== 'OptionalMemberExpression')) return false;
  if (getMemberPropertyName(n) !== 'env') return false;
  const obj = unwrapTsExpressions(n.object);
  if (!obj) return false;
  if (obj.type === 'Identifier' && obj.name === 'process') return true;
  if (
    (obj.type === 'MemberExpression' || obj.type === 'OptionalMemberExpression') &&
    getMemberPropertyName(obj) === 'process'
  ) {
    const root = unwrapTsExpressions(obj.object);
    return Boolean(root && root.type === 'Identifier' && (root.name === 'globalThis' || root.name === 'global'));
  }
  return false;
}

function unwrapEnvContainerExpr(node) {
  let curr = unwrapTsExpressions(node);
  while (
    curr &&
    curr.type === 'LogicalExpression' &&
    (curr.operator === '??' || curr.operator === '||')
  ) {
    if (isProcessEnvMemberExpr(curr.left)) return curr.left;
    curr = unwrapTsExpressions(curr.left);
  }
  return curr;
}

/**
 * Audits JS/TS modules via Babel AST for `.env.example` documentation parity, forbidden
 * `NEXT_PUBLIC_*` secret env names, and client-bundle `SUPABASE_SERVICE_ROLE_KEY` leakage.
 */
function validateEnvAndPrivilegeBoundariesAst(code, options = {}) {
  const relPath = String(options.filePath || '').replace(/\\/g, '/');
  const violations = [];
  const { ast, error } = parseSecurityModuleAst(code, {
    sourceType: 'unambiguous',
    allowReturnOutsideFunction: relPath.startsWith('scripts/') || /\.(js|cjs)$/i.test(relPath),
    plugins: ['typescript', 'jsx', 'decorators-legacy'],
  });
  if (error || !ast) {
    violations.push({
      file: relPath,
      issue: `Failed to parse module AST for env/privilege check: ${error ? error.message : 'Unknown error'}`,
    });
    return violations;
  }

  const documentedEnvVars = options.documentedEnvVars || new Set();
  const runtimePlatformEnvVars = options.runtimePlatformEnvVars || new Set();
  const auditEnvVars = options.auditEnvVars !== false;
  const checkClientServiceRole = options.checkClientServiceRole !== false;

  const hasUseClientDirective = Boolean(
    ast.program &&
      Array.isArray(ast.program.directives) &&
      ast.program.directives.some((d) => d.value && d.value.value === 'use client')
  );
  const isClientTree =
    typeof options.isClientTree === 'boolean'
      ? options.isClientTree
      : hasUseClientDirective ||
        relPath.startsWith('src/components/') ||
        relPath.startsWith('src/hooks/') ||
        relPath.startsWith('src/stores/');

  const referencedEnvVars = new Set();
  const envAliasNames = new Set();
  const detectedClientSecrets = new Set();

  // First pass: identify variables/params aliased directly to process.env (e.g. env = process.env)
  visitAstNodes(ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      const rhs = unwrapEnvContainerExpr(node.init);
      if (isProcessEnvMemberExpr(rhs)) {
        envAliasNames.add(node.id.name);
      }
    } else if (node.type === 'AssignmentPattern' && node.left && node.left.type === 'Identifier') {
      const rhs = unwrapEnvContainerExpr(node.right);
      if (isProcessEnvMemberExpr(rhs)) {
        envAliasNames.add(node.left.name);
      }
    }
  });

  // Second pass: extract all process.env reads (dot, bracket, destructured, aliased) and client key exposure
  visitAstNodes(ast, (node) => {
    if (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') {
      const obj = unwrapTsExpressions(node.object);
      const isEnvObject =
        isProcessEnvMemberExpr(obj) ||
        Boolean(obj && obj.type === 'Identifier' && envAliasNames.has(obj.name));

      if (isEnvObject) {
        const varName = node.computed
          ? getAstStringLiteralValue(node.property)
          : node.property && node.property.type === 'Identifier'
            ? node.property.name
            : null;
        if (varName && /^[A-Z][A-Z0-9_]+$/.test(varName)) {
          referencedEnvVars.add(varName);
        }
      }
    } else if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'ObjectPattern') {
      const rhs = unwrapEnvContainerExpr(node.init);
      const rhsIsEnv =
        isProcessEnvMemberExpr(rhs) ||
        Boolean(rhs && rhs.type === 'Identifier' && envAliasNames.has(rhs.name));
      if (rhsIsEnv) {
        for (const prop of node.id.properties || []) {
          if (prop.type !== 'ObjectProperty') continue;
          const varName = getAstPropertyName(prop.key, Boolean(prop.computed));
          if (varName && /^[A-Z][A-Z0-9_]+$/.test(varName)) {
            referencedEnvVars.add(varName);
          }
        }
      }
    } else if (node.type === 'AssignmentPattern' && node.left && node.left.type === 'ObjectPattern') {
      const rhs = unwrapEnvContainerExpr(node.right);
      if (isProcessEnvMemberExpr(rhs)) {
        for (const prop of node.left.properties || []) {
          if (prop.type !== 'ObjectProperty') continue;
          const varName = getAstPropertyName(prop.key, Boolean(prop.computed));
          if (varName && /^[A-Z][A-Z0-9_]+$/.test(varName)) {
            referencedEnvVars.add(varName);
          }
        }
      }
    }

    if (checkClientServiceRole && isClientTree) {
      if (node.type === 'Identifier' && CLIENT_FORBIDDEN_SECRET_ENV_VARS.has(node.name)) {
        detectedClientSecrets.add(node.name);
      } else if (
        node.type === 'StringLiteral' ||
        node.type === 'Literal' ||
        node.type === 'TemplateLiteral' ||
        node.type === 'BinaryExpression'
      ) {
        const resolvedStr = getAstStringLiteralValue(node);
        if (resolvedStr && CLIENT_FORBIDDEN_SECRET_ENV_VARS.has(resolvedStr)) {
          detectedClientSecrets.add(resolvedStr);
        }
      }
    }
  });

  if (auditEnvVars) {
    for (const varName of referencedEnvVars) {
      if (varName.endsWith('_')) continue;
      if (SECRET_NEXT_PUBLIC_ENV_REGEX.test(varName)) {
        violations.push({
          file: relPath,
          issue: `Forbidden secret variable name "${varName}" prefixed with NEXT_PUBLIC_.`,
        });
      }
      if (
        documentedEnvVars.size > 0 &&
        !runtimePlatformEnvVars.has(varName) &&
        !documentedEnvVars.has(varName)
      ) {
        violations.push({
          file: relPath,
          issue: `Undocumented environment variable "${varName}" (must be documented in .env.example).`,
        });
      }
    }
  }

  if (checkClientServiceRole && isClientTree) {
    for (const secretVar of CLIENT_FORBIDDEN_SECRET_ENV_VARS) {
      if (detectedClientSecrets.has(secretVar) || referencedEnvVars.has(secretVar)) {
        violations.push({
          file: relPath,
          issue:
            secretVar === 'SUPABASE_SERVICE_ROLE_KEY'
              ? 'Forbidden SUPABASE_SERVICE_ROLE_KEY reference in client-side module (RLS bypass risk).'
              : `Forbidden server-only secret "${secretVar}" reference in client-side module.`,
        });
      }
    }
  }

  return violations;
}

function collectExprIdentifierNames(node) {
  const names = [];
  visitAstNodes(node, (n) => {
    if (n.type === 'Identifier') {
      names.push(n.name);
    }
  });
  return names;
}

/**
 * Audits Next.js API route handlers (`src/app/api/<...>/route.ts`) via Babel AST for rate
 * limiter invocation, tainted `fetch()` SSRF protection, and `content/route.ts` manual-redirect hardening.
 */
function validateApiRoutesSecurityAst(code, relRoute = '') {
  const normalizedRoute = String(relRoute).replace(/\\/g, '/');
  const violations = [];
  const { ast, error } = parseSecurityModuleAst(code, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
  if (error || !ast) {
    violations.push({
      file: normalizedRoute,
      issue: `Failed to parse API route AST: ${error ? error.message : 'Unknown error'}`,
    });
    return violations;
  }

  const rateLimiterNames = new Set();
  const safeSanitizedIds = new Set();
  const directTaintedIds = new Set();
  const optionsObjectsByVar = new Map();
  const httpHandlers = [];
  const moduleFns = collectModuleFunctionsMap(ast);
  const namedExprInits = new Map();

  function isGlobalFetchCall(objectName, methodName) {
    return (
      methodName === 'fetch' &&
      (objectName === null ||
        objectName === 'globalThis' ||
        objectName === 'window' ||
        objectName === 'self' ||
        objectName === 'global')
    );
  }

  function resolveApiExportHandlers(expr, visitedIds = new Set()) {
    const cur = unwrapTsExpressions(expr);
    if (!cur) return [];
    if (isAstFunctionNode(cur)) return [cur];
    if (cur.type === 'Identifier') {
      if (visitedIds.has(cur.name)) return [];
      visitedIds.add(cur.name);
      if (moduleFns.has(cur.name)) return [moduleFns.get(cur.name)];
      if (namedExprInits.has(cur.name)) return resolveApiExportHandlers(namedExprInits.get(cur.name), visitedIds);
      return [];
    }
    if (cur.type === 'CallExpression' || cur.type === 'OptionalCallExpression') {
      const out = [...resolveApiExportHandlers(cur.callee, visitedIds)];
      for (const arg of cur.arguments || []) {
        out.push(...resolveApiExportHandlers(arg, visitedIds));
      }
      return out;
    }
    return [];
  }

  // Track rate limiters imported from @/lib/rate-limiter or matching *RateLimiter* and module bindings
  visitAstNodes(ast, (node) => {
    if (node.type === 'ImportDeclaration') {
      const importSource = getAstStringLiteralValue(node.source) || '';
      const isLimiterModule = importSource.includes('rate-limiter');
      for (const spec of node.specifiers || []) {
        if (spec.local && spec.local.type === 'Identifier') {
          if (isLimiterModule || /rateLimiter/i.test(spec.local.name)) {
            rateLimiterNames.add(spec.local.name);
          }
        }
      }
    }
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      const varName = node.id.name;
      const init = unwrapTsExpressions(node.init);
      if (init) {
        namedExprInits.set(varName, init);
      }
      if (init && init.type === 'ObjectExpression') {
        optionsObjectsByVar.set(varName, init);
      }
      if (/rateLimiter/i.test(varName)) {
        rateLimiterNames.add(varName);
      } else if (init) {
        const referencedIds = collectExprIdentifierNames(init);
        if (referencedIds.some((id) => rateLimiterNames.has(id) || /rateLimiter/i.test(id))) {
          rateLimiterNames.add(varName);
        }
      }
      if (init && (init.type === 'CallExpression' || init.type === 'OptionalCallExpression')) {
        const { methodName } = getCallCalleeParts(init);
        if (methodName === 'parseInt' || methodName === 'Number') {
          safeSanitizedIds.add(varName);
        }
      }
    }
  });

  visitAstNodes(ast, (node) => {
    if (node.type === 'ExportNamedDeclaration') {
      const httpMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);
      if (node.declaration) {
        const decl = node.declaration;
        if (decl.type === 'FunctionDeclaration' && decl.id && httpMethods.has(decl.id.name)) {
          httpHandlers.push({ name: decl.id.name, node: decl });
        } else if (decl.type === 'VariableDeclaration') {
          for (const d of decl.declarations || []) {
            if (d.id && d.id.type === 'Identifier' && httpMethods.has(d.id.name) && d.init) {
              for (const fnNode of resolveApiExportHandlers(d.init)) {
                httpHandlers.push({ name: d.id.name, node: fnNode });
              }
            }
          }
        }
      } else if (Array.isArray(node.specifiers) && !node.source) {
        for (const spec of node.specifiers) {
          if (!spec || spec.type !== 'ExportSpecifier' || !spec.exported) continue;
          const exportedName =
            spec.exported.type === 'Identifier' ? spec.exported.name : spec.exported.value;
          if (exportedName && httpMethods.has(exportedName) && spec.local) {
            for (const fnNode of resolveApiExportHandlers(spec.local)) {
              httpHandlers.push({ name: exportedName, node: fnNode });
            }
          }
        }
      }
    }
  });

  // Track raw request-derived URL variables
  visitAstNodes(ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier' && node.init) {
      const name = node.id.name;
      if (safeSanitizedIds.has(name)) return;
      const init = unwrapTsExpressions(node.init);
      if (!init) return;
      let looksTainted = false;
      visitAstNodes(init, (sub) => {
        if (sub.type === 'CallExpression') {
          const { objectName, methodName } = getCallCalleeParts(sub);
          if (
            methodName === 'get' &&
            objectName &&
            (objectName === 'searchParams' || /searchParams/i.test(objectName))
          ) {
            looksTainted = true;
          }
          if ((methodName === 'json' || methodName === 'text') && (objectName === 'req' || objectName === 'request')) {
            looksTainted = true;
          }
        } else if (sub.type === 'Identifier' && (sub.name === 'urlParam' || sub.name === 'rawUrl')) {
          looksTainted = true;
        }
      });
      if (looksTainted) {
        directTaintedIds.add(name);
      }
    }
  });

  const targetInspectionNodes =
    httpHandlers.length > 0
      ? collectReachableFunctionNodes(
          httpHandlers.map((h) => h.node),
          moduleFns
        )
      : [ast];

  const missingRateLimitMethods = [];
  let hasRateLimiterCheck = false;
  if (httpHandlers.length > 0) {
    for (const handler of httpHandlers) {
      let methodHasLimiter = false;
      const methodNodes = collectReachableFunctionNodes([handler.node], moduleFns);
      for (const fnNode of methodNodes) {
        visitAstNodes(fnNode, (node) => {
          if (node.type === 'CallExpression') {
            const { objectNode, objectName, methodName } = getCallCalleeParts(node);
            if (methodName === 'check') {
              const objIds = collectExprIdentifierNames(objectNode);
              if (
                (objectName && (rateLimiterNames.has(objectName) || /rateLimiter/i.test(objectName))) ||
                objIds.some((id) => rateLimiterNames.has(id) || /rateLimiter/i.test(id))
              ) {
                methodHasLimiter = true;
              }
            }
          }
        });
      }
      if (methodHasLimiter) {
        hasRateLimiterCheck = true;
      } else {
        missingRateLimitMethods.push(handler.name);
      }
    }
  }
  let hasTaintedFetch = false;
  let hasDirectFetchCall = false;
  let hasManualRedirectViolation = false;
  let hasIsAllowedR2EndpointCall = false;
  let hasGutenbergUpstreamHostLiteral = false;
  const isContentProxyRoute = /(?:^|\/)src\/app\/api\/books\/content\/route\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(
    normalizedRoute
  ) || normalizedRoute.endsWith('api/books/content/route.ts');

  function extractDominatingR2GuardedIds(testNode, desiredPolarity) {
    const out = [];
    function visitGuard(n, pol) {
      const cur = unwrapTsExpressions(n);
      if (!cur) return;
      if (cur.type === 'UnaryExpression' && cur.operator === '!') {
        visitGuard(cur.argument, !pol);
        return;
      }
      if (cur.type === 'LogicalExpression') {
        if ((pol && cur.operator === '&&') || (!pol && cur.operator === '||')) {
          visitGuard(cur.left, pol);
          visitGuard(cur.right, pol);
        }
        return;
      }
      if (pol && (cur.type === 'CallExpression' || cur.type === 'OptionalCallExpression')) {
        const { methodName } = getCallCalleeParts(cur);
        if (methodName === 'isAllowedR2EndpointUrl') {
          const arg0 = unwrapTsExpressions(cur.arguments && cur.arguments[0]);
          if (arg0 && arg0.type === 'Identifier') {
            out.push(arg0.name);
          }
        }
      }
    }
    visitGuard(testNode, desiredPolarity);
    return out;
  }

  function stmtAlwaysExits(stmt) {
    if (!stmt) return false;
    if (stmt.type === 'ReturnStatement' || stmt.type === 'ThrowStatement') return true;
    if (stmt.type === 'BlockStatement' && Array.isArray(stmt.body)) {
      return stmt.body.some((s) => stmtAlwaysExits(s));
    }
    return false;
  }

  function collectMutatedIdentifiers(node) {
    const mutated = new Set();
    visitAstNodes(node, (sub) => {
      if (sub.type === 'AssignmentExpression' && sub.left && sub.left.type === 'Identifier') {
        mutated.add(sub.left.name);
      }
    });
    return mutated;
  }

  const isTaintedFetchTargetExpr = (expr, guardedR2Ids = new Set()) => {
    const unwrapped = unwrapTsExpressions(expr);
    if (!unwrapped) return false;
    if (unwrapped.type === 'Identifier') {
      if (guardedR2Ids.has(unwrapped.name) || safeSanitizedIds.has(unwrapped.name)) {
        return false;
      }
      return (
        unwrapped.name === 'urlParam' ||
        unwrapped.name === 'rawUrl' ||
        directTaintedIds.has(unwrapped.name)
      );
    }
    if (unwrapped.type === 'MemberExpression') {
      const ids = collectExprIdentifierNames(unwrapped);
      return ids.includes('req') || ids.includes('request');
    }
    if (unwrapped.type === 'CallExpression' || unwrapped.type === 'OptionalCallExpression') {
      const { objectName, methodName } = getCallCalleeParts(unwrapped);
      if (
        (methodName === 'get' || methodName === 'getAll') &&
        (objectName === 'searchParams' ||
          collectExprIdentifierNames(unwrapped.callee).includes('searchParams'))
      ) {
        return true;
      }
      return false;
    }
    if (unwrapped.type === 'TemplateLiteral') {
      return (unwrapped.expressions || []).some((subExpr) => {
        const ids = collectExprIdentifierNames(subExpr);
        return (
          ids.includes('req') ||
          ids.includes('request') ||
          ids.includes('searchParams') ||
          ids.some(
            (id) =>
              !guardedR2Ids.has(id) && !safeSanitizedIds.has(id) && directTaintedIds.has(id)
          )
        );
      });
    }
    return false;
  };

  function inspectExprWithGuards(exprNode, guardedR2Ids) {
    if (!exprNode) return;
    visitAstNodes(exprNode, (node) => {
      if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
        const { objectNode, objectName, methodName } = getCallCalleeParts(node);
        if (methodName === 'check') {
          const objIds = collectExprIdentifierNames(objectNode);
          if (
            (objectName && (rateLimiterNames.has(objectName) || /rateLimiter/i.test(objectName))) ||
            objIds.some((id) => rateLimiterNames.has(id) || /rateLimiter/i.test(id))
          ) {
            hasRateLimiterCheck = true;
          }
        }
        if (methodName === 'isAllowedR2EndpointUrl') {
          hasIsAllowedR2EndpointCall = true;
        }
        if (
          isGlobalFetchCall(objectName, methodName) &&
          Array.isArray(node.arguments) &&
          node.arguments.length >= 1
        ) {
          hasDirectFetchCall = true;
          const targetArg = node.arguments[0];
          if (isTaintedFetchTargetExpr(targetArg, guardedR2Ids)) {
            hasTaintedFetch = true;
          }
          if (isContentProxyRoute) {
            const initArg = unwrapTsExpressions(node.arguments[1]);
            const resolvedOpts =
              initArg && initArg.type === 'ObjectExpression'
                ? initArg
                : initArg && initArg.type === 'Identifier'
                  ? optionsObjectsByVar.get(initArg.name)
                  : null;
            let hasManualRedirectOption = false;
            if (resolvedOpts && Array.isArray(resolvedOpts.properties)) {
              for (const prop of resolvedOpts.properties) {
                if (
                  prop.type === 'ObjectProperty' &&
                  getAstPropertyName(prop.key, Boolean(prop.computed)) === 'redirect' &&
                  getAstStringLiteralValue(prop.value) === 'manual'
                ) {
                  hasManualRedirectOption = true;
                }
              }
            }
            if (!hasManualRedirectOption) {
              hasManualRedirectViolation = true;
            }
          }
        }
      }
      if (isContentProxyRoute) {
        const strVal =
          (node.type === 'StringLiteral' || node.type === 'Literal') && typeof node.value === 'string'
            ? node.value
            : node.type === 'TemplateElement' && node.value
              ? String(node.value.cooked || node.value.raw || '')
              : '';
        if (strVal && /^https?:\/\/(?:[a-z0-9-]+\.)?(?:gutenberg\.org|pglaf\.org|readingroo\.ms)\b/i.test(strVal)) {
          hasGutenbergUpstreamHostLiteral = true;
        }
      }
    });
  }

  function scanNodeWithGuards(node, guardedR2Ids) {
    if (!node) return;
    if (Array.isArray(node)) {
      const current = new Set(guardedR2Ids);
      for (const stmt of node) {
        scanStmtWithGuards(stmt, current);
      }
      return;
    }
    if (node.type === 'Program' || node.type === 'BlockStatement') {
      scanNodeWithGuards(node.body || [], guardedR2Ids);
      return;
    }
    if (isAstFunctionNode(node) && node.body) {
      if (node.body.type === 'BlockStatement') {
        scanNodeWithGuards(node.body, guardedR2Ids);
      } else {
        inspectExprWithGuards(node.body, guardedR2Ids);
      }
      return;
    }
    inspectExprWithGuards(node, guardedR2Ids);
  }

  function scanStmtWithGuards(stmt, currentGuarded) {
    if (!stmt || typeof stmt !== 'object') return;
    if (stmt.type === 'BlockStatement') {
      const inner = new Set(currentGuarded);
      for (const s of stmt.body || []) {
        scanStmtWithGuards(s, inner);
      }
      for (const m of collectMutatedIdentifiers(stmt)) {
        currentGuarded.delete(m);
      }
      return;
    }
    if (stmt.type === 'IfStatement') {
      inspectExprWithGuards(stmt.test, currentGuarded);
      const posIds = extractDominatingR2GuardedIds(stmt.test, true);
      const negIds = extractDominatingR2GuardedIds(stmt.test, false);

      const consGuarded = new Set(currentGuarded);
      for (const id of posIds) consGuarded.add(id);
      scanStmtWithGuards(stmt.consequent, consGuarded);
      const consExits = stmtAlwaysExits(stmt.consequent);

      const altGuarded = new Set(currentGuarded);
      for (const id of negIds) altGuarded.add(id);
      if (stmt.alternate) {
        scanStmtWithGuards(stmt.alternate, altGuarded);
      }
      const altExits = stmt.alternate ? stmtAlwaysExits(stmt.alternate) : false;

      if (!consExits) {
        for (const m of collectMutatedIdentifiers(stmt.consequent)) {
          currentGuarded.delete(m);
        }
      }
      if (stmt.alternate && !altExits) {
        for (const m of collectMutatedIdentifiers(stmt.alternate)) {
          currentGuarded.delete(m);
        }
      }
      if (consExits && !altExits) {
        for (const id of negIds) currentGuarded.add(id);
      } else if (!consExits && altExits) {
        for (const id of posIds) currentGuarded.add(id);
      }
      return;
    }
    if (stmt.type === 'TryStatement') {
      const tryGuarded = new Set(currentGuarded);
      if (stmt.block) scanStmtWithGuards(stmt.block, tryGuarded);
      if (stmt.handler && stmt.handler.body) {
        scanStmtWithGuards(stmt.handler.body, new Set(currentGuarded));
      }
      if (stmt.finalizer) {
        scanStmtWithGuards(stmt.finalizer, new Set(currentGuarded));
      }
      for (const m of collectMutatedIdentifiers(stmt)) {
        currentGuarded.delete(m);
      }
      return;
    }
    if (stmt.type === 'VariableDeclaration') {
      for (const decl of stmt.declarations || []) {
        if (decl.init) inspectExprWithGuards(decl.init, currentGuarded);
        if (decl.id && decl.id.type === 'Identifier') {
          const isNumericSafe =
            decl.init &&
            (unwrapTsExpressions(decl.init)?.type === 'CallExpression') &&
            ['parseInt', 'Number'].includes(getCallCalleeParts(unwrapTsExpressions(decl.init)).methodName);
          if (!isNumericSafe) {
            currentGuarded.delete(decl.id.name);
          }
        }
      }
      return;
    }
    if (stmt.type === 'ExpressionStatement') {
      inspectExprWithGuards(stmt.expression, currentGuarded);
      for (const m of collectMutatedIdentifiers(stmt.expression)) {
        currentGuarded.delete(m);
      }
      return;
    }
    inspectExprWithGuards(stmt, currentGuarded);
    for (const m of collectMutatedIdentifiers(stmt)) {
      currentGuarded.delete(m);
    }
  }

  for (const fnNode of targetInspectionNodes) {
    scanNodeWithGuards(fnNode, new Set());
  }

  if (hasTaintedFetch) {
    violations.push({
      file: normalizedRoute,
      issue: 'Tainted user parameter passed to fetch() without strict constant anchoring.',
    });
  }
  if (httpHandlers.length > 0) {
    for (const methodName of missingRateLimitMethods) {
      violations.push({
        file: normalizedRoute,
        issue: `Public API route handler (${methodName}) is missing mandatory RateLimiter.check() protection.`,
      });
    }
  } else if (!hasRateLimiterCheck) {
    violations.push({
      file: normalizedRoute,
      issue: 'Public API route handler is missing mandatory RateLimiter.check() protection.',
    });
  }
  if (isContentProxyRoute && hasDirectFetchCall && hasGutenbergUpstreamHostLiteral) {
    violations.push({
      file: normalizedRoute,
      issue: 'Content route must serve assets strictly from private Cloudflare R2 without runtime Project Gutenberg or mirror fallback.',
    });
  }
  if (isContentProxyRoute && hasDirectFetchCall && (hasManualRedirectViolation || !hasIsAllowedR2EndpointCall)) {
    violations.push({
      file: normalizedRoute,
      issue: 'Content proxy route must enforce redirect: "manual" and isAllowedR2EndpointUrl() on upstream R2 hops.',
    });
  }

  return violations;
}

/**
 * Audits Next.js App Router files (`src/app/**`) via Babel AST for hardcoded external `redirect('http...')`
 * links and dynamic `NextResponse.redirect()` flows accessing `searchParams` without `sanitizeRedirectPath`
 * and `resolveCanonicalAuthOrigin`.
 */
function validateRedirectRoutesAst(code, relFile = '') {
  const normalizedFile = String(relFile).replace(/\\/g, '/');
  const violations = [];
  const { ast, error } = parseSecurityModuleAst(code, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
  if (error || !ast) {
    violations.push({
      file: normalizedFile,
      issue: `Failed to parse App Router AST for redirect guard: ${error ? error.message : 'Unknown error'}`,
    });
    return violations;
  }

  let hasHardcodedExternalRedirect = false;
  let hasNextResponseRedirect = false;
  let readsSearchParams = false;
  let callsSanitizeRedirectPath = false;
  let callsResolveCanonicalAuthOrigin = false;

  visitAstNodes(ast, (node) => {
    if (node.type === 'MemberExpression' && getMemberPropertyName(node) === 'searchParams') {
      readsSearchParams = true;
    } else if (node.type === 'Identifier' && (node.name === 'searchParams' || node.name === 'URLSearchParams')) {
      readsSearchParams = true;
    }

    if (node.type === 'CallExpression') {
      const { objectName, methodName } = getCallCalleeParts(node);
      if (methodName === 'redirect' && (objectName === null || objectName === 'navigation')) {
        const arg0 = node.arguments && node.arguments[0];
        const staticTarget = getAstStringLiteralValue(arg0);
        if (staticTarget !== null && /^http/i.test(staticTarget.trim())) {
          hasHardcodedExternalRedirect = true;
        } else if (arg0) {
          const unwrapped = unwrapTsExpressions(arg0);
          if (unwrapped && unwrapped.type === 'TemplateLiteral' && Array.isArray(unwrapped.quasis) && unwrapped.quasis[0]) {
            const head = String(unwrapped.quasis[0].value.cooked ?? unwrapped.quasis[0].value.raw ?? '');
            if (/^https?:\/\//i.test(head.trim())) {
              hasHardcodedExternalRedirect = true;
            }
          }
        }
      } else if (methodName === 'redirect' && objectName === 'NextResponse') {
        hasNextResponseRedirect = true;
      } else if (methodName === 'sanitizeRedirectPath' && objectName === null) {
        callsSanitizeRedirectPath = true;
      } else if (methodName === 'resolveCanonicalAuthOrigin' && objectName === null) {
        callsResolveCanonicalAuthOrigin = true;
      }
    }
  });

  if (hasHardcodedExternalRedirect) {
    violations.push({
      file: normalizedFile,
      issue: 'Hardcoded external HTTP redirect detected.',
    });
  }
  if (
    hasNextResponseRedirect &&
    readsSearchParams &&
    (!callsSanitizeRedirectPath || !callsResolveCanonicalAuthOrigin)
  ) {
    violations.push({
      file: normalizedFile,
      issue: 'Dynamic NextResponse.redirect() using searchParams must enforce sanitizeRedirectPath and resolveCanonicalAuthOrigin.',
    });
  }

  return violations;
}

/**
 * Audits `src/hooks/queries/useBooks.ts` via Babel AST to ensure catalog fetches and client-side
 * filtering strictly enforce `copyright !== true` / `copyright === false` regardless of parameter naming.
 */
function validatePublicDomainFilterAst(useBooksCode) {
  const violations = [];
  const { ast, error } = parseSecurityModuleAst(useBooksCode, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
  if (error || !ast) {
    violations.push(
      `Failed to parse useBooks AST for Pillar 5 public domain check: ${error ? error.message : 'Unknown error'}`
    );
    return violations;
  }

  let hasCopyrightFilterPredicate = false;

  visitAstNodes(ast, (node) => {
    if (node.type === 'CallExpression' && getCallCalleeParts(node).methodName === 'filter') {
      const cb = unwrapTsExpressions(node.arguments && node.arguments[0]);
      if (!isAstFunctionNode(cb)) return;
      visitAstNodes(cb, (sub) => {
        if (sub.type === 'BinaryExpression') {
          const isCopyrightMember = (side) => {
            const u = unwrapTsExpressions(side);
            return Boolean(u && u.type === 'MemberExpression' && getMemberPropertyName(u) === 'copyright');
          };
          const isBooleanTrue = (side) => {
            const u = unwrapTsExpressions(side);
            return Boolean(u && u.type === 'BooleanLiteral' && u.value === true);
          };
          const isBooleanFalse = (side) => {
            const u = unwrapTsExpressions(side);
            return Boolean(u && u.type === 'BooleanLiteral' && u.value === false);
          };

          if (
            (sub.operator === '!==' || sub.operator === '!=') &&
            ((isCopyrightMember(sub.left) && isBooleanTrue(sub.right)) ||
              (isCopyrightMember(sub.right) && isBooleanTrue(sub.left)))
          ) {
            hasCopyrightFilterPredicate = true;
          } else if (
            (sub.operator === '===' || sub.operator === '==') &&
            ((isCopyrightMember(sub.left) && isBooleanFalse(sub.right)) ||
              (isCopyrightMember(sub.right) && isBooleanFalse(sub.left)))
          ) {
            hasCopyrightFilterPredicate = true;
          }
        }
      });
    }
  });

  if (!hasCopyrightFilterPredicate) {
    violations.push('useBooks.ts does not enforce public domain filter (b.copyright !== true).');
  }

  return violations;
}

/**
 * Audits `src/stores/useAuthStore.ts` via Babel AST for Rule 9 parity: every user-scoped table
 * referencing `auth.users(id)` must be purged inside `deleteAccount()`, and every non-exempt local
 * store must be imported and reset inside the reachable call graph of `clearLocalUserStores()`.
 */
function validateRule9AuthStoreParityAst(authStoreCode, options = {}) {
  const userScopedTables = Array.isArray(options.userScopedTables) ? options.userScopedTables : [];
  const storeNames = Array.isArray(options.storeNames) ? options.storeNames : [];
  const requiredDeviceCleanupCalls = Array.isArray(options.requiredDeviceCleanupCalls)
    ? options.requiredDeviceCleanupCalls
    : [];
  const enforceFailClosedDelete = Boolean(options.enforceFailClosedDelete);
  const requireGuestDeviceWipe = Boolean(options.requireGuestDeviceWipe);
  const violations = [];

  const { ast, error } = parseSecurityModuleAst(authStoreCode, {
    sourceType: 'module',
    plugins: ['typescript'],
  });
  if (error || !ast) {
    violations.push(
      `Failed to parse src/stores/useAuthStore.ts AST for Rule 9 parity: ${error ? error.message : 'Unknown error'}`
    );
    return violations;
  }

  const moduleFns = collectModuleFunctionsMap(ast);
  const stringArrayConsts = new Map();
  let deleteAccountFnNode = null;
  let clearGuestFnNode = null;

  visitAstNodes(ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      const init = unwrapTsExpressions(node.init);
      if (init && init.type === 'ArrayExpression') {
        const items = [];
        for (const el of init.elements || []) {
          const val = getAstStringLiteralValue(el);
          if (val !== null) items.push(val);
        }
        if (items.length > 0) stringArrayConsts.set(node.id.name, items);
      }
    }
    if (node.type === 'ObjectProperty' || node.type === 'ObjectMethod') {
      const propName = getAstPropertyName(node.key, Boolean(node.computed));
      if (propName === 'deleteAccount' || propName === 'clearGuestDeviceData') {
        let resolvedFn = null;
        if (node.type === 'ObjectMethod') {
          resolvedFn = node;
        } else {
          const val = unwrapTsExpressions(node.value);
          if (isAstFunctionNode(val)) resolvedFn = val;
        }
        if (resolvedFn) {
          if (propName === 'deleteAccount') deleteAccountFnNode = resolvedFn;
          else clearGuestFnNode = resolvedFn;
        }
      }
    }
  });

  const isDeleteUserRpcCall = (node) =>
    Boolean(
      node &&
        node.type === 'CallExpression' &&
        getCallCalleeParts(node).methodName === 'rpc' &&
        getAstStringLiteralValue(node.arguments && node.arguments[0]) === 'delete_current_user'
    );

  // 1. Account deletion DB table parity & fail-closed RPC inspection inside deleteAccount() call graph
  const deletedTables = new Set();
  let hasDeleteUserRpcCall = false;
  let hasDiscardedDeleteRpcCall = false;
  let hasInspectedDeleteRpcCall = false;
  let hasEmptyCatchAroundDeleteRpc = false;
  const discardedRpcNodes = new Set();

  if (deleteAccountFnNode) {
    const deleteReachableFns = collectReachableFunctionNodes([deleteAccountFnNode], moduleFns);
    const loopVarToTables = new Map();
    for (const fnNode of deleteReachableFns) {
      visitAstNodes(fnNode, (node) => {
        if (node.type === 'TryStatement' && node.handler && node.handler.body) {
          const handlerStmts = Array.isArray(node.handler.body.body) ? node.handler.body.body : [];
          if (handlerStmts.length === 0) {
            let wrapsDeleteRpc = false;
            visitAstNodes(node.block, (inner) => {
              if (isDeleteUserRpcCall(inner)) wrapsDeleteRpc = true;
            });
            if (wrapsDeleteRpc) hasEmptyCatchAroundDeleteRpc = true;
          }
        }
        if (node.type === 'ExpressionStatement') {
          let innerExpr = unwrapTsExpressions(node.expression);
          if (innerExpr && innerExpr.type === 'AwaitExpression') {
            innerExpr = unwrapTsExpressions(innerExpr.argument);
          }
          if (isDeleteUserRpcCall(innerExpr)) {
            hasDiscardedDeleteRpcCall = true;
            discardedRpcNodes.add(innerExpr);
          }
        }
        if (isDeleteUserRpcCall(node)) {
          hasDeleteUserRpcCall = true;
          if (!discardedRpcNodes.has(node)) {
            hasInspectedDeleteRpcCall = true;
          }
        }
        if (node.type === 'ForOfStatement' && node.left && node.right) {
          const rightUnwrapped = unwrapTsExpressions(node.right);
          const loopItems = [];
          if (rightUnwrapped && rightUnwrapped.type === 'ArrayExpression') {
            for (const el of rightUnwrapped.elements || []) {
              const s = getAstStringLiteralValue(el);
              if (s !== null) loopItems.push(s);
            }
          } else if (
            rightUnwrapped &&
            rightUnwrapped.type === 'Identifier' &&
            stringArrayConsts.has(rightUnwrapped.name)
          ) {
            loopItems.push(...stringArrayConsts.get(rightUnwrapped.name));
          }
          if (loopItems.length > 0 && node.left.type === 'VariableDeclaration') {
            for (const decl of node.left.declarations || []) {
              if (decl.id && decl.id.type === 'Identifier') {
                loopVarToTables.set(decl.id.name, loopItems);
              }
            }
          }
        }
        if (node.type === 'CallExpression' && getCallCalleeParts(node).methodName === 'delete') {
          let curr = unwrapTsExpressions(node.callee && node.callee.object);
          while (curr && curr.type === 'CallExpression') {
            if (getCallCalleeParts(curr).methodName === 'from') {
              const tblArg = curr.arguments && curr.arguments[0];
              const litTbl = getAstStringLiteralValue(tblArg);
              if (litTbl) {
                deletedTables.add(litTbl);
              } else {
                const unwrappedArg = unwrapTsExpressions(tblArg);
                if (unwrappedArg && unwrappedArg.type === 'Identifier') {
                  if (stringArrayConsts.has(unwrappedArg.name)) {
                    for (const arrTbl of stringArrayConsts.get(unwrappedArg.name)) {
                      deletedTables.add(arrTbl);
                    }
                  } else if (loopVarToTables.has(unwrappedArg.name)) {
                    for (const arrTbl of loopVarToTables.get(unwrappedArg.name)) {
                      deletedTables.add(arrTbl);
                    }
                  }
                }
              }
              break;
            }
            curr = unwrapTsExpressions(curr.callee && curr.callee.object);
          }
        }
      });
    }
  }

  const usesAtomicRpcOnlyDelete =
    hasDeleteUserRpcCall &&
    !hasDiscardedDeleteRpcCall &&
    hasInspectedDeleteRpcCall &&
    !hasEmptyCatchAroundDeleteRpc &&
    deletedTables.size === 0;

  if (!usesAtomicRpcOnlyDelete) {
    for (const tblName of userScopedTables) {
      if (!deletedTables.has(tblName)) {
        violations.push(
          `Rule 9 Account Deletion Parity: User-scoped table "public.${tblName}" is missing explicit .from('${tblName}').delete() in useAuthStore.deleteAccount() (src/stores/useAuthStore.ts).`
        );
      }
    }
  }

  if (enforceFailClosedDelete) {
    if (
      !hasDeleteUserRpcCall ||
      hasDiscardedDeleteRpcCall ||
      !hasInspectedDeleteRpcCall ||
      hasEmptyCatchAroundDeleteRpc
    ) {
      violations.push(
        "Rule 9 Account Deletion Fail-Closed Parity: useAuthStore.deleteAccount() must capture/inspect the response of supabase.rpc('delete_current_user') fail-closed without silent catch blocks (src/stores/useAuthStore.ts)."
      );
    }
  }

  // 2. Local store & device cache teardown parity inside clearLocalUserStores() reachable call graph
  const clearLocalFn = moduleFns.get('clearLocalUserStores');
  const clearedStores = new Set();
  const calledDeviceHelpers = new Set();
  if (clearLocalFn) {
    const cleanupReachableFns = collectReachableFunctionNodes([clearLocalFn], moduleFns);
    const importedStoresInGraph = new Set();

    // Also include top-level static imports from '@/stores/use...'
    visitAstNodes(ast, (node) => {
      if (node.type === 'ImportDeclaration') {
        const src = getAstStringLiteralValue(node.source) || '';
        const match = src.match(/^@\/stores\/(use[A-Z][a-zA-Z0-9]*Store)$/);
        if (match) {
          for (const spec of node.specifiers || []) {
            if (spec.local && spec.local.type === 'Identifier') {
              importedStoresInGraph.add(spec.local.name);
            }
          }
        }
      }
    });

    for (const fnNode of cleanupReachableFns) {
      visitAstNodes(fnNode, (node) => {
        if (node.type === 'ImportExpression') {
          const importPath = getAstStringLiteralValue(node.source) || '';
          const match = importPath.match(/^@\/stores\/(use[A-Z][a-zA-Z0-9]*Store)$/);
          if (match) importedStoresInGraph.add(match[1]);
        } else if (node.type === 'CallExpression' && node.callee && node.callee.type === 'Import') {
          const importPath = getAstStringLiteralValue(node.arguments && node.arguments[0]) || '';
          const match = importPath.match(/^@\/stores\/(use[A-Z][a-zA-Z0-9]*Store)$/);
          if (match) importedStoresInGraph.add(match[1]);
        }

        // Match `<StoreName>.getState().<resetMethod>()`, `<StoreName>.setState(...)`, or direct cleanup calls
        if (node.type === 'CallExpression') {
          const { objectNode, objectName, methodName } = getCallCalleeParts(node);
          if (methodName) {
            calledDeviceHelpers.add(methodName);
          }
          if (
            methodName === 'setState' &&
            objectName &&
            /^use[A-Z][a-zA-Z0-9]*Store$/.test(objectName) &&
            importedStoresInGraph.has(objectName)
          ) {
            clearedStores.add(objectName);
          } else if (objectNode && objectNode.type === 'CallExpression') {
            const inner = getCallCalleeParts(objectNode);
            if (
              inner.methodName === 'getState' &&
              inner.objectName &&
              /^use[A-Z][a-zA-Z0-9]*Store$/.test(inner.objectName) &&
              importedStoresInGraph.has(inner.objectName) &&
              methodName
            ) {
              clearedStores.add(inner.objectName);
            }
          }
        }
      });
    }
  }

  for (const storeName of storeNames) {
    if (!clearedStores.has(storeName)) {
      violations.push(
        `Rule 9 Local Store Teardown Parity: Store "${storeName}" is missing cleanup inside clearLocalUserStores() in src/stores/useAuthStore.ts.`
      );
    }
  }

  for (const helperName of requiredDeviceCleanupCalls) {
    if (!calledDeviceHelpers.has(helperName)) {
      violations.push(
        `Rule 9 Device Cache Teardown Parity: Device cleanup helper "${helperName}()" is missing inside clearLocalUserStores() in src/stores/useAuthStore.ts.`
      );
    }
  }

  // 3. Guest device-wipe parity inside clearGuestDeviceData()
  if (requireGuestDeviceWipe) {
    if (!clearGuestFnNode) {
      violations.push(
        'Rule 9 Guest Erasure Parity: Missing clearGuestDeviceData() action in useAuthStore (src/stores/useAuthStore.ts).'
      );
    } else {
      const guestReachableFns = collectReachableFunctionNodes([clearGuestFnNode], moduleFns);
      let callsWipeDeviceReset = false;
      let hasCloudDbCall = false;
      for (const fnNode of guestReachableFns) {
        visitAstNodes(fnNode, (node) => {
          if (node.type === 'CallExpression') {
            const { methodName } = getCallCalleeParts(node);
            if (methodName === 'from' || methodName === 'rpc') {
              hasCloudDbCall = true;
            }
            if (methodName === 'resetClientAuthState' || methodName === 'clearLocalUserStores') {
              for (const rawArg of node.arguments || []) {
                const objArg = unwrapTsExpressions(rawArg);
                if (objArg && objArg.type === 'ObjectExpression') {
                  for (const prop of objArg.properties || []) {
                    if (
                      prop.type === 'ObjectProperty' &&
                      getAstPropertyName(prop.key, Boolean(prop.computed)) === 'wipeDeviceStorage'
                    ) {
                      const val = unwrapTsExpressions(prop.value);
                      if (val && val.type === 'BooleanLiteral' && val.value === true) {
                        callsWipeDeviceReset = true;
                      }
                    }
                  }
                }
              }
            }
          }
        });
      }
      if (hasCloudDbCall) {
        violations.push(
          'Rule 9 Guest Erasure Parity: clearGuestDeviceData() must remain strictly device-local without calling Supabase .from()/.rpc() (src/stores/useAuthStore.ts).'
        );
      }
      if (!callsWipeDeviceReset) {
        violations.push(
          'Rule 9 Guest Erasure Parity: clearGuestDeviceData() must invoke resetClientAuthState/clearLocalUserStores with { wipeDeviceStorage: true } (src/stores/useAuthStore.ts).'
        );
      }
    }
  }

  return violations;
}

/**
 * Validates a live HTTP response collected from compiled `next start` smoke probes against OWASP
 * security headers, API error caching/CORP isolation, SSRF rejection status, and origin-locked redirects.
 */
function validateLiveHttpSecurityResponse(probeSpec, responseSnapshot) {
  const spec = probeSpec || {};
  const label = spec.path || 'live HTTP probe';
  const res = responseSnapshot || {};
  const violations = [];

  const headerMap = new Map();
  if (res.headers && typeof res.headers === 'object') {
    for (const [k, v] of Object.entries(res.headers)) {
      if (v === undefined || v === null) continue;
      headerMap.set(k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v));
    }
  }

  const status = typeof res.status === 'number' ? res.status : 0;
  if (typeof spec.expectedStatus === 'number' && status !== spec.expectedStatus) {
    violations.push(`Live probe ${label}: expected HTTP ${spec.expectedStatus}, received ${status}.`);
  } else if (Array.isArray(spec.expectedStatuses) && !spec.expectedStatuses.includes(status)) {
    violations.push(
      `Live probe ${label}: expected HTTP [${spec.expectedStatuses.join(', ')}], received ${status}.`
    );
  }

  if (spec.expectSecurityHeaders) {
    const allowPublicIsrScriptInline =
      Boolean(spec.allowPublicIsrScriptInline) && Boolean(spec.forbidCspNonce);
    violations.push(
      ...auditProductionSecurityHeaderMap(headerMap, `Live probe ${label}`, {
        requirePrivacyHeaders: true,
        allowPublicIsrScriptInline,
      })
    );
  }
  if (headerMap.has('x-powered-by')) {
    violations.push(`Live probe ${label}: must not expose "X-Powered-By" framework header.`);
  }
  if (spec.expectedReferrerPolicy) {
    const actualReferrer = String(headerMap.get('referrer-policy') || '');
    if (actualReferrer !== spec.expectedReferrerPolicy) {
      violations.push(
        `Live probe ${label}: Referrer-Policy must be "${spec.expectedReferrerPolicy}" (got "${actualReferrer || 'missing'}").`
      );
    }
  }

  if (spec.expectCspNonce) {
    const csp = String(headerMap.get('content-security-policy') || '');
    const scriptSrc = extractCspDirective(csp, 'script-src');
    const nonceMatch = scriptSrc.match(/'nonce-([A-Za-z0-9+/=]{16,128})'/);
    if (!nonceMatch) {
      violations.push(
        `Live probe ${label}: Content-Security-Policy script-src must include a cryptographic 'nonce-<base64>' token.`
      );
    }
    if (!scriptSrc.includes("'strict-dynamic'")) {
      violations.push(
        `Live probe ${label}: Content-Security-Policy script-src must include 'strict-dynamic' alongside per-request nonces.`
      );
    }
    if (headerMap.has('x-nonce')) {
      violations.push(
        `Live probe ${label}: internal x-nonce header must not be exposed on HTTP response headers.`
      );
    }
    if (nonceMatch && typeof res.body === 'string') {
      const expectedAttr = `nonce="${nonceMatch[1]}"`;
      if (!res.body.includes(expectedAttr)) {
        violations.push(
          `Live probe ${label}: rendered HTML body did not stamp matching ${expectedAttr} onto Next.js scripts.`
        );
      }
    }
  }

  if (spec.forbidCspNonce) {
    const csp = String(headerMap.get('content-security-policy') || '');
    if (csp.includes("'nonce-")) {
      violations.push(
        `Live probe ${label}: stateless API/asset response must not emit per-request CSP nonces.`
      );
    }
    if (headerMap.has('x-nonce')) {
      violations.push(
        `Live probe ${label}: internal x-nonce header must not be exposed on HTTP response headers.`
      );
    }
  }

  if (spec.expectNoStoreCache) {
    const cacheControl = String(headerMap.get('cache-control') || '').toLowerCase();
    if (!cacheControl.includes('no-store')) {
      violations.push(
        `Live probe ${label}: error/API response must include Cache-Control: no-store (got "${cacheControl || 'missing'}").`
      );
    }
  }

  if (spec.expectCrossOriginResourcePolicy) {
    const corp = headerMap.get('cross-origin-resource-policy');
    if (corp !== spec.expectCrossOriginResourcePolicy) {
      violations.push(
        `Live probe ${label}: Cross-Origin-Resource-Policy must be "${spec.expectCrossOriginResourcePolicy}" (got "${corp || 'missing'}").`
      );
    }
  }

  if (spec.forbidStackTraces && typeof res.body === 'string') {
    if (
      /at Object\.<anonymous>|UnhandledRuntimeError|\n\s+at\s+\S+\s+\([^)]+:\d+:\d+\)/.test(res.body)
    ) {
      violations.push(`Live probe ${label}: response body leaked internal stack trace details.`);
    }
  }

  const rawAllowedOrigins = Array.isArray(spec.allowedRedirectOrigins)
    ? spec.allowedRedirectOrigins.filter(Boolean)
    : spec.expectedRedirectOrigin
      ? [spec.expectedRedirectOrigin]
      : [];

  if (rawAllowedOrigins.length > 0) {
    const location = headerMap.get('location');
    if (status < 300 || status >= 400 || !location) {
      violations.push(
        `Live probe ${label}: expected 3xx redirect with Location header (got status ${status}).`
      );
    } else {
      try {
        const expectedOrigins = rawAllowedOrigins.map((origin) => new URL(origin).origin);
        const primaryOrigin = expectedOrigins[0];
        const resolved = new URL(location, primaryOrigin);
        if (!expectedOrigins.includes(resolved.origin)) {
          violations.push(
            `Live probe ${label}: open redirect escaped expected origin ${expectedOrigins.join(' | ')} to ${resolved.origin} (Location: "${location}").`
          );
        }
        const forbiddenHosts = Array.isArray(spec.forbiddenRedirectHosts)
          ? spec.forbiddenRedirectHosts
          : [];
        for (const host of forbiddenHosts) {
          if (resolved.hostname.toLowerCase() === host.toLowerCase() || location.toLowerCase().includes(host.toLowerCase())) {
            violations.push(
              `Live probe ${label}: redirect Location "${location}" leaked forbidden external host "${host}".`
            );
          }
        }
      } catch (err) {
        violations.push(
          `Live probe ${label}: invalid redirect Location "${location}" (${err instanceof Error ? err.message : String(err)}).`
        );
      }
    }
  }

  return violations;
}

/**
 * Validates circular symbol, PostgreSQL RLS table count, and feed-integrity
 * parity inside `SECURITY.md` against live ESLint/SAST/SQL exports.
 */
function auditSecurityDocumentationParity({
  securityMarkdown,
  eslintRuleNames = [],
  sastValidatorExports = [],
  expectedDbTableCount = 0,
  syncCatalogText = '',
} = {}) {
  const violations = [];
  if (typeof securityMarkdown !== 'string' || securityMarkdown.trim().length === 0) {
    return ['SECURITY.md is missing or empty.'];
  }

  const beginMarker = '<!-- BEGIN:security-architecture -->';
  const endMarker = '<!-- END:security-architecture -->';
  const beginIdx = securityMarkdown.indexOf(beginMarker);
  const endIdx = securityMarkdown.indexOf(endMarker);
  if (beginIdx === -1 || endIdx === -1 || endIdx <= beginIdx) {
    violations.push(
      'SECURITY.md is missing valid "<!-- BEGIN:security-architecture -->" / "<!-- END:security-architecture -->" compiled markers (run "npm run docs:sync").'
    );
  } else {
    const compiledSlice = securityMarkdown.slice(beginIdx + beginMarker.length, endIdx).trim();
    if (compiledSlice.length === 0) {
      violations.push(
        'SECURITY.md security-architecture compiled block is empty (run "npm run docs:sync").'
      );
    }
  }

  for (const ruleName of eslintRuleNames) {
    if (ruleName && !securityMarkdown.includes(ruleName)) {
      violations.push(
        `Security documentation drift in SECURITY.md: active ESLint rule "${ruleName}" is undocumented (run "npm run docs:sync").`
      );
    }
  }

  for (const exportName of sastValidatorExports) {
    if (exportName && !securityMarkdown.includes(exportName)) {
      violations.push(
        `Security documentation drift in SECURITY.md: exported SAST symbol "${exportName}" is undocumented (run "npm run docs:sync").`
      );
    }
  }

  if (typeof expectedDbTableCount === 'number' && expectedDbTableCount > 0) {
    const tableCountMatched =
      securityMarkdown.includes(`all ${expectedDbTableCount} database tables`) ||
      securityMarkdown.includes(`all ${expectedDbTableCount} PostgreSQL tables`) ||
      securityMarkdown.includes(`${expectedDbTableCount} RLS-enabled PostgreSQL tables`);
    if (!tableCountMatched) {
      violations.push(
        `Security documentation drift in SECURITY.md: expected RLS table count matching ${expectedDbTableCount} schema tables (run "npm run docs:sync").`
      );
    }
  }

  if (
    typeof syncCatalogText === 'string' &&
    /sha256/i.test(syncCatalogText) &&
    (/expectedBytes/i.test(syncCatalogText) || /--list-only/.test(syncCatalogText))
  ) {
    for (const token of ['sync-gutenberg-catalog.js', '.sha256', 'expectedBytes']) {
      if (!securityMarkdown.includes(token)) {
        violations.push(
          `Security documentation drift in SECURITY.md: feed/snapshot integrity safeguard "${token}" missing (run "npm run docs:sync").`
        );
      }
    }
  }

  return violations;
}

/**
 * Strips JSX, block, and line comments via Babel AST when valid module syntax is supplied
 * (preserving URLs inside string/JSX literals), falling back strictly to block-comment
 * stripping for partial snippet inputs.
 */
function stripJsxAndScriptComments(source) {
  if (typeof source !== 'string' || source.length === 0) return '';
  const { ast, error } = parseSecurityModuleAst(source, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
  if (!error && ast && Array.isArray(ast.comments) && ast.comments.length > 0) {
    const comments = [...ast.comments].sort((a, b) => a.start - b.start);
    let out = '';
    let cursor = 0;
    for (const c of comments) {
      if (typeof c.start === 'number' && typeof c.end === 'number' && c.start >= cursor) {
        out += source.slice(cursor, c.start);
        cursor = c.end;
      }
    }
    out += source.slice(cursor);
    return out;
  }
  return source.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}|\/\*[\s\S]*?\*\//g, '');
}

/**
 * Validates dynamic technical/legal parity across `/privacy`, `/copyright`, and `AccountDeleteModal`
 * against live Service Worker, IndexedDB cache, Edge CDN TTL, cookie, and sync script specs.
 */
function auditLegalDocumentationParity({
  privacySource = '',
  termsSource,
  copyrightSource = '',
  deleteModalSource = '',
  swCacheName = '',
  maxCachedCovers = 0,
  coverCacheTtlDays = 0,
  defaultOfflineStorageLimitMb = 0,
  cdnTextSeconds = 0,
  cdnCoverSeconds = 0,
  requiredCookies = [
    'bookarium-geo-country',
    'bookarium-theme-preference',
    'bookarium-auth-hint',
    'bookarium-client-ip-sync',
    'sb-*-auth-token',
  ],
  forbiddenLegacyPatterns = [
    { label: 'until at least 2026', regex: /until at least 2026/i },
    { label: 'Standard Ebooks', regex: /Standard Ebooks/i },
    { label: 'Open Cultural Preservation Partners', regex: /Open Cultural Preservation Partners/i },
    { label: 'gutenberg.readingroo.ms', regex: /gutenberg\.readingroo\.ms/i },
    { label: 'aleph.pglaf.org', regex: /aleph\.pglaf\.org/i },
    { label: 'gutenberg.pglaf.org', regex: /gutenberg\.pglaf\.org/i },
    { label: 'fallback HTTP mirrors', regex: /fallback HTTP mirrors/i },
  ],
} = {}) {
  const violations = [];
  const cleanPrivacySource = stripJsxAndScriptComments(privacySource);
  const cleanCopyrightSource = stripJsxAndScriptComments(copyrightSource);
  const cleanDeleteModalSource = stripJsxAndScriptComments(deleteModalSource);

  if (typeof privacySource !== 'string' || privacySource.trim().length === 0) {
    violations.push('src/app/(app)/privacy/page.tsx is missing or empty.');
  } else {
    if (swCacheName && !cleanPrivacySource.includes(swCacheName)) {
      violations.push(
        `Privacy documentation drift in src/app/(app)/privacy/page.tsx: missing active Service Worker cache name "${swCacheName}".`
      );
    }
    if (
      maxCachedCovers > 0 &&
      !new RegExp(`\\b${maxCachedCovers}\\s+covers\\b`, 'i').test(cleanPrivacySource)
    ) {
      violations.push(
        `Privacy documentation drift in src/app/(app)/privacy/page.tsx: expected cover_cache bound "${maxCachedCovers} covers" matching MAX_CACHED_COVERS.`
      );
    }
    if (coverCacheTtlDays > 0 && !cleanPrivacySource.includes(`${coverCacheTtlDays}-day`)) {
      violations.push(
        `Privacy documentation drift in src/app/(app)/privacy/page.tsx: expected "${coverCacheTtlDays}-day" cover_cache TTL matching COVER_CACHE_TTL_MS.`
      );
    }
    if (
      defaultOfflineStorageLimitMb > 0 &&
      !new RegExp(`\\b${defaultOfflineStorageLimitMb}\\s*MiB\\b`, 'i').test(cleanPrivacySource)
    ) {
      violations.push(
        `Privacy documentation drift in src/app/(app)/privacy/page.tsx: expected default offline storage cap "${defaultOfflineStorageLimitMb} MiB" matching DEFAULT_OFFLINE_STORAGE_LIMIT_MB.`
      );
    }
    for (const cookieName of requiredCookies) {
      if (cookieName && !cleanPrivacySource.includes(cookieName)) {
        violations.push(
          `Privacy documentation drift in src/app/(app)/privacy/page.tsx: active cookie "${cookieName}" is undocumented.`
        );
      }
    }
    for (const requiredToken of [
      'Vercel Web Analytics',
      'offline_books',
      'cover_cache',
      'Clear All Local Data',
    ]) {
      if (!cleanPrivacySource.includes(requiredToken)) {
        violations.push(
          `Privacy documentation drift in src/app/(app)/privacy/page.tsx: missing required disclosure "${requiredToken}".`
        );
      }
    }
    if (/Infrastructure Partners/i.test(cleanPrivacySource)) {
      violations.push(
        'Privacy documentation drift in src/app/(app)/privacy/page.tsx: found retired/implied endorsement claim "Infrastructure Partners".'
      );
    }
  }

  if (typeof copyrightSource !== 'string' || copyrightSource.trim().length === 0) {
    violations.push('src/app/(app)/copyright/page.tsx is missing or empty.');
  } else {
    if (cdnTextSeconds > 0 && !cleanCopyrightSource.includes(String(cdnTextSeconds))) {
      violations.push(
        `Copyright documentation drift in src/app/(app)/copyright/page.tsx: missing Edge CDN text TTL "${cdnTextSeconds}".`
      );
    }
    if (cdnCoverSeconds > 0 && !cleanCopyrightSource.includes(String(cdnCoverSeconds))) {
      violations.push(
        `Copyright documentation drift in src/app/(app)/copyright/page.tsx: missing Edge CDN cover TTL "${cdnCoverSeconds}".`
      );
    }
    if (
      maxCachedCovers > 0 &&
      !new RegExp(`\\b${maxCachedCovers}\\s+covers\\b`, 'i').test(cleanCopyrightSource)
    ) {
      violations.push(
        `Copyright documentation drift in src/app/(app)/copyright/page.tsx: expected cover_cache bound "${maxCachedCovers} covers".`
      );
    }
    if (coverCacheTtlDays > 0 && !cleanCopyrightSource.includes(`${coverCacheTtlDays}-day`)) {
      violations.push(
        `Copyright documentation drift in src/app/(app)/copyright/page.tsx: expected "${coverCacheTtlDays}-day" cover_cache TTL.`
      );
    }
    for (const requiredToken of [
      'offline_books',
      'cover_cache',
      'bookarium-geo-country',
      'ftp.ibiblio.org',
      'aleph.gutenberg.org',
      'gutenberg-epub/feeds',
      'cache/epub/feeds',
      'Bookarium-Gatekeeper/1.0',
      '/og/books/[file]',
      'Project Gutenberg Literary Archive Foundation',
      'not officially affiliated',
    ]) {
      if (!cleanCopyrightSource.includes(requiredToken)) {
        violations.push(
          `Copyright documentation drift in src/app/(app)/copyright/page.tsx: missing required compliance detail "${requiredToken}".`
        );
      }
    }
    for (const legacy of forbiddenLegacyPatterns) {
      if (legacy?.regex && legacy.regex.test(cleanCopyrightSource)) {
        violations.push(
          `Copyright documentation drift in src/app/(app)/copyright/page.tsx: found retired/stale claim "${legacy.label}".`
        );
      }
    }
  }

  if (typeof deleteModalSource !== 'string' || deleteModalSource.trim().length === 0) {
    violations.push('src/components/account/AccountDeleteModal.tsx is missing or empty.');
  } else {
    for (const token of ['same browser', 'offline downloads']) {
      if (!cleanDeleteModalSource.toLowerCase().includes(token.toLowerCase())) {
        violations.push(
          `Deletion modal drift in src/components/account/AccountDeleteModal.tsx: missing user safeguard "${token}".`
        );
      }
    }
  }

  if (termsSource !== undefined) {
    const cleanTermsSource = stripJsxAndScriptComments(termsSource);
    if (typeof termsSource !== 'string' || termsSource.trim().length === 0) {
      violations.push('src/app/(app)/terms/page.tsx is missing or empty.');
    } else {
      for (const requiredToken of [
        'SITE_CONFIG.TOS_VERSION',
        'ROUTES.PRIVACY',
        'ROUTES.COPYRIGHT',
        'PGLAF',
        '13 years of age',
      ]) {
        if (!cleanTermsSource.includes(requiredToken)) {
          violations.push(
            `Terms documentation drift in src/app/(app)/terms/page.tsx: missing required clause "${requiredToken}".`
          );
        }
      }
    }
  }

  return violations;
}

/**
 * Audits Edge proxy, geo/IP header gating, Supabase SSR cookie security, and `/auth/callback`
 * redirect cacheability via Babel AST so regressions are caught statically before commit.
 */
function validateProxyAndAuthHardeningAst(sources = {}) {
  const violations = [];

  if (typeof sources.proxyCode === 'string') {
    const { ast, error } = parseSecurityModuleAst(sources.proxyCode, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (error || !ast) {
      violations.push(`Failed to parse src/proxy.ts AST: ${error ? error.message : 'Unknown error'}`);
    } else {
      let scrubsCsp = false;
      let scrubsCspReportOnly = false;
      let matcherPattern = '';

      visitAstNodes(ast, (node) => {
        if (node.type === 'CallExpression') {
          const { methodName } = getCallCalleeParts(node);
          const arg0 = getAstStringLiteralValue(node.arguments && node.arguments[0]);
          if (methodName === 'delete' && arg0) {
            const lower = arg0.toLowerCase();
            if (lower === 'content-security-policy') scrubsCsp = true;
            if (lower === 'content-security-policy-report-only') scrubsCspReportOnly = true;
          }
        }
        if (
          node.type === 'ObjectProperty' &&
          getAstPropertyName(node.key, Boolean(node.computed)) === 'matcher' &&
          node.value &&
          node.value.type === 'ArrayExpression' &&
          node.value.elements[0]
        ) {
          matcherPattern = getAstStringLiteralValue(node.value.elements[0]) || '';
        }
      });

      if (!scrubsCsp || !scrubsCspReportOnly) {
        violations.push(
          'src/proxy.ts must scrub incoming "content-security-policy" and "content-security-policy-report-only" request headers.'
        );
      }
      if (matcherPattern) {
        const matcherRegex = new RegExp(`^${matcherPattern}$`);
        const mustExcludeStateless = [
          '/covers/1342.jpg',
          '/og/books/1342.png',
          '/og/site.png',
          '/api/books',
          '/api/books/content',
          '/api/books/taxonomies',
          '/api/books/translations',
          '/api/profiles/card',
          '/genres',
          '/genres/gothic',
          '/collections',
          '/collections/detective-fiction',
          '/authors',
          '/authors/jane-austen',
          '/eras',
          '/eras/victorian',
          '/popular',
          '/popular/page/2',
          '/languages/en',
        ];
        const mistakenlyMatched = mustExcludeStateless.filter((p) => matcherRegex.test(p));
        if (mistakenlyMatched.length > 0) {
          violations.push(
            `src/proxy.ts config.matcher must exclude stateless CDN/API routes and public ISR hubs (${mistakenlyMatched.join(', ')}) from Edge middleware.`
          );
        }
        const mustMatchProtected = [
          '/',
          '/read/1342',
          '/account',
          '/privacy',
          '/terms',
          '/copyright',
          '/compendium',
          '/u/scholar',
          '/auth/verify',
        ];
        const missedProtected = mustMatchProtected.filter((p) => !matcherRegex.test(p));
        if (missedProtected.length > 0) {
          violations.push(
            `src/proxy.ts config.matcher must match protected HTML and content routes (${missedProtected.join(', ')}).`
          );
        }
      }
    }
  }

  for (const [routeLabel, routeCode] of [
    ['src/app/covers/[file]/route.ts', sources.coversRouteCode],
    ['src/app/api/books/content/route.ts', sources.contentRouteCode],
  ]) {
    if (typeof routeCode !== 'string') continue;
    const { ast, error } = parseSecurityModuleAst(routeCode, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (error || !ast) {
      violations.push(
        `Failed to parse ${routeLabel} AST: ${error ? error.message : 'Unknown error'}`
      );
    } else {
      let callsGuard = false;
      visitAstNodes(ast, (node) => {
        if (
          node.type === 'CallExpression' &&
          node.callee &&
          node.callee.type === 'Identifier' &&
          node.callee.name === 'guardContentAssetRequest'
        ) {
          callsGuard = true;
        }
      });
      if (!callsGuard) {
        violations.push(
          `${routeLabel} must invoke "guardContentAssetRequest" directly to enforce Fetch Metadata anti-hotlink protection.`
        );
      }
    }
  }

  if (typeof sources.countryResolverCode === 'string') {
    const { ast, error } = parseSecurityModuleAst(sources.countryResolverCode, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (error || !ast) {
      violations.push(
        `Failed to parse src/lib/country-resolver.ts AST: ${error ? error.message : 'Unknown error'}`
      );
    } else {
      let hasCfIpCountry = false;
      let hasProxyCountryHeader = false;
      let hasAllowProxyHeaderGate = false;
      let hasVercelGate = false;
      let hasTrustCloudflareGate = false;
      visitAstNodes(ast, (node) => {
        const strVal = getAstStringLiteralValue(node);
        if (strVal === 'cf-ipcountry') hasCfIpCountry = true;
        if (strVal === 'x-bookarium-country') hasProxyCountryHeader = true;
        if (node.type === 'Identifier' && node.name === 'allowProxyHeader') {
          hasAllowProxyHeaderGate = true;
        }
        if (node.type === 'MemberExpression' && isProcessEnvMemberExpr(node.object)) {
          const propName = getMemberPropertyName(node);
          if (propName === 'VERCEL') hasVercelGate = true;
          if (propName === 'TRUST_CLOUDFLARE_HEADERS') hasTrustCloudflareGate = true;
        }
      });
      if (hasCfIpCountry && (!hasVercelGate || !hasTrustCloudflareGate)) {
        violations.push(
          'src/lib/country-resolver.ts must gate "cf-ipcountry" reads behind process.env.VERCEL !== "1" and TRUST_CLOUDFLARE_HEADERS === "true".'
        );
      }
      if (hasProxyCountryHeader && !hasAllowProxyHeaderGate) {
        violations.push(
          'src/lib/country-resolver.ts must gate "x-bookarium-country" reads behind "allowProxyHeader" so stateless routes ignore spoofed client headers.'
        );
      }
    }
  }

  if (typeof sources.apiUtilsCode === 'string') {
    const { ast, error } = parseSecurityModuleAst(sources.apiUtilsCode, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (error || !ast) {
      violations.push(
        `Failed to parse src/lib/api-utils.ts AST: ${error ? error.message : 'Unknown error'}`
      );
    } else {
      let hasVercelForwardedFor = false;
      let hasCfConnectingIp = false;
      let hasXRealIp = false;
      let hasVercelGate = false;
      let hasTrustCloudflareGate = false;
      let hasTrustXRealIpGate = false;
      visitAstNodes(ast, (node) => {
        const strVal = getAstStringLiteralValue(node);
        if (strVal === 'x-vercel-forwarded-for') hasVercelForwardedFor = true;
        if (strVal === 'cf-connecting-ip') hasCfConnectingIp = true;
        if (strVal === 'x-real-ip') hasXRealIp = true;
        if (node.type === 'MemberExpression' && isProcessEnvMemberExpr(node.object)) {
          const propName = getMemberPropertyName(node);
          if (propName === 'VERCEL') hasVercelGate = true;
          if (propName === 'TRUST_CLOUDFLARE_HEADERS') hasTrustCloudflareGate = true;
          if (propName === 'TRUST_X_REAL_IP') hasTrustXRealIpGate = true;
        }
      });
      if (hasVercelForwardedFor && !hasVercelGate) {
        violations.push(
          'src/lib/api-utils.ts must gate "x-vercel-forwarded-for" reads behind process.env.VERCEL === "1".'
        );
      }
      if (hasCfConnectingIp && (!hasVercelGate || !hasTrustCloudflareGate)) {
        violations.push(
          'src/lib/api-utils.ts must gate "cf-connecting-ip" reads behind process.env.VERCEL !== "1" and TRUST_CLOUDFLARE_HEADERS === "true".'
        );
      }
      if (hasXRealIp && (!hasVercelGate || !hasTrustXRealIpGate)) {
        violations.push(
          'src/lib/api-utils.ts must gate "x-real-ip" reads behind process.env.VERCEL !== "1" and TRUST_X_REAL_IP === "true".'
        );
      }
    }
  }

  for (const [label, code] of [
    ['src/lib/supabase/client.ts', sources.supabaseClientCode],
    ['src/lib/supabase/server.ts', sources.supabaseServerCode],
    ['src/lib/supabase/middleware.ts', sources.supabaseMiddlewareCode],
  ]) {
    if (typeof code !== 'string') continue;
    const { ast, error } = parseSecurityModuleAst(code, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (error || !ast) {
      violations.push(`Failed to parse ${label} AST: ${error ? error.message : 'Unknown error'}`);
      continue;
    }
    let hasValidSecureOption = false;
    let hasFalsySecureOption = false;
    visitAstNodes(ast, (node) => {
      if (
        node.type === 'ObjectProperty' &&
        getAstPropertyName(node.key, Boolean(node.computed)) === 'secure'
      ) {
        const val = unwrapTsExpressions(node.value);
        const isHardcodedFalsy =
          !val ||
          (val.type === 'BooleanLiteral' && val.value === false) ||
          (val.type === 'NumericLiteral' && val.value === 0) ||
          (val.type === 'StringLiteral' && val.value === '') ||
          (val.type === 'Literal' && (val.value === false || val.value === 0 || val.value === '' || val.value === null)) ||
          val.type === 'NullLiteral' ||
          (val.type === 'Identifier' && val.name === 'undefined') ||
          (val.type === 'UnaryExpression' &&
            val.operator === '!' &&
            val.argument &&
            ((val.argument.type === 'BooleanLiteral' && val.argument.value === true) ||
              (val.argument.type === 'NumericLiteral' && val.argument.value === 1) ||
              (val.argument.type === 'Literal' && Boolean(val.argument.value))));
        if (isHardcodedFalsy) {
          hasFalsySecureOption = true;
        } else {
          hasValidSecureOption = true;
        }
      }
    });
    if (hasFalsySecureOption || !hasValidSecureOption) {
      violations.push(`${label} must propagate protocol-aware "secure" cookie attributes.`);
    }
  }

  if (typeof sources.authCallbackCode === 'string') {
    const { ast, error } = parseSecurityModuleAst(sources.authCallbackCode, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (error || !ast) {
      violations.push(
        `Failed to parse src/app/auth/callback/route.ts AST: ${error ? error.message : 'Unknown error'}`
      );
    } else {
      let hasNoStoreCacheControl = false;
      let hasBareNextResponseRedirectOutsideHelper = false;
      const fnMap = collectModuleFunctionsMap(ast);
      const helperNode = fnMap.get('applyAuthRedirectHeaders') || fnMap.get('createAuthRedirect');

      if (helperNode) {
        visitAstNodes(helperNode, (sub) => {
          const val = getAstStringLiteralValue(sub);
          if (val && val.toLowerCase().includes('no-store')) {
            hasNoStoreCacheControl = true;
          }
        });
      }

      visitAstNodes(ast, (node) => {
        if (node === helperNode) {
          return false;
        }
        if (node.type === 'CallExpression') {
          const { objectName, methodName } = getCallCalleeParts(node);
          if (methodName === 'applyAuthRedirectHeaders') {
            return false;
          }
          if (objectName === 'NextResponse' && methodName === 'redirect') {
            hasBareNextResponseRedirectOutsideHelper = true;
          }
        }
      });

      if (!helperNode || !hasNoStoreCacheControl || hasBareNextResponseRedirectOutsideHelper) {
        violations.push(
          'src/app/auth/callback/route.ts must wrap all NextResponse.redirect() calls with applyAuthRedirectHeaders() enforcing Cache-Control: no-store.'
        );
      }
    }
  }

  return violations;
}

/**
 * Audits `src/lib/csp.ts` via Babel AST for CSPRNG nonce generation, `/api/`, `/covers/`, `/og/`
 * nonce exclusion, strict production CSP directives (`worker-src 'self' blob:`, `object-src 'none'`,
 * `frame-ancestors 'none'`, zero `'unsafe-inline'` in `script-src`, dev-gated `'unsafe-eval'`),
 * and HTML script-breakout escaping inside `serializeJsonLd()`.
 */
function validateCspBuilderAst(cspCode) {
  const violations = [];
  if (typeof cspCode !== 'string' || cspCode.trim().length === 0) {
    return ['Missing or empty src/lib/csp.ts source for CSP builder SAST validation.'];
  }

  const { ast, error } = parseSecurityModuleAst(cspCode, {
    sourceType: 'module',
    plugins: ['typescript'],
  });
  if (error || !ast) {
    return [
      `Failed to parse src/lib/csp.ts AST: ${error ? error.message : 'Unknown error'}`,
    ];
  }

  const fnMap = collectModuleFunctionsMap(ast);
  const nonceFn = fnMap.get('generateCspNonce');
  let usesCsprng = false;
  if (nonceFn) {
    visitAstNodes(nonceFn, (node) => {
      if (node.type === 'CallExpression' && getCallCalleeParts(node).methodName === 'getRandomValues') {
        usesCsprng = true;
      }
    });
  }
  if (!nonceFn || !usesCsprng) {
    violations.push('src/lib/csp.ts generateCspNonce() must derive 128-bit nonces from crypto.getRandomValues().');
  }

  const gateFn = fnMap.get('shouldAttachDocumentCspNonce');
  const skippedPrefixes = new Set();
  if (gateFn) {
    visitAstNodes(gateFn, (node) => {
      if (node.type === 'CallExpression' && getCallCalleeParts(node).methodName === 'startsWith') {
        const arg = getAstStringLiteralValue(node.arguments && node.arguments[0]);
        if (arg) skippedPrefixes.add(arg);
      }
    });
  }
  for (const requiredSkip of ['/api/', '/covers/', '/og/']) {
    if (!skippedPrefixes.has(requiredSkip)) {
      violations.push(
        `src/lib/csp.ts shouldAttachDocumentCspNonce() must bypass nonce minting for "${requiredSkip}" endpoints.`
      );
    }
  }

  const builderFn = fnMap.get('buildContentSecurityPolicy');
  let hasWorkerSrc = false;
  let hasObjectSrcNone = false;
  let hasFrameAncestorsNone = false;
  let hasDefaultSrcSelf = false;
  let hasBaseUriSelf = false;
  let hasFormActionSelf = false;
  let hasScriptUnsafeInline = false;
  let hasUngatedUnsafeEval = false;

  if (builderFn) {
    visitAstNodes(builderFn, (node, parent) => {
      const literalVal =
        node.type === 'StringLiteral' || node.type === 'Literal'
          ? String(node.value || '')
          : node.type === 'TemplateLiteral'
            ? node.quasis.map((q) => String(q.value.cooked ?? q.value.raw ?? '')).join(' ')
            : '';

      if (literalVal) {
        if (literalVal.includes("worker-src 'self' blob:")) hasWorkerSrc = true;
        if (literalVal.includes("object-src 'none'")) hasObjectSrcNone = true;
        if (literalVal.includes("frame-ancestors 'none'")) hasFrameAncestorsNone = true;
        if (literalVal.includes("default-src 'self'")) hasDefaultSrcSelf = true;
        if (literalVal.includes("base-uri 'self'")) hasBaseUriSelf = true;
        if (literalVal.includes("form-action 'self'")) hasFormActionSelf = true;
        if (literalVal.includes("'unsafe-inline'") && !literalVal.trim().startsWith('style-src')) {
          hasScriptUnsafeInline = true;
        }
        if (literalVal.includes("'unsafe-eval'")) {
          const isDevGatedTernary =
            parent &&
            parent.type === 'ArrayExpression' &&
            Boolean(
              fnMap.get('buildContentSecurityPolicy') &&
                (() => {
                  let devGated = false;
                  visitAstNodes(builderFn, (inner) => {
                    if (
                      inner.type === 'ConditionalExpression' &&
                      inner.test &&
                      inner.test.type === 'Identifier' &&
                      inner.test.name === 'isDev' &&
                      expressionContainsSubnode(inner.consequent, (sub) => sub === node) &&
                      !expressionContainsSubnode(inner.alternate, (sub) => sub === node)
                    ) {
                      devGated = true;
                    }
                  });
                  return devGated;
                })()
            );
          const inDevGatedDirectCond =
            parent &&
            parent.type === 'ConditionalExpression' &&
            parent.test &&
            parent.test.type === 'Identifier' &&
            parent.test.name === 'isDev' &&
            unwrapTsExpressions(parent.consequent) === node;
          if (!isDevGatedTernary && !inDevGatedDirectCond) {
            hasUngatedUnsafeEval = true;
          }
        }
      }
    });
  }

  if (
    !builderFn ||
    !hasWorkerSrc ||
    !hasObjectSrcNone ||
    !hasFrameAncestorsNone ||
    !hasDefaultSrcSelf ||
    !hasBaseUriSelf ||
    !hasFormActionSelf
  ) {
    violations.push(
      "src/lib/csp.ts buildContentSecurityPolicy() must emit default-src 'self', base-uri 'self', form-action 'self', object-src 'none', frame-ancestors 'none', and worker-src 'self' blob:."
    );
  }
  if (hasScriptUnsafeInline) {
    violations.push("src/lib/csp.ts buildContentSecurityPolicy() must never include 'unsafe-inline' in script-src.");
  }
  if (hasUngatedUnsafeEval) {
    violations.push("src/lib/csp.ts buildContentSecurityPolicy() must gate 'unsafe-eval' strictly behind isDev.");
  }

  const jsonLdFn = fnMap.get('serializeJsonLd');
  let escapesJsonLdChars = false;
  if (jsonLdFn) {
    let seenLtEscape = false;
    let seenLineSepEscape = false;
    visitAstNodes(jsonLdFn, (node) => {
      const lit = getAstStringLiteralValue(node);
      if (lit === '\\u003c') seenLtEscape = true;
      if (lit === '\\u2028' || lit === '\\u2029') seenLineSepEscape = true;
    });
    escapesJsonLdChars = seenLtEscape && seenLineSepEscape;
  }
  if (!jsonLdFn || !escapesJsonLdChars) {
    violations.push('src/lib/csp.ts serializeJsonLd() must escape HTML breakout chars (<, \\u2028, \\u2029).');
  }

  return violations;
}

/**
 * Audits `src/lib/r2-client.ts` via Babel AST for strict Cloudflare R2 host allowlisting,
 * `redirect: 'manual'` on all outbound fetches, bounded gzip/cover byte caps, and zero
 * runtime Project Gutenberg / mirror host fallback literals.
 */
const R2_STORAGE_DOMAIN_SUFFIX = '.r2.cloudflarestorage.com';

function isAnchoredR2HostTemplate(quasis) {
  if (!Array.isArray(quasis) || quasis.length === 0) return false;
  const candidate = quasis
    .map((q) => String((q && q.value && (q.value.cooked ?? q.value.raw)) ?? ''))
    .join('r2-account')
    .trim();
  if (!candidate) return false;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(candidate);
  if (!hasScheme && /[/?#@:\s]/.test(candidate)) {
    return false;
  }

  try {
    const parsed = new URL(hasScheme ? candidate : `https://${candidate}`);
    const hostname = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      hostname.endsWith(R2_STORAGE_DOMAIN_SUFFIX) &&
      hostname.length > R2_STORAGE_DOMAIN_SUFFIX.length
    );
  } catch {
    return false;
  }
}

/**
 * Audits `src/lib/r2-client.ts` via Babel AST to ensure runtime book and cover fetches stay anchored
 * to `.r2.cloudflarestorage.com`, use `redirect: 'manual'`, bound payloads, and never fall back to PG hosts.
 */
function validateR2ClientSecurityAst(r2ClientCode) {
  const violations = [];
  if (typeof r2ClientCode !== 'string' || r2ClientCode.trim().length === 0) {
    return ['Missing or empty src/lib/r2-client.ts source for R2 client SAST validation.'];
  }

  const { ast, error } = parseSecurityModuleAst(r2ClientCode, {
    sourceType: 'module',
    plugins: ['typescript'],
  });
  if (error || !ast) {
    return [
      `Failed to parse src/lib/r2-client.ts AST: ${error ? error.message : 'Unknown error'}`,
    ];
  }

  let hasR2HostTemplate = false;
  let hasDotDotReject = false;
  let hasMaxBookBytes = false;
  let hasMaxCoverBytes = false;
  let hasMaxArchiveBytes = false;
  let hasFetchWithoutManualRedirect = false;
  let hasForbiddenPgHost = false;

  visitAstNodes(ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      if (node.id.name === 'MAX_R2_BOOK_BYTES' && node.init) hasMaxBookBytes = true;
      if (node.id.name === 'MAX_R2_COVER_BYTES' && node.init) hasMaxCoverBytes = true;
      if (node.id.name === 'MAX_R2_ARCHIVE_BYTES' && node.init) hasMaxArchiveBytes = true;
    }

    const strVal = getAstStringLiteralValue(node);
    if (strVal) {
      if (strVal === '..') hasDotDotReject = true;
      if (/^https?:\/\/(?:[a-z0-9-]+\.)?(?:gutenberg\.org|pglaf\.org|readingroo\.ms)\b/i.test(strVal)) {
        hasForbiddenPgHost = true;
      }
    }

    if (node.type === 'TemplateLiteral') {
      if (isAnchoredR2HostTemplate(node.quasis)) {
        hasR2HostTemplate = true;
      }
      const joined = node.quasis.map((q) => String(q.value.cooked ?? q.value.raw ?? '')).join('${...}');
      if (/gutenberg\.org|pglaf\.org|readingroo\.ms/i.test(joined)) {
        hasForbiddenPgHost = true;
      }
    }

    if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
      const { objectName, methodName } = getCallCalleeParts(node);
      if (
        methodName === 'fetch' &&
        (objectName === null ||
          objectName === 'globalThis' ||
          objectName === 'window' ||
          objectName === 'self' ||
          objectName === 'global')
      ) {
        const opts = unwrapTsExpressions(node.arguments && node.arguments[1]);
        let hasManualRedirect = false;
        if (opts && opts.type === 'ObjectExpression') {
          for (const prop of opts.properties || []) {
            if (
              prop.type === 'ObjectProperty' &&
              getAstPropertyName(prop.key, Boolean(prop.computed)) === 'redirect' &&
              getAstStringLiteralValue(prop.value) === 'manual'
            ) {
              hasManualRedirect = true;
            }
          }
        }
        if (!hasManualRedirect) {
          hasFetchWithoutManualRedirect = true;
        }
      }
    }
  });

  if (!hasR2HostTemplate || !hasDotDotReject) {
    violations.push(
      'src/lib/r2-client.ts must anchor upstream URLs to ".r2.cloudflarestorage.com" and reject ".." bucket traversal.'
    );
  }
  if (!hasMaxBookBytes || !hasMaxCoverBytes || !hasMaxArchiveBytes) {
    violations.push(
      'src/lib/r2-client.ts must define explicit MAX_R2_BOOK_BYTES, MAX_R2_COVER_BYTES, and MAX_R2_ARCHIVE_BYTES payload ceilings.'
    );
  }
  if (hasFetchWithoutManualRedirect) {
    violations.push('src/lib/r2-client.ts must pass redirect: "manual" on every outbound R2 fetch() call.');
  }
  if (hasForbiddenPgHost) {
    violations.push('src/lib/r2-client.ts must contain zero runtime Project Gutenberg / mirror host URLs.');
  }

  return violations;
}

module.exports = {
  REQUIRED_SECURITY_HEADERS,
  BANNED_LIFECYCLE_HOOKS,
  BANNED_PACKAGE_LICENSES,
  ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES,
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
  validateLiveHttpSecurityResponse,
  auditSecurityDocumentationParity,
  auditLegalDocumentationParity,
};
