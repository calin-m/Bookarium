/**
 * @module scripts/eslint-rules/network-and-redirect-rules
 * @scope ESLint/Babel AST security rules `noUnsafeFetchRule` (`bookarium-security/no-unsafe-fetch`) and `noUnvalidatedRedirectRule` (`bookarium-security/no-unvalidated-redirect`) extracted from `scripts/eslint-rules/bookarium-security.js`.
 * @invariant Imports downward strictly from `./security-taint-helpers` with zero lateral rule imports, zero `exec`/`execSync`, and identical AST diagnostics for SSRF/unencrypted HTTP fetches and unvalidated redirects across IDE ESLint and Pass 0.75.
 * @rationale Decomposes the 9-rule `bookarium-security.js` monolith inside `scripts/eslint-rules/` to preserve `verify-build.js` env-audit exemption, `generate-quality-report.js` Security/SAST bucketing, and `plan-impact.js` T4 classification.
 * @adr ADR-073, ADR-080, ADR-082, ADR-084
 */

const {
  unwrapTsExpression,
  isFetchCall,
  extractPatternBindingNames,
  normalizeFilename,
  isTestOrMockFile,
  getCalleeName,
  detectDirectTaintSource,
  getNodeSanitizedSinks,
  isSanitizedNode,
  isFetchReferenceExpr,
  extractLocationHeaderValueExpr,
} = require('./security-taint-helpers');

/**
   * 1. `bookarium-security/no-unsafe-fetch`
   * Flags `fetch()` calls with unencrypted `http://` URLs or direct unvalidated request parameters.
   */
  const noUnsafeFetchRule = {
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
  };

/**
   * 2. `bookarium-security/no-unvalidated-redirect`
   * Flags `NextResponse.redirect()`, `Response.redirect()`, or `redirect()` calls whose target
   * is not a static internal path or sanitized via `sanitizeRedirectPath` / `resolveCanonicalAuthOrigin` / `buildAuthRedirectUrl`.
   */
  const noUnvalidatedRedirectRule = {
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
  };

module.exports = {
  noUnsafeFetchRule,
  noUnvalidatedRedirectRule,
};
