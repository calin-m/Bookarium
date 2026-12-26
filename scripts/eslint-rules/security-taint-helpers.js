/**
 * @module scripts/eslint-rules/security-taint-helpers
 * @scope Shared AST node matchers, sanitizer allowlists (`UNIVERSAL_SANITIZER_FUNCTIONS` including `parsePositiveBookId` and `parseBookAssetFileId`), request/CLI taint source detectors, and intra-procedural taint evaluators for `scripts/eslint-rules/bookarium-security.js`.
 * @invariant Keep all sanitizer allowlists, direct taint sources (`detectDirectTaintSource`), sink evaluators (`getNodeSanitizedSinks`, `isSanitizedNode`, `evaluateNodeTaint`), global/alias fetch & header helpers (`isGlobalObjectIdentifier`, `isFetchReferenceExpr`, `isFetchCall`, `extractLocationHeaderValueExpr`, `extractPatternBindingNames`), and polarity-sound validator extractors (`extractUrlValidatorGuardedVars`, `blockAlwaysReturnsOrThrows`) synchronized so IDE linting and Pass 0.75 share identical security boundaries.
 * @rationale Separating pure AST/taint primitives from the 9 ESLint rule definitions in `bookarium-security.js` improves readability and allows direct unit testing of taint propagation and route-param sanitizer recognition.
 * @adr ADR-073, ADR-080, ADR-082, ADR-084
 */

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
  'parsePositiveBookId',
  'parseBookAssetFileId',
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
  'sanitizeBookFormatUrl',
]);

