/**
 * @module scripts/lib/verify/pass5-release-and-freshness
 * @scope Pass 5 Gates 7–8 release, freshness, and circular parity module exporting `compareSemVer`, `validateWorkingTreeFreshness`, and `validateReleaseAndParityGates`.
 * @invariant Query Git status strictly via `execFileSync('git', ['status', '--porcelain'], { shell: false })` (zero `exec`/`execSync`), enforce 9-file SemVer & badge parity, circular `SECURITY.md` and dynamic legal/erasure disclosure parity, `T3` `package.json` script documentation/`scriptMetaMap` parity, changelog Box-Capacity bounds, latest-ADR citations, and `ROADMAP_MILESTONES` version floor.
 * @rationale Separating release/freshness gates from graph/schema gates completes the modular Pass 5 decomposition while satisfying `bookarium-security` Lock #2.
 * @adr ADR-073, ADR-079, ADR-080, ADR-081, ADR-082
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  extractRuntimeSpecConstants,
  extractServiceWorkerMetadata,
  extractSqlSchemaEntities,
  PROTECTED_CONTRACTED_MODULES,
} = require('../ast-parser');

function compareSemVer(a, b) {
  const pa = String(a || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function validateWorkingTreeFreshness(rootDir, { contractedFilesSet = new Set(), onAdvisory } = {}) {
  const docViolations = [];
  const logAdvisory = typeof onAdvisory === 'function' ? onAdvisory : () => {};
  // 7. Multi-Batch Working-Tree Changelog & Living Docs Freshness Gate
  try {
    const statusRaw = execFileSync('git', ['status', '--porcelain'], { cwd: rootDir, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], shell: false });
    const statusLines = statusRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const dirtyFiles = new Set();
    const modifiedContractedFiles = [];
    let hasNewProductionOrSchemaChange = false;
    let hasEditedExistingBehavior = false;
    for (const line of statusLines) {
      const statusCode = line.slice(0, 2).trim();
      const rawPath = line.slice(2).trim().replace(/^"|"$/g, '');
      const cleanPath = rawPath.includes(' -> ') ? rawPath.split(' -> ').pop().trim() : rawPath;
      dirtyFiles.add(cleanPath);

      const isNewFile = statusCode === '??' || statusCode.includes('A');
      if (!isNewFile && contractedFilesSet.has(cleanPath)) {
        modifiedContractedFiles.push(cleanPath);
      }
      const isProductionCode =
        cleanPath.startsWith('src/') &&
        !cleanPath.includes('.test.') &&
        !cleanPath.includes('.spec.');
      if (
        (isNewFile && isProductionCode) ||
        (isNewFile && cleanPath.startsWith('scripts/') && cleanPath.endsWith('.js')) ||
        cleanPath === 'supabase/schema.sql'
      ) {
        hasNewProductionOrSchemaChange = true;
      } else if (
        !isNewFile &&
        (isProductionCode ||
          /^scripts\/generate-.*\.js$/.test(cleanPath) ||
          cleanPath === 'scripts/eslint-rules/bookarium-security.js' ||
          cleanPath === 'scripts/lib/sast-validators.js' ||
          cleanPath === 'scripts/sync-gutenberg-catalog.js')
      ) {
        hasEditedExistingBehavior = true;
      }
    }

    const hasDirtyDecisions = [...dirtyFiles].some((f) =>
      /^docs\/(?:DECISIONS\.md|decisions\/(?:archive\/)?.*\.md)$/.test(f)
    );

    if (
      modifiedContractedFiles.length > 0 &&
      ![...dirtyFiles].some((f) => /^docs\/(?:SYSTEM_CONTRACTS\.md|contracts\/.*\.md)$/.test(f)) &&
      !hasDirtyDecisions &&
      !dirtyFiles.has('scripts/generate-changelog.js')
    ) {
      logAdvisory(`⚠ [ADVISORY] Contracted/Tier-1 module(s) modified (${modifiedContractedFiles.join(', ')}) — verify adjacent @scope/@invariant/@rationale JSDoc contracts and run "npm run docs:sync".`);
    }

    if (
      hasNewProductionOrSchemaChange &&
      (!dirtyFiles.has('scripts/generate-changelog.js') || !dirtyFiles.has('CHANGELOG.md'))
    ) {
      docViolations.push(
        'Multi-batch drift guard: Working tree contains new production modules/scripts or supabase/schema.sql modifications, but scripts/generate-changelog.js / CHANGELOG.md have not been updated (update release notes and run "npm run docs:sync").'
      );
    } else if (
      hasEditedExistingBehavior &&
      !dirtyFiles.has('scripts/generate-architecture-matrix.js') &&
      !hasDirtyDecisions &&
      !dirtyFiles.has('scripts/generate-changelog.js')
    ) {
      logAdvisory(`⚠ [ADVISORY] Existing production modules were modified without updating scripts/generate-architecture-matrix.js, docs/DECISIONS.md, or scripts/generate-changelog.js — verify living docs if contracts or behavior changed.`);
    }

    // Gate 7 Diff-Scoped Export-vs-@scope Freshness Advisory for modified scripts/lib/**/*.js
    const undocExports = [];
    for (const relFile of dirtyFiles) {
      if (!/^scripts\/lib\/[A-Za-z0-9._/-]+\.js$/.test(relFile) || relFile.endsWith('.test.js')) continue;
      const absFile = path.join(rootDir, relFile);
      if (!fs.existsSync(absFile)) continue;
      const fileTxt = fs.readFileSync(absFile, 'utf-8');
      const headerMatch = fileTxt.match(/^\s*\/\*\*([\s\S]*?)\*\//);
      if (!headerMatch || !headerMatch[1].includes('@scope')) continue;
      const exportBlockMatch = fileTxt.match(/module\.exports\s*=\s*\{([\s\S]*?)\};/);
      if (!exportBlockMatch) continue;
      const headerText = headerMatch[1];
      const exportKeys = exportBlockMatch[1]
        .split(',')
        .map((s) => s.trim().split(':')[0].trim())
        .filter((k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k));

      let headExportKeys = null;
      try {
        const headTxt = execFileSync('git', ['show', `HEAD:${relFile}`], {
          cwd: rootDir,
          encoding: 'utf-8',
          shell: false,
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const headExportMatch = headTxt.match(/module\.exports\s*=\s*\{([\s\S]*?)\};/);
        if (headExportMatch) {
          headExportKeys = new Set(
            headExportMatch[1]
              .split(',')
              .map((s) => s.trim().split(':')[0].trim())
              .filter((k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k))
          );
        }
      } catch {
        // New file absent from HEAD — evaluate all exports
      }

      const candidateKeys = headExportKeys
        ? exportKeys.filter((k) => !headExportKeys.has(k))
        : exportKeys;
      const missing = candidateKeys.filter((k) => !headerText.includes(k));
      if (missing.length > 0) {
        undocExports.push(`${relFile}: ${missing.join(', ')}`);
      }
    }
    if (undocExports.length > 0) {
      logAdvisory(`⚠ [ADVISORY] Newly added scripts/lib/ export(s) absent from @scope/@invariant header: ${undocExports.join(' | ')}`);
    }
  } catch {
    // Git not available in isolated container
  }
  return docViolations;
}

function validateReleaseAndParityGates(rootDir, { decisionsCorpus }) {
  const docViolations = [];
  const pkgJsonPath = path.join(rootDir, 'package.json');
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const validAdrSet = decisionsCorpus?.validAdrSet || new Set();
  // 8. SemVer Release Parity, Roadmap Version Floor, Latest-ADR Sync & Anti-Bloat Patch Cap Gate
  // compareSemVer imported at module scope

  if (fs.existsSync(pkgJsonPath)) {
    const pkgMeta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
    const pkgVersion = String(pkgMeta.version || '').trim();
    if (!/^\d+\.\d+\.\d+$/.test(pkgVersion)) {
      docViolations.push(
        `Invalid SemVer version "${pkgVersion}" in package.json (expected MAJOR.MINOR.PATCH).`
      );
    } else {
      const [majorVer, minorVer] = pkgVersion.split('.');
      const majorMinor = `${majorVer}.${minorVer}`;

      const lockPath = path.join(rootDir, 'package-lock.json');
      if (fs.existsSync(lockPath)) {
        const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf-8'));
        const rootPkgVer = lockJson.packages && lockJson.packages[''] && lockJson.packages[''].version;
        if (lockJson.version !== pkgVersion || rootPkgVer !== pkgVersion) {
          docViolations.push(
            `Version drift in package-lock.json: found "${lockJson.version}" / "${rootPkgVer}", expected "${pkgVersion}" (run "npm run docs:sync").`
          );
        }
      }

      const changelogPath = path.join(rootDir, 'CHANGELOG.md');
      let topChangelogBlock = '';
      if (fs.existsSync(changelogPath)) {
        const changelogText = fs.readFileSync(changelogPath, 'utf-8');
        const topVerMatch = changelogText.match(/^## \[([^\]]+)\]/m);
        if (!topVerMatch || topVerMatch[1] !== pkgVersion) {
          docViolations.push(
            `Version drift in CHANGELOG.md: top release is "[${topVerMatch ? topVerMatch[1] : 'missing'}]", expected "[${pkgVersion}]" (run "npm run docs:sync").`
          );
        }
        const headerToken = `## [${pkgVersion}]`;
        const headerStart = changelogText.indexOf(headerToken);
        if (headerStart !== -1) {
          const nextSectionIdx = changelogText.indexOf(
            '\n## [',
            headerStart + headerToken.length
          );
          topChangelogBlock =
            nextSectionIdx !== -1
              ? changelogText.slice(headerStart, nextSectionIdx)
              : changelogText.slice(headerStart);
        }
      }

      const readmePath = path.join(rootDir, 'README.md');
      let latestReadmeBlock = '';
      if (fs.existsSync(readmePath)) {
        const readmeFull = fs.readFileSync(readmePath, 'utf-8');
        const blockMatch = readmeFull.match(
          /<!-- BEGIN:latest-release -->([\s\S]*?)<!-- END:latest-release -->/
        );
        latestReadmeBlock = blockMatch ? blockMatch[1] : '';
        if (!latestReadmeBlock.includes(`## 🛠️ Latest Improvements (v${pkgVersion})`)) {
          docViolations.push(
            `Version drift in README.md Latest Improvements: expected "## 🛠️ Latest Improvements (v${pkgVersion})" (run "npm run docs:sync").`
          );
        }

        const cleanDepVer = (raw) => String(raw || '').replace(/^[~^>=<\s]+/, '').trim();
        const expectedBadgeTokens = [
          { label: 'Next.js', token: `badge/Next.js-${cleanDepVer(pkgMeta.dependencies?.next)}%20(Turbopack)` },
          { label: 'React', token: `badge/React-${cleanDepVer(pkgMeta.dependencies?.react)}-blue` },
          { label: 'TypeScript', token: `badge/TypeScript-${cleanDepVer(pkgMeta.devDependencies?.typescript)}-3178C6` },
          { label: 'Tailwind CSS', token: `badge/Tailwind%20CSS-${cleanDepVer(pkgMeta.devDependencies?.tailwindcss)}-38B2AC` },
          {
            label: 'TanStack Query',
            token: `badge/TanStack%20Query-${cleanDepVer(pkgMeta.dependencies?.['@tanstack/react-query'])}-FF4154`,
          },
          { label: 'Zustand', token: `badge/Zustand-${cleanDepVer(pkgMeta.dependencies?.zustand)}-443E38` },
          {
            label: 'Framer Motion',
            token: `badge/Framer%20Motion-${cleanDepVer(pkgMeta.dependencies?.['framer-motion'])}-0055FF`,
          },
          {
            label: 'Node.js',
            token: `badge/Node.js-%3E%3D${(cleanDepVer(pkgMeta.engines?.node || '24.0.0').split('.')[0] || '24')}%20LTS`,
          },
          { label: 'MSW', token: `badge/MSW-${cleanDepVer(pkgMeta.devDependencies?.msw)}-FF6A33` },
        ];
        for (const badge of expectedBadgeTokens) {
          if (!readmeFull.includes(badge.token)) {
            docViolations.push(
              `Dependency badge drift in README.md for ${badge.label}: expected "${badge.token}" matching package.json (run "npm run docs:sync").`
            );
          }
        }
      }

      const roadmapPath = path.join(rootDir, 'ROADMAP.md');
      if (fs.existsSync(roadmapPath)) {
        const roadmapText = fs.readFileSync(roadmapPath, 'utf-8');
        if (!roadmapText.includes(`Current%20Release-v${pkgVersion}`)) {
          docViolations.push(
            `Version drift in ROADMAP.md badge: expected "Current%20Release-v${pkgVersion}" (run "npm run docs:sync").`
          );
        }
      }

      const securityPath = path.join(rootDir, 'SECURITY.md');
      if (fs.existsSync(securityPath)) {
        const securityText = fs.readFileSync(securityPath, 'utf-8');
        if (
          !securityText.includes(`| **${majorMinor}.x** |`) ||
          !securityText.includes(`| < ${majorMinor}.0 |`)
        ) {
          docViolations.push(
            `Version drift in SECURITY.md Supported Versions: expected "**${majorMinor}.x**" and "< ${majorMinor}.0" (run "npm run docs:sync").`
          );
        }

        try {
          const {
            auditSecurityDocumentationParity,
          } = require('../sast-validators');
          const sastExports = Object.keys(require('../sast-validators'));
          const securityPlugin = require('../../eslint-rules/bookarium-security');
          const eslintRuleNames = Object.keys((securityPlugin && securityPlugin.rules) || {});
          const sqlEntities = fs.existsSync(schemaPath)
            ? extractSqlSchemaEntities(fs.readFileSync(schemaPath, 'utf-8'))
            : { tableNames: [], hasMigrationLedger: false };
          const expectedDbTableCount =
            sqlEntities.tableNames.length + (sqlEntities.hasMigrationLedger ? 1 : 0);
          const syncCatalogPath = path.join(rootDir, 'scripts', 'sync-gutenberg-catalog.js');
          const syncCatalogText = fs.existsSync(syncCatalogPath)
            ? fs.readFileSync(syncCatalogPath, 'utf-8')
            : '';
          const secParityIssues = auditSecurityDocumentationParity({
            securityMarkdown: securityText,
            eslintRuleNames,
            sastValidatorExports: sastExports,
            expectedDbTableCount,
            syncCatalogText,
          });
          docViolations.push(...secParityIssues);
        } catch (err) {
          docViolations.push(`Failed circular security documentation parity check: ${err.message}`);
        }
      }

      try {
        const { auditLegalDocumentationParity } = require('../sast-validators');
        const privacyPagePath = path.join(rootDir, 'src', 'app', '(app)', 'privacy', 'page.tsx');
        const termsPagePath = path.join(rootDir, 'src', 'app', '(app)', 'terms', 'page.tsx');
        const copyrightPagePath = path.join(rootDir, 'src', 'app', '(app)', 'copyright', 'page.tsx');
        const deleteModalPath = path.join(
          rootDir,
          'src',
          'components',
          'account',
          'AccountDeleteModal.tsx'
        );
        const swMeta = extractServiceWorkerMetadata(rootDir);
        const legalSpec = extractRuntimeSpecConstants(rootDir);
        const legalParityIssues = auditLegalDocumentationParity({
          privacySource: fs.existsSync(privacyPagePath)
            ? fs.readFileSync(privacyPagePath, 'utf-8')
            : '',
          termsSource: fs.existsSync(termsPagePath)
            ? fs.readFileSync(termsPagePath, 'utf-8')
            : '',
          copyrightSource: fs.existsSync(copyrightPagePath)
            ? fs.readFileSync(copyrightPagePath, 'utf-8')
            : '',
          deleteModalSource: fs.existsSync(deleteModalPath)
            ? fs.readFileSync(deleteModalPath, 'utf-8')
            : '',
          swCacheName: swMeta.cacheName,
          maxCachedCovers: legalSpec.caches.maxCachedCovers,
          coverCacheTtlDays: legalSpec.caches.coverCacheTtlDays,
          defaultOfflineStorageLimitMb: legalSpec.stores.defaultOfflineStorageLimitMb,
          cdnTextSeconds: legalSpec.routeCache.contentText.sMaxAge,
          cdnCoverSeconds: legalSpec.routeCache.contentCover.sMaxAge,
        });
        docViolations.push(...legalParityIssues);
      } catch (err) {
        docViolations.push(`Failed legal/privacy documentation parity check: ${err.message}`);
      }

      if (fs.existsSync(readmePath)) {
        const readmeText = fs.readFileSync(readmePath, 'utf-8');
        if (!/Pass 7[^\r\n]*(?:routes-manifest|HTTP probe|next start)/i.test(readmeText)) {
          docViolations.push(
            'Security/Gateway drift in README.md: Pass 7 table row should describe routes-manifest / live HTTP probe verification.'
          );
        }
        if (!/`npm run security:audit`[^\r\n]*Pass 5/.test(readmeText)) {
          docViolations.push(
            'CLI matrix drift in README.md: `npm run security:audit` description should cite Pass 0.5, Pass 0.75 & Pass 5.'
          );
        }
        if (!readmeText.includes('.sha256')) {
          docViolations.push(
            'Catalog integrity drift in README.md: catalog-cache workflow description should reference .sha256 verification.'
          );
        }
        if (!readmeText.includes(`\`${PROTECTED_CONTRACTED_MODULES.length}\` Tier-1..Tier-4 protected`)) {
          docViolations.push(
            `Protected contract count drift in README.md: expected "\`${PROTECTED_CONTRACTED_MODULES.length}\` Tier-1..Tier-4 protected" (run "npm run docs:sync").`
          );
        }
      }

      // T3 package.json script documentation parity (CLI guides + scriptMetaMap)
      const pkgScriptsPath = path.join(rootDir, 'package.json');
      if (fs.existsSync(pkgScriptsPath)) {
        const pkgScriptsJson = JSON.parse(fs.readFileSync(pkgScriptsPath, 'utf-8'));
        const cliGuideCorpus = ['README.md', 'docs/PIPELINE_GUIDE.md', 'DEVELOPMENT.md']
          .map((rel) => {
            const abs = path.join(rootDir, rel);
            return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : '';
          })
          .join('\n');
        const matrixSrcPath = path.join(rootDir, 'scripts', 'generate-architecture-matrix.js');
        const matrixSrcText = fs.existsSync(matrixSrcPath)
          ? fs.readFileSync(matrixSrcPath, 'utf-8')
          : '';
        const exemptPkgScripts = new Set(['prepare', 'test']);
        for (const [cmdName, cmdValue] of Object.entries(pkgScriptsJson.scripts || {})) {
          if (exemptPkgScripts.has(cmdName)) continue;
          const escapedCmd = cmdName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const documentedPattern = new RegExp(
            `(?:npm\\s+(?:run\\s+)?${escapedCmd}|\\\`${escapedCmd}\\\`|\\/\\s*${escapedCmd})(?![A-Za-z0-9:_-])`
          );
          if (!documentedPattern.test(cliGuideCorpus)) {
            docViolations.push(
              `T3 script documentation drift: package.json script "${cmdName}" is undocumented across README.md, docs/PIPELINE_GUIDE.md, and DEVELOPMENT.md.`
            );
          }
          const singleScriptMatch = String(cmdValue).match(
            /^node\s+(scripts\/[A-Za-z0-9._/-]+\.js)(?:\s|$)/
          );
          if (singleScriptMatch) {
            const targetScriptRel = singleScriptMatch[1];
            if (matrixSrcText && !matrixSrcText.includes(`'${targetScriptRel}'`)) {
              docViolations.push(
                `T3 scriptMetaMap drift: package.json script "${cmdName}" invokes "${targetScriptRel}", which is missing from scriptMetaMap in scripts/generate-architecture-matrix.js.`
              );
            }
          }
        }
      }

      const prTemplatePath = path.join(rootDir, '.github', 'pull_request_template.md');
      if (fs.existsSync(prTemplatePath)) {
        const prTplText = fs.readFileSync(prTemplatePath, 'utf-8');
        if (!/GPL.*AGPL|BANNED_PACKAGE_LICENSES/i.test(prTplText) || !prTplText.includes('sast-validators')) {
          docViolations.push(
            'Checklist drift in .github/pull_request_template.md: Pass 0.75 must reference sast-validators.js and offline GPL/AGPL license checks.'
          );
        }
        if (!/routes-manifest|127\.0\.0\.1|HTTP probe/i.test(prTplText)) {
          docViolations.push(
            'Checklist drift in .github/pull_request_template.md: Pass 7 must reference compiled routes-manifest header and live HTTP probe verification.'
          );
        }
      }

      const releaseWfPath = path.join(rootDir, '.github', 'workflows', 'release.yml');
      if (fs.existsSync(releaseWfPath)) {
        const releaseWfText = fs.readFileSync(releaseWfPath, 'utf-8');
        if (!releaseWfText.includes(`default: 'v${pkgVersion}'`)) {
          docViolations.push(
            `Version drift in .github/workflows/release.yml: expected "default: 'v${pkgVersion}'" (run "npm run docs:sync").`
          );
        }
      }

      const bugReportTplPath = path.join(rootDir, '.github', 'ISSUE_TEMPLATE', 'bug_report.yml');
      if (fs.existsSync(bugReportTplPath)) {
        const bugReportTplText = fs.readFileSync(bugReportTplPath, 'utf-8');
        if (!bugReportTplText.includes(`e.g. v${pkgVersion},`)) {
          docViolations.push(
            `Version drift in .github/ISSUE_TEMPLATE/bug_report.yml: expected placeholder "e.g. v${pkgVersion}," (run "npm run docs:sync").`
          );
        }
      }

      const ghaActionsDocPath = path.join(rootDir, 'docs', 'GITHUB_ACTIONS.md');
      if (fs.existsSync(ghaActionsDocPath)) {
        const ghaActionsDocText = fs.readFileSync(ghaActionsDocPath, 'utf-8');
        if (
          !ghaActionsDocText.includes(
            `\`workflow_dispatch\` with required \`tag\` string (default \`'v${pkgVersion}'\`,`
          )
        ) {
          docViolations.push(
            `Version drift in docs/GITHUB_ACTIONS.md: expected "default \`'v${pkgVersion}'\`" (run "npm run docs:sync").`
          );
        }
      }

      // Box-Capacity Auto-Bump (<= 6 bullets/release, <= 1200 chars/bullet, valid non-capped ADRs for >= 2.9.0) & Active Minor-Series ADR Sync
      let latestReleaseAdrs = new Set();
      try {
        const { RELEASES } = require('../../generate-changelog');
        if (Array.isArray(RELEASES)) {
          RELEASES.forEach((rel, relIdx) => {
            if (!rel || !rel.version || compareSemVer(rel.version, '2.9.0') < 0) return;
            const bullets = Object.values(rel.sections || {}).flat();
            if (bullets.length < 1 || bullets.length > 6) {
              docViolations.push(
                `Box-Capacity Bullet Cap violation: Release [${rel.version}] in scripts/generate-changelog.js has ${bullets.length} bullets (must be between 1 and 6 bullets per release to match README.md Latest Improvements). Open a new patch release or consolidate.`
              );
            }
            bullets.forEach((b, bIdx) => {
              if (typeof b !== 'string') {
                docViolations.push(
                  `Invalid non-string changelog bullet: Release [${rel.version}] bullet #${bIdx + 1} in scripts/generate-changelog.js must be a string (got ${typeof b}: ${String(b)}).`
                );
              } else if (b.length > 1200) {
                docViolations.push(
                  `Per-Bullet Character Cap violation: Release [${rel.version}] bullet #${bIdx + 1} in scripts/generate-changelog.js is ${b.length} chars (exceeds 1,200 char maximum). Split into focused thematic bullets or open a new patch release.`
                );
              }
            });
            const relAdrs = new Set(
              bullets.flatMap((b) =>
                typeof b === 'string' ? [...b.matchAll(/\bADR-\d{3}\b/g)].map((m) => m[0]) : []
              )
            );
            if (relIdx === 0) {
              latestReleaseAdrs = relAdrs;
            }
            for (const adrId of relAdrs) {
              if (validAdrSet.size > 0 && !validAdrSet.has(adrId)) {
                docViolations.push(
                  `Unknown CHANGELOG ADR reference "${adrId}" in release [${rel.version}] of scripts/generate-changelog.js (not found in docs/DECISIONS.md).`
                );
              }
            }
          });
        }
      } catch (err) {
        docViolations.push(`Failed to validate RELEASES in scripts/generate-changelog.js: ${err.message}`);
      }

      if (decisionsCorpus.latestAdrId && topChangelogBlock) {
        const latestAdrId = decisionsCorpus.latestAdrId;
        const changelogFull = fs.existsSync(changelogPath)
          ? fs.readFileSync(changelogPath, 'utf-8')
          : '';
        const seriesBlocks = changelogFull
          .split('\n## [')
          .slice(1)
          .filter((block) => block.startsWith(`${majorMinor}.`));
        const activeSeriesText = seriesBlocks.length > 0 ? seriesBlocks.join('\n') : topChangelogBlock;
        if (!activeSeriesText.includes(latestAdrId)) {
          docViolations.push(
            `Latest decision record ${latestAdrId} from docs/DECISIONS.md is not cited in active series [${majorMinor}.x] of CHANGELOG.md (update scripts/generate-changelog.js and run "npm run docs:sync").`
          );
        }
        if (latestReleaseAdrs.size > 0 && latestReadmeBlock && !/\bADR-\d{3}\b/.test(latestReadmeBlock)) {
          docViolations.push(
            `README.md Latest Improvements (v${pkgVersion}) does not cite any ADR-XXX decision record (run "npm run docs:sync").`
          );
        }
      }

      // Roadmap Verified Feature Version Floor Gate
      try {
        const { ROADMAP_MILESTONES } = require('../../generate-roadmap');
        if (Array.isArray(ROADMAP_MILESTONES)) {
          for (const milestone of ROADMAP_MILESTONES) {
            for (const feat of milestone.features || []) {
              if (
                feat &&
                feat.targetMinVersion &&
                typeof feat.check === 'function' &&
                feat.check()
              ) {
                if (compareSemVer(pkgVersion, feat.targetMinVersion) < 0) {
                  docViolations.push(
                    `Roadmap version floor violation: Feature "${feat.title}" in ${milestone.id.toUpperCase()} is verified on disk ([x]), requiring version >= ${feat.targetMinVersion}, but package.json is ${pkgVersion}.`
                  );
                }
              }
            }
          }
        }
      } catch (err) {
        docViolations.push(`Failed to evaluate ROADMAP_MILESTONES version floor: ${err.message}`);
      }
    }
  }

  return docViolations;
}

module.exports = {
  compareSemVer,
  validateWorkingTreeFreshness,
  validateReleaseAndParityGates,
};
