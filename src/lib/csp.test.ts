import { describe, it, expect } from 'vitest';
import {
  buildContentSecurityPolicy,
  CSP_NONCE_HEADER,
  generateCspNonce,
  shouldAttachDocumentCspNonce,
} from './csp';

describe('src/lib/csp', () => {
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

  it('builds strict production CSP with per-request nonce, strict-dynamic, worker-src, and zero unsafe-inline/eval in script-src', () => {
    const nonce = 'MTIzNDU2Nzg5MDEyMzQ1Ng==';
    const prodCsp = buildContentSecurityPolicy({ isDev: false, nonce });

    expect(prodCsp).toContain("default-src 'self';");
    expect(prodCsp).toContain(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com;`
    );
    expect(prodCsp).toContain("style-src 'self' 'unsafe-inline';");
    expect(prodCsp).toContain("worker-src 'self' blob:;");
    expect(prodCsp).toContain("connect-src 'self' https://*.supabase.co;");
    expect(prodCsp).toContain("frame-src 'self' https://challenges.cloudflare.com;");
    expect(prodCsp).toContain("object-src 'none';");
    expect(prodCsp).toContain("frame-ancestors 'none';");
    expect(prodCsp).toContain("form-action 'self';");
    expect(prodCsp).toContain("base-uri 'self';");
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).not.toContain('http://localhost:*');
  });

  it('gates unsafe-eval and loopback connect-src strictly to development and ignores malformed nonces', () => {
    const devCsp = buildContentSecurityPolicy({ isDev: true, nonce: 'bad;nonce' });
    expect(devCsp).toContain("script-src 'self' 'unsafe-eval' https://challenges.cloudflare.com;");
    expect(devCsp).not.toContain("'nonce-");
    expect(devCsp).not.toContain("'strict-dynamic'");
    expect(devCsp).toContain('ws: wss: http://localhost:* http://127.0.0.1:*');

    const fallbackProdCsp = buildContentSecurityPolicy({ isDev: false });
    expect(fallbackProdCsp).toContain("script-src 'self' https://challenges.cloudflare.com;");
    expect(fallbackProdCsp).not.toContain("'nonce-");
    expect(fallbackProdCsp).not.toContain("'unsafe-eval'");
  });
});
