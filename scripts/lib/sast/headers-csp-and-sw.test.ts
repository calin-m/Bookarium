// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const headersMod = require('./headers-csp-and-sw.js');

describe('scripts/lib/sast/headers-csp-and-sw', () => {
  it('exposes all 7 required OWASP headers and rejects unsafe CSP / SW patterns', () => {
    expect(headersMod.REQUIRED_SECURITY_HEADERS.length).toBeGreaterThanOrEqual(7);

    const badConfigViolations = headersMod.validateNextConfigSecurityHeadersAst(
      `const nextConfig = { async headers() { return [{ source: '/(.*)', headers: [{ key: 'Content-Security-Policy', value: "script-src 'self' 'unsafe-eval' 'unsafe-inline'" }] }]; } }; export default nextConfig;`
    );
    expect(badConfigViolations.length).toBeGreaterThan(0);

    const badCsp = headersMod.validateCspBuilderAst(
      `export function buildDynamicCsp() { return "default-src 'self'; script-src 'self' 'unsafe-inline'"; }`
    );
    expect(badCsp.length).toBeGreaterThan(0);

    const badSw = headersMod.validateServiceWorkerSecurity(
      `self.addEventListener('fetch', (e) => { e.respondWith(caches.match(e.request)); });`
    );
    expect(badSw.length).toBeGreaterThan(0);
  });

  it('validates live HTTP security probe snapshots and handles missing manifest cleanly', () => {
    const violations = headersMod.validateLiveHttpSecurityResponse(
      { path: '/catalog', expectCspNonce: true, expectNoStoreCache: true },
      { status: 200, headers: {}, body: '<html></html>' }
    );
    expect(violations.length).toBeGreaterThan(0);

    const missingManifest = headersMod.validateNextBuildHeaderManifest(
      'nonexistent-routes-manifest.json'
    );
    expect(Array.isArray(missingManifest)).toBe(true);
  });
});
