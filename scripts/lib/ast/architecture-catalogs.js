/**
 * @module scripts/lib/ast/architecture-catalogs
 * @scope Layer-1 AST inventory extractors exporting `extractComponentCatalog`, `extractStoreCatalog`, `extractApiAndHookCatalog`, `extractDomainUtilitiesCatalog`, `extractConfigurationCatalog`, `extractTypeCatalog`, `extractServiceWorkerMetadata`, `extractWorkerCatalog`, `extractTestsFromSourceAst`, `extractTestHarnessCatalog`, `extractTestHarnessAstDependencies`, `extractPublicAssetsCatalog`, `extractDeclaredEnvVarNames`, and `extractEnvironmentDependencyCatalog`.
 * @invariant Accept audited metadata lookup maps (`workerRoleMap`, `roleMap`, `varMetaMap`) as injected arguments so the authoritative map literals remain physically declared in `scripts/lib/ast-parser.js`, sort catalogs deterministically with `compareCodepoint`, and import downward solely from `./dependency-graph` and `../cli-common`.
 * @rationale Separating component/store/route/env catalog extractors from the `ast-parser.js` facade preserves a strict acyclic DAG and keeps generator lookup-map audits intact.
 * @adr ADR-079, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
const { compareCodepoint } = require('../cli-common');
const {
  getDeterministicTextOrBinaryBytes,
  getAllSourceFiles,
  resolveImportPath,
  collectScriptFiles,
  parseModuleAstCached,
} = require('./dependency-graph');

/**
 * Extracts a complete catalog of all UI components in src/components/ with their interface props.
 */
function extractComponentCatalog(graph) {
  const components = [];

  for (const [file, data] of graph.entries()) {
    if (!file.startsWith('src/components/')) continue;

    const parts = file.split('/');
    const category = parts.slice(2, -1).join('/') || 'general';
    const filename = parts[parts.length - 1];
    const componentName = filename.replace(/\.(tsx|ts)$/, '');

    // Skip index or barrel files if any
    if (componentName === 'index') continue;

    let propsInterface = '_Autonomous_';
    let propSignals = 'None (Self-Contained)';

    // Find the most appropriate props interface
    const matchingProps =
      data.exportedProps.find((p) => p.name === `${componentName}Props`) ||
      data.exportedProps[0] ||
      data.exportedInterfaces.find((i) => i.name.endsWith('Props'));

    if (matchingProps) {
      propsInterface = `\`${matchingProps.name}\``;
      propSignals =
        matchingProps.props.length > 0
          ? matchingProps.props.map((p) => `\`${p}\``).join(', ')
          : 'None (Void Props)';
    }

    components.push({
      name: componentName,
      category,
      file,
      propsInterface,
      propSignals,
      consumerCount: data.consumedBy.length,
      importCount: data.imports.length,
    });
  }

  return components.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/**
 * Extracts store architecture details from src/stores/.
 */
function extractStoreCatalog(srcDir) {
  const storesDir = path.join(srcDir, 'stores');
  if (!fs.existsSync(storesDir)) return [];

  const storeFiles = fs
    .readdirSync(storesDir)
    .filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'));

  const stores = [];

  for (const file of storeFiles) {
    const filePath = path.join(storesDir, file);
    const content = fs.readFileSync(filePath, 'utf-8');
    const storeName = file.replace(/\.(ts|tsx)$/, '');

    // Extract storage key if persisted using Babel AST (with regex fallback)
    let storageKey = 'In-Memory (Ephemeral)';
    let extractedViaAst = false;
    try {
      const ast = parseModuleAstCached(filePath, content, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });
      traverse(ast, {
        CallExpression({ node }) {
          if (node.callee && node.callee.type === 'Identifier' && node.callee.name === 'persist') {
            const configArg = node.arguments && node.arguments[1];
            if (configArg && configArg.type === 'ObjectExpression') {
              for (const prop of configArg.properties || []) {
                if (
                  prop.type === 'ObjectProperty' &&
                  prop.key &&
                  ((prop.key.type === 'Identifier' && prop.key.name === 'name') ||
                    (prop.key.type === 'StringLiteral' && prop.key.value === 'name'))
                ) {
                  if (prop.value.type === 'StringLiteral') {
                    storageKey = `\`${prop.value.value}\` (localStorage)`;
                    extractedViaAst = true;
                  } else if (
                    prop.value.type === 'MemberExpression' &&
                    prop.value.object &&
                    prop.value.object.type === 'Identifier' &&
                    prop.value.object.name === 'STORAGE_KEYS' &&
                    prop.value.property &&
                    prop.value.property.type === 'Identifier'
                  ) {
                    storageKey = `\`STORAGE_KEYS.${prop.value.property.name}\` (localStorage)`;
                    extractedViaAst = true;
                  }
                }
              }
            }
          }
        },
      });
    } catch (_err) {
      // Fall back to regex inspection below
    }

    if (!extractedViaAst) {
      const storageKeyMatch = content.match(/name:\s*['"]([^'"]+)['"]/);
      if (storageKeyMatch) {
        storageKey = `\`${storageKeyMatch[1]}\` (localStorage)`;
      } else if (content.includes('STORAGE_KEYS.')) {
        const constMatch = content.match(/STORAGE_KEYS\.([A-Z_]+)/);
        if (constMatch) {
          storageKey = `\`STORAGE_KEYS.${constMatch[1]}\` (localStorage)`;
        }
      }
    }

    stores.push({
      name: storeName,
      file: `src/stores/${file}`,
      storageKey,
      content,
    });
  }

  return stores.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Extracts API/server routes, App Router entrypoints, and custom hooks across the application.
 */
function extractApiAndHookCatalog(srcDir) {
  const appDir = path.join(srcDir, 'app');
  const routes = [];
  const appPages = [];

  function scanApp(dir, routePath = '') {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const nextRoutePath = /^\([^)]+\)$/.test(entry.name)
          ? routePath
          : `${routePath}/${entry.name}`;
        scanApp(full, nextRoutePath);
      } else if (entry.name === 'route.ts' || entry.name === 'route.js') {
        const content = fs.readFileSync(full, 'utf-8');
        const httpMethods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'];
        const methods = httpMethods.filter((method) =>
          new RegExp(
            `export\\s+(?:async\\s+function\\s+${method}\\b|const\\s+${method}\\s*=)`
          ).test(content)
        );

        routes.push({
          path: routePath || '/',
          file: path.relative(path.resolve(srcDir, '..'), full).replace(/\\/g, '/'),
          methods: methods.length > 0 ? methods.join(', ') : 'GET',
        });
      } else if (
        entry.name === 'page.tsx' ||
        entry.name === 'layout.tsx' ||
        entry.name === 'providers.tsx' ||
        entry.name === 'globals.css' ||
        entry.name === 'error.tsx' ||
        entry.name === 'global-error.tsx' ||
        entry.name === 'global-not-found.tsx' ||
        entry.name === 'loading.tsx' ||
        entry.name === 'not-found.tsx' ||
        entry.name === 'manifest.ts' ||
        entry.name === 'robots.ts' ||
        entry.name === 'sitemap.ts'
      ) {
        const fileRel = path.relative(path.resolve(srcDir, '..'), full).replace(/\\/g, '/');
        const content = fs.readFileSync(full, 'utf-8');
        const isClient = content.includes("'use client'") || content.includes('"use client"');
        let routeUri = routePath || '/';
        let kind = 'App Page';
        let rendering = isClient ? 'Client Interactive (`"use client"`)' : 'React Server Component (SSR / Static)';
        if (entry.name === 'layout.tsx') {
          if (fileRel === 'src/app/(app)/layout.tsx') {
            kind = 'Root Layout (Dynamic App Shell)';
          } else if (fileRel === 'src/app/(public)/layout.tsx') {
            kind = 'Root Layout (Public ISR Shell)';
          } else {
            kind = routeUri === '/' ? 'Root Layout' : 'Route Layout & SSR Metadata';
          }
        } else if (entry.name === 'providers.tsx') {
          routeUri = '/ (Root Provider)';
          kind = 'Root Client Provider & Auth/Sync Orchestrator';
        } else if (entry.name === 'globals.css') {
          routeUri = '/ (Global CSS)';
          kind = 'Tailwind CSS v4 Oxide Theme & 3D Book Surface Stylesheet';
          rendering = 'PostCSS / Tailwind CSS v4 Oxide Bundle';
        } else if (entry.name === 'error.tsx' || entry.name === 'global-error.tsx') {
          kind = 'App Error Boundary';
        } else if (entry.name === 'loading.tsx') {
          kind = 'App Streaming & Delayed In-Content Loading Boundary';
        } else if (entry.name === 'global-not-found.tsx') {
          routeUri = '/* (Unmatched 404)';
          kind = 'Global 404 Boundary';
        } else if (entry.name === 'not-found.tsx') {
          kind = 'App 404 Boundary';
        } else if (entry.name === 'manifest.ts') {
          routeUri = '/manifest.webmanifest';
          kind = 'PWA Metadata Route';
        } else if (entry.name === 'robots.ts') {
          routeUri = '/robots.txt';
          kind = 'SEO Metadata Route';
        } else if (entry.name === 'sitemap.ts') {
          routeUri = '/sitemap.xml';
          kind = 'SEO Metadata Route';
        }

        appPages.push({
          route: routeUri,
          kind,
          rendering,
          file: fileRel,
        });
      }
    }
  }

  scanApp(appDir);

  const hooksDir = path.join(srcDir, 'hooks');
  const hooks = [];

  function scanHooks(dir) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanHooks(full);
      } else if (
        (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.test.tsx') &&
        entry.name.startsWith('use')
      ) {
        hooks.push({
          name: entry.name.replace(/\.(ts|tsx)$/, ''),
          file: path.relative(path.resolve(srcDir, '..'), full).replace(/\\/g, '/'),
          category: path.basename(dir),
        });
      }
    }
  }

  scanHooks(hooksDir);

  return {
    routes: routes.sort((a, b) => a.path.localeCompare(b.path)),
    appPages: appPages.sort((a, b) => a.file.localeCompare(b.file)),
    hooks: hooks.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
  };
}

