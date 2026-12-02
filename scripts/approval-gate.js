/**
 * Pre-Commit Mutation & Hook Governance Gate - Bookarium
 *
 * Verifies `.agents/hooks.json` schema integrity and ensures all configured
 * lifecycle commands map to valid `package.json` scripts prior to commit.
 *
 * @module scripts/approval-gate
 * @scope Governance pre-commit gate validating `.agents/hooks.json` schema completeness (`preCommit`, `prePush`, `postBuild`), npm script bindings against `package.json`, and static `.husky/pre-commit` hook integrity.
 * @invariant Require non-empty `preCommit`, `prePush`, and `postBuild` arrays inside `.agents/hooks.json`, fail closed (`exit 1`) on any command outside `/^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i` or any `npm run <script>` entry absent from `package.json`, and fail closed if `.husky/pre-commit` is missing or its active non-comment lines do not invoke both `approval-gate.js` and `verify-build.js`.
 * @rationale Prevents silent hook bypasses when npm scripts are renamed, `.agents/hooks.json` becomes malformed, or `.husky/pre-commit` loses pre-commit gate bindings.
 * @adr ADR-078, ADR-081
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const hooksPath = path.join(rootDir, '.agents', 'hooks.json');
const pkgPath = path.join(rootDir, 'package.json');

function verifyApprovalGate() {
  if (!fs.existsSync(hooksPath)) {
    console.error('✖ [FAIL] Missing mandatory .agents/hooks.json governance configuration.');
    process.exit(1);
  }
  if (!fs.existsSync(pkgPath)) {
    console.error('✖ [FAIL] Missing package.json.');
    process.exit(1);
  }

  let hooksConfig;
  let pkgConfig;
  try {
    hooksConfig = JSON.parse(fs.readFileSync(hooksPath, 'utf-8'));
    pkgConfig = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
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

  const preCommitPath = path.join(rootDir, '.husky', 'pre-commit');
  if (!fs.existsSync(preCommitPath)) {
    console.error('✖ [FAIL] Missing mandatory .husky/pre-commit hook file.');
    process.exit(1);
  }
  const activePreCommitText = fs
    .readFileSync(preCommitPath, 'utf-8')
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean)
    .join('\n');
  if (
    !activePreCommitText.includes('scripts/approval-gate.js') ||
    (!activePreCommitText.includes('scripts/verify-build.js') &&
      !/\bnpm\s+run\s+verify(?::build)?\b/.test(activePreCommitText))
  ) {
    console.error(
      '✖ [FAIL] .husky/pre-commit must actively invoke both scripts/approval-gate.js and scripts/verify-build.js (or npm run verify).'
    );
    process.exit(1);
  }

  console.log('✔ [PASS] Pre-commit mutation & hook governance gate (.agents/hooks.json) verified.');
}

verifyApprovalGate();

