// @vitest-environment node
import { createRequire } from 'module';
import { Linter, type Rule } from 'eslint';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { noUnsafeFetchRule, noUnvalidatedRedirectRule } = require('./network-and-redirect-rules');

function lintCode(ruleName: string, rule: Rule.RuleModule, code: string, filename = 'src/app/api/demo/route.ts') {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        files: ['**/*.ts', '**/*.tsx', '**/*.js'],
        languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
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

describe('scripts/eslint-rules/network-and-redirect-rules', () => {
  it('exports both rules with valid ESLint meta descriptors', () => {
    expect(noUnsafeFetchRule.meta?.type).toBe('problem');
    expect(noUnvalidatedRedirectRule.meta?.type).toBe('problem');
  });

  it('flags insecure http:// fetch URLs and allows https:// URLs', () => {
    const bad = lintCode('no-unsafe-fetch', noUnsafeFetchRule, `fetch('http://example.com/data');`);
    expect(bad.length).toBeGreaterThan(0);

    const good = lintCode('no-unsafe-fetch', noUnsafeFetchRule, `fetch('https://example.com/data');`);
    expect(good).toHaveLength(0);
  });

  it('flags unvalidated NextResponse.redirect targets and allows sanitizeRedirectPath', () => {
    const bad = lintCode(
      'no-unvalidated-redirect',
      noUnvalidatedRedirectRule,
      `export function GET(req) { return NextResponse.redirect(req.nextUrl.searchParams.get('next')); }`
    );
    expect(bad.length).toBeGreaterThan(0);

    const good = lintCode(
      'no-unvalidated-redirect',
      noUnvalidatedRedirectRule,
      `export function GET(req) { const next = sanitizeRedirectPath(req.nextUrl.searchParams.get('next')); return NextResponse.redirect(new URL(next, 'https://bookarium.vercel.app')); }`
    );
    expect(good).toHaveLength(0);
  });
});
