const fs = require('fs');
const path = require('path');
const {
  CONTRACT_LAYER_ORDER,
  compareCodepoint,
  analyzeDependencyGraph,
  analyzeScriptsDependencyGraph,
  extractCrossBoundaryCouplingCatalog,
  extractEnvironmentDependencyCatalog,
  extractTestsFromSourceAst,
  extractBehavioralContractsCatalog,
  loadDecisionsCorpus,
} = require('./lib/ast-parser');

const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');
const contractsDirPath = path.join(rootDir, 'docs', 'contracts');

const CONTRACT_SLICE_SPECS = [
  {
    file: 'docs/contracts/edge-and-api.md',
    slug: 'edge-and-api.md',
    title: 'Edge Proxy, API Routes & App Router Pages',
    layers: ['Edge Proxy & API Routes', 'App Router Pages & Layouts'],
    summary:
      'Edge middleware (`src/proxy.ts`), server instrumentation (`src/instrumentation.ts`), Next.js API & asset route handlers, `next.config.ts`, `public/sw.js`, and App Router layouts/pages.',
  },
  {
    file: 'docs/contracts/domain-engines.md',
    slug: 'domain-engines.md',
    title: 'Domain Engines, Adapters & Sync Libraries',
    layers: ['Domain Engines & Adapters'],
    summary:
      'Pure copyright, catalog, Gutenberg/EPUB, R2 client, CSP, offline IndexedDB, and cloud sync engines.',
  },
  {
    file: 'docs/contracts/stores-and-workers.md',
    slug: 'stores-and-workers.md',
    title: 'Zustand Stores, Web Workers & Config/Type Contracts',
    layers: ['State Stores (Zustand)', 'Web Workers', 'Config & Type Contracts'],
    summary:
      'Client Zustand state stores, off-thread Gutenberg Web Worker, design/routing configs, and canonical TypeScript models.',
  },
  {
    file: 'docs/contracts/hooks-and-queries.md',
    slug: 'hooks-and-queries.md',
    title: 'Custom React Hooks & TanStack Queries',
    layers: ['React Hooks & Queries'],
    summary:
      'TanStack Query hooks, Focus Reader controllers, offline/network hooks, and collection orchestration hooks.',
  },
  {
    file: 'docs/contracts/ui-components.md',
    slug: 'ui-components.md',
    title: 'UI & Feature Components',
    layers: ['UI & Feature Components'],
    summary:
      'Contracted Focus Reader, Compendium, Account, Auth, Fellowship, and Catalog UI components.',
  },
  {
    file: 'docs/contracts/cli-and-governance.md',
    slug: 'cli-and-governance.md',
    title: 'CLI Ingestion Pipelines & Security Governance',
    layers: ['CLI Pipelines & Governance'],
    summary:
      'Gutenberg/R2/Wikidata/Quote CLI scripts, custom ESLint security rules, stateless SAST validators, and AST parsers.',
  },
];

const layerToSliceSpec = new Map();
for (const spec of CONTRACT_SLICE_SPECS) {
  for (const layerName of spec.layers) {
    layerToSliceSpec.set(layerName, spec);
  }
}

function formatRepoLink(relPath, prefix) {
  const dest = `${prefix}${relPath}`;
  return dest.includes('(') || dest.includes(')') ? `<${dest}>` : dest;
}

/**
 * Escapes Markdown table pipe characters and collapses newlines for single-line cells.
 */
function escapeCell(value) {
  return String(value || '')
    .split('|')
    .join('&#124;')
    .replace(/\r?\n/g, ' ')
    .trim();
}

/**
 * Resolves exact co-located primary and security test files plus AST test counts.
 */
