/**
 * @module scripts/lib/sast/supply-chain-and-workflows
 * @scope Layer-1 supply-chain and GitHub Actions security validators exporting `BANNED_LIFECYCLE_HOOKS`, `BANNED_PACKAGE_LICENSES`, `ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES`, `validatePackageLockAndLifecycle`, and `validateGitHubWorkflowSecurity`.
 * @invariant Enforce SHA-512 lockfile integrity, HTTPS registry URLs, copyleft license bans, `ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES` / banned lifecycle scripts, 40-char commit-SHA Action pinning, read-only top-level workflow permissions, `persist-credentials: false`, `always() && !cancelled()`, Dependabot `cooldown`, `catalog-sync.yml` `--require-checksum`/`refs/heads/master`, `release.yml` write-job isolation, per-job comment-stripped `workflow_run` `head_sha` `head_repository.full_name == github.repository` enforcement, per-job comment-stripped `workflow_dispatch` secret-bearing `if: github.ref == 'refs/heads/master'` gating, and default `rootDir` resolved three levels up (`path.resolve(__dirname, '../../..')`) with zero `child_process` usage.
 * @rationale Isolating supply-chain and CI YAML security audits into a dedicated module keeps Pillar 1 checks readable and independently unit-testable behind the 20-key `sast-validators.js` barrel.
 * @adr ADR-073, ADR-080, ADR-081, ADR-082
 */

const fs = require('fs');
const path = require('path');

const BANNED_LIFECYCLE_HOOKS = [
  'preinstall',
  'install',
  'postinstall',
  'preprepare',
  'postprepare',
  'prepublish',
  'prepublishOnly',
  'prepack',
  'postpack',
  'preuninstall',
  'uninstall',
  'postuninstall',
  'dependencies',
];

const ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES = new Set(['node_modules/fsevents']);

const BANNED_PACKAGE_LICENSES = [
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
];

const BANNED_COPYLEFT_TOKEN_REGEX =
  /(?:^|[^A-Z0-9-])(A?GPL(?:-\d+(?:\.\d+)?)?(?:-(?:only|or-later))?)(?=$|[^A-Z0-9-])/i;

function findBannedPackageLicense(pkgMeta) {
  if (!pkgMeta || typeof pkgMeta !== 'object') return null;
  const candidates = [];
  if (typeof pkgMeta.license === 'string') {
    candidates.push(pkgMeta.license);
  } else if (pkgMeta.license && typeof pkgMeta.license.type === 'string') {
    candidates.push(pkgMeta.license.type);
  }
  if (Array.isArray(pkgMeta.licenses)) {
    for (const entry of pkgMeta.licenses) {
      if (typeof entry === 'string') candidates.push(entry);
      else if (entry && typeof entry.type === 'string') candidates.push(entry.type);
    }
  }
  for (const rawLicense of candidates) {
    const match = String(rawLicense).match(BANNED_COPYLEFT_TOKEN_REGEX);
    if (match && match[1]) {
      return rawLicense.trim();
    }
  }
  return null;
}

/**
 * Audits `package-lock.json` and `package.json` for SHA-512 SRI integrity, HTTPS npm registry
 * origins, specifier synchronization, and forbidden lifecycle execution hooks.
 */
