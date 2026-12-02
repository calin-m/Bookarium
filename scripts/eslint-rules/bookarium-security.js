/**
 * Bookarium Custom ESLint & AST Security Plugin (`bookarium-security`)
 *
 * Enforces AST-level security invariants, intra-procedural request taint analysis,
 * client/server boundary isolation, project-level environment variable rules,
 * and test suite anti-tautology standards across both the IDE (VS Code ESLint)
 * and CI/Pre-Commit pipelines (`npm run lint`, `npm run security:audit`, `npm run verify`).
 *
 * @module scripts/eslint-rules/bookarium-security
 * @scope Unified 9-rule Babel/ESLint SAST plugin enforcing SSRF guards, open-redirect sanitization, API rate limiting & security header parity, cookie flags, client/server isolation, query safety, secret env boundaries, copyright gates, zero tautological tests, and XSS/tabnabbing/`CWE-116` double-escaping sinks.
 * @invariant Keep all 9 rules synchronized cleanly across both IDE ESLint plugin listeners (`rules`) and the standalone zero-IDE Babel AST auditor (`runStandaloneAstSecurityAudit`) scanning `src/`, `scripts/`, `public/sw.js`, and `next.config.ts` (reporting parse failures explicitly), including Node HTTP client (`https.get`/`http.get`) checks, `{ shell: false }` enforcement in `scripts/`, `CWE-116` chained XML/HTML entity `.replace()` double-escaping/double-unescaping detection, and `process.argv` CLI taint into shell/URL/redirect sinks.
 * @invariant Track intra-procedural taint flows across sanitized helper boundaries (`FETCH_SANITIZER_FUNCTIONS`, `REDIRECT_SANITIZER_FUNCTIONS`, `DB_AND_QUERY_SANITIZER_FUNCTIONS`) without reporting false positives on allowlisted wrappers, CLI `--cache-file` flags, or static single-slash client routes.
 * @rationale Sharing one AST rule suite across IDE linting and CI Pass 0.75 guarantees developers catch request-taint, client/server boundary leaks, response header/cookie omissions, entity double-escaping, and weak assertions in real time before commit.
 * @adr ADR-067, ADR-073, ADR-080, ADR-082, ADR-083, ADR-084
 */

const fs = require('fs');
const path = require('path');

const SERVER_ONLY_IMPORT_PATTERNS = [
  /^@\/lib\/supabase\/server$/,
  /^@\/lib\/supabase\/middleware$/,
  /^@\/lib\/server-rsc-nav$/,
  /^@\/lib\/r2-client$/,
  /^\.\.?\/.*supabase\/server$/,
  /^\.\.?\/.*supabase\/middleware$/,
  /^\.\.?\/.*server-rsc-nav$/,
  /^\.\.?\/.*r2-client$/,
  /^next\/headers$/,
  /^(?:node:)?(?:fs|fs\/promises|child_process|net|tls|dgram|cluster|worker_threads|zlib|dns|http|https)$/,
  /^(?:@\/|\.\.?\/).*scripts\//,
];

const SECRET_NEXT_PUBLIC_PATTERN =
  /^NEXT_PUBLIC_.*(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN|PAT|ACCESS_KEY_ID|ACCESS_KEY|R2_ACCOUNT_ID|R2_BUCKET_NAME|R2_ACCESS_KEY|R2_SECRET)(?:_|$)/i;

const UNIVERSAL_SANITIZER_FUNCTIONS = new Set([
  'parseInt',
  'parseFloat',
  'Number',
  'Boolean',
]);

const URL_ALLOWLIST_GUARD_FUNCTIONS = new Set([
  'isAllowedR2EndpointUrl',
]);

const FILTER_ALLOWLIST_GUARD_FUNCTIONS = new Set([
  'isSafePostgrestFilterId',
  'isValidUuid',
]);

const FETCH_SANITIZER_FUNCTIONS = new Set([
  'sanitizeSupabaseUrl',
  'sanitizeBookFormatUrl',
  'sanitizeLocalDevUrl',
  ...URL_ALLOWLIST_GUARD_FUNCTIONS,
]);

const REDIRECT_SANITIZER_FUNCTIONS = new Set([
  'sanitizeRedirectPath',
  'stripRecoveryFromRedirectPath',
  'resolveCanonicalAuthOrigin',
  'buildAuthRedirectUrl',
  'buildShareUrl',
  'sanitizeBookFormatUrl',
]);

const DB_AND_QUERY_SANITIZER_FUNCTIONS = new Set([
  'parseCatalogQuery',
  'parseCatalogQueryParams',
  'resolveClientCountry',
  'encodeURIComponent',
]);

const ALL_KNOWN_SANITIZERS = new Set([
  ...UNIVERSAL_SANITIZER_FUNCTIONS,
  ...FETCH_SANITIZER_FUNCTIONS,
  ...REDIRECT_SANITIZER_FUNCTIONS,
  ...DB_AND_QUERY_SANITIZER_FUNCTIONS,
]);

const SANITIZER_MEMBER_METHODS = new Set([
  'trunc',
  'floor',
  'ceil',
  'round',
  'isInteger',
  'isFinite',
]);

const DB_WRITE_METHODS = new Set(['insert', 'upsert', 'update', 'rpc']);
const SHELL_EXEC_FUNCTIONS = new Set([
  'exec',
  'execSync',
  'spawn',
  'spawnSync',
  'execFile',
  'execFileSync',
]);

