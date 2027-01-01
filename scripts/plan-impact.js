/**
 * @module scripts/plan-impact
 * @scope Read-only planning and post-execution impact analyzer mapping target repository paths (explicit CLI args or live `git` working-tree diffs) to `PLAN_TEMPLATE.md` triggers (`T1`–`T6`), Stage `4a` generator/verifier hits, Stage `4c` editable guide hits, `CODEBASE_MAP.md` subsystems/diagrams, `@adr` contracts, and 1:1 co-located test expectations.
 * @invariant Never modify repository files, execute network calls, or pass CLI arguments into subprocesses (`execFileSync('git', ...)` runs strictly with static literal arguments and `{ shell: false }`); normalize and confine all file reads inside `rootDir`, deriving script/doc/CI inventories dynamically with zero hardcoded repo counts or file lists.
 * @rationale Replaces manual Stage `0b` / Stage `5b` grep sweeps with a deterministic, sub-second, self-maintaining manifest so documentation, generator lookup maps, and co-located test updates are never omitted during planning or execution.
 * @adr ADR-079, ADR-081
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { collectScriptFiles } = require('./lib/ast-parser');

const DEFAULT_ROOT = path.resolve(__dirname, '..');

const GENERIC_BASENAMES = new Set([
  'page',
  'route',
  'index',
  'layout',
  'types',
  'utils',
  'helpers',
  'constants',
  'schema',
  'readme',
  'agents',
  'config',
  'setup',
  'mocks',
  'handlers',
  'error',
  'loading',
  'not-found',
]);

const EDITABLE_GUIDE_CANDIDATES = [
  'README.md',
  'DEVELOPMENT.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'AGENTS.md',
  '.agents/AGENTS.md',
  '.agents/PLAN_TEMPLATE.md',
  '.agents/AUDIT_TEMPLATE.md',
  '.github/pull_request_template.md',
  '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml',
  '.github/ISSUE_TEMPLATE/good_first_issue.yml',
  '.github/ISSUE_TEMPLATE/config.yml',
  '.github/dependabot.yml',
  '.github/FUNDING.yml',
  '.github/assets/README.md',
  'docs/INFRASTRUCTURE.md',
  'docs/PIPELINE_GUIDE.md',
  'docs/GITHUB_ACTIONS.md',
  'docs/DECISIONS.md',
];

const TEST_EXT_CANDIDATES = ['.test.ts', '.test.tsx'];

function normalizeTargetPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  let normalized = rawPath.trim().replace(/\\/g, '/').replace(/^"|"$/g, '');
  if (!normalized || normalized.includes('\0')) return null;
  normalized = normalized.replace(/^\.\//, '');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return null;
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((segment) => segment === '..')) return null;
  return parts.join('/');
}

function parseCliArgs(argv) {
  const args = Array.isArray(argv) ? argv : [];
  let json = false;
  const targets = [];
  const invalidTargets = [];

  for (const token of args) {
    if (token === '--') continue;
    if (token === '--json') {
      json = true;
      continue;
    }
    if (token.startsWith('--')) continue;
    const normalized = normalizeTargetPath(token);
    if (normalized) {
      if (!targets.includes(normalized)) targets.push(normalized);
    } else {
      invalidTargets.push(String(token));
    }
  }

  return { json, targets, invalidTargets };
}

function safeReadInsideRoot(rootDir, relPath) {
  const normalized = normalizeTargetPath(relPath);
  if (!normalized) return null;
  const resolvedRoot = path.resolve(rootDir);
  const resolvedPath = path.resolve(resolvedRoot, normalized);
  const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  if (!resolvedPath.startsWith(rootPrefix)) return null;
  if (!fs.existsSync(resolvedPath)) return null;
  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile()) return null;
  return fs.readFileSync(resolvedPath, 'utf-8');
}

function collectWorkingTreeTargets(rootDir) {
  const found = new Set();
  const gitCalls = [
    ['diff', '--name-only', 'HEAD'],
    ['ls-files', '--others', '--exclude-standard'],
  ];

  for (const gitArgs of gitCalls) {
    try {
      const output = execFileSync('git', gitArgs, {
        cwd: rootDir,
        encoding: 'utf-8',
        shell: false,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for (const line of output.split(/\r?\n/)) {
        const normalized = normalizeTargetPath(line);
        if (normalized) found.add(normalized);
      }
    } catch {
      // Git unavailable or empty HEAD in isolated test fixture
    }
  }

  return Array.from(found).sort();
}

function extractCiGeneratedArtifacts(rootDir) {
  const ciText = safeReadInsideRoot(rootDir, '.github/workflows/ci.yml');
  if (!ciText) return [];
  const artifacts = new Set();
  const lines = ciText.replace(/\r\n/g, '\n').split('\n');

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed.includes('git diff --exit-code')) continue;
    const afterDash = trimmed.split(/\s--\s/)[1];
    if (afterDash !== undefined) {
      for (const token of afterDash.split(/\s+/)) {
        const clean = normalizeTargetPath(
          token.replace(/\\$/, '').replace(/['"`]/g, '').replace(/\/$/, '')
        );
        if (clean) artifacts.add(clean);
      }
      if (trimmed.endsWith('\\')) {
        for (let j = i + 1; j < lines.length; j++) {
          const contTrimmed = lines[j].trim();
          if (!contTrimmed || contTrimmed.startsWith('git ') || contTrimmed.startsWith('-')) break;
          const cleaned = normalizeTargetPath(
            contTrimmed.replace(/\s*\\$/, '').replace(/['"`]/g, '').replace(/\/$/, '')
          );
          if (cleaned) artifacts.add(cleaned);
          if (!contTrimmed.endsWith('\\')) break;
        }
      }
    }
  }
  return Array.from(artifacts).sort();
}

function classifyTriggers(targetPaths, { ciGeneratedArtifacts = [] } = {}) {
  const triggers = new Set();
  const ciSet = new Set(ciGeneratedArtifacts.map((entry) => entry.replace(/\/$/, '')));

  for (const relPath of targetPaths) {
    const isTest = /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mts|cts)$/.test(relPath);
    if (
      !isTest &&
      (/^src\/.+\.(?:ts|tsx|js|jsx|mts|cts)$/.test(relPath) ||
        /^scripts\/.+\.(?:js|cjs|mjs)$/.test(relPath))
    ) {
      triggers.add('T1');
    }

    const isCiArtifact =
      ciSet.has(relPath) ||
      Array.from(ciSet).some((dir) => relPath.startsWith(`${dir}/`));
    if (isCiArtifact) {
      triggers.add('T2');
    }

    if (
      relPath === 'package.json' ||
      relPath === 'package-lock.json' ||
      relPath === 'knip.json'
    ) {
      triggers.add('T3');
    }

    if (
      relPath === 'scripts/verify-build.js' ||
      relPath === 'scripts/approval-gate.js' ||
      relPath === 'scripts/lib/ast-parser.js' ||
      relPath.startsWith('scripts/lib/ast/') ||
      relPath === 'scripts/lib/sast-validators.js' ||
      relPath.startsWith('scripts/lib/sast/') ||
      relPath.startsWith('scripts/lib/verify/') ||
      relPath.startsWith('scripts/lib/architecture/') ||
      relPath === 'scripts/lib/schema-workflow-parser.js' ||
      relPath === 'scripts/lib/mermaid-validator.js' ||
      relPath.startsWith('scripts/eslint-rules/')
    ) {
      triggers.add('T4');
    }

    if (
      relPath.startsWith('.github/workflows/') ||
      relPath === '.github/dependabot.yml' ||
      relPath === '.env.example'
    ) {
      triggers.add('T5');
    }

    if (
      relPath === 'supabase/schema.sql' ||
      relPath === 'src/types/database.types.ts' ||
      /^src\/app\/\((?:app|public)\)\/(?:privacy|terms|copyright)\//.test(relPath) ||
      relPath === 'src/components/account/AccountDeleteModal.tsx' ||
      relPath === 'public/sw.js'
    ) {
      triggers.add('T6');
    }
  }

  return ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'].filter((code) => triggers.has(code));
}

function buildSearchTokens(targetPath) {
  const normalized = normalizeTargetPath(targetPath);
  if (!normalized) return [];
  const tokens = new Set([normalized]);

  const parsed = path.posix.parse(normalized);
  const baseLower = parsed.name.toLowerCase();
  if (parsed.name.length >= 4 && !GENERIC_BASENAMES.has(baseLower)) {
    tokens.add(parsed.base);
  }
  if (parsed.base === 'package.json') {
    tokens.add('package.json');
  }

  return Array.from(tokens);
}

function scanFileForTokens(content, tokens) {
  const matchedTokens = new Set();
  const lines = [];
  const splitLines = content.split(/\r?\n/);

  for (let idx = 0; idx < splitLines.length; idx++) {
    const lineText = splitLines[idx];
    let hitOnLine = false;
    for (const token of tokens) {
      if (lineText.includes(token)) {
        matchedTokens.add(token);
        hitOnLine = true;
      }
    }
    if (hitOnLine && lines.length < 5) {
      lines.push(idx + 1);
    }
  }

  if (matchedTokens.size === 0) return null;
  return { matchedTokens: Array.from(matchedTokens), lines };
}

function parseCodebaseMapMatches(rootDir, tokens) {
  const mapText = safeReadInsideRoot(rootDir, 'docs/CODEBASE_MAP.md');
  const subsystems = new Set();
  const diagrams = new Set();
  const adrs = new Set();
  if (!mapText || tokens.length === 0) {
    return { subsystems: [], diagrams: [], adrs: [] };
  }

  const normalizedText = mapText.replace(/\r\n/g, '\n');
  const sectionHeader = '## 🧭 Subsystem Routing Matrix';
  const startIdx = normalizedText.indexOf(sectionHeader);
  const body =
    startIdx !== -1
      ? normalizedText.slice(startIdx + sectionHeader.length)
      : normalizedText;
  const endMatch = body.match(/\n(?:##\s|---)/);
  const matrixSection = endMatch ? body.slice(0, endMatch.index) : body;

  for (const line of matrixSection.split('\n')) {
    if (!line.startsWith('| **')) continue;
    const hit = tokens.some((token) => line.includes(token));
    if (!hit) continue;

    const cols = line.split('|').map((c) => c.trim());
    if (cols[1]) {
      subsystems.add(cols[1].replace(/\*\*/g, ''));
    }
    for (const diagMatch of line.matchAll(/Diagram\s+\d+/g)) {
      diagrams.add(diagMatch[0]);
    }
    for (const adrMatch of line.matchAll(/ADR-\d{3}/g)) {
      adrs.add(adrMatch[0]);
    }
  }

  return {
    subsystems: Array.from(subsystems).sort(),
    diagrams: Array.from(diagrams).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    adrs: Array.from(adrs).sort(),
  };
}

