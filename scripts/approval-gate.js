/**
 * Pre-Commit Mutation & Hook Governance Gate - Bookarium
 *
 * Verifies `.agents/hooks.json` schema integrity and ensures all configured
 * lifecycle commands map to valid `package.json` scripts prior to commit.
 *
 * @module scripts/approval-gate
 * @scope Governance pre-commit & optional pre-push gate validating `.agents/hooks.json` schema completeness (`preCommit`, `postBuild`, and optional `prePush`), npm script bindings against `package.json`, and static `.husky/pre-commit` (plus optional `.husky/pre-push`) hook integrity.
 * @invariant Require non-empty `preCommit` and `postBuild` arrays inside `.agents/hooks.json` (plus optional `prePush` array allowing `[]` while validating every configured entry), fail closed (`exit 1`) on any command outside `/^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i` or any `npm run <script>` entry absent from `package.json`, and fail closed via `validatePreCommitHookContent` (and `validatePrePushHookContent` when `.husky/pre-push` exists) using an end-anchored allowlist grammar per `&&`-separated segment while rejecting exit-code masking (`||`, single pipe `|`, `;`, background `&`, command substitution, `exit`, `set +e` / `set +o errexit`, `true` / `:`, negated `!`), requiring `set -e` (or `set -o errexit`) before the first command when multi-line, and requiring anchored unquoted gate invocations (`approval-gate.js` + `verify-build.js` / `security:audit` + `npm run typecheck` + `npm run lint` on `pre-commit`; `approval-gate.js` + full `verify-build.js` without `--security-only`/`--fast` on optional `pre-push`).
 * @rationale Prevents silent hook bypasses when npm scripts are renamed, `.agents/hooks.json` becomes malformed, or `.husky/pre-commit` (or an optional `.husky/pre-push`) loses fail-closed gate bindings.
 * @adr ADR-081
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

function validateHookContent(
  rawContent,
  hookLabel,
  verifySegmentRegex,
  { disallowFastFlags = false, requireTypecheckAndLint = false } = {}
) {
  const violations = [];
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    violations.push(`${hookLabel} must contain non-empty active shell commands.`);
    return violations;
  }

  const activeLines = rawContent
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean);

  if (activeLines.length === 0) {
    violations.push(`${hookLabel} contains only comments and no executable commands.`);
    return violations;
  }

  const activeScript = activeLines.join('\n');
  if (/\|\|/.test(activeScript)) {
    violations.push(`${hookLabel} must not use "||" fallback operators that mask gate failures.`);
  }
  if (/(?:^|[^|])\|(?!\|)/.test(activeScript)) {
    violations.push(`${hookLabel} must not pipe gate commands with "|" (can mask exit status).`);
  }
  if (/;/.test(activeScript)) {
    violations.push(`${hookLabel} must not separate commands with ";" (use fail-fast "&&" chaining).`);
  }
  if (/(?:^|[^>&])&(?!&|>)/.test(activeScript)) {
    violations.push(`${hookLabel} must not background gate commands with "&".`);
  }
  if (/`|\$\(/.test(activeScript)) {
    violations.push(`${hookLabel} must not use shell command substitution.`);
  }
  if (/\bexit\s+0\b/i.test(activeScript)) {
    violations.push(`${hookLabel} must not force "exit 0".`);
  } else if (/\bexit\b/i.test(activeScript)) {
    violations.push(`${hookLabel} must not invoke "exit" directly inside hook commands.`);
  }
  if (/\bset\s+\+e\b|\bset\s+\+o\s+errexit\b/i.test(activeScript)) {
    violations.push(`${hookLabel} must not disable errexit with "set +e" or "set +o errexit".`);
  }
  if (/(?:^|&&|\n)\s*(?:true|:)\s*(?:$|&&|\n)/.test(activeScript)) {
    violations.push(`${hookLabel} must not mask exit codes with "true" or ":" commands.`);
  }

  const approvalSegmentRegex = /^(?:node\s+(?:\.\/)?scripts\/approval-gate\.js|npm\s+run\s+gate:approve)(?:\s+2>&1)?$/;
  const typecheckSegmentRegex = /^npm\s+run\s+typecheck(?:\s+2>&1)?$/;
  const lintSegmentRegex = /^npm\s+run\s+lint(?:\s+2>&1)?$/;
  const setERegex = /^set\s+(?:-[a-zA-Z]*e[a-zA-Z]*|-o\s+errexit)(?:\s+(?:-o\s+)?pipefail)?$/;
  const allowedSegmentRegex =
    /^(?:set\s+(?:-[a-zA-Z]*e[a-zA-Z]*|-o\s+errexit)(?:\s+(?:-o\s+)?pipefail)?|node\s+(?:\.\/)?scripts\/approval-gate\.js|npm\s+run\s+gate:approve|node\s+(?:\.\/)?scripts\/verify-build\.js(?:\s+--(?:security-only|fast))?|npm\s+run\s+(?:verify(?::build)?|security:audit|typecheck|lint))(?:\s+2>&1)?$/;

  let setEPos = null;
  let firstCmdPos = null;
  let hasApprovalSegment = false;
  let hasVerifySegment = false;
  let hasTypecheckSegment = false;
  let hasLintSegment = false;

  activeLines.forEach((line, lineIdx) => {
    const segments = line.split(/\s*&&\s*/).map((s) => s.trim()).filter(Boolean);
    segments.forEach((seg, segIdx) => {
      if (/^!\s+/.test(seg)) {
        violations.push(`${hookLabel} must not negate gate exit status ("${seg}").`);
        return;
      }
      if (!allowedSegmentRegex.test(seg)) {
        violations.push(`${hookLabel} contains disallowed or unrecognized command segment ("${seg}").`);
        return;
      }
      const isSetE = setERegex.test(seg);
      if (isSetE) {
        if (!setEPos) {
          setEPos = { lineIdx, segIdx };
        }
        return;
      }
      if (!firstCmdPos) {
        firstCmdPos = { lineIdx, segIdx };
      }
      if (approvalSegmentRegex.test(seg)) {
        hasApprovalSegment = true;
      }
      if (typecheckSegmentRegex.test(seg)) {
        hasTypecheckSegment = true;
      }
      if (lintSegmentRegex.test(seg)) {
        hasLintSegment = true;
      }
      if (verifySegmentRegex.test(seg)) {
        if (disallowFastFlags && /--(?:security-only|fast)\b/.test(seg)) {
          violations.push(
            `${hookLabel} must run full scripts/verify-build.js without "--security-only" or "--fast" flags ("${seg}").`
          );
        } else {
          hasVerifySegment = true;
        }
      }
    });
  });

  if (activeLines.length > 1) {
    const setEBeforeFirstCmd =
      setEPos !== null &&
      (firstCmdPos === null ||
        setEPos.lineIdx < firstCmdPos.lineIdx ||
        (setEPos.lineIdx === firstCmdPos.lineIdx && setEPos.segIdx < firstCmdPos.segIdx));
    if (!setEBeforeFirstCmd) {
      violations.push(
        `${hookLabel} with multiple active lines must invoke "set -e" before executing gate scripts.`
      );
    }
  }

  if (!hasApprovalSegment || !hasVerifySegment) {
    violations.push(
      `${hookLabel} must actively invoke both scripts/approval-gate.js and scripts/verify-build.js (or npm run verify) as direct unquoted commands.`
    );
  }
  if (requireTypecheckAndLint && !hasTypecheckSegment) {
    violations.push(`${hookLabel} must actively invoke "npm run typecheck" as a direct unquoted command.`);
  }
  if (requireTypecheckAndLint && !hasLintSegment) {
    violations.push(`${hookLabel} must actively invoke "npm run lint" as a direct unquoted command.`);
  }

  return violations;
}

