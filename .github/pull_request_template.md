## 📌 Pull Request Overview

### Related Issue
<!-- e.g. Closes #20, Fixes #12, or N/A -->
Closes #

### [PHASE]
<!-- e.g. Milestone 11: Literary Compendium & Reference Atlas (v2.9.x), Horizon: Next, or Descriptive Tactical Scope -->

### [WHY]
<!-- What problem does this change solve? Why is this modification necessary? -->

### [WHAT]
<!-- Group modifications by domain with affected file paths and indented sub-bullets -->
- Domain Group (`file1.ts`, `file2.ts`):
  - Specific change
- Co-Located Tests & Living Governance Docs (`file1.test.ts`, `docs/*`):
  - Test and doc updates via `npm run docs:sync`

---

## 🛡️ 7-Gateway Quality Checklist

Please ensure all checks below are verified prior to requesting review:

- [ ] **Pass 0.5 (Secret, File/Path, Env & Client-Server Graph Scanner)**: Zero API keys, service-role JWTs, credentials, forbidden `.env*`/binary files, undocumented `NEXT_PUBLIC_*` vars, or transitive client→server imports.
- [ ] **Pass 0.75 (7-Pillar SAST, Lockfile/License SCA, Workflow & 9-Rule AST Taint Suite)**: `npm run security:audit` passes with single-pass blocking full-tree `npm audit --json` (`0` high/critical production & devDependency CVEs), valid `package-lock.json` SHA-512 SRI hashes & offline `GPL`/`AGPL` copyleft ban (`BANNED_PACKAGE_LICENSES`), `scripts/eslint-rules/bookarium-security.js` (`9`-rule AST taint across `src/`, `scripts/**/*.{js,cjs}`, `public/sw.js`, and root JS/TS configs — DOM XSS, `CLI process.argv`, non-`false` `shell:`), `scripts/lib/sast-validators.js` (rate-limited API routes, redirect sanitization, Dependabot `cooldown` & SHA-pinned workflow hygiene, Rule 9 erasure AST parity, OWASP/CSP/SW checks), and `scripts/lib/verify/sql-security-validator.js` (idempotent 16-table PostgreSQL RLS with `SET search_path = ''` & `REVOKE EXECUTE`).
- [ ] **Pass 1 (Type Safety)**: `npm run typecheck` passes with zero errors (`next typegen && tsc --noEmit`; explicit `any` blocked by Pass 6 ESLint).
- [ ] **Pass 2 (Vitest MSW Server & React Query Validation)**: Zero-spawn check from Pass 3 `coverage/test-results.json` confirms all `src/hooks/queries`, `src/app/api`, `src/app/auth/callback`, `src/app/covers`, & `src/app/og` MSW v3 suites executed and passed.
- [ ] **Pass 3 (Vitest Unit Suite & Tiered V8 Coverage)**:
  - [ ] Every modified/created component, hook, store, App Router module (`src/app/**`), proxy (`src/proxy.ts`), server instrumentation (`src/instrumentation.ts`), utility, config, worker, or testable script (`scripts/**/*.js` outside `STANDALONE_RUNNER_SCRIPTS`) has an adjacent 1:1 co-located `*.test.ts` or `*.test.tsx`.
  - [ ] Tests verify authentic user journeys via `@testing-library/react` and MSW v3 (anti-tautology protocol; zero synthetic or `.only` tests).
  - [ ] Coverage meets tiered V8 thresholds (`Lines >= 95%`, `Statements >= 95%`, `Functions >= 92%`, `Branches >= 85%`).