/**
 * Extracts domain utilities and computational engines from src/lib/ and route-co-located server utilities in src/app/.
 */
function extractDomainUtilitiesCatalog(srcDir) {
  const libDir = path.join(srcDir, 'lib');
  const appDir = path.join(srcDir, 'app');
  const utilities = [];

  function parseFileExports(full) {
    const content = fs.readFileSync(full, 'utf-8');
    const exportedItems = [];

    try {
      const ast = parseModuleAstCached(full, content, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });

      traverse(ast, {
        ExportNamedDeclaration({ node }) {
          if (node.declaration) {
            if (node.declaration.declarations) {
              for (const dec of node.declaration.declarations) {
                if (dec.id && dec.id.name) exportedItems.push(dec.id.name);
              }
            } else if (node.declaration.id && node.declaration.id.name) {
              exportedItems.push(node.declaration.id.name);
            }
          }
          if (node.specifiers) {
            for (const spec of node.specifiers) {
              if (spec.exported && spec.exported.name) exportedItems.push(spec.exported.name);
            }
          }
        },
        ExportDefaultDeclaration({ node }) {
          if (node.declaration && node.declaration.id && node.declaration.id.name) {
            exportedItems.push(node.declaration.id.name);
          } else {
            exportedItems.push('default');
          }
        },
        ExportAllDeclaration({ node }) {
          if (node.source && node.source.value) {
            exportedItems.push(`* (${node.source.value})`);
          }
        },
      });
    } catch (_err) {
      const exportRegex = /export\s+(?:async\s+)?(?:function|const|class|type|interface)\s+([A-Za-z0-9_]+)/g;
      let match;
      while ((match = exportRegex.exec(content)) !== null) {
        exportedItems.push(match[1]);
      }
      const starRegex = /export\s+\*\s+from\s+['"]([^'"]+)['"]/g;
      while ((match = starRegex.exec(content)) !== null) {
        exportedItems.push(`* (${match[1]})`);
      }
    }

    return Array.from(new Set(exportedItems));
  }

  function scanLib(dir, relPath = 'src/lib') {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__' && entry.name !== 'mocks' && entry.name !== 'test') {
          scanLib(full, `${relPath}/${entry.name}`);
        }
      } else if (
        (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.test.tsx') &&
        !entry.name.endsWith('.d.ts')
      ) {
        const fileRel = `${relPath}/${entry.name}`;
        const utilityName = entry.name.replace(/\.(ts|tsx)$/, '');
        const subfolder = path.basename(dir) === 'lib' ? 'Core Domain' : path.basename(dir);

        utilities.push({
          name: utilityName,
          filename: entry.name,
          file: fileRel,
          subsystem: subfolder.charAt(0).toUpperCase() + subfolder.slice(1),
          exports: parseFileExports(full),
        });
      }
    }
  }

  function scanAppUtilities(dir, relPath = 'src/app') {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const reservedAppFiles = new Set(['route.ts', 'route.js', 'page.tsx', 'layout.tsx', 'manifest.ts', 'robots.ts', 'sitemap.ts']);
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanAppUtilities(full, `${relPath}/${entry.name}`);
      } else if (
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.d.ts') &&
        !reservedAppFiles.has(entry.name)
      ) {
        const fileRel = `${relPath}/${entry.name}`;
        const utilityName = entry.name.replace(/\.ts$/, '');
        const subsystem = fileRel.includes('src/app/api/') ? 'Edge Route Engine' : 'SSR Route Engine';

        utilities.push({
          name: utilityName,
          filename: entry.name,
          file: fileRel,
          subsystem,
          exports: parseFileExports(full),
        });
      }
    }
  }

  scanLib(libDir);
  scanAppUtilities(appDir);
  return utilities.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Extracts configuration fixtures, tokens, and routing constants from src/config/.
 */
