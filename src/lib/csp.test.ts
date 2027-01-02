import { describe, it, expect, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildContentSecurityPolicy,
  CSP_NONCE_HEADER,
  generateCspNonce,
  PUBLIC_PREPAINT_THEME_SCRIPT,
  PUBLIC_PREPAINT_THEME_SCRIPT_HASH,
  resolveSupabaseConnectOrigin,
  serializeJsonLd,
  shouldAttachDocumentCspNonce,
} from './csp';

describe('src/lib/csp', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it('generates distinct 128-bit Base64 cryptographic nonces', () => {
    const first = generateCspNonce();
    const second = generateCspNonce();
    expect(CSP_NONCE_HEADER).toBe('x-nonce');
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(second).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(first).not.toBe(second);
  });

  it('gates document CSP nonces strictly to HTML routes while skipping API, asset, prefetch, and RSC requests', () => {
    expect(shouldAttachDocumentCspNonce('/', new Headers())).toBe(true);
    expect(shouldAttachDocumentCspNonce('/read/1342', new Headers())).toBe(true);
    expect(shouldAttachDocumentCspNonce('/auth/verify', new Headers())).toBe(true);
    expect(
      shouldAttachDocumentCspNonce('/account', new Headers({ 'x-bookarium-sw-precache': '1' }))
    ).toBe(true);

    expect(shouldAttachDocumentCspNonce('/api', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/api/books', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/api/books/content', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/api/profiles/card', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/covers/1342.jpg', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/og/books/1342.png', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/auth/callback', new Headers())).toBe(false);
    expect(shouldAttachDocumentCspNonce('/auth/callback/google', new Headers())).toBe(false);

    expect(shouldAttachDocumentCspNonce('/read/1342', new Headers({ purpose: 'prefetch' }))).toBe(
      false
    );
    expect(
      shouldAttachDocumentCspNonce(
        '/read/1342',
        new Headers({ 'sec-purpose': 'prefetch;prerender' })
      )
    ).toBe(false);
    expect(
      shouldAttachDocumentCspNonce('/read/1342', new Headers({ 'next-router-prefetch': '1' }))
    ).toBe(false);
    expect(
      shouldAttachDocumentCspNonce('/read/1342', new Headers({ 'x-middleware-prefetch': '1' }))
    ).toBe(false);
    expect(shouldAttachDocumentCspNonce('/read/1342', new Headers({ rsc: '1' }))).toBe(false);
  });

  it('builds strict production CSP with per-request nonce, strict-dynamic, pre-paint theme hash, worker-src, and zero unsafe-inline/eval in script-src', () => {
    const nonce = 'MTIzNDU2Nzg5MDEyMzQ1Ng==';
    const prodCsp = buildContentSecurityPolicy({ isDev: false, nonce });

    expect(prodCsp).toContain("default-src 'self';");
    expect(prodCsp).toContain(
      `script-src 'self' ${PUBLIC_PREPAINT_THEME_SCRIPT_HASH} 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com;`
    );
    expect(prodCsp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(prodCsp).toContain("style-src 'self' 'unsafe-inline';");
    expect(prodCsp).toContain("worker-src 'self' blob:;");
    expect(prodCsp).toContain("connect-src 'self' https://*.supabase.co;");
    expect(prodCsp).toContain("frame-src 'self' https://challenges.cloudflare.com;");
    expect(prodCsp).toContain("object-src 'none';");
    expect(prodCsp).toContain("frame-ancestors 'none';");
    expect(prodCsp).toContain("form-action 'self';");
    expect(prodCsp).toContain("base-uri 'self';");
    expect(prodCsp).not.toContain('upgrade-insecure-requests;');
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).not.toContain('http://localhost:*');

    const httpsProdCsp = buildContentSecurityPolicy({ isDev: false, nonce, isHttps: true });
    expect(httpsProdCsp).toContain('upgrade-insecure-requests;');
    expect(buildContentSecurityPolicy({ isDev: true, isHttps: true })).not.toContain(
      'upgrade-insecure-requests;'
    );
  });

  it('cryptographically matches PUBLIC_PREPAINT_THEME_SCRIPT_HASH in both buildContentSecurityPolicy and next.config.ts', () => {
    const computedHash = `'sha256-${createHash('sha256').update(PUBLIC_PREPAINT_THEME_SCRIPT, 'utf8').digest('base64')}'`;
    expect(PUBLIC_PREPAINT_THEME_SCRIPT_HASH).toBe(computedHash);

    const nextConfigSource = readFileSync(resolve(process.cwd(), 'next.config.ts'), 'utf8');
    expect(nextConfigSource).toContain(PUBLIC_PREPAINT_THEME_SCRIPT_HASH);
    const cspHeaderMatch = nextConfigSource.match(/const cspHeader = `([\s\S]*?)`/);
    expect(cspHeaderMatch?.[1]).toBeTruthy();
    expect(cspHeaderMatch?.[1]).toContain(PUBLIC_PREPAINT_THEME_SCRIPT_HASH);
    expect(cspHeaderMatch?.[1]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it('gates unsafe-eval and loopback connect-src strictly to development and ignores malformed nonces', () => {
    const devCsp = buildContentSecurityPolicy({ isDev: true, nonce: 'bad;nonce' });
    expect(devCsp).toContain(
      `script-src 'self' ${PUBLIC_PREPAINT_THEME_SCRIPT_HASH} 'unsafe-eval' https://challenges.cloudflare.com;`
    );
    expect(devCsp).not.toContain("'nonce-");
    expect(devCsp).not.toContain("'strict-dynamic'");
    expect(devCsp).toContain('ws: wss: http://localhost:* http://127.0.0.1:*');

    const fallbackProdCsp = buildContentSecurityPolicy({ isDev: false });
    expect(fallbackProdCsp).toContain(
      `script-src 'self' ${PUBLIC_PREPAINT_THEME_SCRIPT_HASH} https://challenges.cloudflare.com;`
    );
    expect(fallbackProdCsp).not.toContain("'nonce-");
    expect(fallbackProdCsp).not.toContain("'unsafe-eval'");
  });

  it('pins Supabase connect-src to the configured project origin and safely serializes JSON-LD payloads', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://myproj.supabase.co/rest/v1');
    expect(resolveSupabaseConnectOrigin()).toBe('https://myproj.supabase.co');
    expect(buildContentSecurityPolicy({ isDev: false })).toContain(
      "connect-src 'self' https://myproj.supabase.co;"
    );

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://placeholder.supabase.co');
    expect(resolveSupabaseConnectOrigin()).toBe('https://*.supabase.co');

    const serialized = serializeJsonLd({
      name: '</script><img src=x>&\u2028\u2029',
    });
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u2028\\u2029');
  });
});
