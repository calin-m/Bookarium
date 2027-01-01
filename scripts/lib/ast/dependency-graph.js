/**
 * @module scripts/lib/ast/dependency-graph
 * @scope Layer-0 Babel 8 AST source and CLI dependency graph engine exporting `getDeterministicTextOrBinaryBytes`, `getAllSourceFiles`, `resolveImportPath`, `parseModuleAstCached`, `clearAstParseCache`, `analyzeDependencyGraph`, `detectCircularDependencies`, `getAstParseErrors`, `detectLayerViolations`, `detectOrphanedModules`, `collectScriptFiles`, `resolveScriptRequirePath`, and `analyzeScriptsDependencyGraph`.
 * @invariant Normalize LF byte counts for text assets, cache read-only Babel ASTs inside a bounded `2048`-entry LRU keyed by `(absPath, cacheTag)` verifying exact `entry.source === source`, separate runtime edges from `_(type)_` edges cleanly, sort all graph nodes and cycles with OS-independent codepoint order (`compareCodepoint`), walk `scripts/` recursively (excluding `data/`, `node_modules/`, and dot-directories) while capturing relative JSON `dataRequires`, and maintain zero imports from sibling `scripts/lib/ast/*` modules or `ast-parser.js`.
 * @rationale Keeping file discovery and graph/cycle/layer/orphan analysis in a Layer-0 leaf eliminates circular requires across all AST catalog extractors.
 * @adr ADR-079, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
const { compareCodepoint } = require('../cli-common');

const AST_PARSE_CACHE_MAX_ENTRIES = 2048;
const astParseCache = new Map();

/**
 * Parses a JS/TS module with Babel and caches the read-only AST in a bounded LRU
 * keyed by `(absPath, cacheTag)` while verifying exact `entry.source === source`.
 */
function parseModuleAstCached(absPath, source, options = {}) {
  const sourceType = options.sourceType || 'module';
  const allowReturnOutsideFunction = Boolean(options.allowReturnOutsideFunction);
  const plugins = Array.isArray(options.plugins)
    ? [...options.plugins].sort(compareCodepoint)
    : ['typescript', 'jsx'];
  const cacheKey = `${absPath}\0${sourceType}\0${allowReturnOutsideFunction ? '1' : '0'}\0${plugins.join(',')}`;

  const cached = astParseCache.get(cacheKey);
  if (cached && cached.source === source) {
    // Refresh insertion order for LRU eviction
    astParseCache.delete(cacheKey);
    astParseCache.set(cacheKey, cached);
    return cached.ast;
  }

  const ast = parser.parse(source, {
    sourceType,
    allowReturnOutsideFunction,
    plugins,
  });

  if (astParseCache.size >= AST_PARSE_CACHE_MAX_ENTRIES) {
    const oldestKey = astParseCache.keys().next().value;
    if (oldestKey !== undefined) {
      astParseCache.delete(oldestKey);
    }
  }
  astParseCache.set(cacheKey, { source, ast });
  return ast;
}

/**
 * Clears the bounded in-process Babel AST parse cache.
 */
function clearAstParseCache() {
  astParseCache.clear();
}

/**
 * Computes LF-normalized UTF-8 byte length for text files (preventing CRLF vs LF
 * byte drift across Windows and Linux CI checkouts) while using raw byte size for binaries.
 */
function getDeterministicTextOrBinaryBytes(absPath, relPath) {
  if (/\.(sql|json|js|ts|tsx|mjs|cjs|css|md|svg|webmanifest|yml|yaml|txt)$/i.test(relPath)) {
    return Buffer.byteLength(fs.readFileSync(absPath, 'utf-8').replace(/\r\n/g, '\n'), 'utf-8');
  }
  return fs.statSync(absPath).size;
}

/**
 * Recursively retrieves all TypeScript/TSX source files, excluding test and mock suites.
 */
function getAllSourceFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const files = fs.readdirSync(dir).sort(compareCodepoint);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      if (file !== 'test' && file !== 'mocks' && file !== '__tests__') {
        getAllSourceFiles(filePath, fileList);
      }
    } else if (
      (file.endsWith('.ts') || file.endsWith('.tsx')) &&
      !file.endsWith('.test.ts') &&
      !file.endsWith('.test.tsx') &&
      !file.endsWith('.spec.ts') &&
      !file.endsWith('.spec.tsx')
    ) {
      fileList.push(filePath);
    }
  }
  return fileList;
}

