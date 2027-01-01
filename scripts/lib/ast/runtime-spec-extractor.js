/**
 * @module scripts/lib/ast/runtime-spec-extractor
 * @scope Layer-0 read-only AST scalar and policy extractor exporting `extractRuntimeSpecConstants` to derive live Vercel limits, Vitest coverage thresholds, cache TTLs/bounds, rate-limit ceilings, route `Cache-Control`/`Vary` directives, and hook defaults directly from source declarations without importing runtime modules.
 * @invariant Read literal AST declarations deterministically across configs, API routes, stores, and scripts with explicit fallback metadata (`missingRuntimeConstants`), avoid executing any inspected module, and maintain zero imports from sibling `scripts/lib/ast/*` modules or `ast-parser.js`.
 * @rationale Isolating static scalar extraction prevents drift between documentation/verifiers and live production limits while keeping `ast-parser.js` modular.
 * @adr ADR-079, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;

function parseModuleAstQuiet(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const source = fs.readFileSync(filePath, 'utf-8');
    return parser.parse(source, {
      sourceType: 'unambiguous',
      plugins: ['typescript', 'jsx'],
    });
  } catch {
    return null;
  }
}

function unwrapTypeAndFreezeAstNode(node) {
  let current = node;
  while (current) {
    if (
      current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TypeCastExpression' ||
      current.type === 'ParenthesizedExpression'
    ) {
      current = current.expression;
      continue;
    }
    if (
      current.type === 'CallExpression' &&
      current.callee &&
      current.callee.type === 'MemberExpression' &&
      current.callee.object?.name === 'Object' &&
      current.callee.property?.name === 'freeze' &&
      Array.isArray(current.arguments) &&
      current.arguments.length === 1
    ) {
      current = current.arguments[0];
      continue;
    }
    break;
  }
  return current;
}

function evaluateStaticAstScalar(node) {
  const inner = unwrapTypeAndFreezeAstNode(node);
  if (!inner) return undefined;
  if (
    inner.type === 'NumericLiteral' ||
    inner.type === 'StringLiteral' ||
    inner.type === 'BooleanLiteral'
  ) {
    return inner.value;
  }
  if (
    inner.type === 'TemplateLiteral' &&
    inner.expressions.length === 0 &&
    inner.quasis.length === 1
  ) {
    return inner.quasis[0].value.cooked;
  }
  if (inner.type === 'UnaryExpression' && inner.operator === '-') {
    const operand = evaluateStaticAstScalar(inner.argument);
    return typeof operand === 'number' ? -operand : undefined;
  }
  if (inner.type === 'BinaryExpression') {
    const left = evaluateStaticAstScalar(inner.left);
    const right = evaluateStaticAstScalar(inner.right);
    if (typeof left === 'number' && typeof right === 'number') {
      if (inner.operator === '*') return left * right;
      if (inner.operator === '+') return left + right;
      if (inner.operator === '-') return left - right;
      if (inner.operator === '/' && right !== 0) return left / right;
    }
    if (inner.operator === '+' && typeof left === 'string' && typeof right === 'string') {
      return left + right;
    }
  }
  return undefined;
}

function extractObjectScalarFields(objNode) {
  const unwrapped = unwrapTypeAndFreezeAstNode(objNode);
  if (!unwrapped || unwrapped.type !== 'ObjectExpression') return null;
  const out = {};
  for (const prop of unwrapped.properties || []) {
    if (prop.type !== 'ObjectProperty' || prop.computed) continue;
    const key = prop.key?.name || prop.key?.value;
    if (!key) continue;
    const val = evaluateStaticAstScalar(prop.value);
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

function extractStringArrayFromAstNode(node) {
  const unwrapped = unwrapTypeAndFreezeAstNode(node);
  if (!unwrapped) return null;
  if (unwrapped.type === 'ArrayExpression') {
    const items = [];
    for (const el of unwrapped.elements || []) {
      const scalar = evaluateStaticAstScalar(el);
      if (scalar !== undefined) items.push(scalar);
    }
    return { items, length: unwrapped.elements.length };
  }
  if (
    unwrapped.type === 'NewExpression' &&
    unwrapped.callee?.name === 'Set' &&
    unwrapped.arguments.length === 1
  ) {
    return extractStringArrayFromAstNode(unwrapped.arguments[0]);
  }
  return null;
}

function collectDeclaredAstValues(filePath, targetNames = null) {
  const scalars = new Map();
  const arrays = new Map();
  const arrayLengths = new Map();
  const objects = new Map();
  const objectKeyCounts = new Map();
  const rateLimiterRequests = new Map();

  const ast = parseModuleAstQuiet(filePath);
  if (!ast) {
    return { scalars, arrays, arrayLengths, objects, objectKeyCounts, rateLimiterRequests };
  }

  const wanted = targetNames ? new Set(targetNames) : null;
  traverse(ast, {
    VariableDeclarator({ node }) {
      const varName = node.id?.type === 'Identifier' ? node.id.name : null;
      if (!varName || (wanted && !wanted.has(varName))) return;

      const initNode = unwrapTypeAndFreezeAstNode(node.init);
      if (!initNode) return;

      const scalar = evaluateStaticAstScalar(initNode);
      if (scalar !== undefined) {
        scalars.set(varName, scalar);
        return;
      }

      const arrInfo = extractStringArrayFromAstNode(initNode);
      if (arrInfo) {
        arrays.set(varName, arrInfo.items);
        arrayLengths.set(varName, arrInfo.length);
        return;
      }

      if (initNode.type === 'ObjectExpression' && Array.isArray(initNode.properties)) {
        objectKeyCounts.set(
          varName,
          initNode.properties.filter((p) => p.type === 'ObjectProperty').length
        );
      }

      const objFields = extractObjectScalarFields(initNode);
      if (objFields) {
        objects.set(varName, objFields);
        return;
      }

      if (initNode.type === 'NewExpression' && initNode.callee?.name === 'InMemoryRateLimiter') {
        const argFields = extractObjectScalarFields(initNode.arguments?.[0]);
        if (argFields && typeof argFields.maxRequests === 'number') {
          rateLimiterRequests.set(varName, argFields.maxRequests);
        }
      } else if (initNode.type === 'LogicalExpression' && initNode.operator === '??') {
        const rhs = unwrapTypeAndFreezeAstNode(initNode.right);
        const target = rhs?.type === 'AssignmentExpression' ? rhs.right : rhs;
        if (target?.type === 'NewExpression' && target.callee?.name === 'InMemoryRateLimiter') {
          const argFields = extractObjectScalarFields(target.arguments?.[0]);
          if (argFields && typeof argFields.maxRequests === 'number') {
            rateLimiterRequests.set(varName, argFields.maxRequests);
          }
        }
      }
    },
  });

  return { scalars, arrays, arrayLengths, objects, objectKeyCounts, rateLimiterRequests };
}

function extractVercelConfigSpecs(rootDirPath) {
  const vercelPath = path.join(rootDirPath, 'vercel.json');
  const defaults = { region: 'iad1', apiMaxDurationSec: 30 };
  if (!fs.existsSync(vercelPath)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(vercelPath, 'utf-8'));
    const region =
      Array.isArray(parsed.regions) && typeof parsed.regions[0] === 'string' && parsed.regions[0].trim()
        ? parsed.regions[0].trim()
        : defaults.region;
    const apiMaxDurationSec =
      typeof parsed.functions?.['src/app/api/**/*.ts']?.maxDuration === 'number'
        ? parsed.functions['src/app/api/**/*.ts'].maxDuration
        : defaults.apiMaxDurationSec;
    return { region, apiMaxDurationSec };
  } catch {
    return defaults;
  }
}