function isShellExecCall(callNode) {
  if (!callNode || !callNode.callee) return false;
  const { objectName, methodName } = getCalleeName(callNode);
  if (!methodName || !SHELL_EXEC_FUNCTIONS.has(methodName)) return false;
  if (methodName === 'exec') {
    if (callNode.callee.type === 'Identifier') {
      return true;
    }
    return objectName === 'child_process' || objectName === 'cp';
  }
  return true;
}
const FS_ACCESS_METHODS = new Set([
  'readFile',
  'readFileSync',
  'writeFile',
  'writeFileSync',
  'appendFile',
  'appendFileSync',
  'unlink',
  'unlinkSync',
  'rm',
  'rmSync',
]);

function normalizeFilename(context) {
  const raw =
    (typeof context.getFilename === 'function' ? context.getFilename() : context.filename) || '';
  return raw.replace(/\\/g, '/');
}

function isTestOrMockFile(filename) {
  return (
    filename.endsWith('.test.ts') ||
    filename.endsWith('.test.tsx') ||
    filename.endsWith('.spec.ts') ||
    filename.endsWith('.spec.tsx') ||
    filename.startsWith('src/mocks/') ||
    filename.includes('/src/mocks/') ||
    filename.startsWith('src/test/') ||
    filename.includes('/src/test/')
  );
}

function isApiRouteFile(filename) {
  return (
    /\/src\/app\/.*\/route\.ts$/.test(filename) ||
    /^src\/app\/.*\/route\.ts$/.test(filename)
  );
}

function hasUseClientDirective(programNode) {
  if (!programNode || !Array.isArray(programNode.body)) return false;
  for (const stmt of programNode.body) {
    if (stmt.type === 'ExpressionStatement') {
      if (
        stmt.directive === 'use client' ||
        (stmt.expression &&
          stmt.expression.type === 'Literal' &&
          stmt.expression.value === 'use client') ||
        (stmt.expression &&
          stmt.expression.type === 'StringLiteral' &&
          stmt.expression.value === 'use client')
      ) {
        return true;
      }
    } else {
      break;
    }
  }
  return false;
}

function isClientReachableFile(filename, programNode) {
  if (isTestOrMockFile(filename)) return false;
  if (hasUseClientDirective(programNode)) return true;
  return (
    /(?:^|\/)src\/(?:components|hooks|stores)\//.test(filename)
  );
}

function getPropertyName(memberNode) {
  if (!memberNode || !memberNode.property) return null;
  if (!memberNode.computed && memberNode.property.type === 'Identifier') {
    return memberNode.property.name;
  }
  if (
    memberNode.computed &&
    (memberNode.property.type === 'Literal' || memberNode.property.type === 'StringLiteral') &&
    typeof memberNode.property.value === 'string'
  ) {
    return memberNode.property.value;
  }
  return null;
}

function isProcessEnvObject(node) {
  if (!node) return false;
  return (
    node.type === 'MemberExpression' &&
    node.object &&
    node.object.type === 'Identifier' &&
    node.object.name === 'process' &&
    getPropertyName(node) === 'env'
  );
}

function getCalleeName(callNode) {
  if (!callNode || !callNode.callee) return { objectName: null, methodName: null, fullName: '' };
  const callee = callNode.callee;
  if (callee.type === 'Identifier') {
    return { objectName: null, methodName: callee.name, fullName: callee.name };
  }
  if (callee.type === 'MemberExpression') {
    const prop = getPropertyName(callee);
    if (callee.object && callee.object.type === 'Identifier') {
      return {
        objectName: callee.object.name,
        methodName: prop,
        fullName: prop ? `${callee.object.name}.${prop}` : callee.object.name,
      };
    }
    if (callee.object && callee.object.type === 'MemberExpression') {
      const innerProp = getPropertyName(callee.object);
      const rootId =
        callee.object.object && callee.object.object.type === 'Identifier'
          ? callee.object.object.name
          : null;
      return {
        objectName: innerProp,
        methodName: prop,
        fullName: [rootId, innerProp, prop].filter(Boolean).join('.'),
      };
    }
    return { objectName: null, methodName: prop, fullName: prop || '' };
  }
  return { objectName: null, methodName: null, fullName: '' };
}

/**
 * Checks whether an AST expression is a direct taint source from an incoming request:
 * - request params (`params.*`, `(await context.params).*`)
 * - URL search params (`searchParams.get(...)`, `req.nextUrl.searchParams.get(...)`, `req.url`)
 * - headers (`req.headers.get(...)`, `headers().get(...)`)
 * - cookies (`req.cookies.get(...)`, `cookies().get(...)`, `cookieStore.get(...)`)
 * - user-submitted body data (`await req.json()`, `await req.formData()`, `await req.text()`)
 */