function validatePackageLockAndLifecycle(lockData, pkgData) {
  const lockViolations = [];
  if (!lockData || typeof lockData !== 'object') {
    lockViolations.push('Missing or invalid package-lock.json payload.');
    return lockViolations;
  }
  if (!pkgData || typeof pkgData !== 'object') {
    lockViolations.push('Missing or invalid package.json payload.');
    return lockViolations;
  }

  if (typeof lockData.lockfileVersion !== 'number' || lockData.lockfileVersion < 3) {
    lockViolations.push(`package-lock.json lockfileVersion must be >= 3 (found ${lockData.lockfileVersion}).`);
  }

  for (const hookName of BANNED_LIFECYCLE_HOOKS) {
    if (pkgData.scripts && pkgData.scripts[hookName]) {
      lockViolations.push(
        `Unauthorized npm lifecycle script "${hookName}" in package.json (Supply-chain execution risk). Only "prepare": "husky" is permitted.`
      );
    }
  }
  if (pkgData.scripts && pkgData.scripts.prepare && pkgData.scripts.prepare !== 'husky') {
    lockViolations.push(
      `Unexpected "prepare" script in package.json: "${pkgData.scripts.prepare}" (expected "husky").`
    );
  }

  const packagesMap = lockData.packages || {};
  const rootLockEntry = packagesMap[''] || {};
  const expectedDeps = {
    ...(pkgData.dependencies || {}),
    ...(pkgData.devDependencies || {}),
  };
  const lockedRootDeps = {
    ...(rootLockEntry.dependencies || {}),
    ...(rootLockEntry.devDependencies || {}),
  };

  for (const [depName, spec] of Object.entries(expectedDeps)) {
    if (lockedRootDeps[depName] !== spec) {
      lockViolations.push(
        `package.json specifier for "${depName}" (${spec}) is out of sync with package-lock.json (${lockedRootDeps[depName] || 'missing'}).`
      );
    }
  }

  const isWorkspaceDeclare =
    Boolean(pkgData.workspaces) &&
    (!Array.isArray(pkgData.workspaces) || pkgData.workspaces.length > 0);

  function hasVerifiedBundledAncestor(pkgKey, pkgMeta) {
    if (!pkgMeta || (pkgMeta.inBundle !== true && pkgMeta.bundled !== true)) {
      return false;
    }
    let curKey = pkgKey;
    const seen = new Set([curKey]);
    while (true) {
      const nestedMarkerIdx = curKey.lastIndexOf('/node_modules/');
      if (nestedMarkerIdx <= 0) return false;
      const parentKey = curKey.slice(0, nestedMarkerIdx);
      if (seen.has(parentKey)) return false;
      seen.add(parentKey);
      const parentMeta = packagesMap[parentKey];
      if (!parentMeta || typeof parentMeta !== 'object') return false;
      if (parentMeta.inBundle === true || parentMeta.bundled === true) {
        curKey = parentKey;
        continue;
      }
      return (
        Boolean(parentMeta.resolved) &&
        String(parentMeta.resolved).startsWith('https://registry.npmjs.org/') &&
        Boolean(parentMeta.integrity) &&
        String(parentMeta.integrity).startsWith('sha512-')
      );
    }
  }

  for (const [pkgKey, pkgMeta] of Object.entries(packagesMap)) {
    if (pkgKey === '' || !pkgMeta || typeof pkgMeta !== 'object') continue;
    if (
      pkgMeta.hasInstallScript === true &&
      !ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES.has(pkgKey)
    ) {
      lockViolations.push(
        `Package "${pkgKey}" declares an unexpected npm install script ("hasInstallScript": true). Audit and allowlist explicitly if required.`
      );
    }
    const deniedLicense = findBannedPackageLicense(pkgMeta);
    if (deniedLicense) {
      lockViolations.push(
        `Package "${pkgKey}" uses denied copyleft license "${deniedLicense}" (denied policy: GPL/AGPL).`
      );
    }
    const isExemptWorkspaceLink = pkgMeta.link === true && isWorkspaceDeclare;
    const isExemptBundledChild = hasVerifiedBundledAncestor(pkgKey, pkgMeta);
    if (!isExemptWorkspaceLink && !isExemptBundledChild) {
      if (!pkgMeta.resolved || !String(pkgMeta.resolved).startsWith('https://registry.npmjs.org/')) {
        lockViolations.push(
          `Package "${pkgKey}" ${pkgMeta.resolved ? `resolves from untrusted or non-HTTPS registry: ${pkgMeta.resolved}` : 'is missing a registry "resolved" URL.'}`
        );
      }
      if (!pkgMeta.integrity || !String(pkgMeta.integrity).startsWith('sha512-')) {
        lockViolations.push(
          `Package "${pkgKey}" is missing a valid SHA-512 SRI integrity digest.`
        );
      }
    }
  }

  return lockViolations;
}

/**
 * Audits `.github/workflows/*.yml` definitions for explicit `permissions:`, anti-`pull_request_target`
 * escalation, immutable 40-char commit-SHA `uses:` pins, and safe shell input handling.
 */