function extractDirectAdrs(rootDir, targetPaths) {
  const adrs = new Set();
  for (const relPath of targetPaths) {
    if (!/\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/.test(relPath)) continue;
    const content = safeReadInsideRoot(rootDir, relPath);
    if (!content) continue;
    const header = content.slice(0, 4000);
    for (const match of header.matchAll(/@adr\s+([^\r\n*]+)/g)) {
      for (const adrMatch of match[1].matchAll(/ADR-\d{3}/g)) {
        adrs.add(adrMatch[0]);
      }
    }
  }
  return Array.from(adrs).sort();
}

function extractStandaloneRunnerScripts(rootDir) {
  const candidates = [
    'scripts/lib/verify/pass5-schema-and-graph.js',
    'scripts/verify-build.js',
  ];
  const runners = new Set();
  for (const relPath of candidates) {
    const verifySrc = safeReadInsideRoot(rootDir, relPath);
    if (!verifySrc) continue;
    const blockMatch = verifySrc.match(/STANDALONE_RUNNER_SCRIPTS\s*=\s*new\s+Set\(\[([\s\S]*?)\]\)/);
    if (!blockMatch) continue;
    for (const entryMatch of blockMatch[1].matchAll(/['"](scripts\/[^'"]+)['"]/g)) {
      const normalized = normalizeTargetPath(entryMatch[1]);
      if (normalized) runners.add(normalized);
    }
    break;
  }
  return runners;
}