function extractVitestThresholdsSpec(rootDirPath) {
  const defaults = { lines: 96, statements: 96, functions: 93, branches: 86 };
  const ast = parseModuleAstQuiet(path.join(rootDirPath, 'vitest.config.mts'));
  if (!ast) return defaults;

  let extracted = null;
  traverse(ast, {
    ObjectProperty({ node }) {
      const key = node.key?.name || node.key?.value;
      if (key === 'thresholds') {
        const fields = extractObjectScalarFields(node.value);
        if (fields && typeof fields.lines === 'number') {
          extracted = fields;
        }
      }
    },
  });

  return {
    lines: typeof extracted?.lines === 'number' ? extracted.lines : defaults.lines,
    statements: typeof extracted?.statements === 'number' ? extracted.statements : defaults.statements,
    functions: typeof extracted?.functions === 'number' ? extracted.functions : defaults.functions,
    branches: typeof extracted?.branches === 'number' ? extracted.branches : defaults.branches,
  };
}

function extractPerformanceTierSpecs(rootDirPath) {
  const defaults = {
    lowMaxCores: 2,
    lowMaxMemoryGb: 2,
    mediumMaxCores: 4,
    mediumMaxMemoryGb: 4,
  };
  const ast = parseModuleAstQuiet(path.join(rootDirPath, 'src', 'hooks', 'usePerformanceTier.ts'));
  if (!ast) return defaults;

  const out = { ...defaults };
  const extractCoreMemPair = (testNode) => {
    const pair = {};
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'BinaryExpression' && node.operator === '<=') {
        const name = node.left?.type === 'Identifier' ? node.left.name : null;
        const val = evaluateStaticAstScalar(node.right);
        if (name === 'cores' && typeof val === 'number') pair.cores = val;
        if (name === 'memory' && typeof val === 'number') pair.memory = val;
        return;
      }
      if (node.type === 'LogicalExpression') {
        visit(node.left);
        visit(node.right);
      }
    };
    visit(testNode);
    return pair;
  };

  traverse(ast, {
    IfStatement({ node }) {
      const consequentText = [];
      for (const stmt of node.consequent?.body || []) {
        if (
          stmt.type === 'ExpressionStatement' &&
          stmt.expression?.type === 'AssignmentExpression' &&
          stmt.expression.left?.name === 'tier' &&
          stmt.expression.right?.type === 'StringLiteral'
        ) {
          consequentText.push(stmt.expression.right.value);
        }
      }
      if (consequentText.includes('low')) {
        const pair = extractCoreMemPair(node.test);
        if (typeof pair.cores === 'number') out.lowMaxCores = pair.cores;
        if (typeof pair.memory === 'number') out.lowMaxMemoryGb = pair.memory;
      } else if (consequentText.includes('medium')) {
        const pair = extractCoreMemPair(node.test);
        if (typeof pair.cores === 'number') out.mediumMaxCores = pair.cores;
        if (typeof pair.memory === 'number') out.mediumMaxMemoryGb = pair.memory;
      }
    },
  });

  return out;
}

