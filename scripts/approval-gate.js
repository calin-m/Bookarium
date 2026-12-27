/**
 * Pre-Commit Mutation & Hook Governance Gate - Bookarium
 *
 * Verifies `.agents/hooks.json` schema integrity and ensures all configured
 * lifecycle commands map to valid `package.json` scripts prior to commit.
 *
 * @module scripts/approval-gate
 * @scope Governance pre-commit gate validating `.agents/hooks.json` schema completeness (`preCommit`, `prePush`, `postBuild`), npm script bindings against `package.json`, and static `.husky/pre-commit` hook integrity.
 * @invariant Require non-empty `preCommit`, `prePush`, and `postBuild` arrays inside `.agents/hooks.json`, fail closed (`exit 1`) on any command outside `/^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i` or any `npm run <script>` entry absent from `package.json`, and fail closed via `validatePreCommitHookContent` if `.husky/pre-commit` is missing or its stripped non-comment lines contain exit-code masking (`||`, `;`, background `&`, `exit 0`, `set +e`, `true`, negated `!`) or lack anchored unquoted gate invocations for both `approval-gate.js` and `verify-build.js` (`set -e` required when multi-line).
 * @rationale Prevents silent hook bypasses when npm scripts are renamed, `.agents/hooks.json` becomes malformed, or `.husky/pre-commit` loses pre-commit gate bindings.
 * @adr ADR-081
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

function validatePreCommitHookContent(rawContent) {
  const violations = [];
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    violations.push('.husky/pre-commit must contain non-empty active shell commands.');
    return violations;
  }

  const activeLines = rawContent
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean);

  if (activeLines.length === 0) {
    violations.push('.husky/pre-commit contains only comments and no executable commands.');
    return violations;
  }

  const activeScript = activeLines.join('\n');
  if (/\|\|/.test(activeScript)) {
    violations.push('.husky/pre-commit must not use "||" fallback operators that mask gate failures.');
  }
  if (/;/.test(activeScript)) {
    violations.push('.husky/pre-commit must not separate commands with ";" (use fail-fast "&&" chaining).');
  }
  if (/(?:^|[^>&])&(?!&|>)/.test(activeScript)) {
    violations.push('.husky/pre-commit must not background gate commands with "&".');
  }
  if (/\bexit\s+0\b/i.test(activeScript)) {
    violations.push('.husky/pre-commit must not force "exit 0".');
  }
  if (/\bset\s+\+e\b/i.test(activeScript)) {
    violations.push('.husky/pre-commit must not disable errexit with "set +e".');
  }
  if (/(?:^|&&|\n)\s*(?:true|:)\s*(?:$|&&|\n)/.test(activeScript)) {
    violations.push('.husky/pre-commit must not mask exit codes with "true" or ":" commands.');
  }

  const approvalSegmentRegex = /^(?:node\s+(?:\.\/)?scripts\/approval-gate\.js|npm\s+run\s+gate:approve)(?:\s|$)/;
  const verifySegmentRegex = /^(?:node\s+(?:\.\/)?scripts\/verify-build\.js|npm\s+run\s+verify(?::build)?)(?:\s|$)/;
  const setERegex = /^set\s+-[a-zA-Z]*e[a-zA-Z]*(?:\s|$)/;

  let setELineIdx = -1;
  let approvalLineIdx = -1;
  let verifyLineIdx = -1;
  let hasApprovalSegment = false;
  let hasVerifySegment = false;

  activeLines.forEach((line, lineIdx) => {
    const segments = line.split(/\s*&&\s*/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      if (/^!\s+/.test(seg)) {
        violations.push(`.husky/pre-commit must not negate gate exit status ("${seg}").`);
      }
      if (setELineIdx === -1 && setERegex.test(seg)) {
        setELineIdx = lineIdx;
      }
      if (approvalSegmentRegex.test(seg)) {
        hasApprovalSegment = true;
        if (approvalLineIdx === -1) approvalLineIdx = lineIdx;
      }
      if (verifySegmentRegex.test(seg)) {
        hasVerifySegment = true;
        if (verifyLineIdx === -1) verifyLineIdx = lineIdx;
      }
    }
  });

  if (activeLines.length > 1) {
    const firstGateIdx =
      approvalLineIdx >= 0 && verifyLineIdx >= 0
        ? Math.min(approvalLineIdx, verifyLineIdx)
        : Math.max(approvalLineIdx, verifyLineIdx);
    if (setELineIdx === -1 || (firstGateIdx >= 0 && setELineIdx >= firstGateIdx)) {
      violations.push(
        '.husky/pre-commit with multiple active lines must invoke "set -e" before executing gate scripts.'
      );
    }
  }

  if (!hasApprovalSegment || !hasVerifySegment) {
    violations.push(
      '.husky/pre-commit must actively invoke both scripts/approval-gate.js and scripts/verify-build.js (or npm run verify) as direct unquoted commands.'
    );
  }

  return violations;
}