function isExemptFromCoLocatedTest(relPath, standaloneRunners) {
  if (standaloneRunners.has(relPath)) return true;
  if (/^src\/types\/.+\.ts$/.test(relPath)) return true;
  if (relPath === 'src/lib/gutenberg/index.ts' || relPath === 'src/lib/gutenberg/types.ts') {
    return true;
  }
  return false;
}

function findExpectedCoLocatedTests(rootDir, targetPaths) {
  const standaloneRunners = extractStandaloneRunnerScripts(rootDir);
  const results = [];
  for (const relPath of targetPaths) {
    const isScript = /^scripts\/.+\.(?:js|cjs|mjs)$/.test(relPath);
    const isSrc = /^src\/.+\.(?:ts|tsx)$/.test(relPath);
    const isTest = /\.(?:test|spec)\.(?:ts|tsx|js|jsx)$/.test(relPath);
    if (isTest || (!isScript && !isSrc)) continue;
    if (relPath.startsWith('scripts/data/')) continue;
    if (relPath.endsWith('.d.ts')) continue;

    if (isExemptFromCoLocatedTest(relPath, standaloneRunners)) {
      results.push({ target: relPath, expectedTest: null, exists: false, exempt: true });
      continue;
    }

    const parsed = path.posix.parse(relPath);
    const baseWithoutExt = parsed.dir ? `${parsed.dir}/${parsed.name}` : parsed.name;
    const candidates = isScript
      ? [`${baseWithoutExt}.test.ts`]
      : TEST_EXT_CANDIDATES.map((ext) => `${baseWithoutExt}${ext}`);

    let resolvedTest = candidates[0];
    let exists = false;
    for (const candidate of candidates) {
      const absCandidate = path.join(rootDir, candidate);
      if (fs.existsSync(absCandidate)) {
        resolvedTest = candidate;
        exists = true;
        break;
      }
    }

    results.push({ target: relPath, expectedTest: resolvedTest, exists, exempt: false });
  }
  return results;
}

