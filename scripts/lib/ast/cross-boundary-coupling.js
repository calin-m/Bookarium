/**
 * @module scripts/lib/ast/cross-boundary-coupling
 * @scope Layer-2 cross-boundary coupling analyzer exporting `extractCrossBoundaryCouplingCatalog` to map internal `/api/*` routes, browser storage access modes, SSR cookies, cache wrappers, and Supabase table/RPC touchpoints across `src/` and `scripts/`.
 * @invariant Separate runtime calls from test suites, canonicalize internal API paths deterministically, sort all touchpoint matrices via `compareCodepoint`, and import downward solely from `./dependency-graph`, `./architecture-catalogs`, and `../cli-common`.
 * @rationale Isolating cross-boundary coupling AST traversal reduces `ast-parser.js` complexity while keeping one authoritative touchpoint graph for architecture docs and Pass 5 verification.
 * @adr ADR-079, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
const { compareCodepoint } = require('../cli-common');
const {
  getAllSourceFiles,
  analyzeScriptsDependencyGraph,
  parseModuleAstCached,
} = require('./dependency-graph');
const { extractStoreCatalog } = require('./architecture-catalogs');

function unwrapAstExpression(node) {
  let current = node;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TypeCastExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'ParenthesizedExpression')
  ) {
    current = current.expression;
  }
  return current;
}

function resolveAstStringExpression(node, localConsts, globalConsts, globalMemberConsts) {
  const expr = unwrapAstExpression(node);
  if (!expr) return null;
  if (expr.type === 'StringLiteral') return expr.value;
  if (expr.type === 'Identifier') {
    return localConsts.get(expr.name) || globalConsts.get(expr.name) || null;
  }
  if (
    expr.type === 'MemberExpression' &&
    !expr.computed &&
    expr.object &&
    expr.object.type === 'Identifier' &&
    expr.property &&
    expr.property.type === 'Identifier'
  ) {
    const memberKey = `${expr.object.name}.${expr.property.name}`;
    return localConsts.get(memberKey) || globalMemberConsts.get(memberKey) || null;
  }
  if (expr.type === 'TemplateLiteral' && Array.isArray(expr.quasis)) {
    let assembled = '';
    for (let i = 0; i < expr.quasis.length; i++) {
      assembled += expr.quasis[i].value.cooked ?? expr.quasis[i].value.raw ?? '';
      if (i < expr.expressions.length) {
        const inner = resolveAstStringExpression(
          expr.expressions[i],
          localConsts,
          globalConsts,
          globalMemberConsts
        );
        assembled += inner !== null ? inner : '${*}';
      }
    }
    return assembled;
  }
  return null;
}

function canonicalizeInternalApiRoute(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  if (urlStr.includes('/api/books/taxonomies')) return '/api/books/taxonomies';
  if (urlStr.includes('/api/books/translations')) return '/api/books/translations';
  if (urlStr.includes('/api/books/content')) return '/api/books/content';
  if (/(?:^|[^a-zA-Z0-9_-])\/api\/books(?:$|[?#&])/.test(urlStr)) return '/api/books';
  if (urlStr.includes('/api/profiles/card')) return '/api/profiles/card';
  if (urlStr.includes('/api/profiles/revalidate')) return '/api/profiles/revalidate';
  if (urlStr.includes('/auth/callback')) return '/auth/callback';
  if (/(?:^|[^a-zA-Z0-9_-])\/covers\/[^/]+/.test(urlStr)) return '/covers/[file]';
  if (/(?:^|[^a-zA-Z0-9_-])\/og\/books\/[^/]+/.test(urlStr)) return '/og/books/[file]';
  if (/(?:^|[^a-zA-Z0-9_-])\/og\/site\.png(?:$|[?#&])/.test(urlStr)) return '/og/site.png';
  return null;
}

function classifyStorageAccessMode(astPath) {
  let cur = astPath.parentPath;
  while (cur) {
    const n = cur.node;
    if (
      n.type === 'CallExpression' &&
      n.callee &&
      n.callee.type === 'MemberExpression' &&
      n.callee.property &&
      n.callee.property.type === 'Identifier'
    ) {
      const method = n.callee.property.name;
      if (method === 'setItem' || method === 'set') return 'write';
      if (method === 'removeItem' || method === 'delete') return 'clear';
      if (method === 'getItem' || method === 'get' || method === 'getCookieValue') return 'read';
    }
    if (
      n.type === 'CallExpression' &&
      n.callee &&
      n.callee.type === 'Identifier' &&
      n.callee.name === 'getCookieValue'
    ) {
      return 'read';
    }
    if (
      n.type === 'AssignmentExpression' &&
      n.left &&
      n.left.type === 'MemberExpression' &&
      n.left.property &&
      n.left.property.name === 'cookie'
    ) {
      return 'write';
    }
    if (
      n.type === 'ObjectProperty' &&
      n.key &&
      n.key.type === 'Identifier' &&
      n.key.name === 'name'
    ) {
      return 'persist';
    }
    cur = cur.parentPath;
  }
  return 'use';
}

/**
 * Extracts runtime cross-boundary coupling across src/ and scripts/:
 * - Supabase .from('table') and .rpc('fn') callers
 * - Internal /api/* & /auth/callback callers (fetch, API_ENDPOINTS, ROUTES, card URLs)
 * - DOM CustomEvent & BroadcastChannel emitters/subscribers (resolving exported constants)
 * - Cross-module STORAGE_KEYS, localStorage/sessionStorage, IndexedDB & Cookie bindings
 */
