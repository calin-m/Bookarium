/**
 * @module scripts/lib/sast/headers-csp-and-sw
 * @scope Layer-1 HTTP security header, Content-Security-Policy, and Service Worker validators exporting `REQUIRED_SECURITY_HEADERS`, `validateNextConfigSecurityHeadersAst`, `validateNextBuildHeaderManifest`, `validateCspBuilderAst`, `validateServiceWorkerSecurity`, and `validateLiveHttpSecurityResponse`.
 * @invariant Enforce all 7 OWASP HTTP security headers, strict nonce/static dual CSP directives, safe same-origin `GET`-only Service Worker caching boundaries, and default `rootDir` resolved three levels up (`path.resolve(__dirname, '../../..')`), importing AST utilities downward solely from `./ast-utils`.
 * @rationale Grouping header, CSP, live-probe, and Service Worker invariants separates browser-policy SAST checks from API/auth/supply-chain rules with zero circular imports.
 * @adr ADR-073, ADR-080, ADR-089, ADR-092
 */

const fs = require('fs');
const path = require('path');
const {
  parseSecurityModuleAst,
  unwrapTsExpressions,
  getAstStringLiteralValue,
  getAstPropertyName,
  getMemberPropertyName,
  getCallCalleeParts,
  visitAstNodes,
  isAstFunctionNode,
  collectModuleFunctionsMap,
  collectReachableFunctionNodes,
  expressionContainsSubnode,
} = require('./ast-utils');

const REQUIRED_SECURITY_HEADERS = [
  'Content-Security-Policy',
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
  'Cross-Origin-Opener-Policy',
];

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
    '/privacy',
    '/privacy/:path*',
    '/terms',
    '/terms/:path*',
    '/copyright',
    '/copyright/:path*',
    '/about',
    '/about/:path*',
    '/contact',
    '/contact/:path*',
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
function validateNextBuildHeaderManifest(manifestPath, rootDir = path.resolve(__dirname, '../../..')) {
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

module.exports = {
  REQUIRED_SECURITY_HEADERS,
  validateNextConfigSecurityHeadersAst,
  validateNextBuildHeaderManifest,
  validateCspBuilderAst,
  validateServiceWorkerSecurity,
  validateLiveHttpSecurityResponse,
};
