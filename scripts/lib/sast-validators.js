/**
 * Pure Stateless SAST, Workflow, Supply-Chain & Header Security Validators
 *
 * Extracted from `scripts/verify-build.js` so every static AST/manifest/workflow/lockfile/SW
 * security rule can be verified deterministically with both positive and adversarial negative
 * fixtures inside Vitest without circular execution of the 7-Gateway runner.
 *
 * @module scripts/lib/sast-validators
 * @scope Strict 20-key barrel facade re-exporting stateless Babel AST header, CSP builder (`validateCspBuilderAst`), R2 SigV4 client (`validateR2ClientSecurityAst`), compiled Next routes manifest, npm lockfile/lifecycle/license SCA, GitHub Actions YAML security, Service Worker, env/privilege boundary, API route, redirect, public-domain filter, 4-layer Rule 9 auth-store/guest-wipe parity, circular `SECURITY.md` parity, dynamic legal/privacy/deletion disclosure parity, and live HTTP response validators from `scripts/lib/sast/{ast-utils,supply-chain-and-workflows,headers-csp-and-sw,runtime-boundaries,doc-and-legal-parity}.js`.
 * @invariant Enforce `REQUIRED_SECURITY_HEADERS` (`X-Frame-Options: DENY`, `nosniff`, `same-origin` COOP, conditional `!isDev` HSTS, CSP directives with `worker-src 'self' blob:`, zero production `'unsafe-inline'` in `script-src`, and non-inverted `isDev`-gated `'unsafe-eval'` across both `next.config.ts` and `src/lib/csp.ts` via `validateCspBuilderAst`), private Cloudflare R2 host allowlisting + `redirect: 'manual'` + `isGlobalFetchCall` + zero PG host fallback via `validateR2ClientSecurityAst`, immutable 40-char commit-SHA `uses:` pinning, read-only top-level permissions, `write-all` ban, full-span `${{ ... }}` untrusted context & comment-resilient `run:` scanning, per-job zero-checkout `gh` `--repo`/`GH_REPO` scoping, `!cancelled()` gating alongside `always()`, `refs/heads/master` cache-publish protection, `release.yml` verification vs. write-job isolation, and Dependabot `cooldown` enforcement (`validateGitHubWorkflowSecurity`), banned `BANNED_LIFECYCLE_HOOKS` (including `'dependencies'`), mandatory HTTPS/SHA-512 SRI for non-bundled lockfile entries, & `BANNED_PACKAGE_LICENSES` (`GPL`/`AGPL`), `validateLiveHttpSecurityResponse` runtime response & per-request CSP nonce contracts, `auditSecurityDocumentationParity` (`SECURITY.md` marker/ESLint-rule/SAST-export/RLS-count/rsync `expectedBytes` + `.sha256` feed-integrity checks), `auditLegalDocumentationParity` (`privacy/page.tsx`, `copyright/page.tsx`, and `AccountDeleteModal.tsx` sync/cookie/cache/TTL and PGLAF non-affiliation parity), and fail-closed Babel AST validation across `validateServiceWorkerSecurity` (`/auth/`, `/api/`, `/covers/`, `/og/` isolation), `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst` (per-method rate-limit checks, HOF/specifier exports, & control-flow-dominating `isAllowedR2EndpointUrl` guards), `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateProxyAndAuthHardeningAst` (rejecting hardcoded falsy `secure` attributes), and `validateRule9AuthStoreParityAst` (`deleteAccount()` RPC error capture, non-store cache resets, and device-local `clearGuestDeviceData()`) without executing external shells.
 * @rationale Isolating pure validators away from top-level CLI runners allows direct unit testing against intentionally vulnerable fixtures while keeping `Pass 0.75` and `Pass 7` fast and deterministic.
 * @adr ADR-073, ADR-080, ADR-081, ADR-082, ADR-084, ADR-089
 */

const {
  BANNED_LIFECYCLE_HOOKS,
  BANNED_PACKAGE_LICENSES,
  ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES,
  validatePackageLockAndLifecycle,
  validateGitHubWorkflowSecurity,
} = require('./sast/supply-chain-and-workflows');
const {
  REQUIRED_SECURITY_HEADERS,
  validateNextConfigSecurityHeadersAst,
  validateNextBuildHeaderManifest,
  validateCspBuilderAst,
  validateServiceWorkerSecurity,
  validateLiveHttpSecurityResponse,
} = require('./sast/headers-csp-and-sw');
const {
  validateEnvAndPrivilegeBoundariesAst,
  validateApiRoutesSecurityAst,
  validateRedirectRoutesAst,
  validatePublicDomainFilterAst,
  validateRule9AuthStoreParityAst,
  validateProxyAndAuthHardeningAst,
  validateR2ClientSecurityAst,
} = require('./sast/runtime-boundaries');
const {
  auditSecurityDocumentationParity,
  auditLegalDocumentationParity,
} = require('./sast/doc-and-legal-parity');

module.exports = {
  REQUIRED_SECURITY_HEADERS,
  BANNED_LIFECYCLE_HOOKS,
  BANNED_PACKAGE_LICENSES,
  ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES,
  validateNextConfigSecurityHeadersAst,
  validateNextBuildHeaderManifest,
  validatePackageLockAndLifecycle,
  validateGitHubWorkflowSecurity,
  validateServiceWorkerSecurity,
  validateEnvAndPrivilegeBoundariesAst,
  validateApiRoutesSecurityAst,
  validateRedirectRoutesAst,
  validatePublicDomainFilterAst,
  validateRule9AuthStoreParityAst,
  validateProxyAndAuthHardeningAst,
  validateCspBuilderAst,
  validateR2ClientSecurityAst,
  validateLiveHttpSecurityResponse,
  auditSecurityDocumentationParity,
  auditLegalDocumentationParity,
};