function detectDirectTaintSource(node) {
  if (!node) return null;

  if (
    node.type === 'AwaitExpression' ||
    node.type === 'TSNonNullExpression' ||
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'ParenthesizedExpression' ||
    node.type === 'ChainExpression'
  ) {
    return detectDirectTaintSource(node.argument || node.expression);
  }

  if (node.type === 'CallExpression') {
    const { objectName, methodName, fullName } = getCalleeName(node);

    // searchParams.get(...) / useSearchParams().get(...) / req.nextUrl.searchParams.get(...) / new URL(...).searchParams.get(...)
    if (
      methodName === 'get' &&
      (objectName === 'searchParams' ||
        fullName.endsWith('.searchParams.get') ||
        (node.callee.type === 'MemberExpression' &&
          node.callee.object &&
          node.callee.object.type === 'MemberExpression' &&
          getPropertyName(node.callee.object) === 'searchParams') ||
        (node.callee.type === 'MemberExpression' &&
          node.callee.object &&
          node.callee.object.type === 'CallExpression' &&
          getCalleeName(node.callee.object).methodName === 'useSearchParams'))
    ) {
      return 'URL searchParams.get()';
    }

    // headers.get(...) / req.headers.get(...) / (await headers()).get(...)
    if (
      methodName === 'get' &&
      (objectName === 'headers' ||
        objectName === 'reqHeaders' ||
        objectName === 'requestHeaders' ||
        fullName === 'req.headers.get' ||
        fullName === 'request.headers.get' ||
        (node.callee.type === 'MemberExpression' &&
          node.callee.object &&
          node.callee.object.type === 'CallExpression' &&
          getCalleeName(node.callee.object).methodName === 'headers'))
    ) {
      // Note: response.headers.get(...) is an upstream HTTP response header, only treat req/request/headers() or location header as tainted
      const arg0 = node.arguments && node.arguments[0];
      const headerKey =
        arg0 && (arg0.type === 'Literal' || arg0.type === 'StringLiteral')
          ? String(arg0.value).toLowerCase()
          : '';
      if (objectName === 'response' && headerKey !== 'location') {
        return null;
      }
      return 'request headers.get()';
    }

    // cookies.get(...) / req.cookies.get(...) / cookieStore.get(...)
    if (
      methodName === 'get' &&
      (objectName === 'cookies' ||
        objectName === 'cookieStore' ||
        fullName === 'req.cookies.get' ||
        fullName === 'request.cookies.get' ||
        (node.callee.type === 'MemberExpression' &&
          node.callee.object &&
          node.callee.object.type === 'CallExpression' &&
          getCalleeName(node.callee.object).methodName === 'cookies'))
    ) {
      return 'request cookies.get()';
    }

    // CLI arguments (`process.argv.slice(...)`)
    if (
      methodName === 'slice' &&
      node.callee.type === 'MemberExpression' &&
      node.callee.object &&
      node.callee.object.type === 'MemberExpression' &&
      node.callee.object.object &&
      node.callee.object.object.type === 'Identifier' &&
      node.callee.object.object.name === 'process' &&
      getPropertyName(node.callee.object) === 'argv'
    ) {
      return 'CLI process.argv';
    }

    // req.json() / req.formData() / req.text()
    if (
      (objectName === 'req' || objectName === 'request') &&
      (methodName === 'json' || methodName === 'formData' || methodName === 'text')
    ) {
      return `user-submitted request.${methodName}()`;
    }
  }

  if (node.type === 'MemberExpression') {
    const prop = getPropertyName(node);
    const objName =
      node.object && node.object.type === 'Identifier' ? node.object.name : null;

    // req.url / request.url
    if ((objName === 'req' || objName === 'request') && (prop === 'url' || prop === 'nextUrl')) {
      return `request.${prop}`;
    }

    // CLI arguments (`process.argv[N]`)
    if (
      node.object &&
      node.object.type === 'MemberExpression' &&
      node.object.object &&
      node.object.object.type === 'Identifier' &&
      node.object.object.name === 'process' &&
      getPropertyName(node.object) === 'argv'
    ) {
      return 'CLI process.argv';
    }

    // document.referrer
    if (objName === 'document' && prop === 'referrer') {
      return 'document.referrer';
    }

    // params.<key> / context.params.<key>
    if (objName === 'params' && prop) {
      return `request params.${prop}`;
    }
    if (
      node.object &&
      node.object.type === 'MemberExpression' &&
      getPropertyName(node.object) === 'params' &&
      prop
    ) {
      return `request params.${prop}`;
    }
  }

  return null;
}

/**
 * Returns the set of sinks for which an AST expression is sanitized, or null if unsanitized.
 */
