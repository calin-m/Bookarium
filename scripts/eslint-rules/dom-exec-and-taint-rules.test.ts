// @vitest-environment node
import { createRequire } from 'module';
import { Linter, type Rule } from 'eslint';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  noDangerousExecutionRule,
  noUnsafeDomInjectionRule,
  noTaintedRequestSinkRule,
} = require('./dom-exec-and-taint-rules');

function lintCode(ruleName: string, rule: Rule.RuleModule, code: string, filename = 'src/app/api/demo/route.ts') {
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

describe('scripts/eslint-rules/dom-exec-and-taint-rules', () => {
  it('exports all three rules with valid ESLint meta descriptors', () => {
    expect(noDangerousExecutionRule.meta?.type).toBe('problem');
    expect(noUnsafeDomInjectionRule.meta?.type).toBe('problem');
    expect(noTaintedRequestSinkRule.meta?.type).toBe('problem');
  });

  it('flags eval() and allows harmless code under no-dangerous-execution', () => {
    expect(lintCode('no-dangerous-execution', noDangerousExecutionRule, `eval('1 + 1');`).length).toBeGreaterThan(0);
    expect(lintCode('no-dangerous-execution', noDangerousExecutionRule, `const sum = 1 + 1; console.log(sum);`)).toHaveLength(0);
  });

  it('flags innerHTML assignment under no-unsafe-dom-injection', () => {
    const msgs = lintCode('no-unsafe-dom-injection', noUnsafeDomInjectionRule, `el.innerHTML = userText;`, 'src/components/Demo.tsx');
    expect(msgs.length).toBeGreaterThan(0);
  });

  it('flags tainted fetch URL from searchParams and allows sanitized numeric ID', () => {
    const bad = lintCode(
      'no-tainted-request-sink',
      noTaintedRequestSinkRule,
      `export async function GET(req) { const target = req.nextUrl.searchParams.get('url'); return fetch(target); }`
    );
    expect(bad.length).toBeGreaterThan(0);

    const good = lintCode(
      'no-tainted-request-sink',
      noTaintedRequestSinkRule,
      `export async function GET(req) { const id = parsePositiveBookId(req.nextUrl.searchParams.get('id')); return fetch(\`https://example.com/books/\${id}\`); }`
    );
    expect(good).toHaveLength(0);
  });
});