function validatePreCommitHookContent(rawContent) {
  const verifySegmentRegex = /^(?:node\s+(?:\.\/)?scripts\/verify-build\.js|npm\s+run\s+(?:verify(?::build)?|security:audit))(?:\s|$)/;
  return validateHookContent(rawContent, '.husky/pre-commit', verifySegmentRegex, {
    requireTypecheckAndLint: true,
  });
}

function validatePrePushHookContent(rawContent) {
  const verifySegmentRegex = /^(?:node\s+(?:\.\/)?scripts\/verify-build\.js|npm\s+run\s+verify(?::build)?)(?:\s|$)/;
  return validateHookContent(rawContent, '.husky/pre-push', verifySegmentRegex, {
    disallowFastFlags: true,
  });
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
  const requiredHookStages = ['preCommit', 'postBuild'];
  const optionalHookStages = ['prePush'];
  const allowedHookCommandRegex = /^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i;

  const validateStageCommands = (stage, commands) => {
    for (const cmd of commands) {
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
  };

  for (const stage of requiredHookStages) {
    if (!Array.isArray(hooksConfig[stage]) || hooksConfig[stage].length === 0) {
      console.error(`✖ [FAIL] .agents/hooks.json is missing required non-empty "${stage}" array.`);
      process.exit(1);
    }
    validateStageCommands(stage, hooksConfig[stage]);
  }

  for (const stage of optionalHookStages) {
    if (hooksConfig[stage] === undefined) continue;
    if (!Array.isArray(hooksConfig[stage])) {
      console.error(`✖ [FAIL] .agents/hooks.json optional stage "${stage}" must be an array.`);
      process.exit(1);
    }
    validateStageCommands(stage, hooksConfig[stage]);
  }

  const preCommitPath = path.join(targetRootDir, '.husky', 'pre-commit');
  if (!fs.existsSync(preCommitPath)) {
    console.error('✖ [FAIL] Missing mandatory .husky/pre-commit hook file.');
    process.exit(1);
  }
  const hookViolations = validatePreCommitHookContent(fs.readFileSync(preCommitPath, 'utf-8'));

  const prePushPath = path.join(targetRootDir, '.husky', 'pre-push');
  if (fs.existsSync(prePushPath)) {
    hookViolations.push(...validatePrePushHookContent(fs.readFileSync(prePushPath, 'utf-8')));
  }

  if (hookViolations.length > 0) {
    hookViolations.forEach((v) => console.error(`✖ [FAIL] ${v}`));
    process.exit(1);
  }

  console.log('✔ [PASS] Pre-commit hook governance gate (.agents/hooks.json) verified.');
}

if (require.main === module) {
  verifyApprovalGate();
}

module.exports = {
  validatePreCommitHookContent,
  validatePrePushHookContent,
  verifyApprovalGate,
};