function extractConfigurationCatalog(srcDir) {
  const configDir = path.join(srcDir, 'config');
  if (!fs.existsSync(configDir)) return [];

  const files = fs
    .readdirSync(configDir)
    .filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'));

  const configs = [];

  for (const file of files) {
    const full = path.join(configDir, file);
    const content = fs.readFileSync(full, 'utf-8');
    const exportedConstants = [];
    const exportedFunctions = [];
    const exportedTypes = [];

    try {
      const ast = parseModuleAstCached(full, content, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });

      traverse(ast, {
        ExportNamedDeclaration({ node }) {
          if (node.declaration) {
            if (node.declaration.declarations) {
              for (const dec of node.declaration.declarations) {
                if (dec.id && dec.id.name) {
                  let extra = '';
                  if (dec.init && dec.init.type === 'ArrayExpression') {
                    extra = ` (${dec.init.elements.length} items)`;
                  }
                  exportedConstants.push(`${dec.id.name}${extra}`);
                }
              }
            } else if (node.declaration.type === 'FunctionDeclaration' && node.declaration.id) {
              exportedFunctions.push(node.declaration.id.name);
            } else if (
              (node.declaration.type === 'TSInterfaceDeclaration' ||
                node.declaration.type === 'TSTypeAliasDeclaration') &&
              node.declaration.id
            ) {
              exportedTypes.push(node.declaration.id.name);
            }
          }
          if (node.specifiers) {
            for (const spec of node.specifiers) {
              if (spec.exported && spec.exported.name) {
                exportedConstants.push(spec.exported.name);
              }
            }
          }
        },
      });
    } catch (_err) {
      const constMatches = content.matchAll(/export\s+const\s+([A-Za-z0-9_]+)/g);
      for (const m of constMatches) exportedConstants.push(m[1]);
      const fnMatches = content.matchAll(/export\s+function\s+([A-Za-z0-9_]+)/g);
      for (const m of fnMatches) exportedFunctions.push(m[1]);
    }

    const configName = file.replace(/\.(ts|tsx)$/, '');
    configs.push({
      name: configName,
      file: `src/config/${file}`,
      constants: Array.from(new Set(exportedConstants)),
      functions: Array.from(new Set(exportedFunctions)),
      types: Array.from(new Set(exportedTypes)),
    });
  }

  return configs.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Extracts canonical domain type contracts and database row models from src/types/.
 */