function analyzePlanImpact({ rootDir = DEFAULT_ROOT, targetPaths = [] } = {}) {
  const cleanTargets = Array.from(
    new Set(targetPaths.map((p) => normalizeTargetPath(p)).filter(Boolean))
  ).sort();
  const ciGeneratedArtifacts = extractCiGeneratedArtifacts(rootDir);
  const triggers = classifyTriggers(cleanTargets, { ciGeneratedArtifacts });

  const tokenSet = new Set();
  for (const relPath of cleanTargets) {
    for (const token of buildSearchTokens(relPath)) tokenSet.add(token);
  }
  const allTokens = Array.from(tokenSet);

  const stage4aHits = [];
  if (allTokens.length > 0) {
    const scriptFiles = collectScriptFiles(rootDir);
    for (const entry of scriptFiles) {
      if (entry.rel === 'scripts/plan-impact.js') continue;
      if (cleanTargets.includes(entry.rel)) continue;
      const content = safeReadInsideRoot(rootDir, entry.rel);
      if (!content) continue;
      const scan = scanFileForTokens(content, allTokens);
      if (scan) {
        stage4aHits.push({ file: entry.rel, matchedTokens: scan.matchedTokens, lines: scan.lines });
      }
    }
  }

  const stage4cHits = [];
  if (allTokens.length > 0) {
    for (const guideRel of EDITABLE_GUIDE_CANDIDATES) {
      const content = safeReadInsideRoot(rootDir, guideRel);
      if (!content) continue;
      const scan = scanFileForTokens(content, allTokens);
      if (scan) {
        stage4cHits.push({ file: guideRel, matchedTokens: scan.matchedTokens, lines: scan.lines });
      }
    }
  }

  const mapMatches = parseCodebaseMapMatches(rootDir, allTokens);
  const directAdrs = extractDirectAdrs(rootDir, cleanTargets);
  const adrs = Array.from(new Set([...mapMatches.adrs, ...directAdrs])).sort();
  const coLocatedTests = findExpectedCoLocatedTests(rootDir, cleanTargets);
  const touchesApiMocks = cleanTargets.some((relPath) => relPath.startsWith('src/app/api/'));

  return {
    targetPaths: cleanTargets,
    triggers,
    stage4aHits,
    stage4cHits,
    subsystems: mapMatches.subsystems,
    diagrams: mapMatches.diagrams,
    adrs,
    coLocatedTests,
    touchesApiMocks,
  };
}

