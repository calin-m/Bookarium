import { describe, it, expect } from 'vitest';
import path from 'path';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const parser = require('@babel/parser');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const bookariumSecurity = require('./bookarium-security');

interface LintReport {
  ruleId: string;
  message: string;
  line: number;
}

function runRuleOnCode(
  ruleName: string,
  code: string,
  filename = 'src/app/api/books/route.ts'
): LintReport[] {
  const ruleDef = bookariumSecurity.rules[ruleName];
  if (!ruleDef) {
    throw new Error(`Unknown rule: ${ruleName}`);
  }

  const ast = parser.parse(code, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });

  const reports: LintReport[] = [];
  const context = {
    filename,
    getFilename: () => filename,
    report({ node, message }: { node?: { loc?: { start?: { line?: number } } }; message: string }) {
      reports.push({
        ruleId: `bookarium-security/${ruleName}`,
        message,
        line: node?.loc?.start?.line || 1,
      });
    },
  };

  const listener = ruleDef.create(context);

  traverse(ast, {
    enter(pathNode: { node: { type: string } }) {
      const fn = listener[pathNode.node.type];
      if (typeof fn === 'function') {
        fn(pathNode.node);
      }
    },
    exit(pathNode: { node: { type: string } }) {
      const fn = listener[`${pathNode.node.type}:exit`];
      if (typeof fn === 'function') {
        fn(pathNode.node);
      }
    },
  });

  return reports;
}

