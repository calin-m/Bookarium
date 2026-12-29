// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  validatePreCommitHookContent,
  validatePrePushHookContent,
  verifyApprovalGate,
} = require('./approval-gate.js');

const tmpDirs: string[] = [];

function makeFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-approval-gate-'));
  tmpDirs.push(dir);
  return dir;
}

function writeFixtureFile(root: string, relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
}

function writeValidFixture(root: string): void {
  writeFixtureFile(
    root,
    '.agents/hooks.json',
    JSON.stringify({
      preCommit: ['npm run gate:approve'],
      prePush: [],
      postBuild: ['npm run verify'],
    })
  );
  writeFixtureFile(
    root,
    'package.json',
    JSON.stringify({
      scripts: {
        'gate:approve': 'node scripts/approval-gate.js',
        typecheck: 'next typegen && tsc --noEmit',
        lint: 'eslint . --max-warnings 0',
        test: 'vitest run',
        verify: 'node scripts/verify-build.js',
      },
    })
  );
  writeFixtureFile(
    root,
    '.husky/pre-commit',
    'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/approval-gate', () => {
  describe('validatePreCommitHookContent', () => {
    it('accepts valid single-line chained and multi-line set -e hooks', () => {
      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js && node scripts/verify-build.js && npm run typecheck && npm run lint'
        )
      ).toEqual([]);

      expect(
        validatePreCommitHookContent(
          '#!/usr/bin/env sh\n# Pre-commit checks\nset -e\nnpm run gate:approve\nnpm run verify\nnpm run typecheck\nnpm run lint\n'
        )
      ).toEqual([]);

      expect(
        validatePreCommitHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        )
      ).toEqual([]);

      expect(
        validatePreCommitHookContent(
          'set -e\nnpm run gate:approve\nnpm run security:audit\nnpm run typecheck\nnpm run lint\n'
        )
      ).toEqual([]);

      expect(
        validatePreCommitHookContent(
          'set -eu\nnode ./scripts/approval-gate.js 2>&1\nnode ./scripts/verify-build.js\nnpm run typecheck\nnpm run lint\n'
        )
      ).toEqual([]);

      // CQ-13: set -e && cmd on line 0 of multi-line hook and set -o errexit are accepted
      expect(
        validatePreCommitHookContent(
          'set -e && node scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        )
      ).toEqual([]);

      expect(
        validatePreCommitHookContent(
          'set -o errexit\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        )
      ).toEqual([]);
    });

    it('rejects empty, comment-only, exit-masking, negated, and incomplete hooks', () => {
      expect(validatePreCommitHookContent('')).toHaveLength(1);
      expect(validatePreCommitHookContent('   \n\t  ')).toHaveLength(1);
      expect(validatePreCommitHookContent('# only comments\n# nothing runs')).toHaveLength(1);

      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js && node scripts/verify-build.js || true'
        ).some((v: string) => v.includes('||'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js; node scripts/verify-build.js'
        ).some((v: string) => v.includes(';'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js & node scripts/verify-build.js'
        ).some((v: string) => v.includes('&'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js\nexit 0'
        ).some((v: string) => v.includes('exit 0'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'set +e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js'
        ).some((v: string) => v.includes('set +e'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js && node scripts/verify-build.js && :'
        ).some((v: string) => v.includes('true'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          '! node scripts/approval-gate.js && node scripts/verify-build.js'
        ).some((v: string) => v.includes('negate'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js\nnode scripts/verify-build.js'
        ).some((v: string) => v.includes('set -e'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'node scripts/approval-gate.js\nset -e\nnode scripts/verify-build.js'
        ).some((v: string) => v.includes('set -e'))
      ).toBe(true);

      // CQ-13: npm run typecheck / lint before set -e must be rejected
      expect(
        validatePreCommitHookContent(
          'npm run typecheck\nset -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run lint\n'
        ).some((v: string) => v.includes('set -e'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent('node scripts/approval-gate.js').some((v: string) =>
          v.includes('both scripts/approval-gate.js and scripts/verify-build.js')
        )
      ).toBe(true);

      expect(
        validatePreCommitHookContent('node scripts/verify-build.js').some((v: string) =>
          v.includes('both scripts/approval-gate.js and scripts/verify-build.js')
        )
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run lint\n'
        ).some((v: string) => v.includes('npm run typecheck'))
      ).toBe(true);

      expect(
        validatePreCommitHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\n'
        ).some((v: string) => v.includes('npm run lint'))
      ).toBe(true);

      // Batch B (SEC-15): reject single pipe, set +o errexit, bare exit, exit 00, command substitution, and unknown segments
      expect(
        validatePreCommitHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only | cat\nnpm run typecheck\nnpm run lint\n'
        ).some((v: string) => v.includes('pipe'))
      ).toBe(true);
      expect(
        validatePreCommitHookContent(
          'set +o errexit\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        ).some((v: string) => v.includes('set +o errexit'))
      ).toBe(true);
      expect(
        validatePreCommitHookContent(
          'set -e\nexit\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        ).some((v: string) => v.includes('exit'))
      ).toBe(true);
      expect(
        validatePreCommitHookContent(
          'set -e\nexit 00\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        ).some((v: string) => v.includes('exit'))
      ).toBe(true);
      expect(
        validatePreCommitHookContent(
          'set -e\n$(echo node scripts/approval-gate.js)\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        ).some((v: string) => v.includes('command substitution'))
      ).toBe(true);
      expect(
        validatePreCommitHookContent(
          'set -e\necho bypass\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\nnpm run lint\n'
        ).some((v: string) => v.includes('unrecognized command segment'))
      ).toBe(true);
    });
  });

  describe('validatePrePushHookContent', () => {
    it('accepts full verify-build hooks and rejects --security-only, --fast, and bypass operators', () => {
      expect(
        validatePrePushHookContent('set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js\n')
      ).toEqual([]);
      expect(
        validatePrePushHookContent('node scripts/approval-gate.js && npm run verify:build\n')
      ).toEqual([]);

      expect(
        validatePrePushHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\n'
        ).some((v: string) => v.includes('--security-only'))
      ).toBe(true);
      expect(
        validatePrePushHookContent(
          'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --fast\n'
        ).some((v: string) => v.includes('--fast'))
      ).toBe(true);
      expect(
        validatePrePushHookContent('node scripts/approval-gate.js || true\n').some((v: string) =>
          v.includes('||')
        )
      ).toBe(true);
      expect(
        validatePrePushHookContent('node scripts/approval-gate.js\nnode scripts/verify-build.js\n').some(
          (v: string) => v.includes('set -e')
        )
      ).toBe(true);
    });
  });

  describe('verifyApprovalGate', () => {
    it('passes on a valid isolated fixture and on the live repository root', () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const dir = makeFixture();
      writeValidFixture(dir);

      expect(() => verifyApprovalGate(dir)).not.toThrow();
      expect(() => verifyApprovalGate(path.resolve(__dirname, '..'))).not.toThrow();
      expect(logSpy).toHaveBeenCalledTimes(2);
    });

    it('fails closed on missing configs, invalid JSON, disallowed commands, unknown scripts, and bad hooks', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
        throw new Error(`EXIT:${code}`);
      }) as never);

      const expectExit1 = (fn: () => void, expectedMsg: string) => {
        errorSpy.mockClear();
        expect(fn).toThrow('EXIT:1');
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(errorSpy.mock.calls.flat().join(' ')).toContain(expectedMsg);
      };

      // Missing hooks.json
      const emptyDir = makeFixture();
      expectExit1(() => verifyApprovalGate(emptyDir), 'Missing mandatory .agents/hooks.json');

      // Missing package.json
      const noPkgDir = makeFixture();
      writeFixtureFile(noPkgDir, '.agents/hooks.json', '{}');
      expectExit1(() => verifyApprovalGate(noPkgDir), 'Missing package.json');

      // Invalid JSON
      const badJsonDir = makeFixture();
      writeFixtureFile(badJsonDir, '.agents/hooks.json', '{invalid');
      writeFixtureFile(badJsonDir, 'package.json', '{}');
      expectExit1(() => verifyApprovalGate(badJsonDir), 'Invalid JSON');

      // Missing required stage array
      const missingStageDir = makeFixture();
      writeFixtureFile(
        missingStageDir,
        '.agents/hooks.json',
        JSON.stringify({ preCommit: ['npm test'], prePush: [] })
      );
      writeFixtureFile(missingStageDir, 'package.json', JSON.stringify({ scripts: { test: 'vitest run' } }));
      expectExit1(() => verifyApprovalGate(missingStageDir), 'missing required non-empty "postBuild"');

      // Invalid optional prePush stage type
      const badPrePushTypeDir = makeFixture();
      writeValidFixture(badPrePushTypeDir);
      writeFixtureFile(
        badPrePushTypeDir,
        '.agents/hooks.json',
        JSON.stringify({ preCommit: ['npm test'], prePush: 'npm test', postBuild: ['npm run verify'] })
      );
      expectExit1(() => verifyApprovalGate(badPrePushTypeDir), 'optional stage "prePush" must be an array');

      // Disallowed command
      const badCmdDir = makeFixture();
      writeValidFixture(badCmdDir);
      writeFixtureFile(
        badCmdDir,
        '.agents/hooks.json',
        JSON.stringify({
          preCommit: ['node evil.js'],
          prePush: [],
          postBuild: ['npm run verify'],
        })
      );
      expectExit1(() => verifyApprovalGate(badCmdDir), 'disallowed command');

      // Unknown npm script
      const unknownScriptDir = makeFixture();
      writeValidFixture(unknownScriptDir);
      writeFixtureFile(
        unknownScriptDir,
        '.agents/hooks.json',
        JSON.stringify({
          preCommit: ['npm run nonexistent'],
          prePush: [],
          postBuild: ['npm run verify'],
        })
      );
      expectExit1(() => verifyApprovalGate(unknownScriptDir), 'unknown npm script "nonexistent"');

      // Missing .husky/pre-commit
      const noHookDir = makeFixture();
      writeValidFixture(noHookDir);
      fs.rmSync(path.join(noHookDir, '.husky', 'pre-commit'));
      expectExit1(() => verifyApprovalGate(noHookDir), 'Missing mandatory .husky/pre-commit');

      // Optional .husky/pre-push is validated when present (--security-only forbidden)
      const weakPushHookDir = makeFixture();
      writeValidFixture(weakPushHookDir);
      writeFixtureFile(
        weakPushHookDir,
        '.husky/pre-push',
        'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\n'
      );
      expectExit1(() => verifyApprovalGate(weakPushHookDir), '--security-only');

      // Weakened .husky/pre-commit
      const weakHookDir = makeFixture();
      writeValidFixture(weakHookDir);
      writeFixtureFile(
        weakHookDir,
        '.husky/pre-commit',
        'node scripts/approval-gate.js || true\n'
      );
      expectExit1(() => verifyApprovalGate(weakHookDir), '||');
    });
  });
});