function extractCrossBoundaryCouplingCatalog(srcDir, rootDir) {
  const sourceFiles = getAllSourceFiles(srcDir);
  const parsedSrcFiles = [];
  const parseErrors = [];
  const globalConsts = new Map();
  const globalMemberConsts = new Map();

  for (const abs of sourceFiles) {
    const rel = path.relative(rootDir, abs).replace(/\\/g, '/');
    const content = fs.readFileSync(abs, 'utf-8');
    let ast = null;
    try {
      ast = parseModuleAstCached(abs, content, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      parseErrors.push({ file: rel, error: msg });
      continue;
    }

    // Pass 1: Harvest exported string constants and flat config objects (as const)
    for (const node of ast.program?.body || []) {
      if (node.type !== 'ExportNamedDeclaration') continue;
      if (!node.declaration || node.declaration.type !== 'VariableDeclaration') continue;
      for (const dec of node.declaration.declarations || []) {
        if (!dec.id || dec.id.type !== 'Identifier' || !dec.init) continue;
        const init = unwrapAstExpression(dec.init);
        if (init && init.type === 'StringLiteral') {
          globalConsts.set(dec.id.name, init.value);
        } else if (init && init.type === 'ObjectExpression') {
          for (const prop of init.properties || []) {
            if (
              prop.type === 'ObjectProperty' &&
              prop.key &&
              (prop.key.type === 'Identifier' || prop.key.type === 'StringLiteral')
            ) {
              const keyName = prop.key.name || prop.key.value;
              const valNode = unwrapAstExpression(prop.value);
              if (valNode && valNode.type === 'StringLiteral') {
                globalMemberConsts.set(`${dec.id.name}.${keyName}`, valNode.value);
              }
            }
          }
        }
      }
    }

    parsedSrcFiles.push({ rel, ast });
  }

  const dbTableMap = new Map();
  const rpcMap = new Map();
  const apiCallerMap = new Map();
  const signalMap = new Map();
  const storageMap = new Map();

  const addSetEntry = (map, key, value) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(value);
  };

  const ensureSignal = (kind, name) => {
    const key = `${kind}:${name}`;
    if (!signalMap.has(key)) {
      signalMap.set(key, {
        kind,
        name,
        emitters: new Set(),
        subscribers: new Set(),
        detailKeys: new Set(),
        isCustomSignal: kind === 'BroadcastChannel' || name.startsWith('bookarium'),
      });
    }
    return signalMap.get(key);
  };

  const ensureStorage = (keyName) => {
    if (!storageMap.has(keyName)) {
      storageMap.set(keyName, {
        key: keyName,
        writers: new Set(),
        readers: new Set(),
        persistedBy: new Set(),
      });
    }
    return storageMap.get(keyName);
  };

  const nonDbFromObjects = new Set([
    'Array',
    'Buffer',
    'Set',
    'Map',
    'Object',
    'Uint8Array',
    'Int8Array',
    'Uint16Array',
    'Uint32Array',
    'Float32Array',
    'Float64Array',
  ]);
  const apiSelfAndPaginationExclusions = new Set([
    'src/config/api-endpoints.ts',
    'src/config/routes.ts',
    'src/lib/catalog/curated-fallback.ts',
    'src/lib/catalog/supabase-provider.ts',
    'src/lib/redirect-sanitizer.ts',
    'src/app/robots.ts',
    'src/proxy.ts',
  ]);

  // Pass 2: Traverse every parsed src/ module for cross-boundary call & signal edges
  for (const { rel, ast } of parsedSrcFiles) {
    const localConsts = new Map();

    // Collect local variable string bindings first so `const endpoint = ...; fetch(endpoint)` resolves reliably
    traverse(ast, {
      VariableDeclarator({ node }) {
        if (!node.id || node.id.type !== 'Identifier' || !node.init) return;
        const resolved = resolveAstStringExpression(
          node.init,
          localConsts,
          globalConsts,
          globalMemberConsts
        );
        if (resolved !== null) {
          localConsts.set(node.id.name, resolved);
        }
      },
    });

    const isRouteHandlerFile =
      (rel.startsWith('src/app/') && rel.endsWith('/route.ts')) ||
      rel.startsWith('src/app/api/') ||
      rel === 'src/app/auth/callback/route.ts';
    const isExcludedApiCallerFile = isRouteHandlerFile || apiSelfAndPaginationExclusions.has(rel);

    const fileBroadcastOps = { channels: new Set(), hasPostMessage: false, hasMessageListener: false };

    traverse(ast, {
      CallExpression(astPath) {
        const { node } = astPath;
        const callee = node.callee;

        // 1. Direct fetch(...), buildAuthRedirectUrl(...), and cache/cookie helper calls
        if (callee && callee.type === 'Identifier') {
          if (!isExcludedApiCallerFile && (callee.name === 'fetch' || callee.name === 'buildAuthRedirectUrl') && node.arguments[0]) {
            const urlStr = resolveAstStringExpression(
              node.arguments[0],
              localConsts,
              globalConsts,
              globalMemberConsts
            );
            const routeKey = canonicalizeInternalApiRoute(urlStr);
            if (routeKey) addSetEntry(apiCallerMap, routeKey, rel);
          } else if (callee.name === 'getCookieValue' && node.arguments[0]) {
            const cookieName = resolveAstStringExpression(
              node.arguments[0],
              localConsts,
              globalConsts,
              globalMemberConsts
            );
            if (cookieName && cookieName.startsWith('bookarium')) {
              ensureStorage(cookieName).readers.add(rel);
            }
          } else if (rel !== 'src/hooks/useBookPassageShuffle.ts' && callee.name === 'readCachedBookPassages') {
            ensureStorage('bookarium-extracted-passages-v1').readers.add(rel);
          } else if (
            rel !== 'src/hooks/useBookPassageShuffle.ts' &&
            (callee.name === 'writeCachedBookPassages' || callee.name === 'clearCachedBookPassages')
          ) {
            ensureStorage('bookarium-extracted-passages-v1').writers.add(rel);
          } else if (rel !== 'src/hooks/queries/useBooks.ts' && callee.name === 'readCachedQuoteEnrichedBooks') {
            ensureStorage('bookarium-quote-enriched-books-v1').readers.add(rel);
          } else if (
            rel !== 'src/hooks/queries/useBooks.ts' &&
            (callee.name === 'writeCachedQuoteEnrichedBooks' || callee.name === 'clearCachedQuotePool')
          ) {
            ensureStorage('bookarium-quote-enriched-books-v1').writers.add(rel);
          }
        }

        if (!callee || callee.type !== 'MemberExpression' || !callee.property || callee.property.type !== 'Identifier') {
          return;
        }
        const propName = callee.property.name;

        // 1B. ROUTES helper builders (ROUTES.COVER_ASSET(...) / ROUTES.OG_BOOK_CARD(...))
        if (
          !isExcludedApiCallerFile &&
          callee.object &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'ROUTES'
        ) {
          if (propName === 'COVER_ASSET') {
            addSetEntry(apiCallerMap, '/covers/[file]', rel);
          } else if (propName === 'OG_BOOK_CARD') {
            addSetEntry(apiCallerMap, '/og/books/[file]', rel);
          } else if (propName === 'OG_SITE_CARD') {
            addSetEntry(apiCallerMap, '/og/site.png', rel);
          }
        }

        // 2. Supabase .from('table') & .rpc('fn')
        if (propName === 'from' && node.arguments[0]) {
          const objName = callee.object && callee.object.type === 'Identifier' ? callee.object.name : '';
          if (!nonDbFromObjects.has(objName)) {
            const tableName = resolveAstStringExpression(
              node.arguments[0],
              localConsts,
              globalConsts,
              globalMemberConsts
            );
            if (tableName && /^[a-z][a-z0-9_]*$/.test(tableName)) {
              addSetEntry(dbTableMap, `public.${tableName}`, rel);
            }
          }
        } else if (propName === 'rpc' && node.arguments[0]) {
          const rpcName = resolveAstStringExpression(
            node.arguments[0],
            localConsts,
            globalConsts,
            globalMemberConsts
          );
          if (rpcName && /^[a-z][a-z0-9_]*$/.test(rpcName)) {
            addSetEntry(rpcMap, `public.${rpcName}()`, rel);
          }
        }

        // 3. DOM CustomEvent / BroadcastChannel listeners
        if (propName === 'addEventListener' && node.arguments[0]) {
          const evtName = resolveAstStringExpression(
            node.arguments[0],
            localConsts,
            globalConsts,
            globalMemberConsts
          );
          if (evtName === 'message') {
            fileBroadcastOps.hasMessageListener = true;
          } else if (evtName && evtName.startsWith('bookarium')) {
            ensureSignal('CustomEvent', evtName).subscribers.add(rel);
          }
        } else if (propName === 'postMessage') {
          fileBroadcastOps.hasPostMessage = true;
        }

        // 4. localStorage / sessionStorage / indexedDB.open / NextRequest & cookies() string keys
        if (
          (propName === 'getItem' ||
            propName === 'setItem' ||
            propName === 'removeItem' ||
            propName === 'open' ||
            propName === 'get' ||
            propName === 'set' ||
            propName === 'delete') &&
          node.arguments[0]
        ) {
          const objName = callee.object && callee.object.type === 'Identifier' ? callee.object.name : '';
          const parentProp =
            callee.object &&
            callee.object.type === 'MemberExpression' &&
            callee.object.property &&
            callee.object.property.type === 'Identifier'
              ? callee.object.property.name
              : '';
          if (
            (propName === 'get' || propName === 'set' || propName === 'delete') &&
            !/cookies?/i.test(objName) &&
            parentProp !== 'cookies'
          ) {
            return;
          }
          if (
            propName === 'open' &&
            objName !== 'indexedDB' &&
            !(
              callee.object &&
              callee.object.type === 'MemberExpression' &&
              callee.object.property &&
              callee.object.property.name === 'indexedDB'
            )
          ) {
            return;
          }
          const keyStr = resolveAstStringExpression(
            node.arguments[0],
            localConsts,
            globalConsts,
            globalMemberConsts
          );
          if (keyStr && (keyStr.startsWith('bookarium') || keyStr === 'BookariumOfflineDB')) {
            const entry = ensureStorage(keyStr);
            if (propName === 'open') {
              entry.writers.add(rel);
              entry.readers.add(rel);
            } else if (propName === 'setItem' || propName === 'removeItem' || propName === 'set' || propName === 'delete') {
              entry.writers.add(rel);
            } else {
              entry.readers.add(rel);
            }
          }
        }
      },

      NewExpression({ node }) {
        if (!node.callee || node.callee.type !== 'Identifier' || !node.arguments[0]) return;
        const ctor = node.callee.name;
        const signalName = resolveAstStringExpression(
          node.arguments[0],
          localConsts,
          globalConsts,
          globalMemberConsts
        );
        if (!signalName) return;

        if (ctor === 'CustomEvent') {
          const sig = ensureSignal('CustomEvent', signalName);
          sig.emitters.add(rel);
          const opts = unwrapAstExpression(node.arguments[1]);
          if (opts && opts.type === 'ObjectExpression') {
            for (const p of opts.properties || []) {
              if (
                p.type === 'ObjectProperty' &&
                p.key &&
                (p.key.name || p.key.value) === 'detail'
              ) {
                const detailObj = unwrapAstExpression(p.value);
                if (detailObj && detailObj.type === 'ObjectExpression') {
                  for (const dp of detailObj.properties || []) {
                    const dk = dp.key && (dp.key.name || dp.key.value);
                    if (dk) sig.detailKeys.add(dk);
                  }
                }
              }
            }
          }
        } else if (ctor === 'BroadcastChannel') {
          fileBroadcastOps.channels.add(signalName);
          ensureSignal('BroadcastChannel', signalName);
        }
      },

      MemberExpression(astPath) {
        const { node } = astPath;
        if (
          node.object &&
          node.object.type === 'Identifier' &&
          node.object.name === 'STORAGE_KEYS' &&
          node.property &&
          node.property.type === 'Identifier' &&
          rel !== 'src/config/site-config.ts'
        ) {
          const keyStr = globalMemberConsts.get(`STORAGE_KEYS.${node.property.name}`);
          if (keyStr) {
            const entry = ensureStorage(keyStr);
            const mode = classifyStorageAccessMode(astPath);
            if (mode === 'persist') entry.persistedBy.add(rel);
            else if (mode === 'write' || mode === 'clear') entry.writers.add(rel);
            else entry.readers.add(rel);
          }
        }

        // Catch URL-constructing expressions using API_ENDPOINTS.INTERNAL_API_* or ROUTES.API_* (e.g. coverUrl / cardImageUrl)
        if (
          !isExcludedApiCallerFile &&
          node.object &&
          node.object.type === 'Identifier' &&
          (node.object.name === 'API_ENDPOINTS' || node.object.name === 'ROUTES') &&
          node.property &&
          node.property.type === 'Identifier'
        ) {
          const val = globalMemberConsts.get(`${node.object.name}.${node.property.name}`);
          const routeKey = canonicalizeInternalApiRoute(val);
          if (routeKey) addSetEntry(apiCallerMap, routeKey, rel);
        }
      },

      TemplateLiteral({ node }) {
        if (isExcludedApiCallerFile) return;
        const resolvedTpl = resolveAstStringExpression(
          node,
          localConsts,
          globalConsts,
          globalMemberConsts
        );
        const routeKey = canonicalizeInternalApiRoute(resolvedTpl);
        if (routeKey) addSetEntry(apiCallerMap, routeKey, rel);
      },
    });

    for (const chName of fileBroadcastOps.channels) {
      const sig = ensureSignal('BroadcastChannel', chName);
      if (fileBroadcastOps.hasPostMessage) sig.emitters.add(rel);
      if (fileBroadcastOps.hasMessageListener) sig.subscribers.add(rel);
    }
  }

  // Merge CLI scripts/*.js DB table touchpoints into dbTableMap
  const scriptsGraph = analyzeScriptsDependencyGraph(rootDir);
  for (const pErr of scriptsGraph.parseErrors) {
    parseErrors.push(pErr);
  }
  for (const sNode of scriptsGraph.nodes) {
    for (const tbl of sNode.dbTables) {
      addSetEntry(dbTableMap, tbl, sNode.file);
    }
  }

  // Known Zustand persist string keys (in stores where persist name isn't STORAGE_KEYS.*)
  const storeCatalog = extractStoreCatalog(srcDir);
  for (const st of storeCatalog) {
    const cleanKey = st.storageKey.replace(/\s*\(localStorage\)$/, '').replace(/`/g, '');
    if (cleanKey.startsWith('bookarium')) {
      ensureStorage(cleanKey).persistedBy.add(st.file);
    } else if (cleanKey.startsWith('STORAGE_KEYS.')) {
      const resolvedKey = globalMemberConsts.get(cleanKey);
      if (resolvedKey) ensureStorage(resolvedKey).persistedBy.add(st.file);
    }
  }

  const serializeSetMap = (map, labelKey) =>
    Array.from(map.entries())
      .map(([k, setVal]) => ({
        [labelKey]: k,
        callers: Array.from(setVal).sort(compareCodepoint),
      }))
      .sort((a, b) => compareCodepoint(a[labelKey], b[labelKey]));

  const signalChannels = Array.from(signalMap.values())
    .map((sig) => ({
      kind: sig.kind,
      name: sig.name,
      isCustomSignal: sig.isCustomSignal,
      emitters: Array.from(sig.emitters).sort(compareCodepoint),
      subscribers: Array.from(sig.subscribers).sort(compareCodepoint),
      detailKeys: Array.from(sig.detailKeys).sort(compareCodepoint),
    }))
    .sort(
      (a, b) =>
        compareCodepoint(a.kind, b.kind) || compareCodepoint(a.name, b.name)
    );

  const storageKeyBindings = Array.from(storageMap.values())
    .map((item) => ({
      key: item.key,
      persistedBy: Array.from(item.persistedBy).sort(compareCodepoint),
      writers: Array.from(item.writers).sort(compareCodepoint),
      readers: Array.from(item.readers).sort(compareCodepoint),
    }))
    .sort((a, b) => compareCodepoint(a.key, b.key));

  return {
    dbTouchpoints: serializeSetMap(dbTableMap, 'table'),
    rpcCallers: serializeSetMap(rpcMap, 'rpc'),
    apiRouteCallers: serializeSetMap(apiCallerMap, 'route'),
    signalChannels,
    storageKeyBindings,
    parseErrors,
  };
}

module.exports = {
  extractCrossBoundaryCouplingCatalog,
};