describe('scripts/eslint-rules/bookarium-security AST & Taint Engine', () => {
  describe('1. no-unsafe-fetch', () => {
    it('flags unencrypted http:// URLs and direct untrusted searchParams in fetch()', () => {
      const badHttp = runRuleOnCode(
        'no-unsafe-fetch',
        `export async function load() { return fetch('http://aleph.gutenberg.org/cache/epub/1/pg1.txt'); }`
      );
      expect(badHttp).toHaveLength(1);
      expect(badHttp[0].message).toContain('Unencrypted http://');

      const badDirectParam = runRuleOnCode(
        'no-unsafe-fetch',
        `export async function GET(req: Request) {
          const { searchParams } = new URL(req.url);
          return fetch(searchParams.get('url')!);
        }`
      );
      expect(badDirectParam).toHaveLength(1);
      expect(badDirectParam[0].message).toContain('Unsafe fetch() call with direct untrusted input');
    });

    it('permits HTTPS and relative internal API fetch() calls', () => {
      const clean = runRuleOnCode(
        'no-unsafe-fetch',
        `export async function load() {
          await fetch('/api/books?page=1');
          await fetch('https://aleph.gutenberg.org/cache/epub/1342/pg1342.txt');
        }`
      );
      expect(clean).toHaveLength(0);
    });

    it('flags unencrypted http:// in Node https.get/http.get inside scripts/ while permitting loopback dev probing', () => {
      const badNodeHttp = runRuleOnCode(
        'no-unsafe-fetch',
        `const https = require('https');
        function run(arg) {
          https.get('http://insecure.example/feed.csv');
          https.get(process.argv[2]);
        }`,
        'scripts/sync-custom.js'
      );
      expect(badNodeHttp).toHaveLength(2);
      expect(badNodeHttp[0].message).toContain('Unencrypted http://');
      expect(badNodeHttp[1].message).toContain('CLI process.argv');

      const safeLoopback = runRuleOnCode(
        'no-unsafe-fetch',
        `const http = require('http');
        http.get('http://127.0.0.1:3000/api/health');`,
        'scripts/open-browser.js'
      );
      expect(safeLoopback).toHaveLength(0);
    });
  });

  describe('2. no-unvalidated-redirect', () => {
    it('flags unvalidated NextResponse.redirect() calls using raw searchParams or request.url', () => {
      const badRedirect = runRuleOnCode(
        'no-unvalidated-redirect',
        `import { NextResponse } from 'next/server';
        export async function GET(request: Request) {
          const { searchParams } = new URL(request.url);
          const rawNext = searchParams.get('next') || '/';
          return NextResponse.redirect(rawNext);
        }`,
        'src/app/auth/callback/route.ts'
      );
      expect(badRedirect).toHaveLength(1);
      expect(badRedirect[0].message).toContain('Unvalidated redirect target');
    });

    it('permits NextResponse.redirect() when path and origin are sanitized via redirect-sanitizer', () => {
      const cleanRedirect = runRuleOnCode(
        'no-unvalidated-redirect',
        `import { NextResponse } from 'next/server';
        import { sanitizeRedirectPath, resolveCanonicalAuthOrigin } from '@/lib/redirect-sanitizer';
        export async function GET(request: Request) {
          const { searchParams, origin } = new URL(request.url);
          const targetOrigin = resolveCanonicalAuthOrigin(origin);
          const next = sanitizeRedirectPath(searchParams.get('next'));
          return NextResponse.redirect(new URL(next, targetOrigin));
        }`,
        'src/app/auth/callback/route.ts'
      );
      expect(cleanRedirect).toHaveLength(0);
    });
  });

  describe('3. no-client-server-boundary-violation', () => {
    it('flags server-only module imports and secret process.env access in client components', () => {
      const violations = runRuleOnCode(
        'no-client-server-boundary-violation',
        `'use client';
        import { createClient } from '@/lib/supabase/server';
        import { isClientSideNavigation } from '@/lib/server-rsc-nav';
        import { fetchR2CoverBytes } from '@/lib/r2-client';
        import fs from 'fs';
        import http from 'node:http';
        const loadMiddleware = () => import('@/lib/supabase/middleware');
        const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
        const r2Key = process.env.R2_SECRET_ACCESS_KEY;
        const { DATABASE_URL } = process.env;`,
        'src/components/reader/ReaderSurface.tsx'
      );
      expect(violations.length).toBeGreaterThanOrEqual(9);
      expect(violations.some((v) => v.message.includes('@/lib/supabase/server'))).toBe(true);
      expect(violations.some((v) => v.message.includes('@/lib/server-rsc-nav'))).toBe(true);
      expect(violations.some((v) => v.message.includes('@/lib/r2-client'))).toBe(true);
      expect(violations.some((v) => v.message.includes('@/lib/supabase/middleware'))).toBe(true);
      expect(violations.some((v) => v.message.includes('"fs" is a server-only module'))).toBe(true);
      expect(violations.some((v) => v.message.includes('"node:http" is a server-only module'))).toBe(true);
      expect(violations.some((v) => v.message.includes('SUPABASE_SERVICE_ROLE_KEY'))).toBe(true);
      expect(violations.some((v) => v.message.includes('R2_SECRET_ACCESS_KEY'))).toBe(true);
      expect(violations.some((v) => v.message.includes('DATABASE_URL'))).toBe(true);
    });

    it('permits NEXT_PUBLIC_* and NODE_ENV in client-reachable modules', () => {
      const clean = runRuleOnCode(
        'no-client-server-boundary-violation',
        `'use client';
        import { createClient } from '@/lib/supabase/client';
        const isDev = process.env.NODE_ENV !== 'production';
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;`,
        'src/components/presentation/Navbar.tsx'
      );
      expect(clean).toHaveLength(0);
    });
  });

  describe('4. no-dangerous-execution', () => {
    it('flags eval(), new Function(), string setTimeout(), shell execSync() in src/, and catastrophic backtracking ReDoS regex literals or static new RegExp() patterns', () => {
      const violations = runRuleOnCode(
        'no-dangerous-execution',
        `import { execSync } from 'child_process';
        eval('2 + 2');
        const fn = new Function('a', 'return a');
        setTimeout('alert(1)', 100);
        execSync('ls -la');
        const redos = /(\\w+)+/;
        const staticStringRedos = new RegExp('(a+)+');`,
        'src/lib/unsafe-helper.ts'
      );
      expect(violations).toHaveLength(6);
      expect(violations[4].message).toContain('Catastrophic backtracking ReDoS pattern (CWE-1333)');
      expect(violations[5].message).toContain('Catastrophic backtracking ReDoS pattern (CWE-1333)');
    });

    it('permits function-reference setTimeout(), setInterval(), RegExp.prototype.exec(), and dynamic template new RegExp()', () => {
      const clean = runRuleOnCode(
        'no-dangerous-execution',
        `setTimeout(() => {}, 250);
        setInterval(function tick() {}, 1000);
        const chapterRegex = /^CHAPTER\\s+([IVXLCDM]+|\\d+)/im;
        chapterRegex.exec('CHAPTER I');
        /^Title:\\s*(.+)$/im.exec('Title: Pride and Prejudice');
        const query = 'pride';
        const dyn = new RegExp(\`\\\\b\${query}\`, 'i');
        dyn.test('Pride');`,
        'src/hooks/useNetworkStatus.ts'
      );
      expect(clean).toHaveLength(0);
    });

    it('flags { shell: true } in scripts/ spawn/execFile calls while permitting shell: false array args', () => {
      const unsafeShell = runRuleOnCode(
        'no-dangerous-execution',
        `const { spawn } = require('child_process');
        spawn('tar', ['-xOjf', '-'], { shell: true });
        spawn('tar', ['-xOjf', '-'], { shell: false });`,
        'scripts/sync-custom.js'
      );
      expect(unsafeShell).toHaveLength(1);
      expect(unsafeShell[0].message).toContain('{ shell: true }');
    });
  });

  describe('5. no-unsafe-dom-injection', () => {
    it('flags dangerouslySetInnerHTML, .innerHTML, document.write, insertAdjacentHTML, JSX javascript: href, Reverse Tabnabbing target="_blank", and wildcard postMessage("*")', () => {
      const violations = runRuleOnCode(
        'no-unsafe-dom-injection',
        `export function BadComponent({ html, el }: { html: string; el: HTMLElement }) {
          el.innerHTML = html;
          document.write(html);
          el.insertAdjacentHTML('beforeend', html);
          window.postMessage({ type: 'PING' }, '*');
          return (
            <div>
              <div dangerouslySetInnerHTML={{ __html: html }} />
              <a href="javascript:alert(1)">Bad Link</a>
              <a href="https://example.com" target="_blank">Tabnabbing Link</a>
            </div>
          );
        }`,
        'src/components/reader/ReaderSurface.tsx'
      );
      expect(violations).toHaveLength(7);
      expect(violations.some((v) => v.message.includes('Cross-origin message leak (CWE-345)'))).toBe(true);
      expect(violations.some((v) => v.message.includes('dangerous "href" URI scheme'))).toBe(true);
      expect(violations.some((v) => v.message.includes('Reverse Tabnabbing risk (CWE-1022)'))).toBe(true);
    });

    it('permits <a target="_blank" rel="noopener noreferrer"> and explicit origin postMessage', () => {
      const clean = runRuleOnCode(
        'no-unsafe-dom-injection',
        `export function SafeComponent({ id }: { id: number }) {
          window.postMessage({ type: 'PING' }, window.location.origin);
          return (
            <div>
              <a href="https://www.gutenberg.org" target="_blank" rel="noopener noreferrer">Safe</a>
              <a href={'https://www.gutenberg.org/ebooks/' + id}>Safe Concat</a>
            </div>
          );
        }`,
        'src/components/presentation/Footer.tsx'
      );
      expect(clean).toHaveLength(0);
    });

    it('flags dynamic JSX href/src expressions with concatenated, conditional, logical, template, TS-cast, or split-constant dangerous URI schemes', () => {
      const violations = runRuleOnCode(
        'no-unsafe-dom-injection',
        `export function DynamicUriComponent({ path, ok, custom, payload }: { path: string; ok: boolean; custom: string; payload: string }) {
          return (
            <div>
              <a href={'javascript:' + path}>Concat Link</a>
              <img src={ok ? '/cover.jpg' : 'javascript:alert(1)'} alt="Conditional" />
              <a href={custom || 'vbscript:msgbox(1)'}>Logical Link</a>
              <iframe src={\`data:text/html,\${payload}\`} title="Template Frame" />
              <a href={('ja' + 'vascript:alert(1)') as string}>Split Cast Link</a>
            </div>
          );
        }`,
        'src/components/reader/ReaderSurface.tsx'
      );
      expect(violations).toHaveLength(5);
      expect(violations.filter((v) => v.message.includes('dangerous "href" URI scheme'))).toHaveLength(3);
      expect(violations.filter((v) => v.message.includes('dangerous "src" URI scheme'))).toHaveLength(2);
    });

    it('flags imperative setAttribute("srcdoc"|"href"|"src") XSS sinks and window.open(..., "_blank") missing noopener', () => {
      const violations = runRuleOnCode(
        'no-unsafe-dom-injection',
        `export function ImperativeDomComponent(el: HTMLElement, url: string) {
          el.setAttribute('srcdoc', '<script>alert(1)</script>');
          el.setAttribute('href', 'javascript:alert(1)');
          window.open(url, '_blank');
          window.open(url, '_blank', 'width=600,height=400');
          window.open(url, '_blank', 'noopener,noreferrer');
          el.setAttribute('href', 'https://www.gutenberg.org/ebooks/1342');
        }`,
        'src/components/reader/ReaderSurface.tsx'
      );
      expect(violations).toHaveLength(4);
      expect(violations.some((v) => v.message.includes(".setAttribute('srcdoc'"))).toBe(true);
      expect(violations.some((v) => v.message.includes('dangerous "href" URI scheme') && v.message.includes('setAttribute()'))).toBe(true);
      expect(violations.filter((v) => v.message.includes('Reverse Tabnabbing risk (CWE-1022)'))).toHaveLength(2);
    });

    it('flags CWE-116 chained double-unescaping and double-escaping while allowing single-pass map replacements', () => {
      const unsafeViolations = runRuleOnCode(
        'no-unsafe-dom-injection',
        `export function badXml(raw: string) {
          const unescaped = raw.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
          const escaped = raw.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/&/g, '&amp;');
          return unescaped + escaped;
        }`,
        'scripts/bad-xml.js'
      );
      expect(unsafeViolations).toHaveLength(2);
      expect(unsafeViolations.some((v) => v.message.includes('Double-unescaping hazard (CWE-116'))).toBe(true);
      expect(unsafeViolations.some((v) => v.message.includes('Double-escaping hazard (CWE-116'))).toBe(true);

      const safeViolations = runRuleOnCode(
        'no-unsafe-dom-injection',
        `const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };
        export function goodXml(raw: string) {
          const singlePass = raw.replace(/&(?:amp|lt|gt);/g, (m) => ENTITIES[m] || m);
          const safeEscape = raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const safeUnescapeOrder = raw.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
          return singlePass + safeEscape + safeUnescapeOrder;
        }`,
        'scripts/good-xml.js'
      );
      expect(safeViolations).toHaveLength(0);
    });
  });

  describe('6. no-tainted-request-sink (Intra-Procedural Request Taint Analysis)', () => {
    it('tracks taint from searchParams, headers, cookies, and request.json() to fetch, redirect, DB writes, shell, fs, external URLs, PostgREST .or(), and new RegExp()', () => {
      const violations = runRuleOnCode(
        'no-tainted-request-sink',
        `import { NextResponse } from 'next/server';
        import fs from 'fs';
        import { execSync } from 'child_process';
        export async function POST(request: Request) {
          const { searchParams } = new URL(request.url);
          const rawTarget = searchParams.get('target') || '';
          const headerUrl = request.headers.get('x-upstream-url') || '';
          const cookiePath = request.cookies.get('file_path') || '';
          const body = await request.json();

          await fetch(\`\${rawTarget}/books\`);
          NextResponse.redirect(headerUrl);
          await supabase.from('books').insert(body);
          execSync(rawTarget);
          fs.readFileSync(cookiePath);
          window.open(rawTarget);
          location.href = headerUrl;
          const configObj: Record<string, string> = {};
          configObj[rawTarget] = 'polluted';
          await supabase.from('books').select('*').or(\`title.ilike.%\${rawTarget}%\`);
          const rx = new RegExp(rawTarget);
          return rx;
        }`,
        'src/app/api/books/route.ts'
      );
      expect(violations).toHaveLength(10);
      expect(violations[0].message).toContain('reaches fetch() sink');
      expect(violations[1].message).toContain('reaches redirect() sink');
      expect(violations[2].message).toContain('reaches database write sink (.insert())');
      expect(violations[3].message).toContain('reaches shell command sink');
      expect(violations[4].message).toContain('reaches file system sink');
      expect(violations[5].message).toContain('reaches external URL navigation sink');
      expect(violations[6].message).toContain('reaches external URL sink (location.href)');
      expect(violations[7].message).toContain('Prototype Pollution risk');
      expect(violations[8].message).toContain('PostgREST Filter Injection CWE-943');
      expect(violations[9].message).toContain('dynamic new RegExp() constructor');
    });

    it('clears taint when values pass through isAllowedR2EndpointUrl() and other registered sanitizers', () => {
      const clean = runRuleOnCode(
        'no-tainted-request-sink',
        `import { NextResponse } from 'next/server';
        import { isAllowedR2EndpointUrl } from '@/lib/r2-client';
        import { sanitizeRedirectPath, resolveCanonicalAuthOrigin } from '@/lib/redirect-sanitizer';
        export async function GET(request: Request) {
          const { searchParams, origin } = new URL(request.url);
          const urlParam = searchParams.get('url') || '';
          if (!urlParam || !isAllowedR2EndpointUrl(urlParam)) {
            return NextResponse.json({ error: 'Invalid' }, { status: 400 });
          }
          await fetch(urlParam);

          const bookId = parseInt(searchParams.get('id') || '', 10);
          await supabase.from('reading_progress').upsert({ book_id: bookId });

          const strictBookId = parsePositiveBookId(searchParams.get('strictId'));
          const assetBookId = parseBookAssetFileId(searchParams.get('file') || '', '.jpg');
          await supabase.from('books').eq('id', strictBookId ?? assetBookId);

          const safeNext = sanitizeRedirectPath(searchParams.get('next'));
          const safeOrigin = resolveCanonicalAuthOrigin(origin);
          return NextResponse.redirect(new URL(safeNext, safeOrigin));
        }`,
        'src/app/api/books/content/route.ts'
      );
      expect(clean).toHaveLength(0);

      const cleanCli = runRuleOnCode(
        'no-tainted-request-sink',
        `const targetUrl = process.argv[2] || '';
        function isAllowedR2EndpointUrl(u: string) {
          const p = new URL(u);
          return p.protocol === 'https:' && p.hostname.endsWith('.r2.cloudflarestorage.com');
        }
        async function run() {
          if (!isAllowedR2EndpointUrl(targetUrl)) return;
          await fetch(targetUrl);
        }`,
        'scripts/sync-r2-assets.js'
      );
      expect(cleanCli).toHaveLength(0);
    });

    it('tracks module-level process.argv CLI taint into shell and HTTP sinks while exempting sanitized CLI URLs and config file paths', () => {
      const cliViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `const { exec } = require('child_process');
        const https = require('https');
        const rawUrl = process.argv[2];
        function run() {
          exec('open ' + rawUrl);
          https.get(rawUrl);
        }`,
        'scripts/unsafe-cli.js'
      );
      expect(cliViolations).toHaveLength(2);
      expect(cliViolations[0].message).toContain('CLI process.argv');
      expect(cliViolations[0].message).toContain('Command Injection');
      expect(cliViolations[1].message).toContain('CLI process.argv');
      expect(cliViolations[1].message).toContain('SSRF risk');

      const safeCli = runRuleOnCode(
        'no-tainted-request-sink',
        `const fs = require('fs');
        const https = require('https');
        const { spawn } = require('child_process');
        const rawUrl = process.argv[2];
        const safeUrl = sanitizeLocalDevUrl(rawUrl);
        const cachePath = process.argv[3];
        function run() {
          fs.readFileSync(cachePath);
          https.get(safeUrl);
          spawn('xdg-open', [safeUrl], { shell: false });
        }`,
        'scripts/open-browser.js'
      );
      expect(safeCli).toHaveLength(0);
    });

    it('enforces sink-scoped sanitization and catches cross-sink sanitizer misuse', () => {
      // 1. Cross-sink misuse: passing parseCatalogQuery into fetch() or NextResponse.redirect()
      const crossSinkViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `import { NextResponse } from 'next/server';
        import { parseCatalogQuery } from '@/lib/catalog-query-parser';
        import { sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
        export async function GET(request: Request) {
          const { searchParams } = new URL(request.url);
          const rawQ = searchParams.get('q') || '';
          const cleanQuery = parseCatalogQuery(rawQ);
          const safePath = sanitizeRedirectPath(searchParams.get('next'));

          // Misuse: cleanQuery (scoped to db/filter/query) passed to fetch() and redirect()
          await fetch(cleanQuery);
          NextResponse.redirect(cleanQuery);

          // Misuse: safePath (scoped to redirect/navigation) passed to PostgREST .or()
          await supabase.from('books').select('*').or(\`title.ilike.%\${safePath}%\`);
        }`,
        'src/app/api/books/route.ts'
      );
      expect(crossSinkViolations).toHaveLength(3);
      expect(crossSinkViolations[0].message).toContain('reaches fetch() sink');
      expect(crossSinkViolations[1].message).toContain('reaches redirect() sink');
      expect(crossSinkViolations[2].message).toContain('PostgREST Filter Injection CWE-943');

      // 2. Correct sink usage: parseCatalogQuery in .or(), sanitizeRedirectPath / stripRecoveryFromRedirectPath in redirect(), and sanitizeBookFormatUrl in fetch()
      const correctSink = runRuleOnCode(
        'no-tainted-request-sink',
        `import { NextResponse } from 'next/server';
        import { parseCatalogQuery } from '@/lib/catalog-query-parser';
        import { sanitizeRedirectPath, resolveCanonicalAuthOrigin, stripRecoveryFromRedirectPath } from '@/lib/redirect-sanitizer';
        import { sanitizeBookFormatUrl } from '@/lib/utils';
        export async function GET(request: Request) {
          const { searchParams, origin } = new URL(request.url);
          const rawQ = searchParams.get('q') || '';
          const cleanQuery = parseCatalogQuery(rawQ);
          const safePath = sanitizeRedirectPath(searchParams.get('next'));
          const safeOrigin = resolveCanonicalAuthOrigin(origin);
          const stripped = stripRecoveryFromRedirectPath(searchParams.get('next') || '');
          const safeBookUrl = sanitizeBookFormatUrl(searchParams.get('bookUrl') || '');

          await supabase.from('books').select('*').or(\`title.ilike.%\${cleanQuery}%\`);
          await fetch(safeBookUrl);
          if (stripped) {
            return NextResponse.redirect(new URL(stripped, safeOrigin));
          }
          return NextResponse.redirect(new URL(safePath, safeOrigin));
        }`,
        'src/app/api/books/route.ts'
      );
      expect(correctSink).toHaveLength(0);
    });

    it('tracks client useSearchParams() and document.referrer taint into router.push()/replace() while allowing static path prefixes, ROUTES builders, and sanitized paths', () => {
      const unsafeClientNav = runRuleOnCode(
        'no-tainted-request-sink',
        `'use client';
        import { useRouter, useSearchParams } from 'next/navigation';
        export function UnsafeRedirect({ router }: { router: ReturnType<typeof useRouter> }) {
          const rawNext = useSearchParams().get('next') || '/';
          const protocolRelativeRisk = \`/\${rawNext}\`;
          router.push(rawNext);
          router.replace(protocolRelativeRisk);
          router.push(document.referrer);
        }`,
        'src/components/auth/UnsafeRedirect.tsx'
      );
      expect(unsafeClientNav).toHaveLength(3);
      expect(unsafeClientNav.every((v) => v.message.includes('client navigation sink'))).toBe(true);

      const safeClientNav = runRuleOnCode(
        'no-tainted-request-sink',
        `'use client';
        import { useRouter, useSearchParams } from 'next/navigation';
        import { ROUTES } from '@/config/routes';
        import { sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
        export function SafeRedirect({ router }: { router: ReturnType<typeof useRouter> }) {
          const searchParams = useSearchParams();
          const rawNext = searchParams.get('next') || '';
          const safePath = sanitizeRedirectPath(rawNext);
          router.push(safePath);
          router.replace(\`/read/\${rawNext}?page=1\`);
          router.push(\`\${ROUTES.ACCOUNT}?dir=\${rawNext}\`);
          router.push(ROUTES.VIEW(rawNext));
        }`,
        'src/components/auth/SafeRedirect.tsx'
      );
      expect(safeClientNav).toHaveLength(0);
    });
  });

  describe('7. no-secret-env-or-public-route-leak (Project Security Rules)', () => {
    it('flags NEXT_PUBLIC_ secret naming, service role usage in API routes, process.env serialization, missing RateLimiter, missing API security headers, and unsafe response cookie writes', () => {
      const violations = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `import { NextResponse } from 'next/server';
        export async function GET(req: { url: string; cookies: { set: (n: string, v: string) => void } }) {
          const badPublicSecret = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;
          const badPublicR2 = process.env.NEXT_PUBLIC_R2_ACCESS_KEY_ID;
          const srvRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
          const res = NextResponse.json(process.env);
          res.cookies.set('flag', '1', { path: '/' });
          req.cookies.set('inbound', '1');
          return res;
        }`,
        'src/app/api/books/route.ts'
      );
      expect(violations).toHaveLength(7);
      expect(violations.some((v) => v.message.includes('NEXT_PUBLIC_R2_ACCESS_KEY_ID'))).toBe(true);
      expect(violations.some((v) => v.message.includes('never prefix secret'))).toBe(true);
      expect(violations.some((v) => v.message.includes('must not reference SUPABASE_SERVICE_ROLE_KEY'))).toBe(true);
      expect(violations.some((v) => v.message.includes('Exposing raw process.env'))).toBe(true);
      expect(violations.some((v) => v.message.includes('must enforce rate limiting'))).toBe(true);
      expect(violations.some((v) => v.message.includes('must enforce buildApiSecurityHeaders()'))).toBe(true);
      expect(violations.some((v) => v.message.includes('Response cookies.set() options must declare explicit "sameSite" and protocol-aware "secure"'))).toBe(true);
    });

    it('passes compliant public API route handlers that invoke RateLimiter.check(), apply buildApiSecurityHeaders(), and set sameSite + secure cookies', () => {
      const clean = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `import { NextRequest, NextResponse } from 'next/server';
        import { booksApiRateLimiter } from '@/lib/rate-limiter';
        import { buildApiSecurityHeaders, isHttpsRequest } from '@/lib/api-utils';
        export async function GET(request: NextRequest) {
          const limit = booksApiRateLimiter.check('127.0.0.1');
          if (!limit.success) return NextResponse.json({ error: 'Rate limited' }, { status: 429 });
          const res = NextResponse.json({ ok: true }, { headers: buildApiSecurityHeaders('same-origin') });
          res.cookies.set('ok', '1', { path: '/', sameSite: 'lax', secure: isHttpsRequest(request) });
          return res;
        }`,
        'src/app/api/books/route.ts'
      );
      expect(clean).toHaveLength(0);
    });

    it('flags arrow-function export const GET/POST API route handlers missing RateLimiter or buildApiSecurityHeaders while permitting compliant arrow handlers', () => {
      const badArrow = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `import { NextResponse } from 'next/server';
        export const maxDuration = 30;
        export const GET = async () => NextResponse.json({ ok: true });`,
        'src/app/api/books/route.ts'
      );
      expect(badArrow).toHaveLength(2);
      expect(badArrow.some((v) => v.message.includes('must enforce rate limiting'))).toBe(true);
      expect(badArrow.some((v) => v.message.includes('must enforce buildApiSecurityHeaders()'))).toBe(true);

      const cleanArrow = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `import { NextResponse } from 'next/server';
        import { booksApiRateLimiter } from '@/lib/rate-limiter';
        import { buildApiSecurityHeaders } from '@/lib/api-utils';
        export const maxDuration = 30;
        export const GET = async () => {
          booksApiRateLimiter.check('127.0.0.1');
          return NextResponse.json({ ok: true }, { headers: buildApiSecurityHeaders('same-origin') });
        };`,
        'src/app/api/books/route.ts'
      );
      expect(cleanArrow).toHaveLength(0);
    });
  });

  describe('8. no-focused-or-tautological-tests', () => {
    it('flags describe.only, it.only, expect(true).toBe(true), and zero-assertion test blocks in test files', () => {
      const violations = runRuleOnCode(
        'no-focused-or-tautological-tests',
        `describe.only('suite', () => {
          it.only('tautology', () => {
            expect(true).toBe(true);
          });
          it('zero assertion test', () => {
            const x = 1 + 1;
          });
        });`,
        'src/components/BookCard.test.tsx'
      );
      expect(violations).toHaveLength(4);
      expect(violations[3].message).toContain(
        'Zero-assertion test "zero assertion test" violates Rule 3'
      );
    });
  });

  describe('9. enforce-gutenberg-and-copyright-policy', () => {
    it('flags copyright=true query strings, URLSearchParams.set("copyright", "true"), direct fetch() to www.gutenberg.org, runtime PG mirror fetch() in src/, bare-hostname .includes("aleph.gutenberg.org"), and incomplete regex escaping .replace(/\\./g, "\\\\.")', () => {
      const violations = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badCatalogFetch(url: string, ver: string) {
          const params = new URLSearchParams();
          params.set('copyright', 'true');
          await fetch('https://aleph.gutenberg.org/books?copyright=true');
          await fetch('https://www.gutenberg.org/cache/epub/1342/pg1342.txt');
          const badEscaped = ver.replace(/\\./g, '\\\\.');
          const badUnderscoreEscaped = ver.replace(/_/g, '\\\\_');
          if (url.includes('aleph.gutenberg.org') || badEscaped || badUnderscoreEscaped) {
            return null;
          }
        }`,
        'src/lib/catalog/supabase-provider.ts'
      );
      expect(violations).toHaveLength(7);
      const msgs = violations.map((v) => v.message);
      expect(msgs.some((m) => m.includes('setting "copyright" parameter to "true" is forbidden'))).toBe(true);
      expect(msgs.some((m) => m.includes('"copyright=true" is forbidden'))).toBe(true);
      expect(msgs.some((m) => m.includes('runtime fetch() to Project Gutenberg mirrors in src/ is forbidden'))).toBe(true);
      expect(msgs.some((m) => m.includes('direct fetch() to www.gutenberg.org is forbidden'))).toBe(true);
      expect(
        msgs.filter((m) =>
          m.includes('Incomplete string escaping or encoding (CodeQL CWE-116 / js/incomplete-sanitization)')
        )
      ).toHaveLength(2);
      expect(msgs.some((m) => m.includes('Incomplete URL substring sanitization (CodeQL CWE-20)'))).toBe(true);
    });

    it('permits copyright=false, single-column download_count ordering, and PK-bounded quote queries while blocking mirror fetch() in both src/ and scripts/', () => {
      const cleanCli = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function goodCatalogQuery(supabase: any, ids: number[]) {
          const params = new URLSearchParams();
          params.set('copyright', 'false');
          await supabase.from('books').select('*').order('download_count', { ascending: false });
          await supabase.from('books').select('id').in('id', ids).neq('quotes', '[]').order('download_count', { ascending: false });
        }`,
        'scripts/sync-featured-quotes.js'
      );
      expect(cleanCli).toHaveLength(0);

      const cliMirrorViolations = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badCliMirrorFetch() {
          await fetch('https://aleph.gutenberg.org/cache/epub/1342/pg1342.txt');
          await fetch('https://gutenberg.readingroo.ms/cache/epub/1342/pg1342.txt');
          await fetch('https://aleph.pglaf.org/cache/epub/feeds/pg_catalog.csv.gz');
        }`,
        'scripts/sync-gutenberg-catalog.js'
      );
      expect(cliMirrorViolations).toHaveLength(3);
      expect(cliMirrorViolations[0].message).toContain(
        'HTTP fetch() to Project Gutenberg / PGLAF mirrors in scripts/ is forbidden'
      );

      const runtimeMirrorViolations = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badRuntimeMirrorFetch() {
          await fetch('https://aleph.gutenberg.org/cache/epub/1342/pg1342.txt');
          await fetch('https://aleph.pglaf.org/cache/epub/1342/pg1342.txt');
          await fetch('https://gutenberg.pglaf.org/cache/epub/1342/pg1342.txt');
        }`,
        'src/app/api/books/content/route.ts'
      );
      expect(runtimeMirrorViolations).toHaveLength(3);
      expect(runtimeMirrorViolations[0].message).toContain(
        'runtime fetch() to Project Gutenberg mirrors in src/ is forbidden'
      );

      const allowedOfficialFeeds = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function goodOfficialFeeds() {
          await fetch('https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz');
          await fetch('https://www.gutenberg.org/cache/epub/feeds/rdf-files.tar.bz2');
        }`,
        'scripts/sync-gutenberg-catalog.js'
      );
      expect(allowedOfficialFeeds).toHaveLength(0);

      const disallowedBookInCatalogSync = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badBookFetch() {
          await fetch('https://www.gutenberg.org/ebooks/1342.txt.utf-8');
        }`,
        'scripts/sync-gutenberg-catalog.js'
      );
      expect(disallowedBookInCatalogSync).toHaveLength(1);

      const disallowedFeedInR2Sync = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badFeedFetch() {
          await fetch('https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz');
        }`,
        'scripts/sync-r2-assets.js'
      );
      expect(disallowedFeedInR2Sync).toHaveLength(1);

      const disallowedFeedInSrc = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badRuntimeFeedFetch() {
          await fetch('https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz');
        }`,
        'src/lib/r2-client.ts'
      );
      expect(disallowedFeedInSrc).toHaveLength(1);
    });

    it('permits registered R2 URL allowlist guard isAllowedR2EndpointUrl across CLI scripts', () => {
      const cleanR2Cli = runRuleOnCode(
        'no-tainted-request-sink',
        `function isAllowedR2EndpointUrl(u: string) { return u.startsWith('https://'); }
        export async function runCli(argv: string[]) {
          const url = String(argv[0] || '');
          if (isAllowedR2EndpointUrl(url)) {
            await fetch(url);
          }
        }`,
        'scripts/sync-r2-assets.js'
      );
      expect(cleanR2Cli).toHaveLength(0);
    });

    it('flags 78k-row index violations (Rule 10): chaining .order("id") onto .order("download_count") or combining .neq("quotes") with .order("download_count") without .in("id")', () => {
      const violations = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export async function badIndexQueries(supabase: any) {
          await supabase.from('books').select('*').order('download_count', { ascending: false }).order('id', { ascending: true });
          await supabase.from('books').select('*').neq('quotes', '[]').order('download_count', { ascending: false });
        }`,
        'src/lib/catalog/supabase-provider.ts'
      );
      expect(violations).toHaveLength(2);
      expect(violations[0].message).toContain('Chaining .order("id") onto .order("download_count")');
      expect(violations[1].message).toContain('Combining .neq("quotes", ...) with .order("download_count")');
    });

    it('flags external gutendex.com runtime URLs in production code while permitting DTO types and test fixtures (ADR-080)', () => {
      const prodViolations = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export interface GutendexBook { id: number; }
        export function toGutendexBook(book: GutendexBook) { return book; }
        export async function retiredFetch(id: number) {
          const direct = 'https://gutendex.com/books';
          return fetch(\`https://api.gutendex.com/books/\${id}\` + direct);
        }`,
        'src/lib/catalog/supabase-provider.ts'
      );
      expect(prodViolations).toHaveLength(2);
      expect(prodViolations[0].message).toContain('Retired external dependency (ADR-080)');
      expect(prodViolations[1].message).toContain('Retired external dependency (ADR-080)');

      const testViolations = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `export const fixture = 'https://gutendex.com/books/1342';`,
        'src/lib/catalog/supabase-provider.test.ts'
      );
      expect(testViolations).toHaveLength(0);
    });

    it('restores positive if-guard sanitization on block exit and rejects unanchored regex .match() sanitizers', () => {
      const leakedGuardViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `export async function GET(req: Request) {
          const url = new URL(req.url).searchParams.get('u') || '';
          if (isAllowedR2EndpointUrl(url)) {
            await fetch(url);
          } else {
            await fetch(url);
          }
          await fetch(url);
        }`,
        'src/app/api/test/route.ts'
      );
      expect(leakedGuardViolations).toHaveLength(2);

      const unanchoredRegexViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `export async function GET(req: Request) {
          const raw = new URL(req.url).searchParams.get('u') || '';
          const matched = raw.match(/\\d/)?.[0] || '';
          await fetch('https://example.com/' + matched);
        }`,
        'src/app/api/test/route.ts'
      );
      expect(unanchoredRegexViolations.length).toBeGreaterThanOrEqual(1);
    });

    it('flags execSync, shell interpreter spawning, unsafe rsync -rltz, ReDoS newline regexes, unvalidated .or() templates, and secure:false cookies', () => {
      const execViolations = runRuleOnCode(
        'no-dangerous-execution',
        `const { execSync, spawn } = require('child_process');
         execSync('git status');
         spawn('cmd.exe', ['/c', 'start', 'http://localhost:3000'], { shell: false });
         const rsyncArgs = ['-rltz', '--no-motd', 'src/', 'dst/'];
         const badRe = /(?:^|\\n\\s*\\n)\\s*CHAPTER/g;`,
        'scripts/example-cli.js'
      );
      expect(execViolations.some((v: { message: string }) => v.message.includes('execSync'))).toBe(true);
      expect(execViolations.some((v: { message: string }) => v.message.includes('shell interpreter'))).toBe(true);
      expect(execViolations.some((v: { message: string }) => v.message.includes('Unsafe rsync symlink flag'))).toBe(true);
      expect(execViolations.some((v: { message: string }) => v.message.includes('ReDoS'))).toBe(true);

      const orTemplateViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `export async function load(userId: string) {
          return supabase.from('friendships').select('*').or(\`requester_id.eq.\${userId}\`);
        }`,
        'src/stores/example.ts'
      );
      expect(orTemplateViolations.some((v: { message: string }) => v.message.includes('PostgREST .or()'))).toBe(true);

      const insecureCookieViolations = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `export async function GET() {
          const res = NextResponse.json({ ok: true });
          res.cookies.set('bookarium-geo', 'US', { sameSite: 'lax', secure: false });
          return res;
        }`,
        'src/app/api/example/route.ts'
      );
      expect(insecureCookieViolations.some((v: { message: string }) => v.message.includes('secure: false'))).toBe(true);
    });

    it('closes Track C evasion paths across taint reassignment, compound ops, De Morgan guards, expanded sinks, and per-handler exports', () => {
      // [S-H5] Stale sanitization eviction, compound assignment & literal redirect order
      const staleTaintViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `export async function GET(req: Request) {
          const { searchParams } = new URL(req.url);
          const raw = searchParams.get('u') || '';
          let u = sanitizeRedirectPath(raw);
          u = raw;
          redirect(u);

          let compounded = raw;
          compounded += '/safe';
          await fetch(compounded);
        }`,
        'src/app/api/taint/route.ts'
      );
      expect(staleTaintViolations.length).toBeGreaterThanOrEqual(2);

      const badLiteralRedirects = runRuleOnCode(
        'no-unvalidated-redirect',
        `export async function GET() {
          const badProtocolRelative = '//evil.com';
          permanentRedirect(badProtocolRelative);
          let target = '/ok';
          target = 'javascript:alert(1)';
          return NextResponse.redirect(target);
        }`,
        'src/app/api/redirect/route.ts'
      );
      expect(badLiteralRedirects).toHaveLength(2);

      // [S-H6] Polarity-unsound disjunction & truthy guard short-circuit must stay tainted
      const unsoundGuardViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `export async function GET(req: Request) {
          const raw = new URL(req.url).searchParams.get('u') || '';
          let flag = true;
          if (isAllowedR2EndpointUrl(raw) || flag) {
            await fetch(raw);
          }
          if (raw && !isAllowedR2EndpointUrl(raw)) {
            return NextResponse.json({ error: 'bad' });
          }
          await fetch(raw);
        }`,
        'src/app/api/guard/route.ts'
      );
      expect(unsoundGuardViolations).toHaveLength(2);

      // [S-M13] FormData, Request, Location headers, DOMParser, setHTMLUnsafe, JSX href, { ...process.env }, shell opt, per-handler headers
      const expandedSinkViolations = runRuleOnCode(
        'no-tainted-request-sink',
        `export async function POST(req: Request) {
          const form = await req.formData();
          const f = globalThis.fetch;
          await f(new Request(form.get('u') as string));
          const [, [nestedUrl]] = await req.json();
          const res = new Response(null);
          res.headers.set('Location', nestedUrl);
          const parser = new DOMParser();
          parser.parseFromString(form.get('html') as string, 'text/html');
          return <a href={window.location.search}>Next</a>;
        }`,
        'src/app/api/sinks/route.tsx'
      );
      expect(expandedSinkViolations.length).toBeGreaterThanOrEqual(4);

      const domViolations = runRuleOnCode(
        'no-unsafe-dom-injection',
        `el.setHTMLUnsafe(raw);
         new DOMParser().parseFromString(raw, 'text/html');`,
        'src/components/UnsafeDom.tsx'
      );
      expect(domViolations).toHaveLength(2);

      const svgParserInEpub = runRuleOnCode(
        'no-unsafe-dom-injection',
        `const parser = new DOMParser(); parser.parseFromString(src, 'image/svg+xml');`,
        'src/lib/epub/epub-reader.ts'
      );
      expect(svgParserInEpub).toHaveLength(1);

      const xmlParserInEpub = runRuleOnCode(
        'no-unsafe-dom-injection',
        `const parser = new DOMParser(); parser.parseFromString(src, mode === 'xml' ? 'application/xml' : 'text/html');`,
        'src/lib/epub/epub-reader.ts'
      );
      expect(xmlParserInEpub).toHaveLength(0);

      const clientEnvSpreadViolations = runRuleOnCode(
        'no-client-server-boundary-violation',
        `'use client';
        export const leaked = { ...process.env };`,
        'src/components/EnvLeak.tsx'
      );
      expect(clientEnvSpreadViolations).toHaveLength(1);

      const scriptEnvSpreadAllowed = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `const env = { ...process.env, NODE_ENV: 'production' };
         export const run = () => env;`,
        'scripts/sync-cli.js'
      );
      expect(scriptEnvSpreadAllowed).toHaveLength(0);

      const nonFalseShellViolations = runRuleOnCode(
        'no-dangerous-execution',
        `const { spawn } = require('child_process');
         spawn('node', ['--version'], { shell: '/bin/sh' });`,
        'scripts/bad-shell.js'
      );
      expect(nonFalseShellViolations.some((v) => v.message.includes('non-false "shell"'))).toBe(true);

      const redirectInSpawnRejected = runRuleOnCode(
        'no-tainted-request-sink',
        `const target = sanitizeRedirectPath(process.argv[2]);
         spawn('open', [target], { shell: false });`,
        'scripts/spawn-bypass.js'
      );
      expect(redirectInSpawnRejected).toHaveLength(1);

      const perHandlerHeaderGap = runRuleOnCode(
        'no-secret-env-or-public-route-leak',
        `export async function GET() {
          RateLimiter.check();
          return NextResponse.json({ ok: true }, { headers: buildApiSecurityHeaders() });
        }
        async function handlePost() {
          RateLimiter.check();
          return NextResponse.json({ created: true });
        }
        export { handlePost as POST };`,
        'src/app/api/mixed/route.js'
      );
      expect(perHandlerHeaderGap).toHaveLength(1);
      expect(perHandlerHeaderGap[0].message).toContain('"POST"');
      expect(perHandlerHeaderGap[0].message).toContain('buildApiSecurityHeaders()');

      const concatPgFetch = runRuleOnCode(
        'enforce-gutenberg-and-copyright-policy',
        `globalThis?.fetch?.('https://www.' + 'gutenberg.org/files/1/1-0.txt');`,
        'src/lib/bad-fetch.ts'
      );
      expect(concatPgFetch).toHaveLength(1);
    });
  });

  describe('Full Codebase Standalone AST Security Audit', () => {
    it('verifies zero AST, parse, or taint violations across src/, scripts/, public/sw.js, and root JS/TS config files', () => {
      const rootDir = path.resolve(__dirname, '../..');
      const violations = bookariumSecurity.runStandaloneAstSecurityAudit(rootDir);
      expect(violations).toEqual([]);
    }, 30000);
  });
});

