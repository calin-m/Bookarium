/**
 * @module scripts/eslint-rules/boundary-policy-and-test-rules
 * @scope ESLint/Babel AST security rules `noClientServerBoundaryViolationRule` (`bookarium-security/no-client-server-boundary-violation`), `noSecretEnvOrPublicRouteLeakRule` (`bookarium-security/no-secret-env-or-public-route-leak`), `noFocusedOrTautologicalTestsRule` (`bookarium-security/no-focused-or-tautological-tests`), and `enforceGutenbergAndCopyrightPolicyRule` (`bookarium-security/enforce-gutenberg-and-copyright-policy`) extracted from `scripts/eslint-rules/bookarium-security.js`.
 * @invariant Imports downward strictly from `./security-taint-helpers` with zero lateral rule imports, keeping `extractStaticUrlString` and `containsProcessEnvObject` local, preserving the `OFFICIAL_PG_FEED_HTTPS_URL_RE` carve-out strictly for `scripts/sync-gutenberg-catalog.js`, enforcing API route header/rate-limit parity, client/server isolation, anti-tautology test checks, and `copyright=false` policy.
 * @rationale Decomposes the 9-rule `bookarium-security.js` monolith inside `scripts/eslint-rules/` to preserve `verify-build.js` env-audit exemption, `generate-quality-report.js` Security/SAST bucketing, and `plan-impact.js` T4 classification.
 * @adr ADR-073, ADR-080, ADR-082, ADR-083, ADR-084
 */

const {
  SERVER_ONLY_IMPORT_PATTERNS,
  SECRET_NEXT_PUBLIC_PATTERN,
  unwrapTsExpression,
  isFetchCall,
  normalizeFilename,
  isTestOrMockFile,
  isApiRouteFile,
  isClientReachableFile,
  getPropertyName,
  isProcessEnvObject,
  getCalleeName,
} = require('./security-taint-helpers');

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

/**
   * 3. `bookarium-security/no-client-server-boundary-violation`
   * Blocks server-only module imports and non-NEXT_PUBLIC_ `process.env` access in client-reachable files.
   */
  const noClientServerBoundaryViolationRule = {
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
  };

/**
   * 7. `bookarium-security/no-secret-env-or-public-route-leak`
   * Project-level security rules:
   * - No NEXT_PUBLIC_* variables for secret material
   * - No hardcoded JWT/secret tokens in Supabase client creation or credential assignments
   * - Public API routes (`src/app/api/**\/route.ts`) must not use SUPABASE_SERVICE_ROLE_KEY,
   *   must not serialize `process.env` into responses, and must invoke `RateLimiter.check()`.
   */
  const noSecretEnvOrPublicRouteLeakRule = {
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
  };

/**
   * 8. `bookarium-security/no-focused-or-tautological-tests`
   * Enforces Rule 3 test integrity: no `.only` focused tests and no `expect(true).toBe(true)` tautologies.
   */
  const noFocusedOrTautologicalTestsRule = {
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
  };

/**
   * 9. `bookarium-security/enforce-gutenberg-and-copyright-policy`
   * Enforces Rule 2 & Rule 4 (Public Domain Integrity & Zero Mirror Scraping Policy):
   * - Forbids `copyright=true` in query strings or URLSearchParams.set('copyright', 'true')
   * - Forbids direct fetch() to www.gutenberg.org and PG/mirror hosts across both `src/` and `scripts/`
   */
  const enforceGutenbergAndCopyrightPolicyRule = {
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
                  '78k-Row Index Violation (Rule 10): Chaining .order("id") onto .order("download_count") breaks single-column index idx_books_readable_download_count and triggers a 78,000-row sort. Perform id ASC tie-breaking in memory in JS.',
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
  };

module.exports = {
  noClientServerBoundaryViolationRule,
  noSecretEnvOrPublicRouteLeakRule,
  noFocusedOrTautologicalTestsRule,
  enforceGutenbergAndCopyrightPolicyRule,
};
