# Pipeline & Quality Governance Guide — Bookarium

This document outlines the automated governance, security analysis, linting, testing, and release gates configured for Bookarium.

---

## 🟢 Node.js Engine & Runtime Prerequisites

Bookarium executes and compiles on Node.js with strict engine boundaries defined in `package.json`:

- **Node.js Runtime**: `>= 24.0.0` (Node 24 LTS recommended)
- **Package Manager**: npm `>= 10.0.0`
- **CI Environment**: Node.js 24 on Ubuntu Latest (`.github/workflows/ci.yml`)

---

## 🛡️ 7-Gateway Closed-Loop Quality Engine

The core verification workflow is executed deterministically via:
```bash
npm run verify
```

Every commit and pull request must pass all quality gateways with zero blockers:

| Pass | Gateway | Stage Name | Target & Tooling | Enforcement & Governance |
| :--- | :--- | :--- | :--- | :--- |
| **Pass 0.5** | Pre-Commit | Secret & Boundary Scanner | Secret regex, `.env.example`, & Babel AST boundary scan | Scans all repository files (including `.mts`/`.cts`/`.jsx` modules and committed `.husky/` hooks) for private keys, fine-grained PATs, Supabase `service_role` JWTs & `sb_secret_` keys, AI/cloud/npm/Vercel/Stripe tokens, webhooks, Unicode Trojan Source bidirectional/zero-width characters (`CVE-2021-42574`), tracked `.env*` leaks, AST-verified `.env.example` & client `SUPABASE_SERVICE_ROLE_KEY` boundaries across `src/`, `scripts/`, `public/sw.js`, and root JS/TS config files (`next.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `postcss.config.mjs`) (`validateEnvAndPrivilegeBoundariesAst` handling bracket/destructured/aliased `process.env`), `5 MB` workspace file size limits, and transitive client$\rightarrow$server AST graph isolation (`0 exposed secrets`). |
| **Pass 0.75** | Pre-Commit | 7-Pillar SAST, OWASP & AST Taint Suite | `npm audit`, `bookarium-security`, `sast-validators`, SQL RLS & AST auditors | Runs all 7 security pillars (lockfile SHA-512/HTTPS & license SCA, full-tree `npm audit --audit-level=high`, SHA-pinned workflow/Dependabot guards, API rate-limit/SSRF/R2 isolation, zero DOM XSS/ReDoS/`CWE-116` sinks, origin-locked redirects, MIT + `copyright=false`, 16-table RLS + `Rule 9` erasure parity, 7 OWASP headers & SW AST) plus the 9-rule `bookarium-security` AST taint engine. Full pillar specifications live in [`SECURITY.md`](../SECURITY.md#security-architecture--core-safeguards). |
| **Pass 1** | Compiler | TypeScript Engine Strict Verification | `tsc --noEmit` | Strict type safety across all components, stores, hooks, route handlers, and types (`0 compile errors`; explicit `any` forbidden across production/config code in Pass 6 ESLint). |
| **Pass 2** | Network | MSW Server & React Query Validation | Vitest + MSW v3 | Validates Mock Service Worker v3 network interception, error fallbacks, and TanStack React Query hooks. |
| **Pass 3** | Test Suite | Vitest Unit Suite & Coverage Floor | `vitest run --coverage` | Asserts all `456` unit/integration test suites pass with tiered `95/95/92/85` code coverage (`Lines >= 95%`, `Statements >= 95%`, `Functions >= 92%`, `Branches >= 85%`). |
| **Pass 4** | Living Docs | Living AST Documentation Sync | `docs:sync` toolchain | Programmatically recompiles `docs/ARCHITECTURE.md`, `docs/architecture/*.md`, `docs/CODEBASE_MAP.md`, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `docs/GITHUB_ACTIONS.md` (`<!-- BEGIN:workflows-matrix -->`, `<!-- BEGIN:actions-pins -->`), `CHANGELOG.md`, `ROADMAP.md`, `docs/GUTENBERG_PARSER.md`, `docs/SYSTEM_CONTRACTS.md`, `docs/contracts/*.md`, `docs/QUALITY_AUDIT_REPORT.md`, and `docs/quality-audit-results.json` (plus `README.md`, `package.json`, `package-lock.json`, `.github/workflows/release.yml`, and `.github/ISSUE_TEMPLATE/bug_report.yml` syncs) from AST with zero drift. |
| **Pass 5** | Governance & Parity | ADR, Schema, Graph, SemVer & Test Co-Location | Markdown/SQL/TS AST verification | Enforces 19-file governance presence, contiguous `ADR-001`..`ADR-NNN` Hub/slice/archive parity (active-only `@adr`), circular `SECURITY.md` & legal/erasure doc parity, `docs/GITHUB_ACTIONS.md` workflow/cron/SHA-pin parity, `package.json` script doc/`scriptMetaMap` parity, live V8 threshold parity, `0` broken Mermaid diagrams, bidirectional `docs/SYSTEM_CONTRACTS.md` <-> `docs/contracts/*.md` & `docs/ARCHITECTURE.md` <-> `docs/architecture/*.md` parity, 1:1 SQL↔TS table/column/RPC parity, `0` cycles/orphans/layer violations, 9-file SemVer parity, and 100% 1:1 co-located tests. See [`.agents/AGENTS.md`](../.agents/AGENTS.md) for full `Rule 1` / `Rule 8` details. |
| **Pass 6** | Quality Suite | Code Quality & Dead Code Audit | ESLint 10 (`--max-warnings 0`) & Knip | Zero ESLint warnings/errors (including the 9-rule `bookarium-security` plugin), zero unreferenced dead files/exports, and zero orphan dependencies. |
| **Pass 7** | Production Build | Next.js Production Build, Header Manifest & Live HTTP Probe | `next build --webpack` + `.next/routes-manifest.json` + `next start` probe | Optimized production Next.js bundle compilation within chunk budget, verified compiled security headers (`X-Frame-Options: DENY`, `object-src 'none'`, `frame-ancestors 'none'`), and loopback `127.0.0.1` HTTP runtime verification (`validateLiveHttpSecurityResponse`) of security headers, `403` Fetch Metadata anti-deeplink/cross-site rejections (`Sec-Fetch-Dest: document` & `Sec-Fetch-Site: cross-site`), `400` SSRF/param blocking, and origin-locked `/auth/callback` redirects. |

---

## 🛠️ Node.js CLI & Automation Commands

Bookarium provides a comprehensive suite of Node.js scripts in `scripts/` to automate catalog synchronization, multilingual translation clustering, living architecture compilation, and quality auditing:

| Command | Script File | Architectural Purpose |
| :--- | :--- | :--- |
| `npm run verify` / `verify:build` | [`scripts/verify-build.js`](../scripts/verify-build.js) | Full 7-Gateway Closed-Loop Quality Engine verification (`verify:build` runs identically on CI). |
| `npm run security:audit` | [`scripts/verify-build.js`](../scripts/verify-build.js) `--security-only` | Rapid standalone execution of Pass 0.5 (Secrets & Boundaries), Pass 0.75 (7-Pillar SAST, OWASP & 9-Rule AST Taint Suite), and Pass 5 (ADR, Schema & 1:1 Test Co-Location). |
| `npm run lint` / `audit:detailed` | [`scripts/eslint-rules/bookarium-security.js`](../scripts/eslint-rules/bookarium-security.js) | Executes ESLint 10 (`--max-warnings 0`) including the custom 9-rule `bookarium-security` AST & intra-procedural request-taint plugin (`audit:detailed` appends `knip`). |
| `npm test` / `test:coverage` | `vitest.config.mts` | Runs full 456-suite Vitest unit & integration suite with tiered V8 coverage (`Lines >= 95%`, `Statements >= 95%`, `Functions >= 92%`, `Branches >= 85%`). |
| `npm run test:changed` | `vitest related --run` | Runs only co-located Vitest suites impacted by current uncommitted changes for rapid local iteration. |
| `npm run docs:sync` | Living Docs Toolchain | Programmatically re-compiles `docs/ARCHITECTURE.md`, `docs/architecture/*.md`, `docs/CODEBASE_MAP.md`, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `docs/GITHUB_ACTIONS.md` (`<!-- BEGIN:workflows-matrix -->`, `<!-- BEGIN:actions-pins -->`), `CHANGELOG.md`, `ROADMAP.md`, `docs/GUTENBERG_PARSER.md`, `docs/SYSTEM_CONTRACTS.md`, `docs/contracts/*.md`, `docs/QUALITY_AUDIT_REPORT.md`, and `docs/quality-audit-results.json` (plus `README.md` diagrams/releases, `package.json`/`package-lock.json`/release-template versions, and guide threshold/engine tokens). Use `npm run docs:sync:fast` during rapid iteration to skip ESLint/Knip inside `generate-quality-report.js`. |
| `npm run matrix:generate` | [`scripts/generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js) | Analyzes Babel AST & YAML of `src/`, `scripts/`, and `.github/workflows/*.yml` via [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js) (delegating diagram & cross-doc compilation to `scripts/lib/architecture/{diagrams,doc-syncers}.js`) to compile the `docs/ARCHITECTURE.md` hub + `docs/architecture/*.md` subsystem specs (including layer-boundary rules), `docs/CODEBASE_MAP.md`, `README.md` diagrams, `SECURITY.md`, and `docs/GITHUB_ACTIONS.md` workflow/SHA-pin tables. |
| `npm run changelog:generate` | [`scripts/generate-changelog.js`](../scripts/generate-changelog.js) | Compiles `CHANGELOG.md` from `ACTIVE_RELEASES` plus archived `scripts/data/releases-archive.json` and synchronizes `package.json`, `package-lock.json`, `SECURITY.md`, `.github/workflows/release.yml`, `.github/ISSUE_TEMPLATE/bug_report.yml`, `docs/GITHUB_ACTIONS.md`, and the `README.md` Latest Release block. |
| `npm run docs:parser` | [`scripts/generate-parser-docs.js`](../scripts/generate-parser-docs.js) | Analyzes `src/lib/gutenberg/*.ts` AST and `GUTENBERG_PARSER_CONFIG` bounds to document reflow, passage scanning, and segmentation rules. |
| `npm run docs:contracts` | [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js) | Compiles `@scope`, `@invariant`, `@rationale`, `@adr` JSDoc contracts, AST blast radius, and priority contract queue into `docs/SYSTEM_CONTRACTS.md` hub + `6` modular `docs/contracts/*.md` slices across `src/`, `scripts/`, `next.config.ts`, and `public/sw.js`. |
| `npm run audit:quality` / `report` | [`scripts/generate-quality-report.js`](../scripts/generate-quality-report.js) | Generates `docs/QUALITY_AUDIT_REPORT.md` and `docs/quality-audit-results.json` (using AST test extraction from [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js)). |
| `npm run roadmap:generate` | [`scripts/generate-roadmap.js`](../scripts/generate-roadmap.js) | Generates living `ROADMAP.md` verifying features against source AST with 0% drift. |
| `npm run catalog:sync` | [`scripts/sync-gutenberg-catalog.js`](../scripts/sync-gutenberg-catalog.js) | Synchronizes Gutenberg catalog feeds via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, default `auto`, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic operand-guarded port-873 `rsync` failover (`::gutenberg-epub/feeds/` across `ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` via [`scripts/lib/gutenberg-rsync.js`](../scripts/lib/gutenberg-rsync.js), `--list-only` freshness ranking, `--progress` telemetry, `MAX_RDF_UNCOMPRESSED_BYTES = 6 GiB` / `MAX_RDF_LINE_BYTES = 2 MiB` + `tarProc.kill()`, strict integer `--limit=`/`--batch-size=`, and `< 64 KB/s` throttle failover) via `--cache-file` RAM diffs (`quote-diff.json`), preserves cached/live-DB `copyright: true` flags & defers unverified new entries under RDF outages, resolves `content_format` (`--formats`, `--auto-fallback`) and upserts new/changed `public.books` rows (patching post-R2 outcomes via `--reconcile-formats --require-checksum`), emits Markdown-escaped `$GITHUB_STEP_SUMMARY` reports, and chains R2, translation & quote steps in [`.github/workflows/catalog-sync.yml`](../.github/workflows/catalog-sync.yml) (details below). |
| `npm run r2:sync` | [`scripts/sync-r2-assets.js`](../scripts/sync-r2-assets.js) | Synchronizes missing `books/<id>.txt.gz`, fallback `books/<id>.epub` / `books/<id>.html.zip` (`<= 25 MiB` Pass 3 sub-chunked at `RICH_FALLBACK_BATCH_SIZE = 25`, gated alongside `.txt` probes on RDF `pg_formats` + `unrecoverableTexts` with `clearBookTextCooldowns()` and live `rsync --progress`/per-book logs), and `covers/<id>.jpg` into private Cloudflare R2 via shared [`scripts/lib/r2-sigv4.js`](../scripts/lib/r2-sigv4.js) `ListObjectsV2` + shared [`scripts/lib/gutenberg-rsync.js`](../scripts/lib/gutenberg-rsync.js) operand-guarded (`assertSafeRsyncOperand`, `--`, `['--', 'rsync', ...]`) multi-host `rsync --files-from` / Windows `wsl-rsync` (`ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` failover + `--list-only` freshness ranking under `--rsync-host=auto`, pre-read `stat.size` checks & exact per-pass `--max-size=` caps up to `MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB`, zero bulk HTTP scraping) and bounded concurrency `8` (`try ... finally` checkpointed cooldown state, partial-config fail-fast, `--format-report-out`, conditional `covers`/`book-content` purge tags), prunes copyrighted/withdrawn multi-extension keys, and logs `Bucket Coverage` (`Readable Catalog`), `Execution Telemetry` (`Catalog Metadata Cache`), & Markdown-escaped `Changed Volumes` (`Content (.txt.gz / Rich)`) tables to `$GITHUB_STEP_SUMMARY`. |
| `npm run r2:scan` | [`scripts/scan-r2-content.js`](../scripts/scan-r2-content.js) | Zero-dependency read-only Cloudflare R2 content integrity scanner using [`scripts/lib/r2-sigv4.js`](../scripts/lib/r2-sigv4.js) to search stored `books/<id>.txt.gz` objects for configurable terms (`asiafilm` default) via ReDoS-safe `indexOf` with `--dry-run` `0`-Class-B inventory checks and Markdown-escaped `$GITHUB_STEP_SUMMARY` reports. |
| `npm run catalog:ingest` | [`scripts/ingest-catalog.js`](../scripts/ingest-catalog.js) | Generates idempotent curated classics SQL starter metadata (`supabase/seed_books.sql`) from `CURATED_CLASSICS` (legacy `--with-content` PG HTTP scraping deprecated in favor of R2 + `npm run r2:sync`). |
| `npm run translations:sync` | [`scripts/ingest-translations.js`](../scripts/ingest-translations.js) | Queries Wikidata SPARQL (`45,000ms` socket timeout with local snapshot fallback) for multilingual FRBR work clusters and populates `public.book_translations` via default fail-closed retry-hardened FK checks (`throwOnError !== false`), strict `--limit=`/`--output=` validation, Markdown-escaped summaries, and bisected upsert batches. |
| `npm run quotes:sync` | [`scripts/sync-featured-quotes.js`](../scripts/sync-featured-quotes.js) | Maintains the Two-Tier Bounded Quote Pool (`Top Popular + Rolling Recent`) in `public.books.quotes` strictly from private R2 `books/<id>.txt.gz` (`0s` external mirror delay, non-sentinel `r2-miss` skipping), with `--diff-file` or partial-index pruning, `shouldFailFeaturedQuotesRun` infra failure gating, and `$GITHUB_STEP_SUMMARY` telemetry (details below). |
| `node scripts/purge-vercel-cache.js` | [`scripts/purge-vercel-cache.js`](../scripts/purge-vercel-cache.js) | Invalidates Vercel Edge `Vercel-Cache-Tag` caches (`catalog`, `quotes`, `translations`, `covers`, `book-content`) after live ingestion/R2 runs or manually via [`cache-purge.yml`](../.github/workflows/cache-purge.yml) (`exit 0` skip when `VERCEL_*` secrets are unset). |
| `npm run gate:approve` | [`scripts/approval-gate.js`](../scripts/approval-gate.js) | Pre-commit mutation gate verifying `.agents/hooks.json` stage arrays against `package.json` scripts and static `.husky/pre-commit` integrity via `validatePreCommitHookContent` (blocking comment masking, `||`/`exit 0`/`set +e`, and unanchored bypasses). |
| `npm run plan:impact` | [`scripts/plan-impact.js`](../scripts/plan-impact.js) | Read-only planning and post-execution impact analyzer mapping target paths or live `git` diffs to `T1`–`T6` triggers, Stage `4a`/`4c` hits, `CODEBASE_MAP.md` subsystems/diagrams, `@adr` contracts, and 1:1 co-located tests. |
| `node scripts/generate-pwa-icons.js` | [`scripts/generate-pwa-icons.js`](../scripts/generate-pwa-icons.js) | Compiles standards-compliant 32-bit RGBA multi-resolution `.ico` and vector squircle PWA icons. |
| `npm run dev:open` | [`scripts/open-browser.js`](../scripts/open-browser.js) | Spawns local development server and automatically opens the browser at `http://localhost:3000`. |

> 📖 **Comprehensive Module Graph, Hosting Tiers & Actions Operator Runbook**: For complete topological dependency graphs, Node.js package breakdowns, and database entity schemas, see [**`docs/ARCHITECTURE.md`**](ARCHITECTURE.md). For full triggers, secrets, `workflow_dispatch` inputs, SHA pins, and local CLI commands across all 11 GitHub Actions workflows, see [**`docs/GITHUB_ACTIONS.md`**](GITHUB_ACTIONS.md). For Mode `0`–`2` hosting profiles, approximate Free vs. Paid provider quotas, and hard platform coding guardrails, see [**`docs/INFRASTRUCTURE.md`**](INFRASTRUCTURE.md).

---

## 📦 Autonomous Ingestion Pipelines & Telemetry Reference

Bookarium maintains its 78,000+ volume catalog, private Cloudflare R2 asset bucket, multilingual FRBR translation clusters, and Two-Tier literary quote pool through a unified Sunday GitHub Actions pipeline and six non-Sunday workflows (`catalog-tag-sync.yml` plus five on-demand manual utility workflows; full inputs, secrets, and operator steps documented in [**`docs/GITHUB_ACTIONS.md`**](GITHUB_ACTIONS.md)):

1. **Unified Sunday Ingestion Pipeline ([`.github/workflows/catalog-sync.yml`](../.github/workflows/catalog-sync.yml), `cron: '17 2 * * 0'` + `workflow_dispatch`)**:
   - **Step 1 — Catalog Sync (`scripts/sync-gutenberg-catalog.js`)**: Downloads the permanent **`catalog-cache` GitHub Release snapshot** (`gutenberg-catalog-cache.json.gz` + companion `.sha256` sidecar verified via `crypto.timingSafeEqual`), acquires `rdf-files.tar.bz2` (`~121 MB` for live 30-day `download_count`, RDF `<pgterms:file>` `pg_formats`, and `<dcterms:rights>` copyright flags within `MAX_RDF_UNCOMPRESSED_BYTES = 6 GiB` / `MAX_RDF_LINE_BYTES = 2 MiB` + `tarProc.kill()` bounds unless `--no-rdf` or `--limit` is passed) and `pg_catalog.csv.gz` (`~5.3 MB`) via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, default `auto`, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic failover to operand-guarded port-873 `rsync` (`::gutenberg-epub/feeds/` across `ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` via `scripts/lib/gutenberg-rsync.js` and `--rsync-host=auto|aleph|ibiblio`, `30s` CI progress heartbeats), runs ~1s `--list-only --no-motd` freshness probing (`rankFeedHostsByFreshness`) with `ftp.ibiblio.org` tie-break priority, routes live progress speed/ETA telemetry into `scripts/lib/cli-progress.js`, enforces `< 64 KB/s` sustained throttle failover past `45s` warmup, exact `expectedBytes` truncation checks, HTML leading-byte rejection, fail-closed non-zero `tar`/`rsync` exit handling, and unified `H2` wire `SHA-256` + PD `Catalog Format Breakdown` + withdrawn/duration logging to `$GITHUB_STEP_SUMMARY`, preserves cached/DB `copyright: true` flags and defers unverified new volumes under RDF outages (`reconcileBatchWithoutRdfRights`), resolves `content_format` (`--formats`, `--auto-fallback`) while diffing all 78,000+ books and withdrawn IDs 100% in RAM (`~39 MB/week` Supabase read egress saved), upserts only new/changed rows into `public.books`, syncs pre-aggregated `public.catalog_taxonomies` counts (via 2-pass `buildCatalogTaxonomyRows` storing bounded nullable `stats JSONB` strictly for winning top-500 authors with `stats: null` for `category`/`reading_list`, skipping stale pruning on partial runs), and writes `quote-diff.json` (`--diff-output=quote-diff.json`). *(After Step 2 `r2_sync` finishes, `--reconcile-formats=r2-format-report.json --require-checksum` updates `public.books.content_format` + `gutenberg-catalog-cache.json.gz`, appends `## 🔄 Post-R2 Format Reconciliation` with final patched snapshot `SHA-256`, and hands off `refs/heads/master`-gated `>= 50,000`-row artifacts to the secret-free `publish-cache` job [`permissions: contents: write`] to publish `catalog-cache`.)*
   - **Step 2 — Cloudflare R2 Delta Asset Sync (`scripts/sync-r2-assets.js --source=rsync --rsync-host=auto --max-minutes=25 --format-report-out=r2-format-report.json`, skipped gracefully only if all 4 `R2_*` secrets are unset; fault-isolated via `continue-on-error: true`)**: Lists R2 `books/` & `covers/` objects via paginated `ListObjectsV2` (~157 calls), compares against local `gutenberg-catalog-cache.json.gz`, promotes strictly newer mirrors under `--rsync-host=auto` via `--list-only` freshness checks (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`), honors `90-day` TTL cooldowns in `_meta/r2-sync-state.json.gz` (gating both `.txt` probes and Pass 3 `.epub`/`.html.zip` rich fallback on RDF `pg_formats` + `unrecoverableTexts`, clearing stale keys via `clearBookTextCooldowns()` on upload, and protecting state against HTTP/corrupt read wipes, concurrent races via union merge, and mid-run crashes via `try ... finally`), deletes copyrighted/withdrawn/superseded multi-extension keys (`DeleteObject`), skips empty Pass 1 manifests, prioritizes 27 classics then `download_count DESC`, enforces pre-read `stat.size` checks (`readVerifiedLocalBatchFile`) + exact per-pass `--max-size=` caps (`MAX_R2_COVER_BYTES`, `MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB`, `MAX_R2_ARCHIVE_BYTES`), transfers missing `.txt.gz`/`.jpg` deltas and `RICH_FALLBACK_BATCH_SIZE = 25`-chunked Pass 3 `.epub`/`.html.zip` archives (`<= 25 MiB`, `PK` magic-byte verified) with live `rsync --progress` heartbeats and per-book stdout status logs via operand-guarded multi-host `ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` targeted `rsync --files-from` + `DEFAULT_R2_PUT_CONCURRENCY = 8` uploads, and writes conditional `--purge-tags-file=r2-purge-tags.txt` on deletes/`--force` overwrites plus `r2-format-report.json` for `--reconcile-formats`.
   - **Step 3 — Relational Translations Sync (`scripts/ingest-translations.js`, fault-isolated via `continue-on-error: true`)**: Queries Wikidata SPARQL (`wdt:P2034`, `45,000ms` socket timeout) with local snapshot fallback, runs default fail-closed retry-hardened FK pre-checks (`filterValidCatalogBookIds`) + bisected `upsertTranslationBatchesWithRetry` batches into `public.book_translations`, and writes Markdown-escaped `## 🌐 Relational Translations Sync — Run Report` to `$GITHUB_STEP_SUMMARY`.
   - **Step 4 — Featured Quotes Delta Sync (`scripts/sync-featured-quotes.js --source=r2 --diff-file=quote-diff.json`, skipped `exit 0` at the workflow step level in `catalog-sync.yml` when all 4 `R2_*` secrets are unset — standalone `npm run quotes:sync` requires `R2_*`; fault-isolated via `continue-on-error: true`)**: Consumes `quote-diff.json`, reads `books/<id>.txt.gz` strictly from private R2 (`0s` external mirror delay, recording uncached volumes as non-sentinel `r2-miss` skips), scans all quoted rows via partial index `idx_books_with_quotes_popular` (`fetchAllQuotedBookIds` + `resolveBookMetadataByIds`), ingests newly promoted `Top 500 Popular + Rolling 64 Most Recent` volumes, applies Option-A `1-for-1` out-of-window pruning (`--max-prune`, default `2000`), and gates infra outages via `shouldFailFeaturedQuotesRun`.
   - **Step 5 — Vercel Edge Cache Tag Purge (`scripts/purge-vercel-cache.js --tags=catalog,quotes,translations[,r2-tags]`) & Outcome Verification**: Executes via `if: always() && !cancelled()` whenever `dry_run != 'true'` and catalog/translations/quotes succeeded using optional `VERCEL_*` secrets (`exit 0` skip when unconfigured), followed by `Verify Downstream Step Outcomes` so any retried downstream failure still flags the workflow run.
2. **Automated `catalog-cache` Tag Sync & Manual Utility Workflows ([`catalog-tag-sync.yml`](../.github/workflows/catalog-tag-sync.yml), [`r2-sync.yml`](../.github/workflows/r2-sync.yml), [`r2-content-scan.yml`](../.github/workflows/r2-content-scan.yml), [`translations-sync.yml`](../.github/workflows/translations-sync.yml), [`quotes-sync.yml`](../.github/workflows/quotes-sync.yml) & [`cache-purge.yml`](../.github/workflows/cache-purge.yml))**:
   - [`catalog-tag-sync.yml`](../.github/workflows/catalog-tag-sync.yml) (`push` to `master` + `workflow_dispatch`, zero `npm ci`, top-level `contents: read` with `contents: write` scoped strictly to `sync_tag`) advances `refs/tags/catalog-cache` in place without disturbing `gutenberg-catalog-cache.json.gz`/`.sha256` snapshots, keeping `catalog-cache` GitHub Release `Source code (zip)`/`(tar.gz)` synced with `master`. *(Similarly, [`release.yml`](../.github/workflows/release.yml) splits read-only `verify` (`npm run verify`) from zero-checkout `contents: write` `publish` with `sha256sum -c` verification.)*
   - [`r2-sync.yml`](../.github/workflows/r2-sync.yml) (`workflow_dispatch`, `90m` timeout / `max-minutes=75`) supports bulk initial R2 seeding (`--catalog-source=auto|snapshot|supabase`) and targeted `--ids` repairs strictly via selectable `workflow_dispatch` `source` choices (`rsync`, `auto`; local Windows CLI additionally supports `--source=wsl-rsync`) and `rsync_host` (`auto` with `--list-only` freshness ranking across `ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org`, `ibiblio`, or `aleph`), `pg_formats`-gated `.txt` + `RICH_FALLBACK_BATCH_SIZE = 25`-chunked Pass 3 `.epub`/`.html.zip` transfers with live `--progress`/per-book logs, conditionally invoking `purge-vercel-cache.js` only when `r2-purge-tags.txt` is non-empty (deletions or `--force` overwrites).
   - [`r2-content-scan.yml`](../.github/workflows/r2-content-scan.yml) (`workflow_dispatch`, zero `npm ci`, `60m` timeout) scans stored `books/<id>.txt.gz` objects via `scripts/scan-r2-content.js` for unwanted or injected terms (`asiafilm` default) using parallel `GetObject` streams (`$0` R2 egress, `< 0.8%` free Class B quota on 78k objects, or `0` Class B ops under `dry_run: true`), emits throttled TTY/CI discovery & scan progress heartbeats plus live `[MATCH]` / capped read-error alerts via [`scripts/lib/cli-progress.js`](../scripts/lib/cli-progress.js) (quiet under `--json`), and prints matching Book IDs to `$GITHUB_STEP_SUMMARY`.
   - Both `translations-sync.yml` and `quotes-sync.yml` purge their respective Vercel Edge cache tags (`--tags=translations` and `--tags=quotes`) upon live completion (`dry_run != 'true'`), and `quotes-sync.yml` extracts quotes strictly from private Cloudflare R2 `books/<id>.txt.gz`.
   - [`cache-purge.yml`](../.github/workflows/cache-purge.yml) (`Manual Cache Purge`) provides a zero-`npm ci` standalone workflow to selectively purge `purge_catalog` (`catalog`), `purge_quotes` (`quotes`), `purge_translations` (`translations`), `purge_covers` (`covers`), and/or `purge_book_content` (`book-content`)—all unchecked by default with a fail-fast guard requiring at least one checkbox selected—across `target` (`production` / `preview`) with optional `dry_run` preview.
3. **Pre-Batch Telemetry Banners & GitHub Step Summary Run Reports**:
   - All five Sunday pipeline scripts (`sync-gutenberg-catalog.js`, `sync-r2-assets.js`, `ingest-translations.js`, `sync-featured-quotes.js`, `purge-vercel-cache.js`) publish aligned `H2` (`##`) Markdown run reports to `$GITHUB_STEP_SUMMARY` (`Catalog Sync Integrity`, `Post-R2 Format Reconciliation` with final patched snapshot `SHA-256`, `R2 Delta Asset Sync`, `Relational Translations Sync`, `Featured Quotes Sync`, and `Vercel Edge Cache Purge`); before R2 transfers begin, `sync-r2-assets.js` prints `📊 Cloudflare R2 Inventory Status` (`Active PD Books`, `Texts/Readable/Covers Cached`, `Cleanup Candidates`, and `This Batch Queued` format breakdown) and publishes **Bucket Coverage** (`Books (.txt.gz)`, `Rich Editions`, `Readable Catalog (.txt.gz + Rich)`, `Covers`), **Execution Telemetry** (`Catalog Metadata Cache`, `Active Formats`, `rsync Host Order / Used`, `No Readable Format in PG RDF`), and bounded **Changed Volumes** (`Content (.txt.gz / Rich)` column, strictly updated/pruned/failed rows capped at `50` preview rows past `100` changes) to `$GITHUB_STEP_SUMMARY`.
   - Before R2 quote extraction begins, `sync-featured-quotes.js` logs a pre-batch pool telemetry banner:
     ```text
     📊 Two-Tier Pool Status (Pre-Batch):
       • Top Popular:    125/500 ingested (375 remaining · 25.0%)
       • Rolling Recent:  64/64 ingested (0 remaining · 100.0%)
       • This Batch:     50 candidate(s) (50 Top · 0 Recent)
       • Note: Rolling Recent pool is fully ingested (100%); batch slots backfilled by Top Popular.
     ```
   - Every ingesting run (and every manual `--ids` run) publishes a Markdown **Run Report** to console (`• Purge Status:` / `• Out-of-Window:`) and `$GITHUB_STEP_SUMMARY` detailing tier progress (`Top Popular`, `Rolling Recent`, `Out-of-Window (Pruned)`, `Total`) and a per-book **Books Processed** ledger (`Tier`, `Source`, `Outcome` including `🧹 Pruned`, and `Quotes` before $\rightarrow$ after count).

---

## 🚀 CI/CD Workflow

The GitHub Actions CI pipeline in `.github/workflows/ci.yml` runs on every push and pull request against `main`, `master`, and `dev`:

<!-- BEGIN:ci-workflow-steps -->
```yaml
steps:
  - name: Checkout Repository
    uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
    with:
      persist-credentials: false

  - name: Setup Node.js
    uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
    with:
      node-version: 24
      cache: 'npm'

  - name: Install Dependencies
    run: npm ci --ignore-scripts

  - name: Run 7-Gateway Quality Engine
    run: npm run verify:build

  - name: Enforce Deterministic Living Documentation Sync (Zero Unsynced PR Drift)
    run: |
      set -euo pipefail
      git diff --exit-code -- \
        docs/ARCHITECTURE.md \
        docs/architecture/ \
        docs/CODEBASE_MAP.md \
        docs/GUTENBERG_PARSER.md \
        docs/SYSTEM_CONTRACTS.md \
        docs/contracts/ \
        docs/GITHUB_ACTIONS.md \
        docs/PIPELINE_GUIDE.md \
        CHANGELOG.md \
        ROADMAP.md \
        package.json \
        package-lock.json \
        SECURITY.md \
        .github/workflows/release.yml \
        .github/ISSUE_TEMPLATE/bug_report.yml
      git diff --exit-code -I '^\[!\[Code Coverage\]' -- README.md
```
<!-- END:ci-workflow-steps -->

> ⚡ **Complete Workflows Catalog**: See [**`docs/GITHUB_ACTIONS.md`**](GITHUB_ACTIONS.md) for all **11** workflows (`catalog-sync.yml`, `catalog-tag-sync.yml`, `r2-sync.yml`, `r2-content-scan.yml`, `quotes-sync.yml`, `translations-sync.yml`, `cache-purge.yml`, `ci.yml`, `codeql.yml`, `dependency-review.yml`, `release.yml`), [`.github/dependabot.yml`](../.github/dependabot.yml), secret setup checklists, and local CLI parity commands.