function resolveCoLocatedTestMetrics(relPath) {
  const baseNoExt = relPath.replace(/\.(ts|tsx|js|jsx)$/, '');
  let primaryCandidates;
  if (relPath === 'public/sw.js') {
    primaryCandidates = ['src/test/service-worker.test.ts'];
  } else if (relPath === 'next.config.ts') {
    primaryCandidates = ['scripts/lib/sast-validators.test.ts'];
  } else if (relPath.endsWith('.js')) {
    primaryCandidates = [`${baseNoExt}.test.ts`];
  } else {
    primaryCandidates = [`${baseNoExt}.test.ts`, `${baseNoExt}.test.tsx`];
  }

  let primaryTest = null;
  let primaryCount = 0;
  for (const cand of primaryCandidates) {
    const abs = path.join(rootDir, cand);
    if (fs.existsSync(abs)) {
      primaryTest = cand;
      const content = fs.readFileSync(abs, 'utf-8');
      primaryCount = extractTestsFromSourceAst(content).length;
      break;
    }
  }

  let securityTest = null;
  let securityCount = 0;
  const secCand = `${baseNoExt}.security.test.ts`;
  const secAbs = path.join(rootDir, secCand);
  if (fs.existsSync(secAbs)) {
    securityTest = secCand;
    securityCount = extractTestsFromSourceAst(fs.readFileSync(secAbs, 'utf-8')).length;
  }

  return {
    primaryTest,
    primaryCount,
    securityTest,
    securityCount,
    totalTests: primaryCount + securityCount,
  };
}

/**
 * Indexes per-file AST blast radius, cross-boundary touchpoints, and env bindings.
 */
function buildModuleContextIndex() {
  const depGraph = analyzeDependencyGraph(srcDir, rootDir);
  const scriptsGraph = analyzeScriptsDependencyGraph(rootDir);
  const crossBoundary = extractCrossBoundaryCouplingCatalog(srcDir, rootDir);
  const envVars = extractEnvironmentDependencyCatalog(rootDir, srcDir);

  const contextByFile = new Map();
  const ensureCtx = (fileRel) => {
    if (!contextByFile.has(fileRel)) {
      contextByFile.set(fileRel, {
        runtimeCallers: [],
        typeOnlyCallers: [],
        runtimeDeps: [],
        typeOnlyDeps: [],
        dbTables: new Set(),
        rpcs: new Set(),
        apiRoutes: new Set(),
        signalsEmitted: new Set(),
        signalsSubscribed: new Set(),
        storagePersisted: new Set(),
        storageWritten: new Set(),
        storageRead: new Set(),
        envVars: new Set(),
        scriptHelpers: new Set(),
      });
    }
    return contextByFile.get(fileRel);
  };

  for (const [fileRel, node] of depGraph.entries()) {
    const ctx = ensureCtx(fileRel);
    ctx.runtimeCallers = [...(node.runtimeConsumedBy || [])];
    ctx.typeOnlyCallers = [...(node.typeOnlyConsumedBy || [])];
    ctx.runtimeDeps = [...(node.resolvedRuntimeImports || [])];
    ctx.typeOnlyDeps = [...(node.typeOnlyImports || [])];
  }

  for (const sNode of scriptsGraph.nodes) {
    const ctx = ensureCtx(sNode.file);
    ctx.runtimeCallers = [...(sNode.consumedBy || [])];
    ctx.runtimeDeps = [...(sNode.requires || [])];
    for (const helper of sNode.requires || []) {
      ctx.scriptHelpers.add(helper);
    }
  }

  for (const item of crossBoundary.dbTouchpoints) {
    for (const caller of item.callers) {
      ensureCtx(caller).dbTables.add(item.table);
    }
  }
  for (const item of crossBoundary.rpcCallers) {
    for (const caller of item.callers) {
      ensureCtx(caller).rpcs.add(item.rpc);
    }
  }
  for (const item of crossBoundary.apiRouteCallers) {
    for (const caller of item.callers) {
      ensureCtx(caller).apiRoutes.add(item.route);
    }
  }
  for (const sig of crossBoundary.signalChannels) {
    const label = `${sig.kind}:${sig.name}`;
    for (const em of sig.emitters) {
      ensureCtx(em).signalsEmitted.add(label);
    }
    for (const sub of sig.subscribers) {
      ensureCtx(sub).signalsSubscribed.add(label);
    }
  }
  for (const st of crossBoundary.storageKeyBindings) {
    for (const p of st.persistedBy) ensureCtx(p).storagePersisted.add(st.key);
    for (const w of st.writers) ensureCtx(w).storageWritten.add(st.key);
    for (const r of st.readers) ensureCtx(r).storageRead.add(st.key);
  }
  for (const envEntry of envVars) {
    for (const consumer of envEntry.consumers) {
      if (
        consumer.startsWith('src/') ||
        consumer.startsWith('scripts/') ||
        consumer === 'next.config.ts' ||
        consumer === 'public/sw.js'
      ) {
        ensureCtx(consumer).envVars.add(envEntry.name);
      }
    }
  }

  return contextByFile;
}

/**
 * Formats a compact, readable summary of cross-boundary touchpoints for a module.
 */