function getNodeSanitizedSinks(node, sanitizedVarMap = null, taintedVarMap = null) {
  if (!node) return null;
  if (detectDirectTaintSource(node)) return null;

  if (node.type === 'Literal' || node.type === 'StringLiteral') {
    return new Set(['*']);
  }

  if (
    node.type === 'AwaitExpression' ||
    node.type === 'TSNonNullExpression' ||
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'ParenthesizedExpression'
  ) {
    return getNodeSanitizedSinks(node.argument || node.expression, sanitizedVarMap, taintedVarMap);
  }

  if (node.type === 'Identifier') {
    if (sanitizedVarMap && sanitizedVarMap.has(node.name)) {
      return sanitizedVarMap.get(node.name);
    }
    if (taintedVarMap && !taintedVarMap.has(node.name)) {
      return new Set(['*']);
    }
    return null;
  }

  if (node.type === 'CallExpression') {
    const { objectName, methodName } = getCalleeName(node);
    if (methodName && UNIVERSAL_SANITIZER_FUNCTIONS.has(methodName)) {
      return new Set(['*']);
    }
    if (
      (objectName === 'Math' || objectName === 'Number') &&
      methodName &&
      SANITIZER_MEMBER_METHODS.has(methodName)
    ) {
      return new Set(['*']);
    }
    // Strict anchored digit-only regex extraction: something.match(/^\d{1,8}$/) or /^(\d+)$/
    if (methodName === 'match' && node.arguments && node.arguments[0]) {
      const regexArg = node.arguments[0];
      const pattern =
        (regexArg.regex && regexArg.regex.pattern) ||
        (typeof regexArg.raw === 'string' && regexArg.raw.startsWith('/')
          ? regexArg.raw.replace(/^\/|\/[a-z]*$/gi, '')
          : '');
      if (/^\^\(?\\d(?:\+|\{\d+(?:,\d+)?\})\)?\$$/.test(pattern)) {
        return new Set(['*']);
      }
    }
    // String(Math.trunc(...)) or .toString() on a sanitized expression
    if (methodName === 'String' && node.arguments && node.arguments[0]) {
      return getNodeSanitizedSinks(node.arguments[0], sanitizedVarMap, taintedVarMap);
    }
    if (
      methodName === 'toString' &&
      node.callee.type === 'MemberExpression'
    ) {
      return getNodeSanitizedSinks(node.callee.object, sanitizedVarMap, taintedVarMap);
    }
    if (methodName === 'sanitizeLocalDevUrl') {
      return new Set(['fetch', 'navigation']);
    }
    if (methodName && FETCH_SANITIZER_FUNCTIONS.has(methodName)) {
      return new Set(['fetch', 'navigation']);
    }
    if (methodName && REDIRECT_SANITIZER_FUNCTIONS.has(methodName)) {
      return new Set(['redirect', 'navigation']);
    }
    if (methodName && DB_AND_QUERY_SANITIZER_FUNCTIONS.has(methodName)) {
      return new Set(['db', 'filter', 'query']);
    }
  }

  // new URL(pathArg, baseArg)
  if (
    node.type === 'NewExpression' &&
    node.callee &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'URL'
  ) {
    const [pathArg, baseArg] = node.arguments || [];
    const pathSinks = pathArg
      ? getNodeSanitizedSinks(pathArg, sanitizedVarMap, taintedVarMap)
      : null;
    const baseSinks = !baseArg
      ? new Set(['*'])
      : getNodeSanitizedSinks(baseArg, sanitizedVarMap, taintedVarMap);

    if (pathSinks && baseSinks) {
      if (pathSinks.has('*')) return baseSinks;
      if (baseSinks.has('*')) return pathSinks;
      const intersection = new Set([...pathSinks].filter((s) => baseSinks.has(s)));
      return intersection.size > 0 ? intersection : null;
    }
  }

  // Member access on a strict numeric regex match `idParam.match(/^(\d{1,8})$/)?.[1]`
  if (
    (node.type === 'MemberExpression' || node.type === 'ChainExpression') &&
    node.object
  ) {
    const objSinks = getNodeSanitizedSinks(node.object, sanitizedVarMap, taintedVarMap);
    if (objSinks && objSinks.has('*')) {
      return new Set(['*']);
    }
  }
  if (node.type === 'ChainExpression') {
    return getNodeSanitizedSinks(node.expression, sanitizedVarMap, taintedVarMap);
  }

  function intersectTwoSinkSets(a, b) {
    if (!a || !b) return null;
    if (a.has('*')) return b;
    if (b.has('*')) return a;
    const intersection = new Set([...a].filter((s) => b.has(s)));
    return intersection.size > 0 ? intersection : null;
  }

  // Logical OR / Nullish coalescing where all branches are sanitized or static literals
  if (node.type === 'LogicalExpression') {
    const leftLiteral =
      node.left.type === 'Literal' || node.left.type === 'StringLiteral';
    const rightLiteral =
      node.right.type === 'Literal' || node.right.type === 'StringLiteral';
    const leftSinks = leftLiteral
      ? new Set(['*'])
      : getNodeSanitizedSinks(node.left, sanitizedVarMap, taintedVarMap);
    const rightSinks = rightLiteral
      ? new Set(['*'])
      : getNodeSanitizedSinks(node.right, sanitizedVarMap, taintedVarMap);
    return intersectTwoSinkSets(leftSinks, rightSinks);
  }

  // Ternary expression where both branches carry valid sink sanitizers
  if (node.type === 'ConditionalExpression') {
    const consSinks = getNodeSanitizedSinks(node.consequent, sanitizedVarMap, taintedVarMap);
    const altSinks = getNodeSanitizedSinks(node.alternate, sanitizedVarMap, taintedVarMap);
    return intersectTwoSinkSets(consSinks, altSinks);
  }

  // Array literal where every element is literal/unsanitized or carries compatible sink sanitizers
  if (node.type === 'ArrayExpression') {
    let acc = new Set(['*']);
    for (const el of node.elements || []) {
      if (!el) continue;
      if (el.type === 'SpreadElement') return null;
      const elSinks = getNodeSanitizedSinks(el, sanitizedVarMap, taintedVarMap);
      acc = intersectTwoSinkSets(acc, elSinks);
      if (!acc) return null;
    }
    return acc;
  }

  return null;
}

/**
 * Checks whether an AST expression passes through a recognized sanitizer for a given target sink.
 */
function isSanitizedNode(node, targetSink = '*', sanitizedVarMap = null, taintedVarMap = null) {
  const sinks = getNodeSanitizedSinks(node, sanitizedVarMap, taintedVarMap);
  if (!sinks) return false;
  if (sinks.has('*') || targetSink === '*') return true;
  return sinks.has(targetSink);
}

/**
 * Evaluates whether an expression node carries unsanitized taint for a target sink.
 */
