/**
 * Bookarium Custom ESLint & AST Security Plugin (`bookarium-security`)
 *
 * Enforces AST-level security invariants, intra-procedural request taint analysis,
 * client/server boundary isolation, project-level environment variable rules,
 * and test suite anti-tautology standards across both the IDE (VS Code ESLint)
 * and CI/Pre-Commit pipelines (`npm run lint`, `npm run security:audit`, `npm run verify`).
 *
 * @module scripts/eslint-rules/bookarium-security
 * @scope Unified 9-rule Babel/ESLint SAST plugin enforcing SSRF guards, open-redirect sanitization, API rate limiting & per-handler security header parity, cookie flags, client/server isolation, query safety, secret env boundaries, copyright gates, zero tautological tests, and XSS/tabnabbing/`CWE-116` double-escaping sinks.
 * @invariant Keep all 9 rules synchronized cleanly across both IDE ESLint plugin listeners (`rules`) and the standalone zero-IDE Babel AST auditor (`runStandaloneAstSecurityAudit`) scanning `src/`, `scripts/`, `public/sw.js`, and root JS/TS config files (`next.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `postcss.config.mjs`) across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` (reporting parse failures explicitly), including Node HTTP client (`https.get`/`http.get`) and global alias/`OptionalCallExpression` `fetch` checks, strict `{ shell: false }` enforcement & non-`false` `shell:` ban in `scripts/`, `'local-dev-url'` narrow `spawn` arg checks, `setHTMLUnsafe`/`parseHTMLUnsafe` & `DOMParser.parseFromString` allowlisting, `permanentRedirect`/`Location` header & JSX `href`/`src`/`action`/`formAction` sinks, per-handler HOF/specifier API route header & rate-limiter auditing, client/response `{ ...process.env }` guards (without breaking CLI `scripts/`), `CWE-116` chained XML/HTML entity `.replace()` detection, and `process.argv` CLI taint into shell/URL/redirect sinks.
 * @invariant Track intra-procedural taint flows across sanitized helper boundaries (`FETCH_SANITIZER_FUNCTIONS`, `REDIRECT_SANITIZER_FUNCTIONS`, `DB_AND_QUERY_SANITIZER_FUNCTIONS`), compound assignments, stale-sanitization evictions, and De Morgan guard checks without reporting false positives on allowlisted wrappers, CLI `--cache-file` flags, or static single-slash client routes.
 * @rationale Sharing one AST rule suite across IDE linting and CI Pass 0.75 guarantees developers catch request-taint, client/server boundary leaks, response header/cookie omissions, entity double-escaping, and weak assertions in real time before commit.
 * @adr ADR-067, ADR-073, ADR-080, ADR-082, ADR-083, ADR-084
 */

const fs = require('fs');
const path = require('path');

const {
  SERVER_ONLY_IMPORT_PATTERNS,
  SECRET_NEXT_PUBLIC_PATTERN,
  DB_WRITE_METHODS,
  FS_ACCESS_METHODS,
  unwrapTsExpression,
  isShellExecCall,
  isFetchCall,
  extractPatternBindingNames,
  normalizeFilename,
  isTestOrMockFile,
  isApiRouteFile,
  isClientReachableFile,
  getPropertyName,
  isProcessEnvObject,
  getCalleeName,
  detectDirectTaintSource,
  getNodeSanitizedSinks,
  isSanitizedNode,
  evaluateNodeTaint,
  extractUrlValidatorGuardedVars,
  blockAlwaysReturnsOrThrows,
} = require('./security-taint-helpers');

function isGlobalObjectIdentifier(node) {
  return (
    node &&
    node.type === 'Identifier' &&
    (node.name === 'globalThis' ||
      node.name === 'window' ||
      node.name === 'self' ||
      node.name === 'global')
  );
}

function isFetchReferenceExpr(exprNode, fetchAliases = null) {
  const cur = unwrapTsExpression(exprNode);
  if (!cur) return false;
  if (cur.type === 'Identifier') {
    return cur.name === 'fetch' || Boolean(fetchAliases && fetchAliases.has(cur.name));
  }
  if (cur.type === 'MemberExpression' || cur.type === 'OptionalMemberExpression') {
    return getPropertyName(cur) === 'fetch' && isGlobalObjectIdentifier(unwrapTsExpression(cur.object));
  }
  return false;
}

function extractStaticUrlString(exprNode) {
  const cur = unwrapTsExpression(exprNode);
  if (!cur) return '';
  if ((cur.type === 'Literal' || cur.type === 'StringLiteral') && typeof cur.value === 'string') {
    return cur.value;
  }
  if (cur.type === 'TemplateLiteral' && cur.quasis && cur.quasis[0] && cur.quasis[0].value) {
    return String(cur.quasis[0].value.cooked ?? cur.quasis[0].value.raw ?? '');
  }
  if (cur.type === 'BinaryExpression' && cur.operator === '+') {
    return `${extractStaticUrlString(cur.left)}${extractStaticUrlString(cur.right)}`;
  }
  return '';
}

function containsProcessEnvObject(exprNode, visited = new Set(), depth = 0) {
  if (!exprNode || typeof exprNode !== 'object' || depth > 8 || visited.has(exprNode)) {
    return false;
  }
  visited.add(exprNode);
  if (isProcessEnvObject(exprNode)) return true;
  if (
    exprNode.type === 'FunctionDeclaration' ||
    exprNode.type === 'FunctionExpression' ||
    exprNode.type === 'ArrowFunctionExpression'
  ) {
    return false;
  }
  for (const [k, v] of Object.entries(exprNode)) {
    if (k === 'parent' || k === 'loc' || k === 'range' || k === 'tokens' || k === 'comments') {
      continue;
    }
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item && typeof item === 'object' && containsProcessEnvObject(item, visited, depth + 1)) {
          return true;
        }
      }
    } else if (v && typeof v === 'object') {
      if (containsProcessEnvObject(v, visited, depth + 1)) return true;
    }
  }
  return false;
}

function isSafeClientNavigationTarget(argNode) {
  const unwrapped = unwrapTsExpression(argNode);
  if (!unwrapped) return false;
  if (unwrapped.type === 'TemplateLiteral') {
    const q0 =
      unwrapped.quasis && unwrapped.quasis[0] && unwrapped.quasis[0].value
        ? String(unwrapped.quasis[0].value.cooked ?? unwrapped.quasis[0].value.raw ?? '')
        : '';
    if (/^\/[^\/\\]/.test(q0) || q0.startsWith('#')) {
      return true;
    }
    if (q0 === '' && unwrapped.expressions && unwrapped.expressions[0]) {
      const e0 = unwrapTsExpression(unwrapped.expressions[0]);
      const firstObj =
        e0 &&
        (e0.type === 'MemberExpression' || e0.type === 'OptionalMemberExpression') &&
        e0.object &&
        e0.object.type === 'Identifier'
          ? e0.object.name
          : getCalleeName({ callee: e0 }).objectName;
      if (firstObj === 'ROUTES') {
        return true;
      }
    }
  }
  return false;
}

function extractLocationHeaderValueExpr(exprNode) {
  const cur = unwrapTsExpression(exprNode);
  if (!cur) return [];
  const results = [];
  if (cur.type === 'ObjectExpression') {
    for (const prop of cur.properties || []) {
      if (!prop || prop.type === 'SpreadElement' || !prop.key) continue;
      const keyName =
        prop.key.type === 'Identifier'
          ? prop.key.name
          : (prop.key.type === 'Literal' || prop.key.type === 'StringLiteral') &&
              typeof prop.key.value === 'string'
            ? prop.key.value
            : '';
      if (/^location$/i.test(keyName) && prop.value) {
        results.push(prop.value);
      }
    }
  } else if (cur.type === 'NewExpression' && cur.callee && cur.callee.type === 'Identifier' && cur.callee.name === 'Headers') {
    const init = cur.arguments && cur.arguments[0];
    if (init) results.push(...extractLocationHeaderValueExpr(init));
  }
  return results;
}

// ============================================================================
// RULE DEFINITIONS
// ============================================================================