function validateGitHubWorkflowSecurity(workflowsDir, rootDir = path.resolve(__dirname, '../../..')) {
  const workflowViolations = [];
  if (!fs.existsSync(workflowsDir)) {
    return workflowViolations;
  }

  for (const wfEntry of fs.readdirSync(workflowsDir)) {
    if (!/\.ya?ml$/i.test(wfEntry)) continue;
    const wfPath = path.join(workflowsDir, wfEntry);
    const relWf = path.relative(rootDir, wfPath).replace(/\\/g, '/');
    const wfContent = fs.readFileSync(wfPath, 'utf-8');

    if (!/^permissions\s*:/m.test(wfContent)) {
      workflowViolations.push(
        `${relWf}: Missing explicit top-level "permissions:" block (least-privilege GitHub token scope required).`
      );
    }
    if (
      /\bpull_request_target\b/.test(wfContent) &&
      (/(?:contents|pull-requests|security-events):\s*write\b/i.test(wfContent) ||
        /\bgithub\.event\.pull_request\.head\b/i.test(wfContent))
    ) {
      workflowViolations.push(
        `${relWf}: Combining "pull_request_target" with write permissions or PR head checkout risks untrusted fork escalation.`
      );
    }
    if (
      (wfEntry === 'r2-sync.yml' || wfEntry === 'r2-content-scan.yml') &&
      /\bSUPABASE_SERVICE_ROLE_KEY\b/.test(wfContent)
    ) {
      workflowViolations.push(
        `${relWf}: Least-privilege violation — "${wfEntry}" must not inject SUPABASE_SERVICE_ROLE_KEY (use NEXT_PUBLIC_SUPABASE_ANON_KEY or R2-only credentials).`
      );
    }
    if (wfEntry === 'dependency-review.yml') {
      for (const requiredSpdx of ['GPL-2.0-only', 'GPL-3.0-only', 'AGPL-3.0-only', 'AGPL-3.0-or-later']) {
        if (!wfContent.includes(requiredSpdx)) {
          workflowViolations.push(
            `${relWf}: deny-licenses must include explicit SPDX identifier "${requiredSpdx}".`
          );
        }
      }
    }

    const lines = wfContent.split(/\r?\n/);
    const jobsStartIdx = lines.findIndex((l) => /^jobs\s*:/i.test(l));
    const topLevelSection =
      jobsStartIdx >= 0 ? lines.slice(0, jobsStartIdx).join('\n') : wfContent;
    const topLevelHasGhRepo = /\bGH_REPO\s*:/.test(topLevelSection);
    const workflowJobs = new Map();
    if (jobsStartIdx >= 0) {
      let currentJobName = null;
      let currentJobLines = [];
      for (let i = jobsStartIdx + 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() && !line.trim().startsWith('#') && !/^\s/.test(line)) {
          break;
        }
        const jobHeaderMatch = line.match(/^  ([A-Za-z0-9_-]+)\s*:/);
        if (jobHeaderMatch) {
          if (currentJobName) {
            workflowJobs.set(currentJobName, currentJobLines.join('\n'));
          }
          currentJobName = jobHeaderMatch[1];
          currentJobLines = [line];
        } else if (currentJobName) {
          currentJobLines.push(line);
        }
      }
      if (currentJobName) {
        workflowJobs.set(currentJobName, currentJobLines.join('\n'));
      }
    }

    if (workflowJobs.size > 0) {
      for (const [jobName, jobBlock] of workflowJobs.entries()) {
        const jobHasCheckout = /\buses\s*:\s*actions\/checkout@/i.test(jobBlock);
        if (!jobHasCheckout) {
          const ghContextCmdMatch = jobBlock.match(/\bgh\s+(release|issue|pr|run|workflow|cache)\b/i);
          if (
            ghContextCmdMatch &&
            !topLevelHasGhRepo &&
            !/\bGH_REPO\s*:/.test(jobBlock) &&
            !/(?:^|\s)(?:--repo|-R)(?:\s|=)/m.test(jobBlock)
          ) {
            workflowViolations.push(
              `${relWf}: Zero-checkout workflow runs "gh ${ghContextCmdMatch[1]}" without "GH_REPO:" or "--repo"/"-R" (job "${jobName}" fails outside a .git workspace).`
            );
          }
        }
      }
    } else {
      const hasCheckout = /\buses\s*:\s*actions\/checkout@/i.test(wfContent);
      if (!hasCheckout) {
        const ghContextCmdMatch = wfContent.match(/\bgh\s+(release|issue|pr|run|workflow|cache)\b/i);
        if (
          ghContextCmdMatch &&
          !/\bGH_REPO\s*:/.test(wfContent) &&
          !/(?:^|\s)(?:--repo|-R)(?:\s|=)/m.test(wfContent)
        ) {
          workflowViolations.push(
            `${relWf}: Zero-checkout workflow runs "gh ${ghContextCmdMatch[1]}" without "GH_REPO:" or "--repo"/"-R" (fails outside a .git workspace).`
          );
        }
      }
    }

    const usesMatches = [...wfContent.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)];
    for (const m of usesMatches) {
      const actionRef = m[1];
      if (actionRef.startsWith('./') || actionRef.startsWith('.\\')) continue;
      if (!/@[0-9a-f]{40}$/i.test(actionRef)) {
        workflowViolations.push(
          `${relWf}: Unpinned mutable GitHub Action reference "${actionRef}" in uses:. Pin to an immutable 40-character commit SHA.`
        );
      }
    }

    // Enforce `persist-credentials: false` on every `actions/checkout@` step
    for (let i = 0; i < lines.length; i++) {
      const checkoutMatch = lines[i].match(/^(\s*)(?:-\s*)?uses:\s*actions\/checkout@/i);
      if (!checkoutMatch) continue;
      const stepBaseIndent = checkoutMatch[1].length;
      let hasPersistFalse = false;
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        if (!nextLine.trim() || nextLine.trim().startsWith('#')) continue;
        const nextIndent = nextLine.match(/^(\s*)/)[1].length;
        if (nextIndent < stepBaseIndent) break;
        if (nextIndent === stepBaseIndent && /^\s*-\s+/.test(nextLine)) break;
        if (nextIndent <= stepBaseIndent && /^\s*(?:-\s*)?(?:name|uses|run):/.test(nextLine)) break;
        if (/^\s*persist-credentials:\s*false\b/i.test(nextLine)) {
          hasPersistFalse = true;
          break;
        }
      }
      if (!hasPersistFalse) {
        workflowViolations.push(
          `${relWf}:${i + 1}: actions/checkout step must set "persist-credentials: false" to prevent GITHUB_TOKEN persistence in .git/config.`
        );
      }
    }

    if (/\bpermissions\s*:\s*write-all\b/i.test(wfContent)) {
      workflowViolations.push(
        `${relWf}: Broad "permissions: write-all" is forbidden. Declare least-privilege read/write scopes explicitly.`
      );
    }
    const topLevelPermLines = [];
    const wfLinesForPerm = wfContent.split(/\r?\n/);
    for (let pi = 0; pi < wfLinesForPerm.length; pi++) {
      const pLine = wfLinesForPerm[pi];
      if (/^jobs\s*:/i.test(pLine)) break;
      const topPermMatch = pLine.match(/^permissions\s*:(.*)$/i);
      if (topPermMatch) {
        if (topPermMatch[1].trim()) {
          topLevelPermLines.push(topPermMatch[1].trim());
        }
        for (let pj = pi + 1; pj < wfLinesForPerm.length; pj++) {
          const nextP = wfLinesForPerm[pj];
          if (!nextP.trim() || nextP.trim().startsWith('#')) continue;
          if (!/^\s/.test(nextP)) break;
          topLevelPermLines.push(nextP.replace(/#.*$/, '').trim());
        }
        break;
      }
    }
    const topLevelPermBlock = topLevelPermLines.join('\n');
    const topHasAnyWrite = /(?:^|[\s{,])(?:[a-z-]+)\s*:\s*write\b|\bwrite-all\b/im.test(
      topLevelPermBlock
    );
    const topHasContentsWrite = /(?:^|[\s{,])contents\s*:\s*write\b/im.test(topLevelPermBlock);
    if (topHasAnyWrite) {
      workflowViolations.push(
        `${relWf}: Top-level permissions must remain read-only (grant write permissions strictly to the isolated job).`
      );
    }

    let inRunBlock = false;
    let runIndent = 0;
    let runBufferLines = [];
    const untrustedExprInnerPattern =
      /(?:^|[^A-Za-z0-9_.])(?:inputs\.|steps\.[A-Za-z0-9_-]+\.outputs\.|needs\.[A-Za-z0-9_-]+\.outputs\.|github\.(?:ref\b|head_ref\b|ref_name\b|event\.(?:inputs|issue|pull_request|comment|discussion|commits|head_commit|workflow_run|review|release|pages|client_payload|label|sender)\b))/i;

    function flushRunBuffer(isBlockScalar) {
      if (runBufferLines.length === 0) return;
      const combinedRun = runBufferLines.map((entry) => entry.text).join('\n');
      const kindLabel = isBlockScalar ? 'script block' : 'command';
      for (const exprMatch of combinedRun.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
        const inner = exprMatch[1] || '';
        if (untrustedExprInnerPattern.test(inner)) {
          const offsetBefore = combinedRun.slice(0, exprMatch.index).split('\n').length - 1;
          const reportLine = runBufferLines[Math.min(offsetBefore, runBufferLines.length - 1)].lineNum;
          workflowViolations.push(
            `${relWf}:${reportLine}: Direct untrusted GitHub context expression inside "run:" ${kindLabel} (Shell Injection risk). Bind to "env:" first.`
          );
        }
      }
      runBufferLines = [];
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const runMatch = line.match(/^(\s*)(-\s+)?run:\s*(.*)$/);
      if (runMatch) {
        flushRunBuffer(inRunBlock);
        const inlineRun = runMatch[3].trim();
        if (/^[|>](?:[+-]?\d*|\d+[+-]?)(?:\s+#.*)?$/.test(inlineRun)) {
          inRunBlock = true;
          runIndent = runMatch[1].length + (runMatch[2] ? runMatch[2].length : 0);
          continue;
        }
        inRunBlock = false;
        runBufferLines = [{ lineNum: i + 1, text: inlineRun }];
        flushRunBuffer(false);
      } else if (inRunBlock) {
        const currentIndentMatch = line.match(/^(\s*)\S/);
        if (currentIndentMatch && currentIndentMatch[1].length <= runIndent) {
          inRunBlock = false;
          flushRunBuffer(true);
          i -= 1;
          continue;
        }
        runBufferLines.push({ lineNum: i + 1, text: line });
      }
    }
    flushRunBuffer(inRunBlock);

    // Reject bare `always()` conditions without `!cancelled()` so aborted workflows cannot still execute post/publish steps
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*(?:-\s*)?if\s*:/.test(line) && /\balways\s*\(\s*\)/.test(line) && !/\bcancelled\s*\(\s*\)/.test(line)) {
        workflowViolations.push(
          `${relWf}:${i + 1}: Bare "always()" in if: without "!cancelled()" allows cancelled runs to execute cleanup/publish steps.`
        );
      }
    }

    // Require --require-checksum and refs/heads/master gating when catalog-sync consumes/publishes catalog-cache
    if (wfEntry === 'catalog-sync.yml') {
      if (wfContent.includes('--reconcile-formats=') && !wfContent.includes('--require-checksum')) {
        workflowViolations.push(
          `${relWf}: Restored catalog snapshot consumption must enforce --require-checksum.`
        );
      }
      const publishCacheBlock = workflowJobs.get('publish-cache');
      if (publishCacheBlock && !publishCacheBlock.includes('refs/heads/master')) {
        workflowViolations.push(
          `${relWf}: publish-cache job must restrict catalog-cache updates strictly to refs/heads/master.`
        );
      }
    }

    // Ensure workflow_run workflows checking out head_sha strictly gate on head_repository == github.repository
    const uncommentedWfContent = wfContent
      .split(/\r?\n/)
      .filter((line) => !/^\s*#/.test(line))
      .map((line) => line.replace(/\s+#.*$/, ''))
      .join('\n');
    if (/^\s*workflow_run\s*:/m.test(uncommentedWfContent)) {
      const headRepoGuardRegex =
        /github\.event\.workflow_run\.head_repository\.full_name\s*==\s*github\.repository/;
      const jobsToInspect =
        workflowJobs.size > 0
          ? [...workflowJobs.entries()]
          : [['workflow', uncommentedWfContent]];
      for (const [jobName, rawJobBlock] of jobsToInspect) {
        const uncommentedJobBlock = rawJobBlock
          .split(/\r?\n/)
          .filter((line) => !/^\s*#/.test(line))
          .map((line) => line.replace(/\s+#.*$/, ''))
          .join('\n');
        if (
          /\bgithub\.event\.workflow_run\.head_sha\b/.test(uncommentedJobBlock) &&
          !headRepoGuardRegex.test(uncommentedJobBlock)
        ) {
          workflowViolations.push(
            `${relWf}: workflow_run job "${jobName}" checking out github.event.workflow_run.head_sha must enforce "github.event.workflow_run.head_repository.full_name == github.repository".`
          );
        }
      }
    }

    // Ensure workflow_dispatch jobs accessing high-privilege secrets restrict execution strictly to refs/heads/master
    if (/^\s*workflow_dispatch\s*:/m.test(uncommentedWfContent) && workflowJobs.size > 0) {
      const privilegedSecretRegex =
        /\bsecrets\.(?:SUPABASE_SERVICE_ROLE_KEY|R2_SECRET_ACCESS_KEY|R2_READ_SECRET_ACCESS_KEY|VERCEL_API_TOKEN)\b/;
      const masterBranchIfRegex =
        /^    if\s*:.*github\.ref\s*==\s*['"]refs\/heads\/master['"]/m;
      for (const [jobName, rawJobBlock] of workflowJobs.entries()) {
        const uncommentedJobBlock = rawJobBlock
          .split(/\r?\n/)
          .filter((line) => !/^\s*#/.test(line))
          .map((line) => line.replace(/\s+#.*$/, ''))
          .join('\n');
        if (
          privilegedSecretRegex.test(uncommentedJobBlock) &&
          !masterBranchIfRegex.test(uncommentedJobBlock)
        ) {
          workflowViolations.push(
            `${relWf}: workflow_dispatch job "${jobName}" referencing production secrets must enforce "if: github.ref == 'refs/heads/master'" at job level.`
          );
        }
      }
    }

    // Ensure release.yml never runs `npm run verify` inside a job with contents: write permissions
    if (wfEntry === 'release.yml' && workflowJobs.size > 0) {
      for (const [jobName, jobBlock] of workflowJobs.entries()) {
        if (
          /\bnpm\s+run\s+verify\b/.test(jobBlock) &&
          (topHasContentsWrite || /\bcontents\s*:\s*write\b/.test(jobBlock))
        ) {
          workflowViolations.push(
            `${relWf}: Verification job "${jobName}" running "npm run verify" must not execute with contents: write permissions.`
          );
        }
      }
    }
  }

  // Validate Dependabot cooldown policy when dependabot.yml exists beside workflows/
  const dependabotPath = path.join(path.dirname(workflowsDir), 'dependabot.yml');
  if (fs.existsSync(dependabotPath)) {
    const relDependabot = path.relative(rootDir, dependabotPath).replace(/\\/g, '/');
    const depContent = fs.readFileSync(dependabotPath, 'utf-8');
    const ecosystemBlocks = depContent.split(/^\s*-\s+package-ecosystem\s*:/m).slice(1);
    ecosystemBlocks.forEach((block, idx) => {
      if (!/^\s*cooldown\s*:/m.test(block) || !/^\s*default-days\s*:\s*[1-9]\d*/m.test(block)) {
        workflowViolations.push(
          `${relDependabot}: package-ecosystem entry #${idx + 1} must configure cooldown.default-days >= 1.`
        );
      }
    });
  }

  return workflowViolations;
}

module.exports = {
  BANNED_LIFECYCLE_HOOKS,
  BANNED_PACKAGE_LICENSES,
  ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES,
  validatePackageLockAndLifecycle,
  validateGitHubWorkflowSecurity,
};