function evaluateNodeTaint(node, taintedVars, sanitizedVars, targetSink = '*') {
  if (!node) return null;
  if (isSanitizedNode(node, targetSink, sanitizedVars, taintedVars)) return null;

  const direct = detectDirectTaintSource(node);
  if (direct) return direct;

  switch (node.type) {
    case 'Identifier': {
      if (sanitizedVars && isSanitizedNode(node, targetSink, sanitizedVars, taintedVars)) return null;
      return taintedVars.get(node.name) || null;
    }
    case 'AwaitExpression':
    case 'ChainExpression':
    case 'TSNonNullExpression':
    case 'TSAsExpression':
    case 'TSTypeAssertion':
    case 'ParenthesizedExpression':
      return evaluateNodeTaint(
        node.argument || node.expression,
        taintedVars,
        sanitizedVars,
        targetSink
      );
    case 'TemplateLiteral': {
      for (const expr of node.expressions || []) {
        const taint = evaluateNodeTaint(expr, taintedVars, sanitizedVars, targetSink);
        if (taint) return taint;
      }
      return null;
    }
    case 'BinaryExpression': {
      if (node.operator === '+') {
        return (
          evaluateNodeTaint(node.left, taintedVars, sanitizedVars, targetSink) ||
          evaluateNodeTaint(node.right, taintedVars, sanitizedVars, targetSink)
        );
      }
      return null;
    }
    case 'LogicalExpression': {
      return (
        evaluateNodeTaint(node.left, taintedVars, sanitizedVars, targetSink) ||
        evaluateNodeTaint(node.right, taintedVars, sanitizedVars, targetSink)
      );
    }
    case 'ConditionalExpression': {
      return (
        evaluateNodeTaint(node.consequent, taintedVars, sanitizedVars, targetSink) ||
        evaluateNodeTaint(node.alternate, taintedVars, sanitizedVars, targetSink)
      );
    }
    case 'MemberExpression':
    case 'OptionalMemberExpression': {
      const prop = getPropertyName(node);
      if (prop === 'length') return null;
      if (node.object) {
        return evaluateNodeTaint(node.object, taintedVars, sanitizedVars, targetSink);
      }
      return null;
    }
    case 'CallExpression':
    case 'OptionalCallExpression': {
      const { objectName, methodName } = getCalleeName(node);
      // String/array transform methods preserve taint unless sanitized
      if (
        methodName &&
        [
          'trim',
          'toLowerCase',
          'toUpperCase',
          'slice',
          'substring',
          'replace',
          'replaceAll',
          'split',
          'concat',
          'join',
          'padStart',
          'padEnd',
          'normalize',
          'match',
          'toString',
        ].includes(methodName) &&
        (node.callee.type === 'MemberExpression' || node.callee.type === 'OptionalMemberExpression')
      ) {
        const objTaint = evaluateNodeTaint(
          node.callee.object,
          taintedVars,
          sanitizedVars,
          targetSink
        );
        if (objTaint) return objTaint;
        if (methodName === 'concat' || methodName === 'replace' || methodName === 'replaceAll') {
          for (const arg of node.arguments || []) {
            const argTaint = evaluateNodeTaint(arg, taintedVars, sanitizedVars, targetSink);
            if (argTaint) return argTaint;
          }
        }
        return null;
      }
      // Global string/URI/path wrappers propagate taint from their arguments
      if (
        (objectName === null &&
          (methodName === 'String' ||
            methodName === 'decodeURIComponent' ||
            methodName === 'decodeURI')) ||
        (objectName === 'path' && (methodName === 'join' || methodName === 'resolve'))
      ) {
        for (const arg of node.arguments || []) {
          const argTaint = evaluateNodeTaint(arg, taintedVars, sanitizedVars, targetSink);
          if (argTaint) return argTaint;
        }
        return null;
      }
      // If calling a known sanitizer that is not valid for this targetSink, check its arguments
      if (methodName && ALL_KNOWN_SANITIZERS.has(methodName)) {
        for (const arg of node.arguments || []) {
          const argTaint = evaluateNodeTaint(arg, taintedVars, sanitizedVars, targetSink);
          if (argTaint) return argTaint;
        }
      }
      return null;
    }
    case 'NewExpression': {
      // new URL(pathArg, baseArg): tainted if either pathArg or baseArg is tainted
      if (
        node.callee &&
        node.callee.type === 'Identifier' &&
        node.callee.name === 'URL'
      ) {
        for (const arg of node.arguments || []) {
          const taint = evaluateNodeTaint(arg, taintedVars, sanitizedVars, targetSink);
          if (taint) return taint;
        }
      }
      return null;
    }
    case 'ObjectExpression': {
      for (const prop of node.properties || []) {
        const val = prop.value || prop.argument;
        const taint = evaluateNodeTaint(val, taintedVars, sanitizedVars, targetSink);
        if (taint) return taint;
      }
      return null;
    }
    case 'ArrayExpression': {
      for (const el of node.elements || []) {
        const taint = evaluateNodeTaint(el, taintedVars, sanitizedVars, targetSink);
        if (taint) return taint;
      }
      return null;
    }
    default:
      return null;
  }
}

/**
 * Extracts identifier names and their allowed sinks guarded by allowlisted URL guards
 * (`isAllowedR2EndpointUrl`) or numeric guards (`isInteger`, `isFinite`) inside an `IfStatement` test.
 */
function extractUrlValidatorGuardedVars(testNode) {
  const positiveGuarded = [];
  const negativeGuarded = [];

  function visit(n, negated = false) {
    if (!n) return;
    if (n.type === 'UnaryExpression' && n.operator === '!') {
      visit(n.argument, !negated);
      return;
    }
    if (n.type === 'LogicalExpression') {
      visit(n.left, negated);
      visit(n.right, negated);
      return;
    }
    if (n.type === 'CallExpression') {
      const { methodName } = getCalleeName(n);
      const isUrlAllowlistGuard = URL_ALLOWLIST_GUARD_FUNCTIONS.has(methodName);
      const isFilterAllowlistGuard = FILTER_ALLOWLIST_GUARD_FUNCTIONS.has(methodName);
      if (
        isUrlAllowlistGuard ||
        isFilterAllowlistGuard ||
        methodName === 'isInteger' ||
        methodName === 'isFinite'
      ) {
        const arg0 = n.arguments && n.arguments[0];
        if (arg0 && arg0.type === 'Identifier') {
          const sinks = isUrlAllowlistGuard
            ? new Set(['fetch', 'navigation'])
            : isFilterAllowlistGuard
              ? new Set(['filter', 'db', 'query'])
              : new Set(['*']);
          if (negated) {
            negativeGuarded.push({ name: arg0.name, sinks });
          } else {
            positiveGuarded.push({ name: arg0.name, sinks });
          }
        }
      }
    }
  }

  visit(testNode, false);
  return { positiveGuarded, negativeGuarded };
}