function extractRouteCacheDirectives(rootDirPath) {
  const booksRouteAst = parseModuleAstQuiet(
    path.join(rootDirPath, 'src', 'app', 'api', 'books', 'route.ts')
  );
  const contentRouteAst = parseModuleAstQuiet(
    path.join(rootDirPath, 'src', 'app', 'api', 'books', 'content', 'route.ts')
  );
  const translationsRouteAst = parseModuleAstQuiet(
    path.join(rootDirPath, 'src', 'app', 'api', 'books', 'translations', 'route.ts')
  );
  const assetRendersDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', 'api', 'books', 'content', 'asset-renders.ts'),
    ['CONTENT_CARD_CACHE_CONTROL']
  );
  const coverAssetDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', 'api', 'books', 'content', 'cover-asset.ts'),
    ['CONTENT_COVER_CACHE_CONTROL']
  );
  const profileCardRouteAst = parseModuleAstQuiet(
    path.join(rootDirPath, 'src', 'app', 'api', 'profiles', 'card', 'route.ts')
  );

  const booksModes = { quotePool: null, lookup: null, search: null };
  if (booksRouteAst) {
    traverse(booksRouteAst, {
      ConditionalExpression({ node }) {
        if (node.test?.type === 'Identifier' && node.test.name === 'isQuotePool') {
          if (node.consequent?.type === 'StringLiteral' && /s-maxage=\d+/.test(node.consequent.value)) {
            booksModes.quotePool = node.consequent.value;
          }
        } else if (
          node.test?.type === 'Identifier' &&
          node.test.name === 'isJurisdictionIndependentLookup'
        ) {
          if (node.consequent?.type === 'StringLiteral' && /s-maxage=\d+/.test(node.consequent.value)) {
            booksModes.lookup = node.consequent.value;
          }
          if (node.alternate?.type === 'StringLiteral' && /s-maxage=\d+/.test(node.alternate.value)) {
            booksModes.search = node.alternate.value;
          }
        }
      },
    });
  }

  const profileCardModes = { neutral: null, public: null };
  if (profileCardRouteAst) {
    traverse(profileCardRouteAst, {
      VariableDeclarator({ node }) {
        if (
          node.id?.type === 'Identifier' &&
          node.id.name === 'NEUTRAL_CARD_HEADERS' &&
          node.init?.type === 'ObjectExpression'
        ) {
          const fields = extractObjectScalarFields(node.init);
          if (fields && fields['Cache-Control'] && /s-maxage=\d+/.test(fields['Cache-Control'])) {
            profileCardModes.neutral = fields['Cache-Control'];
          }
        }
      },
      ObjectProperty({ node }) {
        const keyName =
          node.key?.type === 'Identifier'
            ? node.key.name
            : node.key?.type === 'StringLiteral'
              ? node.key.value
              : null;
        if (keyName === 'headers' && node.value?.type === 'ObjectExpression') {
          const fields = extractObjectScalarFields(node.value);
          if (fields && fields['Cache-Control'] && /s-maxage=\d+/.test(fields['Cache-Control'])) {
            profileCardModes.public = fields['Cache-Control'];
          }
        }
      },
    });
  }

  const extractCacheTagPrefix = (node) => {
    const direct = extractObjectScalarFields(node)?.['Vercel-Cache-Tag'];
    if (typeof direct === 'string') return direct;
    if (!Array.isArray(node.properties)) return null;
    for (const prop of node.properties) {
      if (prop.type !== 'ObjectProperty') continue;
      const keyName =
        prop.key?.type === 'StringLiteral'
          ? prop.key.value
          : prop.key?.type === 'Identifier'
            ? prop.key.name
            : null;
      if (keyName === 'Vercel-Cache-Tag' && prop.value?.type === 'TemplateLiteral') {
        const firstQuasi = prop.value.quasis?.[0]?.value?.cooked || '';
        return firstQuasi.split(',')[0].trim() || null;
      }
    }
    return null;
  };

  const contentHeadersByMode = { textOrCard: null, archive: null, cover: null };
  if (contentRouteAst) {
    traverse(contentRouteAst, {
      ObjectExpression({ node }) {
        const fields = extractObjectScalarFields(node);
        const tagPrefix = extractCacheTagPrefix(node);
        if (!fields || !fields['Cache-Control'] || !tagPrefix) return;
        if (tagPrefix === 'covers') {
          contentHeadersByMode.cover = { ...fields, 'Vercel-Cache-Tag': 'covers' };
        } else if (tagPrefix === 'book-content') {
          const hasDispositionProp = Array.isArray(node.properties)
            ? node.properties.some((prop) => {
                if (prop.type !== 'ObjectProperty') return false;
                const keyName =
                  prop.key?.type === 'StringLiteral'
                    ? prop.key.value
                    : prop.key?.type === 'Identifier'
                      ? prop.key.name
                      : null;
                return keyName === 'Content-Disposition';
              })
            : false;
          if (hasDispositionProp || fields['Content-Security-Policy']) {
            contentHeadersByMode.archive = { ...fields, 'Vercel-Cache-Tag': 'book-content' };
          } else {
            contentHeadersByMode.textOrCard = { ...fields, 'Vercel-Cache-Tag': 'book-content' };
          }
        }
      },
    });
  }

  let translationsHeaders = null;
  if (translationsRouteAst) {
    traverse(translationsRouteAst, {
      ObjectExpression({ node }) {
        const fields = extractObjectScalarFields(node);
        if (fields && fields['Vercel-Cache-Tag'] === 'translations') {
          let cc = fields['Cache-Control'] || null;
          let vary = fields['Vary'] || null;
          if (Array.isArray(node.properties)) {
            for (const prop of node.properties) {
              if (prop.type !== 'ObjectProperty') continue;
              const propKeyName =
                prop.key?.type === 'StringLiteral'
                  ? prop.key.value
                  : prop.key?.type === 'Identifier'
                    ? prop.key.name
                    : '';
              if (
                !cc &&
                propKeyName === 'Cache-Control' &&
                prop.value?.type === 'ConditionalExpression' &&
                prop.value.alternate?.type === 'StringLiteral'
              ) {
                cc = prop.value.alternate.value;
              }
              if (!vary && propKeyName === 'Vary') {
                const varyNode =
                  prop.value?.type === 'ConditionalExpression'
                    ? prop.value.alternate
                    : prop.value;
                if (
                  varyNode?.type === 'CallExpression' &&
                  varyNode.callee?.type === 'Identifier' &&
                  varyNode.callee.name === 'resolveVaryCountryHeader'
                ) {
                  vary = 'x-vercel-ip-country, Accept-Encoding';
                }
              }
            }
          }
          translationsHeaders = {
            ...fields,
            ...(cc ? { 'Cache-Control': cc } : {}),
            ...(vary ? { Vary: vary } : {}),
          };
        }
      },
    });
  }

  const extractSMaxAge = (ccStr) => {
    const m = String(ccStr || '').match(/s-maxage=(\d+)/);
    return m ? Number(m[1]) : null;
  };
  const extractMaxAge = (ccStr) => {
    const m = String(ccStr || '').match(/(?:^|,\s*)max-age=(\d+)/);
    return m ? Number(m[1]) : null;
  };
  const extractSwr = (ccStr) => {
    const m = String(ccStr || '').match(/stale-while-revalidate=(\d+)/);
    return m ? Number(m[1]) : null;
  };

  const quotePoolCC =
    booksModes.quotePool ||
    'public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800';
  const lookupCC =
    booksModes.lookup ||
    'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000';
  const searchCC =
    booksModes.search ||
    'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800';

  const contentTextCC =
    contentHeadersByMode.textOrCard?.['Cache-Control'] ||
    'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800';
  const contentArchiveCC =
    contentHeadersByMode.archive?.['Cache-Control'] ||
    contentTextCC;
  const contentCardCC =
    assetRendersDecl.scalars.get('CONTENT_CARD_CACHE_CONTROL') ||
    'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800';
  const contentCoverCC =
    coverAssetDecl.scalars.get('CONTENT_COVER_CACHE_CONTROL') ||
    contentHeadersByMode.cover?.['Cache-Control'] ||
    'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000';
  const translationsCC =
    translationsHeaders?.['Cache-Control'] ||
    'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000';
  const profileCardPublicCC =
    profileCardModes.public ||
    'public, max-age=300, s-maxage=300, stale-while-revalidate=3600';
  const profileCardNeutralCC =
    profileCardModes.neutral ||
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800';

  return {
    booksQuotePool: {
      raw: quotePoolCC,
      maxAge: extractMaxAge(quotePoolCC),
      sMaxAge: extractSMaxAge(quotePoolCC),
      swr: extractSwr(quotePoolCC),
    },
    booksLookup: {
      raw: lookupCC,
      maxAge: extractMaxAge(lookupCC),
      sMaxAge: extractSMaxAge(lookupCC),
      swr: extractSwr(lookupCC),
    },
    booksSearch: {
      raw: searchCC,
      maxAge: extractMaxAge(searchCC),
      sMaxAge: extractSMaxAge(searchCC),
      swr: extractSwr(searchCC),
    },
    contentText: {
      raw: contentTextCC,
      maxAge: extractMaxAge(contentTextCC),
      sMaxAge: extractSMaxAge(contentTextCC),
      swr: extractSwr(contentTextCC),
    },
    contentArchive: {
      raw: contentArchiveCC,
      maxAge: extractMaxAge(contentArchiveCC),
      sMaxAge: extractSMaxAge(contentArchiveCC),
      swr: extractSwr(contentArchiveCC),
    },
    contentCard: {
      raw: contentCardCC,
      maxAge: extractMaxAge(contentCardCC),
      sMaxAge: extractSMaxAge(contentCardCC),
      swr: extractSwr(contentCardCC),
    },
    contentCover: {
      raw: contentCoverCC,
      maxAge: extractMaxAge(contentCoverCC),
      sMaxAge: extractSMaxAge(contentCoverCC),
      swr: extractSwr(contentCoverCC),
    },
    profileCardPublic: {
      raw: profileCardPublicCC,
      maxAge: extractMaxAge(profileCardPublicCC),
      sMaxAge: extractSMaxAge(profileCardPublicCC),
      swr: extractSwr(profileCardPublicCC),
    },
    profileCardNeutral: {
      raw: profileCardNeutralCC,
      maxAge: extractMaxAge(profileCardNeutralCC),
      sMaxAge: extractSMaxAge(profileCardNeutralCC),
      swr: extractSwr(profileCardNeutralCC),
    },
    translations: {
      raw: translationsCC,
      maxAge: extractMaxAge(translationsCC),
      sMaxAge: extractSMaxAge(translationsCC),
      swr: extractSwr(translationsCC),
      vary: translationsHeaders?.Vary || 'x-vercel-ip-country, Accept-Encoding',
    },
  };
}

