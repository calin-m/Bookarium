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
    expect(helpers.getNodeSanitizedSinks(parseExpr('buildShareUrl(raw)'))).toBeNull();
    expect(helpers.getNodeSanitizedSinks(parseExpr('parseCatalogQueryParams(raw)'))).toBeNull();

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

  it('recognizes global objects, fetch references, and Location header expressions', () => {
    expect(helpers.isGlobalObjectIdentifier(parseExpr('globalThis'))).toBe(true);
    expect(helpers.isGlobalObjectIdentifier(parseExpr('window'))).toBe(true);
    expect(helpers.isGlobalObjectIdentifier(parseExpr('customObj'))).toBe(false);

    expect(helpers.isFetchReferenceExpr(parseExpr('fetch'))).toBe(true);
    expect(helpers.isFetchReferenceExpr(parseExpr('globalThis.fetch'))).toBe(true);
    expect(helpers.isFetchReferenceExpr(parseExpr('myFetch'), new Set(['myFetch']))).toBe(true);
    expect(helpers.isFetchReferenceExpr(parseExpr('otherFn'))).toBe(false);

    const headerValues = helpers.extractLocationHeaderValueExpr(
      parseExpr('{ Location: targetUrl, "Content-Type": "text/plain" }')
    );
    expect(headerValues).toHaveLength(1);
    const wrappedHeaders = helpers.extractLocationHeaderValueExpr(
      parseExpr('new Headers({ location: targetUrl })')
    );
    expect(wrappedHeaders).toHaveLength(1);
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

  it('enforces polarity-sound De Morgan decomposition in extractUrlValidatorGuardedVars', () => {
    const andPositive = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('isAllowedR2EndpointUrl(a) && Number.isInteger(b)')
    );
    expect(andPositive.positiveGuarded.map((g: { name: string }) => g.name)).toEqual(['a', 'b']);
    expect(andPositive.negativeGuarded).toEqual([]);

    const orPositive = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('isAllowedR2EndpointUrl(a) || Number.isInteger(b)')
    );
    expect(orPositive.positiveGuarded).toEqual([]);
    expect(orPositive.negativeGuarded).toEqual([]);

    const truthyAndNegated = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('a && !isAllowedR2EndpointUrl(a)')
    );
    expect(truthyAndNegated.positiveGuarded).toEqual([]);
    expect(truthyAndNegated.negativeGuarded).toEqual([]);

    const negatedAndPositive = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('!isAllowedR2EndpointUrl(a) && Number.isInteger(b)')
    );
    expect(negatedAndPositive.positiveGuarded.map((g: { name: string }) => g.name)).toEqual(['b']);
    expect(negatedAndPositive.negativeGuarded).toEqual([]);

    const deMorganNeg = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('!(isAllowedR2EndpointUrl(a) && hasAccess)')
    );
    expect(deMorganNeg.positiveGuarded).toEqual([]);
    expect(deMorganNeg.negativeGuarded.map((g: { name: string }) => g.name)).toEqual(['a']);

    const deMorganPos = helpers.extractUrlValidatorGuardedVars(
      parseIfTest('!(!isAllowedR2EndpointUrl(a) || blocked)')
    );
    expect(deMorganPos.positiveGuarded.map((g: { name: string }) => g.name)).toEqual(['a']);
    expect(deMorganPos.negativeGuarded).toEqual([]);
  });

  it('supports expanded taint sources, recursive patterns, global/alias isFetchCall, and narrow local-dev-url sink tags', () => {
    expect(helpers.isApiRouteFile('src/app/auth/callback/route.js')).toBe(true);
    expect(helpers.isApiRouteFile('src/app/api/ping/route.mjs')).toBe(true);

    expect(helpers.detectDirectTaintSource(parseExpr("searchParams.getAll('tag')"))).toBe(
      'URL searchParams.getAll()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr("cookies().getAll('sid')"))).toBe(
      'request cookies.getAll()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr("formData.get('url')"))).toBe(
      'user-submitted formData.get()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr("(await req.formData()).getAll('items')"))).toBe(
      'user-submitted formData.getAll()'
    );
    expect(helpers.detectDirectTaintSource(parseExpr('process.argv'))).toBe('CLI process.argv');
    expect(helpers.detectDirectTaintSource(parseExpr('window.location.search'))).toBe(
      'window.location.search'
    );
    expect(helpers.detectDirectTaintSource(parseExpr('window.location.href'))).toBe(
      'window.location.href'
    );
    expect(helpers.detectDirectTaintSource(parseExpr('window.location.origin'))).toBeNull();

    const tainted = new Map<string, string>([['rawInput', 'URL searchParams.get()']]);
    expect(
      helpers.evaluateNodeTaint(parseExpr('new Request(rawInput)'), tainted, new Map(), 'fetch')
    ).toBe('URL searchParams.get()');
    expect(
      helpers.evaluateNodeTaint(parseExpr('window.location.origin'), tainted, new Map(), 'fetch')
    ).toBeNull();

    const localDevSinks = helpers.getNodeSanitizedSinks(
      parseExpr("sanitizeLocalDevUrl('http://localhost:3000')")
    );
    expect(localDevSinks.has('local-dev-url')).toBe(true);
    expect(localDevSinks.has('shell')).toBe(false);

    const patternAst = parser.parse('const [, { nested: [a, ...rest] }, def = 1] = input;', {
      sourceType: 'module',
    }).program.body[0] as { declarations: Array<{ id: unknown }> };
    expect(helpers.extractPatternBindingNames(patternAst.declarations[0].id)).toEqual([
      'a',
      'rest',
      'def',
    ]);

    expect(helpers.isFetchCall(parseExpr('globalThis.fetch("https://example.com")'))).toBe(true);
    expect(helpers.isFetchCall(parseExpr('self.fetch("https://example.com")'))).toBe(true);
    expect(
      helpers.isFetchCall(
        parseExpr('myFetch("https://example.com")'),
        new Set(['myFetch'])
      )
    ).toBe(true);
    expect(helpers.isFetchCall(parseExpr('globalThis?.fetch?.("https://example.com")'))).toBe(true);
  });
});