/**
 * Resolves an import source string to a relative project file key (e.g. 'src/components/foo.tsx').
 */
function resolveImportPath(importSource, currentFileRel, allFilesSet) {
  let candidate = '';
  if (importSource.startsWith('@/')) {
    candidate = importSource.replace(/^@\//, 'src/');
  } else if (importSource.startsWith('.')) {
    const currentDir = path.dirname(currentFileRel);
    candidate = path.join(currentDir, importSource).replace(/\\/g, '/');
  } else {
    return null; // External package
  }

  // Exact match
  if (allFilesSet.has(candidate)) return candidate;
  // With extension
  if (allFilesSet.has(`${candidate}.ts`)) return `${candidate}.ts`;
  if (allFilesSet.has(`${candidate}.tsx`)) return `${candidate}.tsx`;
  // Index file
  if (allFilesSet.has(`${candidate}/index.ts`)) return `${candidate}/index.ts`;
  if (allFilesSet.has(`${candidate}/index.tsx`)) return `${candidate}/index.tsx`;

  return null;
}

/**
 * Builds the complete dependency graph from source AST.
 */
function analyzeDependencyGraph(srcDir, rootDir) {
  const sourceFiles = getAllSourceFiles(srcDir);
  const allFilesSet = new Set(
    sourceFiles.map((f) => path.relative(rootDir, f).replace(/\\/g, '/'))
  );

  const graph = new Map();

  for (const file of sourceFiles) {
    const relativePath = path.relative(rootDir, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf-8');
    const rawImports = [];
    const internalImports = [];
    const staticImports = [];
    const runtimeImports = [];
    const exportedProps = [];
    const exportedInterfaces = [];
    const localInterfaces = new Map();
    let parseError = null;

    const isTypeOnlyImportNode = (node) =>
      node.importKind === 'type' ||
      (Array.isArray(node.specifiers) &&
        node.specifiers.length > 0 &&
        node.specifiers.every((spec) => spec.importKind === 'type'));

    const isTypeOnlyExportNode = (node) =>
      node.exportKind === 'type' ||
      (Array.isArray(node.specifiers) &&
        node.specifiers.length > 0 &&
        node.specifiers.every((spec) => spec.exportKind === 'type'));

    const extractMemberNames = (members = []) =>
      members
        .map((m) => (m.key && (m.key.name || m.key.value)) || null)
        .filter(Boolean);

    const extractTypeAnnotationMembers = (typeNode) => {
      if (!typeNode) return [];
      if (typeNode.type === 'TSTypeLiteral') {
        return extractMemberNames(typeNode.members);
      }
      if (typeNode.type === 'TSIntersectionType' && Array.isArray(typeNode.types)) {
        const merged = [];
        for (const memberType of typeNode.types) {
          merged.push(...extractTypeAnnotationMembers(memberType));
        }
        return Array.from(new Set(merged));
      }
      return [];
    };

    try {
      const ast = parseModuleAstCached(file, content, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });

      traverse(ast, {
        ImportDeclaration({ node }) {
          const importSource = node.source.value;
          rawImports.push(importSource);
          if (importSource.startsWith('@/') || importSource.startsWith('.')) {
            internalImports.push(importSource);
            if (!isTypeOnlyImportNode(node)) {
              staticImports.push(importSource);
              runtimeImports.push(importSource);
            }
          }
        },
        ExportAllDeclaration({ node }) {
          if (node.source && node.source.value) {
            const importSource = node.source.value;
            rawImports.push(importSource);
            if (importSource.startsWith('@/') || importSource.startsWith('.')) {
              internalImports.push(importSource);
              if (node.exportKind !== 'type') {
                staticImports.push(importSource);
                runtimeImports.push(importSource);
              }
            }
          }
        },
        ExportNamedDeclaration({ node }) {
          if (node.source && node.source.value) {
            const importSource = node.source.value;
            rawImports.push(importSource);
            if (importSource.startsWith('@/') || importSource.startsWith('.')) {
              internalImports.push(importSource);
              if (!isTypeOnlyExportNode(node)) {
                staticImports.push(importSource);
                runtimeImports.push(importSource);
              }
            }
          }
        },
        CallExpression({ node }) {
          if (node.callee && node.callee.type === 'Import') {
            const arg = node.arguments && node.arguments[0];
            if (arg && (arg.type === 'StringLiteral' || arg.type === 'Literal') && arg.value) {
              const importSource = arg.value;
              rawImports.push(importSource);
              if (importSource.startsWith('@/') || importSource.startsWith('.')) {
                internalImports.push(importSource);
                runtimeImports.push(importSource);
              }
            }
          }
        },
        ImportExpression({ node }) {
          const arg = node.source;
          if (arg && (arg.type === 'StringLiteral' || arg.type === 'Literal') && arg.value) {
            const importSource = arg.value;
            rawImports.push(importSource);
            if (importSource.startsWith('@/') || importSource.startsWith('.')) {
              internalImports.push(importSource);
              runtimeImports.push(importSource);
            }
          }
        },
        TSInterfaceDeclaration({ node }) {
          if (node.id && node.id.name) {
            const propNames = extractMemberNames(node.body && node.body.body);
            const extendsNames = (node.extends || [])
              .map((ext) => (ext.expression && ext.expression.type === 'Identifier' ? ext.expression.name : null))
              .filter(Boolean);
            const iface = {
              name: node.id.name,
              props: propNames,
              extendsNames,
            };
            localInterfaces.set(node.id.name, iface);
            exportedInterfaces.push(iface);
            if (node.id.name.endsWith('Props')) {
              exportedProps.push(iface);
            }
          }
        },
        TSTypeAliasDeclaration({ node }) {
          if (node.id && node.id.name && node.typeAnnotation) {
            const isStructuredType =
              node.typeAnnotation.type === 'TSTypeLiteral' || node.typeAnnotation.type === 'TSIntersectionType';
            if (isStructuredType) {
              const propNames = extractTypeAnnotationMembers(node.typeAnnotation);
              const extendsRefs =
                node.typeAnnotation.type === 'TSIntersectionType' && Array.isArray(node.typeAnnotation.types)
                  ? node.typeAnnotation.types
                      .map((t) =>
                        t.type === 'TSTypeReference' && t.typeName && t.typeName.type === 'Identifier'
                          ? t.typeName.name
                          : null
                      )
                      .filter(Boolean)
                  : [];
              const typeInfo = {
                name: node.id.name,
                props: propNames,
                extendsNames: extendsRefs,
              };
              localInterfaces.set(node.id.name, typeInfo);
              exportedInterfaces.push(typeInfo);
              if (node.id.name.endsWith('Props')) {
                exportedProps.push(typeInfo);
              }
            }
          }
        },
      });
    } catch (err) {
      parseError = err instanceof Error ? err.message : String(err);
      // Regex fallback for unparseable chunks
      const importRegex = /(?:import|export\s+.*?from|import\s*\()\s*['"](@\/.*?|\..*?)['"]/g;
      let match;
      while ((match = importRegex.exec(content)) !== null) {
        internalImports.push(match[1]);
      }
    }

    // Capture Web Worker references via new URL(..., import.meta.url)
    const workerMatch = content.match(/new\s+(?:window\.)?Worker\s*\(\s*new\s+URL\s*\(\s*['"]([^'"]+)['"]/);
    if (workerMatch && workerMatch[1]) {
      internalImports.push(workerMatch[1]);
      runtimeImports.push(workerMatch[1]);
    }

    graph.set(relativePath, {
      file: relativePath,
      absolutePath: file,
      imports: Array.from(new Set(internalImports)),
      staticImports: Array.from(new Set(staticImports)),
      runtimeImports: Array.from(new Set(runtimeImports)),
      rawImports: Array.from(new Set(rawImports)),
      exportedProps,
      exportedInterfaces,
      localInterfaces,
      parseError,
      resolvedImports: [],
      resolvedStaticImports: [],
      resolvedRuntimeImports: [],
      typeOnlyImports: [],
      consumedBy: [],
      runtimeConsumedBy: [],
      typeOnlyConsumedBy: [],
    });
  }

  // Global interface index for cross-file interface inheritance resolution
  const globalInterfaceRegistry = new Map();
  for (const data of graph.values()) {
    for (const iface of data.exportedInterfaces) {
      if (!globalInterfaceRegistry.has(iface.name)) {
        globalInterfaceRegistry.set(iface.name, iface);
      }
    }
  }

  const resolveInheritedProps = (iface, localMap, visited = new Set()) => {
    if (!iface || visited.has(iface.name)) return [];
    visited.add(iface.name);
    const collected = [...(iface.props || [])];
    for (const baseName of iface.extendsNames || []) {
      const baseIface = localMap.get(baseName) || globalInterfaceRegistry.get(baseName);
      if (baseIface) {
        collected.push(...resolveInheritedProps(baseIface, localMap, visited));
      }
    }
    return Array.from(new Set(collected));
  };

  for (const data of graph.values()) {
    for (const iface of data.exportedInterfaces) {
      if (iface.extendsNames && iface.extendsNames.length > 0) {
        iface.props = resolveInheritedProps(iface, data.localInterfaces);
      }
    }
  }

  // Resolve internal linkage and downstream consumers (separating runtime vs type-only edges)
  for (const [fileRel, data] of graph.entries()) {
    for (const imp of data.imports) {
      const resolved = resolveImportPath(imp, fileRel, allFilesSet);
      if (resolved && graph.has(resolved)) {
        if (!data.resolvedImports.includes(resolved)) {
          data.resolvedImports.push(resolved);
        }
        const targetData = graph.get(resolved);
        if (!targetData.consumedBy.includes(fileRel)) {
          targetData.consumedBy.push(fileRel);
        }
      }
    }
    for (const imp of data.staticImports) {
      const resolved = resolveImportPath(imp, fileRel, allFilesSet);
      if (resolved && graph.has(resolved) && !data.resolvedStaticImports.includes(resolved)) {
        data.resolvedStaticImports.push(resolved);
      }
    }
    for (const imp of data.runtimeImports) {
      const resolved = resolveImportPath(imp, fileRel, allFilesSet);
      if (resolved && graph.has(resolved)) {
        if (!data.resolvedRuntimeImports.includes(resolved)) {
          data.resolvedRuntimeImports.push(resolved);
        }
        const targetData = graph.get(resolved);
        if (!targetData.runtimeConsumedBy.includes(fileRel)) {
          targetData.runtimeConsumedBy.push(fileRel);
        }
      }
    }
    for (const resolved of data.resolvedImports) {
      if (!data.resolvedRuntimeImports.includes(resolved)) {
        data.typeOnlyImports.push(resolved);
      }
    }
  }

  for (const data of graph.values()) {
    data.typeOnlyConsumedBy = data.consumedBy.filter(
      (consumer) => !data.runtimeConsumedBy.includes(consumer)
    );
    data.consumedBy.sort(compareCodepoint);
    data.runtimeConsumedBy.sort(compareCodepoint);
    data.typeOnlyConsumedBy.sort(compareCodepoint);
  }

  return graph;
}

/**
 * Executes Tarjan's / DFS cycle detection on the dependency graph to mathematically
 * verify the presence or absence of circular dependencies.
 */
function detectCircularDependencies(graph) {
  const visited = new Set();
  const recStack = new Set();
  const cycles = [];

  function dfs(node, pathStack = []) {
    visited.add(node);
    recStack.add(node);
    pathStack.push(node);

    const nodeData = graph.get(node);
    if (nodeData) {
      const neighbors = nodeData.resolvedStaticImports || nodeData.resolvedImports;
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          dfs(neighbor, [...pathStack]);
        } else if (recStack.has(neighbor)) {
          const cycleStart = pathStack.indexOf(neighbor);
          if (cycleStart !== -1) {
            cycles.push([...pathStack.slice(cycleStart), neighbor]);
          }
        }
      }
    }

    recStack.delete(node);
  }

  for (const file of graph.keys()) {
    if (!visited.has(file)) {
      dfs(file, []);
    }
  }

  return {
    hasCycles: cycles.length > 0,
    cycleCount: cycles.length,
    cycles,
  };
}

/**
 * Collects files in the dependency graph where Babel AST parsing failed cleanly
 * so verification gates fail loudly instead of silently degrading graph visibility.
 */
function getAstParseErrors(graph) {
  const errors = [];
  for (const data of graph.values()) {
    if (data.parseError) {
      errors.push({ file: data.file, error: data.parseError });
    }
  }
  return errors;
}

/**
 * Enforces directional architectural layer boundaries across static runtime imports
 * (excluding type-only `import type` references) to prevent inverted coupling.
 */
function detectLayerViolations(graph) {
  const violations = [];
  const forbiddenUiTargets = [
    /^src\/stores\//,
    /^src\/app\//,
    /^src\/components\/(?:presentation|reader|account|auth|symposium|profile|accolades|share|pwa|bookshelf)\//,
  ];
  const forbiddenLibTargets = [/^src\/components\//, /^src\/hooks\//, /^src\/app\//];

  for (const [file, data] of graph.entries()) {
    const targets = data.resolvedStaticImports || [];
    if (file.startsWith('src/components/ui/')) {
      for (const target of targets) {
        if (forbiddenUiTargets.some((re) => re.test(target))) {
          violations.push({
            file,
            target,
            rule: 'UI primitive (`src/components/ui/**`) must not statically import domain stores, App Router modules, or feature components.',
          });
        }
      }
    } else if (file.startsWith('src/lib/')) {
      for (const target of targets) {
        if (forbiddenLibTargets.some((re) => re.test(target))) {
          violations.push({
            file,
            target,
            rule: 'Domain module (`src/lib/**`) must not statically import UI components, React hooks, or App Router modules.',
          });
        }
      }
    }
  }

  return violations;
}

/**
 * Identifies orphaned modules that have zero consumers and are not legitimate framework entrypoints.
 */
function detectOrphanedModules(graph) {
  const entrypointPatterns = [
    /src\/app\/.*page\.tsx$/,
    /src\/app\/.*layout\.tsx$/,
    /src\/app\/.*route\.ts$/,
    /src\/app\/.*error\.tsx$/,
    /src\/app\/.*loading\.tsx$/,
    /src\/app\/.*not-found\.tsx$/,
    /src\/app\/manifest\.ts$/,
    /src\/app\/robots\.ts$/,
    /src\/app\/sitemap\.ts$/,
    /src\/app\/providers\.tsx$/,
    /src\/app\/globals\.css$/,
    /src\/proxy\.ts$/,
    /src\/instrumentation\.ts$/,
    /src\/components\/motion\/.*\.tsx$/,
  ];

  const orphans = [];
  for (const [file, data] of graph.entries()) {
    if (data.consumedBy.length === 0) {
      const isEntry = entrypointPatterns.some((p) => p.test(file));
      if (!isEntry) {
        orphans.push(file);
      }
    }
  }
  return orphans;
}

function collectScriptFiles(rootDir) {
  const results = [];
  const scriptsRoot = path.join(rootDir, 'scripts');
  if (!fs.existsSync(scriptsRoot)) return results;

  const skippedDirs = new Set(['data', 'node_modules']);
  const walk = (dir) => {
    for (const entry of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => compareCodepoint(a.name, b.name))) {
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || skippedDirs.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (
        entry.isFile() &&
        entry.name.endsWith('.js') &&
        !entry.name.endsWith('.test.js')
      ) {
        const abs = path.join(dir, entry.name);
        results.push({
          abs,
          rel: path.relative(rootDir, abs).replace(/\\/g, '/'),
        });
      }
    }
  };

  walk(scriptsRoot);
  return results.sort((a, b) => compareCodepoint(a.rel, b.rel));
}

function resolveScriptRequirePath(specifier, fromRel, scriptRelSet) {
  if (!specifier || !specifier.startsWith('.')) return null;
  const normalized = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), specifier));
  const candidates = [normalized, `${normalized}.js`, `${normalized}/index.js`];
  for (const cand of candidates) {
    if (scriptRelSet.has(cand)) return cand;
  }
  return null;
}