function extractHookParamDefaults(filePath, targetParams) {
  const ast = parseModuleAstQuiet(filePath);
  const out = new Map();
  if (!ast) return out;
  const wanted = new Set(targetParams);
  traverse(ast, {
    AssignmentPattern({ node }) {
      if (node.left?.type === 'Identifier' && wanted.has(node.left.name)) {
        const val = evaluateStaticAstScalar(node.right);
        if (val !== undefined) out.set(node.left.name, val);
      }
    },
  });
  return out;
}

/**
 * Extracts runtime tunables, cache/rate limits, coverage thresholds, Vercel config specs,
 * hardware-tier boundaries, and CLI pipeline constants directly from source AST/JSON without fallback drift.
 */
function extractRuntimeSpecConstants(rootDirPath) {
  const vercel = extractVercelConfigSpecs(rootDirPath);
  const coverageThresholds = extractVitestThresholdsSpec(rootDirPath);
  const performanceTier = extractPerformanceTierSpecs(rootDirPath);
  const routeCache = extractRouteCacheDirectives(rootDirPath);

  const featuredDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'config', 'featured-books.ts'),
    ['FEATURED_HERO_BOOKS']
  );
  const rateLimitDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'rate-limiter.ts'),
    [
      'booksApiRateLimiter',
      'catalogTaxonomiesRateLimiter',
      'bookContentRateLimiter',
      'bookContentUnverifiedRateLimiter',
      'bookCardRateLimiter',
      'bookCoverRateLimiter',
      'dictionaryRateLimiter',
      'profileCardRateLimiter',
      'profileDirectoryRateLimiter',
      'profileRevalidateRateLimiter',
      'authCallbackRateLimiter',
      'clientErrorsRateLimiter',
    ]
  );
  const queryParserDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'catalog', 'query-parser.ts'),
    [
      'DEFAULT_QUOTE_POOL_LIMIT',
      'MAX_CATALOG_PAGE',
      'MAX_SEARCH_LENGTH',
      'MAX_TOPIC_LENGTH',
      'MAX_IDS_BATCH',
      'MAX_LANGUAGES',
      'MAX_MIME_TYPE_LENGTH',
      'MIN_ERA_YEAR',
      'MAX_ERA_YEAR',
    ]
  );
  const supabaseProviderDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'catalog', 'supabase-provider.ts'),
    [
      'MAX_CATALOG_OFFSET',
      'QUOTE_POOL_CACHE_TTL_MS',
      'CATALOG_CACHE_TTL_MS',
      'MAX_CATALOG_CACHE_ENTRIES',
      'MAX_BACKFILL_ITERATIONS',
    ]
  );
  const metadataCacheDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', 'api', 'books', 'content', 'metadata-cache.ts'),
    ['CACHE_TTL_MS']
  );
  const boundedLruDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'bounded-lru.ts'),
    ['MAX_SHARED_BOOK_METADATA_ENTRIES']
  );
  const r2ClientDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'r2-client.ts'),
    [
      'MAX_R2_BOOK_BYTES',
      'MAX_R2_ARCHIVE_BYTES',
      'MAX_R2_COVER_BYTES',
      'R2_DEFAULT_TIMEOUT_MS',
      'R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS',
    ]
  );
  const epubReaderDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'epub', 'epub-reader.ts'),
    ['MAX_ARCHIVE_COMPRESSED_BYTES', 'MAX_ARCHIVE_UNPACKED_BYTES', 'MAX_ARCHIVE_ENTRY_COUNT']
  );
  const preferencesStoreDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'stores', 'usePreferencesStore.ts'),
    ['DEFAULT_OFFLINE_STORAGE_LIMIT_MB']
  );
  const sitemapDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', 'sitemap.ts'),
    ['SITEMAP_TOP_BOOKS_LIMIT']
  );
  const offlineStorageDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'offline-storage.ts'),
    ['DB_NAME', 'DB_VERSION', 'MAX_CACHED_COVERS', 'COVER_CACHE_TTL_MS']
  );
  const readerLayoutDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', '(app)', 'read', '[id]', 'reader-layout-utils.ts'),
    ['MAX_SERVER_METADATA_CACHE_ENTRIES']
  );
  const profileLayoutDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', '(app)', 'u', '[username]', 'profile-layout-utils.ts'),
    ['MAX_PROFILE_CACHE_ENTRIES', 'PROFILE_CACHE_TTL_MS']
  );
  const passageShuffleDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'hooks', 'useBookPassageShuffle.ts'),
    ['MAX_EXTRACTED_PASSAGES_ENTRIES', 'EXTRACTED_PASSAGES_TTL_MS']
  );
  const accoladesStoreDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'stores', 'useAccoladesStore.ts'),
    ['MAX_PINNED_ACCOLADES']
  );
  const preferencesSyncDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'preferences-sync.ts'),
    ['FACTORY_PREFERENCES']
  );
  const tooltipDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'hooks', 'useCursorTooltip.ts'),
    ['DEFAULT_TOOLTIP_DELAY_MS']
  );
  let pkgEngines = { node: '>=24.0.0', npm: '>=10.0.0', nodeMajor: '24' };
  const pkgPath = path.join(rootDirPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      const nodeSpec = String(pkg.engines?.node || '>=24.0.0').trim();
      const npmSpec = String(pkg.engines?.npm || '>=10.0.0').trim();
      const nodeMajorMatch = nodeSpec.match(/\d+/);
      pkgEngines = {
        node: nodeSpec,
        npm: npmSpec,
        nodeMajor: nodeMajorMatch ? nodeMajorMatch[0] : '24',
      };
    } catch {
      // keep defaults
    }
  }
  const parserTypesDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'gutenberg', 'types.ts'),
    ['GUTENBERG_PARSER_CONFIG']
  );
  const paginationDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'gutenberg', 'pagination.ts'),
    ['MAX_PAGINATION_CACHE_ENTRIES']
  );
  const useBooksDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'hooks', 'queries', 'useBooks.ts'),
    ['QUOTE_POOL_SETTLE_TIMEOUT_MS']
  );
  const useBookContentDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'hooks', 'queries', 'useBookContent.ts'),
    ['BOOK_CONTENT_CACHE_TTL_MS']
  );
  const syncUtilsDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'sync-utils.ts'),
    ['PASSIVE_SYNC_COOLDOWN_MS']
  );
  const providersDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'app', 'providers.tsx'),
    ['VISIBILITY_SYNC_COOLDOWN_MS']
  );
  const copyrightEngineDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'copyright-engine.ts'),
    ['JURISDICTION_BASELINE_COUNTS']
  );
  const apiUtilsDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'src', 'lib', 'api-utils.ts'),
    ['MAX_BOOK_ID']
  );
  const timerParams = extractHookParamDefaults(
    path.join(rootDirPath, 'src', 'hooks', 'useReadingTimer.ts'),
    ['idleTimeoutMs', 'flushIntervalMs']
  );
  const dockParams = extractHookParamDefaults(
    path.join(rootDirPath, 'src', 'hooks', 'useAmbientDockScrollState.ts'),
    ['idleTimeoutMs']
  );
  const focusParams = extractHookParamDefaults(
    path.join(rootDirPath, 'src', 'hooks', 'useMobileViewportCardFocus.ts'),
    ['focusBandRatio']
  );

  // CLI Sync Script Constants
  const r2SigV4Decl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'lib', 'r2-sigv4.js'),
    ['R2_DEFAULT_TIMEOUT_MS', 'MAX_R2_BOOK_BYTES', 'DEFAULT_R2_PUT_CONCURRENCY']
  );
  const syncCatalogDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'sync-gutenberg-catalog.js'),
    [
      'MIN_ACTIVE_CATALOG_FOR_PRUNE',
      'MAX_WITHDRAWN_PRUNE_PER_RUN',
      'MIN_DYNAMIC_WRITE_CHUNK_SIZE',
      'MAX_DYNAMIC_WRITE_CHUNK_SIZE',
      'DEFAULT_QUOTE_POPULAR_POOL_SIZE',
      'DEFAULT_QUOTE_RECENT_POOL_SIZE',
    ]
  );
  const gutenbergRsyncDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'lib', 'gutenberg-rsync.js'),
    ['RSYNC_HOSTS', 'DEFAULT_FEED_THROTTLE_WARMUP_MS']
  );
  const syncR2Decl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'sync-r2-assets.js'),
    [
      'DEFAULT_MISSING_RECHECK_DAYS',
      'MIN_ACTIVE_CATALOG_FOR_PRUNE',
      'DEFAULT_MAX_PRUNE_PER_RUN',
      'RICH_FALLBACK_BATCH_SIZE',
    ]
  );
  const scanR2Decl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'scan-r2-content.js'),
    ['DEFAULT_SCAN_CONCURRENCY', 'DEFAULT_SCAN_TERMS']
  );
  const syncQuotesDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'sync-featured-quotes.js'),
    [
      'DEFAULT_POPULAR_POOL_SIZE',
      'DEFAULT_RECENT_POOL_SIZE',
      'DEFAULT_MAX_PRUNE_PER_RUN',
    ]
  );
  const ingestTransDecl = collectDeclaredAstValues(
    path.join(rootDirPath, 'scripts', 'ingest-translations.js'),
    ['WIKIDATA_SPARQL_TIMEOUT_MS']
  );

  const missingRuntimeConstants = [];
  const resolveTrackedScalar = (name, value, fallback) => {
    if (value === undefined) {
      missingRuntimeConstants.push(name);
      return fallback;
    }
    return value;
  };

  const parserCfg = parserTypesDecl.objects.get('GUTENBERG_PARSER_CONFIG') || {};
  const rsyncHostsObj = gutenbergRsyncDecl.objects.get('RSYNC_HOSTS') || {};
  const factoryPrefObj = preferencesSyncDecl.objects.get('FACTORY_PREFERENCES') || {};
  const preferencesKeyCount =
    preferencesSyncDecl.objectKeyCounts.get('FACTORY_PREFERENCES') ||
    Object.keys(factoryPrefObj).length ||
    19;

  const maxArchiveBytes = resolveTrackedScalar(
    'r2-client.ts:MAX_R2_ARCHIVE_BYTES',
    r2ClientDecl.scalars.get('MAX_R2_ARCHIVE_BYTES'),
    25 * 1024 * 1024
  );
  const archiveStreamIdleTimeoutMs = resolveTrackedScalar(
    'r2-client.ts:R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS',
    r2ClientDecl.scalars.get('R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS'),
    20000
  );
  const maxCompressedBytes = resolveTrackedScalar(
    'epub-reader.ts:MAX_ARCHIVE_COMPRESSED_BYTES',
    epubReaderDecl.scalars.get('MAX_ARCHIVE_COMPRESSED_BYTES'),
    25 * 1024 * 1024
  );
  const maxUnpackedBytes = resolveTrackedScalar(
    'epub-reader.ts:MAX_ARCHIVE_UNPACKED_BYTES',
    epubReaderDecl.scalars.get('MAX_ARCHIVE_UNPACKED_BYTES'),
    64 * 1024 * 1024
  );
  const maxEntryCount = resolveTrackedScalar(
    'epub-reader.ts:MAX_ARCHIVE_ENTRY_COUNT',
    epubReaderDecl.scalars.get('MAX_ARCHIVE_ENTRY_COUNT'),
    2500
  );
  const defaultOfflineStorageLimitMb = resolveTrackedScalar(
    'usePreferencesStore.ts:DEFAULT_OFFLINE_STORAGE_LIMIT_MB',
    preferencesStoreDecl.scalars.get('DEFAULT_OFFLINE_STORAGE_LIMIT_MB'),
    250
  );
  const r2RichFallbackBatchSize = resolveTrackedScalar(
    'sync-r2-assets.js:RICH_FALLBACK_BATCH_SIZE',
    syncR2Decl.scalars.get('RICH_FALLBACK_BATCH_SIZE'),
    25
  );
  const feedThrottleWarmupMs = resolveTrackedScalar(
    'gutenberg-rsync.js:DEFAULT_FEED_THROTTLE_WARMUP_MS',
    gutenbergRsyncDecl.scalars.get('DEFAULT_FEED_THROTTLE_WARMUP_MS'),
    45000
  );
  const sitemapTopBooksLimit = resolveTrackedScalar(
    'sitemap.ts:SITEMAP_TOP_BOOKS_LIMIT',
    sitemapDecl.scalars.get('SITEMAP_TOP_BOOKS_LIMIT'),
    1000
  );

  return {
    engines: pkgEngines,
    vercel,
    coverageThresholds,
    performanceTier,
    routeCache,
    missingRuntimeConstants,
    featuredHeroBookCount: featuredDecl.arrayLengths.get('FEATURED_HERO_BOOKS') ?? 27,
    rateLimits: {
      booksApi: rateLimitDecl.rateLimiterRequests.get('booksApiRateLimiter') ?? 60,
      catalogTaxonomies:
        rateLimitDecl.rateLimiterRequests.get('catalogTaxonomiesRateLimiter') ?? 60,
      bookContent: rateLimitDecl.rateLimiterRequests.get('bookContentRateLimiter') ?? 25,
      bookContentUnverified:
        rateLimitDecl.rateLimiterRequests.get('bookContentUnverifiedRateLimiter') ?? 8,
      bookCard: rateLimitDecl.rateLimiterRequests.get('bookCardRateLimiter') ?? 20,
      bookCover: rateLimitDecl.rateLimiterRequests.get('bookCoverRateLimiter') ?? 90,
      profileCard: rateLimitDecl.rateLimiterRequests.get('profileCardRateLimiter') ?? 20,
      profileDirectory:
        rateLimitDecl.rateLimiterRequests.get('profileDirectoryRateLimiter') ?? 60,
      profileRevalidate:
        rateLimitDecl.rateLimiterRequests.get('profileRevalidateRateLimiter') ?? 20,
      authCallback: rateLimitDecl.rateLimiterRequests.get('authCallbackRateLimiter') ?? 15,
      clientErrors: rateLimitDecl.rateLimiterRequests.get('clientErrorsRateLimiter') ?? 10,
      dictionary: rateLimitDecl.rateLimiterRequests.get('dictionaryRateLimiter') ?? 60,
    },
    queryLimits: {
      defaultQuotePoolLimit: queryParserDecl.scalars.get('DEFAULT_QUOTE_POOL_LIMIT') ?? 48,
      maxCatalogPage: queryParserDecl.scalars.get('MAX_CATALOG_PAGE') ?? 5000,
      maxCatalogOffset: supabaseProviderDecl.scalars.get('MAX_CATALOG_OFFSET') ?? 160000,
      maxSearchLength: queryParserDecl.scalars.get('MAX_SEARCH_LENGTH') ?? 120,
      maxTopicLength: queryParserDecl.scalars.get('MAX_TOPIC_LENGTH') ?? 120,
      maxIdsBatch: queryParserDecl.scalars.get('MAX_IDS_BATCH') ?? 100,
      maxLanguages: queryParserDecl.scalars.get('MAX_LANGUAGES') ?? 5,
      maxMimeTypeLength: queryParserDecl.scalars.get('MAX_MIME_TYPE_LENGTH') ?? 64,
      minEraYear: queryParserDecl.scalars.get('MIN_ERA_YEAR') ?? -4000,
      maxEraYear: queryParserDecl.scalars.get('MAX_ERA_YEAR') ?? 3000,
      maxTranslationBookId: resolveTrackedScalar(
        'api-utils.ts:MAX_BOOK_ID',
        apiUtilsDecl.scalars.get('MAX_BOOK_ID'),
        10000000
      ),
      catalogCacheTtlMs: supabaseProviderDecl.scalars.get('CATALOG_CACHE_TTL_MS') ?? 300000,
      maxCatalogCacheEntries: supabaseProviderDecl.scalars.get('MAX_CATALOG_CACHE_ENTRIES') ?? 64,
      quotePoolCacheTtlMs: supabaseProviderDecl.scalars.get('QUOTE_POOL_CACHE_TTL_MS') ?? 43200000,
      maxBackfillIterations: supabaseProviderDecl.scalars.get('MAX_BACKFILL_ITERATIONS') ?? 5,
    },
    caches: {
      metadataCacheTtlMs: metadataCacheDecl.scalars.get('CACHE_TTL_MS') ?? 300000,
      metadataCacheTtlMin: Math.round((metadataCacheDecl.scalars.get('CACHE_TTL_MS') ?? 300000) / 60000),
      maxMetadataCacheEntries:
        boundedLruDecl.scalars.get('MAX_SHARED_BOOK_METADATA_ENTRIES') ?? 1000,
      maxCachedCovers: offlineStorageDecl.scalars.get('MAX_CACHED_COVERS') ?? 300,
      coverCacheTtlDays: Math.round((offlineStorageDecl.scalars.get('COVER_CACHE_TTL_MS') ?? 2592000000) / 86400000),
      offlineDbName: offlineStorageDecl.scalars.get('DB_NAME') ?? 'BookariumOfflineDB',
      offlineDbVersion: offlineStorageDecl.scalars.get('DB_VERSION') ?? 2,
      maxPaginationCacheEntries: paginationDecl.scalars.get('MAX_PAGINATION_CACHE_ENTRIES') ?? 500,
      maxServerMetadataEntries: readerLayoutDecl.scalars.get('MAX_SERVER_METADATA_CACHE_ENTRIES') ?? 500,
      maxProfileCacheEntries: profileLayoutDecl.scalars.get('MAX_PROFILE_CACHE_ENTRIES') ?? 500,
      profileCacheTtlSec: Math.round((profileLayoutDecl.scalars.get('PROFILE_CACHE_TTL_MS') ?? 15000) / 1000),
      profileCacheTtlMin: Math.round((profileLayoutDecl.scalars.get('PROFILE_CACHE_TTL_MS') ?? 15000) / 60000),
      maxExtractedPassages: passageShuffleDecl.scalars.get('MAX_EXTRACTED_PASSAGES_ENTRIES') ?? 100,
      extractedPassagesTtlDays: Math.round((passageShuffleDecl.scalars.get('EXTRACTED_PASSAGES_TTL_MS') ?? 2592000000) / 86400000),
      bookContentCacheTtlMin: Math.round((useBookContentDecl.scalars.get('BOOK_CONTENT_CACHE_TTL_MS') ?? 3600000) / 60000),
    },
    stores: {
      maxPinnedAccolades: accoladesStoreDecl.scalars.get('MAX_PINNED_ACCOLADES') ?? 3,
      preferencesKeyCount,
      defaultOfflineStorageLimitMb,
    },
    r2: {
      maxBookBytes: r2ClientDecl.scalars.get('MAX_R2_BOOK_BYTES') ?? 15 * 1024 * 1024,
      maxBookMb: Math.round((r2ClientDecl.scalars.get('MAX_R2_BOOK_BYTES') ?? 15 * 1024 * 1024) / (1024 * 1024)),
      maxArchiveBytes,
      maxArchiveMb: Math.round(maxArchiveBytes / (1024 * 1024)),
      maxCoverBytes: r2ClientDecl.scalars.get('MAX_R2_COVER_BYTES') ?? 2 * 1024 * 1024,
      maxCoverMb: Math.round((r2ClientDecl.scalars.get('MAX_R2_COVER_BYTES') ?? 2 * 1024 * 1024) / (1024 * 1024)),
      defaultTimeoutMs: r2ClientDecl.scalars.get('R2_DEFAULT_TIMEOUT_MS') ?? r2SigV4Decl.scalars.get('R2_DEFAULT_TIMEOUT_MS') ?? 10000,
      archiveStreamIdleTimeoutMs,
      defaultPutConcurrency: r2SigV4Decl.scalars.get('DEFAULT_R2_PUT_CONCURRENCY') ?? 8,
    },
    epub: {
      maxCompressedBytes,
      maxCompressedMb: Math.round(maxCompressedBytes / (1024 * 1024)),
      maxUnpackedBytes,
      maxUnpackedMb: Math.round(maxUnpackedBytes / (1024 * 1024)),
      maxEntryCount,
    },
    parser: {
      charsPerPageBase: parserCfg.CHARS_PER_PAGE_BASE ?? 5600,
      passageScanBytes: parserCfg.PASSAGE_SCAN_BYTES ?? 120000,
      estimatedWordsPerMinute: parserCfg.ESTIMATED_WORDS_PER_MINUTE ?? 200,
    },
    hooks: {
      quotePoolSettleTimeoutMs: useBooksDecl.scalars.get('QUOTE_POOL_SETTLE_TIMEOUT_MS') ?? 1500,
      readingIdleTimeoutMs: timerParams.get('idleTimeoutMs') ?? 120000,
      readingFlushIntervalMs: timerParams.get('flushIntervalMs') ?? 60000,
      dockIdleTimeoutMs: dockParams.get('idleTimeoutMs') ?? 1600,
      mobileFocusBandRatio: focusParams.get('focusBandRatio') ?? 0.45,
      tooltipDelayMs: tooltipDecl.scalars.get('DEFAULT_TOOLTIP_DELAY_MS') ?? 300,
      passiveSyncCooldownMs: syncUtilsDecl.scalars.get('PASSIVE_SYNC_COOLDOWN_MS') ?? 15000,
      visibilitySyncCooldownMs:
        providersDecl.scalars.get('VISIBILITY_SYNC_COOLDOWN_MS') ?? 60000,
    },
    cli: {
      catalogMinActiveForPrune: syncCatalogDecl.scalars.get('MIN_ACTIVE_CATALOG_FOR_PRUNE') ?? 50000,
      catalogMaxWithdrawnPrune: syncCatalogDecl.scalars.get('MAX_WITHDRAWN_PRUNE_PER_RUN') ?? 500,
      catalogMinWriteChunk: syncCatalogDecl.scalars.get('MIN_DYNAMIC_WRITE_CHUNK_SIZE') ?? 25,
      catalogMaxWriteChunk: syncCatalogDecl.scalars.get('MAX_DYNAMIC_WRITE_CHUNK_SIZE') ?? 100,
      quotePopularPoolSize: syncQuotesDecl.scalars.get('DEFAULT_POPULAR_POOL_SIZE') ?? syncCatalogDecl.scalars.get('DEFAULT_QUOTE_POPULAR_POOL_SIZE') ?? 500,
      quoteRecentPoolSize: syncQuotesDecl.scalars.get('DEFAULT_RECENT_POOL_SIZE') ?? syncCatalogDecl.scalars.get('DEFAULT_QUOTE_RECENT_POOL_SIZE') ?? 64,
      quoteMaxPrunePerRun: syncQuotesDecl.scalars.get('DEFAULT_MAX_PRUNE_PER_RUN') ?? 2000,
      r2MissingRecheckDays: syncR2Decl.scalars.get('DEFAULT_MISSING_RECHECK_DAYS') ?? 90,
      r2RichFallbackBatchSize,
      r2MinActiveForPrune: syncR2Decl.scalars.get('MIN_ACTIVE_CATALOG_FOR_PRUNE') ?? 50000,
      r2MaxPrunePerRun: syncR2Decl.scalars.get('DEFAULT_MAX_PRUNE_PER_RUN') ?? 500,
      r2RsyncPrimaryHost: rsyncHostsObj.ibiblio || 'ftp.ibiblio.org',
      r2RsyncSecondaryHost: rsyncHostsObj.aleph || 'aleph.gutenberg.org',
      feedThrottleWarmupMs,
      scanDefaultConcurrency: scanR2Decl.scalars.get('DEFAULT_SCAN_CONCURRENCY') ?? 32,
      scanDefaultTerms: scanR2Decl.arrays.get('DEFAULT_SCAN_TERMS') || ['asiafilm'],
      wikidataSparqlTimeoutMs: ingestTransDecl.scalars.get('WIKIDATA_SPARQL_TIMEOUT_MS') ?? 45000,
      sitemapTopBooksLimit,
    },
    jurisdictionBaselines: (() => {
      const counts = copyrightEngineDecl.objects.get('JURISDICTION_BASELINE_COUNTS') || {};
      return {
        usPublicDomain: counts.US_PUBLIC_DOMAIN ?? 78086,
        life70: counts.LIFE_70 ?? 55754,
        life80: counts.LIFE_80 ?? 50200,
        life100: counts.LIFE_100 ?? 42100,
      };
    })(),
  };
}

module.exports = {
  extractRuntimeSpecConstants,
};