function formatImpactReport(result) {
  const lines = [
    '# Plan Impact Manifest (Read-Only)',
    '',
    `- **Targets (${result.targetPaths.length})**: ${result.targetPaths.length > 0 ? result.targetPaths.map((t) => `\`${t}\``).join(', ') : '_None detected_'}`,
    `- **Triggered \`PLAN_TEMPLATE.md\` Categories**: ${result.triggers.length > 0 ? result.triggers.map((t) => `\`${t}\``).join(', ') : '_None_'}`,
    `- **Subsystems**: ${result.subsystems.length > 0 ? result.subsystems.join(', ') : '_None matched in `CODEBASE_MAP.md`_'}`,
    `- **Governing Diagrams**: ${result.diagrams.length > 0 ? result.diagrams.join(', ') : '_None matched_'}`,
    `- **Governing ADRs**: ${result.adrs.length > 0 ? result.adrs.map((a) => `\`${a}\``).join(', ') : '_None matched_'}`,
    `- **API Mocks (\`src/mocks/handlers.ts\`)**: ${result.touchesApiMocks ? 'Check / update handlers' : 'Not triggered'}`,
    '',
    '## Stage 3 — Co-Located Tests',
  ];

  if (result.coLocatedTests.length === 0) {
    lines.push('- _No executable `src/` or `scripts/` targets._');
  } else {
    for (const item of result.coLocatedTests) {
      if (item.exempt) {
        lines.push(`- \`${item.target}\` (exempt)`);
      } else {
        lines.push(
          `- \`${item.target}\` -> \`${item.expectedTest}\` (${item.exists ? 'exists' : 'missing'})`
        );
      }
    }
  }

  lines.push('', '## Stage 4a — Generator & Verifier Hits');
  if (result.stage4aHits.length === 0) {
    lines.push('- _Zero references found across `scripts/**/*.js`._');
  } else {
    for (const hit of result.stage4aHits) {
      lines.push(
        `- \`${hit.file}\` (L${hit.lines.join(', L')}) — matched: ${hit.matchedTokens.map((t) => `\`${t}\``).join(', ')}`
      );
    }
  }

  lines.push('', '## Stage 4c — Editable Guide & Template Hits');
  if (result.stage4cHits.length === 0) {
    lines.push('- _Zero references found across editable guides/templates._');
  } else {
    for (const hit of result.stage4cHits) {
      lines.push(
        `- \`${hit.file}\` (L${hit.lines.join(', L')}) — matched: ${hit.matchedTokens.map((t) => `\`${t}\``).join(', ')}`
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

function main(argv = process.argv.slice(2), options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT;
  const write = options.write || ((text) => process.stdout.write(text));
  const { json, targets, invalidTargets } = parseCliArgs(argv);

  if (invalidTargets.length > 0) {
    console.warn(`⚠ Ignoring invalid path argument(s): ${invalidTargets.join(', ')}`);
  }

  const targetPaths = targets.length > 0 ? targets : collectWorkingTreeTargets(rootDir);
  const result = analyzePlanImpact({ rootDir, targetPaths });

  if (json) {
    write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    write(formatImpactReport(result));
  }
  return result;
}

if (require.main === module) {
  main();
}

module.exports = {
  parseCliArgs,
  normalizeTargetPath,
  collectWorkingTreeTargets,
  extractCiGeneratedArtifacts,
  extractStandaloneRunnerScripts,
  classifyTriggers,
  buildSearchTokens,
  analyzePlanImpact,
  formatImpactReport,
  main,
};
