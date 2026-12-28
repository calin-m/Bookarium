/**
 * @module scripts/lib/verify/pass5-schema-and-graph
 * @scope Pass 5 Gates 1–5 verification module exporting `validateGovernanceAndAdrLedger`, `validateCoLocatedTestSuites`, `validateSqlTsSchemaParity`, and `validateGraphContractsAndTouchpoints`.
 * @invariant Validate mandatory governance docs, contiguous ADR ledger schema & `ADR-093+` hygiene, 1:1 co-located test suites outside `STANDALONE_RUNNER_SCRIPTS`, 1:1 SQL↔TS table/column/RPC parity, zero circular/parse-error/layer-violation/orphan modules, `PROTECTED_CONTRACTED_MODULES` contracts, and `SYSTEM_CONTRACTS.md` parity with zero `exec`/`execSync` calls.
 * @rationale Decomposing Pass 5 Gates 1–5 out of the 2,185-line `pass5AdrValidation` monolith keeps each invariant cohesive and independently testable.
 * @adr ADR-073, ADR-079, ADR-080, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const {
  collectScriptFiles,
  extractSqlSchemaEntities,
  loadDecisionsCorpus,
  PROTECTED_CONTRACTED_MODULES,
  REQUIRED_GOVERNANCE_DOCS,
} = require('../ast-parser');

function validateGovernanceAndAdrLedger(rootDir, { onAdvisory } = {}) {
  const logAdvisory = typeof onAdvisory === 'function' ? onAdvisory : () => {};
  // 1. Mandatory Governance & Living Documentation Checklist
  const requiredDocs = [...REQUIRED_GOVERNANCE_DOCS];

  const docViolations = [];
  for (const relDoc of requiredDocs) {
    const fullDoc = path.join(rootDir, relDoc);
    if (!fs.existsSync(fullDoc)) {
      docViolations.push(`Missing mandatory repository checklist file: ${relDoc}`);
    } else if (fs.statSync(fullDoc).size === 0) {
      docViolations.push(`Mandatory repository checklist file is empty: ${relDoc}`);
    }
  }

  const codebaseMapPath = path.join(rootDir, 'docs', 'CODEBASE_MAP.md');
  if (!fs.existsSync(codebaseMapPath) || fs.readFileSync(codebaseMapPath, 'utf-8').trim().length === 0) {
    docViolations.push('Missing or empty generated docs/CODEBASE_MAP.md (run "npm run docs:sync").');
  }

  // 2. Contiguous ADR Sequence & 4-Part Schema Validation
  const decisionsCorpus = loadDecisionsCorpus(rootDir);
  if (!decisionsCorpus.indexExists) {
    return { fatalError: 'Missing docs/DECISIONS.md', docViolations, requiredDocsCount: requiredDocs.length, decisionsCorpus };
  }
  if (decisionsCorpus.adrCount === 0) {
    return { fatalError: 'No valid ADR records found in docs/DECISIONS.md', docViolations, requiredDocsCount: requiredDocs.length, decisionsCorpus };
  }

  const requiredAdrFields = ['- **Status**:', '- **Context**:', '- **Decision**:', '- **Consequences**:'];
  const {
    adrs: adrEntries,
    activeAdrSet,
    archivedAdrSet,
  } = decisionsCorpus;
  const partialSupersededCounts = new Map();

  adrEntries.forEach((entry, index) => {
    const { num, id, block, relPath, statusLine } = entry;
    const expectedNum = index + 1;
    if (num !== expectedNum) {
      docViolations.push(
        `Non-contiguous ADR numbering in ${relPath}: expected ADR-${String(expectedNum).padStart(3, '0')}, found ADR-${String(num).padStart(3, '0')}.`
      );
    }
    for (const field of requiredAdrFields) {
      if (!block.includes(field)) {
        docViolations.push(
          `ADR-${String(num).padStart(3, '0')} in ${relPath} is missing required schema field "${field}".`
        );
      }
    }
    if (/^Partially Superseded\b/i.test(statusLine)) {
      partialSupersededCounts.set(statusLine, (partialSupersededCounts.get(statusLine) || 0) + 1);
    }
    // Grandfathered hygiene bounds for new ADRs (ADR-093+ only; leaves ADR-001..ADR-092 untouched)
    if (num >= 93) {
      const byteLen = Buffer.byteLength(block, 'utf8');
      if (byteLen > 25 * 1024) {
        docViolations.push(
          `${id} in ${relPath} is ${(byteLen / 1024).toFixed(1)} KB (exceeds 25 KB hard cap for ADR-093+). Keep ADRs focused on decision rationale and split distinct subsystems.`
        );
      } else if (byteLen > 12 * 1024) {
        logAdvisory(`⚠ [ADVISORY] ${id} in ${relPath} is ${(byteLen / 1024).toFixed(1)} KB (> 12 KB guideline for ADR-093+).`);
      }
      const maxLineLen = block.split(/\r?\n/).reduce((mx, ln) => Math.max(mx, ln.length), 0);
      if (maxLineLen > 3000) {
        docViolations.push(
          `${id} in ${relPath} contains a single line of ${maxLineLen} chars (exceeds 3,000-char limit for ADR-093+).`
        );
      }
      const versionTags = block.match(/\bv\d+\.\d+\.\d+\b/g) || [];
      if (versionTags.length >= 3) {
        docViolations.push(
          `${id} in ${relPath} contains ${versionTags.length} inline vX.Y.Z version tags (limit < 3 for ADR-093+ — log tactical patches in CHANGELOG.md instead).`
        );
      }
    }
  });

  // Bulk-status corruption guard (prevents accidental mass find-and-replace across > 3 ADRs)
  for (const [statusText, count] of partialSupersededCounts.entries()) {
    if (count > 3) {
      docViolations.push(
        `Suspicious duplicate "Partially Superseded" status across ${count} ADRs ("${statusText.slice(0, 120)}...") — verify intentionality or restore individual ADR statuses.`
      );
    }
  }

  // Hub table <-> corpus parity check (active & archived index sections in docs/DECISIONS.md)
  if (decisionsCorpus.subDocs.length > 0 || decisionsCorpus.archiveDocs.length > 0) {
    const extractSectionTableIds = (headingPrefix) => {
      const idx = decisionsCorpus.indexContent.indexOf(headingPrefix);
      if (idx === -1) return null;
      const tail = decisionsCorpus.indexContent.slice(idx);
      const nextHeading = tail.slice(headingPrefix.length).search(/\r?\n## /);
      const section = nextHeading === -1 ? tail : tail.slice(0, headingPrefix.length + nextHeading);
      return new Set([...section.matchAll(/^\|\s*`(ADR-\d{3})`\s*\|/gm)].map((m) => m[1]));
    };

    const activeHubIds = extractSectionTableIds('## ✅ Active ADR Index');
    const archivedHubIds = extractSectionTableIds('## 📦 Archived ADR Index');
    if (!activeHubIds) {
      docViolations.push('docs/DECISIONS.md is missing "## ✅ Active ADR Index" table section.');
    } else {
      for (const id of activeAdrSet) {
        if (!activeHubIds.has(id)) {
          docViolations.push(`Active ADR "${id}" is missing from docs/DECISIONS.md Active ADR Index table.`);
        }
      }
      for (const id of activeHubIds) {
        if (!activeAdrSet.has(id)) {
          docViolations.push(`docs/DECISIONS.md Active ADR Index lists "${id}", which is not in active docs/decisions/*.md.`);
        }
      }
    }
    if (!archivedHubIds) {
      docViolations.push('docs/DECISIONS.md is missing "## 📦 Archived ADR Index" table section.');
    } else {
      for (const id of archivedAdrSet) {
        if (!archivedHubIds.has(id)) {
          docViolations.push(`Archived ADR "${id}" is missing from docs/DECISIONS.md Archived ADR Index table.`);
        }
      }
      for (const id of archivedHubIds) {
        if (!archivedAdrSet.has(id)) {
          docViolations.push(`docs/DECISIONS.md Archived ADR Index lists "${id}", which is not in docs/decisions/archive/*.md.`);
        }
      }
    }
  }
  return { fatalError: null, docViolations, requiredDocsCount: requiredDocs.length, decisionsCorpus };
}

function validateCoLocatedTestSuites(rootDir) {
  const docViolations = [];
  // 3. 100% Co-Located Test Suite Verification (Rule 3 / Rule 5)
  const coLocatedDirs = [
    'src/components',
    'src/hooks',
    'src/stores',
    'src/lib',
    'src/config',
    'src/workers',
    'src/app',
  ];
  const exemptCoLocatedFiles = new Set([
    'src/lib/gutenberg/index.ts',
    'src/lib/gutenberg/types.ts',
  ]);

  function verifyCoLocatedTests(dir) {
    const fullDir = path.join(rootDir, dir);
    if (!fs.existsSync(fullDir)) return;
    for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
      const fullPath = path.join(fullDir, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        verifyCoLocatedTests(relPath);
      } else if (
        (entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.tsx')) &&
        !entry.name.endsWith('.security.test.ts')
      ) {
        const baseNoTest = fullPath.replace(/\.test\.(ts|tsx)$/, '');
        const hasSource =
          fs.existsSync(`${baseNoTest}.ts`) ||
          fs.existsSync(`${baseNoTest}.tsx`) ||
          fs.existsSync(`${baseNoTest}.js`);
        if (!hasSource) {
          docViolations.push(
            `Orphan test suite "${relPath}" has no matching 1:1 source module (consolidate into its 1:1 co-located test file or remove).`
          );
        }
      } else if (
        /\.(ts|tsx)$/.test(entry.name) &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.test.tsx') &&
        !entry.name.endsWith('.spec.ts') &&
        !entry.name.endsWith('.spec.tsx') &&
        !entry.name.endsWith('.d.ts') &&
        !entry.name.endsWith('.types.ts') &&
        !exemptCoLocatedFiles.has(relPath)
      ) {
        const baseNoExt = fullPath.replace(/\.(ts|tsx)$/, '');
        const hasTest =
          fs.existsSync(`${baseNoExt}.test.ts`) || fs.existsSync(`${baseNoExt}.test.tsx`);
        if (!hasTest) {
          docViolations.push(
            `Missing mandatory co-located test suite for "${relPath}" (expected ${relPath.replace(/\.(ts|tsx)$/, '.test.$1')}).`
          );
        }
      }
    }
  }

  for (const dir of coLocatedDirs) {
    verifyCoLocatedTests(dir);
  }
  if (
    fs.existsSync(path.join(rootDir, 'src', 'proxy.ts')) &&
    !fs.existsSync(path.join(rootDir, 'src', 'proxy.test.ts'))
  ) {
    docViolations.push(
      'Missing mandatory co-located test suite for "src/proxy.ts" (expected src/proxy.test.ts).'
    );
  }
  if (
    fs.existsSync(path.join(rootDir, 'src', 'instrumentation.ts')) &&
    !fs.existsSync(path.join(rootDir, 'src', 'instrumentation.test.ts'))
  ) {
    docViolations.push(
      'Missing mandatory co-located test suite for "src/instrumentation.ts" (expected src/instrumentation.test.ts).'
    );
  }

  // Enforce 1:1 co-located *.test.ts coverage dynamically across scripts/ while exempting standalone dev/doc/build runners
  // (Dev/doc/build runners such as verify-build.js & generate-*.js are executed directly in Pass 4/5 to avoid circular Vitest invocation)
  const STANDALONE_RUNNER_SCRIPTS = new Set([
    'scripts/generate-architecture-matrix.js',
    'scripts/generate-changelog.js',
    'scripts/generate-contracts-docs.js',
    'scripts/generate-parser-docs.js',
    'scripts/generate-pwa-icons.js',
    'scripts/generate-quality-report.js',
    'scripts/generate-roadmap.js',
    'scripts/verify-build.js',
  ]);
  for (const scriptEntry of collectScriptFiles(rootDir)) {
    if (STANDALONE_RUNNER_SCRIPTS.has(scriptEntry.rel)) continue;
    const expectedTestRel = scriptEntry.rel.replace(/\.js$/, '.test.ts');
    if (!fs.existsSync(path.join(rootDir, expectedTestRel))) {
      docViolations.push(
        `Missing mandatory co-located pipeline test suite for "${scriptEntry.rel}" (expected ${expectedTestRel}).`
      );
    }
  }
  return docViolations;
}

function validateSqlTsSchemaParity(rootDir) {
  const docViolations = [];
  // 4. SQL Schema <-> TypeScript database.types.ts 1:1 Table & Column Parity Gate (Rule 9)
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const dbTypesPath = path.join(rootDir, 'src', 'types', 'database.types.ts');
  if (fs.existsSync(schemaPath) && fs.existsSync(dbTypesPath)) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    const dbTypesCode = fs.readFileSync(dbTypesPath, 'utf-8');

    // Extract SQL tables, columns, and non-TRIGGER RPC signatures via shared parser helper
    const sqlEntities = extractSqlSchemaEntities(schemaSql);
    const sqlTablesMap = sqlEntities.tableColumns;
    const sqlRpcMap = new Map(
      sqlEntities.functions
        .filter((fn) => fn.returnType !== 'TRIGGER')
        .map((fn) => [fn.rawName, fn])
    );

    // Extract TypeScript Database['public']['Tables'][<name>]['Row'] and Database['public']['Functions'] via Babel TS AST
    const tsTablesMap = new Map();
    const tsFunctionsMap = new Map();
    const getTsMemberKey = (member) =>
      member?.type === 'TSPropertySignature' && !member.computed
        ? member.key?.name || member.key?.value || null
        : null;
    const getTsMembers = (typeNode) => {
      if (!typeNode) return [];
      if (typeNode.type === 'TSInterfaceBody') return typeNode.body || [];
      if (typeNode.type === 'TSTypeLiteral') return typeNode.members || [];
      return [];
    };
    const findTsMemberType = (typeNode, targetKey) => {
      for (const member of getTsMembers(typeNode)) {
        if (getTsMemberKey(member) === targetKey) {
          return member.typeAnnotation?.typeAnnotation || null;
        }
      }
      return null;
    };

    try {
      const dbAst = parser.parse(dbTypesCode, {
        sourceType: 'module',
        plugins: ['typescript'],
      });
      let databaseTypeNode = null;
      for (const stmt of dbAst.program.body) {
        const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
        if (
          decl?.type === 'TSInterfaceDeclaration' &&
          decl.id?.name === 'Database'
        ) {
          databaseTypeNode = decl.body;
          break;
        }
        if (
          decl?.type === 'TSTypeAliasDeclaration' &&
          decl.id?.name === 'Database'
        ) {
          databaseTypeNode = decl.typeAnnotation;
          break;
        }
      }

      const publicNode = findTsMemberType(databaseTypeNode, 'public');
      const tablesNode = findTsMemberType(publicNode, 'Tables');
      for (const tableMember of getTsMembers(tablesNode)) {
        const tableName = getTsMemberKey(tableMember);
        if (!tableName) continue;
        const rowNode = findTsMemberType(tableMember.typeAnnotation?.typeAnnotation, 'Row');
        const allProps = new Set();
        const requiredProps = new Set();
        for (const colMember of getTsMembers(rowNode)) {
          const propName = getTsMemberKey(colMember);
          if (!propName) continue;
          allProps.add(propName);
          if (!colMember.optional) {
            requiredProps.add(propName);
          }
        }
        tsTablesMap.set(tableName, { allProps, requiredProps });
      }

      const functionsNode = findTsMemberType(publicNode, 'Functions');
      for (const fnMember of getTsMembers(functionsNode)) {
        const fnName = getTsMemberKey(fnMember);
        if (!fnName) continue;
        const fnDef = fnMember.typeAnnotation?.typeAnnotation;
        const argsNode = findTsMemberType(fnDef, 'Args');
        const returnsNode = findTsMemberType(fnDef, 'Returns');

        const recordTypeParams =
          argsNode?.typeArguments?.params || argsNode?.typeParameters?.params;
        const isEmptyRecord =
          argsNode?.type === 'TSTypeReference' &&
          argsNode.typeName?.name === 'Record' &&
          recordTypeParams?.[1]?.type === 'TSNeverKeyword';

        const argsProps = new Map();
        for (const argMember of getTsMembers(argsNode)) {
          const argName = getTsMemberKey(argMember);
          if (!argName) continue;
          argsProps.set(argName, { optional: Boolean(argMember.optional) });
        }

        let returnTableCols = null;
        if (
          returnsNode?.type === 'TSArrayType' &&
          returnsNode.elementType?.type === 'TSTypeLiteral'
        ) {
          returnTableCols = new Set();
          for (const retMember of getTsMembers(returnsNode.elementType)) {
            const retKey = getTsMemberKey(retMember);
            if (retKey) returnTableCols.add(retKey.toLowerCase());
          }
        }

        tsFunctionsMap.set(fnName, {
          argsIsEmptyRecord: isEmptyRecord || (argsNode?.type === 'TSTypeLiteral' && argsProps.size === 0),
          argsProps,
          returnTableCols,
        });
      }
    } catch (astErr) {
      docViolations.push(
        `Rule 9 Schema Drift: Failed to parse src/types/database.types.ts via Babel AST (${astErr.message}).`
      );
    }

    for (const [sqlTable, sqlCols] of sqlTablesMap.entries()) {
      const tsTable = tsTablesMap.get(sqlTable);
      if (!tsTable) {
        docViolations.push(
          `Rule 9 Schema Drift: Table "public.${sqlTable}" in supabase/schema.sql is missing from Database['public']['Tables'] in src/types/database.types.ts.`
        );
        continue;
      }
      for (const col of sqlCols) {
        if (!tsTable.allProps.has(col)) {
          docViolations.push(
            `Rule 9 Schema Drift: Column "public.${sqlTable}.${col}" in supabase/schema.sql is missing from Row interface in src/types/database.types.ts.`
          );
        }
      }
      for (const reqProp of tsTable.requiredProps) {
        if (!sqlCols.has(reqProp)) {
          docViolations.push(
            `Rule 9 Schema Drift: Required Row property "${sqlTable}.${reqProp}" in src/types/database.types.ts does not exist in supabase/schema.sql.`
          );
        }
      }
    }

    for (const tsTable of tsTablesMap.keys()) {
      if (!sqlTablesMap.has(tsTable)) {
        docViolations.push(
          `Rule 9 Schema Drift: Table "${tsTable}" in src/types/database.types.ts does not exist in supabase/schema.sql.`
        );
      }
    }

    // 4b. SQL RPC <-> TypeScript Database['public']['Functions'] Signature Parity Gate
    for (const [fnName, sqlFn] of sqlRpcMap.entries()) {
      const tsFn = tsFunctionsMap.get(fnName);
      if (!tsFn) {
        docViolations.push(
          `Rule 9 RPC Drift: Function "public.${fnName}" in supabase/schema.sql is missing from Database['public']['Functions'] in src/types/database.types.ts.`
        );
        continue;
      }
      if (sqlFn.params.length === 0) {
        if (!tsFn.argsIsEmptyRecord) {
          docViolations.push(
            `Rule 9 RPC Drift: Zero-arg function "public.${fnName}()" must declare Args: Record<string, never> or {} in src/types/database.types.ts.`
          );
        }
      } else {
        const sqlParamNames = new Set(sqlFn.params.map((p) => p.name));
        for (const sqlParam of sqlFn.params) {
          const tsArg = tsFn.argsProps.get(sqlParam.name);
          if (!tsArg) {
            docViolations.push(
              `Rule 9 RPC Drift: Parameter "${sqlParam.name}" of "public.${fnName}" is missing from Args in src/types/database.types.ts.`
            );
          } else if (!sqlParam.hasDefault && tsArg.optional) {
            docViolations.push(
              `Rule 9 RPC Drift: Required parameter "${sqlParam.name}" of "public.${fnName}" must not be optional in src/types/database.types.ts.`
            );
          }
        }
        for (const tsArgName of tsFn.argsProps.keys()) {
          if (!sqlParamNames.has(tsArgName.toLowerCase())) {
            docViolations.push(
              `Rule 9 RPC Drift: Parameter "${tsArgName}" in Database['public']['Functions']['${fnName}']['Args'] does not exist in supabase/schema.sql.`
            );
          }
        }
      }

      if (sqlFn.returnColumns !== null && tsFn.returnTableCols !== null) {
        const sqlRetSet = new Set(sqlFn.returnColumns);
        for (const col of sqlFn.returnColumns) {
          if (!tsFn.returnTableCols.has(col)) {
            docViolations.push(
              `Rule 9 RPC Drift: Return column "${col}" of "public.${fnName}" is missing from Returns in src/types/database.types.ts.`
            );
          }
        }
        for (const tsCol of tsFn.returnTableCols) {
          if (!sqlRetSet.has(tsCol)) {
            docViolations.push(
              `Rule 9 RPC Drift: Return column "${tsCol}" in Database['public']['Functions']['${fnName}']['Returns'] does not exist in supabase/schema.sql.`
            );
          }
        }
      }
    }

    for (const tsFnName of tsFunctionsMap.keys()) {
      if (!sqlRpcMap.has(tsFnName)) {
        docViolations.push(
          `Rule 9 RPC Drift: Function "${tsFnName}" in src/types/database.types.ts does not exist in supabase/schema.sql.`
        );
      }
    }
  }
  return docViolations;
}

function validateGraphContractsAndTouchpoints(rootDir, { decisionsCorpus }) {
  const docViolations = [];
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const { validAdrSet, retiredAdrSet, archivedAdrSet } = decisionsCorpus || {
    validAdrSet: new Set(),
    retiredAdrSet: new Set(),
    archivedAdrSet: new Set(),
  };
  // 5. Zero Circular Dependencies, Zero Parse Blindness, Layer Boundaries & Zero Orphaned Modules Gate (Rule 2)
  let depGraph = null;
  let crossBoundaryCatalog = null;
  let contractsCorpus = null;
  const contractedFilesSet = new Set();
  try {
    const {
      analyzeDependencyGraph,
      detectCircularDependencies,
      getAstParseErrors,
      detectLayerViolations,
      detectOrphanedModules,
      analyzeScriptsDependencyGraph,
      extractCrossBoundaryCouplingCatalog,
      TIER_1_CONTRACTED_MODULES,
      TIER_2_CONTRACTED_MODULES,
      TIER_3_CONTRACTED_MODULES,
      TIER_4_CONTRACTED_MODULES,
      extractBehavioralContractsCatalog,
      findOrphanedGeneratorLookupKeys,
      loadContractsCorpus,
    } = require('../ast-parser');
    depGraph = analyzeDependencyGraph(path.join(rootDir, 'src'), rootDir);
    const circularHealth = detectCircularDependencies(depGraph);
    const astParseErrors = getAstParseErrors(depGraph);
    const layerViolations = detectLayerViolations(depGraph);
    const orphanedModules = detectOrphanedModules(depGraph);
    const scriptsGraph = analyzeScriptsDependencyGraph(rootDir);
    crossBoundaryCatalog = extractCrossBoundaryCouplingCatalog(path.join(rootDir, 'src'), rootDir);
    const contractsCatalog = extractBehavioralContractsCatalog(path.join(rootDir, 'src'), rootDir);
    const orphanLookupKeys = findOrphanedGeneratorLookupKeys(
      rootDir,
      path.join(rootDir, 'src'),
      { crossBoundaryCatalog }
    );

    if (circularHealth.hasCycles || circularHealth.cycleCount > 0) {
      for (const cycle of circularHealth.cycles) {
        docViolations.push(`Circular module dependency detected: ${cycle.join(' -> ')}`);
      }
    }
    if (astParseErrors.length > 0) {
      for (const parseErr of astParseErrors) {
        docViolations.push(
          `Babel AST parse failure in "${parseErr.file}" (blinds static cycle/props analysis): ${parseErr.error}`
        );
      }
    }
    for (const sParseErr of [...scriptsGraph.parseErrors, ...crossBoundaryCatalog.parseErrors]) {
      docViolations.push(
        `Babel AST parse failure in cross-boundary/script scan "${sParseErr.file}": ${sParseErr.error}`
      );
    }
    for (const cParseErr of contractsCatalog.parseErrors) {
      docViolations.push(
        `Babel AST parse failure in system contracts scan "${cParseErr.file}": ${cParseErr.error}`
      );
    }
    for (const cIssue of contractsCatalog.validationIssues) {
      docViolations.push(
        `Invalid JSDoc contract tag in "${cIssue.file}": ${cIssue.message}`
      );
    }

    const contractsByFile = new Map(contractsCatalog.modules.map((m) => [m.file, m]));
    const tier1Set = new Set(TIER_1_CONTRACTED_MODULES);
    const tier2Set = new Set(TIER_2_CONTRACTED_MODULES);
    const tier3Set = new Set(TIER_3_CONTRACTED_MODULES);
    const tier4Set = new Set(TIER_4_CONTRACTED_MODULES);
    for (const protectedFile of PROTECTED_CONTRACTED_MODULES) {
      const entry = contractsByFile.get(protectedFile);
      if (
        !entry ||
        !entry.hasContract ||
        !entry.moduleContract ||
        !entry.moduleContract.scope ||
        entry.moduleContract.invariants.length === 0
      ) {
        const tierLabel = tier1Set.has(protectedFile)
          ? 'Tier-1'
          : tier2Set.has(protectedFile)
            ? 'Tier-2'
            : tier3Set.has(protectedFile)
              ? 'Tier-3'
              : tier4Set.has(protectedFile)
                ? 'Tier-4'
                : 'Protected';
        docViolations.push(
          `${tierLabel} protected module "${protectedFile}" is missing required @scope + @invariant JSDoc contract annotations.`
        );
      }
    }

    contractsCorpus = loadContractsCorpus(rootDir);
    const contractsHubContent = contractsCorpus.indexExists ? contractsCorpus.indexContent : null;
    const activeSectionStart =
      contractsHubContent !== null
        ? contractsHubContent.indexOf('## 🛡️ Active Behavioral Contracts')
        : -1;
    const pendingSectionStart =
      contractsHubContent !== null
        ? contractsHubContent.indexOf('## 📋 AST-Prioritized Pending Contract Queue')
        : -1;
    const activeContractsHubSection =
      contractsHubContent !== null &&
      activeSectionStart !== -1 &&
      pendingSectionStart > activeSectionStart
        ? contractsHubContent.slice(activeSectionStart, pendingSectionStart)
        : '';
    const activeSliceHeadingFiles = new Set();

    if (!contractsCorpus.indexExists || contractsCorpus.subDocs.length === 0) {
      docViolations.push(
        'Missing modular system contracts corpus (docs/SYSTEM_CONTRACTS.md + docs/contracts/*.md; run "npm run docs:contracts" or "npm run docs:sync").'
      );
    } else {
      if (!activeContractsHubSection) {
        docViolations.push(
          'docs/SYSTEM_CONTRACTS.md is missing expected Active Behavioral Contracts / Pending Contract Queue section boundaries (run "npm run docs:contracts").'
        );
      } else {
        const actualSliceNameSet = new Set(contractsCorpus.subDocs.map((d) => d.name));
        const linkedSliceNames = new Set();
        for (const slMatch of activeContractsHubSection.matchAll(
          /\]\(contracts\/([A-Za-z0-9_.-]+\.md)\)/g
        )) {
          linkedSliceNames.add(slMatch[1]);
          if (!actualSliceNameSet.has(slMatch[1])) {
            docViolations.push(
              `Broken contract slice TOC link "contracts/${slMatch[1]}" in docs/SYSTEM_CONTRACTS.md (target file missing under docs/contracts/).`
            );
          }
        }
        for (const actualName of actualSliceNameSet) {
          if (!linkedSliceNames.has(actualName)) {
            docViolations.push(
              `Orphan contract slice "docs/contracts/${actualName}" is not linked in docs/SYSTEM_CONTRACTS.md TOC (run "npm run docs:contracts").`
            );
          }
        }
      }

      for (const sliceDoc of contractsCorpus.subDocs) {
        for (const hMatch of sliceDoc.content.matchAll(/^#### \[`([^`]+)`\]\(/gm)) {
          const activeHeadingFile = hMatch[1];
          if (activeSliceHeadingFiles.has(activeHeadingFile)) {
            docViolations.push(
              `Duplicate active contract heading "${activeHeadingFile}" in ${sliceDoc.relPath} (run "npm run docs:contracts").`
            );
          }
          activeSliceHeadingFiles.add(activeHeadingFile);
          if (!contractsByFile.get(activeHeadingFile)?.hasContract) {
            docViolations.push(
              `Stale or uncontracted active heading "${activeHeadingFile}" in ${sliceDoc.relPath} (run "npm run docs:contracts" or "npm run docs:sync").`
            );
          }
        }
      }

      const expectedSummaryTokens = [
        `**Total Scanned Executable Modules**: \`${contractsCatalog.summary.totalModules}\``,
        `**Annotated Contract Modules**: \`${contractsCatalog.summary.contractedModules}\``,
        `= \`${contractsCatalog.protectedModules.length}\` Protected`,
        `**Extracted Module Invariants**: \`${contractsCatalog.summary.totalModuleInvariants}\``,
      ];
      for (const token of expectedSummaryTokens) {
        if (!contractsHubContent.includes(token)) {
          docViolations.push(
            `Stale contract summary metric in docs/SYSTEM_CONTRACTS.md: missing "${token}" (run "npm run docs:contracts" or "npm run docs:sync").`
          );
        }
      }

      // Verify relative Markdown links across docs/SYSTEM_CONTRACTS.md + docs/contracts/*.md
      const contractLinkExtRe = /\.(?:md|sql|ts|tsx|js|jsx|css|yml|yaml|json|png|svg|ico|webp)$/i;
      for (const cDoc of contractsCorpus.allDocs) {
        let inFence = false;
        for (const docLine of cDoc.content.split(/\r?\n/)) {
          if (docLine.trim().startsWith('```')) {
            inFence = !inFence;
            continue;
          }
          if (inFence) continue;
          for (const linkMatch of docLine.matchAll(
            /\]\((?:<([^>\r\n]+)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))\)/g
          )) {
            const rawTarget = linkMatch[1] || linkMatch[2];
            if (!rawTarget || /^(?:https?:|mailto:|file:|#)/i.test(rawTarget)) continue;
            const cleanTarget = rawTarget.split(/[?#]/)[0].replace(/\/$/, '');
            if (!cleanTarget || !contractLinkExtRe.test(cleanTarget)) continue;
            const resolved = path.resolve(path.dirname(cDoc.absPath), cleanTarget);
            if (!fs.existsSync(resolved)) {
              docViolations.push(
                `Broken relative link "${rawTarget}" in ${cDoc.relPath} (target not found on disk; run "npm run docs:contracts").`
              );
            }
          }
        }
      }
    }

    for (const mod of contractsCatalog.modules) {
      if (!mod.hasContract) continue;
      contractedFilesSet.add(mod.file);
      const allAdrs = [
        ...(mod.moduleContract?.adrs || []),
        ...mod.symbolContracts.flatMap((s) => s.adrs || []),
      ];
      for (const adrId of allAdrs) {
        if (!validAdrSet.has(adrId)) {
          docViolations.push(
            `Unknown @adr reference "${adrId}" in "${mod.file}" (not found in docs/DECISIONS.md).`
          );
        } else if (retiredAdrSet.has(adrId)) {
          docViolations.push(
            `Retired @adr reference "${adrId}" in "${mod.file}" (marked Status: Retired in docs/DECISIONS.md — update to active governing ADR).`
          );
        } else if (archivedAdrSet.has(adrId)) {
          docViolations.push(
            `Archived/Superseded @adr reference "${adrId}" in "${mod.file}" (lives in docs/decisions/archive/ — repoint to active canonical ADR).`
          );
        }
      }
      if (contractsCorpus.subDocs.length > 0 && !activeSliceHeadingFiles.has(mod.file)) {
        docViolations.push(
          `Contracted module "${mod.file}" is missing its active section heading in docs/contracts/*.md (run "npm run docs:contracts" or "npm run docs:sync").`
        );
      }
    }
    for (const orphanKey of orphanLookupKeys) {
      docViolations.push(
        `Orphaned generator lookup key "${orphanKey.key}" in ${orphanKey.mapName} (${orphanKey.file}): ${orphanKey.reason}`
      );
    }
    if (layerViolations.length > 0) {
      for (const violation of layerViolations) {
        docViolations.push(
          `Architectural layer boundary violation in "${violation.file}" -> "${violation.target}": ${violation.rule}`
        );
      }
    }
    if (orphanedModules.length > 0) {
      for (const orphan of orphanedModules) {
        docViolations.push(`Orphaned unreferenced module detected in src/: ${orphan}`);
      }
    }
    if (fs.existsSync(schemaPath)) {
      const schemaTablesSet = new Set(
        extractSqlSchemaEntities(fs.readFileSync(schemaPath, 'utf-8')).tableNames.map(
          (t) => `public.${t}`
        )
      );
      for (const tp of crossBoundaryCatalog.dbTouchpoints) {
        if (!schemaTablesSet.has(tp.table)) {
          docViolations.push(
            `Unknown Supabase table reference "${tp.table}" in [${tp.callers.join(', ')}] (missing from supabase/schema.sql).`
          );
        }
      }
    }
  } catch (err) {
    docViolations.push(`Failed to analyze AST dependency graph for cycles/orphans: ${err.message}`);
  }
  return {
    docViolations,
    depGraph,
    crossBoundaryCatalog,
    contractsCorpus,
    contractedFilesSet,
  };
}

module.exports = {
  validateGovernanceAndAdrLedger,
  validateCoLocatedTestSuites,
  validateSqlTsSchemaParity,
  validateGraphContractsAndTouchpoints,
};