- [ ] **Pass 4 (Living Documentation Sync & `UNRELEASED` Buffer)**: Ran `npm run docs:sync` (or `npm run docs:sync:fast` during rapid iteration) to synchronize `docs/ARCHITECTURE.md`, `docs/architecture/*.md`, `docs/CODEBASE_MAP.md`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`, `docs/GUTENBERG_PARSER.md`, `docs/SYSTEM_CONTRACTS.md`, `docs/contracts/*.md`, `docs/QUALITY_AUDIT_REPORT.md`, `docs/quality-audit-results.json`, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `CHANGELOG.md` (accumulating routine PRs in `UNRELEASED` inside `scripts/generate-changelog.js`; SemVer cuts via `npm run release:cut`), `ROADMAP.md`, `README.md`, `package.json`, and `package-lock.json`.
- [ ] **Pass 5 (ADR Ledger, 19-Doc Checklist, Circular Security/Legal Parity & 1:1 SQL↔TS Schema Parity)**: Sequential ADRs across `docs/DECISIONS.md` Active/Archive Hub + `docs/decisions/*.md` & `docs/decisions/archive/*.md` (active-only `@adr`, Hub parity & `ADR-093+` hygiene bounds), bidirectional `docs/ARCHITECTURE.md` ↔ `docs/architecture/*.md` and `docs/SYSTEM_CONTRACTS.md` ↔ `docs/contracts/*.md` parity, circular symbol/table parity in `SECURITY.md` (`auditSecurityDocumentationParity`), `auditLegalDocumentationParity` (`/privacy`, `/terms`, `/copyright`, `AccountDeleteModal.tsx`), `public/sw.js` `CACHE_NAME` parity (`bookarium-app-shell-v12`), `11`-workflow/cron/SHA-pin parity, `package.json` script doc/`scriptMetaMap` parity, 1:1 `supabase/schema.sql` ↔ `src/types/database.types.ts` table/column/`Functions` RPC parity, 0 circular/orphan modules, 100% co-located tests, and `.husky/pre-commit` static hook verification (`npm run gate:approve`).
- [ ] **Pass 6 (ESLint AST Security, Explicit-Any Ban & Knip Dead Code Hygiene)**: `npm run lint` (`0` errors, `0` warnings across all 9 `bookarium-security` AST rules and `@typescript-eslint/no-explicit-any` outside tests/mocks) and `npx knip` (`0` unused files, exports, or dependencies).
- [ ] **Pass 7 (Production Build, Routes-Manifest Headers & Live HTTP Probe)**: `npm run verify` (running `next build --webpack`) compiles cleanly within budget with `.next/routes-manifest.json` security header parity and live `127.0.0.1` `next start` checks covering `(app)` per-request CSP nonce rotation vs. `11`-prefix `(public)` static/ISR CSP, `403` Fetch Metadata anti-deeplink/cross-site blocks, `/auth/verify` `no-store` + `Referrer-Policy: origin`, `400` SSRF, origin-locked `/auth/callback`, and scoped `Accept: text/markdown` negotiation on `/` & `404`.
- [ ] **Public Domain, Cloudflare R2 & Feed Integrity**: All remote queries enforce `copyright=false`, runtime `/api/books/content` (plain-text & `.epub`/`.html.zip` rich fallback archives) and `/covers/[file]` serve exclusively from private Cloudflare R2 (`0` runtime Project Gutenberg fallback), weekly 2-file catalog feeds use official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary with port-873 `rsync` failover, and bulk R2 book/cover transfers strictly use `rsync` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`) without PG HTTP scraping.
- [ ] **Database Schema Rollout & 4-Layer Erasure Parity (`Rule 9`, if applicable)**: Verified idempotent `supabase/schema.sql` ↔ `src/types/database.types.ts` parity across all 16 RLS tables, included copy-paste SQL hand-off labeled **`[RUN BEFORE PUSH]`**, **`[RUN AFTER PUSH]`**, or **`[SAFE BEFORE OR AFTER PUSH]`** in this PR description, and preserved 4-layer deletion & guest-wipe parity (`/privacy` + `AccountDeleteModal.tsx`).

---

## 📸 Visual Diffs & Screenshots (If UI Modified)
<!-- Attach before/after screenshots, GIFs, or mobile responsive recordings -->

---

## 🧪 Local Verification Command
```bash
npm run verify
```