function extractTypeCatalog(srcDir) {
  const typesDir = path.join(srcDir, 'types');
  if (!fs.existsSync(typesDir)) return [];

  const files = fs
    .readdirSync(typesDir)
    .filter((f) => (f.endsWith('.ts') || f.endsWith('.d.ts')) && !f.endsWith('.test.ts'));

  const typeModules = [];

  for (const file of files) {
    const full = path.join(typesDir, file);
    const content = fs.readFileSync(full, 'utf-8');
    const interfaces = [];
    const typeAliases = [];

    try {
      const ast = parseModuleAstCached(full, content, {
        sourceType: 'module',
        plugins: ['typescript'],
      });

      traverse(ast, {
        ExportNamedDeclaration({ node }) {
          if (node.declaration) {
            if (node.declaration.type === 'TSInterfaceDeclaration' && node.declaration.id) {
              interfaces.push(node.declaration.id.name);
            } else if (node.declaration.type === 'TSTypeAliasDeclaration' && node.declaration.id) {
              typeAliases.push(node.declaration.id.name);
            }
          }
        },
      });
    } catch (_err) {
      const ifaceMatches = content.matchAll(/export\s+interface\s+([A-Za-z0-9_]+)/g);
      for (const m of ifaceMatches) interfaces.push(m[1]);
      const typeMatches = content.matchAll(/export\s+type\s+([A-Za-z0-9_]+)/g);
      for (const m of typeMatches) typeAliases.push(m[1]);
    }

    typeModules.push({
      name: file.replace(/\.(ts|d\.ts)$/, ''),
      file: `src/types/${file}`,
      interfaces: Array.from(new Set(interfaces)),
      typeAliases: Array.from(new Set(typeAliases)),
    });
  }

  return typeModules.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Programmatically extracts the live Service Worker CACHE_NAME and version tag from public/sw.js.
 */
function extractServiceWorkerMetadata(rootDir) {
  const swPath = path.join(rootDir, 'public', 'sw.js');
  let cacheName = 'bookarium-app-shell-v12';
  let versionLabel = 'v12';

  if (fs.existsSync(swPath)) {
    const content = fs.readFileSync(swPath, 'utf-8');
    const match = content.match(/const\s+CACHE_NAME\s*=\s*['"]([^'"]+)['"]/);
    if (match && match[1]) {
      cacheName = match[1];
      const verMatch = cacheName.match(/-(v\d+)$/i);
      if (verMatch && verMatch[1]) {
        versionLabel = verMatch[1];
      }
    }
  }

  return { cacheName, versionLabel };
}

/**
 * Extracts Web Worker and PWA Service Worker architecture modules from src/workers/ and public/.
 */
function extractWorkerCatalog(srcDir, workerRoleMap = {}) {
  const workersDir = path.join(srcDir, 'workers');
  const workers = [];

  if (fs.existsSync(workersDir)) {
    const files = fs
      .readdirSync(workersDir)
      .filter((f) => (f.endsWith('.ts') || f.endsWith('.js')) && !f.endsWith('.test.ts') && !f.endsWith('.test.js'));

    for (const file of files) {
      const workerName = file.replace(/\.(ts|js)$/, '');
      workers.push({
        name: workerName,
        file: `src/workers/${file}`,
        role: workerRoleMap[workerName] || 'Background Web Worker script.',
      });
    }
  }

  const rootDir = path.resolve(srcDir, '..');
  const swPath = path.join(rootDir, 'public', 'sw.js');
  if (fs.existsSync(swPath)) {
    const swMeta = extractServiceWorkerMetadata(rootDir);
    workers.push({
      name: 'sw',
      file: 'public/sw.js',
      role: `Progressive Web App (PWA) Service Worker (\`${swMeta.cacheName}\`) providing lean App Shell precaching (\`/\`), lazy \`/read/*\` shell warmups (removing eager \`/account\` and \`/read/1342\` install precaches), bounded same-origin \`CACHE_URLS\` sanitization (\`<= 100\`, excluding \`/auth/\`, \`/api/\`, \`/covers/\`, and \`/og/\`), HTML-embedded \`/_next/static/\` chunk extraction, \`_rsc\` Flight isolation, cross-origin pass-through, and \`/read/*\` navigation fallback for 100% offline reading.`,
    });
  }

  return workers;
}

/**
 * Extracts Vitest / RTL test case titles from a test file via Babel AST
 * (preserving embedded quotes cleanly without regex quote clipping).
 */
function extractTestsFromSourceAst(content, filePath = '<inline-test>') {
  const titles = [];
  const testCallNames = new Set(['it', 'test']);
  const testModifiers = new Set(['only', 'skip']);

  try {
    const ast = parseModuleAstCached(filePath, content, {
      sourceType: 'module',
      plugins: ['typescript', 'jsx'],
    });
    traverse(ast, {
      CallExpression({ node }) {
        const callee = node.callee;
        let isTestCall = false;
        let repeatCount = 1;
        if (callee && callee.type === 'Identifier' && testCallNames.has(callee.name)) {
          isTestCall = true;
        } else if (
          callee &&
          callee.type === 'MemberExpression' &&
          callee.object &&
          callee.object.type === 'Identifier' &&
          testCallNames.has(callee.object.name) &&
          callee.property &&
          callee.property.type === 'Identifier' &&
          testModifiers.has(callee.property.name)
        ) {
          isTestCall = true;
        } else if (
          callee &&
          callee.type === 'CallExpression' &&
          callee.callee &&
          callee.callee.type === 'MemberExpression' &&
          callee.callee.property &&
          callee.callee.property.type === 'Identifier' &&
          callee.callee.property.name === 'each'
        ) {
          const eachTarget = callee.callee.object;
          if (eachTarget && eachTarget.type === 'Identifier' && testCallNames.has(eachTarget.name)) {
            isTestCall = true;
          } else if (
            eachTarget &&
            eachTarget.type === 'MemberExpression' &&
            eachTarget.object &&
            eachTarget.object.type === 'Identifier' &&
            testCallNames.has(eachTarget.object.name) &&
            eachTarget.property &&
            eachTarget.property.type === 'Identifier' &&
            testModifiers.has(eachTarget.property.name)
          ) {
            isTestCall = true;
          }
          if (
            isTestCall &&
            Array.isArray(callee.arguments) &&
            callee.arguments[0] &&
            callee.arguments[0].type === 'ArrayExpression' &&
            Array.isArray(callee.arguments[0].elements) &&
            callee.arguments[0].elements.length > 0
          ) {
            repeatCount = callee.arguments[0].elements.length;
          }
        }
        if (!isTestCall) return;

        const firstArg = node.arguments && node.arguments[0];
        if (!firstArg) return;
        let extractedTitle = null;
        if (firstArg.type === 'StringLiteral' && firstArg.value) {
          extractedTitle = firstArg.value;
        } else if (firstArg.type === 'TemplateLiteral' && Array.isArray(firstArg.quasis)) {
          const rawTitle = firstArg.quasis.map((q) => q.value && q.value.raw).join('${...}');
          if (rawTitle) extractedTitle = rawTitle;
        }
        if (extractedTitle) {
          for (let r = 0; r < repeatCount; r++) {
            titles.push(extractedTitle);
          }
        }
      },
    });
    return titles;
  } catch (_err) {
    const matches = [...content.matchAll(/(?:it|test)(?:\.skip|\.only)?\s*\(\s*(['"`])([\s\S]*?)\1/g)];
    return matches.map((m) => m[2]);
  }
}

function extractTestHarnessCatalog(srcDir, rootDir, options = {}) {
  const { includeLayerBreakdown = true } = options;
  const harnessModules = [];

  const testSuites = [];
  function scanTests(dir) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.next' && entry.name !== 'coverage') {
          scanTests(full);
        }
      } else if (entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.tsx')) {
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        testSuites.push(rel);
      }
    }
  }

  scanTests(srcDir);
  scanTests(path.join(rootDir, 'scripts'));

  // Derive live node vs. jsdom suite counts directly from vitest.config.mts when present
  const vitestCfgPath = path.join(rootDir, 'vitest.config.mts');
  const vitestCfgSource = fs.existsSync(vitestCfgPath) ? fs.readFileSync(vitestCfgPath, 'utf-8') : '';
  const parseSuiteList = (varName, prefix) => {
    const match = vitestCfgSource.match(new RegExp(`const\\s+${varName}\\s*=\\s*\\[([\\s\\S]*?)\\];`));
    if (!match) return new Set();
    return new Set([...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => `${prefix}${m[1]}.test.ts`));
  };
  const pureNodeLibs = parseSuiteList('PURE_NODE_LIB_SUITES', 'src/lib/');
  const pureNodeConfigs = parseSuiteList('PURE_NODE_CONFIG_SUITES', 'src/config/');
  const pureNodeCatalogs = parseSuiteList('PURE_NODE_CATALOG_SUITES', 'src/lib/catalog/');
  const isNodeSuite = (rel) =>
    (rel.startsWith('scripts/') && rel.endsWith('.test.ts')) ||
    (rel.startsWith('src/app/api/') && rel.endsWith('.test.ts')) ||
    (rel.startsWith('src/app/auth/callback/') && rel.endsWith('.test.ts')) ||
    (rel.startsWith('src/app/covers/') && rel.endsWith('.test.ts')) ||
    (rel.startsWith('src/app/og/') && rel.endsWith('.test.ts')) ||
    /^src\/app\/(?:manifest|robots|sitemap)\.test\.ts$/.test(rel) ||
    rel === 'src/app/(app)/auth/verify/layout.test.tsx' ||
    rel === 'src/app/(app)/read/[id]/reader-layout-utils.test.ts' ||
    rel === 'src/app/(app)/u/[username]/profile-layout-utils.test.ts' ||
    rel === 'src/components/accolades/accolade-icons.test.ts' ||
    rel === 'src/components/motion/motion-config.test.ts' ||
    pureNodeConfigs.has(rel) ||
    rel === 'src/instrumentation.test.ts' ||
    (rel.startsWith('src/lib/adapters/') && rel.endsWith('.test.ts')) ||
    pureNodeCatalogs.has(rel) ||
    rel === 'src/lib/epub/epub-pagination.test.ts' ||
    (rel.startsWith('src/lib/gutenberg/') && rel.endsWith('.test.ts')) ||
    (rel.startsWith('src/lib/supabase/') && rel.endsWith('.test.ts')) ||
    pureNodeLibs.has(rel) ||
    rel === 'src/mocks/handlers.test.ts' ||
    rel === 'src/proxy.test.ts' ||
    rel === 'src/test/service-worker.test.ts' ||
    rel === 'src/workers/gutenberg.worker.test.ts';
  const nodeSuites = testSuites.filter(isNodeSuite).length;
  const jsdomSuites = testSuites.length - nodeSuites;

  const candidates = [
    {
      name: 'setup',
      file: 'src/test/setup.ts',
      layer: 'JSDOM & Browser API Test Bootstrap',
      role: `Project-scoped \`jsdom\` 31 Vitest bootstrap (\`${jsdomSuites}\` DOM/React suites) configuring \`@testing-library/jest-dom/vitest\`, fail-closed MSW v3 server lifecycle (\`onUnhandledFrame: handleUnhandledMswFrame\`, \`resetHandlers\`, \`close\`), lifecycle \`pendingDynamicImports\` draining (\`beforeAll\`/\`afterEach\`/\`afterAll\`), pure synchronous zero-\`any\` \`framer-motion\` stub, per-test timer/global/env/storage teardown (\`useRealTimers\`, \`unstubAllGlobals\`, \`unstubAllEnvs\`, \`localStorage.clear\`, \`sessionStorage.clear\`), and JSDOM polyfills (\`matchMedia\`, \`ResizeObserver\`, \`IntersectionObserver\`, \`scrollTo\`, \`AnimationEvent\`, \`SpeechSynthesis\`, \`IndexedDB\`).`,
    },
    {
      name: 'setup-node',
      file: 'src/test/setup-node.ts',
      layer: 'Pure-Node & MSW Test Bootstrap',
      role: `Project-scoped pure-\`node\` Vitest bootstrap (\`${nodeSuites}\` domain/API/CLI suites) wiring fail-closed MSW v3 \`setupServer\` interception alongside zero-DOM \`afterEach\` resets (\`resetHandlers\`, \`clearAllMocks\`, \`useRealTimers\`, \`unstubAllGlobals\`, \`unstubAllEnvs\`).`,
    },
    {
      name: 'factories',
      file: 'src/test/factories.ts',
      layer: 'Typed Zero-Any Test Fixture Factories',
      role: 'Strictly-typed (`0` `any`) domain fixture factories (`createTestBook`, `createTestUser`, `createTestProfile`, `createTestCircle`, `createTestSymposium`, `createTestAnnotation`, `createTestOfflineBookRecord`) deriving canonical R2 `buildR2BookFormats` URLs for deterministic test setup.',
    },
    {
      name: 'handlers',
      file: 'src/mocks/handlers.ts',
      layer: 'MSW v3 HTTP Interception Handlers',
      role: 'Canonical Mock Service Worker v3 HTTP request handlers, fail-closed `handleUnhandledMswFrame` / `assertUnhandledMswFrameAllowed` & `handleUnhandledMswRequest` guards (blocking unmocked external/PG/Supabase HTTP & WebSocket URLs and same-origin `/api/*` calls), hosted `*.supabase.co` & local `:54321` `(rest|auth|storage|realtime|functions|graphql)/v1` 503 catch-alls, and `mockBooks` fixtures (`buildR2BookFormats`) intercepting `/api/books`, `/api/books/taxonomies`, `/api/books/content`, and `/api/books/translations` for zero-network deterministic testing.',
    },
    {
      name: 'server',
      file: 'src/mocks/server.ts',
      layer: 'MSW v3 Node Server Instance',
      role: 'Node.js `setupServer(...handlers)` singleton providing hermetic request interception across all unit and integration test suites.',
    },
    {
      name: 'vitest.config.mts',
      file: 'vitest.config.mts',
      layer: 'Vitest Runner & Tiered V8 Coverage Gate (96/96/93/86)',
      role: `Dual-project Vitest 5 runner (\`node\` \`${nodeSuites}\` suites via \`src/test/setup-node.ts\` using explicit \`PURE_NODE_CONFIG_SUITES\`/\`PURE_NODE_CATALOG_SUITES\`/\`PURE_NODE_LIB_SUITES\` + \`jsdom\` 31 \`${jsdomSuites}\` suites via \`src/test/setup.ts\` over one shared Vite server, environment-aware \`maxWorkers: 4\` in CI / \`<= 8\` locally, \`@\` path alias) enforcing the hard tiered V8 coverage floor (\`lines: 96%\`, \`statements: 96%\`, \`functions: 93%\`, \`branches: 86%\`) while excluding non-executable type contracts and barrels.`,
    },
  ];

  for (const c of candidates) {
    const full = path.join(rootDir, c.file);
    if (fs.existsSync(full)) {
      harnessModules.push(c);
    }
  }

  const srcSuiteCount = testSuites.filter((f) => f.startsWith('src/')).length;
  const scriptSuites = testSuites.filter((f) => f.startsWith('scripts/'));

  const layerDefs = [
    {
      id: 'app',
      layer: 'App Router Pages, Layouts & API Routes',
      scope: '`src/app/**/*.test.{ts,tsx}`',
      match: (f) => f.startsWith('src/app/'),
      strategy: 'NextRequest/NextResponse edge route verification, fail-closed R2/DB outage testing, SSR metadata, and full-page user journeys.',
    },
    {
      id: 'components',
      layer: 'React 19 UI & Presentation Components',
      scope: '`src/components/**/*.test.{ts,tsx}`',
      match: (f) => f.startsWith('src/components/'),
      strategy: '`@testing-library/react` + `userEvent` accessible role assertions (`getByRole`), WCAG 2.2 focus trapping, confirmation modals, and viewport interaction parity.',
    },
    {
      id: 'stores',
      layer: 'Zustand Persistent State Stores',
      scope: '`src/stores/*.test.ts`',
      match: (f) => f.startsWith('src/stores/'),
      strategy: 'Local storage hydration, optimistic outbox mutations, tombstone filtering, LWW conflict resolution, per-user in-flight coalescing (`coalesceInFlightByUser`), pre-sync active JWT session verification (`verifyActiveCloudSession`), batched multi-book `reading_progress` upserts, and local user/preference store & session teardown (preserving `useJurisdictionStore`).',
    },
    {
      id: 'hooks',
      layer: 'Custom Hooks & TanStack Queries',
      scope: '`src/hooks/**/*.test.{ts,tsx}`',
      match: (f) => f.startsWith('src/hooks/'),
      strategy: '`renderHook` with `QueryClientProvider` + MSW v3 network interception, IndexedDB offline-first reads, Web Speech TTS, and reading ledger hydration.',
    },
    {
      id: 'lib',
      layer: 'Domain Engines, Security Primitives & Gutenberg AST',
      scope: '`src/lib/**/*.test.ts`',
      match: (f) => f.startsWith('src/lib/'),
      strategy: 'Pure computational & security verification (multi-jurisdictional copyright, R2 SigV4 endpoint & SSRF guards, open-redirect sanitizer, rate limiter, Gutenberg AST segmentation/reflow/pagination, interval annotator).',
    },
    {
      id: 'config',
      layer: 'Configuration, Anthologies & Design Tokens',
      scope: '`src/config/*.test.ts`',
      match: (f) => f.startsWith('src/config/'),
      strategy: 'Schema integrity, curated 27-masterwork anthology lifespan validation, 12-hour sliding-cache hero/editorial boundary guards (`FEATURED_HERO_ID_SET`, `toFallbackHeroWithRawBook`), and theme/accolade token invariants.',
    },
    {
      id: 'worker_proxy',
      layer: 'Background Web Worker, Edge Proxy & Instrumentation',
      scope: '`src/workers/*.test.ts`, `src/proxy.test.ts` & `src/instrumentation.test.ts`',
      match: (f) => f.startsWith('src/workers/') || f === 'src/proxy.test.ts' || f === 'src/instrumentation.test.ts',
      strategy: 'Off-thread Web Worker message lifecycle (`GutenbergWorkerInput` -> `GutenbergWorkerOutput`), Edge Geo-IP / cookie / Supabase session refresh proxy tests, and Next.js 16 sanitized `onRequestError` instrumentation tests.',
    },
    {
      id: 'mocks',
      layer: 'Hermetic Network Mocks & Test Interception',
      scope: '`src/mocks/*.test.ts`',
      match: (f) => f.startsWith('src/mocks/'),
      strategy: 'Fail-closed MSW v3 frame/request handler unit contracts (`handleUnhandledMswFrame`, `assertUnhandledMswFrameAllowed`, `handleUnhandledMswRequest`), internal route fixtures, and Supabase 503 safety-net verification (`src/mocks/handlers.test.ts`).',
    },
    {
      id: 'service_worker',
      layer: 'Service Worker Runtime Verification',
      scope: '`src/test/*.test.ts`',
      match: (f) => f.startsWith('src/test/'),
      strategy: 'Hermetic `node:vm` execution of live `public/sw.js` verifying `install`, `activate`, `message` (`CACHE_URLS`), and `fetch` cache-isolation boundaries.',
    },
    {
      id: 'scripts',
      layer: 'CLI Data Ingestion Pipelines & AST Security Rules',
      scope: '`scripts/**/*.test.ts`',
      match: (f) => f.startsWith('scripts/'),
      strategy: 'Hermetic `pg_catalog.csv.gz` & `rdf-files.tar.bz2` official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary with `rsync` failover (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` `::gutenberg-epub/feeds/`, `--list-only --no-motd` server `mtime` freshness check + `--rsync-host` pinning, `--progress` telemetry, `< 64 KB/s` throttle abort, `<dcterms:rights>` extraction & HTML outage rejection), RFC 4180 CSV parsing, in-RAM `gutenberg-catalog-cache.json.gz` snapshot diffing, Cloudflare R2 `ListObjectsV2` / targeted `rsync`-only `--files-from` (`ftp.ibiblio.org` ↔ `aleph.gutenberg.org`) delta asset sync (`_meta/r2-sync-state.json.gz`, copyright/withdrawn pruning, bounded `$GITHUB_STEP_SUMMARY` tables), shared zero-dependency CLI common utilities (`cli-common.test.ts`), R2 SigV4 (`r2-sigv4.test.ts`), & Project Gutenberg `rsync` (`gutenberg-rsync.test.ts`) helpers, TTY/CI-aware CLI progress telemetry (`cli-progress.test.ts`), & read-only `.txt.gz` integrity scanning (`scan-r2-content.test.ts`), `quote-diff.json` hand-off, strict Cloudflare R2-only featured quotes extraction, Wikidata SPARQL FRBR translation clustering, Babel AST / SQL contract & layer-boundary checks (`ast-parser.test.ts`), Mermaid validator (`mermaid-validator.test.ts`), SQL/YAML schema parser (`schema-workflow-parser.test.ts`), stateless SAST validator checks (`sast-validators.test.ts`), and 9-rule ESLint AST & request-taint security verification (`bookarium-security.test.ts`, `security-taint-helpers.test.ts`).',
    },
  ];

  let layerBreakdown = [];
  if (includeLayerBreakdown) {
    let resultsMtimeMs = 0;
    const liveSuiteCounts = new Map();
    const testResultsPath = path.join(rootDir, 'coverage', 'test-results.json');
    if (fs.existsSync(testResultsPath)) {
      try {
        resultsMtimeMs = fs.statSync(testResultsPath).mtimeMs;
        const parsedResults = JSON.parse(fs.readFileSync(testResultsPath, 'utf-8'));
        for (const tr of parsedResults?.testResults || []) {
          if (!tr?.name || !Array.isArray(tr.assertionResults)) continue;
          const relName = path.relative(rootDir, tr.name).replace(/\\/g, '/');
          liveSuiteCounts.set(relName, tr.assertionResults.length);
        }
      } catch {
        liveSuiteCounts.clear();
      }
    }

    layerBreakdown = layerDefs.map((def) => {
      const matchedFiles = testSuites.filter(def.match);
      let testCount = 0;
      for (const rel of matchedFiles) {
        const fullPath = path.join(rootDir, rel);
        const liveCount = liveSuiteCounts.get(rel);
        if (
          typeof liveCount === 'number' &&
          liveCount > 0 &&
          resultsMtimeMs >= fs.statSync(fullPath).mtimeMs
        ) {
          testCount += liveCount;
          continue;
        }
        const content = fs.readFileSync(fullPath, 'utf-8');
        testCount += extractTestsFromSourceAst(content).length;
      }
      return {
        layer: def.layer,
        scope: def.scope,
        suites: matchedFiles.length,
        tests: testCount,
        strategy: def.strategy,
      };
    });
  }

  return {
    harnessModules,
    totalSuites: testSuites.length,
    nodeSuites,
    jsdomSuites,
    srcSuiteCount,
    scriptSuites,
    testSuites,
    layerBreakdown,
  };
}

/**
 * Extracts AST upstream imports and downstream consumers for non-runtime test harness modules
 * (`src/mocks/handlers.ts`, `src/mocks/server.ts`, `src/test/setup.ts`) without mutating
 * the main `src/` runtime graph used for orphan and cycle checks.
 */
function extractTestHarnessAstDependencies(rootDir, graph) {
  const harnessPaths = [
    ['src', 'mocks', 'handlers.ts'],
    ['src', 'mocks', 'server.ts'],
    ['src', 'test', 'setup.ts'],
    ['src', 'test', 'setup-node.ts'],
    ['src', 'test', 'factories.ts'],
  ];

  const harnessRelPaths = harnessPaths.map((segments) => segments.join('/'));
  const combinedFileSet = new Set([...graph.keys(), ...harnessRelPaths]);
  const harnessNodes = new Map();

  for (const segments of harnessPaths) {
    const fileRel = segments.join('/');
    const absPath = path.join(rootDir, ...segments);
    if (!fs.existsSync(absPath)) continue;

    const content = fs.readFileSync(absPath, 'utf-8');
    const internalImports = [];

    try {
      const ast = parseModuleAstCached(absPath, content, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });
      traverse(ast, {
        ImportDeclaration({ node }) {
          const importSource = node.source.value;
          if (importSource.startsWith('@/') || importSource.startsWith('.')) {
            internalImports.push(importSource);
          }
        },
        ExportNamedDeclaration({ node }) {
          if (node.source && node.source.value) {
            const importSource = node.source.value;
            if (importSource.startsWith('@/') || importSource.startsWith('.')) {
              internalImports.push(importSource);
            }
          }
        },
      });
    } catch (_err) {
      // Fallback: ignore parse failure on non-runtime harness helper
    }

    harnessNodes.set(fileRel, {
      file: fileRel,
      imports: Array.from(new Set(internalImports)),
      consumedBy: [],
    });
  }

  for (const [fileRel, nodeData] of harnessNodes.entries()) {
    const normalizedImports = [];
    for (const imp of nodeData.imports) {
      const resolved = resolveImportPath(imp, fileRel, combinedFileSet);
      if (resolved) {
        normalizedImports.push(resolved.replace(/^src\//, ''));
        if (harnessNodes.has(resolved)) {
          const target = harnessNodes.get(resolved);
          if (!target.consumedBy.includes(fileRel)) {
            target.consumedBy.push(fileRel);
          }
        }
      } else {
        normalizedImports.push(imp);
      }
    }
    nodeData.imports = Array.from(new Set(normalizedImports));
  }

  for (const [runtimeFile, runtimeData] of graph.entries()) {
    for (const imp of runtimeData.imports || []) {
      const resolved = resolveImportPath(imp, runtimeFile, combinedFileSet);
      if (resolved && harnessNodes.has(resolved)) {
        const target = harnessNodes.get(resolved);
        if (!target.consumedBy.includes(runtimeFile)) {
          target.consumedBy.push(runtimeFile);
        }
      }
    }
  }

  return Array.from(harnessNodes.values());
}

/**
 * Extracts static and PWA asset files from public/ and Next.js App Router file-based metadata icons in src/app/.
 */
function extractPublicAssetsCatalog(rootDir, roleMap = {}) {
  const publicDir = path.join(rootDir, 'public');
  if (!fs.existsSync(publicDir)) return [];

  const assets = [];

  function scanPublic(dir) {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => compareCodepoint(a.name, b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanPublic(full);
      } else {
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        const sizeBytes = getDeterministicTextOrBinaryBytes(full, rel);
        const sizeKb = (sizeBytes / 1024).toFixed(1) + ' KB';
        const ext = path.extname(entry.name).replace('.', '').toUpperCase() || 'ASSET';
        assets.push({
          name: entry.name,
          file: rel,
          format: ext,
          size: sizeKb,
          role: roleMap[rel] || 'Static public asset served at root edge path.',
        });
      }
    }
  }

  scanPublic(publicDir);

  return assets.sort((a, b) => compareCodepoint(a.file, b.file));
}

/**
 * Extracts declared environment variable names from .env.example (plus NODE_ENV)
 * without performing a full AST consumer scan.
 */
function extractDeclaredEnvVarNames(rootDir) {
  const envExamplePath = path.join(rootDir, '.env.example');
  const envVarNames = [];

  if (fs.existsSync(envExamplePath)) {
    const rawLines = fs.readFileSync(envExamplePath, 'utf-8').split(/\r?\n/);
    for (const line of rawLines) {
      const trimmed = line.trim();
      const match = trimmed.match(/^(?:#\s*)?([A-Z][A-Z0-9_]+)=/);
      if (match && !envVarNames.includes(match[1])) {
        envVarNames.push(match[1]);
      }
    }
  }

  if (!envVarNames.includes('NODE_ENV')) {
    envVarNames.push('NODE_ENV');
  }

  return envVarNames;
}

/**
 * Extracts environment variable definitions from .env.example (never reading .env or secret values)
 * and AST-scans src/**, root JS/TS config files (next.config.ts, vitest.config.mts, eslint.config.mjs,
 * postcss.config.mjs), public/sw.js, scripts/**, and .github/workflows/*.yml for consuming modules.
 */
function extractEnvironmentDependencyCatalog(rootDir, srcDir, varMetaMap = {}) {
  const envVarNames = extractDeclaredEnvVarNames(rootDir);

  // Collect all candidate files to scan for process.env.<VAR> usage
  const scanTargets = [];
  for (const srcFile of getAllSourceFiles(srcDir)) {
    scanTargets.push({
      abs: srcFile,
      rel: path.relative(rootDir, srcFile).replace(/\\/g, '/'),
      kind: 'code',
    });
  }

  for (const relConfig of [
    'next.config.ts',
    'vitest.config.mts',
    'eslint.config.mjs',
    'postcss.config.mjs',
    'public/sw.js',
  ]) {
    const absConfig = path.join(rootDir, relConfig);
    if (fs.existsSync(absConfig)) {
      scanTargets.push({ abs: absConfig, rel: relConfig, kind: 'code' });
    }
  }

  for (const scriptFile of collectScriptFiles(rootDir)) {
    scanTargets.push({
      abs: scriptFile.abs,
      rel: scriptFile.rel,
      kind: 'code',
    });
  }

  const workflowsDir = path.join(rootDir, '.github', 'workflows');
  if (fs.existsSync(workflowsDir)) {
    for (const entry of fs
      .readdirSync(workflowsDir, { withFileTypes: true })
      .sort((a, b) => compareCodepoint(a.name, b.name))) {
      if (entry.isFile() && (entry.name.endsWith('.yml') || entry.name.endsWith('.yaml'))) {
        scanTargets.push({
          abs: path.join(workflowsDir, entry.name),
          rel: `.github/workflows/${entry.name}`,
          kind: 'yaml',
        });
      }
    }
  }

  const isDirectProcessEnvExpr = (expr) =>
    Boolean(
      expr &&
        expr.type === 'MemberExpression' &&
        expr.object &&
        expr.object.type === 'Identifier' &&
        expr.object.name === 'process' &&
        expr.property &&
        expr.property.type === 'Identifier' &&
        expr.property.name === 'env'
    );

  const isEnvSourceExpression = (expr) => {
    if (!expr) return false;
    if (isDirectProcessEnvExpr(expr)) return true;
    if (
      expr.type === 'CallExpression' &&
      expr.callee &&
      expr.callee.type === 'Identifier' &&
      expr.callee.name === 'loadEnv'
    ) {
      return true;
    }
    if (expr.type === 'LogicalExpression' && (expr.operator === '||' || expr.operator === '??')) {
      return isEnvSourceExpression(expr.right) || isEnvSourceExpression(expr.left);
    }
    if (expr.type === 'ConditionalExpression') {
      return isEnvSourceExpression(expr.consequent) || isEnvSourceExpression(expr.alternate);
    }
    if (expr.type === 'ObjectExpression' && Array.isArray(expr.properties)) {
      return expr.properties.some(
        (prop) => prop && prop.type === 'SpreadElement' && isEnvSourceExpression(prop.argument)
      );
    }
    return false;
  };

  const isProcessEnvBackedBinding = (binding) => {
    if (!binding || !binding.path) return false;
    if (binding.kind === 'param') {
      const assignNode = binding.path.isAssignmentPattern()
        ? binding.path.node
        : binding.path.parentPath?.isAssignmentPattern()
          ? binding.path.parentPath.node
          : null;
      return Boolean(assignNode && isEnvSourceExpression(assignNode.right));
    }
    if (binding.kind === 'const' || binding.kind === 'let' || binding.kind === 'var') {
      if (binding.path.isVariableDeclarator()) {
        return isEnvSourceExpression(binding.path.node.init);
      }
    }
    return false;
  };

  const consumersMap = new Map(envVarNames.map((v) => [v, []]));

  for (const target of scanTargets) {
    const content = fs.readFileSync(target.abs, 'utf-8');
    const foundVars = new Set();

    if (target.kind === 'code') {
      if (!envVarNames.some((v) => content.includes(v))) {
        continue;
      }
      try {
        const ast = parseModuleAstCached(target.abs, content, {
          sourceType: 'unambiguous',
          allowReturnOutsideFunction: true,
          plugins: ['typescript', 'jsx'],
        });
        traverse(ast, {
          MemberExpression(astPath) {
            const { node } = astPath;
            if (!node.property || node.property.type !== 'Identifier') return;
            const varName = node.property.name;
            if (!consumersMap.has(varName)) return;

            const isDirectProcessEnv = isDirectProcessEnvExpr(node.object);

            let isInjectedEnvBinding = false;
            if (!isDirectProcessEnv && node.object && node.object.type === 'Identifier') {
              const binding = astPath.scope.getBinding(node.object.name);
              isInjectedEnvBinding = isProcessEnvBackedBinding(binding);
            }

            if (isDirectProcessEnv || isInjectedEnvBinding) {
              foundVars.add(varName);
            }
          },
        });
      } catch (_err) {
        for (const v of envVarNames) {
          if (new RegExp(`process\\.env\\.${v}\\b`).test(content)) {
            foundVars.add(v);
          }
        }
      }
    } else {
      for (const v of envVarNames) {
        if (new RegExp(`\\b${v}\\b`).test(content)) {
          foundVars.add(v);
        }
      }
    }

    for (const v of foundVars) {
      consumersMap.get(v).push(target.rel);
    }
  }

  return envVarNames.map((name) => {
    const meta = varMetaMap[name] || {
      scope: name.startsWith('NEXT_PUBLIC_') ? 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)' : 'Server / CLI Environment Variable',
      fallback: 'Optional runtime configuration override.',
      purpose: 'Application environment configuration parameter.',
    };
    const consumers = (consumersMap.get(name) || []).slice().sort(compareCodepoint);
    return {
      name,
      scope: meta.scope,
      fallback: meta.fallback,
      purpose: meta.purpose,
      consumers,
    };
  });
}

module.exports = {
  extractComponentCatalog,
  extractStoreCatalog,
  extractApiAndHookCatalog,
  extractDomainUtilitiesCatalog,
  extractConfigurationCatalog,
  extractTypeCatalog,
  extractServiceWorkerMetadata,
  extractWorkerCatalog,
  extractTestsFromSourceAst,
  extractTestHarnessCatalog,
  extractTestHarnessAstDependencies,
  extractPublicAssetsCatalog,
  extractDeclaredEnvVarNames,
  extractEnvironmentDependencyCatalog,
};