const rules = {
  /**
   * 1. `bookarium-security/no-unsafe-fetch`
   * Flags `fetch()` calls with unencrypted `http://` URLs or direct unvalidated request parameters.
   */
  'no-unsafe-fetch': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Disallow unsafe fetch() calls using unencrypted http:// URLs or direct unvalidated request parameters.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const fetchAliases = new Set();

      const isLoopbackHttpUrl = (raw) =>
        /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(raw);

      function checkFetchOrHttpTarget(urlArg, isNodeHttpCall) {
        if (!urlArg) return;
        const unwrappedUrlArg = unwrapTsExpression(urlArg) || urlArg;

        // Flag unencrypted http:// literals in production fetch or Node http/https calls
        if (
          (unwrappedUrlArg.type === 'Literal' || unwrappedUrlArg.type === 'StringLiteral') &&
          typeof unwrappedUrlArg.value === 'string' &&
          unwrappedUrlArg.value.startsWith('http://') &&
          !(isNodeHttpCall && isLoopbackHttpUrl(unwrappedUrlArg.value))
        ) {
          context.report({
            node: urlArg,
            message:
              'Unencrypted http:// URL in fetch() is forbidden. Use HTTPS or root-relative paths.',
          });
          return;
        }

        if (
          unwrappedUrlArg.type === 'TemplateLiteral' &&
          unwrappedUrlArg.quasis &&
          unwrappedUrlArg.quasis[0] &&
          unwrappedUrlArg.quasis[0].value &&
          String(unwrappedUrlArg.quasis[0].value.raw || '').startsWith('http://') &&
          !(isNodeHttpCall && isLoopbackHttpUrl(String(unwrappedUrlArg.quasis[0].value.raw || '')))
        ) {
          context.report({
            node: urlArg,
            message:
              'Unencrypted http:// template URL in fetch() is forbidden. Use HTTPS or root-relative paths.',
          });
          return;
        }

        // Flag direct inline request/CLI taint source passed straight into fetch(...) or https.get(...)
        const directTaint = detectDirectTaintSource(urlArg);
        if (directTaint) {
          context.report({
            node: urlArg,
            message: `Unsafe fetch() call with direct untrusted input from ${directTaint}. Validate URL via isAllowedR2EndpointUrl() first.`,
          });
        }
      }

      function handleCall(node) {
        const { objectName, methodName } = getCalleeName(node);
        const isFetch = isFetchCall(node, fetchAliases);
        const isNodeHttpCall =
          (objectName === 'http' || objectName === 'https' || objectName === 'client') &&
          (methodName === 'get' || methodName === 'request');
        if (!isFetch && !isNodeHttpCall) return;
        const urlArg = node.arguments && node.arguments[0];
        checkFetchOrHttpTarget(urlArg, isNodeHttpCall);
      }

      return {
        VariableDeclarator(node) {
          if (node.id && node.id.type === 'Identifier' && node.init) {
            if (isFetchReferenceExpr(node.init, fetchAliases)) {
              fetchAliases.add(node.id.name);
            } else {
              fetchAliases.delete(node.id.name);
            }
          }
        },
        AssignmentExpression(node) {
          if (node.left && node.left.type === 'Identifier') {
            if (node.operator === '=' && isFetchReferenceExpr(node.right, fetchAliases)) {
              fetchAliases.add(node.left.name);
            } else {
              fetchAliases.delete(node.left.name);
            }
          }
        },
        CallExpression: handleCall,
        OptionalCallExpression: handleCall,
        NewExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (
            methodName === 'Request' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window' ||
              objectName === 'self' ||
              objectName === 'global')
          ) {
            const urlArg = node.arguments && node.arguments[0];
            checkFetchOrHttpTarget(urlArg, false);
          }
        },
      };
    },
  },

  /**
   * 2. `bookarium-security/no-unvalidated-redirect`
   * Flags `NextResponse.redirect()`, `Response.redirect()`, or `redirect()` calls whose target
   * is not a static internal path or sanitized via `sanitizeRedirectPath` / `resolveCanonicalAuthOrigin` / `buildAuthRedirectUrl`.
   */
  'no-unvalidated-redirect': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Require all server/auth redirect calls to validate paths and origins via redirect-sanitizer.ts.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const scopeStack = [];
      const currentScope = () => scopeStack[scopeStack.length - 1] || null;

      function enterRedirectScope(fnNode) {
        const parent = currentScope();
        const sanitizedIdentifiersMap = new Map(parent ? parent : undefined);
        if (fnNode && Array.isArray(fnNode.params)) {
          for (const param of fnNode.params) {
            for (const name of extractPatternBindingNames(param)) {
              sanitizedIdentifiersMap.delete(name);
            }
          }
        }
        scopeStack.push(sanitizedIdentifiersMap);
      }

      function exitRedirectScope() {
        scopeStack.pop();
      }

      function isStaticSafeRedirectString(str) {
        return (str.startsWith('/') && !str.startsWith('//')) || str.startsWith('https://');
      }

      function checkInitSanitized(idNode, initNode, operator = '=') {
        const sanitizedIdentifiersMap = currentScope();
        if (!sanitizedIdentifiersMap || !idNode) return;

        if (!initNode || operator !== '=') {
          for (const name of extractPatternBindingNames(idNode)) {
            sanitizedIdentifiersMap.delete(name);
          }
          return;
        }

        if (idNode.type !== 'Identifier') {
          for (const name of extractPatternBindingNames(idNode)) {
            sanitizedIdentifiersMap.delete(name);
          }
          return;
        }

        const unwrappedInit = unwrapTsExpression(initNode);
        if (
          unwrappedInit &&
          (unwrappedInit.type === 'Literal' || unwrappedInit.type === 'StringLiteral') &&
          typeof unwrappedInit.value === 'string'
        ) {
          if (isStaticSafeRedirectString(unwrappedInit.value)) {
            sanitizedIdentifiersMap.set(idNode.name, new Set(['redirect']));
          } else {
            sanitizedIdentifiersMap.delete(idNode.name);
          }
          return;
        }
        if (
          unwrappedInit &&
          unwrappedInit.type === 'TemplateLiteral' &&
          (!unwrappedInit.expressions || unwrappedInit.expressions.length === 0)
        ) {
          const rawStr =
            unwrappedInit.quasis && unwrappedInit.quasis[0] && unwrappedInit.quasis[0].value
              ? String(unwrappedInit.quasis[0].value.cooked ?? unwrappedInit.quasis[0].value.raw ?? '')
              : '';
          if (isStaticSafeRedirectString(rawStr)) {
            sanitizedIdentifiersMap.set(idNode.name, new Set(['redirect']));
          } else {
            sanitizedIdentifiersMap.delete(idNode.name);
          }
          return;
        }

        const sinks = getNodeSanitizedSinks(initNode, sanitizedIdentifiersMap);
        if (sinks && (sinks.has('*') || sinks.has('redirect') || sinks.has('navigation'))) {
          sanitizedIdentifiersMap.set(idNode.name, sinks);
          return;
        }
        if (
          unwrappedInit &&
          unwrappedInit.type === 'NewExpression' &&
          unwrappedInit.callee &&
          unwrappedInit.callee.type === 'Identifier' &&
          unwrappedInit.callee.name === 'URL'
        ) {
          const [pathArg, originArg] = unwrappedInit.arguments || [];
          if (
            isSafeRedirectPart(pathArg) &&
            (!originArg || isSafeRedirectPart(originArg))
          ) {
            sanitizedIdentifiersMap.set(idNode.name, new Set(['redirect']));
            return;
          }
        }
        sanitizedIdentifiersMap.delete(idNode.name);
      }

      function isSafeRedirectPart(argNode) {
        const sanitizedIdentifiersMap = currentScope();
        const unwrapped = unwrapTsExpression(argNode);
        if (!unwrapped) return false;
        if (
          (unwrapped.type === 'Literal' || unwrapped.type === 'StringLiteral') &&
          typeof unwrapped.value === 'string'
        ) {
          return isStaticSafeRedirectString(unwrapped.value);
        }
        if (
          unwrapped.type === 'TemplateLiteral' &&
          (!unwrapped.expressions || unwrapped.expressions.length === 0)
        ) {
          const rawStr =
            unwrapped.quasis && unwrapped.quasis[0] && unwrapped.quasis[0].value
              ? String(unwrapped.quasis[0].value.cooked ?? unwrapped.quasis[0].value.raw ?? '')
              : '';
          return isStaticSafeRedirectString(rawStr);
        }
        if (isSanitizedNode(argNode, 'redirect', sanitizedIdentifiersMap)) return true;
        if (unwrapped.type === 'Identifier' && sanitizedIdentifiersMap) {
          const sinks = sanitizedIdentifiersMap.get(unwrapped.name);
          if (sinks && (sinks.has('*') || sinks.has('redirect') || sinks.has('navigation'))) {
            return true;
          }
        }
        if (
          unwrapped.type === 'NewExpression' &&
          unwrapped.callee &&
          unwrapped.callee.type === 'Identifier' &&
          unwrapped.callee.name === 'URL'
        ) {
          const [pathArg, originArg] = unwrapped.arguments || [];
          return (
            isSafeRedirectPart(pathArg) &&
            (!originArg || isSafeRedirectPart(originArg))
          );
        }
        return false;
      }

      function checkResponseInitLocationHeaders(initArg) {
        const cur = unwrapTsExpression(initArg);
        if (!cur || cur.type !== 'ObjectExpression') return;
        for (const prop of cur.properties || []) {
          if (!prop || prop.type === 'SpreadElement' || !prop.key) continue;
          const keyName = prop.key.name || prop.key.value;
          if (keyName === 'headers' && prop.value) {
            for (const locVal of extractLocationHeaderValueExpr(prop.value)) {
              if (!isSafeRedirectPart(locVal)) {
                context.report({
                  node: locVal,
                  message:
                    'Unvalidated Location redirect header. Route redirect paths through sanitizeRedirectPath() and origins through resolveCanonicalAuthOrigin() or buildAuthRedirectUrl().',
                });
              }
            }
          }
        }
      }

      return {
        Program: enterRedirectScope,
        'Program:exit': exitRedirectScope,
        FunctionDeclaration: enterRedirectScope,
        'FunctionDeclaration:exit': exitRedirectScope,
        FunctionExpression: enterRedirectScope,
        'FunctionExpression:exit': exitRedirectScope,
        ArrowFunctionExpression: enterRedirectScope,
        'ArrowFunctionExpression:exit': exitRedirectScope,
        VariableDeclarator(node) {
          checkInitSanitized(node.id, node.init, '=');
        },
        AssignmentExpression(node) {
          checkInitSanitized(node.left, node.right, node.operator);
        },
        NewExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (objectName === null && methodName === 'Headers') {
            for (const locVal of extractLocationHeaderValueExpr(node.arguments && node.arguments[0])) {
              if (!isSafeRedirectPart(locVal)) {
                context.report({
                  node: locVal,
                  message:
                    'Unvalidated Location redirect header. Route redirect paths through sanitizeRedirectPath() and origins through resolveCanonicalAuthOrigin() or buildAuthRedirectUrl().',
                });
              }
            }
          }
          if (objectName === null && (methodName === 'Response' || methodName === 'NextResponse')) {
            checkResponseInitLocationHeaders(node.arguments && node.arguments[1]);
          }
        },
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          const isRedirectCall =
            ((objectName === 'NextResponse' || objectName === 'Response') &&
              methodName === 'redirect') ||
            (objectName === null &&
              (methodName === 'redirect' || methodName === 'permanentRedirect'));

          if (isRedirectCall) {
            const targetArg = node.arguments && node.arguments[0];
            if (!targetArg || !isSafeRedirectPart(targetArg)) {
              context.report({
                node: targetArg || node,
                message:
                  'Unvalidated redirect target. Route redirect paths through sanitizeRedirectPath() and origins through resolveCanonicalAuthOrigin() or buildAuthRedirectUrl().',
              });
            }
            return;
          }

          if (
            (methodName === 'set' || methodName === 'append') &&
            (objectName === 'headers' || String(objectName || '').toLowerCase().endsWith('headers'))
          ) {
            const hdrKey = node.arguments && node.arguments[0];
            const hdrVal = node.arguments && node.arguments[1];
            if (
              hdrKey &&
              (hdrKey.type === 'Literal' || hdrKey.type === 'StringLiteral') &&
              typeof hdrKey.value === 'string' &&
              /^location$/i.test(hdrKey.value.trim()) &&
              hdrVal &&
              !isSafeRedirectPart(hdrVal)
            ) {
              context.report({
                node: hdrVal,
                message:
                  'Unvalidated Location redirect header. Route redirect paths through sanitizeRedirectPath() and origins through resolveCanonicalAuthOrigin() or buildAuthRedirectUrl().',
              });
            }
            return;
          }

          if (
            (objectName === 'NextResponse' || objectName === 'Response') &&
            methodName === 'json'
          ) {
            checkResponseInitLocationHeaders(node.arguments && node.arguments[1]);
          }
        },
      };
    },
  },

  /**
   * 3. `bookarium-security/no-client-server-boundary-violation`
   * Blocks server-only module imports and non-NEXT_PUBLIC_ `process.env` access in client-reachable files.
   */
  'no-client-server-boundary-violation': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Prevent client-reachable modules from importing server-only modules or accessing secret process.env variables.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      let isClientFile = false;

      function checkImportSource(sourceNode, importValue) {
        if (!isClientFile || typeof importValue !== 'string') return;
        for (const pattern of SERVER_ONLY_IMPORT_PATTERNS) {
          if (pattern.test(importValue)) {
            context.report({
              node: sourceNode,
              message: `Client/server boundary violation: "${importValue}" is a server-only module and must not be imported in client-reachable code.`,
            });
            return;
          }
        }
      }

      return {
        Program(node) {
          isClientFile = isClientReachableFile(filename, node);
        },
        ImportDeclaration(node) {
          if (node.importKind === 'type') return;
          if (node.source && typeof node.source.value === 'string') {
            checkImportSource(node.source, node.source.value);
          }
        },
        CallExpression(node) {
          if (!isClientFile) return;
          const { objectName, methodName } = getCalleeName(node);
          if (objectName === 'Object' && methodName === 'assign') {
            for (const arg of node.arguments || []) {
              if (isProcessEnvObject(arg)) {
                context.report({
                  node: arg,
                  message:
                    'Shallow cloning process.env in client code is forbidden. Access process.env.NEXT_PUBLIC_* directly.',
                });
              }
            }
          }
          if (
            node.callee &&
            (node.callee.type === 'Import' ||
              (node.callee.type === 'Identifier' && node.callee.name === 'require'))
          ) {
            const arg0 = node.arguments && node.arguments[0];
            if (
              arg0 &&
              (arg0.type === 'Literal' || arg0.type === 'StringLiteral') &&
              typeof arg0.value === 'string'
            ) {
              checkImportSource(arg0, arg0.value);
            }
          }
        },
        SpreadElement(node) {
          if (!isClientFile) return;
          if (isProcessEnvObject(node.argument)) {
            context.report({
              node,
              message:
                'Spreading process.env in client code is forbidden. Access process.env.NEXT_PUBLIC_* directly.',
            });
          }
        },
        ImportExpression(node) {
          if (!isClientFile) return;
          const arg0 = node.source;
          if (
            arg0 &&
            (arg0.type === 'Literal' || arg0.type === 'StringLiteral') &&
            typeof arg0.value === 'string'
          ) {
            checkImportSource(arg0, arg0.value);
          }
        },
        AssignmentExpression(node) {
          if (!isClientFile || !node.right || !isProcessEnvObject(node.right)) return;
          context.report({
            node: node.right,
            message:
              'Aliasing process.env to a variable in client code is forbidden. Access process.env.NEXT_PUBLIC_* directly.',
          });
        },
        MemberExpression(node) {
          if (!isClientFile) return;
          if (isProcessEnvObject(node.object)) {
            const envVarName = getPropertyName(node);
            if (!envVarName) {
              context.report({
                node,
                message:
                  'Dynamic process.env[key] access is forbidden in client code. Use explicit process.env.NEXT_PUBLIC_* properties.',
              });
              return;
            }
            if (envVarName !== 'NODE_ENV' && !envVarName.startsWith('NEXT_PUBLIC_')) {
              context.report({
                node,
                message: `Secret/server environment variable "process.env.${envVarName}" accessed in client-reachable module. Only NODE_ENV and NEXT_PUBLIC_* are permitted in browser code.`,
              });
            }
          }
        },
        VariableDeclarator(node) {
          if (!isClientFile || !node.init || !isProcessEnvObject(node.init)) return;
          if (node.id.type === 'ObjectPattern') {
            for (const prop of node.id.properties || []) {
              const keyName =
                prop.key &&
                (prop.key.name ||
                  (typeof prop.key.value === 'string' ? prop.key.value : null));
              if (
                keyName &&
                keyName !== 'NODE_ENV' &&
                !keyName.startsWith('NEXT_PUBLIC_')
              ) {
                context.report({
                  node: prop,
                  message: `Secret/server environment variable "${keyName}" destructured from process.env in client-reachable module.`,
                });
              }
            }
          } else if (node.id.type === 'Identifier') {
            context.report({
              node: node.id,
              message:
                'Aliasing process.env to a variable in client code is forbidden. Access process.env.NEXT_PUBLIC_* directly.',
            });
          }
        },
      };
    },
  },

  /**
   * 4. `bookarium-security/no-dangerous-execution`
   * Flags eval(), new Function(), string-argument setTimeout/setInterval, child_process in src/,
   * and catastrophic backtracking ReDoS regex literals (CWE-1333).
   */
  'no-dangerous-execution': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Disallow dangerous code execution primitives (eval, new Function, string timers, shell execution in src/, and ReDoS regexes).',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const nestedQuantifierRedosRegex =
        /\((?:\?:)?(?:\\.|[^()\\])*(?:\+|\*|\{\d+,\d*\})\)(?:\+|\*|\{\d+,\d*\})/;
      const overlappingNewlineWhitespaceRedosRegex = /\\n\\s\*\\n\)?\\s\*/;
      const shellInterpreterBins = new Set([
        'cmd',
        'cmd.exe',
        'sh',
        '/bin/sh',
        'bash',
        '/bin/bash',
        'powershell',
        'powershell.exe',
        'pwsh',
      ]);
      const allowedDevRunnerExecScripts = new Set([
        'scripts/verify-build.js',
        'scripts/generate-quality-report.js',
      ]);
      const isAllowedDevRunnerExecFile =
        allowedDevRunnerExecScripts.has(filename) ||
        filename.endsWith('/scripts/verify-build.js') ||
        filename.endsWith('/scripts/generate-quality-report.js');

      function checkRegexPattern(node, pattern) {
        if (typeof pattern !== 'string') return;
        if (nestedQuantifierRedosRegex.test(pattern)) {
          context.report({
            node,
            message: `Catastrophic backtracking ReDoS pattern (CWE-1333): nested repeating quantifier detected in /${pattern}/. Rewrite using non-overlapping linear quantifiers.`,
          });
          return;
        }
        if (overlappingNewlineWhitespaceRedosRegex.test(pattern)) {
          context.report({
            node,
            message: `Catastrophic backtracking ReDoS pattern (CWE-1333): overlapping \\n\\s*\\n\\s* quantifier detected in /${pattern}/. Use disjoint horizontal whitespace (\\n[ \\t]*\\n)[ \\t]*.`,
          });
        }
      }

      function extractArrayLiteralStrings(arrNode) {
        if (!arrNode || arrNode.type !== 'ArrayExpression') return [];
        const out = [];
        for (const el of arrNode.elements || []) {
          if (
            el &&
            (el.type === 'Literal' || el.type === 'StringLiteral') &&
            typeof el.value === 'string'
          ) {
            out.push(el.value);
          }
        }
        return out;
      }

      function getStaticRegexString(argNode) {
        if (!argNode) return null;
        if ((argNode.type === 'Literal' || argNode.type === 'StringLiteral') && typeof argNode.value === 'string') {
          return argNode.value;
        }
        if (argNode.type === 'TemplateLiteral' && (!argNode.expressions || argNode.expressions.length === 0)) {
          const q0 = argNode.quasis && argNode.quasis[0];
          return q0 && q0.value ? String(q0.value.cooked ?? q0.value.raw ?? '') : '';
        }
        return null;
      }

      return {
        ArrayExpression(node) {
          if (!/(?:^|\/)scripts\//.test(filename)) return;
          const items = extractArrayLiteralStrings(node);
          if (items.length === 0) return;
          const looksLikeRsyncFlags = items.some(
            (s) =>
              s === '--no-motd' ||
              s === '--ignore-missing-args' ||
              s.startsWith('--contimeout=') ||
              s.startsWith('--files-from=') ||
              s === 'rsync'
          );
          if (!looksLikeRsyncFlags) return;
          const hasUnsafeLinkFlag = items.some(
            (s) =>
              s === '-l' ||
              s === '--links' ||
              s === '-a' ||
              s === '-az' ||
              s === '-avz' ||
              /^-[a-zA-Z]*l[a-zA-Z]*$/.test(s)
          );
          const hasNoLinksFlag = items.includes('--no-links');
          if (hasUnsafeLinkFlag && !hasNoLinksFlag) {
            context.report({
              node,
              message:
                'Unsafe rsync symlink flag (-l/-rltz/-a/--links) without "--no-links" risks symlink file exfiltration (CWE-59). Use "-tz" with "--no-links", "--no-devices", "--no-specials".',
            });
          }
        },
        Literal(node) {
          if (node.regex && typeof node.regex.pattern === 'string') {
            checkRegexPattern(node, node.regex.pattern);
          }
        },
        RegExpLiteral(node) {
          if (typeof node.pattern === 'string') {
            checkRegexPattern(node, node.pattern);
          }
        },
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);

          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            const patternArg = node.arguments && node.arguments[0];
            const staticPattern = getStaticRegexString(patternArg);
            if (staticPattern !== null) {
              checkRegexPattern(patternArg, staticPattern);
            }
          }

          if (
            methodName === 'eval' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis' ||
              objectName === 'global')
          ) {
            context.report({
              node,
              message: 'Dangerous execution primitive eval() is strictly forbidden.',
            });
            return;
          }

          if (
            methodName === 'Function' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            context.report({
              node,
              message: 'Dynamic Function() constructor call is strictly forbidden.',
            });
            return;
          }

          if (
            (methodName === 'setTimeout' || methodName === 'setInterval') &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            const firstArg = node.arguments && node.arguments[0];
            if (
              firstArg &&
              (firstArg.type === 'Literal' ||
                firstArg.type === 'StringLiteral' ||
                firstArg.type === 'TemplateLiteral')
            ) {
              context.report({
                node: firstArg,
                message: `Passing a string literal or template to ${methodName}() acts as eval() and is forbidden. Pass a function reference instead.`,
              });
            }
            return;
          }

          if (isShellExecCall(node)) {
            if (!/(?:^|\/)scripts\//.test(filename)) {
              context.report({
                node,
                message: `Shell execution primitive "${methodName}()" is forbidden inside application source code.`,
              });
            } else {
              if ((methodName === 'exec' || methodName === 'execSync') && !isAllowedDevRunnerExecFile) {
                context.report({
                  node,
                  message: `Shell-invoking "${methodName}()" is forbidden in scripts/ (Command Injection risk). Use spawn/spawnSync/execFileSync with argument arrays and { shell: false }.`,
                });
              }
              const firstArg = node.arguments && node.arguments[0];
              const cmdLiteral =
                firstArg &&
                (firstArg.type === 'Literal' || firstArg.type === 'StringLiteral') &&
                typeof firstArg.value === 'string'
                  ? firstArg.value.trim().toLowerCase()
                  : '';
              const secondArgStrings = extractArrayLiteralStrings(node.arguments && node.arguments[1]);
              if (
                cmdLiteral &&
                shellInterpreterBins.has(cmdLiteral) &&
                (secondArgStrings.includes('/c') ||
                  secondArgStrings.includes('-c') ||
                  cmdLiteral.includes('powershell') ||
                  cmdLiteral === 'pwsh')
              ) {
                context.report({
                  node,
                  message: `Spawning shell interpreter "${cmdLiteral}" via "${methodName}()" is forbidden in scripts/ (Command Injection risk). Invoke the target executable directly with { shell: false }.`,
                });
              }
              for (const arg of node.arguments || []) {
                if (arg && arg.type === 'ObjectExpression') {
                  for (const prop of arg.properties || []) {
                    if (
                      prop &&
                      (prop.type === 'Property' || prop.type === 'ObjectProperty') &&
                      prop.key &&
                      (prop.key.name || prop.key.value) === 'shell'
                    ) {
                      const isStrictFalse =
                        prop.value &&
                        (prop.value.type === 'BooleanLiteral' || prop.value.type === 'Literal') &&
                        prop.value.value === false;
                      if (!isStrictFalse) {
                        const isStrictTrue =
                          prop.value &&
                          (prop.value.type === 'BooleanLiteral' || prop.value.type === 'Literal') &&
                          prop.value.value === true;
                        context.report({
                          node: prop,
                          message: isStrictTrue
                            ? `Passing { shell: true } to "${methodName}()" in scripts/ is forbidden (Command Injection risk). Use array arguments with { shell: false }.`
                            : `Passing non-false "shell" option to "${methodName}()" in scripts/ is forbidden (Command Injection risk). Use array arguments with { shell: false } explicitly.`,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        },
        NewExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (
            methodName === 'Function' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            context.report({
              node,
              message: 'Dynamic new Function() constructor is strictly forbidden.',
            });
            return;
          }

          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            const patternArg = node.arguments && node.arguments[0];
            const staticPattern = getStaticRegexString(patternArg);
            if (staticPattern !== null) {
              checkRegexPattern(patternArg, staticPattern);
            }
          }
        },
      };
    },
  },

  /**
   * 5. `bookarium-security/no-unsafe-dom-injection`
   * Flags dangerouslySetInnerHTML, .innerHTML, .outerHTML, iframe.srcdoc, document.write,
   * insertAdjacentHTML, createContextualFragment, JSX javascript:/data:text/html URIs,
   * Reverse Tabnabbing (<a target="_blank"> without rel="noopener"), and wildcard postMessage('*').
   */
  'no-unsafe-dom-injection': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Disallow DOM XSS injection sinks, unsafe JSX URI schemes, reverse tabnabbing, wildcard postMessage origins, and CWE-116 chained entity double-escaping.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const visitedReplaceChains = new WeakSet();
      const domParserVars = new Set();
      const isAllowedDomParserFile =
        filename === 'src/lib/epub/epub-reader.ts' ||
        filename.endsWith('/src/lib/epub/epub-reader.ts');
      const OTHER_UNESCAPE_ENTITIES = new Set(['&lt;', '&gt;', '&quot;', '&apos;', '&#39;', '&#039;', '&#x27;']);
      const RAW_ESCAPE_TO_ENTITY = new Map([
        ['<', '&lt;'],
        ['>', '&gt;'],
        ['"', '&quot;'],
        ["'", '&apos;'],
      ]);
      const ENTITY_TO_RAW = new Map([
        ['&lt;', '<'],
        ['&gt;', '>'],
        ['&quot;', '"'],
        ['&apos;', "'"],
        ['&#39;', "'"],
        ['&#039;', "'"],
        ['&#x27;', "'"],
      ]);

      function extractStaticReplaceToken(argNode) {
        const cur = unwrapTsExpr(argNode);
        if (!cur) return null;
        if (cur.type === 'RegExpLiteral' && typeof cur.pattern === 'string') {
          return cur.pattern.toLowerCase();
        }
        if (cur.type === 'Literal' && cur.regex && typeof cur.regex.pattern === 'string') {
          return cur.regex.pattern.toLowerCase();
        }
        const constStr = resolveConstantStringExpr(cur);
        return typeof constStr === 'string' ? constStr.toLowerCase() : null;
      }

      function collectChainedReplaceSteps(outerCall) {
        const steps = [];
        let cur = outerCall;
        while (
          cur &&
          cur.type === 'CallExpression' &&
          cur.callee &&
          cur.callee.type === 'MemberExpression'
        ) {
          const prop = getPropertyName(cur.callee);
          if ((prop !== 'replace' && prop !== 'replaceAll') || !cur.arguments || cur.arguments.length < 2) {
            break;
          }
          const patternToken = extractStaticReplaceToken(cur.arguments[0]);
          const replStr = resolveConstantStringExpr(cur.arguments[1]);
          steps.unshift({
            node: cur,
            argNode: cur.arguments[0],
            patternToken,
            replacement: typeof replStr === 'string' ? replStr.toLowerCase() : null,
          });
          visitedReplaceChains.add(cur);
          cur = cur.callee.object;
        }
        return steps;
      }

      function unwrapTsExpr(expr) {
        let cur = expr;
        while (
          cur &&
          (cur.type === 'TSAsExpression' ||
            cur.type === 'TSTypeAssertion' ||
            cur.type === 'TSNonNullExpression' ||
            cur.type === 'ParenthesizedExpression')
        ) {
          cur = cur.expression;
        }
        return cur;
      }

      function resolveConstantStringExpr(expr) {
        const cur = unwrapTsExpr(expr);
        if (!cur) return null;
        if ((cur.type === 'Literal' || cur.type === 'StringLiteral') && typeof cur.value === 'string') {
          return cur.value;
        }
        if (cur.type === 'TemplateLiteral' && (!cur.expressions || cur.expressions.length === 0)) {
          const q0 = cur.quasis && cur.quasis[0];
          return q0 && q0.value ? String(q0.value.cooked ?? q0.value.raw ?? '') : '';
        }
        if (cur.type === 'BinaryExpression' && cur.operator === '+') {
          const leftVal = resolveConstantStringExpr(cur.left);
          const rightVal = resolveConstantStringExpr(cur.right);
          if (leftVal !== null && rightVal !== null) {
            return leftVal + rightVal;
          }
        }
        return null;
      }

      function extractExprLeadingStrings(expr) {
        const cur = unwrapTsExpr(expr);
        if (!cur) return [];
        const constant = resolveConstantStringExpr(cur);
        if (constant !== null) {
          return [constant];
        }
        if (cur.type === 'TemplateLiteral' && cur.quasis && cur.quasis[0] && cur.quasis[0].value) {
          return [String(cur.quasis[0].value.cooked ?? cur.quasis[0].value.raw ?? '')];
        }
        if (cur.type === 'BinaryExpression' && cur.operator === '+') {
          const leftConst = resolveConstantStringExpr(cur.left);
          if (leftConst !== null) {
            const rightStrings = extractExprLeadingStrings(cur.right);
            if (rightStrings.length > 0) {
              return rightStrings.map((s) => `${leftConst}${s}`);
            }
            return leftConst.trim().length > 0 ? [leftConst] : [];
          }
          const leftStrings = extractExprLeadingStrings(cur.left);
          if (leftStrings.some((s) => s.trim().length > 0)) {
            return leftStrings;
          }
          return extractExprLeadingStrings(cur.right);
        }
        if (cur.type === 'ConditionalExpression') {
          return [
            ...extractExprLeadingStrings(cur.consequent),
            ...extractExprLeadingStrings(cur.alternate),
          ];
        }
        if (cur.type === 'LogicalExpression') {
          return [
            ...extractExprLeadingStrings(cur.left),
            ...extractExprLeadingStrings(cur.right),
          ];
        }
        return [];
      }

      function getJsxAttrStaticString(attrNode) {
        if (!attrNode || !attrNode.value) return null;
        const val = attrNode.value;
        if ((val.type === 'Literal' || val.type === 'StringLiteral') && typeof val.value === 'string') {
          return val.value;
        }
        if (val.type === 'JSXExpressionContainer' && val.expression) {
          const candidates = extractExprLeadingStrings(val.expression);
          return candidates.length > 0 ? candidates[0] : null;
        }
        return null;
      }

      function getJsxAttrCandidateStrings(attrNode) {
        if (!attrNode || !attrNode.value) return [];
        const val = attrNode.value;
        if ((val.type === 'Literal' || val.type === 'StringLiteral') && typeof val.value === 'string') {
          return [val.value];
        }
        if (val.type === 'JSXExpressionContainer' && val.expression) {
          return extractExprLeadingStrings(val.expression);
        }
        return [];
      }

      return {
        JSXAttribute(node) {
          if (!node.name || node.name.type !== 'JSXIdentifier') return;
          const attrName = node.name.name;
          if (attrName === 'dangerouslySetInnerHTML') {
            context.report({
              node,
              message:
                'DOM XSS sink "dangerouslySetInnerHTML" is forbidden. Render structured React elements instead.',
            });
            return;
          }
          if (attrName === 'srcDoc' || attrName === 'srcdoc') {
            context.report({
              node,
              message:
                'DOM XSS sink "srcDoc" on JSX elements is forbidden. Render structured React elements instead.',
            });
            return;
          }
          if (
            attrName === 'href' ||
            attrName === 'src' ||
            attrName === 'action' ||
            attrName === 'formAction'
          ) {
            const candidates = getJsxAttrCandidateStrings(node);
            for (const rawVal of candidates) {
              if (
                typeof rawVal === 'string' &&
                /^\s*(?:javascript\s*:|vbscript\s*:|data\s*:\s*text\/html)/i.test(rawVal)
              ) {
                context.report({
                  node,
                  message: `DOM XSS sink: dangerous "${attrName}" URI scheme (${rawVal.trim().slice(0, 24)}) is forbidden.`,
                });
                break;
              }
            }
          }
        },
        JSXOpeningElement(node) {
          const tagName =
            node.name && node.name.type === 'JSXIdentifier' ? node.name.name : null;
          if (tagName !== 'a' && tagName !== 'area') return;

          const attrs = Array.isArray(node.attributes) ? node.attributes : [];
          let targetBlankAttr = null;
          let relValue = null;

          for (const attr of attrs) {
            if (!attr || attr.type !== 'JSXAttribute' || !attr.name) continue;
            const name = attr.name.name;
            if (name === 'target') {
              const v = getJsxAttrStaticString(attr);
              if (v && v.trim().toLowerCase() === '_blank') {
                targetBlankAttr = attr;
              }
            } else if (name === 'rel') {
              relValue = getJsxAttrStaticString(attr);
            }
          }

          if (
            targetBlankAttr &&
            (!relValue || !/\b(?:noopener|noreferrer)\b/i.test(relValue))
          ) {
            context.report({
              node: targetBlankAttr,
              message: `Reverse Tabnabbing risk (CWE-1022): <${tagName} target="_blank"> must include rel="noopener noreferrer".`,
            });
          }
        },
        AssignmentExpression(node) {
          if (node.left && node.left.type === 'MemberExpression') {
            const prop = getPropertyName(node.left);
            if (prop === 'innerHTML' || prop === 'outerHTML' || prop === 'srcdoc') {
              context.report({
                node: node.left,
                message: `Unsafe DOM injection sink ".${prop} =" is forbidden.`,
              });
            }
          }
        },
        VariableDeclarator(node) {
          if (node.id && node.id.type === 'Identifier' && node.init) {
            const initUnwrapped = unwrapTsExpression(node.init);
            if (
              initUnwrapped &&
              initUnwrapped.type === 'NewExpression' &&
              initUnwrapped.callee &&
              initUnwrapped.callee.type === 'Identifier' &&
              initUnwrapped.callee.name === 'DOMParser'
            ) {
              domParserVars.add(node.id.name);
            } else {
              domParserVars.delete(node.id.name);
            }
          }
        },
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (
            (methodName === 'write' || methodName === 'writeln') &&
            (objectName === 'document' || objectName === 'window')
          ) {
            context.report({
              node,
              message: `Unsafe DOM sink "document.${methodName}()" is forbidden.`,
            });
            return;
          }
          if (
            methodName === 'insertAdjacentHTML' ||
            methodName === 'createContextualFragment' ||
            methodName === 'setHTMLUnsafe' ||
            methodName === 'parseHTMLUnsafe'
          ) {
            context.report({
              node,
              message: `Unsafe HTML parsing sink ".${methodName}()" is forbidden.`,
            });
            return;
          }
          if (methodName === 'parseFromString') {
            const calleeObj =
              node.callee &&
              (node.callee.type === 'MemberExpression' || node.callee.type === 'OptionalMemberExpression')
                ? unwrapTsExpression(node.callee.object)
                : null;
            const isInlineDomParser =
              calleeObj &&
              calleeObj.type === 'NewExpression' &&
              calleeObj.callee &&
              calleeObj.callee.type === 'Identifier' &&
              calleeObj.callee.name === 'DOMParser';
            if (isInlineDomParser || (objectName && domParserVars.has(objectName))) {
              const mimeCandidates = extractExprLeadingStrings(node.arguments && node.arguments[1]);
              if (mimeCandidates.some((m) => typeof m === 'string' && m.trim().toLowerCase() === 'image/svg+xml')) {
                context.report({
                  node,
                  message:
                    'DOMParser.parseFromString(..., "image/svg+xml") executes SVG script vectors and is strictly forbidden.',
                });
                return;
              }
              if (!isAllowedDomParserFile) {
                context.report({
                  node,
                  message:
                    'Unsafe HTML/XML parsing sink "DOMParser.parseFromString()" is restricted to src/lib/epub/epub-reader.ts.',
                });
                return;
              }
              if (
                mimeCandidates.length === 0 ||
                mimeCandidates.some(
                  (m) =>
                    !['text/html', 'application/xml', 'application/xhtml+xml'].includes(
                      String(m || '').trim().toLowerCase()
                    )
                )
              ) {
                context.report({
                  node,
                  message:
                    'DOMParser.parseFromString() inside src/lib/epub/epub-reader.ts must pass static HTML/XML MIME types only.',
                });
                return;
              }
            }
          }
          if (
            methodName === 'setAttribute' &&
            node.arguments &&
            node.arguments.length >= 2
          ) {
            const attrArg = node.arguments[0];
            const attrKey =
              attrArg &&
              (attrArg.type === 'Literal' || attrArg.type === 'StringLiteral') &&
              typeof attrArg.value === 'string'
                ? attrArg.value.trim().toLowerCase()
                : null;
            if (attrKey === 'srcdoc') {
              context.report({
                node,
                message: 'Unsafe DOM injection sink ".setAttribute(\'srcdoc\', ...)" is forbidden.',
              });
              return;
            }
            if (attrKey === 'href' || attrKey === 'src') {
              const candidates = extractExprLeadingStrings(node.arguments[1]);
              for (const rawVal of candidates) {
                if (
                  typeof rawVal === 'string' &&
                  /^\s*(?:javascript\s*:|vbscript\s*:|data\s*:\s*text\/html)/i.test(rawVal)
                ) {
                  context.report({
                    node: node.arguments[1],
                    message: `DOM XSS sink: dangerous "${attrKey}" URI scheme (${rawVal.trim().slice(0, 24)}) in setAttribute() is forbidden.`,
                  });
                  break;
                }
              }
            }
          }
          if (
            methodName === 'open' &&
            (objectName === 'window' || objectName === 'globalThis' || objectName === 'self') &&
            node.arguments &&
            node.arguments.length >= 2
          ) {
            const targetStrings = extractExprLeadingStrings(node.arguments[1]);
            const targetsBlank = targetStrings.some(
              (s) => typeof s === 'string' && s.trim().toLowerCase() === '_blank'
            );
            if (targetsBlank) {
              const featuresArg = node.arguments[2];
              if (!featuresArg) {
                context.report({
                  node,
                  message:
                    'Reverse Tabnabbing risk (CWE-1022): window.open(..., "_blank") must specify "noopener,noreferrer" in windowFeatures.',
                });
              } else {
                const featureStrings = extractExprLeadingStrings(featuresArg);
                if (
                  featureStrings.length > 0 &&
                  !featureStrings.some(
                    (s) => typeof s === 'string' && /\b(?:noopener|noreferrer)\b/i.test(s)
                  )
                ) {
                  context.report({
                    node: featuresArg,
                    message:
                      'Reverse Tabnabbing risk (CWE-1022): window.open(..., "_blank", features) must include "noopener" or "noreferrer".',
                  });
                }
              }
            }
          }
          if (
            methodName === 'postMessage' &&
            (objectName === 'window' || objectName === 'self' || objectName === 'globalThis') &&
            node.arguments &&
            node.arguments.length >= 2
          ) {
            const targetOriginArg = node.arguments[1];
            if (
              targetOriginArg &&
              (targetOriginArg.type === 'Literal' || targetOriginArg.type === 'StringLiteral') &&
              targetOriginArg.value === '*'
            ) {
              context.report({
                node: targetOriginArg,
                message:
                  'Cross-origin message leak (CWE-345): postMessage() with wildcard "*" targetOrigin is forbidden. Specify window.location.origin.',
              });
            }
          }
          if (
            (methodName === 'replace' || methodName === 'replaceAll') &&
            !visitedReplaceChains.has(node)
          ) {
            const chain = collectChainedReplaceSteps(node);
            if (chain.length >= 2) {
              const firstAmpUnescapeIdx = chain.findIndex(
                (s) => s.patternToken === '&amp;' && s.replacement === '&'
              );
              if (firstAmpUnescapeIdx !== -1) {
                const laterEntityUnescape = chain
                  .slice(firstAmpUnescapeIdx + 1)
                  .find(
                    (s) =>
                      s.patternToken &&
                      OTHER_UNESCAPE_ENTITIES.has(s.patternToken) &&
                      ENTITY_TO_RAW.get(s.patternToken) === s.replacement
                  );
                if (laterEntityUnescape) {
                  context.report({
                    node: chain[firstAmpUnescapeIdx].node,
                    message:
                      'Double-unescaping hazard (CWE-116 / js/double-escaping): replacing "&amp;" before other XML/HTML entities corrupts doubly-encoded sequences (e.g. "&amp;lt;"). Decode entities in a single regex/map pass.',
                  });
                  return;
                }
              }

              const firstOtherEscapeIdx = chain.findIndex(
                (s) =>
                  s.patternToken &&
                  RAW_ESCAPE_TO_ENTITY.has(s.patternToken) &&
                  (s.replacement === RAW_ESCAPE_TO_ENTITY.get(s.patternToken) ||
                    s.replacement === '&#39;' ||
                    s.replacement === '&#x27;')
              );
              if (firstOtherEscapeIdx !== -1) {
                const laterAmpEscape = chain
                  .slice(firstOtherEscapeIdx + 1)
                  .find((s) => s.patternToken === '&' && s.replacement === '&amp;');
                if (laterAmpEscape) {
                  context.report({
                    node: laterAmpEscape.node,
                    message:
                      'Double-escaping hazard (CWE-116 / js/double-escaping): replacing "&" with "&amp;" after escaping "<", ">", quotes, or apostrophes corrupts already-escaped entities (e.g. "&lt;" -> "&amp;lt;"). Encode entities in a single regex/map pass.',
                  });
                }
              }
            }
          }
        },
      };
    },
  },

  /**
   * 6. `bookarium-security/no-tainted-request-sink`
   * Intra-procedural taint analysis tracking request-driven data (request params, searchParams,
   * headers, cookies, body) and flagging when unsanitized data reaches fetch, redirect, DB writes,
   * shell commands, file access, or external URLs.
   */
  'no-tainted-request-sink': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Track request-originating taint and flag when unsanitized values reach sensitive sinks.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const scopeStack = [];
      const positiveGuardRestoreMap = new WeakMap();

      function restorePositiveGuards(node) {
        const restoreFn = positiveGuardRestoreMap.get(node);
        if (restoreFn) {
          positiveGuardRestoreMap.delete(node);
          restoreFn();
        }
      }

      function currentScope() {
        return scopeStack[scopeStack.length - 1] || null;
      }

      function enterFunctionScope(fnNode) {
        const parentScope = currentScope();
        const taintedVars = new Map(parentScope ? parentScope.taintedVars : undefined);
        const sanitizedVars = new Map(parentScope ? parentScope.sanitizedVars : undefined);
        const fetchAliases = new Set(parentScope ? parentScope.fetchAliases : undefined);

        // Shadow any inherited module/outer variable that matches this function's own parameters
        if (fnNode && Array.isArray(fnNode.params)) {
          for (const param of fnNode.params) {
            for (const name of extractPatternBindingNames(param)) {
              taintedVars.delete(name);
              sanitizedVars.delete(name);
              fetchAliases.delete(name);
            }
            if (param.type === 'ObjectPattern') {
              for (const prop of param.properties || []) {
                const keyName = prop.key && prop.key.name;
                if (keyName === 'params' && prop.value) {
                  for (const paramBinding of extractPatternBindingNames(prop.value)) {
                    taintedVars.set(paramBinding, 'request params');
                  }
                }
              }
            }
          }
        }

        scopeStack.push({ taintedVars, sanitizedVars, fetchAliases });
      }

      function exitFunctionScope() {
        scopeStack.pop();
      }

      function recordBindingFromInit(idNode, initNode, operator = '=') {
        const scope = currentScope();
        if (!scope || !idNode) return;

        // Uninitialized declarations (`let x;`) shadow outer tainted/sanitized state cleanly
        if (!initNode) {
          for (const boundName of extractPatternBindingNames(idNode)) {
            scope.taintedVars.delete(boundName);
            scope.sanitizedVars.delete(boundName);
            scope.fetchAliases.delete(boundName);
          }
          return;
        }

        // Compound assignments (`+=`, `||=`, `??=`, `&&=`): propagate RHS taint, keep LHS taint, evict stale sanitization
        if (operator !== '=') {
          const rhsTaint = evaluateNodeTaint(
            initNode,
            scope.taintedVars,
            scope.sanitizedVars,
            'UNKNOWN'
          );
          for (const boundName of extractPatternBindingNames(idNode)) {
            scope.sanitizedVars.delete(boundName);
            scope.fetchAliases.delete(boundName);
            if (rhsTaint) {
              scope.taintedVars.set(boundName, rhsTaint);
            }
          }
          return;
        }

        if (idNode.type === 'Identifier') {
          if (isFetchReferenceExpr(initNode, scope.fetchAliases)) {
            scope.fetchAliases.add(idNode.name);
          } else {
            scope.fetchAliases.delete(idNode.name);
          }

          const sinks = getNodeSanitizedSinks(initNode, scope.sanitizedVars, scope.taintedVars);
          const taintSource = evaluateNodeTaint(
            initNode,
            scope.taintedVars,
            scope.sanitizedVars,
            'UNKNOWN'
          );
          if (sinks) {
            scope.sanitizedVars.set(idNode.name, sinks);
            if (sinks.has('*')) {
              scope.taintedVars.delete(idNode.name);
            } else if (taintSource) {
              scope.taintedVars.set(idNode.name, taintSource);
            } else {
              scope.taintedVars.delete(idNode.name);
            }
            return;
          }

          scope.sanitizedVars.delete(idNode.name);
          if (taintSource) {
            scope.taintedVars.set(idNode.name, taintSource);
          } else {
            scope.taintedVars.delete(idNode.name);
          }
          return;
        }

        const initTaint = evaluateNodeTaint(
          initNode,
          scope.taintedVars,
          scope.sanitizedVars,
          'UNKNOWN'
        );
        for (const targetId of extractPatternBindingNames(idNode, { excludeNames: ['searchParams'] })) {
          scope.sanitizedVars.delete(targetId);
          scope.fetchAliases.delete(targetId);
          if (initTaint) {
            scope.taintedVars.set(targetId, initTaint);
          } else {
            scope.taintedVars.delete(targetId);
          }
        }
      }

      return {
        Program: enterFunctionScope,
        'Program:exit': exitFunctionScope,
        FunctionDeclaration: enterFunctionScope,
        'FunctionDeclaration:exit': exitFunctionScope,
        FunctionExpression: enterFunctionScope,
        'FunctionExpression:exit': exitFunctionScope,
        ArrowFunctionExpression: enterFunctionScope,
        'ArrowFunctionExpression:exit': exitFunctionScope,

        VariableDeclarator(node) {
          recordBindingFromInit(node.id, node.init);
        },

        AssignmentExpression(node) {
          const scope = currentScope();
          if (!scope) return;

          // Check external URL assignment sink & Prototype Pollution computed key sink
          if (node.left && node.left.type === 'MemberExpression') {
            if (node.left.computed && node.left.property) {
              const keyTaint = evaluateNodeTaint(
                node.left.property,
                scope.taintedVars,
                scope.sanitizedVars,
                '*'
              );
              if (keyTaint && !keyTaint.startsWith('CLI ')) {
                context.report({
                  node: node.left.property,
                  message: `Tainted key from ${keyTaint} used in dynamic computed property assignment (Prototype Pollution risk). Validate key against an explicit allowlist or use a Map.`,
                });
                return;
              }
            }

            const prop = getPropertyName(node.left);
            const objName =
              node.left.object && node.left.object.type === 'Identifier'
                ? node.left.object.name
                : node.left.object &&
                    node.left.object.type === 'MemberExpression'
                  ? getPropertyName(node.left.object)
                  : null;

            if (objName === 'location' && (prop === 'href' || prop === 'search')) {
              const taint = evaluateNodeTaint(
                node.right,
                scope.taintedVars,
                scope.sanitizedVars,
                'navigation'
              );
              if (taint) {
                context.report({
                  node: node.right,
                  message: `Tainted data from ${taint} reaches external URL sink (location.${prop}) without sanitization.`,
                });
              }
              return;
            }
          }

          recordBindingFromInit(node.left, node.right, node.operator);
        },

        JSXAttribute(node) {
          const scope = currentScope();
          if (!scope || !node.name || node.name.type !== 'JSXIdentifier') return;
          const attrName = node.name.name;
          if (
            attrName !== 'href' &&
            attrName !== 'action' &&
            attrName !== 'formAction' &&
            attrName !== 'src'
          ) {
            return;
          }
          if (!node.value || node.value.type !== 'JSXExpressionContainer' || !node.value.expression) {
            return;
          }
          if (isSafeClientNavigationTarget(node.value.expression)) {
            return;
          }
          const taint = evaluateNodeTaint(
            node.value.expression,
            scope.taintedVars,
            scope.sanitizedVars,
            'navigation'
          );
          if (taint) {
            context.report({
              node: node.value.expression,
              message: `Tainted data from ${taint} reaches JSX "${attrName}" sink without sanitization.`,
            });
          }
        },

        IfStatement(node) {
          const scope = currentScope();
          if (!scope) return;
          const { positiveGuarded, negativeGuarded } = extractUrlValidatorGuardedVars(
            node.test
          );
          // Positive guard: `if (isAllowedR2EndpointUrl(x)) { ... }` -> mark sanitized strictly inside consequent
          if (positiveGuarded.length > 0 && node.consequent) {
            const snapshots = positiveGuarded.map((item) => ({
              name: item.name,
              hadSanitized: scope.sanitizedVars.has(item.name),
              prevSanitized: scope.sanitizedVars.get(item.name),
              hadTainted: scope.taintedVars.has(item.name),
              prevTainted: scope.taintedVars.get(item.name),
            }));
            for (const item of positiveGuarded) {
              scope.sanitizedVars.set(item.name, item.sinks);
              if (item.sinks.has('*')) {
                scope.taintedVars.delete(item.name);
              }
            }
            let restored = false;
            const restoreFn = () => {
              if (restored) return;
              restored = true;
              for (const snap of snapshots) {
                if (snap.hadSanitized) {
                  scope.sanitizedVars.set(snap.name, snap.prevSanitized);
                } else {
                  scope.sanitizedVars.delete(snap.name);
                }
                if (snap.hadTainted) {
                  scope.taintedVars.set(snap.name, snap.prevTainted);
                } else {
                  scope.taintedVars.delete(snap.name);
                }
              }
            };
            positiveGuardRestoreMap.set(node.consequent, restoreFn);
            positiveGuardRestoreMap.set(node, restoreFn);
          }
          // Early-return negative guard: `if (!isAllowedR2EndpointUrl(x)) { return ... }` -> mark sanitized for rest of scope
          if (
            negativeGuarded.length > 0 &&
            blockAlwaysReturnsOrThrows(node.consequent)
          ) {
            for (const item of negativeGuarded) {
              scope.sanitizedVars.set(item.name, item.sinks);
              if (item.sinks.has('*')) {
                scope.taintedVars.delete(item.name);
              }
            }
          }
        },

        'BlockStatement:exit'(node) {
          restorePositiveGuards(node);
        },
        'ExpressionStatement:exit'(node) {
          restorePositiveGuards(node);
        },
        'ReturnStatement:exit'(node) {
          restorePositiveGuards(node);
        },
        'IfStatement:exit'(node) {
          restorePositiveGuards(node);
        },

        CallExpression(node) {
          const scope = currentScope();
          if (!scope) return;

          const { objectName, methodName } = getCalleeName(node);
          const arg0 = node.arguments && node.arguments[0];
          const arg1 = node.arguments && node.arguments[1];

          // 1. SINK: fetch(urlArg) or Node http/https client `.get(urlArg)` / `.request(urlArg)`
          const isNodeHttpCall =
            (objectName === 'http' || objectName === 'https' || objectName === 'client') &&
            (methodName === 'get' || methodName === 'request');
          const isFetchSinkCall = isFetchCall(node, scope.fetchAliases);
          if (isFetchSinkCall || isNodeHttpCall) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fetch'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches ${isNodeHttpCall ? `${objectName}.${methodName}` : 'fetch'}() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
            return;
          }

          // 2. SINK: NextResponse.redirect / Response.redirect / redirect / permanentRedirect / Location headers
          if (
            ((objectName === 'NextResponse' || objectName === 'Response') &&
              methodName === 'redirect') ||
            (objectName === null &&
              (methodName === 'redirect' || methodName === 'permanentRedirect'))
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'redirect'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches ${methodName}() sink without sanitization (Open Redirect risk). Use sanitizeRedirectPath() and resolveCanonicalAuthOrigin().`,
              });
            }
            return;
          }

          if (
            (methodName === 'set' || methodName === 'append') &&
            (objectName === 'headers' || String(objectName || '').toLowerCase().endsWith('headers')) &&
            arg0 &&
            (arg0.type === 'Literal' || arg0.type === 'StringLiteral') &&
            typeof arg0.value === 'string' &&
            /^location$/i.test(arg0.value.trim()) &&
            arg1
          ) {
            const locTaint = evaluateNodeTaint(
              arg1,
              scope.taintedVars,
              scope.sanitizedVars,
              'redirect'
            );
            if (locTaint) {
              context.report({
                node: arg1,
                message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk). Use sanitizeRedirectPath() and resolveCanonicalAuthOrigin().`,
              });
            }
            return;
          }

          if (
            (objectName === 'NextResponse' || objectName === 'Response') &&
            methodName === 'json' &&
            arg1 &&
            arg1.type === 'ObjectExpression'
          ) {
            for (const prop of arg1.properties || []) {
              if (!prop || prop.type === 'SpreadElement' || !prop.key) continue;
              if ((prop.key.name || prop.key.value) === 'headers' && prop.value) {
                for (const locVal of extractLocationHeaderValueExpr(prop.value)) {
                  const locTaint = evaluateNodeTaint(
                    locVal,
                    scope.taintedVars,
                    scope.sanitizedVars,
                    'redirect'
                  );
                  if (locTaint) {
                    context.report({
                      node: locVal,
                      message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk).`,
                    });
                  }
                }
              }
            }
          }

          // 2b. SINK: DOMParser.parseFromString(taintedHtml, ...)
          if (methodName === 'parseFromString' && arg0) {
            const parseTaint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'dom'
            );
            if (parseTaint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${parseTaint} reaches DOMParser.parseFromString() sink without sanitization.`,
              });
              return;
            }
          }

          // 3. SINK: Database writes (.insert, .upsert, .update, .rpc)
          if (
            methodName &&
            DB_WRITE_METHODS.has(methodName) &&
            node.callee.type === 'MemberExpression'
          ) {
            const payloadArg = methodName === 'rpc' ? arg1 || arg0 : arg0;
            const taint = evaluateNodeTaint(
              payloadArg,
              scope.taintedVars,
              scope.sanitizedVars,
              'db'
            );
            if (taint && !taint.startsWith('CLI ')) {
              context.report({
                node: payloadArg || node,
                message: `Tainted data from ${taint} reaches database write sink (.${methodName}()) without validation or sanitization.`,
              });
            }
            return;
          }

          // 4. SINK: Shell commands (exec, execSync, spawn, etc.)
          if (isShellExecCall(node)) {
            const isDirectNoShellSpawn =
              (methodName === 'spawn' ||
                methodName === 'spawnSync' ||
                methodName === 'execFile' ||
                methodName === 'execFileSync') &&
              (node.arguments || []).some(
                (arg) =>
                  arg &&
                  arg.type === 'ObjectExpression' &&
                  (arg.properties || []).some(
                    (p) =>
                      p &&
                      (p.type === 'Property' || p.type === 'ObjectProperty') &&
                      p.key &&
                      (p.key.name || p.key.value) === 'shell' &&
                      p.value &&
                      (p.value.type === 'BooleanLiteral' || p.value.type === 'Literal') &&
                      p.value.value === false
                  )
              );
            const callArgs = node.arguments || [];
            for (let idx = 0; idx < callArgs.length; idx += 1) {
              const arg = callArgs[idx];
              const sinkKind = isDirectNoShellSpawn
                ? idx === 0
                  ? 'shell'
                  : 'local-dev-url'
                : 'shell';
              const taint = evaluateNodeTaint(
                arg,
                scope.taintedVars,
                scope.sanitizedVars,
                sinkKind
              );
              if (taint) {
                context.report({
                  node: arg,
                  message: `Tainted data from ${taint} reaches shell command sink (${methodName}()) (Command Injection risk).`,
                });
              }
            }
            return;
          }

          // 5. SINK: File system access (fs.readFile*, fs.writeFile*, fs.unlink*, etc.)
          if (methodName && FS_ACCESS_METHODS.has(methodName)) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fs'
            );
            if (taint && !taint.startsWith('CLI ')) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches file system sink (${methodName}()) (Path Traversal risk).`,
              });
            }
            return;
          }

          // 6. SINK: External URL navigation (window.open, location.assign, location.replace)
          if (
            (objectName === 'window' && methodName === 'open') ||
            (objectName === 'location' &&
              (methodName === 'assign' || methodName === 'replace'))
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'navigation'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches external URL navigation sink (${objectName}.${methodName}()) without sanitization.`,
              });
            }
            return;
          }

          // 6b. SINK: Client router navigation (router.push, router.replace) — skip static relative single-slash / ROUTES prefixes
          if (
            objectName === 'router' &&
            (methodName === 'push' || methodName === 'replace') &&
            arg0
          ) {
            if (!isSafeClientNavigationTarget(arg0)) {
              const taint = evaluateNodeTaint(
                arg0,
                scope.taintedVars,
                scope.sanitizedVars,
                'navigation'
              );
              if (taint) {
                context.report({
                  node: arg0,
                  message: `Tainted data from ${taint} reaches client navigation sink (${objectName}.${methodName}()) without sanitization.`,
                });
              }
            }
            return;
          }

          // 7. SINK: PostgREST filter string injection (.or(), .filter()) (CWE-943)
          if (
            (methodName === 'or' || methodName === 'filter') &&
            node.callee.type === 'MemberExpression'
          ) {
            for (const arg of node.arguments || []) {
              const taint = evaluateNodeTaint(
                arg,
                scope.taintedVars,
                scope.sanitizedVars,
                'filter'
              );
              if (taint) {
                context.report({
                  node: arg,
                  message: `Tainted data from ${taint} reaches PostgREST .${methodName}() filter string without sanitization (PostgREST Filter Injection CWE-943). Sanitize via parseCatalogQuery() or numeric validation first.`,
                });
                continue;
              }
              if (methodName === 'or' && arg && arg.type === 'TemplateLiteral') {
                for (const expr of arg.expressions || []) {
                  if (!isSanitizedNode(expr, 'filter', scope.sanitizedVars, null)) {
                    context.report({
                      node: expr,
                      message:
                        'Unvalidated interpolation inside PostgREST .or() filter template (PostgREST Filter Injection CWE-943). Validate identifiers with isSafePostgrestFilterId() or isValidUuid() first.',
                    });
                    break;
                  }
                }
              }
            }
            return;
          }

          // 8. SINK: Dynamic RegExp(tainted) call (ReDoS CWE-1333)
          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window')
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'regex'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches dynamic RegExp() constructor without sanitization (ReDoS CWE-1333 risk).`,
              });
            }
          }
        },

        OptionalCallExpression(node) {
          const scope = currentScope();
          if (!scope) return;
          if (isFetchCall(node, scope.fetchAliases)) {
            const arg0 = node.arguments && node.arguments[0];
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fetch'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches fetch() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
          }
        },
        NewExpression(node) {
          const scope = currentScope();
          if (!scope) return;
          const { objectName, methodName } = getCalleeName(node);
          const arg0 = node.arguments && node.arguments[0];
          const arg1 = node.arguments && node.arguments[1];
          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window')
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'regex'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches dynamic new RegExp() constructor without sanitization (ReDoS CWE-1333 risk).`,
              });
            }
          } else if (
            methodName === 'Request' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window' ||
              objectName === 'self' ||
              objectName === 'global')
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fetch'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches new Request() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
          } else if (objectName === null && methodName === 'Headers' && arg0) {
            for (const locVal of extractLocationHeaderValueExpr(arg0)) {
              const locTaint = evaluateNodeTaint(
                locVal,
                scope.taintedVars,
                scope.sanitizedVars,
                'redirect'
              );
              if (locTaint) {
                context.report({
                  node: locVal,
                  message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk).`,
                });
              }
            }
          } else if (
            objectName === null &&
            (methodName === 'Response' || methodName === 'NextResponse') &&
            arg1 &&
            arg1.type === 'ObjectExpression'
          ) {
            for (const prop of arg1.properties || []) {
              if (!prop || prop.type === 'SpreadElement' || !prop.key) continue;
              if ((prop.key.name || prop.key.value) === 'headers' && prop.value) {
                for (const locVal of extractLocationHeaderValueExpr(prop.value)) {
                  const locTaint = evaluateNodeTaint(
                    locVal,
                    scope.taintedVars,
                    scope.sanitizedVars,
                    'redirect'
                  );
                  if (locTaint) {
                    context.report({
                      node: locVal,
                      message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk).`,
                    });
                  }
                }
              }
            }
          }
        },
      };
    },
  },

  /**
   * 7. `bookarium-security/no-secret-env-or-public-route-leak`
   * Project-level security rules:
   * - No NEXT_PUBLIC_* variables for secret material
   * - No hardcoded JWT/secret tokens in Supabase client creation or credential assignments
   * - Public API routes (`src/app/api/**\/route.ts`) must not use SUPABASE_SERVICE_ROLE_KEY,
   *   must not serialize `process.env` into responses, and must invoke `RateLimiter.check()`.
   */
  'no-secret-env-or-public-route-leak': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Enforce project-level secret env naming, credential literal guards, and public API route security invariants.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const isPublicApiRoute = isApiRouteFile(filename);
      const HTTP_EXPORT_METHODS = new Set([
        'GET',
        'POST',
        'PUT',
        'DELETE',
        'PATCH',
        'HEAD',
        'OPTIONS',
      ]);
      const fnStack = [];
      const fnStatsMap = new WeakMap();
      const namedDecls = new Map();
      const headerConstNames = new Set();
      const exportedHandlers = [];

      function getOrCreateFnStats(fnNode) {
        let stats = fnStatsMap.get(fnNode);
        if (!stats) {
          stats = {
            hasDirectRateLimiter: false,
            hasDirectHeaders: false,
            calledIdentifiers: new Set(),
          };
          fnStatsMap.set(fnNode, stats);
        }
        return stats;
      }

      function exprBuildsApiHeaders(exprNode, visited = new Set(), depth = 0) {
        if (!exprNode || typeof exprNode !== 'object' || depth > 8 || visited.has(exprNode)) {
          return false;
        }
        visited.add(exprNode);
        const cur = unwrapTsExpression(exprNode);
        if (!cur) return false;
        if (cur.type === 'Identifier') {
          return headerConstNames.has(cur.name);
        }
        if (cur.type === 'CallExpression' || cur.type === 'OptionalCallExpression') {
          const { methodName } = getCalleeName(cur);
          if (
            methodName === 'buildApiSecurityHeaders' ||
            methodName === 'createNoStoreErrorResponse' ||
            methodName === 'createRateLimitErrorResponse'
          ) {
            return true;
          }
        }
        if (
          cur.type === 'FunctionDeclaration' ||
          cur.type === 'FunctionExpression' ||
          cur.type === 'ArrowFunctionExpression'
        ) {
          return false;
        }
        for (const [k, v] of Object.entries(cur)) {
          if (k === 'parent' || k === 'loc' || k === 'range' || k === 'tokens' || k === 'comments') {
            continue;
          }
          if (Array.isArray(v)) {
            for (const item of v) {
              if (item && typeof item === 'object' && exprBuildsApiHeaders(item, visited, depth + 1)) {
                return true;
              }
            }
          } else if (v && typeof v === 'object') {
            if (exprBuildsApiHeaders(v, visited, depth + 1)) return true;
          }
        }
        return false;
      }

      function enterAnyFunction(node) {
        getOrCreateFnStats(node);
        fnStack.push(node);
      }

      function exitAnyFunction(node) {
        if (fnStack.length > 0 && fnStack[fnStack.length - 1] === node) {
          fnStack.pop();
        }
      }

      function resolveHandlerCandidates(exprNode, visitedNames = new Set()) {
        const cur = unwrapTsExpression(exprNode);
        if (!cur) return [];
        if (
          cur.type === 'FunctionDeclaration' ||
          cur.type === 'FunctionExpression' ||
          cur.type === 'ArrowFunctionExpression'
        ) {
          return [cur];
        }
        if (cur.type === 'Identifier') {
          if (visitedNames.has(cur.name) || !namedDecls.has(cur.name)) return [];
          visitedNames.add(cur.name);
          return resolveHandlerCandidates(namedDecls.get(cur.name), visitedNames);
        }
        if (cur.type === 'CallExpression' || cur.type === 'OptionalCallExpression') {
          const out = [...resolveHandlerCandidates(cur.callee, visitedNames)];
          for (const arg of cur.arguments || []) {
            out.push(...resolveHandlerCandidates(arg, visitedNames));
          }
          return out;
        }
        return [];
      }

      return {
        FunctionDeclaration(node) {
          if (node.id && node.id.type === 'Identifier') {
            namedDecls.set(node.id.name, node);
          }
          enterAnyFunction(node);
        },
        'FunctionDeclaration:exit': exitAnyFunction,
        FunctionExpression: enterAnyFunction,
        'FunctionExpression:exit': exitAnyFunction,
        ArrowFunctionExpression: enterAnyFunction,
        'ArrowFunctionExpression:exit': exitAnyFunction,

        VariableDeclarator(node) {
          if (node.id && node.id.type === 'Identifier' && node.init) {
            namedDecls.set(node.id.name, node.init);
            if (exprBuildsApiHeaders(node.init)) {
              headerConstNames.add(node.id.name);
            }
          }
        },

        ExportNamedDeclaration(node) {
          if (!isPublicApiRoute) return;
          if (node.declaration) {
            if (
              node.declaration.type === 'FunctionDeclaration' &&
              node.declaration.id &&
              HTTP_EXPORT_METHODS.has(node.declaration.id.name)
            ) {
              exportedHandlers.push({
                name: node.declaration.id.name,
                reportNode: node.declaration,
                targetExpr: node.declaration,
              });
            } else if (node.declaration.type === 'VariableDeclaration') {
              for (const decl of node.declaration.declarations || []) {
                if (
                  decl &&
                  decl.id &&
                  decl.id.type === 'Identifier' &&
                  HTTP_EXPORT_METHODS.has(decl.id.name) &&
                  decl.init
                ) {
                  exportedHandlers.push({
                    name: decl.id.name,
                    reportNode: decl.init,
                    targetExpr: decl.init,
                  });
                }
              }
            }
          } else if (Array.isArray(node.specifiers) && !node.source) {
            for (const spec of node.specifiers) {
              if (!spec || spec.type !== 'ExportSpecifier' || !spec.exported) continue;
              const exportedName =
                spec.exported.type === 'Identifier'
                  ? spec.exported.name
                  : spec.exported.value;
              if (exportedName && HTTP_EXPORT_METHODS.has(exportedName) && spec.local) {
                exportedHandlers.push({
                  name: exportedName,
                  reportNode: spec,
                  targetExpr: spec.local,
                });
              }
            }
          }
        },

        MemberExpression(node) {
          if (!isProcessEnvObject(node.object)) return;
          const envName = getPropertyName(node);
          if (!envName) return;

          // Project Rule 3: No NEXT_PUBLIC_* variables for secret material
          if (SECRET_NEXT_PUBLIC_PATTERN.test(envName)) {
            context.report({
              node,
              message: `Environment variable "${envName}" violates Project Security Rule: never prefix secret/private/token/service_role variables with NEXT_PUBLIC_.`,
            });
          }

          // Project Rule 5a: Public API routes must not use SUPABASE_SERVICE_ROLE_KEY
          if (isPublicApiRoute && envName === 'SUPABASE_SERVICE_ROLE_KEY') {
            context.report({
              node,
              message:
                'Public API route must not reference SUPABASE_SERVICE_ROLE_KEY. Service role privilege is restricted strictly to offline CLI scripts.',
            });
          }
        },

        SpreadElement(node) {
          if (!isPublicApiRoute) return;
          const activeFn = fnStack.length > 0 ? fnStack[fnStack.length - 1] : null;
          if (!activeFn || !node.argument || node.argument.type !== 'Identifier') return;
          if (headerConstNames.has(node.argument.name)) {
            getOrCreateFnStats(activeFn).hasDirectHeaders = true;
          }
        },

        NewExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (
            objectName === null &&
            (methodName === 'Response' || methodName === 'NextResponse')
          ) {
            const bodyArg = node.arguments && node.arguments[0];
            if (bodyArg && containsProcessEnvObject(bodyArg)) {
              context.report({
                node: bodyArg,
                message:
                  'Exposing raw process.env in an HTTP response body is strictly forbidden.',
              });
            }
          }
        },

        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);

          // Track RateLimiter.check() & buildApiSecurityHeaders() per enclosing function + helper refs
          const activeFn = fnStack.length > 0 ? fnStack[fnStack.length - 1] : null;
          const activeStats = activeFn ? getOrCreateFnStats(activeFn) : null;
          if (isPublicApiRoute && activeStats) {
            if (
              methodName === 'check' &&
              objectName &&
              objectName.toLowerCase().includes('ratelimiter')
            ) {
              activeStats.hasDirectRateLimiter = true;
            }
            if (
              methodName === 'buildApiSecurityHeaders' ||
              methodName === 'createNoStoreErrorResponse' ||
              methodName === 'createRateLimitErrorResponse'
            ) {
              activeStats.hasDirectHeaders = true;
            }
            if (node.callee && node.callee.type === 'Identifier') {
              activeStats.calledIdentifiers.add(node.callee.name);
            }
            for (const arg of node.arguments || []) {
              const unwrappedArg = unwrapTsExpression(arg);
              if (unwrappedArg && unwrappedArg.type === 'Identifier') {
                activeStats.calledIdentifiers.add(unwrappedArg.name);
                if (headerConstNames.has(unwrappedArg.name)) {
                  activeStats.hasDirectHeaders = true;
                }
              } else if (exprBuildsApiHeaders(arg)) {
                activeStats.hasDirectHeaders = true;
              }
            }
          }

          // Project Rule 5c: Enforce explicit sameSite and protocol-aware secure flags on response cookie writes
          if (
            methodName === 'set' &&
            node.callee &&
            node.callee.type === 'MemberExpression' &&
            node.callee.object
          ) {
            const calleeObj = node.callee.object;
            const isResponseCookiesProp =
              calleeObj.type === 'MemberExpression' &&
              getPropertyName(calleeObj) === 'cookies' &&
              !(
                calleeObj.object &&
                calleeObj.object.type === 'Identifier' &&
                /^(?:req|request)$/i.test(calleeObj.object.name)
              );
            const isCookieStoreVar =
              calleeObj.type === 'Identifier' && calleeObj.name === 'cookieStore';

            if (isResponseCookiesProp || isCookieStoreVar) {
              const args = node.arguments || [];
              if (args.length < 3) {
                context.report({
                  node,
                  message:
                    'Response cookies.set() must provide explicit security options ({ sameSite, secure }).',
                });
              } else if (args[2] && args[2].type === 'ObjectExpression') {
                const props = args[2].properties || [];
                const hasSpread = props.some((p) => p.type === 'SpreadElement');
                const propMap = new Map();
                for (const p of props) {
                  if (p && p.type !== 'SpreadElement' && p.key) {
                    const keyLower = String(p.key.name || p.key.value || '').toLowerCase();
                    if (keyLower) propMap.set(keyLower, p);
                  }
                }
                const secureProp = propMap.get('secure');
                if (
                  secureProp &&
                  secureProp.value &&
                  (secureProp.value.type === 'BooleanLiteral' || secureProp.value.type === 'Literal') &&
                  secureProp.value.value === false
                ) {
                  context.report({
                    node: secureProp,
                    message:
                      'Response cookies.set() must not hardcode "secure: false". Derive protocol-aware secure flag via isHttpsRequest(request).',
                  });
                } else if (hasSpread) {
                  if (!propMap.has('secure')) {
                    context.report({
                      node: args[2],
                      message:
                        'Response cookies.set() with object spread options must explicitly enforce a protocol-aware "secure" attribute.',
                    });
                  }
                } else if (!propMap.has('samesite') || !propMap.has('secure')) {
                  context.report({
                    node: args[2],
                    message:
                      'Response cookies.set() options must declare explicit "sameSite" and protocol-aware "secure" attributes.',
                  });
                }
              }
            }
          }

          // Project Rule 2: No hardcoded JWT / secret keys passed to createClient / createBrowserClient / createServerClient
          if (
            methodName === 'createClient' ||
            methodName === 'createBrowserClient' ||
            methodName === 'createServerClient'
          ) {
            const keyArg = node.arguments && node.arguments[1];
            if (
              keyArg &&
              (keyArg.type === 'Literal' || keyArg.type === 'StringLiteral') &&
              typeof keyArg.value === 'string' &&
              (/^eyJ[A-Za-z0-9_-]{10,}\./.test(keyArg.value) ||
                /^sbp_[A-Za-z0-9]{15,}/.test(keyArg.value) ||
                /^sb_secret_[A-Za-z0-9]{10,}/.test(keyArg.value))
            ) {
              context.report({
                node: keyArg,
                message:
                  'Hardcoded Supabase JWT or secret token in client initializer is forbidden.',
              });
            }
          }

          // Project Rule 5b: Never serialize `process.env` into NextResponse.json(), Response.json(), or JSON.stringify()
          if (
            ((objectName === 'NextResponse' || objectName === 'Response') &&
              methodName === 'json') ||
            (objectName === 'JSON' && methodName === 'stringify')
          ) {
            const bodyArg = node.arguments && node.arguments[0];
            if (bodyArg && containsProcessEnvObject(bodyArg)) {
              context.report({
                node: bodyArg,
                message:
                  objectName === 'JSON'
                    ? 'Exposing raw process.env via JSON.stringify() is strictly forbidden.'
                    : 'Exposing raw process.env in an HTTP JSON response is strictly forbidden.',
              });
            }
          }
        },

        'Program:exit'() {
          if (!isPublicApiRoute) return;
          for (const handler of exportedHandlers) {
            const queue = [...resolveHandlerCandidates(handler.targetExpr)];
            const visitedFns = new Set();
            let hasRateLimiterCheck = false;
            let hasApiSecurityHeaders = false;

            while (queue.length > 0) {
              const fnNode = queue.shift();
              if (!fnNode || visitedFns.has(fnNode)) continue;
              visitedFns.add(fnNode);
              const stats = fnStatsMap.get(fnNode);
              if (!stats) continue;
              if (stats.hasDirectRateLimiter) hasRateLimiterCheck = true;
              if (stats.hasDirectHeaders) hasApiSecurityHeaders = true;
              for (const refName of stats.calledIdentifiers) {
                if (headerConstNames.has(refName)) {
                  hasApiSecurityHeaders = true;
                }
                if (namedDecls.has(refName)) {
                  queue.push(...resolveHandlerCandidates(namedDecls.get(refName)));
                }
              }
            }

            if (!hasRateLimiterCheck) {
              context.report({
                node: handler.reportNode,
                message: `Public API route handler "${handler.name}" must enforce rate limiting via RateLimiter.check() before processing requests.`,
              });
            }
            if (!hasApiSecurityHeaders) {
              context.report({
                node: handler.reportNode,
                message: `Public API route handler "${handler.name}" must enforce buildApiSecurityHeaders() (X-Content-Type-Options & Cross-Origin-Resource-Policy).`,
              });
            }
          }
        },
      };
    },
  },

  /**
   * 8. `bookarium-security/no-focused-or-tautological-tests`
   * Enforces Rule 3 test integrity: no `.only` focused tests and no `expect(true).toBe(true)` tautologies.
   */
  'no-focused-or-tautological-tests': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Forbid focused (.only) tests and tautological assertions (e.g. expect(true).toBe(true)) in test suites.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (!isTestOrMockFile(filename)) return {};

      function hasAssertionInNode(rootNode) {
        const stack = [rootNode];
        const visited = new Set();
        while (stack.length > 0) {
          const cur = stack.pop();
          if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
          visited.add(cur);

          if (cur.type === 'CallExpression' && cur.callee) {
            const callee = cur.callee;
            if (
              callee.type === 'Identifier' &&
              (callee.name === 'expect' || /^(?:assert|verify|check|expect)[A-Z_]/.test(callee.name))
            ) {
              return true;
            }
            if (
              callee.type === 'MemberExpression' &&
              callee.object &&
              callee.object.type === 'Identifier' &&
              callee.object.name === 'expect'
            ) {
              return true;
            }
          }

          for (const [k, v] of Object.entries(cur)) {
            if (k === 'parent' || k === 'loc' || k === 'range' || k === 'tokens' || k === 'comments') {
              continue;
            }
            if (Array.isArray(v)) {
              for (const item of v) {
                if (item && typeof item === 'object') stack.push(item);
              }
            } else if (v && typeof v === 'object') {
              stack.push(v);
            }
          }
        }
        return false;
      }

      return {
        MemberExpression(node) {
          const prop = getPropertyName(node);
          if (
            prop === 'only' &&
            node.object &&
            node.object.type === 'Identifier' &&
            ['describe', 'it', 'test', 'suite'].includes(node.object.name)
          ) {
            context.report({
              node,
              message: `Focused test "${node.object.name}.only" is forbidden in committed test suites.`,
            });
          }
        },
        CallExpression(node) {
          // 1. Detect zero-assertion it(...) / test(...) blocks
          if (
            node.callee &&
            node.callee.type === 'Identifier' &&
            (node.callee.name === 'it' || node.callee.name === 'test') &&
            Array.isArray(node.arguments) &&
            node.arguments.length >= 2
          ) {
            const titleArg = node.arguments[0];
            const fnArg = node.arguments.find(
              (a) =>
                a &&
                (a.type === 'ArrowFunctionExpression' || a.type === 'FunctionExpression')
            );
            if (fnArg && !hasAssertionInNode(fnArg.body)) {
              const titleText =
                titleArg &&
                (titleArg.type === 'Literal' || titleArg.type === 'StringLiteral') &&
                typeof titleArg.value === 'string'
                  ? titleArg.value
                  : '<anonymous test>';
              context.report({
                node,
                message: `Zero-assertion test "${titleText}" violates Rule 3 (Anti-Tautology Protocol). Every test must assert genuine application state or DOM behavior via expect(...).`,
              });
            }
          }

          // 2. Detect expect(<literal>).toBe(<same literal>)
          if (
            node.callee &&
            node.callee.type === 'MemberExpression' &&
            ['toBe', 'toEqual', 'toStrictEqual'].includes(
              getPropertyName(node.callee)
            ) &&
            node.callee.object &&
            node.callee.object.type === 'CallExpression' &&
            node.callee.object.callee &&
            node.callee.object.callee.type === 'Identifier' &&
            node.callee.object.callee.name === 'expect'
          ) {
            const actualArg =
              node.callee.object.arguments && node.callee.object.arguments[0];
            const expectedArg = node.arguments && node.arguments[0];
            if (
              actualArg &&
              expectedArg &&
              (actualArg.type === 'Literal' ||
                actualArg.type === 'BooleanLiteral' ||
                actualArg.type === 'NumericLiteral' ||
                actualArg.type === 'StringLiteral') &&
              (expectedArg.type === 'Literal' ||
                expectedArg.type === 'BooleanLiteral' ||
                expectedArg.type === 'NumericLiteral' ||
                expectedArg.type === 'StringLiteral') &&
              actualArg.value === expectedArg.value
            ) {
              context.report({
                node,
                message: `Tautological assertion "expect(${JSON.stringify(actualArg.value)}).${getPropertyName(node.callee)}(${JSON.stringify(expectedArg.value)})" violates Rule 3 (Anti-Tautology Protocol). Assert genuine application state or DOM behavior.`,
              });
            }
          }
        },
      };
    },
  },

  /**
   * 9. `bookarium-security/enforce-gutenberg-and-copyright-policy`
   * Enforces Rule 2 & Rule 4 (Public Domain Integrity & Zero Mirror Scraping Policy):
   * - Forbids `copyright=true` in query strings or URLSearchParams.set('copyright', 'true')
   * - Forbids direct fetch() to www.gutenberg.org and PG/mirror hosts across both `src/` and `scripts/`
   */
  'enforce-gutenberg-and-copyright-policy': {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Enforce Cloudflare R2 runtime isolation, strict copyright=false public domain queries, and zero direct www.gutenberg.org or PG mirror fetch() calls.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      const isTestFile = isTestOrMockFile(filename);
      const isRuntimeSrcFile =
        !isTestFile && (filename.includes('/src/') || filename.startsWith('src/'));
      const isCatalogSyncScript =
        !isTestFile && filename.endsWith('scripts/sync-gutenberg-catalog.js');
      const OFFICIAL_PG_FEED_HTTPS_URL_RE =
        /^https:\/\/www\.gutenberg\.org\/cache\/epub\/feeds\/(?:pg_catalog\.csv\.gz|rdf-files\.tar\.bz2)$/;
      const pkBoundedVars = new Set();

      function exprHasPrimaryKeyInCall(exprNode) {
        if (!exprNode || typeof exprNode !== 'object') return false;
        if (exprNode.type === 'Identifier') {
          return pkBoundedVars.has(exprNode.name);
        }
        if (exprNode.type === 'ConditionalExpression') {
          return (
            exprHasPrimaryKeyInCall(exprNode.consequent) ||
            exprHasPrimaryKeyInCall(exprNode.alternate)
          );
        }
        if (exprNode.type === 'CallExpression') {
          const info = getCalleeName(exprNode);
          const arg0 = exprNode.arguments && exprNode.arguments[0];
          const arg0Val =
            arg0 && (arg0.type === 'Literal' || arg0.type === 'StringLiteral')
              ? arg0.value
              : null;
          if (info.methodName === 'in' && arg0Val === 'id') {
            return true;
          }
          if (exprNode.callee && exprNode.callee.type === 'MemberExpression') {
            return exprHasPrimaryKeyInCall(exprNode.callee.object);
          }
        }
        return false;
      }

      function checkStringForCopyrightTrue(node, strValue) {
        if (isTestFile) return;
        if (typeof strValue === 'string' && /(?:[?&]|^)copyright=true(?:&|$)/i.test(strValue)) {
          context.report({
            node,
            message:
              'Public Domain violation (Rule 2/4): "copyright=true" is forbidden in catalog queries. Strictly enforce "copyright=false".',
          });
        }
      }

      function checkStringForRetiredGutendexUrl(node, strValue) {
        if (isTestFile || typeof strValue !== 'string') return;
        for (const match of strValue.matchAll(/https?:\/\/([^\s"'`/?#]+)/gi)) {
          const host = match[1].toLowerCase().split(':')[0];
          if (host === 'gutendex.com' || host.endsWith('.gutendex.com')) {
            context.report({
              node,
              message:
                'Retired external dependency (ADR-080): runtime references to external "gutendex.com" APIs are forbidden. Use SupabaseCatalogProvider or curated-fallback.ts instead.',
            });
            return;
          }
        }
      }

      return {
        VariableDeclarator(node) {
          if (node.id && node.id.type === 'Identifier' && exprHasPrimaryKeyInCall(node.init)) {
            pkBoundedVars.add(node.id.name);
          }
        },
        AssignmentExpression(node) {
          if (node.left && node.left.type === 'Identifier' && exprHasPrimaryKeyInCall(node.right)) {
            pkBoundedVars.add(node.left.name);
          }
        },
        Literal(node) {
          if (typeof node.value === 'string') {
            checkStringForCopyrightTrue(node, node.value);
            checkStringForRetiredGutendexUrl(node, node.value);
          }
        },
        StringLiteral(node) {
          if (typeof node.value === 'string') {
            checkStringForCopyrightTrue(node, node.value);
            checkStringForRetiredGutendexUrl(node, node.value);
          }
        },
        TemplateLiteral(node) {
          const combinedRaw = (node.quasis || [])
            .map((q) => (q.value && (q.value.cooked || q.value.raw)) || '')
            .join('');
          checkStringForCopyrightTrue(node, combinedRaw);
          checkStringForRetiredGutendexUrl(node, combinedRaw);
        },
        CallExpression(node) {
          const { methodName } = getCalleeName(node);

          // CodeQL CWE-20 (js/incomplete-url-substring-sanitization): forbid bare hostname .includes('...gutenberg...')
          if (methodName === 'includes' && node.arguments && node.arguments.length === 1) {
            const firstArg = node.arguments[0];
            const argVal =
              firstArg &&
              (firstArg.type === 'Literal' || firstArg.type === 'StringLiteral') &&
              typeof firstArg.value === 'string'
                ? firstArg.value
                : '';
            if (
              /^(?:[a-z0-9-]+\.)*(?:gutenberg\.org|pglaf\.org|readingroo\.ms|gutendex\.com)$/i.test(
                argVal
              )
            ) {
              context.report({
                node: firstArg,
                message:
                  'Incomplete URL substring sanitization (CodeQL CWE-20): Parse hostname via new URL(url).hostname instead of .includes("' +
                  argVal +
                  '").',
              });
              return;
            }
          }

          // CodeQL CWE-116 (js/incomplete-sanitization): forbid .replace(..., '\\...') that escapes characters with backslash without escaping '\\'
          if (
            (methodName === 'replace' || methodName === 'replaceAll') &&
            node.arguments &&
            node.arguments.length === 2
          ) {
            const [patternArg, replaceArg] = node.arguments;
            const patternSource =
              patternArg &&
              ((patternArg.type === 'RegExpLiteral' && patternArg.pattern) ||
                (patternArg.type === 'Literal' &&
                  patternArg.regex &&
                  patternArg.regex.pattern))
                ? String(patternArg.pattern || patternArg.regex.pattern)
                : patternArg &&
                    (patternArg.type === 'Literal' || patternArg.type === 'StringLiteral') &&
                    typeof patternArg.value === 'string'
                  ? patternArg.value
                  : '';
            const replaceStr =
              replaceArg &&
              (replaceArg.type === 'Literal' || replaceArg.type === 'StringLiteral') &&
              typeof replaceArg.value === 'string'
                ? replaceArg.value
                : '';

            if (
              patternSource &&
              !patternSource.includes('\\\\') &&
              /^\\[^sSdDwWbB0nrtv]$/.test(replaceStr)
            ) {
              const escapedChar = patternSource.startsWith('\\')
                ? patternSource.slice(1)
                : patternSource;
              context.report({
                node: patternArg,
                message:
                  'Incomplete string escaping or encoding (CodeQL CWE-116 / js/incomplete-sanitization): Regex .replace(/' +
                  patternSource +
                  '/g, ...) escapes "' +
                  escapedChar +
                  '" without escaping backslash characters ("\\\\"). Escape all metacharacters (/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&") or use deterministic indexOf() slicing.',
              });
              return;
            }
          }

          if (isTestFile) return;

          // Check URLSearchParams.set('copyright', 'true') / .append('copyright', 'true')
          if (methodName === 'set' || methodName === 'append') {
            const [keyArg, valArg] = node.arguments || [];
            if (
              keyArg &&
              (keyArg.type === 'Literal' || keyArg.type === 'StringLiteral') &&
              keyArg.value === 'copyright' &&
              valArg &&
              ((valArg.type === 'Literal' || valArg.type === 'StringLiteral') &&
                (valArg.value === 'true' || valArg.value === true))
            ) {
              context.report({
                node: valArg,
                message:
                  'Public Domain violation (Rule 2/4): setting "copyright" parameter to "true" is forbidden. Always enforce "copyright=false".',
              });
              return;
            }
          }

          // Rule 10: 78k-Row public.books Index & Query Execution Invariants
          if (methodName === 'order' || methodName === 'neq') {
            const chainCalls = [];
            let cur = node;
            while (cur && cur.type === 'CallExpression') {
              const calleeInfo = getCalleeName(cur);
              const firstArg = cur.arguments && cur.arguments[0];
              const firstArgLiteral =
                firstArg &&
                (firstArg.type === 'Literal' || firstArg.type === 'StringLiteral') &&
                typeof firstArg.value === 'string'
                  ? firstArg.value
                  : null;
              chainCalls.push({
                method: calleeInfo.methodName,
                col: firstArgLiteral,
                node: cur,
              });
              cur =
                cur.callee && cur.callee.type === 'MemberExpression'
                  ? cur.callee.object
                  : null;
            }

            const firstCall = chainCalls[0];
            if (
              firstCall &&
              firstCall.method === 'order' &&
              firstCall.col === 'id' &&
              chainCalls
                .slice(1)
                .some((c) => c.method === 'order' && c.col === 'download_count')
            ) {
              context.report({
                node,
                message:
                  '78k-Row Index Violation (Rule 10): Chaining .order("id") onto .order("download_count") breaks single-column index idx_books_download_count and triggers a 78,000-row sort. Perform id ASC tie-breaking in memory in JS.',
              });
              return;
            }

            if (
              firstCall &&
              ((firstCall.method === 'order' && firstCall.col === 'download_count') ||
                (firstCall.method === 'neq' && firstCall.col === 'quotes'))
            ) {
              const hasOrderDownloadCount = chainCalls.some(
                (c) => c.method === 'order' && c.col === 'download_count'
              );
              const hasNeqQuotes = chainCalls.some(
                (c) => c.method === 'neq' && c.col === 'quotes'
              );
              const hasPrimaryKeyInBound =
                chainCalls.some((c) => c.method === 'in' && c.col === 'id') ||
                (cur && cur.type === 'Identifier' && pkBoundedVars.has(cur.name));
              if (hasOrderDownloadCount && hasNeqQuotes && !hasPrimaryKeyInBound) {
                context.report({
                  node,
                  message:
                    '78k-Row Index Violation (Rule 10): Combining .neq("quotes", ...) with .order("download_count") without a Primary Key .in("id", chunk) bound forces a 78,000-row table scan.',
                });
                return;
              }
            }
          }

          // Check direct fetch('https://www.gutenberg.org/...') bypassing mirror rotation
          function checkPgFetchCall(fetchCallNode) {
            if (!isFetchCall(fetchCallNode)) return;
            const urlArg = fetchCallNode.arguments && fetchCallNode.arguments[0];
            if (!urlArg) return;
            const rawUrl = extractStaticUrlString(urlArg);

            if (!isTestFile && /^https?:\/\/(?:www\.)?gutenberg\.org\b/i.test(rawUrl)) {
              if (isCatalogSyncScript && OFFICIAL_PG_FEED_HTTPS_URL_RE.test(rawUrl)) {
                return;
              }
              context.report({
                node: urlArg,
                message:
                  'Project Gutenberg policy violation (Rule 2/4): direct fetch() to www.gutenberg.org is forbidden. Use Cloudflare R2 at runtime, official /cache/epub/feeds/ (pg_catalog.csv.gz | rdf-files.tar.bz2) in sync-gutenberg-catalog.js, or official rsync (ftp.ibiblio.org <-> aleph.gutenberg.org via scripts/lib/gutenberg-rsync.js) for CLI syncs.',
              });
            } else if (
              !isTestFile &&
              /^https?:\/\/(?:aleph\.gutenberg\.org|aleph\.pglaf\.org|gutenberg\.pglaf\.org|gutenberg\.readingroo\.ms)\b/i.test(rawUrl)
            ) {
              context.report({
                node: urlArg,
                message: isRuntimeSrcFile
                  ? 'Project Gutenberg policy violation (ADR-084): runtime fetch() to Project Gutenberg mirrors in src/ is forbidden. Serve books and covers strictly from Cloudflare R2 via /api/books/content.'
                  : 'Project Gutenberg policy violation (Rule 2/4): HTTP fetch() to Project Gutenberg / PGLAF mirrors in scripts/ is forbidden. Use rsync (gutenberg-rsync.js across ftp.ibiblio.org <-> aleph.gutenberg.org) or Cloudflare R2 (sync-featured-quotes.js).',
              });
            }
          }
          checkPgFetchCall(node);
        },
        OptionalCallExpression(node) {
          if (!isFetchCall(node)) return;
          const urlArg = node.arguments && node.arguments[0];
          if (!urlArg) return;
          const rawUrl = extractStaticUrlString(urlArg);

          if (!isTestFile && /^https?:\/\/(?:www\.)?gutenberg\.org\b/i.test(rawUrl)) {
            if (isCatalogSyncScript && OFFICIAL_PG_FEED_HTTPS_URL_RE.test(rawUrl)) {
              return;
            }
            context.report({
              node: urlArg,
              message:
                'Project Gutenberg policy violation (Rule 2/4): direct fetch() to www.gutenberg.org is forbidden. Use Cloudflare R2 at runtime, official /cache/epub/feeds/ (pg_catalog.csv.gz | rdf-files.tar.bz2) in sync-gutenberg-catalog.js, or official rsync (ftp.ibiblio.org <-> aleph.gutenberg.org via scripts/lib/gutenberg-rsync.js) for CLI syncs.',
            });
          } else if (
            !isTestFile &&
            /^https?:\/\/(?:aleph\.gutenberg\.org|aleph\.pglaf\.org|gutenberg\.pglaf\.org|gutenberg\.readingroo\.ms)\b/i.test(rawUrl)
          ) {
            context.report({
              node: urlArg,
              message: isRuntimeSrcFile
                ? 'Project Gutenberg policy violation (ADR-084): runtime fetch() to Project Gutenberg mirrors in src/ is forbidden. Serve books and covers strictly from Cloudflare R2 via /api/books/content.'
                : 'Project Gutenberg policy violation (Rule 2/4): HTTP fetch() to Project Gutenberg / PGLAF mirrors in scripts/ is forbidden. Use rsync (gutenberg-rsync.js across ftp.ibiblio.org <-> aleph.gutenberg.org) or Cloudflare R2 (sync-featured-quotes.js).',
            });
          }
        },
      };
    },
  },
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

