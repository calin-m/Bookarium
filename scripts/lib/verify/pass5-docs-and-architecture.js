/**
 * @module scripts/lib/verify/pass5-docs-and-architecture
 * @scope Pass 5 Gate 6 semantic documentation and architecture parity module exporting `countRepoTestSuites` and `validateSemanticDocsAndArchitectureParity`.
 * @invariant Enforce valid `npm run` commands, relative links, dead-path bans, GitHub template parity, V8 threshold/suite/index/jurisdiction count parity, bidirectional `docs/ARCHITECTURE.md`↔`docs/architecture/*.md` TOC & corpus parity, Service Worker `CACHE_NAME`/version parity across architecture corpus, `README.md`, and `docs/INFRASTRUCTURE.md`, Mermaid diagram validity, workflow/cron/SHA-pin parity, and `ci.yml` generated-artifact circular parity + mandatory `.husky/pre-commit` (`approval-gate.js`, `verify-build.js`/`security:audit`, `typecheck`, `lint`) and optional `.husky/pre-push` (full `verify-build.js` without `--security-only`/`--fast`) bindings with zero `exec`/`execSync` calls.
 * @rationale Isolating the 970-line Gate 6 semantic parity suite keeps `verify-build.js` maintainable and allows direct fixture testing of `countRepoTestSuites` and doc parity rules.
 * @adr ADR-073, ADR-079, ADR-080, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const {
  validatePreCommitHookContent,
  validatePrePushHookContent,
} = require('../../approval-gate');
const {
  extractRuntimeSpecConstants,
  extractSqlSchemaEntities,
  extractWorkflowSpecCatalog,
  loadArchitectureCorpus,
} = require('../ast-parser');

function countRepoTestSuites(dir) {
  let count = 0;
  if (!fs.existsSync(dir)) return count;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countRepoTestSuites(full);
    else if (entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.tsx')) count += 1;
  }
  return count;
}

function validateSemanticDocsAndArchitectureParity(
  rootDir,
  { depGraph = null, crossBoundaryCatalog = null, contractsCorpus = null } = {}
) {
  const docViolations = [];
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  // 6. Semantic Documentation & Generator Completeness Parity (Rule 1 & Rule 2)
  const pkgJsonPath = path.join(rootDir, 'package.json');
  const validNpmScripts = new Set();
  if (fs.existsSync(pkgJsonPath)) {
    const pkgData = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
    for (const scriptKey of Object.keys(pkgData.scripts || {})) {
      validNpmScripts.add(scriptKey);
    }
  }

  const actualSuiteCount =
    countRepoTestSuites(path.join(rootDir, 'src')) +
    countRepoTestSuites(path.join(rootDir, 'scripts'));

  const semanticDocFiles = [
    'README.md',
    'DEVELOPMENT.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'docs/CODEBASE_MAP.md',
    'docs/PIPELINE_GUIDE.md',
    'docs/GITHUB_ACTIONS.md',
    'docs/INFRASTRUCTURE.md',
    '.github/pull_request_template.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/good_first_issue.yml',
    'AGENTS.md',
    '.agents/AGENTS.md',
    '.agents/PLAN_TEMPLATE.md',
    '.agents/AUDIT_TEMPLATE.md',
  ];

  for (const relDoc of semanticDocFiles) {
    const fullDoc = path.join(rootDir, relDoc);
    if (!fs.existsSync(fullDoc)) continue;
    const docText = fs.readFileSync(fullDoc, 'utf-8');

    // Verify all `npm run <cmd>` references exist in package.json scripts
    const npmRunMatches = docText.matchAll(/\bnpm(?:\.cmd)?\s+run\s+([a-z0-9:_-]+)\b/g);
    for (const m of npmRunMatches) {
      const cmdName = m[1];
      if (validNpmScripts.size > 0 && !validNpmScripts.has(cmdName)) {
        docViolations.push(
          `Stale or invalid command reference "npm run ${cmdName}" in ${relDoc} (not found in package.json scripts).`
        );
      }
    }

    // Verify explicit relative Markdown links resolving to repository files (.md, .sql, source, assets) exist on disk
    const linkCheckText =
      relDoc === 'README.md'
        ? docText.replace(/<!-- BEGIN:latest-release -->[\s\S]*?<!-- END:latest-release -->/, '')
        : docText;
    const docLinkFileExtRe = /\.(?:md|sql|ts|tsx|js|jsx|css|yml|yaml|json|png|svg|ico|webp)$/i;
    for (const linkMatch of linkCheckText.matchAll(
      /\]\((?:<([^>\r\n]+)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))\)/g
    )) {
      const rawTarget = linkMatch[1] || linkMatch[2];
      if (!rawTarget || /^(?:https?:|mailto:|file:|#)/i.test(rawTarget)) continue;
      let cleanTarget = rawTarget.split(/[?#]/)[0];
      try {
        cleanTarget = decodeURIComponent(cleanTarget);
      } catch {
        // Keep raw target if percent-decoding fails
      }
      if (!cleanTarget || !docLinkFileExtRe.test(cleanTarget)) continue;
      const resolvedTarget = cleanTarget.startsWith('/')
        ? path.join(rootDir, cleanTarget.slice(1))
        : path.resolve(path.dirname(fullDoc), cleanTarget);
      if (!fs.existsSync(resolvedTarget)) {
        docViolations.push(
          `Broken relative documentation link "${rawTarget}" in ${relDoc} (target not found on disk).`
        );
      }
    }
  }

  // Verify explicit src/... and scripts/... file paths across governance docs & runbooks exist on disk
  const contractDocPaths = contractsCorpus
    ? contractsCorpus.allDocs.map((d) => d.relPath)
    : ['docs/SYSTEM_CONTRACTS.md'];
  for (const relDoc of [...semanticDocFiles, ...contractDocPaths]) {
    const fullDoc = path.join(rootDir, relDoc);
    if (!fs.existsSync(fullDoc)) continue;
    let docText = fs.readFileSync(fullDoc, 'utf-8');
    if (relDoc === 'README.md') {
      docText = docText.replace(
        /<!-- BEGIN:latest-release -->[\s\S]*?<!-- END:latest-release -->/,
        ''
      );
    }
    const pathMatches = docText.matchAll(
      /\b((?:src|scripts)\/[A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|css))\b/g
    );
    for (const m of pathMatches) {
      const relRef = m[1];
      if (!fs.existsSync(path.join(rootDir, relRef))) {
        docViolations.push(
          `Stale or non-existent source/script path "${relRef}" referenced in ${relDoc} (update doc or remove dead reference).`
        );
      }
    }
  }

  // Verify GitHub Collaboration Templates (.github/ISSUE_TEMPLATE/* & .github/pull_request_template.md) Parity
  const githubCollaborationTemplates = [
    '.github/ISSUE_TEMPLATE/config.yml',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/good_first_issue.yml',
    '.github/pull_request_template.md',
  ];
  for (const relTpl of githubCollaborationTemplates) {
    const fullTpl = path.join(rootDir, relTpl);
    if (!fs.existsSync(fullTpl)) {
      docViolations.push(`Missing GitHub collaboration template: ${relTpl}`);
      continue;
    }
    const tplText = fs.readFileSync(fullTpl, 'utf-8');
    if (tplText.trim().length === 0) {
      docViolations.push(`GitHub collaboration template is empty: ${relTpl}`);
      continue;
    }

    // Verify any explicit src/... file paths referenced in templates exist on disk
    const srcRefMatches = tplText.matchAll(/\b(src\/[A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|css))\b/g);
    for (const refMatch of srcRefMatches) {
      const relSrcRef = refMatch[1];
      if (!fs.existsSync(path.join(rootDir, relSrcRef))) {
        docViolations.push(
          `Stale or non-existent source file reference "${relSrcRef}" in ${relTpl} (update template to match current codebase paths).`
        );
      }
    }
  }

  const issueConfigPath = path.join(rootDir, '.github', 'ISSUE_TEMPLATE', 'config.yml');
  if (fs.existsSync(issueConfigPath)) {
    const issueConfigText = fs.readFileSync(issueConfigPath, 'utf-8');
    if (!/blank_issues_enabled:\s*false/.test(issueConfigText)) {
      docViolations.push(
        '.github/ISSUE_TEMPLATE/config.yml must enforce "blank_issues_enabled: false".'
      );
    }
    if (/contact_links\s*:/.test(issueConfigText)) {
      docViolations.push(
        '.github/ISSUE_TEMPLATE/config.yml must not include redundant "contact_links:" chooser entries.'
      );
    }
  }

  // Verify .github/FUNDING.yml non-empty and GitHub handle alignment with SITE_CONFIG.GITHUB_PROFILE
  const fundingPath = path.join(rootDir, '.github', 'FUNDING.yml');
  const siteConfigPath = path.join(rootDir, 'src', 'config', 'site-config.ts');
  if (fs.existsSync(fundingPath)) {
    const fundingText = fs.readFileSync(fundingPath, 'utf-8');
    if (fundingText.trim().length === 0) {
      docViolations.push('.github/FUNDING.yml must not be empty.');
    } else if (fs.existsSync(siteConfigPath)) {
      const siteConfigText = fs.readFileSync(siteConfigPath, 'utf-8');
      const profileMatch = siteConfigText.match(/GITHUB_PROFILE:\s*['"]https:\/\/github\.com\/([A-Za-z0-9-]+)['"]/);
      if (profileMatch) {
        const expectedHandle = profileMatch[1];
        const githubFundingMatch = fundingText.match(/^\s*github:\s*(?:\[\s*([A-Za-z0-9-]+)\s*\]|([A-Za-z0-9-]+))\s*$/m);
        const actualHandle = githubFundingMatch ? (githubFundingMatch[1] || githubFundingMatch[2]) : null;
        if (actualHandle !== expectedHandle) {
          docViolations.push(
            `.github/FUNDING.yml github handle "${actualHandle || 'missing'}" does not match SITE_CONFIG.GITHUB_PROFILE "${expectedHandle}".`
          );
        }
      }
    }
  }

  const {
    coverageThresholds,
    jurisdictionBaselines,
    missingRuntimeConstants,
  } = extractRuntimeSpecConstants(rootDir);
  if (Array.isArray(missingRuntimeConstants) && missingRuntimeConstants.length > 0) {
    docViolations.push(
      `AST runtime constant extraction fell back to hardcoded defaults (${missingRuntimeConstants.join(', ')}). Update extractRuntimeSpecConstants in scripts/lib/ast-parser.js.`
    );
  }
  const expectedLineCovToken = `${coverageThresholds.lines}%`;
  for (const coverageTpl of [
    '.github/ISSUE_TEMPLATE/good_first_issue.yml',
    '.github/pull_request_template.md',
  ]) {
    const fullCovTpl = path.join(rootDir, coverageTpl);
    if (fs.existsSync(fullCovTpl)) {
      const covTplText = fs.readFileSync(fullCovTpl, 'utf-8');
      if (!covTplText.includes(expectedLineCovToken) || /\b80%\b/.test(covTplText)) {
        docViolations.push(
          `Coverage threshold drift in ${coverageTpl}: must reference the canonical ${expectedLineCovToken} V8 coverage floor (not legacy 80%).`
        );
      }
    }
  }

  // Verify live V8 coverage threshold parity across engineering guides
  const expectedCovTuple = `${coverageThresholds.lines}/${coverageThresholds.statements}/${coverageThresholds.functions}/${coverageThresholds.branches}`;
  const covDocChecks = [
    { rel: 'CONTRIBUTING.md', requireTuple: true, requireMetrics: true },
    { rel: 'docs/PIPELINE_GUIDE.md', requireTuple: true, requireMetrics: true },
    { rel: 'docs/GITHUB_ACTIONS.md', requireTuple: true, requireMetrics: false },
    { rel: 'DEVELOPMENT.md', requireTuple: false, requireMetrics: true },
  ];
  for (const covCheck of covDocChecks) {
    const absCovDoc = path.join(rootDir, covCheck.rel);
    if (!fs.existsSync(absCovDoc)) continue;
    const covText = fs.readFileSync(absCovDoc, 'utf-8');
    if (covCheck.requireTuple && !covText.includes(expectedCovTuple)) {
      docViolations.push(
        `Coverage tuple drift in ${covCheck.rel}: expected "${expectedCovTuple}" matching vitest.config.mts.`
      );
    }
    if (covCheck.requireMetrics) {
      const expectedMetricChecks = [
        ['Lines', coverageThresholds.lines],
        ['Statements', coverageThresholds.statements],
        ['Functions', coverageThresholds.functions],
        ['Branches', coverageThresholds.branches],
      ];
      for (const [label, pct] of expectedMetricChecks) {
        const metricOk =
          covText.includes(`${label} >= ${pct}%`) ||
          covText.includes(`${label} $\\ge ${pct}\\%$`);
        if (!metricOk) {
          docViolations.push(
            `Coverage metric drift in ${covCheck.rel}: missing ${label} >= ${pct}% matching vitest.config.mts.`
          );
        }
      }
    }
  }

  // Verify live test suite count parity in governance docs
  const suiteCountDocChecks = [
    { rel: 'README.md', regex: /across (\d+) test suites\./ },
    { rel: 'CONTRIBUTING.md', regex: /across `(\d+)` suites\)/ },
    { rel: 'docs/PIPELINE_GUIDE.md', regex: /Asserts all `(\d+)` unit\/integration test suites/ },
    { rel: 'AGENTS.md', regex: /with `@testing-library\/react` and MSW v3 \(`(\d+)` suites\)/ },
    { rel: '.agents/AGENTS.md', regex: /across all executable files \(`(\d+)` suites\)/ },
  ];
  for (const check of suiteCountDocChecks) {
    const fullDoc = path.join(rootDir, check.rel);
    if (!fs.existsSync(fullDoc)) continue;
    const docText = fs.readFileSync(fullDoc, 'utf-8');
    const matchSuite = docText.match(check.regex);
    if (!matchSuite) {
      docViolations.push(
        `Missing expected test suite count pattern in ${check.rel} (expected regex ${check.regex} matching live ${actualSuiteCount} suites).`
      );
    } else if (parseInt(matchSuite[1], 10) !== actualSuiteCount) {
      docViolations.push(
        `Stale test suite count in ${check.rel}: found ${matchSuite[1]}, expected ${actualSuiteCount} (run "npm run docs:sync").`
      );
    }
  }

  // Verify SQL explicit index count and JURISDICTION_BASELINE_COUNTS parity across governance & README docs
  const liveSqlEntities = fs.existsSync(schemaPath)
    ? extractSqlSchemaEntities(fs.readFileSync(schemaPath, 'utf-8'))
    : null;
  const liveIndexCount = liveSqlEntities?.indexes?.length ?? 0;
  if (liveIndexCount > 0) {
    const docsRequiringExplicitIndexCount = new Set(['README.md', '.agents/AGENTS.md']);
    for (const idxDocRel of ['AGENTS.md', '.agents/AGENTS.md', 'README.md']) {
      const absIdxDoc = path.join(rootDir, idxDocRel);
      if (!fs.existsSync(absIdxDoc)) continue;
      const idxDocText = fs.readFileSync(absIdxDoc, 'utf-8');
      const idxMatches = Array.from(
        idxDocText.matchAll(/[*_`]*(\d+)[*_`]*\s+explicit\s+(?:GIN\/B-Tree\/unique\s+)?indexes/gi)
      );
      if (docsRequiringExplicitIndexCount.has(idxDocRel) && idxMatches.length === 0) {
        docViolations.push(
          `Missing expected SQL explicit index count in ${idxDocRel}: expected ${liveIndexCount} matching supabase/schema.sql.`
        );
      }
      for (const idxMatch of idxMatches) {
        const declaredIndexes = parseInt(idxMatch[1], 10);
        if (declaredIndexes !== liveIndexCount) {
          docViolations.push(
            `Stale SQL index count "${idxMatch[0]}" in ${idxDocRel}: expected ${liveIndexCount} matching supabase/schema.sql.`
          );
        }
      }
    }
  }

  if (fs.existsSync(path.join(rootDir, 'README.md')) && jurisdictionBaselines) {
    const readmeBaselineText = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf-8');
    const baselineMatch = readmeBaselineText.match(
      /([\d,]+)\s+volumes\s+in\s+the\s+EU\s+vs\.\s+([\d,]+)\s+in\s+the\s+U\.S\./
    );
    if (!baselineMatch) {
      docViolations.push(
        `Missing jurisdiction catalog baseline counts in README.md: expected EU=${jurisdictionBaselines.life70}, US=${jurisdictionBaselines.usPublicDomain} (from src/lib/copyright-engine.ts).`
      );
    } else {
      const docEu = parseInt(baselineMatch[1].replace(/,/g, ''), 10);
      const docUs = parseInt(baselineMatch[2].replace(/,/g, ''), 10);
      if (
        docEu !== jurisdictionBaselines.life70 ||
        docUs !== jurisdictionBaselines.usPublicDomain
      ) {
        docViolations.push(
          `Stale jurisdiction catalog baseline counts in README.md: found EU=${docEu}, US=${docUs}, expected EU=${jurisdictionBaselines.life70}, US=${jurisdictionBaselines.usPublicDomain} (from src/lib/copyright-engine.ts).`
        );
      }
    }
  }

  // Verify generator lookup completeness & bidirectional hub/subdoc parity across docs/ARCHITECTURE.md + docs/architecture/*.md
  const archCorpus = loadArchitectureCorpus(rootDir);
  if (archCorpus.indexExists) {
    const stripLeadingParentDirs = (rawRel) => {
      let cleaned = String(rawRel || '').replace(/\\/g, '/');
      while (cleaned.startsWith('../')) {
        cleaned = cleaned.slice(3);
      }
      if (cleaned.startsWith('./')) {
        cleaned = cleaned.slice(2);
      }
      return cleaned;
    };

    if (archCorpus.subDocs.length === 0) {
      docViolations.push(
        'Missing modular architecture subsystem files under docs/architecture/*.md (run "npm run docs:sync").'
      );
    }
    const subDocRelSet = new Set(archCorpus.subDocs.map((d) => d.relPath));
    for (const subDoc of archCorpus.subDocs) {
      if (subDoc.content.trim().length === 0) {
        docViolations.push(`Empty architecture subsystem file detected: ${subDoc.relPath}`);
      }
    }

    // Bidirectional Hub TOC Completeness: docs/ARCHITECTURE.md <-> docs/architecture/*.md
    const linkedSubdocsInHub = new Set();
    for (const tocMatch of archCorpus.indexContent.matchAll(/\]\((architecture\/[A-Za-z0-9_.-]+\.md)(?:[?#][^)\s]*)?\)/g)) {
      const targetSubRel = `docs/${tocMatch[1]}`;
      linkedSubdocsInHub.add(targetSubRel);
      if (!subDocRelSet.has(targetSubRel)) {
        docViolations.push(
          `Broken subsystem TOC link "${tocMatch[1]}" in docs/ARCHITECTURE.md (target file missing under docs/architecture/).`
        );
      }
    }
    for (const subDoc of archCorpus.subDocs) {
      if (!linkedSubdocsInHub.has(subDoc.relPath)) {
        docViolations.push(
          `Orphaned architecture sub-document "${subDoc.relPath}" is not linked in docs/ARCHITECTURE.md TOC (run "npm run docs:sync").`
        );
      }
    }

    const archContent = archCorpus.combinedContent;
    const genericPlaceholders = [
      '| Production Module |',
      'Application state store.',
      'Production runtime library.',
      'Development or verification tooling.',
      'Dependency security override.',
      'Database entity with RLS user isolation.',
      'Stored database function or trigger.',
      'Application custom hook.',
      'Domain utility module.',
      'Next.js App Router entrypoint.',
      'Automated GitHub Actions CI/CD workflow.',
      'Application environment configuration parameter.',
      'Static public asset served at root edge path.',
      'Background Web Worker script.',
      'Node.js automation or maintenance script.',
      'Standalone CLI or verification test suite.',
      'Cross-boundary runtime signal channel.',
    ];
    for (const placeholder of genericPlaceholders) {
      if (archContent.includes(placeholder)) {
        docViolations.push(
          `Unmapped generic fallback description "${placeholder}" in docs/ARCHITECTURE.md (update lookup map in scripts/generate-architecture-matrix.js or scripts/lib/ast-parser.js).`
        );
      }
    }
    if (crossBoundaryCatalog && Array.isArray(crossBoundaryCatalog.signalChannels)) {
      for (const sig of crossBoundaryCatalog.signalChannels) {
        if (sig.isCustomSignal && !archContent.includes(sig.name)) {
          docViolations.push(
            `Cross-boundary signal channel "${sig.name}" (${sig.kind}) is missing from docs/ARCHITECTURE.md (update signalMetaMap in scripts/generate-architecture-matrix.js and run "npm run docs:sync").`
          );
        }
      }
    }
    if (/\|\s*Index on `public\.[^`]+`\.\s*\|/.test(archContent)) {
      docViolations.push(
        'Unmapped SQL index description ("Index on `public.<table_name>`.") in docs/ARCHITECTURE.md (update indexDescMap in scripts/generate-architecture-matrix.js).'
      );
    }

    // Verify 1:1 SQL Stored Function Parity against docs/ARCHITECTURE.md
    if (fs.existsSync(schemaPath)) {
      const schemaSqlText = fs.readFileSync(schemaPath, 'utf-8');
      const sqlFnMatches = schemaSqlText.matchAll(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.([a-z0-9_]+)\s*\(/gi
      );
      for (const fnMatch of sqlFnMatches) {
        const fnName = fnMatch[1];
        if (!archContent.includes(`public.${fnName}()`)) {
          docViolations.push(
            `Database stored function "public.${fnName}()" in supabase/schema.sql is missing from docs/ARCHITECTURE.md (update functionMetaMap in scripts/generate-architecture-matrix.js and run "npm run docs:sync").`
          );
        }
      }
    }

    // Verify Service Worker CACHE_NAME & Version Tag Parity against public/sw.js
    const swFilePath = path.join(rootDir, 'public', 'sw.js');
    if (fs.existsSync(swFilePath)) {
      const swText = fs.readFileSync(swFilePath, 'utf-8');
      const swCacheMatch = swText.match(/const\s+CACHE_NAME\s*=\s*['"]([^'"]+)['"]/);
      if (swCacheMatch && swCacheMatch[1]) {
        const liveCacheName = swCacheMatch[1];
        const verMatch = liveCacheName.match(/-(v\d+)$/i);
        const liveSwVer = verMatch ? verMatch[1] : null;
        if (!archContent.includes(liveCacheName)) {
          docViolations.push(
            `Live Service Worker CACHE_NAME "${liveCacheName}" from public/sw.js is missing from docs/ARCHITECTURE.md (run "npm run docs:sync").`
          );
        }
        const staleCacheMatches = archContent.matchAll(/\bbookarium-app-shell-v\d+\b/g);
        for (const m of staleCacheMatches) {
          if (m[0] !== liveCacheName) {
            docViolations.push(
              `Stale Service Worker cache name "${m[0]}" in docs/ARCHITECTURE.md (expected "${liveCacheName}"; run "npm run docs:sync").`
            );
          }
        }
        if (liveSwVer) {
          const swVerTargets = [
            { rel: 'docs/ARCHITECTURE.md', content: archContent },
            {
              rel: 'README.md',
              content: fs.existsSync(path.join(rootDir, 'README.md'))
                ? fs.readFileSync(path.join(rootDir, 'README.md'), 'utf-8')
                : '',
            },
            {
              rel: 'docs/INFRASTRUCTURE.md',
              content: fs.existsSync(path.join(rootDir, 'docs', 'INFRASTRUCTURE.md'))
                ? fs.readFileSync(path.join(rootDir, 'docs', 'INFRASTRUCTURE.md'), 'utf-8')
                : '',
            },
          ];
          const swVerRe = /(?<!Mock\s)\b(?:App Shell|Service Worker|sw\.js)\s*\(?`?(v\d+)`?\)?/g;
          for (const target of swVerTargets) {
            if (!target.content) continue;
            const staleCacheInTarget = target.content.matchAll(/\bbookarium-app-shell-v\d+\b/g);
            for (const m of staleCacheInTarget) {
              if (target.rel !== 'docs/ARCHITECTURE.md' && m[0] !== liveCacheName) {
                docViolations.push(
                  `Stale Service Worker cache name "${m[0]}" in ${target.rel} (expected "${liveCacheName}"; update guide or run "npm run docs:sync").`
                );
              }
            }
            const staleVerMatches = target.content.matchAll(swVerRe);
            for (const m of staleVerMatches) {
              if (m[1] !== liveSwVer) {
                docViolations.push(
                  `Stale Service Worker version reference "${m[0]}" in ${target.rel} (expected "${liveSwVer}" from public/sw.js; update guide or run "npm run docs:sync").`
                );
              }
            }
          }
        }
      }
    }

    const scriptsDirPath = path.join(rootDir, 'scripts');
    if (fs.existsSync(scriptsDirPath)) {
      for (const entry of fs.readdirSync(scriptsDirPath, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.js')) {
          const fullScriptPath = path.join(scriptsDirPath, entry.name);
          if (fs.statSync(fullScriptPath).size === 0) {
            docViolations.push(
              `Empty 0-byte CLI script detected: "scripts/${entry.name}" (implement or remove unused stub).`
            );
          }
          if (!archContent.includes(`scripts/${entry.name}`)) {
            docViolations.push(
              `CLI script "scripts/${entry.name}" is not cataloged in docs/ARCHITECTURE.md (update extractNodeScriptsCatalog in scripts/generate-architecture-matrix.js).`
            );
          }
        }
      }
    }

    // Forward Inventory Check: Every module in depGraph (src/**) and its co-located test must appear across the architecture corpus
    if (depGraph) {
      const normalizedArchLinks = new Set();
      for (const m of archContent.matchAll(
        /\]\((?:<([^>\r\n]+)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))\)/g
      )) {
        const rawTarget = (m[1] || m[2] || '').split(/[?#]/)[0];
        if (rawTarget) {
          normalizedArchLinks.add(stripLeadingParentDirs(rawTarget));
        }
      }
      for (const modFile of depGraph.keys()) {
        if (!normalizedArchLinks.has(modFile)) {
          docViolations.push(
            `Source module "${modFile}" is missing from docs/ARCHITECTURE.md + docs/architecture/*.md (run "npm run docs:sync").`
          );
        }
        const baseNoExt = modFile.replace(/\.(ts|tsx|js|jsx)$/, '');
        for (const testCand of [`${baseNoExt}.test.ts`, `${baseNoExt}.test.tsx`]) {
          if (fs.existsSync(path.join(rootDir, testCand)) && !normalizedArchLinks.has(testCand)) {
            docViolations.push(
              `Co-located test suite "${testCand}" is missing from docs/ARCHITECTURE.md + docs/architecture/*.md (run "npm run docs:sync").`
            );
          }
        }
      }
    }

    // Per-file Reverse Dead-Link & Relative Path Check across docs/ARCHITECTURE.md + docs/architecture/*.md
    const archLinkFileExtRe = /\.(?:md|sql|ts|tsx|js|jsx|css|yml|yaml|json|png|svg|ico|webp)$/i;
    for (const archDoc of archCorpus.allDocs) {
      let inCodeFence = false;
      for (const docLine of archDoc.content.split(/\r?\n/)) {
        if (docLine.trim().startsWith('```')) {
          inCodeFence = !inCodeFence;
          continue;
        }
        if (inCodeFence) continue;
        for (const linkMatch of docLine.matchAll(
          /\]\((?:<([^>\r\n]+)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))\)/g
        )) {
          const rawTarget = linkMatch[1] || linkMatch[2];
          if (!rawTarget) continue;
          if (/^(?:https?:|mailto:|file:|#)/i.test(rawTarget)) continue;
          const cleanTarget = rawTarget.split(/[?#]/)[0].replace(/\/$/, '');
          if (!cleanTarget) continue;
          if (archLinkFileExtRe.test(cleanTarget)) {
            const resolvedFromDoc = cleanTarget.startsWith('/')
              ? path.join(rootDir, cleanTarget.slice(1))
              : path.resolve(path.dirname(archDoc.absPath), cleanTarget);
            if (!fs.existsSync(resolvedFromDoc)) {
              docViolations.push(
                `Broken relative link "${rawTarget}" in ${archDoc.relPath} (target not found on disk; run "npm run docs:sync").`
              );
            }
          }
          const normalizedRepoTarget = stripLeadingParentDirs(cleanTarget);
          if (
            /^(?:src|scripts)\/[A-Za-z0-9_./-]+$/.test(normalizedRepoTarget) &&
            /\.[a-z0-9]+$/i.test(normalizedRepoTarget) &&
            !fs.existsSync(path.join(rootDir, normalizedRepoTarget))
          ) {
            docViolations.push(
              `Stale dead file reference "${normalizedRepoTarget}" in ${archDoc.relPath} (file was deleted or renamed; run "npm run docs:sync").`
            );
          }
        }
      }
    }

    // 360-Degree Architectural Topology & .env.example Variable Documentation Parity Check
    const requiredArchSections = [
      '## 🔄 Event Bus, Cross-Store Reactivity & State-Flow Topology',
      '## ⏱️ Runtime Execution Workflows (Temporal Sequence Diagrams)',
      '### 1. GitHub Actions & Database Ingestion Topology',
      '### 4. Query-to-Index Execution Plan & 78k-Row Anti-Timeout Contracts',
      '## 🌍 External Integration & Boundary Contracts Map',
      '## 🛡️ Failure Modes, Circuit Breakers & Retry Topology',
      '## 🚀 Deployment, Edge Caching & Operational Topology',
      '## 🔍 Technical SEO, Crawler Discovery & Structured Metadata Architecture',
      '## 🔐 Environment Variable, Config & Security Trust-Zone Dependency Map',
      '### 3. Authentication, Password Recovery, Session Revocation & Origin Security Flow',
      '## 🤝 Literary Fellowship, Symposium Pacts & Marginalia Guard Topology',
    ];
    for (const reqSection of requiredArchSections) {
      if (!archContent.includes(reqSection)) {
        docViolations.push(
          `Required 360-degree architecture section "${reqSection}" is missing from docs/ARCHITECTURE.md (run "npm run docs:sync").`
        );
      }
    }

    const envExamplePath = path.join(rootDir, '.env.example');
    if (fs.existsSync(envExamplePath)) {
      const envExLines = fs.readFileSync(envExamplePath, 'utf-8').split(/\r?\n/);
      for (const line of envExLines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const envKey = trimmed.slice(0, eqIdx).trim();
          if (envKey && !archContent.includes(`\`${envKey}\``)) {
            docViolations.push(
              `Environment variable "${envKey}" from .env.example is missing from docs/ARCHITECTURE.md (run "npm run docs:sync").`
            );
          }
        }
      }
    }

    // 1:1 .github/workflows/*.yml & Cron Schedule Parity Check against docs/ARCHITECTURE.md & docs/GITHUB_ACTIONS.md
    const actionsDocPath = path.join(rootDir, 'docs', 'GITHUB_ACTIONS.md');
    const actionsDocContent = fs.existsSync(actionsDocPath)
      ? fs.readFileSync(actionsDocPath, 'utf-8')
      : null;
    const workflowsDir = path.join(rootDir, '.github', 'workflows');
    if (fs.existsSync(workflowsDir)) {
      const wfFiles = fs
        .readdirSync(workflowsDir)
        .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));
      const workflowSpec = extractWorkflowSpecCatalog(rootDir);
      const wfSpecByFile = new Map(workflowSpec.workflows.map((wf) => [wf.filename, wf]));
      for (const wfFile of wfFiles) {
        const relWfPath = `.github/workflows/${wfFile}`;
        if (!archContent.includes(relWfPath)) {
          docViolations.push(
            `GitHub Actions workflow "${relWfPath}" is missing from docs/ARCHITECTURE.md (update scripts/generate-architecture-matrix.js and run "npm run docs:sync").`
          );
        }
        if (actionsDocContent !== null && !actionsDocContent.includes(relWfPath)) {
          docViolations.push(
            `GitHub Actions workflow "${relWfPath}" is missing from docs/GITHUB_ACTIONS.md (document its triggers, inputs, secrets, and commands).`
          );
        }
        const wfSpec = wfSpecByFile.get(wfFile);
        for (const cronExpr of wfSpec?.crons || []) {
          if (!archContent.includes(`cron: ${cronExpr}`)) {
            docViolations.push(
              `Cron schedule "cron: ${cronExpr}" for "${relWfPath}" is out of sync in docs/ARCHITECTURE.md (run "npm run docs:sync").`
            );
          }
          if (actionsDocContent !== null && !actionsDocContent.includes(`cron: ${cronExpr}`)) {
            docViolations.push(
              `Cron schedule "cron: ${cronExpr}" for "${relWfPath}" is out of sync in docs/GITHUB_ACTIONS.md.`
            );
          }
        }
      }

      // Marker integrity and SHA-pin parity inside docs/GITHUB_ACTIONS.md
      if (actionsDocContent !== null) {
        for (const [beginTag, endTag] of [
          ['<!-- BEGIN:workflows-matrix -->', '<!-- END:workflows-matrix -->'],
          ['<!-- BEGIN:actions-pins -->', '<!-- END:actions-pins -->'],
        ]) {
          const bIdx = actionsDocContent.indexOf(beginTag);
          const eIdx = actionsDocContent.indexOf(endTag);
          if (bIdx === -1 || eIdx === -1 || eIdx <= bIdx || !actionsDocContent.slice(bIdx + beginTag.length, eIdx).trim()) {
            docViolations.push(
              `docs/GITHUB_ACTIONS.md is missing non-empty "${beginTag}" / "${endTag}" synced block (run "npm run docs:sync").`
            );
          }
        }
        const seenShas = new Set();
        const activeActionShaSet = new Set();
        for (const wfSpec of workflowSpec.workflows) {
          for (const act of wfSpec.actions) {
            activeActionShaSet.add(act.sha);
            if (seenShas.has(act.sha)) continue;
            seenShas.add(act.sha);
            if (!actionsDocContent.includes(act.sha)) {
              docViolations.push(
                `Action SHA pin "${act.repo}@${act.sha}" from ${wfSpec.file} is out of sync in docs/GITHUB_ACTIONS.md (run "npm run docs:sync").`
              );
            }
          }
        }

        // Negative Parity: Ban stale 40-char Action SHAs across editable guides
        const shaScanDocs = [
          'docs/GITHUB_ACTIONS.md',
          'docs/PIPELINE_GUIDE.md',
          'DEVELOPMENT.md',
          'README.md',
        ];
        const shaTokenRegex = /([A-Za-z0-9_.-]+\/[A-Za-z0-9_.*\/-]+)@([0-9a-f]{40})\b/g;
        for (const relDoc of shaScanDocs) {
          const absDoc = path.join(rootDir, relDoc);
          if (!fs.existsSync(absDoc)) continue;
          const docTxt = fs.readFileSync(absDoc, 'utf-8');
          for (const m of docTxt.matchAll(shaTokenRegex)) {
            if (!activeActionShaSet.has(m[2])) {
              docViolations.push(
                `Stale Action SHA pin "${m[1]}@${m[2]}" in ${relDoc} is not active in any .github/workflows/*.yml file.`
              );
            }
          }
        }

        // Synced CI workflow steps marker integrity in docs/PIPELINE_GUIDE.md
        const pipelineGuidePath = path.join(rootDir, 'docs', 'PIPELINE_GUIDE.md');
        if (fs.existsSync(pipelineGuidePath)) {
          const pgTxt = fs.readFileSync(pipelineGuidePath, 'utf-8');
          const ciBegin = '<!-- BEGIN:ci-workflow-steps -->';
          const ciEnd = '<!-- END:ci-workflow-steps -->';
          const cbIdx = pgTxt.indexOf(ciBegin);
          const ceIdx = pgTxt.indexOf(ciEnd);
          if (cbIdx === -1 || ceIdx === -1 || ceIdx <= cbIdx || !pgTxt.slice(cbIdx + ciBegin.length, ceIdx).trim()) {
            docViolations.push(
              `docs/PIPELINE_GUIDE.md is missing non-empty "${ciBegin}" / "${ciEnd}" synced block (run "npm run docs:sync").`
            );
          }
        }

        // Canonical ci.yml generated-artifact circular parity
        const ciWfPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
        if (fs.existsSync(ciWfPath)) {
          const ciTxt = fs.readFileSync(ciWfPath, 'utf-8').replace(/\r\n/g, '\n');
          const ciLines = ciTxt.split('\n');
          const diffStart = ciLines.findIndex((l) => l.includes('git diff --exit-code --'));
          const ciTrackedPaths = [];
          if (diffStart !== -1) {
            for (let i = diffStart + 1; i < ciLines.length; i++) {
              const trimmed = ciLines[i].trim();
              if (!trimmed) break;
              const cleaned = trimmed.replace(/\s*\\$/, '').trim();
              if (!cleaned || cleaned.startsWith('git ') || cleaned.startsWith('-')) break;
              ciTrackedPaths.push(cleaned);
            }
          }
          const preCommitPath = path.join(rootDir, '.husky', 'pre-commit');
          const preCommitTxt = fs.existsSync(preCommitPath)
            ? fs.readFileSync(preCommitPath, 'utf-8')
            : '';
          const preCommitViolations = validatePreCommitHookContent(preCommitTxt);
          for (const v of preCommitViolations) {
            docViolations.push(`${v} (required for ci.yml parity).`);
          }
          const prePushPath = path.join(rootDir, '.husky', 'pre-push');
          if (fs.existsSync(prePushPath)) {
            const prePushTxt = fs.readFileSync(prePushPath, 'utf-8');
            for (const v of validatePrePushHookContent(prePushTxt)) {
              docViolations.push(`${v} (required for ci.yml parity).`);
            }
          }
          const astToolingPath = path.join(rootDir, 'docs', 'architecture', 'ast-topology-and-tooling.md');
          const astToolingTxt = fs.existsSync(astToolingPath)
            ? fs.readFileSync(astToolingPath, 'utf-8')
            : '';
          const readmeTxt = fs.existsSync(path.join(rootDir, 'README.md'))
            ? fs.readFileSync(path.join(rootDir, 'README.md'), 'utf-8')
            : '';
          const agentsFullTxt = fs.existsSync(path.join(rootDir, '.agents', 'AGENTS.md'))
            ? fs.readFileSync(path.join(rootDir, '.agents', 'AGENTS.md'), 'utf-8')
            : '';
          const pipelineTxt = fs.existsSync(pipelineGuidePath)
            ? fs.readFileSync(pipelineGuidePath, 'utf-8')
            : '';
          const prTplTxt = fs.existsSync(path.join(rootDir, '.github', 'pull_request_template.md'))
            ? fs.readFileSync(path.join(rootDir, '.github', 'pull_request_template.md'), 'utf-8')
            : '';

          const ciAllDiffPaths = [...ciTrackedPaths];
          for (const rawCiLine of ciLines) {
            if (!rawCiLine.includes('git diff --exit-code') || !rawCiLine.includes(' -- ')) continue;
            const afterDash = rawCiLine.split(/\s--\s/)[1];
            if (!afterDash) continue;
            for (const tok of afterDash.split(/\s+/)) {
              const cleaned = tok.replace(/\\$/, '').replace(/['"`]/g, '').trim();
              if (cleaned && !ciAllDiffPaths.includes(cleaned)) {
                ciAllDiffPaths.push(cleaned);
              }
            }
          }

          for (const ciRel of ciAllDiffPaths) {
            const noTrailSlash = ciRel.replace(/\/$/, '');
            if (ciRel.endsWith('.md') && (/^docs\/[^/]+\.md$/.test(ciRel) || /^(ROADMAP|CHANGELOG|SECURITY)\.md$/.test(ciRel))) {
              if (!astToolingTxt.includes(`\`${ciRel}\``)) {
                docViolations.push(
                  `ci.yml doc "${ciRel}" is missing from livingDocs table in docs/architecture/ast-topology-and-tooling.md.`
                );
              }
              if (!readmeTxt.includes(ciRel)) {
                docViolations.push(`ci.yml doc "${ciRel}" is missing from README.md.`);
              }
              if (!agentsFullTxt.includes(ciRel)) {
                docViolations.push(`ci.yml doc "${ciRel}" is missing from .agents/AGENTS.md.`);
              }
              if (!prTplTxt.includes(ciRel)) {
                docViolations.push(`ci.yml doc "${ciRel}" is missing from .github/pull_request_template.md.`);
              }
            } else if (/^docs\/[^/]+\/$/.test(ciRel)) {
              const dirNeedle = noTrailSlash;
              if (!agentsFullTxt.includes(dirNeedle)) {
                docViolations.push(`ci.yml dir "${ciRel}" is missing from .agents/AGENTS.md.`);
              }
              if (!pipelineTxt.includes(dirNeedle)) {
                docViolations.push(`ci.yml dir "${ciRel}" is missing from docs/PIPELINE_GUIDE.md.`);
              }
              if (!prTplTxt.includes(dirNeedle)) {
                docViolations.push(`ci.yml dir "${ciRel}" is missing from .github/pull_request_template.md.`);
              }
            } else if (
              prTplTxt &&
              (ciRel === 'README.md' || ciRel === 'package.json' || ciRel === 'package-lock.json') &&
              !prTplTxt.includes(ciRel)
            ) {
              docViolations.push(
                `ci.yml tracked file "${ciRel}" is missing from .github/pull_request_template.md.`
              );
            }
          }
        }
      }

      // Reverse Dead Workflow File & Live Count Parity across docs/guides
      const activeWfSet = new Set(wfFiles.map((f) => `.github/workflows/${f}`));
      const archDocRelList = archCorpus.allDocs.map((d) => d.relPath);
      const wfAuditDocs = [
        ...archDocRelList,
        'docs/GITHUB_ACTIONS.md',
        'docs/INFRASTRUCTURE.md',
        'docs/PIPELINE_GUIDE.md',
        'DEVELOPMENT.md',
        'README.md',
        'AGENTS.md',
        '.agents/AGENTS.md',
      ];
      const wfCountAuditDocSet = new Set([
        'README.md',
        'docs/PIPELINE_GUIDE.md',
        'docs/GITHUB_ACTIONS.md',
        'docs/INFRASTRUCTURE.md',
        'DEVELOPMENT.md',
        ...archDocRelList,
      ]);
      for (const relDoc of wfAuditDocs) {
        const absDoc = path.join(rootDir, relDoc);
        if (!fs.existsSync(absDoc)) continue;
        let docTxt = fs.readFileSync(absDoc, 'utf-8');
        if (relDoc === 'README.md') {
          docTxt = docTxt.replace(
            /<!-- BEGIN:latest-release -->[\s\S]*?<!-- END:latest-release -->/,
            ''
          );
        }
        const deadWfRefs = docTxt.matchAll(/\b(\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml)\b/g);
        for (const m of deadWfRefs) {
          if (!activeWfSet.has(m[1])) {
            docViolations.push(
              `Stale or removed workflow reference "${m[1]}" in ${relDoc} (file no longer exists in .github/workflows/).`
            );
          }
        }
        if (wfCountAuditDocSet.has(relDoc)) {
          const wfCountMatches = docTxt.matchAll(/\ball [*_`]*(\d+)[*_`]* (?:GitHub Actions )?workflows\b/gi);
          for (const cm of wfCountMatches) {
            const declaredCount = parseInt(cm[1], 10);
            if (declaredCount !== wfFiles.length) {
              docViolations.push(
                `Stale workflow count "all ${declaredCount} workflows" in ${relDoc} (expected ${wfFiles.length} matching .github/workflows/*.yml).`
              );
            }
          }
        }
      }
    }

    // Architecture Diagrams & Directory Parity Check between docs/ARCHITECTURE.md + docs/architecture/*.md and README.md
    const readmeFilePath = path.join(rootDir, 'README.md');
    if (fs.existsSync(readmeFilePath)) {
      const readmeText = fs.readFileSync(readmeFilePath, 'utf-8');
      const archMermaidCount = (archContent.match(/^```mermaid\b/gm) || []).length;
      if (archMermaidCount < 20) {
        docViolations.push(
          `Architecture corpus (docs/ARCHITECTURE.md + docs/architecture/*.md) is missing expected 360-degree diagrams (found ${archMermaidCount}, expected at least 20; run "npm run docs:sync").`
        );
      }
      if (!readmeText.includes('End-to-End System Context & Data Flow') || !readmeText.includes('<!-- BEGIN:architecture-diagrams -->')) {
        docViolations.push(
          `README.md is missing executive System Context architecture diagram (run "npm run docs:sync").`
        );
      }
      if (!readmeText.includes(`Living Architecture Directory (${archMermaidCount} Interactive Diagrams)`)) {
        docViolations.push(
          `README.md architecture directory count does not match architecture corpus (${archMermaidCount} diagrams; run "npm run docs:sync").`
        );
      }
      const archDiag1Marker = '### 1. End-to-End System Context & Data Flow';
      const archDiag1Start = archCorpus.indexContent.indexOf(archDiag1Marker);
      const archMermaidStart =
        archDiag1Start !== -1 ? archCorpus.indexContent.indexOf('```mermaid', archDiag1Start) : -1;
      const archMermaidEnd =
        archMermaidStart !== -1 ? archCorpus.indexContent.indexOf('```', archMermaidStart + 10) : -1;
      const archDiagram1Block =
        archMermaidStart !== -1 && archMermaidEnd !== -1
          ? archCorpus.indexContent.slice(archMermaidStart, archMermaidEnd + 3).replace(/\r\n/g, '\n').trim()
          : '';
      const readmeArchBlockMatch = readmeText.match(
        /<!-- BEGIN:architecture-diagrams -->[\s\S]*?(```mermaid[\s\S]*?```)[\s\S]*?<!-- END:architecture-diagrams -->/
      );
      const readmeDiagram1Block = readmeArchBlockMatch
        ? readmeArchBlockMatch[1].replace(/\r\n/g, '\n').trim()
        : '';
      if (archDiagram1Block && (!readmeDiagram1Block || readmeDiagram1Block !== archDiagram1Block)) {
        docViolations.push(
          'README.md Diagram 1 block inside <!-- BEGIN:architecture-diagrams --> is out of sync with docs/ARCHITECTURE.md (run "npm run docs:sync").'
        );
      }
    }

    // Mermaid Syntax, Subgraph Cycle & HTML-Tag Safety Verification across Markdown Docs
    const { validateMermaidDiagramsInMarkdown } = require('../ast-parser');
    const mermaidDocTargets = [
      ...archCorpus.allDocs.map((d) => d.relPath),
      'README.md',
      'docs/GUTENBERG_PARSER.md',
      'docs/INFRASTRUCTURE.md',
    ];
    for (const relMermaidDoc of mermaidDocTargets) {
      const absMermaidDoc = path.join(rootDir, relMermaidDoc);
      if (!fs.existsSync(absMermaidDoc)) continue;
      const mermaidIssues = validateMermaidDiagramsInMarkdown(
        fs.readFileSync(absMermaidDoc, 'utf-8'),
        relMermaidDoc
      );
      for (const issue of mermaidIssues) {
        docViolations.push(`Broken or unsafe Mermaid diagram: ${issue}`);
      }
    }

    // Verify Live Telemetry Parity & Architectural Layer Distribution Suite Sum
    const resultsJsonPath = path.join(rootDir, 'docs', 'quality-audit-results.json');
    if (fs.existsSync(resultsJsonPath)) {
      try {
        const parsedResults = JSON.parse(fs.readFileSync(resultsJsonPath, 'utf-8'));
        const rSuites = parsedResults?.testSummary?.totalSuites;
        const rTests = parsedResults?.testSummary?.totalTests;
        if (typeof rSuites === 'number' && typeof rTests === 'number') {
          const expectedSummarySnippet = `all ${rSuites} test suites and ${Number(rTests).toLocaleString('en-US')} tests.`;
          if (!archContent.includes(expectedSummarySnippet)) {
            docViolations.push(
              `Stale audit summary counts in docs/ARCHITECTURE.md (expected "${expectedSummarySnippet}" from docs/quality-audit-results.json; run "npm run docs:sync").`
            );
          }
        }
      } catch {
        // Defer malformed telemetry inspection to quality report generation
      }
    }

    const layerDistMatch = archContent.match(
      /### 3\. Architectural Layer Test Suite Distribution \(\d+ Suites\)\r?\n\r?\n\|[^\r\n]+\r?\n\|[^\r\n]+\r?\n([\s\S]*?)(?:\r?\n\r?\n|$)/
    );
    if (layerDistMatch && layerDistMatch[1]) {
      let layerSuiteSum = 0;
      for (const rowLine of layerDistMatch[1].split(/\r?\n/)) {
        const cellMatch = rowLine.match(/^\|\s*\*\*[^*]+\*\*\s*\|[^|]+\|\s*`(\d+)`\s*\|\s*`\d+`\s*\|/);
        if (cellMatch) {
          layerSuiteSum += parseInt(cellMatch[1], 10);
        }
      }
      if (layerSuiteSum !== actualSuiteCount) {
        docViolations.push(
          `Architectural Layer Test Suite Distribution sum (${layerSuiteSum}) in docs/ARCHITECTURE.md does not match total test suites on disk (${actualSuiteCount}; update layerDefs in scripts/lib/ast/architecture-catalogs.js and run "npm run docs:sync").`
        );
      }
    }
  }
  return { docViolations, actualSuiteCount };
}

module.exports = {
  countRepoTestSuites,
  validateSemanticDocsAndArchitectureParity,
};
