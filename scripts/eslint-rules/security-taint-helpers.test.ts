// @vitest-environment node
import { createRequire } from 'module';
import * as parser from '@babel/parser';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const helpers = require('./security-taint-helpers');

function attachEstreeRegexNodes(node: unknown): void {
  if (!node || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  if (record.type === 'RegExpLiteral' && typeof record.pattern === 'string') {
    record.regex = { pattern: record.pattern, flags: typeof record.flags === 'string' ? record.flags : '' };
  }
  for (const val of Object.values(record)) {
    if (Array.isArray(val)) {
      val.forEach(attachEstreeRegexNodes);
    } else if (val && typeof val === 'object') {
      attachEstreeRegexNodes(val);
    }
  }
}

function parseExpr(code: string) {
  const ast = parser.parse(`const __val = (${code});`, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
  const decl = ast.program.body[0] as { declarations: Array<{ init: unknown }> };
  attachEstreeRegexNodes(decl.declarations[0].init);
  return decl.declarations[0].init;
}

function parseIfTest(code: string) {
  const ast = parser.parse(`if (${code}) { throw new Error('bad'); }`, {
    sourceType: 'module',
    plugins: ['typescript'],
  });
  return (ast.program.body[0] as { test: unknown; consequent: unknown }).test;
}

describe('scripts/eslint-rules/security-taint-helpers', () => {
  it('registers parsePositiveBookId and parseBookAssetFileId as universal sanitizers alongside numeric parsers', () => {
    expect(helpers.UNIVERSAL_SANITIZER_FUNCTIONS.has('parsePositiveBookId')).toBe(true);
    expect(helpers.UNIVERSAL_SANITIZER_FUNCTIONS.has('parseBookAssetFileId')).toBe(true);

    expect(helpers.isSanitizedNode(parseExpr("parsePositiveBookId(searchParams.get('id'))"))).toBe(
      true
    );
    expect(helpers.isSanitizedNode(parseExpr("parseBookAssetFileId(params.file, 'png')"))).toBe(
      true
    );
    expect(helpers.isSanitizedNode(parseExpr("Number(searchParams.get('page'))"))).toBe(true);
    expect(helpers.isSanitizedNode(parseExpr("idParam.match(/^(\\d{1,8})$/)"))).toBe(true);
    expect(helpers.isSanitizedNode(parseExpr("idParam.match(/^(\\d{1,8})$/)[1]"))).toBe(true);
  });

  it('detects direct request and CLI taint sources accurately', () => {
    expect(helpers.detectDirectTaintSource(parseExpr("req.nextUrl.searchParams.get('q')"))).toBe(
      'URL searchParams.get()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr("request.headers.get('referer')"))).toBe(
      'request headers.get()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr("cache.get('content-type')"))).toBeNull();
    expect(helpers.detectDirectTaintSource(parseExpr('cookies().get("session")'))).toBe(
      'request cookies.get()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr('process.argv.slice(2)'))).toBe(
      'CLI process.argv'
    );
    expect(helpers.detectDirectTaintSource(parseExpr('document.referrer'))).toBe('document.referrer');
    expect(helpers.detectDirectTaintSource(parseExpr('params.username'))).toBe(
      'request params.username'
    );
  });

  it('tracks sink-scoped sanitization and intra-procedural taint propagation', () => {
    const tainted = new Map<string, string>([['rawInput', 'URL searchParams.get()']]);
    const sanitized = new Map<string, Set<string>>([
      ['safeRedirect', new Set(['redirect', 'navigation'])],
    ]);

    expect(
      helpers.evaluateNodeTaint(parseExpr('`https://evil.test/${rawInput.trim()}`'), tainted, sanitized, 'fetch')
    ).toBe('URL searchParams.get()');
    expect(
      helpers.evaluateNodeTaint(parseExpr('safeRedirect'), tainted, sanitized, 'redirect')
    ).toBeNull();
    expect(
      helpers.evaluateNodeTaint(parseExpr('safeRedirect'), tainted, sanitized, 'db')
    ).toBeNull();

    expect(
      helpers.evaluateNodeTaint(
        parseExpr("sanitizeRedirectPath(searchParams.get('next'))"),
        tainted,
        sanitized,
        'fetch'
      )
    ).toBe('URL searchParams.get()');
    expect(
      helpers.evaluateNodeTaint(
        parseExpr("sanitizeRedirectPath(searchParams.get('next'))"),
        tainted,
        sanitized,
        'redirect'
      )
    ).toBeNull();
  });

  it('classifies filenames, client directives, and early-return validator guards', () => {
    expect(helpers.isTestOrMockFile('src/lib/foo.test.ts')).toBe(true);
    expect(helpers.isTestOrMockFile('src/mocks/handlers.ts')).toBe(true);
    expect(helpers.isApiRouteFile('src/app/api/books/route.ts')).toBe(true);
    expect(helpers.isClientReachableFile('src/components/Foo.tsx', null)).toBe(true);

    const estreeUseClient = {
      body: [{ type: 'ExpressionStatement', directive: 'use client' }],
    };
    expect(helpers.isClientReachableFile('src/lib/helper.ts', estreeUseClient)).toBe(true);

    const guarded = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('!isAllowedR2EndpointUrl(targetUrl) || !Number.isInteger(bookId)')
    );
    expect(guarded.positiveGuarded).toEqual([]);
    expect(guarded.negativeGuarded.map((g: { name: string }) => g.name)).toEqual([
      'targetUrl',
      'bookId',
    ]);

    expect(
      helpers.isShellExecCall({
        type: 'CallExpression',
        callee: { type: 'Identifier', name: 'exec' },
      })
    ).toBe(true);
    expect(
      helpers.isShellExecCall({
        type: 'CallExpression',
        callee: {
          type: 'MemberExpression',
          computed: false,
          object: { type: 'Identifier', name: 'cp' },
          property: { type: 'Identifier', name: 'spawnSync' },
        },
      })
    ).toBe(true);
  });
});