function formatTouchpointsList(ctx, modFile = '') {
  const parts = [];
  if (ctx.dbTables.size > 0) {
    parts.push(`DB Tables: ${Array.from(ctx.dbTables).sort(compareCodepoint).map((t) => `\`${t}\``).join(', ')}`);
  }
  if (ctx.rpcs.size > 0) {
    parts.push(`RPCs: ${Array.from(ctx.rpcs).sort(compareCodepoint).map((r) => `\`${r.endsWith('()') ? r : `${r}()`}\``).join(', ')}`);
  }
  if (ctx.apiRoutes.size > 0) {
    parts.push(`API Calls: ${Array.from(ctx.apiRoutes).sort(compareCodepoint).map((a) => `\`${a}\``).join(', ')}`);
  }
  if (ctx.signalsEmitted.size > 0 || ctx.signalsSubscribed.size > 0) {
    const sigItems = [];
    if (ctx.signalsEmitted.size > 0) {
      sigItems.push(`emits ${Array.from(ctx.signalsEmitted).sort(compareCodepoint).map((s) => `\`${s}\``).join(', ')}`);
    }
    if (ctx.signalsSubscribed.size > 0) {
      sigItems.push(`listens ${Array.from(ctx.signalsSubscribed).sort(compareCodepoint).map((s) => `\`${s}\``).join(', ')}`);
    }
    parts.push(`Signals: ${sigItems.join('; ')}`);
  }
  const storageKeys = new Set([
    ...ctx.storagePersisted,
    ...ctx.storageWritten,
    ...ctx.storageRead,
  ]);
  if (storageKeys.size > 0) {
    parts.push(`Storage/Cookies: ${Array.from(storageKeys).sort(compareCodepoint).map((k) => `\`${k}\``).join(', ')}`);
  }
  if (ctx.envVars.size > 0) {
    parts.push(`Env Vars: ${Array.from(ctx.envVars).sort(compareCodepoint).map((v) => `\`${v}\``).join(', ')}`);
  }
  if (modFile.startsWith('scripts/') && ctx.scriptHelpers && ctx.scriptHelpers.size > 0) {
    parts.push(`Helpers: ${Array.from(ctx.scriptHelpers).sort(compareCodepoint).map((h) => `\`${h}\``).join(', ')}`);
  }
  return parts;
}

/**
 * Scores unannotated modules by AST fan-in blast radius and cross-boundary exposure.
 */
function computePriorityScore(mod, ctx) {
  const boundaryCount =
    ctx.dbTables.size +
    ctx.rpcs.size +
    ctx.apiRoutes.size +
    ctx.signalsEmitted.size +
    ctx.signalsSubscribed.size +
    ctx.storagePersisted.size +
    ctx.storageWritten.size +
    ctx.storageRead.size +
    ctx.envVars.size;

  let layerWeight = 0;
  if (
    mod.layer === 'Edge Proxy & API Routes' ||
    mod.layer === 'State Stores (Zustand)' ||
    mod.layer === 'Domain Engines & Adapters'
  ) {
    layerWeight = 4;
  } else if (
    mod.layer === 'React Hooks & Queries' ||
    mod.layer === 'Web Workers' ||
    mod.layer === 'CLI Pipelines & Governance'
  ) {
    layerWeight = 3;
  } else if (mod.layer === 'App Router Pages & Layouts') {
    layerWeight = 2;
  }

  const isStatelessUiAtom =
    mod.file.startsWith('src/components/ui/') && boundaryCount === 0;
  const callerWeight = isStatelessUiAtom
    ? Math.min(ctx.runtimeCallers.length, 6) * 2
    : ctx.runtimeCallers.length * 2;
  const isOrchestrationLayer =
    !mod.file.startsWith('src/components/ui/') &&
    (mod.layer === 'UI & Feature Components' ||
      mod.layer === 'React Hooks & Queries' ||
      mod.layer === 'App Router Pages & Layouts');
  const orchestrationBonus = isOrchestrationLayer
    ? Math.min(Math.floor((ctx.runtimeDeps?.length || 0) / 4), 4) * 2
    : 0;

  return boundaryCount * 4 + callerWeight + ctx.typeOnlyCallers.length + layerWeight + orchestrationBonus;
}

/**
 * Generates the living docs/SYSTEM_CONTRACTS.md hub + 6 modular docs/contracts/*.md slices from Babel AST.
 */
function generateContractsCorpus() {
  const contracts = extractBehavioralContractsCatalog(srcDir, rootDir);
  const contextByFile = buildModuleContextIndex();
  const decisionsCorpus = loadDecisionsCorpus(rootDir);
  const adrRelLinkMap = new Map(
    decisionsCorpus.adrs.map((entry) => [entry.id, entry.relPath.replace(/^docs\//, '')])
  );
  const formatHubAdrLink = (adr) => `[${adr}](${adrRelLinkMap.get(adr) || 'DECISIONS.md'})`;
  const formatSliceAdrLink = (adr) => `[${adr}](../${adrRelLinkMap.get(adr) || 'DECISIONS.md'})`;
  const lines = [];

  lines.push(
    '# Bookarium System Contracts & Behavioral Invariants (AST-Compiled)',
    '',
    '> **Auto-Generated Living Specification (Hub + `6` Modular Slices)**: This hub and its `docs/contracts/*.md` layer slices are 100% compiled by [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js) using [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js). Never edit these files directly — author `@scope`, `@invariant`, `@rationale` (`@why`), and `@adr` JSDoc tags in source files and run `npm run docs:contracts` (or `npm run docs:sync`).',
    '',
    'While [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) (and its modular subsystem slices under `docs/architecture/`) maps structural topology and [`docs/DECISIONS.md`](DECISIONS.md) records historical architectural decisions, **`SYSTEM_CONTRACTS.md`** documents **code-level intent**: what each module owns, which invariants must never be broken, why non-obvious constraints exist, its live caller blast radius, and its co-located test contract.',
    '',
    '---',
    '',
    '## 📐 Writing Contract JSDoc Annotations',
    '',
    'Annotate a module header (above imports or tagged `@module`) or an exported function/class/type directly in `src/` or `scripts/**/*.js`:',
    '',
    '```ts',
    '/**',
    ' * @scope Intended ownership boundary and responsibilities for this module or symbol.',
    ' * @invariant Hard rule, ordering constraint, or security guarantee that must never regress.',
    ' * @invariant Additional repeatable @invariant tags become separate enforceable bullets.',
    ' * @rationale Why the code is shaped this exact way (database index behavior, SSR races, browser quirks).',
    ' * @adr ADR-070, ADR-080',
    ' */',
    '```',
    '',
    '> **Zero-Debt Authoring Rule**: Prefer citing exported constant or symbol identifiers (e.g., `MAX_ANNOTATION_TEXT_LENGTH`, `PASSIVE_SYNC_COOLDOWN_MS`, `QUOTE_POOL_SETTLE_TIMEOUT_MS`) inside `@invariant` tags instead of duplicating mutable numeric literals, and update existing tags incrementally when modifying those modules.',
    '',
    '---',
    '',
    '## 📊 Contract Coverage Telemetry (Across All Executable Modules)',
    '',
    `- **Total Scanned Executable Modules**: \`${contracts.summary.totalModules}\` (\`src/**\`, \`scripts/**/*.js\`, \`next.config.ts\`, \`public/sw.js\`)`,
    `- **Annotated Contract Modules**: \`${contracts.summary.contractedModules}\` (**${contracts.summary.coveragePct}%** coverage; \`${contracts.tier1ProtectedModules.length}\` Tier-1 + \`${contracts.tier2ProtectedModules.length}\` Tier-2 + \`${contracts.tier3ProtectedModules.length}\` Tier-3 + \`${contracts.tier4ProtectedModules.length}\` Tier-4 = \`${contracts.protectedModules.length}\` Protected)`,
    `- **Extracted Module Invariants**: \`${contracts.summary.totalModuleInvariants}\``,
    `- **Symbol-Level Contracts**: \`${contracts.summary.totalSymbolContracts}\``,
    `- **Pending Annotation Queue**: \`${contracts.summary.uncontractedModules}\` *(auto-ranked below by AST blast radius & external boundary exposure)*`,
    '',
    '| Architectural Layer | Total Modules | Contracted | Pending | Coverage | Contract Slice |',
    '| :--- | :---: | :---: | :---: | :---: | :--- |'
  );

  for (const row of contracts.summary.byLayer) {
    const pct = row.total > 0 ? ((row.contracted / row.total) * 100).toFixed(1) : '0.0';
    const slice = layerToSliceSpec.get(row.layer);
    const sliceCell = slice ? `[\`contracts/${slice.slug}\`](contracts/${slice.slug})` : '—';
    lines.push(
      `| **${row.layer}** | \`${row.total}\` | \`${row.contracted}\` | \`${row.pending}\` | ${pct}% | ${sliceCell} |`
    );
  }

  const contractedModules = contracts.modules.filter((m) => m.hasContract);
  const byLayer = new Map(CONTRACT_LAYER_ORDER.map((l) => [l, []]));
  for (const mod of contractedModules) {
    if (!byLayer.has(mod.layer)) byLayer.set(mod.layer, []);
    byLayer.get(mod.layer).push(mod);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🛡️ Active Behavioral Contracts & Invariants',
    '',
    `Full per-module behavioral contracts (\`${contractedModules.length}\` contracted modules) are sharded across **${CONTRACT_SLICE_SPECS.length} focused layer slices** under \`docs/contracts/*.md\` for fast targeted reading:`,
    '',
    '| Slice Document | Architectural Layers | Contracted Modules | Scope Summary |',
    '| :--- | :--- | :---: | :--- |'
  );

  const subFiles = new Map();
  const emptyCtx = () => ({
    runtimeCallers: [],
    typeOnlyCallers: [],
    runtimeDeps: [],
    typeOnlyDeps: [],
    dbTables: new Set(),
    rpcs: new Set(),
    apiRoutes: new Set(),
    signalsEmitted: new Set(),
    signalsSubscribed: new Set(),
    storagePersisted: new Set(),
    storageWritten: new Set(),
    storageRead: new Set(),
    envVars: new Set(),
    scriptHelpers: new Set(),
  });

  for (const spec of CONTRACT_SLICE_SPECS) {
    let sliceCount = 0;
    const sliceLines = [
      `# System Contracts — ${spec.title}`,
      '',
      '[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)',
      '',
      `> **Auto-Generated Contract Slice**: Compiled by [\`scripts/generate-contracts-docs.js\`](../../scripts/generate-contracts-docs.js) (\`npm run docs:contracts\` / \`npm run docs:sync\`). ${spec.summary}`,
      '',
    ];

    for (const layerName of CONTRACT_LAYER_ORDER) {
      if (!spec.layers.includes(layerName)) continue;
      const items = byLayer.get(layerName) || [];
      if (items.length === 0) continue;
      sliceCount += items.length;

      sliceLines.push(`### Layer: ${layerName} (${items.length} Contracted)`, '');

      for (const mod of items) {
        const ctx = contextByFile.get(mod.file) || emptyCtx();
        const testMetrics = resolveCoLocatedTestMetrics(mod.file);
        const tierBadge = mod.isTier1Protected
          ? ' *(Tier-1 Protected)*'
          : mod.isTier2Protected
            ? ' *(Tier-2 Protected)*'
            : mod.isTier3Protected
              ? ' *(Tier-3 Protected)*'
              : mod.isTier4Protected
                ? ' *(Tier-4 Protected)*'
                : '';
        const mc = mod.moduleContract;

        sliceLines.push(`#### [\`${mod.file}\`](${formatRepoLink(mod.file, '../../')})${tierBadge}`, '');

        if (mc) {
          if (mc.scope) {
            sliceLines.push(`- **Intended Scope (` + '`@scope`' + `)**: ${mc.scope}`);
          }
          if (mc.invariants.length > 0) {
            sliceLines.push(`- **Behavioral Invariants (` + '`@invariant`' + `)**:`);
            for (const inv of mc.invariants) {
              sliceLines.push(`  - ${inv}`);
            }
          }
          if (mc.rationales.length > 0) {
            sliceLines.push(`- **Design Rationale (` + '`@rationale`' + `)**:`);
            for (const rat of mc.rationales) {
              sliceLines.push(`  - ${rat}`);
            }
          }
          if (mc.adrs.length > 0) {
            const adrLinks = mc.adrs.map(formatSliceAdrLink).join(', ');
            sliceLines.push(`- **Governing Decisions (` + '`@adr`' + `)**: ${adrLinks}`);
          }
        }

        const callersSummary =
          ctx.runtimeCallers.length === 0 && ctx.typeOnlyCallers.length === 0
            ? 'Entrypoint / zero static importers'
            : `${ctx.runtimeCallers.length} runtime, ${ctx.typeOnlyCallers.length} type-only (${[
                ...ctx.runtimeCallers
                  .slice(0, 4)
                  .map((c) => `[\`${c}\`](${formatRepoLink(c, '../../')})`),
                ...ctx.typeOnlyCallers
                  .slice(0, 2)
                  .map((c) => `[\`${c}\`](${formatRepoLink(c, '../../')}) *(type)*`),
              ].join(', ')}${ctx.runtimeCallers.length > 4 || ctx.typeOnlyCallers.length > 2 ? ', …' : ''})`;
        sliceLines.push(`- **AST Blast Radius**: ${callersSummary}`);

        const touchpoints = formatTouchpointsList(ctx, mod.file);
        sliceLines.push(
          `- **Cross-Boundary Coupling**: ${touchpoints.length > 0 ? touchpoints.join(' · ') : 'No direct cross-boundary I/O (delegated or pure)'}`
        );

        if (testMetrics.primaryTest) {
          const secPart = testMetrics.securityTest
            ? ` + [\`${testMetrics.securityTest}\`](${formatRepoLink(testMetrics.securityTest, '../../')}) (${testMetrics.securityCount})`
            : '';
          const primaryTestLabel = testMetrics.primaryCount === 1 ? 'test' : 'tests';
          sliceLines.push(
            `- **Test Contract**: [\`${testMetrics.primaryTest}\`](${formatRepoLink(testMetrics.primaryTest, '../../')}) (${testMetrics.primaryCount} ${primaryTestLabel})${secPart}`
          );
        } else {
          sliceLines.push('- **Test Contract**: _Covered via runtime/verification harness_');
        }

        if (mod.symbolContracts.length > 0) {
          sliceLines.push('', '**Exported & Symbol-Level Contracts:**', '');
          sliceLines.push('| Symbol | Signature | Scope / Invariants / Rationale |');
          sliceLines.push('| :--- | :--- | :--- |');
          for (const sym of mod.symbolContracts) {
            const descParts = [];
            if (sym.scope) descParts.push(`**Scope**: ${sym.scope}`);
            if (sym.invariants.length > 0) {
              descParts.push(`**Invariants**: ${sym.invariants.join(' • ')}`);
            }
            if (sym.rationales.length > 0) {
              descParts.push(`**Why**: ${sym.rationales.join(' • ')}`);
            }
            if (sym.adrs.length > 0) {
              const symAdrLinks = sym.adrs.map(formatSliceAdrLink).join(', ');
              descParts.push(`*(${symAdrLinks})*`);
            }
            const visTag = sym.exported ? '' : ' *(internal)*';
            sliceLines.push(
              `| \`${escapeCell(sym.name)}\`${visTag} | \`${escapeCell(sym.signature)}\` | ${escapeCell(descParts.join(' '))} |`
            );
          }
        }

        sliceLines.push('');
      }
    }

    subFiles.set(spec.file, `${sliceLines.join('\n').replace(/\r\n/g, '\n').trimEnd()}\n`);
    lines.push(
      `| [\`contracts/${spec.slug}\`](contracts/${spec.slug}) | ${spec.layers.join(', ')} | \`${sliceCount}\` | ${spec.summary} |`
    );
  }
  // Keep helper referenced cleanly for hub-level ADR badges if added later
  void formatHubAdrLink;
  lines.push('');

  // Pending Priority Queue across remaining unannotated modules
  const uncontracted = contracts.modules
    .filter((m) => !m.hasContract)
    .map((mod) => {
      const ctx = contextByFile.get(mod.file) || {
        runtimeCallers: [],
        typeOnlyCallers: [],
        runtimeDeps: [],
        typeOnlyDeps: [],
        dbTables: new Set(),
        rpcs: new Set(),
        apiRoutes: new Set(),
        signalsEmitted: new Set(),
        signalsSubscribed: new Set(),
        storagePersisted: new Set(),
        storageWritten: new Set(),
        storageRead: new Set(),
        envVars: new Set(),
        scriptHelpers: new Set(),
      };
      return {
        mod,
        ctx,
        score: computePriorityScore(mod, ctx),
        touchpoints: formatTouchpointsList(ctx, mod.file),
      };
    })
    .sort((a, b) => b.score - a.score || compareCodepoint(a.mod.file, b.mod.file));

  lines.push(
    '---',
    '',
    `## 📋 AST-Prioritized Pending Contract Queue (${uncontracted.length} Modules)`,
    '',
    'Unannotated modules ranked automatically by AST **fan-in blast radius** and **cross-boundary exposure** (`Supabase DB`, `RPC`, `/api/*`, `CustomEvent`/`BroadcastChannel`, `localStorage`/Cookies, `process.env.*`):',
    ''
  );

  const highPriority = uncontracted.filter((item) => item.score >= 8);
  const standardPriority = uncontracted.filter((item) => item.score < 8);

  const renderPriorityRows = (items, emptyLabel) => {
    const out = [
      '| Priority Score | Module | Layer | Callers (Runtime / Type) | Cross-Boundary Touchpoints |',
      '| :---: | :--- | :--- | :---: | :--- |',
    ];
    for (const item of items) {
      const tpSummary =
        item.touchpoints.length > 0 ? escapeCell(item.touchpoints.join(' · ')) : emptyLabel;
      out.push(
        `| \`${item.score}\` | [\`${item.mod.file}\`](${item.mod.file.includes('(') || item.mod.file.includes(')') ? `<../${item.mod.file}>` : `../${item.mod.file}`}) | ${item.mod.layer} | \`${item.ctx.runtimeCallers.length}\` / \`${item.ctx.typeOnlyCallers.length}\` | ${tpSummary} |`
      );
    }
    return out;
  };

  if (highPriority.length > 0) {
    lines.push(
      `### High-Coupling Priority Candidates (${highPriority.length} Modules, Score >= 8)`,
      '',
      ...renderPriorityRows(highPriority.slice(0, 50), 'Pure / internal')
    );
    if (highPriority.length > 50) {
      lines.push(
        '',
        `<details><summary>Remaining ${highPriority.length - 50} high-coupling candidates</summary>`,
        '',
        ...renderPriorityRows(highPriority.slice(50), 'Pure / internal'),
        '',
        '</details>'
      );
    }
    lines.push('');
  }

  if (standardPriority.length > 0) {
    lines.push(
      `<details><summary>Standard & Leaf Modules Pending Optional Annotation (${standardPriority.length} Modules)</summary>`,
      '',
      ...renderPriorityRows(standardPriority, 'Leaf / pure'),
      '',
      '</details>',
      ''
    );
  }

  lines.push(
    '---',
    '',
    '## 🔒 Verification & Compliance',
    '',
    'This living contract reference (`docs/SYSTEM_CONTRACTS.md` + `docs/contracts/*.md`) is compiled in **Pass 4** and validated bidirectionally in **Pass 5 of the 7-Gateway Quality Engine** (`npm run verify`, `npm run security:audit`) alongside Tier-1..Tier-4 protected module preservation and `ADR-XXX` cross-reference checks (`ADR-081`).',
    ''
  );

  return {
    indexContent: `${lines.join('\n').replace(/\r\n/g, '\n').trimEnd()}\n`,
    subFiles,
  };
}