function verifyApprovalGate(targetRootDir = rootDir) {
  const targetHooksPath = path.join(targetRootDir, '.agents', 'hooks.json');
  const targetPkgPath = path.join(targetRootDir, 'package.json');
  if (!fs.existsSync(targetHooksPath)) {
    console.error('✖ [FAIL] Missing mandatory .agents/hooks.json governance configuration.');
    process.exit(1);
  }
  if (!fs.existsSync(targetPkgPath)) {
    console.error('✖ [FAIL] Missing package.json.');
    process.exit(1);
  }

  let hooksConfig;
  let pkgConfig;
  try {
    hooksConfig = JSON.parse(fs.readFileSync(targetHooksPath, 'utf-8'));
    pkgConfig = JSON.parse(fs.readFileSync(targetPkgPath, 'utf-8'));
  } catch (err) {
    console.error(`✖ [FAIL] Invalid JSON in governance configuration: ${err.message}`);
    process.exit(1);
  }

  const validScripts = new Set(Object.keys(pkgConfig.scripts || {}));
  const requiredHookStages = ['preCommit', 'prePush', 'postBuild'];
  const allowedHookCommandRegex = /^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i;

  for (const stage of requiredHookStages) {
    if (!Array.isArray(hooksConfig[stage]) || hooksConfig[stage].length === 0) {
      console.error(`✖ [FAIL] .agents/hooks.json is missing required non-empty "${stage}" array.`);
      process.exit(1);
    }
    for (const cmd of hooksConfig[stage]) {
      const normalizedCmd = String(cmd || '').trim();
      const match = normalizedCmd.match(allowedHookCommandRegex);
      if (!match) {
        console.error(
          `✖ [FAIL] .agents/hooks.json (${stage}) contains disallowed command "${normalizedCmd}". Only "npm run <script>" or "npm test" commands are permitted.`
        );
        process.exit(1);
      }
      const scriptName = match[1] || 'test';
      if (!validScripts.has(scriptName)) {
        console.error(
          `✖ [FAIL] .agents/hooks.json (${stage}) references unknown npm script "${scriptName}".`
        );
        process.exit(1);
      }
    }
  }

  const preCommitPath = path.join(targetRootDir, '.husky', 'pre-commit');
  if (!fs.existsSync(preCommitPath)) {
    console.error('✖ [FAIL] Missing mandatory .husky/pre-commit hook file.');
    process.exit(1);
  }
  const hookViolations = validatePreCommitHookContent(fs.readFileSync(preCommitPath, 'utf-8'));
  if (hookViolations.length > 0) {
    hookViolations.forEach((v) => console.error(`✖ [FAIL] ${v}`));
    process.exit(1);
  }

  console.log('✔ [PASS] Pre-commit mutation & hook governance gate (.agents/hooks.json) verified.');
}

if (require.main === module) {
  verifyApprovalGate();
}

module.exports = {
  validatePreCommitHookContent,
  verifyApprovalGate,
};

