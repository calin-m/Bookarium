// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const runtime = require('./runtime-boundaries.js');

describe('scripts/lib/sast/runtime-boundaries', () => {
  it('detects unsafe env, API route, redirect, public-domain, Rule 9, proxy, and R2 patterns', () => {
    const envViolations = runtime.validateEnvAndPrivilegeBoundariesAst(
      `export const leaked = process.env.SUPABASE_SERVICE_ROLE_KEY;`,
      { filePath: 'src/lib/leak.ts', isClientTree: true }
    );
    expect(envViolations.length).toBeGreaterThan(0);

    const apiViolations = runtime.validateApiRoutesSecurityAst(
      `export async function GET(req: Request) { return fetch(new URL(req.url).searchParams.get('u')!); }`,
      'src/app/api/demo/route.ts'
    );
    expect(apiViolations.length).toBeGreaterThan(0);

    const redirectViolations = runtime.validateRedirectRoutesAst(
      `export function go(req: Request) { return NextResponse.redirect(new URL(req.url).searchParams.get('next')!); }`,
      'src/app/auth/callback/route.ts'
    );
    expect(redirectViolations.length).toBeGreaterThan(0);

    const pdViolations = runtime.validatePublicDomainFilterAst(
      `export function useBooks() { return fetch('/api/books'); }`
    );
    expect(pdViolations.length).toBeGreaterThan(0);

    const rule9Violations = runtime.validateRule9AuthStoreParityAst(
      `export const useAuthStore = () => ({ deleteAccount: async () => {} });`,
      { userScopedTables: ['user_favorites'], enforceFailClosedDelete: true }
    );
    expect(rule9Violations.length).toBeGreaterThan(0);

    const proxyViolations = runtime.validateProxyAndAuthHardeningAst({
      proxyCode: `export function proxy() {}`,
    });
    expect(proxyViolations.length).toBeGreaterThan(0);

    const r2Violations = runtime.validateR2ClientSecurityAst(
      `export async function getObj(url: string) { return fetch(url); }`
    );
    expect(r2Violations.length).toBeGreaterThan(0);

    // Verify TRUSTED_PROXY_HOPS gating and T1/A1/A2 anonymous proxy checks
    const countryViolations = runtime.validateProxyAndAuthHardeningAst({
      countryResolverCode: `export function f(h: Headers) { return h.get('cf-ipcountry') && process.env.VERCEL && process.env.TRUST_CLOUDFLARE_HEADERS; }`,
    });
    expect(countryViolations.some((v: string) => /T1, A1, A2/.test(v))).toBe(true);

    const apiOriginViolations = runtime.validateProxyAndAuthHardeningAst({
      apiUtilsCode: `export function g(h: Headers) { return h.get('x-forwarded-host'); }`,
    });
    expect(apiOriginViolations.some((v: string) => /TRUSTED_PROXY_HOPS/.test(v))).toBe(true);
  });
});