const DB_AND_QUERY_SANITIZER_FUNCTIONS = new Set([
  'parseCatalogQuery',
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
  return /(?:^|\/)src\/app\/.*\/route\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(filename);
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

function unwrapTsExpression(node) {
  let cur = node;
  while (
    cur &&
    (cur.type === 'TSAsExpression' ||
      cur.type === 'TSTypeAssertion' ||
      cur.type === 'TSNonNullExpression' ||
      cur.type === 'TSInstantiationExpression' ||
      cur.type === 'ParenthesizedExpression')
  ) {
    cur = cur.expression;
  }
  return cur;
}

function getCalleeName(callNode) {
  if (!callNode || !callNode.callee) return { objectName: null, methodName: null, fullName: '' };
  const callee = unwrapTsExpression(callNode.callee);
  if (!callee) return { objectName: null, methodName: null, fullName: '' };
  if (callee.type === 'Identifier') {
    return { objectName: null, methodName: callee.name, fullName: callee.name };
  }
  if (callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression') {
    const prop = getPropertyName(callee);
    const calleeObj = unwrapTsExpression(callee.object);
    if (calleeObj && calleeObj.type === 'Identifier') {
      return {
        objectName: calleeObj.name,
        methodName: prop,
        fullName: prop ? `${calleeObj.name}.${prop}` : calleeObj.name,
      };
    }
    if (
      calleeObj &&
      (calleeObj.type === 'MemberExpression' || calleeObj.type === 'OptionalMemberExpression')
    ) {
      const innerProp = getPropertyName(calleeObj);
      const innerObj = unwrapTsExpression(calleeObj.object);
      const rootId = innerObj && innerObj.type === 'Identifier' ? innerObj.name : null;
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

function isFetchCall(callNode, fetchAliases = null) {
  if (
    !callNode ||
    (callNode.type !== 'CallExpression' && callNode.type !== 'OptionalCallExpression')
  ) {
    return false;
  }
  const callee = unwrapTsExpression(callNode.callee);
  if (!callee) return false;
  if (callee.type === 'Identifier') {
    return callee.name === 'fetch' || Boolean(fetchAliases && fetchAliases.has(callee.name));
  }
  if (callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression') {
    const prop = getPropertyName(callee);
    const obj = unwrapTsExpression(callee.object);
    return (
      prop === 'fetch' &&
      Boolean(
        obj &&
          obj.type === 'Identifier' &&
          (obj.name === 'globalThis' ||
            obj.name === 'window' ||
            obj.name === 'self' ||
            obj.name === 'global')
      )
    );
  }
  return false;
}

function extractPatternBindingNames(patternNode, opts = {}) {
  const exclude = opts && opts.excludeNames ? new Set(opts.excludeNames) : null;
  const out = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'Identifier') {
      if (!exclude || !exclude.has(node.name)) {
        out.push(node.name);
      }
      return;
    }
    if (node.type === 'RestElement') {
      walk(node.argument);
      return;
    }
    if (node.type === 'AssignmentPattern') {
      walk(node.left);
      return;
    }
    if (node.type === 'ArrayPattern') {
      for (const el of node.elements || []) {
        if (el) walk(el);
      }
      return;
    }
    if (node.type === 'ObjectPattern') {
      for (const prop of node.properties || []) {
        if (!prop) continue;
        if (prop.type === 'RestElement') {
          walk(prop.argument);
        } else if (prop.value) {
          walk(prop.value);
        } else if (prop.key && prop.key.type === 'Identifier') {
          if (!exclude || !exclude.has(prop.key.name)) {
            out.push(prop.key.name);
          }
        }
      }
    }
  }
  walk(patternNode);
  return out;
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

    // searchParams.get/getAll(...) / useSearchParams().get/getAll(...) / req.nextUrl.searchParams.get/getAll(...)
    const unwrappedCalleeObj =
      node.callee.type === 'MemberExpression' || node.callee.type === 'OptionalMemberExpression'
        ? unwrapTsExpression(
            node.callee.object && node.callee.object.type === 'AwaitExpression'
              ? node.callee.object.argument
              : node.callee.object
          )
        : null;

    if (
      (methodName === 'get' || methodName === 'getAll') &&
      (objectName === 'searchParams' ||
        fullName.endsWith(`.searchParams.${methodName}`) ||
        (unwrappedCalleeObj &&
          (unwrappedCalleeObj.type === 'MemberExpression' ||
            unwrappedCalleeObj.type === 'OptionalMemberExpression') &&
          getPropertyName(unwrappedCalleeObj) === 'searchParams') ||
        (unwrappedCalleeObj &&
          (unwrappedCalleeObj.type === 'CallExpression' ||
            unwrappedCalleeObj.type === 'OptionalCallExpression') &&
          getCalleeName(unwrappedCalleeObj).methodName === 'useSearchParams'))
    ) {
      return `URL searchParams.${methodName}()`;
    }

    // headers.get(...) / req.headers.get(...) / (await headers()).get(...)
    if (
      methodName === 'get' &&
      (objectName === 'headers' ||
        objectName === 'reqHeaders' ||
        objectName === 'requestHeaders' ||
        fullName === 'req.headers.get' ||
        fullName === 'request.headers.get' ||
        (unwrappedCalleeObj &&
          (unwrappedCalleeObj.type === 'CallExpression' ||
            unwrappedCalleeObj.type === 'OptionalCallExpression') &&
          getCalleeName(unwrappedCalleeObj).methodName === 'headers'))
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

    // cookies.get/getAll(...) / req.cookies.get/getAll(...) / cookieStore.get/getAll(...) / (await cookies()).get/getAll(...)
    if (
      (methodName === 'get' || methodName === 'getAll') &&
      (objectName === 'cookies' ||
        objectName === 'cookieStore' ||
        fullName === `req.cookies.${methodName}` ||
        fullName === `request.cookies.${methodName}` ||
        (unwrappedCalleeObj &&
          (unwrappedCalleeObj.type === 'CallExpression' ||
            unwrappedCalleeObj.type === 'OptionalCallExpression') &&
          getCalleeName(unwrappedCalleeObj).methodName === 'cookies'))
    ) {
      return `request cookies.${methodName}()`;
    }

    // formData.get/getAll(...) / (await req.formData()).get/getAll(...)
    if (
      (methodName === 'get' || methodName === 'getAll') &&
      (objectName === 'formData' ||
        objectName === 'fd' ||
        fullName.endsWith(`.formData.${methodName}`) ||
        (unwrappedCalleeObj &&
          (unwrappedCalleeObj.type === 'CallExpression' ||
            unwrappedCalleeObj.type === 'OptionalCallExpression') &&
          getCalleeName(unwrappedCalleeObj).methodName === 'formData'))
    ) {
      return `user-submitted formData.${methodName}()`;
    }

    // CLI arguments (`process.argv.slice(...)`)
    if (
      methodName === 'slice' &&
      unwrappedCalleeObj &&
      (unwrappedCalleeObj.type === 'MemberExpression' ||
        unwrappedCalleeObj.type === 'OptionalMemberExpression') &&
      unwrappedCalleeObj.object &&
      unwrappedCalleeObj.object.type === 'Identifier' &&
      unwrappedCalleeObj.object.name === 'process' &&
      getPropertyName(unwrappedCalleeObj) === 'argv'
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

  if (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') {
    const prop = getPropertyName(node);
    const obj = unwrapTsExpression(node.object);
    const objName = obj && obj.type === 'Identifier' ? obj.name : null;

    // req.url / request.url
    if ((objName === 'req' || objName === 'request') && (prop === 'url' || prop === 'nextUrl')) {
      return `request.${prop}`;
    }

    // window.location.{href,search,hash,pathname} (excluding origin/protocol/host/hostname/port)
    if (
      prop &&
      (prop === 'href' || prop === 'search' || prop === 'hash' || prop === 'pathname') &&
      obj &&
      (obj.type === 'MemberExpression' || obj.type === 'OptionalMemberExpression') &&
      getPropertyName(obj) === 'location'
    ) {
      const locRoot = unwrapTsExpression(obj.object);
      if (
        locRoot &&
        locRoot.type === 'Identifier' &&
        (locRoot.name === 'window' || locRoot.name === 'globalThis' || locRoot.name === 'self')
      ) {
        return `window.location.${prop}`;
      }
    }

    // Bare CLI arguments (`process.argv` or `process.argv[N]`)
    if (objName === 'process' && prop === 'argv') {
      return 'CLI process.argv';
    }
    if (
      obj &&
      (obj.type === 'MemberExpression' || obj.type === 'OptionalMemberExpression') &&
      obj.object &&
      obj.object.type === 'Identifier' &&
      obj.object.name === 'process' &&
      getPropertyName(obj) === 'argv'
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
      obj &&
      (obj.type === 'MemberExpression' || obj.type === 'OptionalMemberExpression') &&
      getPropertyName(obj) === 'params' &&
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
      return new Set(['fetch', 'navigation', 'local-dev-url']);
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

  // new URL(pathArg, baseArg) or new Request(urlArg, initArg)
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
  if (
    node.type === 'NewExpression' &&
    node.callee &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'Request'
  ) {
    const [urlArg] = node.arguments || [];
    return urlArg
      ? getNodeSanitizedSinks(urlArg, sanitizedVarMap, taintedVarMap)
      : null;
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
          'get',
          'getAll',
          'values',
          'entries',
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
      // new URL(pathArg, baseArg) / new Request(urlArg, initArg): tainted if arguments are tainted
      if (
        node.callee &&
        node.callee.type === 'Identifier' &&
        (node.callee.name === 'URL' || node.callee.name === 'Request')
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
 * (`isAllowedR2EndpointUrl`) or numeric guards (`isInteger`, `isFinite`) inside an `IfStatement` test
 * using polarity-sound logical decomposition (`&&` under `true`, `||` under `false` via De Morgan's Law).
 */
function extractUrlValidatorGuardedVars(testNode) {
  const positiveGuarded = [];
  const negativeGuarded = [];

  function collectMustHoldTrue(node, polarity, out) {
    const cur = unwrapTsExpression(node);
    if (!cur) return;

    if (cur.type === 'UnaryExpression' && cur.operator === '!') {
      collectMustHoldTrue(cur.argument, !polarity, out);
      return;
    }

    if (cur.type === 'LogicalExpression') {
      if ((polarity && cur.operator === '&&') || (!polarity && cur.operator === '||')) {
        collectMustHoldTrue(cur.left, polarity, out);
        collectMustHoldTrue(cur.right, polarity, out);
      }
      // Stop on (true, '||'), (false, '&&'), or '??' because neither branch must hold unconditionally
      return;
    }

    if (
      polarity &&
      (cur.type === 'CallExpression' || cur.type === 'OptionalCallExpression')
    ) {
      const { methodName } = getCalleeName(cur);
      const isUrlAllowlistGuard = URL_ALLOWLIST_GUARD_FUNCTIONS.has(methodName);
      const isFilterAllowlistGuard = FILTER_ALLOWLIST_GUARD_FUNCTIONS.has(methodName);
      if (
        isUrlAllowlistGuard ||
        isFilterAllowlistGuard ||
        methodName === 'isInteger' ||
        methodName === 'isFinite'
      ) {
        const rawArg0 = cur.arguments && cur.arguments[0];
        const arg0 = unwrapTsExpression(rawArg0);
        if (arg0 && arg0.type === 'Identifier') {
          const sinks = isUrlAllowlistGuard
            ? new Set(['fetch', 'navigation'])
            : isFilterAllowlistGuard
              ? new Set(['filter', 'db', 'query'])
              : new Set(['*']);
          out.push({ name: arg0.name, sinks });
        }
      }
    }
  }

  collectMustHoldTrue(testNode, true, positiveGuarded);
  collectMustHoldTrue(testNode, false, negativeGuarded);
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

module.exports = {
  SERVER_ONLY_IMPORT_PATTERNS,
  SECRET_NEXT_PUBLIC_PATTERN,
  UNIVERSAL_SANITIZER_FUNCTIONS,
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
  isGlobalObjectIdentifier,
  isFetchReferenceExpr,
  extractLocationHeaderValueExpr,
};