/**
 * Builds the CommonJS dependency graph and DB `.from()` touchpoints across scripts/*.js.
 */
function analyzeScriptsDependencyGraph(rootDir) {
  const files = collectScriptFiles(rootDir);
  const scriptRelSet = new Set(files.map((f) => f.rel));
  const nodesMap = new Map();
  const parseErrors = [];
  const nonDbFrom = new Set(['Array', 'Buffer', 'Set', 'Object', 'Uint8Array']);

  for (const fileInfo of files) {
    const content = fs.readFileSync(fileInfo.abs, 'utf-8');
    const rawRequires = [];
    const internalRequires = [];
    const externalRequires = [];
    const dataRequires = [];
    const dbTables = [];
    let parseError = null;

    try {
      const ast = parseModuleAstCached(fileInfo.abs, content, {
        sourceType: 'unambiguous',
        allowReturnOutsideFunction: true,
        plugins: ['typescript', 'jsx'],
      });
      traverse(ast, {
        CallExpression({ node }) {
          if (
            node.callee &&
            node.callee.type === 'Identifier' &&
            node.callee.name === 'require' &&
            node.arguments &&
            node.arguments[0] &&
            node.arguments[0].type === 'StringLiteral'
          ) {
            const spec = node.arguments[0].value;
            rawRequires.push(spec);
            if (spec.startsWith('.')) {
              const resolved = resolveScriptRequirePath(spec, fileInfo.rel, scriptRelSet);
              if (resolved) {
                internalRequires.push(resolved);
              } else if (spec.endsWith('.json')) {
                const normalizedJson = path.posix.normalize(
                  path.posix.join(path.posix.dirname(fileInfo.rel), spec)
                );
                if (fs.existsSync(path.join(rootDir, normalizedJson))) {
                  dataRequires.push(normalizedJson);
                }
              }
            } else {
              externalRequires.push(spec);
            }
          }
          if (
            node.callee &&
            node.callee.type === 'MemberExpression' &&
            node.callee.property &&
            node.callee.property.type === 'Identifier' &&
            node.callee.property.name === 'from' &&
            node.arguments &&
            node.arguments[0] &&
            node.arguments[0].type === 'StringLiteral'
          ) {
            const objName =
              node.callee.object && node.callee.object.type === 'Identifier'
                ? node.callee.object.name
                : '';
            if (!nonDbFrom.has(objName) && /^[a-z][a-z0-9_]*$/.test(node.arguments[0].value)) {
              dbTables.push(`public.${node.arguments[0].value}`);
            }
          }
        },
      });
    } catch (err) {
      parseError = err instanceof Error ? err.message : String(err);
      parseErrors.push({ file: fileInfo.rel, error: parseError });
    }

    nodesMap.set(fileInfo.rel, {
      file: fileInfo.rel,
      requires: Array.from(new Set(internalRequires)).sort(),
      externalRequires: Array.from(new Set(externalRequires)).sort(),
      dataRequires: Array.from(new Set(dataRequires)).sort(compareCodepoint),
      consumedBy: [],
      dbTables: Array.from(new Set(dbTables)).sort(),
      parseError,
    });
  }

  for (const [rel, data] of nodesMap.entries()) {
    for (const target of data.requires) {
      const targetNode = nodesMap.get(target);
      if (targetNode && !targetNode.consumedBy.includes(rel)) {
        targetNode.consumedBy.push(rel);
      }
    }
  }
  for (const data of nodesMap.values()) {
    data.consumedBy.sort(compareCodepoint);
  }

  return {
    nodes: Array.from(nodesMap.values()).sort((a, b) => compareCodepoint(a.file, b.file)),
    nodesMap,
    parseErrors,
  };
}

module.exports = {
  getDeterministicTextOrBinaryBytes,
  getAllSourceFiles,
  resolveImportPath,
  parseModuleAstCached,
  clearAstParseCache,
  analyzeDependencyGraph,
  detectCircularDependencies,
  getAstParseErrors,
  detectLayerViolations,
  detectOrphanedModules,
  collectScriptFiles,
  resolveScriptRequirePath,
  analyzeScriptsDependencyGraph,
};