const { indexContent, subFiles } = generateContractsCorpus();
const normalizeLineEndings = (text) => String(text || '').replace(/\r\n/g, '\n').trim();

function writeContractsFileIdempotent(relPath, content) {
  const absPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const existing = fs.existsSync(absPath) ? fs.readFileSync(absPath, 'utf-8') : '';
  if (existing && normalizeLineEndings(content) === normalizeLineEndings(existing)) {
    return false;
  }
  fs.writeFileSync(absPath, content, 'utf-8');
  return true;
}

let changedCount = 0;
if (writeContractsFileIdempotent('docs/SYSTEM_CONTRACTS.md', indexContent)) {
  changedCount++;
}
fs.mkdirSync(contractsDirPath, { recursive: true });
for (const [relPath, sliceContent] of subFiles.entries()) {
  if (writeContractsFileIdempotent(relPath, sliceContent)) {
    changedCount++;
  }
}
const expectedSliceNames = new Set(Array.from(subFiles.keys()).map((rel) => path.basename(rel)));
for (const entry of fs.readdirSync(contractsDirPath, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.md') && !expectedSliceNames.has(entry.name)) {
    fs.unlinkSync(path.join(contractsDirPath, entry.name));
    changedCount++;
  }
}

if (changedCount === 0) {
  console.log(
    `✔ [IDEMPOTENT] docs/SYSTEM_CONTRACTS.md + ${subFiles.size} docs/contracts/*.md contracts unchanged. Preserving existing files.`
  );
} else {
  console.log(
    `✔ [SUCCESS] Living docs/SYSTEM_CONTRACTS.md hub + ${subFiles.size} docs/contracts/*.md slices generated successfully from AST.`
  );
}