function blockAlwaysReturnsOrThrows(stmtNode) {
  if (!stmtNode) return false;
  if (stmtNode.type === 'ReturnStatement' || stmtNode.type === 'ThrowStatement') {
    return true;
  }
  if (stmtNode.type === 'BlockStatement' && Array.isArray(stmtNode.body)) {
    return stmtNode.body.some(
      (s) => s.type === 'ReturnStatement' || s.type === 'ThrowStatement'
    );
  }
  return false;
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

      return {
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          const isFetch =
            (objectName === null && methodName === 'fetch') ||
            ((objectName === 'globalThis' || objectName === 'window') && methodName === 'fetch');
          const isNodeHttpCall =
            (objectName === 'http' || objectName === 'https' || objectName === 'client') &&
            (methodName === 'get' || methodName === 'request');
          if (!isFetch && !isNodeHttpCall) return;

          const urlArg = node.arguments && node.arguments[0];
          if (!urlArg) return;

          const isLoopbackHttpUrl = (raw) =>
            /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(raw);

          // Flag unencrypted http:// literals in production fetch or Node http/https calls
          if (
            (urlArg.type === 'Literal' || urlArg.type === 'StringLiteral') &&
            typeof urlArg.value === 'string' &&
            urlArg.value.startsWith('http://') &&
            !(isNodeHttpCall && isLoopbackHttpUrl(urlArg.value))
          ) {
            context.report({
              node: urlArg,
              message:
                'Unencrypted http:// URL in fetch() is forbidden. Use HTTPS or root-relative paths.',
            });
            return;
          }

          if (
            urlArg.type === 'TemplateLiteral' &&
            urlArg.quasis &&
            urlArg.quasis[0] &&
            urlArg.quasis[0].value &&
            String(urlArg.quasis[0].value.raw || '').startsWith('http://') &&
            !(isNodeHttpCall && isLoopbackHttpUrl(String(urlArg.quasis[0].value.raw || '')))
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

      const sanitizedIdentifiersMap = new Map();

      function checkInitSanitized(idNode, initNode) {
        if (!idNode || idNode.type !== 'Identifier' || !initNode) return;
        const sinks = getNodeSanitizedSinks(initNode, sanitizedIdentifiersMap);
        if (sinks && (sinks.has('*') || sinks.has('redirect') || sinks.has('navigation'))) {
          sanitizedIdentifiersMap.set(idNode.name, sinks);
          return;
        }
        if (
          initNode.type === 'Literal' ||
          initNode.type === 'StringLiteral'
        ) {
          if (
            typeof initNode.value === 'string' &&
            initNode.value.startsWith('/') &&
            !initNode.value.startsWith('//')
          ) {
            sanitizedIdentifiersMap.set(idNode.name, new Set(['redirect']));
          }
        }
        if (
          initNode.type === 'NewExpression' &&
          initNode.callee &&
          initNode.callee.type === 'Identifier' &&
          initNode.callee.name === 'URL'
        ) {
          const [pathArg, originArg] = initNode.arguments || [];
          if (
            isSafeRedirectPart(pathArg) &&
            (!originArg || isSafeRedirectPart(originArg))
          ) {
            sanitizedIdentifiersMap.set(idNode.name, new Set(['redirect']));
          }
        }
      }

      function isSafeRedirectPart(argNode) {
        if (!argNode) return false;
        if (
          (argNode.type === 'Literal' || argNode.type === 'StringLiteral') &&
          typeof argNode.value === 'string'
        ) {
          // Internal relative path (single leading slash) or explicit HTTPS static constant
          return (
            (argNode.value.startsWith('/') && !argNode.value.startsWith('//')) ||
            argNode.value.startsWith('https://')
          );
        }
        if (isSanitizedNode(argNode, 'redirect', sanitizedIdentifiersMap)) return true;
        if (argNode.type === 'Identifier') {
          const sinks = sanitizedIdentifiersMap.get(argNode.name);
          if (sinks && (sinks.has('*') || sinks.has('redirect') || sinks.has('navigation'))) {
            return true;
          }
        }
        if (
          argNode.type === 'NewExpression' &&
          argNode.callee &&
          argNode.callee.type === 'Identifier' &&
          argNode.callee.name === 'URL'
        ) {
          const [pathArg, originArg] = argNode.arguments || [];
          return (
            isSafeRedirectPart(pathArg) &&
            (!originArg || isSafeRedirectPart(originArg))
          );
        }
        return false;
      }

      return {
        VariableDeclarator(node) {
          checkInitSanitized(node.id, node.init);
        },
        AssignmentExpression(node) {
          checkInitSanitized(node.left, node.right);
        },
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          const isRedirectCall =
            ((objectName === 'NextResponse' || objectName === 'Response') &&
              methodName === 'redirect') ||
            (objectName === null && methodName === 'redirect');

          if (!isRedirectCall) return;

          const targetArg = node.arguments && node.arguments[0];
          if (!targetArg || !isSafeRedirectPart(targetArg)) {
            context.report({
              node: targetArg || node,
              message:
                'Unvalidated redirect target. Route redirect paths through sanitizeRedirectPath() and origins through resolveCanonicalAuthOrigin() or buildAuthRedirectUrl().',
            });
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
                      (prop.key.name || prop.key.value) === 'shell' &&
                      prop.value &&
                      (prop.value.type === 'BooleanLiteral' || prop.value.type === 'Literal') &&
                      prop.value.value === true
                    ) {
                      context.report({
                        node: prop,
                        message: `Passing { shell: true } to "${methodName}()" in scripts/ is forbidden (Command Injection risk). Use array arguments with shell: false.`,
                      });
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
            methodName === 'createContextualFragment'
          ) {
            context.report({
              node,
              message: `Unsafe HTML parsing sink ".${methodName}()" is forbidden.`,
            });
            return;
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

        // Shadow any inherited module/outer variable that matches this function's own parameters
        if (fnNode && Array.isArray(fnNode.params)) {
          for (const param of fnNode.params) {
            if (param.type === 'Identifier') {
              taintedVars.delete(param.name);
              sanitizedVars.delete(param.name);
            } else if (param.type === 'AssignmentPattern' && param.left && param.left.type === 'Identifier') {
              taintedVars.delete(param.left.name);
              sanitizedVars.delete(param.left.name);
            } else if (param.type === 'ObjectPattern') {
              for (const prop of param.properties || []) {
                const keyName = prop.key && prop.key.name;
                if (keyName === 'params') {
                  if (prop.value && prop.value.type === 'Identifier') {
                    taintedVars.set(prop.value.name, 'request params');
                  } else if (prop.value && prop.value.type === 'ObjectPattern') {
                    for (const nested of prop.value.properties || []) {
                      if (nested.value && nested.value.type === 'Identifier') {
                        taintedVars.set(nested.value.name, 'request params');
                      }
                    }
                  }
                }
              }
            }
          }
        }

        scopeStack.push({ taintedVars, sanitizedVars });
      }

      function exitFunctionScope() {
        scopeStack.pop();
      }

      function recordBindingFromInit(idNode, initNode) {
        const scope = currentScope();
        if (!scope || !idNode || !initNode) return;

        const sinks = getNodeSanitizedSinks(initNode, scope.sanitizedVars, scope.taintedVars);
        if (sinks && idNode.type === 'Identifier') {
          scope.sanitizedVars.set(idNode.name, sinks);
          if (sinks.has('*')) {
            scope.taintedVars.delete(idNode.name);
            return;
          }
        }

        // `const { searchParams } = new URL(request.url)` or `request.nextUrl`
        if (idNode.type === 'ObjectPattern') {
          const initTaint = evaluateNodeTaint(
            initNode,
            scope.taintedVars,
            scope.sanitizedVars,
            'UNKNOWN'
          );
          for (const prop of idNode.properties || []) {
            const targetId =
              prop.value && prop.value.type === 'Identifier'
                ? prop.value.name
                : prop.key && prop.key.type === 'Identifier'
                  ? prop.key.name
                  : null;
            if (!targetId) continue;
            if (targetId === 'searchParams') {
              // searchParams object itself is handled when `.get(...)` is called
              continue;
            }
            if (initTaint) {
              scope.taintedVars.set(targetId, initTaint);
            }
          }
          return;
        }

        if (idNode.type === 'Identifier') {
          const taintSource = evaluateNodeTaint(
            initNode,
            scope.taintedVars,
            scope.sanitizedVars,
            'UNKNOWN'
          );
          if (taintSource) {
            scope.taintedVars.set(idNode.name, taintSource);
          } else if (!sinks) {
            scope.taintedVars.delete(idNode.name);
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

          recordBindingFromInit(node.left, node.right);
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
          if (
            (objectName === null && methodName === 'fetch') ||
            ((objectName === 'globalThis' || objectName === 'window') &&
              methodName === 'fetch') ||
            isNodeHttpCall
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
                message: `Tainted data from ${taint} reaches ${isNodeHttpCall ? `${objectName}.${methodName}` : 'fetch'}() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
            return;
          }

          // 2. SINK: NextResponse.redirect / Response.redirect / redirect
          if (
            ((objectName === 'NextResponse' || objectName === 'Response') &&
              methodName === 'redirect') ||
            (objectName === null && methodName === 'redirect')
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
                message: `Tainted data from ${taint} reaches redirect() sink without sanitization (Open Redirect risk). Use sanitizeRedirectPath() and resolveCanonicalAuthOrigin().`,
              });
            }
            return;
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
            const sinkKind = isDirectNoShellSpawn ? 'navigation' : 'shell';
            for (const arg of node.arguments || []) {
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
            let safeClientPrefix = false;
            let unwrapped = arg0;
            while (
              unwrapped &&
              (unwrapped.type === 'TSAsExpression' ||
                unwrapped.type === 'TSTypeAssertion' ||
                unwrapped.type === 'TSNonNullExpression' ||
                unwrapped.type === 'ParenthesizedExpression')
            ) {
              unwrapped = unwrapped.expression;
            }
            if (unwrapped && unwrapped.type === 'TemplateLiteral') {
              const q0 = unwrapped.quasis && unwrapped.quasis[0] && unwrapped.quasis[0].value
                ? String(unwrapped.quasis[0].value.cooked ?? unwrapped.quasis[0].value.raw ?? '')
                : '';
              if (/^\/[^\/\\]/.test(q0)) {
                safeClientPrefix = true;
              } else if (q0 === '' && unwrapped.expressions && unwrapped.expressions[0]) {
                const firstExprInfo = getCalleeName({ callee: unwrapped.expressions[0] });
                const firstObj =
                  unwrapped.expressions[0].type === 'MemberExpression' &&
                  unwrapped.expressions[0].object &&
                  unwrapped.expressions[0].object.type === 'Identifier'
                    ? unwrapped.expressions[0].object.name
                    : firstExprInfo.objectName;
                if (firstObj === 'ROUTES') {
                  safeClientPrefix = true;
                }
              }
            }
            if (!safeClientPrefix) {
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

        NewExpression(node) {
          const scope = currentScope();
          if (!scope) return;
          const { objectName, methodName } = getCalleeName(node);
          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window')
          ) {
            const arg0 = node.arguments && node.arguments[0];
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
      const httpHandlerNodes = new Map();
      const handlerStack = [];
      const helperHasHeaders = new Set();
      let hasFileApiSecurityHeaders = false;
      const handlerStats = new Map();

      function enterPossibleHandler(node) {
        if (httpHandlerNodes.has(node)) {
          handlerStack.push(node);
        }
      }
      function exitPossibleHandler(node) {
        if (handlerStack.length > 0 && handlerStack[handlerStack.length - 1] === node) {
          handlerStack.pop();
        }
      }

      return {
        ExportNamedDeclaration(node) {
          if (!isPublicApiRoute || !node.declaration) return;
          if (
            node.declaration.type === 'FunctionDeclaration' &&
            node.declaration.id &&
            ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(
              node.declaration.id.name
            )
          ) {
            httpHandlerNodes.set(node.declaration, node.declaration.id.name);
            handlerStats.set(node.declaration, {
              name: node.declaration.id.name,
              hasRateLimiterCheck: false,
              hasApiSecurityHeaders: false,
            });
          } else if (node.declaration.type === 'VariableDeclaration') {
            for (const decl of node.declaration.declarations || []) {
              if (
                decl &&
                decl.id &&
                decl.id.type === 'Identifier' &&
                ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(decl.id.name) &&
                decl.init &&
                (decl.init.type === 'ArrowFunctionExpression' ||
                  decl.init.type === 'FunctionExpression')
              ) {
                httpHandlerNodes.set(decl.init, decl.id.name);
                handlerStats.set(decl.init, {
                  name: decl.id.name,
                  hasRateLimiterCheck: false,
                  hasApiSecurityHeaders: false,
                });
              }
            }
          }
        },
        FunctionDeclaration: enterPossibleHandler,
        'FunctionDeclaration:exit': exitPossibleHandler,
        FunctionExpression: enterPossibleHandler,
        'FunctionExpression:exit': exitPossibleHandler,
        ArrowFunctionExpression: enterPossibleHandler,
        'ArrowFunctionExpression:exit': exitPossibleHandler,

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

        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);

          // Track RateLimiter.check() & buildApiSecurityHeaders() per exported HTTP handler
          const activeHandler = handlerStack.length > 0 ? handlerStack[handlerStack.length - 1] : null;
          const activeStats = activeHandler ? handlerStats.get(activeHandler) : null;
          if (
            isPublicApiRoute &&
            methodName === 'check' &&
            objectName &&
            objectName.toLowerCase().includes('ratelimiter')
          ) {
            if (activeStats) {
              activeStats.hasRateLimiterCheck = true;
            }
          }
          if (
            isPublicApiRoute &&
            (methodName === 'buildApiSecurityHeaders' ||
              methodName === 'createNoStoreErrorResponse' ||
              methodName === 'createRateLimitErrorResponse' ||
              helperHasHeaders.has(methodName))
          ) {
            hasFileApiSecurityHeaders = true;
            if (activeStats) {
              activeStats.hasApiSecurityHeaders = true;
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

          // Project Rule 5b: Never serialize `process.env` into NextResponse.json() or Response()
          if (
            (objectName === 'NextResponse' && methodName === 'json') ||
            (objectName === 'Response' && methodName === 'json')
          ) {
            const bodyArg = node.arguments && node.arguments[0];
            if (bodyArg && isProcessEnvObject(bodyArg)) {
              context.report({
                node: bodyArg,
                message:
                  'Exposing raw process.env in an HTTP JSON response is strictly forbidden.',
              });
            }
          }
        },

        'Program:exit'() {
          if (!isPublicApiRoute) return;
          for (const [handlerNode, stats] of handlerStats.entries()) {
            if (!stats.hasRateLimiterCheck) {
              context.report({
                node: handlerNode,
                message: `Public API route handler "${stats.name}" must enforce rate limiting via RateLimiter.check() before processing requests.`,
              });
            }
            if (!stats.hasApiSecurityHeaders && !hasFileApiSecurityHeaders) {
              context.report({
                node: handlerNode,
                message: `Public API route handler "${stats.name}" must enforce buildApiSecurityHeaders() (X-Content-Type-Options & Cross-Origin-Resource-Policy).`,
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
          const { objectName, methodName } = getCalleeName(node);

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
          const isFetch =
            (objectName === null && methodName === 'fetch') ||
            ((objectName === 'globalThis' || objectName === 'window') && methodName === 'fetch');
          if (isFetch) {
            const urlArg = node.arguments && node.arguments[0];
            if (!urlArg) return;
            const rawUrl =
              (urlArg.type === 'Literal' || urlArg.type === 'StringLiteral') &&
              typeof urlArg.value === 'string'
                ? urlArg.value
                : urlArg.type === 'TemplateLiteral' &&
                    urlArg.quasis &&
                    urlArg.quasis[0] &&
                    urlArg.quasis[0].value
                  ? String(urlArg.quasis[0].value.raw || '')
                  : '';

            if (!isTestFile && /^https?:\/\/(?:www\.)?gutenberg\.org\b/i.test(rawUrl)) {
              context.report({
                node: urlArg,
                message:
                  'Project Gutenberg policy violation (Rule 2/4): direct fetch() to www.gutenberg.org is forbidden. Use Cloudflare R2 at runtime or official rsync (ftp.ibiblio.org <-> aleph.gutenberg.org via scripts/lib/gutenberg-rsync.js) for CLI syncs.',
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
      } else if (/\.(ts|tsx|js|mjs)$/.test(entry) && !entry.endsWith('.d.ts')) {
        list.push(fullPath);
      }
    }
    return list;
  }

  const scriptsDir = path.join(rootDir, 'scripts');
  const rootTargets = ['next.config.ts', path.join('public', 'sw.js')]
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

