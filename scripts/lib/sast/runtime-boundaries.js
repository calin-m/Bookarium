/**
 * @module scripts/lib/sast/runtime-boundaries
 * @scope Layer-1 runtime security boundary AST validators exporting `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst`, `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateRule9AuthStoreParityAst`, `validateProxyAndAuthHardeningAst`, and `validateR2ClientSecurityAst`.
 * @invariant Enforce env/service-role isolation, route rate-limiter and anti-SSRF guards, origin-locked redirects, `copyright=false` public-domain filtering, 4-layer Rule-9 deletion/wipe parity, proxy header stripping & auth hardening, and private R2 SigV4 safety strictly via downward imports from `./ast-utils`.
 * @rationale Consolidating all source-AST runtime boundary audits into one cohesive domain module keeps `sast-validators.js` as a clean 20-key barrel without changing any intra-module validator semantics.
 * @adr ADR-073, ADR-080, ADR-081, ADR-082, ADR-089
 */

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
  isProcessEnvMemberExpr,
  collectExprIdentifierNames,
} = require('./ast-utils');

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
  'ERROR_ALERT_WEBHOOK_URL',
]);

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
          '/privacy',
          '/terms',
          '/copyright',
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
      let hasAnonymousProxyMapping = false;
      visitAstNodes(ast, (node) => {
        const strVal = getAstStringLiteralValue(node);
        if (strVal === 'T1' || strVal === 'A1' || strVal === 'A2') {
          hasAnonymousProxyMapping = true;
        }
      });
      if (hasCfIpCountry && !hasAnonymousProxyMapping) {
        violations.push(
          'src/lib/country-resolver.ts must explicitly map anonymous/Tor Edge geo codes (T1, A1, A2) to "XX" (LIFE_70) so they never fail open to "US".'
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
      let hasTrustedProxyHopsGate = false;
      let hasForwardedHostRead = false;
      visitAstNodes(ast, (node) => {
        const strVal = getAstStringLiteralValue(node);
        if (strVal === 'x-vercel-forwarded-for') hasVercelForwardedFor = true;
        if (strVal === 'cf-connecting-ip') hasCfConnectingIp = true;
        if (strVal === 'x-real-ip') hasXRealIp = true;
        if (strVal === 'x-forwarded-host') hasForwardedHostRead = true;
        if (node.type === 'MemberExpression' && isProcessEnvMemberExpr(node.object)) {
          const propName = getMemberPropertyName(node);
          if (propName === 'VERCEL') hasVercelGate = true;
          if (propName === 'TRUST_CLOUDFLARE_HEADERS') hasTrustCloudflareGate = true;
          if (propName === 'TRUST_X_REAL_IP') hasTrustXRealIpGate = true;
          if (propName === 'TRUSTED_PROXY_HOPS') hasTrustedProxyHopsGate = true;
        }
      });
      if (hasForwardedHostRead && (!hasVercelGate || !hasTrustedProxyHopsGate)) {
        violations.push(
          'src/lib/api-utils.ts must gate "x-forwarded-host" origin resolution behind process.env.VERCEL === "1" or explicit TRUSTED_PROXY_HOPS.'
        );
      }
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
  validateEnvAndPrivilegeBoundariesAst,
  validateApiRoutesSecurityAst,
  validateRedirectRoutesAst,
  validatePublicDomainFilterAst,
  validateRule9AuthStoreParityAst,
  validateProxyAndAuthHardeningAst,
  validateR2ClientSecurityAst,
};
