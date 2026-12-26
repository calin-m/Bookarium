// @vitest-environment node
import { createRequire } from 'module';
import { Linter, type Rule } from 'eslint';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  noClientServerBoundaryViolationRule,
  noSecretEnvOrPublicRouteLeakRule,
  noFocusedOrTautologicalTestsRule,
  enforceGutenbergAndCopyrightPolicyRule,
} = require('./boundary-policy-and-test-rules');

function lintCode(ruleName: string, rule: Rule.RuleModule, code: string, filename = 'src/components/Demo.tsx') {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        files: ['**/*.ts', '**/*.tsx', '**/*.js'],
        languageOptions: { ecmaVersion: 2024, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
        plugins: {
          'bookarium-security': { rules: { [ruleName]: rule } },
        },
        rules: {
          [`bookarium-security/${ruleName}`]: 'error',
        },
      },
    ],
    { filename }
  );
}

describe('scripts/eslint-rules/boundary-policy-and-test-rules', () => {
  it('exports all four rules with valid ESLint meta descriptors', () => {
    expect(noClientServerBoundaryViolationRule.meta?.type).toBe('problem');
    expect(noSecretEnvOrPublicRouteLeakRule.meta?.type).toBe('problem');
    expect(noFocusedOrTautologicalTestsRule.meta?.type).toBe('problem');
    expect(enforceGutenbergAndCopyrightPolicyRule.meta?.type).toBe('problem');
  });

  it('blocks server-only fs imports in client components', () => {
    const bad = lintCode(
      'no-client-server-boundary-violation',
      noClientServerBoundaryViolationRule,
      `'use client';\nimport fs from 'fs';\nexport const x = fs;`
    );
    expect(bad.length).toBeGreaterThan(0);
  });

  it('blocks NEXT_PUBLIC_ secret env vars and focused tests', () => {
    expect(
      lintCode(
        'no-secret-env-or-public-route-leak',
        noSecretEnvOrPublicRouteLeakRule,
        `export const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;`
      ).length
    ).toBeGreaterThan(0);

    expect(
      lintCode(
        'no-focused-or-tautological-tests',
        noFocusedOrTautologicalTestsRule,
        `it.only('focused', () => { expect(1).toBe(1); });`,
        'src/components/Demo.test.tsx'
      ).length
    ).toBeGreaterThan(0);
  });

  it('blocks runtime Project Gutenberg fetches outside the official catalog feed script', () => {
    const bad = lintCode(
      'enforce-gutenberg-and-copyright-policy',
      enforceGutenbergAndCopyrightPolicyRule,
      `fetch('https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz');`,
      'scripts/lib/other.js'
    );
    expect(bad.length).toBeGreaterThan(0);

    const allowed = lintCode(
      'enforce-gutenberg-and-copyright-policy',
      enforceGutenbergAndCopyrightPolicyRule,
      `fetch('https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz');`,
      'scripts/sync-gutenberg-catalog.js'
    );
    expect(allowed).toHaveLength(0);
  });
});
