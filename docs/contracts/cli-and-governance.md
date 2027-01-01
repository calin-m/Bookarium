# System Contracts — CLI Ingestion Pipelines & Security Governance

[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)

> **Auto-Generated Contract Slice**: Compiled by [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js) (`npm run docs:contracts` / `npm run docs:sync`). Gutenberg/R2/Wikidata/Quote CLI scripts, custom ESLint security rules, stateless SAST validators, and AST parsers.

### Layer: CLI Pipelines & Governance (55 Contracted)

#### [`scripts/approval-gate.js`](../../scripts/approval-gate.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Governance pre-commit & optional pre-push gate validating `.agents/hooks.json` schema completeness (`preCommit`, `postBuild`, and optional `prePush`), npm script bindings against `package.json`, and static `.husky/pre-commit` (plus optional `.husky/pre-push`) hook integrity.
- **Behavioral Invariants (`@invariant`)**:
  - Require non-empty `preCommit` and `postBuild` arrays inside `.agents/hooks.json` (plus optional `prePush` array allowing `[]` while validating every configured entry), fail closed (`exit 1`) on any command outside `/^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i` or any `npm run <script>` entry absent from `package.json`, and fail closed via `validatePreCommitHookContent` (and `validatePrePushHookContent` when `.husky/pre-push` exists) using an end-anchored allowlist grammar per `&&`-separated segment while rejecting exit-code masking (`||`, single pipe `|`, `;`, background `&`, command substitution, `exit`, `set +e` / `set +o errexit`, `true` / `:`, negated `!`), requiring `set -e` (or `set -o errexit`) before the first command when multi-line, and requiring anchored unquoted gate invocations (`approval-gate.js` + `verify-build.js` / `security:audit` + `npm run typecheck` + `npm run lint` on `pre-commit`; `approval-gate.js` + full `verify-build.js` without `--security-only`/`--fast` on optional `pre-push`).
- **Design Rationale (`@rationale`)**:
  - Prevents silent hook bypasses when npm scripts are renamed, `.agents/hooks.json` becomes malformed, or `.husky/pre-commit` (or an optional `.husky/pre-push`) loses fail-closed gate bindings.
- **Governing Decisions (`@adr`)**: [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/verify/pass5-docs-and-architecture.js`](../../scripts/lib/verify/pass5-docs-and-architecture.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/approval-gate.test.ts`](../../scripts/approval-gate.test.ts) (5 tests)

#### [`scripts/build-dictionary-shards.js`](../../scripts/build-dictionary-shards.js)

- **Intended Scope (`@scope`)**: Zero-dependency offline CLI compiler transforming Project Gutenberg Webster's 1913 plain text (`#29765`) or JSON seed maps into bounded 2-letter gzipped dictionary shards (`dict/en/<prefix>.json.gz`) for private Cloudflare R2 storage.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce max `3` definitions per headword, max `240` chars per definition, and `<= 512 KiB` uncompressed JSON per shard; reject invalid/empty input paths; keep all R2 uploads strictly behind `scripts/lib/r2-sigv4.js` `isAllowedR2EndpointUrl` AWS SigV4 `PUT` at bounded concurrency `8` (`--upload`); and export `parseWebsters1913Text`, `buildDictionaryShardsMap`, and `serializeDictionaryShards` for deterministic testing.
- **Design Rationale (`@rationale`)**:
  - Pre-compiling public-domain classic lexicography offline avoids shipping a multi-megabyte lexicon inside the web bundle or making external dictionary API calls at runtime.
- **Governing Decisions (`@adr`)**: [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-095](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/build-dictionary-shards.test.ts`](../../scripts/build-dictionary-shards.test.ts) (2 tests)

#### [`scripts/cut-release.js`](../../scripts/cut-release.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Deterministic SemVer release-cut CLI rolling `UNRELEASED` entries in `scripts/generate-changelog.js` into `ACTIVE_RELEASES[0]`, archiving overflow entries into `scripts/data/releases-archive.json`, and synchronizing the 6 versioned release files via `generate-changelog.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Fail closed on empty `UNRELEASED`, validate explicit/inferred SemVer bump (`--auto`/`patch`/`minor`/`major`) and strict ISO dates (`YYYY-MM-DD`), never execute `git` subprocesses (`Rule 5`), and write strictly to hardcoded `scripts/generate-changelog.js` and `scripts/data/releases-archive.json` paths (zero dynamic CLI path writes).
- **Design Rationale (`@rationale`)**:
  - Separating day-to-day `[Unreleased]` accumulation from intentional SemVer release cuts eliminates phantom patch bumps while letting guarded CI (`release.yml`) automatically tag and publish real releases after `CI Pipeline` passes on `master` (`workflow_run`).
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/generate-changelog.js`
- **Test Contract**: [`scripts/cut-release.test.ts`](../../scripts/cut-release.test.ts) (4 tests)

#### [`scripts/eslint-rules/bookarium-security.js`](../../scripts/eslint-rules/bookarium-security.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Unified 9-rule ESLint plugin registry and standalone zero-IDE Babel AST runner delegating rule implementations to `scripts/eslint-rules/{network-and-redirect-rules,dom-exec-and-taint-rules,boundary-policy-and-test-rules}.js` and shared taint helpers in `scripts/eslint-rules/security-taint-helpers.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all 9 rules synchronized cleanly across both IDE ESLint plugin listeners (`rules`) and the standalone zero-IDE Babel AST auditor (`runStandaloneAstSecurityAudit`) scanning `src/`, `scripts/`, `public/sw.js`, and root JS/TS config files (`next.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `postcss.config.mjs`) across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` (reporting parse failures explicitly), including Node HTTP client (`https.get`/`http.get`) and global alias/`OptionalCallExpression` `fetch` checks, strict `{ shell: false }` enforcement & non-`false` `shell:` ban in `scripts/`, `'local-dev-url'` narrow `spawn` arg checks, `setHTMLUnsafe`/`parseHTMLUnsafe` & `DOMParser.parseFromString` allowlisting, `permanentRedirect`/`Location` header & JSX `href`/`src`/`action`/`formAction` sinks, per-handler HOF/specifier API route header & rate-limiter auditing, client/response `{ ...process.env }` guards (without breaking CLI `scripts/`), `CWE-116` chained XML/HTML entity `.replace()` detection, and `process.argv` CLI taint into shell/URL/redirect sinks.
  - Track intra-procedural taint flows across sanitized helper boundaries (`FETCH_SANITIZER_FUNCTIONS`, `REDIRECT_SANITIZER_FUNCTIONS`, `DB_AND_QUERY_SANITIZER_FUNCTIONS`), compound assignments, stale-sanitization evictions, and De Morgan guard checks without reporting false positives on allowlisted wrappers, CLI `--cache-file` flags, or static single-slash client routes.
- **Design Rationale (`@rationale`)**:
  - Sharing one AST rule suite across IDE linting and CI Pass 0.75 guarantees developers catch request-taint, client/server boundary leaks, response header/cookie omissions, entity double-escaping, and weak assertions in real time before commit.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js), [`scripts/generate-quality-report.js`](../../scripts/generate-quality-report.js), [`scripts/lib/architecture/doc-syncers.js`](../../scripts/lib/architecture/doc-syncers.js), [`scripts/lib/verify/pass5-release-and-freshness.js`](../../scripts/lib/verify/pass5-release-and-freshness.js), …)
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/boundary-policy-and-test-rules.js`, `scripts/eslint-rules/dom-exec-and-taint-rules.js`, `scripts/eslint-rules/network-and-redirect-rules.js`
- **Test Contract**: [`scripts/eslint-rules/bookarium-security.test.ts`](../../scripts/eslint-rules/bookarium-security.test.ts) (33 tests)

#### [`scripts/eslint-rules/boundary-policy-and-test-rules.js`](../../scripts/eslint-rules/boundary-policy-and-test-rules.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: ESLint/Babel AST security rules `noClientServerBoundaryViolationRule` (`bookarium-security/no-client-server-boundary-violation`), `noSecretEnvOrPublicRouteLeakRule` (`bookarium-security/no-secret-env-or-public-route-leak`), `noFocusedOrTautologicalTestsRule` (`bookarium-security/no-focused-or-tautological-tests`), and `enforceGutenbergAndCopyrightPolicyRule` (`bookarium-security/enforce-gutenberg-and-copyright-policy`) extracted from `scripts/eslint-rules/bookarium-security.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Imports downward strictly from `./security-taint-helpers` with zero lateral rule imports, keeping `extractStaticUrlString` and `containsProcessEnvObject` local, preserving the `OFFICIAL_PG_FEED_HTTPS_URL_RE` carve-out strictly for `scripts/sync-gutenberg-catalog.js`, enforcing API route header/rate-limit parity, client/server isolation, anti-tautology test checks, and `copyright=false` policy.
- **Design Rationale (`@rationale`)**:
  - Decomposes the 9-rule `bookarium-security.js` monolith inside `scripts/eslint-rules/` to preserve `verify-build.js` env-audit exemption, `generate-quality-report.js` Security/SAST bucketing, and `plan-impact.js` T4 classification.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/eslint-rules/bookarium-security.js`](../../scripts/eslint-rules/bookarium-security.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/security-taint-helpers.js`
- **Test Contract**: [`scripts/eslint-rules/boundary-policy-and-test-rules.test.ts`](../../scripts/eslint-rules/boundary-policy-and-test-rules.test.ts) (4 tests)

#### [`scripts/eslint-rules/dom-exec-and-taint-rules.js`](../../scripts/eslint-rules/dom-exec-and-taint-rules.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: ESLint/Babel AST security rules `noDangerousExecutionRule` (`bookarium-security/no-dangerous-execution`), `noUnsafeDomInjectionRule` (`bookarium-security/no-unsafe-dom-injection`), and `noTaintedRequestSinkRule` (`bookarium-security/no-tainted-request-sink`) extracted from `scripts/eslint-rules/bookarium-security.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Imports downward strictly from `./security-taint-helpers` with zero lateral rule imports, keeping `isSafeClientNavigationTarget` local, enforcing `{ shell: false }` in CLI scripts, banning unsafe DOM/XSS/`CWE-116` sinks, and preserving intra-procedural request/CLI taint analysis identically across IDE ESLint and Pass 0.75.
- **Design Rationale (`@rationale`)**:
  - Decomposes the 9-rule `bookarium-security.js` monolith inside `scripts/eslint-rules/` to preserve `verify-build.js` env-audit exemption, `generate-quality-report.js` Security/SAST bucketing, and `plan-impact.js` T4 classification.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/eslint-rules/bookarium-security.js`](../../scripts/eslint-rules/bookarium-security.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/security-taint-helpers.js`
- **Test Contract**: [`scripts/eslint-rules/dom-exec-and-taint-rules.test.ts`](../../scripts/eslint-rules/dom-exec-and-taint-rules.test.ts) (4 tests)

#### [`scripts/eslint-rules/network-and-redirect-rules.js`](../../scripts/eslint-rules/network-and-redirect-rules.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: ESLint/Babel AST security rules `noUnsafeFetchRule` (`bookarium-security/no-unsafe-fetch`) and `noUnvalidatedRedirectRule` (`bookarium-security/no-unvalidated-redirect`) extracted from `scripts/eslint-rules/bookarium-security.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Imports downward strictly from `./security-taint-helpers` with zero lateral rule imports, zero `exec`/`execSync`, and identical AST diagnostics for SSRF/unencrypted HTTP fetches and unvalidated redirects across IDE ESLint and Pass 0.75.
- **Design Rationale (`@rationale`)**:
  - Decomposes the 9-rule `bookarium-security.js` monolith inside `scripts/eslint-rules/` to preserve `verify-build.js` env-audit exemption, `generate-quality-report.js` Security/SAST bucketing, and `plan-impact.js` T4 classification.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/eslint-rules/bookarium-security.js`](../../scripts/eslint-rules/bookarium-security.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/security-taint-helpers.js`
- **Test Contract**: [`scripts/eslint-rules/network-and-redirect-rules.test.ts`](../../scripts/eslint-rules/network-and-redirect-rules.test.ts) (3 tests)

#### [`scripts/eslint-rules/security-taint-helpers.js`](../../scripts/eslint-rules/security-taint-helpers.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared AST node matchers, sanitizer allowlists (`UNIVERSAL_SANITIZER_FUNCTIONS` including `parsePositiveBookId` and `parseBookAssetFileId`), request/CLI taint source detectors, and intra-procedural taint evaluators for `scripts/eslint-rules/bookarium-security.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all sanitizer allowlists, direct taint sources (`detectDirectTaintSource`), sink evaluators (`getNodeSanitizedSinks`, `isSanitizedNode`, `evaluateNodeTaint`), global/alias fetch & header helpers (`isGlobalObjectIdentifier`, `isFetchReferenceExpr`, `isFetchCall`, `extractLocationHeaderValueExpr`, `extractPatternBindingNames`), and polarity-sound validator extractors (`extractUrlValidatorGuardedVars`, `blockAlwaysReturnsOrThrows`) synchronized so IDE linting and Pass 0.75 share identical security boundaries.
- **Design Rationale (`@rationale`)**:
  - Separating pure AST/taint primitives from the 9 ESLint rule definitions in `bookarium-security.js` improves readability and allows direct unit testing of taint propagation and route-param sanitizer recognition.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`scripts/eslint-rules/boundary-policy-and-test-rules.js`](../../scripts/eslint-rules/boundary-policy-and-test-rules.js), [`scripts/eslint-rules/dom-exec-and-taint-rules.js`](../../scripts/eslint-rules/dom-exec-and-taint-rules.js), [`scripts/eslint-rules/network-and-redirect-rules.js`](../../scripts/eslint-rules/network-and-redirect-rules.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/eslint-rules/security-taint-helpers.test.ts`](../../scripts/eslint-rules/security-taint-helpers.test.ts) (7 tests)

#### [`scripts/ingest-catalog.js`](../../scripts/ingest-catalog.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Offline SQL starter seed generator compiling idempotent `supabase/seed_books.sql` from `CURATED_CLASSICS` (with `--with-content` live Gutenberg mirror scraping retired under ADR-084).
- **Behavioral Invariants (`@invariant`)**:
  - Retire legacy `--pages=N` Gutendex pagination and `--with-content` Project Gutenberg HTTP text scraping safely while emitting idempotent PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` seed scripts without requiring network credentials for `--dry-run`.
  - Construct dynamic User-Agent headers via `resolveIngestUserAgent` honoring `NEXT_PUBLIC_GITHUB_REPO`, `BOOKARIUM_REPO_URL`, `GITHUB_REPOSITORY`, or site origin fallbacks alongside optional `GUTENBERG_CONTACT_EMAIL`, and emit lean metadata-only `INSERT ... ON CONFLICT DO UPDATE` SQL omitting retired `formats`, `content`, and `media_type` columns.
- **Design Rationale (`@rationale`)**:
  - Gives local developers and fresh Supabase installs clean curated catalog metadata SQL seeds aligned with `public.books` lifespan bounds while keeping online text storage strictly on Cloudflare R2 (`npm run r2:sync`).
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/ingest-catalog.test.ts`](../../scripts/ingest-catalog.test.ts) (8 tests)

#### [`scripts/ingest-translations.js`](../../scripts/ingest-translations.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Wikidata SPARQL (`P2034` / `P629` / `P407`) FRBR edition-to-work clustering CLI populating idempotent cross-language edition links in `public.book_translations`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce all anti-collision clustering defenses (`clusterAndValidateTranslations`: `isOmnibusOrAnthology`, author surname compatibility, catalog-authoritative `public.books.languages[0]`, `is_original` from `?workLangCode`, singleton pruning), bounded `WIKIDATA_SPARQL_TIMEOUT_MS` (`45s`) HTTP socket timeout with exponential retry/backoff (`3` attempts) cleanly triggering `Defense 3` snapshot fallback (suppressing destructive pruning in fallback mode), validate `book_id` public-domain catalog presence (`copyright !== true && content_format !== 'none'` via `fetchCatalogBooksForTranslationValidation` / `filterValidCatalogBookIds` — throwing fail-closed by default unless callers explicitly supply `{ throwOnError: false }` — and `WHERE b.copyright = false AND b.content_format <> 'none'` in `generateAtomicSeedSql`, handling empty-catalog `validBookIds.size === 0` skips), prune stale copyrighted/none-format rows (`<= 500`/run) on full live Wikidata syncs, and execute bounded-retry bisected upserts (`upsertTranslationBatchesWithRetry`) failing non-zero on persistent write errors.
  - Support offline `--dry-run` / explicit `--output=...` atomic SQL seed generation (`generateAtomicSeedSql`, never dirtying tracked `supabase/seed_translations.sql` on bare live runs) cleanly even when Supabase env credentials are absent, validate CLI flags strictly, and append Markdown-escaped `H2` run telemetry (`appendTranslationsStepSummary`) to `$GITHUB_STEP_SUMMARY`.
- **Design Rationale (`@rationale`)**:
  - Strict anthology rejection, socket-bounded Wikidata queries, fail-closed catalog FK pre-validation, bisected batch retries, and public-domain `copyright !== true` filtering eliminate stalled CI runners, silent upsert drops, spurious cross-author translation links, and copyrighted volume associations.
- **Governing Decisions (`@adr`)**: [ADR-010](../decisions/adr-001-035.md), [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.book_translations`, `public.books` · Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/ingest-translations.test.ts`](../../scripts/ingest-translations.test.ts) (22 tests)

#### [`scripts/lib/architecture/diagrams.js`](../../scripts/lib/architecture/diagrams.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure Mermaid diagram builder catalog compiling all 20 interactive architecture flowcharts and sequence diagrams (`diagram1`–`diagram20`) from live AST metadata, runtime constants, and database schema counts.
- **Behavioral Invariants (`@invariant`)**:
  - Return all 20 diagrams as fenced ```` ```mermaid ```` line arrays using explicit parameters (`runtimeSpec`, `swMeta`, `dbCatalog`, `securityRuleCount`, `testHarness`, `componentCount`) with zero hidden filesystem reads or side effects, passing `validateMermaidDiagramsInMarkdown` with zero violations.
- **Design Rationale (`@rationale`)**:
  - Extracting the ~900 lines of Mermaid diagram definitions out of `scripts/generate-architecture-matrix.js` keeps all 14 audited generator lookup maps intact while isolating diagram rendering for fast, pure unit testing.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/architecture/diagrams.test.ts`](../../scripts/lib/architecture/diagrams.test.ts) (1 test)

#### [`scripts/lib/architecture/doc-syncers.js`](../../scripts/lib/architecture/doc-syncers.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Cross-document Markdown synchronization helpers extracted from `scripts/generate-architecture-matrix.js` (`buildCodebaseMapMarkdown`, `syncReadmeArchitectureDiagrams`, `syncSecurityArchitectureDocument`, `syncWorkflowRunbookDocument`, `syncPipelineGuideCiBlock`).
- **Behavioral Invariants (`@invariant`)**:
  - Accept explicit `rootDir` and `runtimeSpec` parameters so every syncer stays testable against isolated temporary fixtures with zero module-level workspace mutations, preserving idempotent marker replacement across `README.md`, `SECURITY.md`, `docs/GITHUB_ACTIONS.md`, and `docs/PIPELINE_GUIDE.md`.
- **Design Rationale (`@rationale`)**:
  - Separating cross-document Markdown compilation and marker-sync routines from AST graph extraction cuts `scripts/generate-architecture-matrix.js` roughly in half while keeping all 14 lookup maps and Pass 5 parity checks untouched.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js), [`scripts/lib/architecture/slice-builders.js`](../../scripts/lib/architecture/slice-builders.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/lib/ast-parser.js`, `scripts/lib/cli-common.js`, `scripts/lib/sast-validators.js`
- **Test Contract**: [`scripts/lib/architecture/doc-syncers.test.ts`](../../scripts/lib/architecture/doc-syncers.test.ts) (3 tests)

#### [`scripts/lib/architecture/slice-builders.js`](../../scripts/lib/architecture/slice-builders.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Living architecture Markdown hub and 7-subdoc compiler exporting `ARCH_SUBDOC_SPECS`, `relativizeArchitectureLinks`, and `buildArchitectureSlices`.
- **Behavioral Invariants (`@invariant`)**:
  - Receive the 3 Markdown-phase generator lookup maps (`signalMetaMap`, `utilityDescriptions`, `workflowResponsibilityMap`) via `ctx.lookupMaps` so all 14 audited map literals (`11` in `scripts/generate-architecture-matrix.js` + `3` in `scripts/lib/ast-parser.js`) remain physically anchored, accept `rootDirPath` explicitly in `relativizeArchitectureLinks` for hermetic link verification, and produce 100% byte-identical hub and `docs/architecture/*.md` output.
- **Design Rationale (`@rationale`)**:
  - Moving pure Markdown bucket assembly out of `generate-architecture-matrix.js` cuts the generator in half while keeping every AST-audited lookup registry anchored in place.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/architecture/doc-syncers.js`, `scripts/lib/ast-parser.js`
- **Test Contract**: [`scripts/lib/architecture/slice-builders.test.ts`](../../scripts/lib/architecture/slice-builders.test.ts) (3 tests)

#### [`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Central Babel 8 AST, SQL, YAML & config static analysis facade owning `workerRoleMap`, `roleMap`, and `varMetaMap` while re-exporting dependency graph, runtime spec, architecture catalog, behavioral contract, cross-boundary coupling, SQL/workflow, and Mermaid helpers from `scripts/lib/ast/{dependency-graph,runtime-spec-extractor,architecture-catalogs,contracts-catalog,cross-boundary-coupling}.js`, `scripts/lib/schema-workflow-parser.js`, and `scripts/lib/mermaid-validator.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Separate runtime edges from `_(type)_` edges cleanly (`analyzeDependencyGraph`) with OS-independent codepoint sorting (`compareCodepoint`) across dependency graphs, cross-boundary catalogs, and pending contract queues, detect import cycles (`hasCycles` strictly matches `cycles.length > 0`), normalize LF byte counts for text assets (`getDeterministicTextOrBinaryBytes`), classify all Next.js App Router HTTP `route.ts` handlers alongside `src/proxy.ts` under `'Edge Proxy & API Routes'`, resolve `process.env`, defaulted parameter (`env = process.env`/`loadEnv`), and local `loadEnv()` variable bindings cleanly across `scripts/` (`collectScriptFiles`), extract declared constants/thresholds/triggers read-only from configs/sources/workflows (`extractRuntimeSpecConstants`, `extractWorkflowTriggerBranches`, `extractWorkflowSpecCatalog`), and surface Babel syntax parse failures (`getAstParseErrors`) rather than silently swallowing broken modules.
  - Audit all `generate-architecture-matrix.js` and `ast-parser.js` lookup registries (`GENERATOR_LOOKUP_MAP_COUNT` registries via `findOrphanedGeneratorLookupKeys`), walk `scripts/` recursively in `collectScriptFiles` (excluding `data/`, `node_modules/`, and dot-directories) while capturing relative JSON imports in `analyzeScriptsDependencyGraph` (`dataRequires`), load the hub-and-subdoc living architecture, contracts, and decisions corpora deterministically (`loadArchitectureCorpus` spanning `docs/ARCHITECTURE.md` and `docs/architecture/*.md`; `loadContractsCorpus` spanning `docs/SYSTEM_CONTRACTS.md` and `docs/contracts/*.md`; `loadDecisionsCorpus` spanning `docs/DECISIONS.md`, active `docs/decisions/*.md` slices, and `docs/decisions/archive/*.md` tombstones returning `activeAdrSet`/`archivedAdrSet` with `Math.max`-derived `latestAdrId`), reject fatal Mermaid subgraph cycles, unquoted special-char edge labels, HTML-swallowed tags, undeclared endpoints, and strictly orphan nodes via quote-aware linear tokenization (`validateMermaidDiagramsInMarkdown` / `splitMermaidEdgeChainSegments`), enforce placeholder guards in JSDoc contract tags (`parseJsDocContractTags`), and expose `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`).
- **Design Rationale (`@rationale`)**:
  - Providing one shared AST engine across `docs:sync` generators and `Pass 5` guarantees that architecture diagrams, contract docs, schema parity, and CI verification never diverge on different parsers or regexes.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js), [`scripts/generate-changelog.js`](../../scripts/generate-changelog.js), [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js), [`scripts/generate-parser-docs.js`](../../scripts/generate-parser-docs.js), …)
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast/architecture-catalogs.js`, `scripts/lib/ast/contracts-catalog.js`, `scripts/lib/ast/cross-boundary-coupling.js`, `scripts/lib/ast/dependency-graph.js`, `scripts/lib/ast/runtime-spec-extractor.js`, `scripts/lib/cli-common.js`, `scripts/lib/mermaid-validator.js`, `scripts/lib/schema-workflow-parser.js`
- **Test Contract**: [`scripts/lib/ast-parser.test.ts`](../../scripts/lib/ast-parser.test.ts) (30 tests)

#### [`scripts/lib/ast/architecture-catalogs.js`](../../scripts/lib/ast/architecture-catalogs.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 AST inventory extractors exporting `extractComponentCatalog`, `extractStoreCatalog`, `extractApiAndHookCatalog`, `extractDomainUtilitiesCatalog`, `extractConfigurationCatalog`, `extractTypeCatalog`, `extractServiceWorkerMetadata`, `extractWorkerCatalog`, `extractTestsFromSourceAst`, `extractTestHarnessCatalog`, `extractTestHarnessAstDependencies`, `extractPublicAssetsCatalog`, `extractDeclaredEnvVarNames`, and `extractEnvironmentDependencyCatalog`.
- **Behavioral Invariants (`@invariant`)**:
  - Accept audited metadata lookup maps (`workerRoleMap`, `roleMap`, `varMetaMap`) as injected arguments so the authoritative map literals remain physically declared in `scripts/lib/ast-parser.js`, sort catalogs deterministically with `compareCodepoint`, and import downward solely from `./dependency-graph` and `../cli-common`.
- **Design Rationale (`@rationale`)**:
  - Separating component/store/route/env catalog extractors from the `ast-parser.js` facade preserves a strict acyclic DAG and keeps generator lookup-map audits intact.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js), [`scripts/lib/ast/cross-boundary-coupling.js`](../../scripts/lib/ast/cross-boundary-coupling.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast/dependency-graph.js`, `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/ast/architecture-catalogs.test.ts`](../../scripts/lib/ast/architecture-catalogs.test.ts) (4 tests)

#### [`scripts/lib/ast/contracts-catalog.js`](../../scripts/lib/ast/contracts-catalog.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 behavioral contract extractor exporting `TIER_1_CONTRACTED_MODULES`, `TIER_2_CONTRACTED_MODULES`, `TIER_3_CONTRACTED_MODULES`, `TIER_4_CONTRACTED_MODULES`, `PROTECTED_CONTRACTED_MODULES`, `CONTRACT_LAYER_ORDER`, `parseJsDocContractTags`, and `extractBehavioralContractsCatalog` across `src/`, `scripts/`, `next.config.ts`, and `public/sw.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve exact Tier-1..Tier-4 protected module lists (`PROTECTED_CONTRACTED_MODULES.length` = `320` total modules), reject placeholder contract values via `PLACEHOLDER_CONTRACT_VALUE_RE`, sort outputs with `compareCodepoint`, and import downward solely from `./dependency-graph` and `../cli-common`.
- **Design Rationale (`@rationale`)**:
  - Extracting JSDoc contract parsing and protection-tier registries isolates contract taxonomy rules cleanly behind the `ast-parser.js` facade.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast/dependency-graph.js`, `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/ast/contracts-catalog.test.ts`](../../scripts/lib/ast/contracts-catalog.test.ts) (2 tests)

#### [`scripts/lib/ast/cross-boundary-coupling.js`](../../scripts/lib/ast/cross-boundary-coupling.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-2 cross-boundary coupling analyzer exporting `extractCrossBoundaryCouplingCatalog` to map internal `/api/*` routes, browser storage access modes, SSR cookies, cache wrappers, and Supabase table/RPC touchpoints across `src/` and `scripts/`.
- **Behavioral Invariants (`@invariant`)**:
  - Separate runtime calls from test suites, canonicalize internal API paths deterministically, sort all touchpoint matrices via `compareCodepoint`, and import downward solely from `./dependency-graph`, `./architecture-catalogs`, and `../cli-common`.
- **Design Rationale (`@rationale`)**:
  - Isolating cross-boundary coupling AST traversal reduces `ast-parser.js` complexity while keeping one authoritative touchpoint graph for architecture docs and Pass 5 verification.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast/architecture-catalogs.js`, `scripts/lib/ast/dependency-graph.js`, `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/ast/cross-boundary-coupling.test.ts`](../../scripts/lib/ast/cross-boundary-coupling.test.ts) (1 test)

#### [`scripts/lib/ast/dependency-graph.js`](../../scripts/lib/ast/dependency-graph.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-0 Babel 8 AST source and CLI dependency graph engine exporting `getDeterministicTextOrBinaryBytes`, `getAllSourceFiles`, `resolveImportPath`, `parseModuleAstCached`, `clearAstParseCache`, `analyzeDependencyGraph`, `detectCircularDependencies`, `getAstParseErrors`, `detectLayerViolations`, `detectOrphanedModules`, `collectScriptFiles`, `resolveScriptRequirePath`, and `analyzeScriptsDependencyGraph`.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize LF byte counts for text assets, cache read-only Babel ASTs inside a bounded `2048`-entry LRU keyed by `(absPath, cacheTag)` verifying exact `entry.source === source`, separate runtime edges from `_(type)_` edges cleanly, sort all graph nodes and cycles with OS-independent codepoint order (`compareCodepoint`), walk `scripts/` recursively (excluding `data/`, `node_modules/`, and dot-directories) while capturing relative JSON `dataRequires`, and maintain zero imports from sibling `scripts/lib/ast/*` modules or `ast-parser.js`.
- **Design Rationale (`@rationale`)**:
  - Keeping file discovery and graph/cycle/layer/orphan analysis in a Layer-0 leaf eliminates circular requires across all AST catalog extractors.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js), [`scripts/lib/ast/architecture-catalogs.js`](../../scripts/lib/ast/architecture-catalogs.js), [`scripts/lib/ast/contracts-catalog.js`](../../scripts/lib/ast/contracts-catalog.js), [`scripts/lib/ast/cross-boundary-coupling.js`](../../scripts/lib/ast/cross-boundary-coupling.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/ast/dependency-graph.test.ts`](../../scripts/lib/ast/dependency-graph.test.ts) (3 tests)

#### [`scripts/lib/ast/runtime-spec-extractor.js`](../../scripts/lib/ast/runtime-spec-extractor.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-0 read-only AST scalar and policy extractor exporting `extractRuntimeSpecConstants` to derive live Vercel limits, Vitest coverage thresholds, cache TTLs/bounds, rate-limit ceilings, route `Cache-Control`/`Vary` directives, and hook defaults directly from source declarations without importing runtime modules.
- **Behavioral Invariants (`@invariant`)**:
  - Read literal AST declarations deterministically across configs, API routes, stores, and scripts with explicit fallback metadata (`missingRuntimeConstants`), avoid executing any inspected module, and maintain zero imports from sibling `scripts/lib/ast/*` modules or `ast-parser.js`.
- **Design Rationale (`@rationale`)**:
  - Isolating static scalar extraction prevents drift between documentation/verifiers and live production limits while keeping `ast-parser.js` modular.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/ast/runtime-spec-extractor.test.ts`](../../scripts/lib/ast/runtime-spec-extractor.test.ts) (2 tests)

#### [`scripts/lib/catalog/format-reconciler.js`](../../scripts/lib/catalog/format-reconciler.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Live R2 format signal inspection, post-R2 `content_format` DB/snapshot reconciliation, and Markdown step-summary reporting extracted from `scripts/sync-gutenberg-catalog.js`: `appendFormatReconciliationStepSummary`, `fetchR2FormatSignals`, `reconcileFormatsFromReport`.
- **Behavioral Invariants (`@invariant`)**:
  - Layer-1 helper importing downward only from `../cli-common`, `../r2-sigv4`, and `./snapshot-cache`; enforces bounded 8 MiB `_meta/r2-sync-state.json.gz` reads, `escapeMarkdownCell` sanitization on `$GITHUB_STEP_SUMMARY` writes, and fail-closed `assertValidR2ConfigIfPresent` config checks.
- **Design Rationale (`@rationale`)**:
  - Separates post-R2 reconciliation from streaming catalog feed acquisition while preserving identical DB and snapshot patching behavior.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js))
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Helpers: `scripts/lib/catalog/snapshot-cache.js`, `scripts/lib/cli-common.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/lib/catalog/format-reconciler.test.ts`](../../scripts/lib/catalog/format-reconciler.test.ts) (3 tests)

#### [`scripts/lib/catalog/rdf-csv-parsers.js`](../../scripts/lib/catalog/rdf-csv-parsers.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Streaming Project Gutenberg CSV/RDF archive parsers and contributor/format normalizers extracted from `scripts/sync-gutenberg-catalog.js`: `MAX_RDF_UNCOMPRESSED_BYTES`, `MAX_RDF_LINE_BYTES`, `MAX_CSV_UNCOMPRESSED_BYTES`, `parseYear`, `parseContributors`, `normalizeCsvRow`, `isRdfCopyrightedNotice`, `resolveEffectiveBookFormat`, `parseRdfCatalogSignalsStream`, `parseRdfDownloadCountsStream`, `isFileLeadingBytesHtml`, `computeFileSha256Hex`, `parseCsvStreamRecords`, `parseRdfArchiveFile`, `parseCsvArchiveFile`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports and zero `exec`/`execSync` (spawns `tar` strictly with `{ shell: false }`); enforces `MAX_RDF_UNCOMPRESSED_BYTES`, `MAX_RDF_LINE_BYTES`, and `MAX_CSV_UNCOMPRESSED_BYTES` streaming caps, HTML outage leading-byte rejection, wire SHA-256 verification, and fail-closed public-domain `isRdfCopyrightedNotice` clearance (rejecting negated public-domain and mixed copyright assertions).
- **Design Rationale (`@rationale`)**:
  - Isolates pure archive/stream parsing from feed acquisition, Supabase diff/upsert orchestration, and CLI entrypoints for fast hermetic testing and clarity.
- **Governing Decisions (`@adr`)**: [ADR-040](../decisions/adr-036-065.md), [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/lib/catalog/rdf-csv-parsers.test.ts`](../../scripts/lib/catalog/rdf-csv-parsers.test.ts) (5 tests)

#### [`scripts/lib/catalog/snapshot-cache.js`](../../scripts/lib/catalog/snapshot-cache.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Gzipped catalog snapshot cache, SHA-256 sidecar verification, and Two-Tier quote-pool diff helpers extracted from `scripts/sync-gutenberg-catalog.js`: `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, `extractCacheableBookRecord`, `computeSha256Hex`, `parseSha256SidecarText`, `isSha256TimingSafeEqual`, `loadCatalogSnapshotCache`, `saveCatalogSnapshotCache`, `computeCatalogQuotePoolDiff`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports; verifies `.sha256` sidecars via `crypto.timingSafeEqual`, enforces `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES` (`256 MiB`) pre-write and decompression bounds, and preserves `PRIORITY_HERO_BOOK_ID_SET` priority ordering during quote-pool diff emission.
- **Design Rationale (`@rationale`)**:
  - Keeps Lock #1 scalar literal declarations physically inside `scripts/sync-gutenberg-catalog.js` while isolating snapshot I/O and timing-safe digest logic for unit testing.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`scripts/lib/catalog/format-reconciler.js`](../../scripts/lib/catalog/format-reconciler.js), [`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/catalog/snapshot-cache.test.ts`](../../scripts/lib/catalog/snapshot-cache.test.ts) (4 tests)

#### [`scripts/lib/catalog/taxonomy-aggregator.js`](../../scripts/lib/catalog/taxonomy-aggregator.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure off-database taxonomy normalization, author & collection stats aggregation, fixed Genre/Language/Era hub counts (`HUB_GENRE_DEFS`, `HUB_LANGUAGE_DEFS`, `HUB_ERA_DEFS`), and Supabase sync helpers extracted from `scripts/sync-gutenberg-catalog.js`: `MIN_TAXONOMY_BOOK_COUNT`, `MAX_AUTHOR_TAXONOMIES`, `normalizeTaxonomySlug`, `formatTaxonomyLabel`, `classifyEraBucketId`, `buildCatalogTaxonomyRows`, `syncCatalogTaxonomies`.
- **Behavioral Invariants (`@invariant`)**:
  - Zero Node built-in or sibling imports (Supabase client is injected into `syncCatalogTaxonomies`); enforces `MIN_TAXONOMY_BOOK_COUNT` (`3`), `MAX_AUTHOR_TAXONOMIES` (`500`), 2-pass bounded `stats` JSONB generation for winning top-`MAX_AUTHOR_TAXONOMIES` authors (incl. uncapped `distinctLanguages`) plus all winning `category` and `reading_list` collections (`topWorks: 10`, `topAuthors: 10`, `topSubjects: 8`, `eras`, `formats`, `languages: 10`, `distinctLanguages`, `uniqueAuthors`, `clearance`), emits all `58` fixed hub count rows (`32` `genre`, `20` `language`, `6` `era`, `stats: null`) matching `GENRE_FACETS`, `CATALOG_LANGUAGES`, and `LITERARY_ERAS` 1:1 plus `1` global `kind = 'corpus', slug = 'global'` snapshot row, and skips stale-row pruning on scoped runs.
- **Design Rationale (`@rationale`)**:
  - Keeps heavy 78k-row category, reading-list, author, and fixed hub aggregations pure, dependency-free, and directly testable without database or filesystem fixtures.
- **Governing Decisions (`@adr`)**: [ADR-040](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js))
- **Cross-Boundary Coupling**: DB Tables: `public.catalog_taxonomies`
- **Test Contract**: [`scripts/lib/catalog/taxonomy-aggregator.test.ts`](../../scripts/lib/catalog/taxonomy-aggregator.test.ts) (5 tests)

#### [`scripts/lib/cli-common.js`](../../scripts/lib/cli-common.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency Node 24 CLI primitives consolidating `compareCodepoint()`, `.env` resolution, origin/User-Agent construction, Markdown escaping, GitHub Step Summary writes, Berne `computeLifespanBounds()`, and `PRIORITY_HERO_BOOK_IDS`.
- **Behavioral Invariants (`@invariant`)**:
  - Use solely Node 24 built-ins (`fs`, `path`, `child_process`) with zero third-party `npm` dependencies so CI workflows running without `npm ci` (`cache-purge.yml`, `r2-content-scan.yml`) execute cleanly; provide deterministic locale-free `compareCodepoint()` sorting; probe git remotes strictly via `spawnSync('git', ['config', '--get', 'remote.origin.url'], { shell: false })`; preserve Berne Art. 7bis indeterminate bounds in `computeLifespanBounds`; and keep `appendStepSummary` / `appendStepSummaryBestEffort` newline and logging contracts exact.
- **Design Rationale (`@rationale`)**:
  - Eliminates verbatim CLI helper duplication across 7 automation scripts and breaks cross-runner imports between `sync-featured-quotes.js` and `sync-r2-assets.js`.
- **Governing Decisions (`@adr`)**: [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 23 runtime, 0 type-only ([`scripts/ingest-catalog.js`](../../scripts/ingest-catalog.js), [`scripts/ingest-translations.js`](../../scripts/ingest-translations.js), [`scripts/lib/architecture/diagrams.js`](../../scripts/lib/architecture/diagrams.js), [`scripts/lib/architecture/doc-syncers.js`](../../scripts/lib/architecture/doc-syncers.js), …)
- **Cross-Boundary Coupling**: Env Vars: `BOOKARIUM_REPO_URL`, `GUTENBERG_CONTACT_EMAIL`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_SITE_URL`
- **Test Contract**: [`scripts/lib/cli-common.test.ts`](../../scripts/lib/cli-common.test.ts) (5 tests)

#### [`scripts/lib/cli-progress.js`](../../scripts/lib/cli-progress.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-dependency TTY- and CI-aware CLI progress telemetry utility rendering single-line `\r` overwrites in interactive terminals, throttled `\n` heartbeat checkpoints (`ciIntervalMs` / `ciPercentStep`) in GitHub Actions or non-TTY runners, and atomic event alerts across ingestion and scanning pipelines.
- **Behavioral Invariants (`@invariant`)**:
  - Keep stdout cleanly silent when `enabled === false` (`--json` mode), never emit raw `\r` overwrites when `GITHUB_ACTIONS` / `CI` is set or stdout is non-TTY, break/clear active `\r` lines atomically ahead of `logEvent()` alerts and `finish()`, and maintain zero third-party dependencies so zero-`npm ci` workflows (`r2-content-scan.yml`) execute cleanly.
- **Design Rationale (`@rationale`)**:
  - GitHub Actions live log viewers buffer `\r` overwrites and strip cursor-control sequences, whereas naive per-item `console.log()` lines flood logs across 78,000+ book scans. Routing progress updates through a shared throttled reporter delivers real-time visibility in CI, crisp single-line tickers locally, and live match/anomaly alerts without drowning logs.
- **Governing Decisions (`@adr`)**: [ADR-085](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`scripts/scan-r2-content.js`](../../scripts/scan-r2-content.js), [`scripts/sync-featured-quotes.js`](../../scripts/sync-featured-quotes.js), [`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js), [`scripts/sync-r2-assets.js`](../../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/cli-progress.test.ts`](../../scripts/lib/cli-progress.test.ts) (4 tests)

#### [`scripts/lib/gutenberg-rsync.js`](../../scripts/lib/gutenberg-rsync.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency Project Gutenberg `rsync` host ordering (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`), `--list-only` feed freshness probing, `--progress` telemetry parsing, transport-error detection, and throttled single-archive feed downloads across `sync-r2-assets.js` and `sync-gutenberg-catalog.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Strictly permit only official Project Gutenberg `rsync` hosts (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`), prioritize fast/current `ftp.ibiblio.org` -> `aleph.gutenberg.org` under `--rsync-host=auto` (ranking strictly newer server `mtime` first via `--list-only --no-motd` `probeRsyncFeedMetadata` + `rankFeedHostsByFreshness` across both catalog feeds and R2 asset transfers), validate operands via `assertSafeRsyncOperand` and emit `--` end-of-options guards before remote/local operands (and `['--', 'rsync', ...]` under `useWsl`), support optional integer `--max-size=` transfer bounds in `runRsyncFileDownload`, reject legacy `--source=https` requests, invoke `rsync` / `wsl` strictly with `{ shell: false }`, share `--progress` output parsing (`parseRsyncProgressLine`) across catalog and R2 pipelines, and enforce `{ '--no-motd', '--progress' }` + sustained `< 64 KB/s` throttle abort + exit `0` verification on single-file feed transfers.
- **Design Rationale (`@rationale`)**:
  - Centralizes Project Gutenberg Robot Access & Mirroring Policy `rsync` failover logic without third-party dependencies, hardens child-process argv boundaries against leading-dash option injection (`CWE-88`), retires HTTPS feed scraping and timed-out `rsync.ibiblio.org` in favor of live official `ftp.ibiblio.org` primary -> `aleph.gutenberg.org` failover, aligns Step 1 catalog feeds and Step 2 R2 delta sync onto the freshest mirror via `--list-only`, and mirrors live speed/ETA progress into `scripts/lib/cli-progress.js`.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js), [`scripts/sync-r2-assets.js`](../../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/gutenberg-rsync.test.ts`](../../scripts/lib/gutenberg-rsync.test.ts) (5 tests)

#### [`scripts/lib/mermaid-validator.js`](../../scripts/lib/mermaid-validator.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Markdown Mermaid diagram syntax, subgraph hierarchy, cycle, HTML-tag label, edge-chain tokenization, and orphan-node static validator extracted from `scripts/lib/ast-parser.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Validate flowchart and sequence diagrams purely via linear quote-aware tokenization (`splitMermaidEdgeChainSegments`) and structural stack/cycle traversal (`validateMermaidDiagramsInMarkdown`), rejecting reserved node IDs (`MERMAID_RESERVED_NODE_IDS`), unclosed blocks, HTML tags under `htmlLabels:true`, unbalanced quotes, parent/compound subgraph cycles, undeclared endpoints, and disconnected orphan nodes without regex backtracking.
- **Design Rationale (`@rationale`)**:
  - Isolating the self-contained 450-line Mermaid structural validator into a zero-dependency leaf helper shrinks `ast-parser.js` while keeping Pass 5 diagram validation fast and independently testable.
- **Governing Decisions (`@adr`)**: [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/mermaid-validator.test.ts`](../../scripts/lib/mermaid-validator.test.ts) (3 tests)

#### [`scripts/lib/quotes/quote-extractor.js`](../../scripts/lib/quotes/quote-extractor.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure text boilerplate stripping, quote wrapping, spread extraction, sentinel building, deduplication, and SQL seed generation extracted from `scripts/sync-featured-quotes.js`: `stripBoilerplateAndSplitParagraphs`, `wrapCleanQuote`, `extractBookQuoteSpreads`, `buildSentinelQuoteSpread`, `mergeDistinctQuoteSpreads`, `buildSqlQuoteSeedStatement`.
- **Behavioral Invariants (`@invariant`)**:
  - Pure zero-dependency leaf module with zero network, filesystem, or `child_process` access; preserves 1-item sentinel fallback (`buildSentinelQuoteSpread`) when unabridged text yields zero extractable spreads.
- **Design Rationale (`@rationale`)**:
  - Isolates deterministic prose parsing and quote formatting logic for ultra-fast unit testing without Supabase or R2 fixtures.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-featured-quotes.js`](../../scripts/sync-featured-quotes.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/quotes/quote-extractor.test.ts`](../../scripts/lib/quotes/quote-extractor.test.ts) (2 tests)

#### [`scripts/lib/quotes/quote-pool-window.js`](../../scripts/lib/quotes/quote-pool-window.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Two-Tier Bounded Quote Pool scheduling, primary-key discovery, candidate blending, diff-file loading, and Option-A out-of-window pruning extracted from `scripts/sync-featured-quotes.js`: `DEFAULT_RECENT_BATCH_RATIO`, `PRUNE_CHUNK_SIZE`, `computeRandomDelayMs`, `computeScheduleWindowMs`, `evaluateScheduleGate`, `fetchQuotedBookIds`, `fetchAllQuotedBookIds`, `resolveBookMetadataByIds`, `blendTwoTierCandidates`, `computeOutOfWindowPrunePlan`, `pruneOutOfWindowBookQuotes`, `scanTwoTierPools`, `resolveManualRunTiers`, `loadQuoteDiffFile`, `fetchCandidateBooksFromSupabase`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports and zero `child_process` or PG `fetch()`; keeps Rule 9 SQL primary-key/partial-index bounds verbatim, excludes `copyright === true` rows across all pool scans, and uses local defaults matching the Lock #1 literals retained in `scripts/sync-featured-quotes.js`.
- **Design Rationale (`@rationale`)**:
  - Separates complex Supabase pool-window math and diff loading from quote prose extraction and CLI runner orchestration.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-featured-quotes.js`](../../scripts/sync-featured-quotes.js))
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/quotes/quote-pool-window.test.ts`](../../scripts/lib/quotes/quote-pool-window.test.ts) (3 tests)

#### [`scripts/lib/quotes/quote-reporting.js`](../../scripts/lib/quotes/quote-reporting.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Progress labels, initial pool banners, Markdown `$GITHUB_STEP_SUMMARY` tables, console summaries, usage help, and failure gating extracted from `scripts/sync-featured-quotes.js`: `TIER_LABELS`, `OUTCOME_LABELS`, `computeTierProgress`, `formatTextSourceDescription`, `formatInitialPoolBanner`, `describeQuoteSource`, `describeQuoteCounts`, `formatRunReport`, `formatConsoleSummary`, `writeStepSummary`, `printUsageGuide`, `shouldFailFeaturedQuotesRun`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports and zero `child_process`; reuses `escapeMarkdownCell` and `appendStepSummaryBestEffort` from `../cli-common` and fails non-zero via `shouldFailFeaturedQuotesRun` when `failed > 0 && (updated === 0 || failed / (updated + failed) >= 0.5)`.
- **Design Rationale (`@rationale`)**:
  - Separates presentation, progress formatting, and exit-status policy from R2 retrieval and Supabase mutation orchestration.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-featured-quotes.js`](../../scripts/sync-featured-quotes.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/quotes/quote-reporting.test.ts`](../../scripts/lib/quotes/quote-reporting.test.ts) (3 tests)

#### [`scripts/lib/r2-delta-planner.js`](../../scripts/lib/r2-delta-planner.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Catalog snapshot/Supabase loading, delta queue planning, and PG rich-fallback eligibility helpers extracted from `scripts/sync-r2-assets.js`: `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, `readCatalogSnapshotFile`, `fetchCatalogFromSupabase`, `buildR2DeltaPlan`, `hasEligiblePgRichFallback`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports and zero `exec`/`execSync`; enforces `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES` (`256 MiB`), `copyright !== true` filtering, fail-closed unverified manual `--ids`, `PRIORITY_HERO_BOOK_ID_SET` + `download_count DESC` prioritization, and the 50,000-row withdrawn safety floor.
- **Design Rationale (`@rationale`)**:
  - Keeps Lock #1 scalar literal declarations physically in `scripts/sync-r2-assets.js` while isolating pure delta-planning logic for deterministic testing.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-r2-assets.js`](../../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Helpers: `scripts/lib/cli-common.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/lib/r2-delta-planner.test.ts`](../../scripts/lib/r2-delta-planner.test.ts) (4 tests)

#### [`scripts/lib/r2-sigv4.js`](../../scripts/lib/r2-sigv4.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency AWS Signature V4 transport, SSRF allowlist, strict config verification, paginated XML listing, and bounded `.txt.gz` reader for private Cloudflare R2 storage across CLI pipelines (`sync-r2-assets.js`, `scan-r2-content.js`, `sync-featured-quotes.js`).
- **Behavioral Invariants (`@invariant`)**:
  - Strictly validate `R2_ACCOUNT_ID` and `R2_BUCKET_NAME` via `assertValidR2ConfigIfPresent` (failing fast on partial or malformed configs while returning `null` only when all 4 `R2_*` variables are unset), lock all outbound requests to `isAllowedR2EndpointUrl` (`https://<account>.r2.cloudflarestorage.com`) with `redirect: 'manual'`, enforce bounded reads and gzip decompression (`MAX_R2_BOOK_BYTES`), and decode `ListObjectsV2` XML entities in a single regex pass (`XML_ENTITY_MAP`, `CWE-116` safe).
- **Design Rationale (`@rationale`)**:
  - Centralizing S3-compatible R2 SigV4 transport primitives into a zero-third-party-dependency module prevents duplicated cryptographic signing and allows standalone maintenance workflows such as `r2-content-scan.yml` to run on Node 24 without `npm ci`.
- **Governing Decisions (`@adr`)**: [ADR-083](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`scripts/build-dictionary-shards.js`](../../scripts/build-dictionary-shards.js), [`scripts/lib/catalog/format-reconciler.js`](../../scripts/lib/catalog/format-reconciler.js), [`scripts/lib/catalog/rdf-csv-parsers.js`](../../scripts/lib/catalog/rdf-csv-parsers.js), [`scripts/lib/r2-delta-planner.js`](../../scripts/lib/r2-delta-planner.js), …)
- **Cross-Boundary Coupling**: Env Vars: `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_SECRET_ACCESS_KEY` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/r2-sigv4.test.ts`](../../scripts/lib/r2-sigv4.test.ts) (5 tests)

#### [`scripts/lib/r2-sync-reporting.js`](../../scripts/lib/r2-sync-reporting.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Failure-ratio gating, bucket coverage banners, console summaries, and Markdown `$GITHUB_STEP_SUMMARY` formatters extracted from `scripts/sync-r2-assets.js`: `R2_MIN_ATTEMPTS_FOR_RATIO_FAIL`, `R2_MAX_FAILURE_RATIO`, `FULL_LEDGER_THRESHOLD`, `BULK_LEDGER_PREVIEW_ROWS`, `formatCompactBookTitle`, `formatActiveFormatsSummary`, `shouldFailR2SyncRun`, `formatR2CoverageBanner`, `formatR2RunReport`, `formatR2ConsoleSummary`, `appendR2StepSummary`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports and zero `exec`/`execSync`; sanitizes all dynamic cells in Markdown reports via `escapeMarkdownCell` and fails non-zero via `shouldFailR2SyncRun` on total or `>= 50%` infrastructure failures across `>= 5` attempts.
- **Design Rationale (`@rationale`)**:
  - Separates telemetry presentation and exit-status gating from SigV4 transport and `rsync` batch orchestration.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-r2-assets.js`](../../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/r2-sync-reporting.test.ts`](../../scripts/lib/r2-sync-reporting.test.ts) (3 tests)

#### [`scripts/lib/r2-sync-state.js`](../../scripts/lib/r2-sync-state.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Private Cloudflare R2 inventory scanning, object PUT/DELETE wrappers, and `_meta/r2-sync-state.json.gz` cooldown persistence helpers extracted from `scripts/sync-r2-assets.js`: `MAX_R2_STATE_BYTES`, `BOOK_OBJECT_KEY_REGEX`, `SYNC_STATE_OBJECT_KEY`, `scanR2BookInventory`, `putR2Object`, `deleteR2Object`, `pruneExpiredStateEntries`, `readR2SyncState`, `mergeMissingTimestampMaps`, `mergeR2SyncStates`, `clearBookTextCooldowns`, `writeR2SyncState`.
- **Behavioral Invariants (`@invariant`)**:
  - Leaf module with zero sibling imports and zero `exec`/`execSync`; enforces `MAX_R2_STATE_BYTES` (`8 MiB`), `redirect: 'manual'` SigV4 requests, 90-day missing-asset TTL pruning, and race-safe union merging (`mergeR2SyncStates`) so transient read errors never wipe cooldown state.
- **Design Rationale (`@rationale`)**:
  - Keeps Lock #1 scalar literal declarations physically in `scripts/sync-r2-assets.js` while isolating R2 object state management for direct hermetic unit testing.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/sync-r2-assets.js`](../../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/lib/r2-sync-state.test.ts`](../../scripts/lib/r2-sync-state.test.ts) (3 tests)

#### [`scripts/lib/sast-validators.js`](../../scripts/lib/sast-validators.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Strict 20-key barrel facade re-exporting stateless Babel AST header, CSP builder (`validateCspBuilderAst`), R2 SigV4 client (`validateR2ClientSecurityAst`), compiled Next routes manifest, npm lockfile/lifecycle/license SCA, GitHub Actions YAML security, Service Worker, env/privilege boundary, API route, redirect, public-domain filter, 4-layer Rule 9 auth-store/guest-wipe parity, circular `SECURITY.md` parity, dynamic legal/privacy/deletion disclosure parity, and live HTTP response validators from `scripts/lib/sast/{ast-utils,supply-chain-and-workflows,headers-csp-and-sw,runtime-boundaries,doc-and-legal-parity}.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `REQUIRED_SECURITY_HEADERS` (`X-Frame-Options: DENY`, `nosniff`, `same-origin` COOP, conditional `!isDev` HSTS, CSP directives with `worker-src 'self' blob:`, zero production `'unsafe-inline'` in `script-src`, and non-inverted `isDev`-gated `'unsafe-eval'` across both `next.config.ts` and `src/lib/csp.ts` via `validateCspBuilderAst`), private Cloudflare R2 host allowlisting + `redirect: 'manual'` + `isGlobalFetchCall` + zero PG host fallback via `validateR2ClientSecurityAst`, immutable 40-char commit-SHA `uses:` pinning, read-only top-level permissions, `write-all` ban, full-span `${{ ... }}` untrusted context & comment-resilient `run:` scanning, per-job zero-checkout `gh` `--repo`/`GH_REPO` scoping, `!cancelled()` gating alongside `always()`, `refs/heads/master` cache-publish protection, `release.yml` verification vs. write-job isolation, and Dependabot `cooldown` enforcement (`validateGitHubWorkflowSecurity`), banned `BANNED_LIFECYCLE_HOOKS` (including `'dependencies'`), mandatory HTTPS/SHA-512 SRI for non-bundled lockfile entries, & `BANNED_PACKAGE_LICENSES` (`GPL`/`AGPL`), `validateLiveHttpSecurityResponse` runtime response & per-request CSP nonce contracts, `auditSecurityDocumentationParity` (`SECURITY.md` marker/ESLint-rule/SAST-export/RLS-count/rsync `expectedBytes` + `.sha256` feed-integrity checks), `auditLegalDocumentationParity` (`privacy/page.tsx`, `copyright/page.tsx`, and `AccountDeleteModal.tsx` sync/cookie/cache/TTL and PGLAF non-affiliation parity), and fail-closed Babel AST validation across `validateServiceWorkerSecurity` (`/auth/`, `/api/`, `/covers/`, `/og/` isolation), `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst` (per-method rate-limit checks, HOF/specifier exports, & control-flow-dominating `isAllowedR2EndpointUrl` guards), `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateProxyAndAuthHardeningAst` (rejecting hardcoded falsy `secure` attributes), and `validateRule9AuthStoreParityAst` (`deleteAccount()` RPC error capture, non-store cache resets, and device-local `clearGuestDeviceData()`) without executing external shells.
- **Design Rationale (`@rationale`)**:
  - Isolating pure validators away from top-level CLI runners allows direct unit testing against intentionally vulnerable fixtures while keeping `Pass 0.75` and `Pass 7` fast and deterministic.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`scripts/lib/architecture/doc-syncers.js`](../../scripts/lib/architecture/doc-syncers.js), [`scripts/lib/verify/live-server-probe.js`](../../scripts/lib/verify/live-server-probe.js), [`scripts/lib/verify/pass05-secret-scanner.js`](../../scripts/lib/verify/pass05-secret-scanner.js), [`scripts/lib/verify/pass5-release-and-freshness.js`](../../scripts/lib/verify/pass5-release-and-freshness.js), …)
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/sast/doc-and-legal-parity.js`, `scripts/lib/sast/headers-csp-and-sw.js`, `scripts/lib/sast/runtime-boundaries.js`, `scripts/lib/sast/supply-chain-and-workflows.js`
- **Test Contract**: [`scripts/lib/sast-validators.test.ts`](../../scripts/lib/sast-validators.test.ts) (31 tests)

#### [`scripts/lib/sast/ast-utils.js`](../../scripts/lib/sast/ast-utils.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-0 Babel 8 AST traversal and expression-inspection primitives exporting `parseSecurityModuleAst`, `unwrapTsExpressions`, `getAstStringLiteralValue`, `getAstPropertyName`, `getMemberPropertyName`, `getCallCalleeParts`, `visitAstNodes`, `isAstFunctionNode`, `collectModuleFunctionsMap`, `collectReachableFunctionNodes`, `expressionContainsSubnode`, `isProcessEnvMemberExpr`, and `collectExprIdentifierNames`.
- **Behavioral Invariants (`@invariant`)**:
  - Stay purely functional and side-effect-free with zero imports from sibling `scripts/lib/sast/*` modules or `sast-validators.js`, unwrap TypeScript assertions cleanly without losing nested AST nodes, and never execute inspected source code.
- **Design Rationale (`@rationale`)**:
  - Centralizing shared Babel AST helpers in Layer 0 prevents horizontal imports between Service Worker/CSP and Env/Proxy SAST modules while keeping the public `sast-validators.js` barrel strictly limited to its 20 documented exports.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`scripts/lib/sast/doc-and-legal-parity.js`](../../scripts/lib/sast/doc-and-legal-parity.js), [`scripts/lib/sast/headers-csp-and-sw.js`](../../scripts/lib/sast/headers-csp-and-sw.js), [`scripts/lib/sast/runtime-boundaries.js`](../../scripts/lib/sast/runtime-boundaries.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/sast/ast-utils.test.ts`](../../scripts/lib/sast/ast-utils.test.ts) (2 tests)

#### [`scripts/lib/sast/doc-and-legal-parity.js`](../../scripts/lib/sast/doc-and-legal-parity.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 security and legal documentation parity auditors exporting `auditSecurityDocumentationParity` and `auditLegalDocumentationParity`.
- **Behavioral Invariants (`@invariant`)**:
  - Verify circular symbol/table/feed coverage in `SECURITY.md` and dynamic `/privacy`, `/terms`, `/copyright`, and `AccountDeleteModal` technical/erasure disclosure alignment, importing AST parsing downward solely from `./ast-utils`.
- **Design Rationale (`@rationale`)**:
  - Keeping documentation parity rules isolated from code/header SAST engines simplifies maintenance while preserving exact Pass 5 enforcement.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/sast-validators.js`](../../scripts/lib/sast-validators.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/sast/ast-utils.js`
- **Test Contract**: [`scripts/lib/sast/doc-and-legal-parity.test.ts`](../../scripts/lib/sast/doc-and-legal-parity.test.ts) (1 test)

#### [`scripts/lib/sast/headers-csp-and-sw.js`](../../scripts/lib/sast/headers-csp-and-sw.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 HTTP security header, Content-Security-Policy, and Service Worker validators exporting `REQUIRED_SECURITY_HEADERS`, `validateNextConfigSecurityHeadersAst`, `validateNextBuildHeaderManifest`, `validateCspBuilderAst`, `validateServiceWorkerSecurity`, and `validateLiveHttpSecurityResponse`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce all 7 OWASP HTTP security headers, strict nonce/static dual CSP directives, safe same-origin `GET`-only Service Worker caching boundaries, and default `rootDir` resolved three levels up (`path.resolve(__dirname, '../../..')`), importing AST utilities downward solely from `./ast-utils`.
- **Design Rationale (`@rationale`)**:
  - Grouping header, CSP, live-probe, and Service Worker invariants separates browser-policy SAST checks from API/auth/supply-chain rules with zero circular imports.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/sast-validators.js`](../../scripts/lib/sast-validators.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/sast/ast-utils.js`
- **Test Contract**: [`scripts/lib/sast/headers-csp-and-sw.test.ts`](../../scripts/lib/sast/headers-csp-and-sw.test.ts) (2 tests)

#### [`scripts/lib/sast/runtime-boundaries.js`](../../scripts/lib/sast/runtime-boundaries.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 runtime security boundary AST validators exporting `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst`, `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateRule9AuthStoreParityAst`, `validateProxyAndAuthHardeningAst`, and `validateR2ClientSecurityAst`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce env/service-role isolation, route rate-limiter and anti-SSRF guards, origin-locked redirects, `copyright=false` public-domain filtering, 4-layer Rule-9 deletion/wipe parity, proxy header stripping & auth hardening, and private R2 SigV4 safety strictly via downward imports from `./ast-utils`.
- **Design Rationale (`@rationale`)**:
  - Consolidating all source-AST runtime boundary audits into one cohesive domain module keeps `sast-validators.js` as a clean 20-key barrel without changing any intra-module validator semantics.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/sast-validators.js`](../../scripts/lib/sast-validators.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/sast/ast-utils.js`
- **Test Contract**: [`scripts/lib/sast/runtime-boundaries.test.ts`](../../scripts/lib/sast/runtime-boundaries.test.ts) (1 test)

#### [`scripts/lib/sast/supply-chain-and-workflows.js`](../../scripts/lib/sast/supply-chain-and-workflows.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 supply-chain and GitHub Actions security validators exporting `BANNED_LIFECYCLE_HOOKS`, `BANNED_PACKAGE_LICENSES`, `ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES`, `validatePackageLockAndLifecycle`, and `validateGitHubWorkflowSecurity`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce SHA-512 lockfile integrity, HTTPS registry URLs, copyleft license bans, `ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES` / banned lifecycle scripts, 40-char commit-SHA Action pinning, read-only top-level workflow permissions, `persist-credentials: false`, `always() && !cancelled()`, Dependabot `cooldown`, `catalog-sync.yml` `--require-checksum`/`refs/heads/master`, `release.yml` write-job isolation, per-job comment-stripped `workflow_run` `head_sha` `head_repository.full_name == github.repository` enforcement, per-job comment-stripped `workflow_dispatch` secret-bearing `if: github.ref == 'refs/heads/master'` gating, and default `rootDir` resolved three levels up (`path.resolve(__dirname, '../../..')`) with zero `child_process` usage.
- **Design Rationale (`@rationale`)**:
  - Isolating supply-chain and CI YAML security audits into a dedicated module keeps Pillar 1 checks readable and independently unit-testable behind the 20-key `sast-validators.js` barrel.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/sast-validators.js`](../../scripts/lib/sast-validators.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/sast/supply-chain-and-workflows.test.ts`](../../scripts/lib/sast/supply-chain-and-workflows.test.ts) (4 tests)

#### [`scripts/lib/schema-workflow-parser.js`](../../scripts/lib/schema-workflow-parser.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Deterministic PostgreSQL DDL (`extractSqlSchemaEntities` with per-table column catalogs) and GitHub Actions YAML workflow (`extractWorkflowTriggerBranches`, `parseSingleWorkflowYaml`, `extractWorkflowSpecCatalog` returning all `crons`, `push`/`pull_request` branches, `workflow_run` workflows/branches, and Dependabot `cooldownDays`) parsers extracted from `scripts/lib/ast-parser.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Extract SQL tables, explicit per-table `tableColumns` sets, indexes, triggers (both `FOR EACH ROW` and `REFERENCING ... FOR EACH STATEMENT` transition-table triggers), functions via balanced parenthesis scanning (including per-function `params` `{ name, hasDefault }` and `RETURNS TABLE` `returnColumns`), and `delete_current_user` cascade tables cleanly from `supabase/schema.sql`; extract every `on.schedule` cron entry (`crons` alongside legacy `cron`), `on.workflow_run` (`workflowRunWorkflows`, `workflowRunBranches`), permissions, timeouts, secrets, and SHA-pinned actions across `.github/workflows/*.yml`.
- **Design Rationale (`@rationale`)**:
  - Moving non-Babel SQL DDL and YAML workflow scanners out of `ast-parser.js` into a standalone helper cuts monolith size while consolidating schema column extraction and multi-cron parsing across generators and verifiers.
- **Governing Decisions (`@adr`)**: [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/schema-workflow-parser.test.ts`](../../scripts/lib/schema-workflow-parser.test.ts) (6 tests)

#### [`scripts/lib/verify/live-server-probe.js`](../../scripts/lib/verify/live-server-probe.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Loopback HTTP security smoke probe exporting `allocateFreeLoopbackPort`, `sendLoopbackHttpProbe`, `stopChildProcessGracefully`, and `probeCompiledNextServer` for Pass 7 verification of compiled Next.js production builds.
- **Behavioral Invariants (`@invariant`)**:
  - Spawn Next.js strictly via `spawn(process.execPath, ..., { shell: false })` bound to `127.0.0.1`, validate responses through `validateLiveHttpSecurityResponse` from `../sast-validators`, tear down child processes deterministically in `finally`, and never use `exec` or `execSync`.
- **Design Rationale (`@rationale`)**:
  - Isolating ephemeral loopback server probing keeps `verify-build.js` focused on pass orchestration while making probe primitives directly unit-testable.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/verify-build.js`](../../scripts/verify-build.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/sast-validators.js`
- **Test Contract**: [`scripts/lib/verify/live-server-probe.test.ts`](../../scripts/lib/verify/live-server-probe.test.ts) (3 tests)

#### [`scripts/lib/verify/pass05-secret-scanner.js`](../../scripts/lib/verify/pass05-secret-scanner.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layer-1 Pass 0.5 security verification helper exporting `SECRET_PATTERNS`, `FORBIDDEN_FILE_REGEX`, `FORBIDDEN_ENV_FILE_REGEX`, `FORBIDDEN_OS_ARTIFACT_REGEX`, `ALLOWED_ROOT_TS_FILES`, `MAX_WORKSPACE_FILE_BYTES`, `RUNTIME_PLATFORM_ENV_VARS`, `AUDITED_ROOT_CONFIG_FILES`, `SERVER_ONLY_TARGETS`, `FORBIDDEN_EXTERNAL_SERVER_PACKAGES`, `scanFileContentForSecretsAndControls`, `auditTransitiveClientServerBoundaries`, and `runPass05SecretScan`.
- **Behavioral Invariants (`@invariant`)**:
  - Use shell-free `execFileSync('git', ['ls-files'], { shell: false })` when inspecting tracked files (zero `execSync`/`exec`), reject exposed credentials, Trojan Source BiDi / zero-width control characters, `service_role` JWT payloads, tracked `.env*`/`.pem`/`.sqlite` artifacts, oversized files (`> 5 MB`), undocumented `process.env.*` variables via `validateEnvAndPrivilegeBoundariesAst`, and direct/transitive client-to-server AST dependency leaks without self-scanning excluded scanner files.
- **Design Rationale (`@rationale`)**:
  - Isolating Pass 0.5 scanning logic from the `scripts/verify-build.js` CLI runner enables deterministic, hermetic Vitest coverage across every secret pattern, Unicode control check, `.gitignore` guard, and transitive client-to-server boundary leak without triggering full build verification.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/verify-build.js`](../../scripts/verify-build.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast-parser.js`, `scripts/lib/sast-validators.js`
- **Test Contract**: [`scripts/lib/verify/pass05-secret-scanner.test.ts`](../../scripts/lib/verify/pass05-secret-scanner.test.ts) (4 tests)

#### [`scripts/lib/verify/pass5-docs-and-architecture.js`](../../scripts/lib/verify/pass5-docs-and-architecture.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pass 5 Gate 6 semantic documentation and architecture parity module exporting `countRepoTestSuites` and `validateSemanticDocsAndArchitectureParity`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce valid `npm run` commands, relative links, dead-path bans, GitHub template parity, V8 threshold/suite/index/jurisdiction count parity, bidirectional `docs/ARCHITECTURE.md`↔`docs/architecture/*.md` TOC & corpus parity, Service Worker `CACHE_NAME`/version parity across architecture corpus, `README.md`, and `docs/INFRASTRUCTURE.md`, Mermaid diagram validity, workflow/cron/SHA-pin parity, and `ci.yml` generated-artifact circular parity + mandatory `.husky/pre-commit` (`approval-gate.js`, `verify-build.js`/`security:audit`, `typecheck`, `lint`) and optional `.husky/pre-push` (full `verify-build.js` without `--security-only`/`--fast`) bindings with zero `exec`/`execSync` calls.
- **Design Rationale (`@rationale`)**:
  - Isolating the 970-line Gate 6 semantic parity suite keeps `verify-build.js` maintainable and allows direct fixture testing of `countRepoTestSuites` and doc parity rules.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/verify-build.js`](../../scripts/verify-build.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/approval-gate.js`, `scripts/lib/ast-parser.js`
- **Test Contract**: [`scripts/lib/verify/pass5-docs-and-architecture.test.ts`](../../scripts/lib/verify/pass5-docs-and-architecture.test.ts) (7 tests)

#### [`scripts/lib/verify/pass5-release-and-freshness.js`](../../scripts/lib/verify/pass5-release-and-freshness.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pass 5 Gates 7–8 release, freshness, and circular parity module exporting `compareSemVer`, `validateWorkingTreeFreshness`, and `validateReleaseAndParityGates`.
- **Behavioral Invariants (`@invariant`)**:
  - Query Git status strictly via `execFileSync('git', ['status', '--porcelain'], { shell: false })` (zero `exec`/`execSync`), enforce 6-file SemVer & badge parity, `[Unreleased]`-aware changelog parsing and validation, `>= 1` bullets/release (`<= 1,200` chars/bullet), full-changelog `latestAdrId` citations, circular `SECURITY.md` and dynamic legal/erasure disclosure parity, `T3` `package.json` script documentation/`scriptMetaMap` parity, and optional `advisoryOnly` Gate 7 mode for `--security-only` mid-development runs.
- **Design Rationale (`@rationale`)**:
  - Separating release/freshness gates from graph/schema gates completes the modular Pass 5 decomposition while satisfying `bookarium-security` Lock #2.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/verify-build.js`](../../scripts/verify-build.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/generate-changelog.js`, `scripts/lib/ast-parser.js`, `scripts/lib/sast-validators.js`
- **Test Contract**: [`scripts/lib/verify/pass5-release-and-freshness.test.ts`](../../scripts/lib/verify/pass5-release-and-freshness.test.ts) (5 tests)

#### [`scripts/lib/verify/pass5-schema-and-graph.js`](../../scripts/lib/verify/pass5-schema-and-graph.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pass 5 Gates 1–5 verification module exporting `validateGovernanceAndAdrLedger`, `validateCoLocatedTestSuites`, `validateSqlTsSchemaParity`, and `validateGraphContractsAndTouchpoints`.
- **Behavioral Invariants (`@invariant`)**:
  - Validate mandatory governance docs, contiguous ADR ledger schema & `ADR-093+` hygiene, 1:1 co-located test suites outside `STANDALONE_RUNNER_SCRIPTS`, 1:1 SQL↔TS table/column/RPC parity, zero circular/parse-error/layer-violation/orphan modules, `PROTECTED_CONTRACTED_MODULES` contracts, and `SYSTEM_CONTRACTS.md` parity with zero `exec`/`execSync` calls.
- **Design Rationale (`@rationale`)**:
  - Decomposing Pass 5 Gates 1–5 out of the 2,185-line `pass5AdrValidation` monolith keeps each invariant cohesive and independently testable.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/verify-build.js`](../../scripts/verify-build.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast-parser.js`
- **Test Contract**: [`scripts/lib/verify/pass5-schema-and-graph.test.ts`](../../scripts/lib/verify/pass5-schema-and-graph.test.ts) (2 tests)

#### [`scripts/lib/verify/sql-security-validator.js`](../../scripts/lib/verify/sql-security-validator.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure comment-stripped PostgreSQL DDL and security-audit engine exporting `stripSqlComments`, `extractSqlFunctions`, and `validateSqlSchemaSecurity`.
- **Behavioral Invariants (`@invariant`)**:
  - Strip single-line, block, and dollar-quoted SQL comments safely before auditing RLS enablement, DDL/policy/trigger idempotency, InitPlan `(select auth.uid())` predicates, write-policy isolation, `SECURITY DEFINER` `SET search_path = ''`, `REVOKE EXECUTE`, and Rule-9 account-deletion parity with zero I/O or `child_process` usage.
- **Design Rationale (`@rationale`)**:
  - Extracting pure SQL parsing out of `verify-build.js` enables direct unit testing and shrinks the main 7-Gateway runner while preserving all `verify-build.js` exports.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/verify-build.js`](../../scripts/verify-build.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/verify/sql-security-validator.test.ts`](../../scripts/lib/verify/sql-security-validator.test.ts) (3 tests)

#### [`scripts/open-browser.js`](../../scripts/open-browser.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Cross-platform development CLI utility exporting `DEFAULT_DEV_URL`, `ALLOWED_LOCAL_HOSTS`, `SAFE_DEV_PATH_REGEX`, `sanitizeLocalDevUrl`, `resolveBrowserCommand`, `launchBrowser`, and `startOpenBrowser`.
- **Behavioral Invariants (`@invariant`)**:
  - Restrict launched URLs to `http:`/`https:` loopback origins (`localhost`, `127.0.0.1`, `[::1]`) with credential/query/hash stripping and strict `/[A-Za-z0-9/_.-]*` paths, invoke OS browser launchers exclusively via shell-free `spawn(..., { shell: false })`, and guard polling behind `require.main === module` so unit imports stay side-effect-free.
- **Design Rationale (`@rationale`)**:
  - Constraining `process.argv[2]` to sanitized loopback URLs and avoiding shell interpreters eliminates command-injection and arbitrary-URL launch risks during `npm run dev:open` / `npm run dev:all`.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/open-browser.test.ts`](../../scripts/open-browser.test.ts) (4 tests)

#### [`scripts/plan-impact.js`](../../scripts/plan-impact.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Read-only planning and post-execution impact analyzer mapping target repository paths (explicit CLI args or live `git` working-tree diffs) to `PLAN_TEMPLATE.md` triggers (`T1`–`T6`), Stage `4a` generator/verifier hits, Stage `4c` editable guide hits, `CODEBASE_MAP.md` subsystems/diagrams, `@adr` contracts, and 1:1 co-located test expectations.
- **Behavioral Invariants (`@invariant`)**:
  - Never modify repository files, execute network calls, or pass CLI arguments into subprocesses (`execFileSync('git', ...)` runs strictly with static literal arguments and `{ shell: false }`); normalize and confine all file reads inside `rootDir`, deriving script/doc/CI inventories dynamically with zero hardcoded repo counts or file lists.
- **Design Rationale (`@rationale`)**:
  - Replaces manual Stage `0b` / Stage `5b` grep sweeps with a deterministic, sub-second, self-maintaining manifest so documentation, generator lookup maps, and co-located test updates are never omitted during planning or execution.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/ast-parser.js`
- **Test Contract**: [`scripts/plan-impact.test.ts`](../../scripts/plan-impact.test.ts) (9 tests)

#### [`scripts/purge-vercel-cache.js`](../../scripts/purge-vercel-cache.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Post-ingestion and R2 CDN invalidation CLI purging tagged Vercel Edge Cache and Next.js Data Cache entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`, `book-og`, `books-metadata`, `sitemap`, `taxonomies`, and surgical `book:<id>`/`cover:<id>` tags).
- **Behavioral Invariants (`@invariant`)**:
  - Exit with status `0` cleanly (`skipped: true`) whenever `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` is absent or `--dry-run` is active, so community forks and credential-free local runs never fail.
  - Allowlist cache tag formats strictly against `VALID_TAG_REGEX`, enforce `ALLOWED_PURGE_TARGETS` (`production` | `preview`), default to SWR `invalidate-by-tags` (opt-in `--hard-delete` for `dangerously-delete-by-tags`), chunk requests at `MAX_TAGS_PER_PURGE_REQUEST = 16`, apply bounded `Retry-After` / exponential retries (`<= 5` retries) on `429`/`5xx`, and log unified `H2` status markdown (`## 🧹 Vercel Edge Cache Purge`) to `$GITHUB_STEP_SUMMARY`.
- **Design Rationale (`@rationale`)**:
  - Prevents stale Vercel Edge cache entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`) after Sunday catalog/R2/quote/translation syncs or manual R2 overwrites/deletions while preserving zero-key fork safety and explicit CI observability.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Env Vars: `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/purge-vercel-cache.test.ts`](../../scripts/purge-vercel-cache.test.ts) (7 tests)

#### [`scripts/scan-r2-content.js`](../../scripts/scan-r2-content.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-dependency read-only Cloudflare R2 content integrity scanner listing `books/<id>.txt.gz` objects via AWS SigV4 `ListObjectsV2` (or targeted `--ids`) and scanning gunzipped payloads for unwanted or injected terms (`asiafilm` default) without touching Vercel, Supabase, or Project Gutenberg mirrors.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `assertValidR2ConfigIfPresent` (clean `exit 0` skip when all 4 `R2_*` vars are unset, fail-fast on partial or malformed configs), lock key scope to `ALLOWED_SCAN_PREFIXES` (`books/`), match terms strictly via literal `String.prototype.indexOf` (`CWE-1333` ReDoS-safe, never `new RegExp()` on CLI input), cap concurrent `GetObject` streams (`MAX_SCAN_CONCURRENCY = 64`), enforce `MAX_R2_BOOK_BYTES` (`15 MB`) bounded gzip reads via `scripts/lib/r2-sigv4.js`, suppress progress chatter cleanly under `--json` while driving TTY/CI heartbeat + live match alerts + `MAX_INLINE_SCAN_ERRORS`-capped error logs via `scripts/lib/cli-progress.js`, and escape matched snippets, keys, `--terms`, and `--prefix` (`escapeMarkdownCell`) inside `$GITHUB_STEP_SUMMARY`.
- **Design Rationale (`@rationale`)**:
  - Scanning directly against private Cloudflare R2 via zero-dependency Node 24 built-ins eliminates `npm ci` workflow overhead, incurs zero R2 egress, consumes `< 0.8%` of the monthly Class B free quota across 78k books (`0` under `--dry-run`), isolates audit runs completely from production Next.js and PostgreSQL compute, and gives operators real-time discovery/scan progress and instant hit feedback without dumping 78k lines.
- **Governing Decisions (`@adr`)**: [ADR-083](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-progress.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/scan-r2-content.test.ts`](../../scripts/scan-r2-content.test.ts) (6 tests)

#### [`scripts/sync-featured-quotes.js`](../../scripts/sync-featured-quotes.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Bounded Two-Tier quote extraction orchestrator delegating extraction, pool windowing, and reporting to `scripts/lib/quotes/{quote-extractor,quote-pool-window,quote-reporting}.js` to maintain the `Top 500 Popular + Rolling 64 Most Recent` JSONB spread pool in `public.books.quotes`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict Cloudflare R2-only text retrieval (`books/<id>.txt.gz` via `fetchBookTextFromR2`, `0s` delay, zero Project Gutenberg mirror scraping fallback), failing fast when partial/malformed `R2_*` credentials exist or when `R2_*` is unconfigured (`assertValidR2ConfigIfPresent`), failing non-zero via `shouldFailFeaturedQuotesRun` when `failed > 0 && (updated === 0 || failed / (updated + failed) >= 0.5)`, and recording uncached R2 volumes as non-sentinel `r2-miss` skips without writing false `[]`/placeholder entries or counting failures, while enforcing `MAX_BOOK_TEXT_BYTES` (`15 MB`) text limit, `row.copyright !== true` exclusion across both automated Two-Tier pools and manual `--ids` runs, 1-item sentinel guard (`buildSentinelQuoteSpread`) when available R2 text yields 0 extractable spreads, and clean `$GITHUB_STEP_SUMMARY` Markdown telemetry (`formatRunReport`).
  - Query quoted pool membership strictly via Primary-Key chunked `.in('id', chunk).neq('quotes', '[]')` (`books_pkey`) or partial index `idx_books_with_quotes_popular`, and prune out-of-window surplus via Option-A 1-for-1 sliding window up to `DEFAULT_MAX_PRUNE_PER_RUN` (`2,000`).
- **Design Rationale (`@rationale`)**:
  - Keeps database `quotes` footprint bounded (`<= 564` active books / ~2 MB), eliminates 100% of automated HTTP mirror scraping against Project Gutenberg servers during CI quote extraction, avoids 78k-row PostgreSQL statement timeouts, and ensures uncached volumes cleanly retry on later runs after `r2:sync` populates R2.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Env Vars: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · Helpers: `scripts/lib/cli-common.js`, `scripts/lib/cli-progress.js`, `scripts/lib/quotes/quote-extractor.js`, `scripts/lib/quotes/quote-pool-window.js`, `scripts/lib/quotes/quote-reporting.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/sync-featured-quotes.test.ts`](../../scripts/sync-featured-quotes.test.ts) (21 tests)

#### [`scripts/sync-gutenberg-catalog.js`](../../scripts/sync-gutenberg-catalog.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Weekly streaming ingestion orchestrator delegating RDF/CSV parsing, snapshot caching, taxonomy aggregation, and format reconciliation to `scripts/lib/catalog/{rdf-csv-parsers,snapshot-cache,taxonomy-aggregator,format-reconciler}.js` while owning feed acquisition, circuit breakers, and `public.books` / `public.catalog_taxonomies` upserts.
- **Behavioral Invariants (`@invariant`)**:
  - Acquire official `pg_catalog.csv.gz` and `rdf-files.tar.bz2` archives via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, default `auto`, `redirect: 'manual'` with `<= 3` hops validated against `ALLOWED_OFFICIAL_PG_FEED_HOSTS`, HTTPS-only, empty credentials/port via `assertAllowedOfficialPgFeedUrl`, `Bookarium-Gatekeeper/1.0` User-Agent, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection, wire `SHA-256`) with automatic failover to multi-host port-873 `rsync` `::gutenberg-epub/feeds/` transfers (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` via `scripts/lib/gutenberg-rsync.js`, defaulting to `--rsync-host=auto` with `--list-only` newest-`mtime` freshness ranking, `ftp.ibiblio.org` tie-break priority, and `30s` CI progress heartbeats), pipe live speed/ETA telemetry into `scripts/lib/cli-progress.js`, abort throttled mirrors (`< 64 KB/s` past `FEED_THROTTLE_WARMUP_MS` with failover), enforce fail-closed `tar`/`gunzip` exit checks, extract `<pgterms:downloads>`, RDF `<pgterms:file>` `pg_formats` (`txt`, `epub`, `html_zip`), and `<dcterms:rights>` via a fail-closed public-domain allowlist (`isRdfCopyrightedNotice` flagging any non-empty notice lacking explicit `public domain`/`not copyrighted` clearance as `copyright: true`), resolve initial `content_format` honoring `--formats` / `--auto-fallback` (`txt` / `epub` / `html_zip` / `none`) and reconcile post-R2 uploads via `--reconcile-formats=r2-format-report.json`, preserve cached and live DB `copyright` flags when RDF feeds are unavailable (including under `--update-existing`), and defer unverified brand-new books during unexpected RDF outages (`reconcileBatchWithoutRdfRights`).
  - Diff in RAM against `gutenberg-catalog-cache.json.gz` (skipping minor weekly `download_count` jitter via `hasSignificantDownloadCountChange` — persisting only `0 <-> >0`, `>= 50` & `>= 5%`, or `>= 500` deltas to curb MVCC heap/GIN bloat while preserving the existing DB/cached `download_count` in `nextSnapshotBooksById` for skipped rows so sub-threshold weekly deltas accumulate accurately and preserving cached `download_count` when RDF counts are absent — emitting companion `.sha256` sidecars verified via `crypto.timingSafeEqual` on restore, enforcing `--require-checksum` when supplied, bounding decompressed CSV/RDF/snapshot payloads via `MAX_CSV_UNCOMPRESSED_BYTES`, `MAX_RDF_UNCOMPRESSED_BYTES`, and `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, preserving existing `quotes` column on `ignoreDuplicates: false` upserts, and stripping deprecated `formats`, `media_type`, and `content` fields before `.upsert()`), aggregate full-run taxonomies into `public.catalog_taxonomies` (`MIN_TAXONOMY_BOOK_COUNT = 3`, `MAX_AUTHOR_TAXONOMIES = 500`, skipping stale pruning on `--limit`/`--languages` runs) via 2-pass `buildCatalogTaxonomyRows` computing bounded nullable `stats JSONB` for winning top-`MAX_AUTHOR_TAXONOMIES` authors (incl. uncapped `distinctLanguages`) plus all winning `category` and `reading_list` collections and emitting all `58` fixed `genre`/`language`/`era` hub count rows (`stats: null`) plus `1` global `kind = 'corpus', slug = 'global'` snapshot row, emit `--diff-output=quote-diff.json` for zero-scan downstream quote sync, and write Markdown-escaped unified `H2` `$GITHUB_STEP_SUMMARY` integrity reports (`appendCatalogStepSummary` including PD format breakdown/withdrawn/duration + `appendFormatReconciliationStepSummary` reporting final patched snapshot SHA-256).
  - Gate withdrawn-book deletion (`reconcileWithdrawnCatalogBooks`) behind `MIN_ACTIVE_CATALOG_FOR_PRUNE`, `MAX_WITHDRAWN_PRUNE_PER_RUN`, and `PROTECTED_HERO_BOOK_IDS`.
- **Design Rationale (`@rationale`)**:
  - Fetches fresh daily bulk catalog archives from Project Gutenberg's officially published `/cache/epub/feeds/` HTTPS endpoint (strictly the 2 compressed feed files, never HTML/book pages) while failing over cleanly to multi-host port-873 `rsync` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` with `30s` CI progress heartbeats) so weekly syncs complete in seconds rather than stalling silently on stale mirrors, prevents copyrighted Project Gutenberg titles from bypassing US public-domain filters, detects truncated/corrupted archives fail-closed, keeps bulk book/cover R2 sync strictly `rsync`-only and runtime `src/` strictly R2-only, pre-aggregates taxonomy counts off-database to protect Free Tier quotas, and eliminates retired column writes from PostgREST upserts and cache snapshots.
- **Governing Decisions (`@adr`)**: [ADR-040](../decisions/adr-036-065.md), [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · Helpers: `scripts/lib/catalog/format-reconciler.js`, `scripts/lib/catalog/rdf-csv-parsers.js`, `scripts/lib/catalog/snapshot-cache.js`, `scripts/lib/catalog/taxonomy-aggregator.js`, `scripts/lib/cli-common.js`, `scripts/lib/cli-progress.js`, `scripts/lib/gutenberg-rsync.js`
- **Test Contract**: [`scripts/sync-gutenberg-catalog.test.ts`](../../scripts/sync-gutenberg-catalog.test.ts) (43 tests)

#### [`scripts/sync-r2-assets.js`](../../scripts/sync-r2-assets.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Automated Cloudflare R2 delta synchronization orchestrator delegating state merging, delta planning, and step-summary reporting to `scripts/lib/r2-{sync-state,delta-planner,sync-reporting}.js` while managing `books/<id>.txt.gz`, multi-format fallback archives (`books/<id>.epub`, `books/<id>.html.zip`), `covers/<id>.jpg`, and `_meta/r2-sync-state.json.gz` via zero-dependency AWS Signature V4 S3 calls and targeted multi-host `rsync --files-from` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` + Windows `wsl-rsync`) with zero bulk HTTPS mirror scraping.
- **Behavioral Invariants (`@invariant`)**:
  - Unconditionally enforce `copyright !== true` (`Rule 2/4`) on all R2 uploads and fail closed on manual `--ids=` runs whenever catalog metadata (snapshot or Supabase) is missing or an ID is absent from verified `eligibleBooks` (`skippedUnverifiedIds`, never synthesizing `{ copyright: false }`), enforce `MIN_ACTIVE_CATALOG_FOR_PRUNE` before pruning withdrawn IDs across all `BOOK_OBJECT_KEY_REGEX` extensions (`.txt.gz`, `.epub`, `.html.zip`, bounded by `DEFAULT_MAX_PRUNE_PER_RUN` unless `--force-prune`), fail fast via `assertValidR2ConfigIfPresent` on partial or malformed `R2_*` configs while exiting `0` cleanly when all `R2_*` variables are unset, prevent transient `_meta/r2-sync-state.json.gz` read errors or `rsync` transport faults from wiping/poisoning 90-day missing cooldowns (union-merging remote state before writes and flushing state cleanly in `try ... finally` alongside mid-batch `isOverBudget` checks), rotate failing `rsync` batches across `RSYNC_HOSTS` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`) via `resolveRsyncHostOrder` (`--rsync-host=auto|aleph|ibiblio`) and automatically promote `aleph.gutenberg.org` under `--rsync-host=auto` via `--list-only --no-motd` `pg_catalog.csv.gz` freshness probing (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`) whenever strictly newer, validate `manifestFile`/`remoteSource` operands + emit `--` end-of-options and `--max-size=` transfer bounds (`MAX_R2_COVER_BYTES` on covers-only Pass 1, `MAX_RSYNC_TEXT_WIRE_BYTES` on text passes, `MAX_R2_ARCHIVE_BYTES` on Pass 3) paired with pre-read `stat.size` checks (`readVerifiedLocalBatchFileStatus`) and Markdown table escaping in `$GITHUB_STEP_SUMMARY`, honor `--formats`, `--auto-fallback` / `--no-auto-fallback`, `--format-report-out`, and `!hasTxtInR2` anti-bloat guards while gating both Pass 1/2 `.txt` probes (bypassed on `--force`/`--recheck-missing`) and Pass 3 rich fallback independently on RDF `pg_formats` + `unrecoverableTexts` (90-day cooldown bypassed by `--force`/`--recheck-missing`), sub-chunking Pass 3 at `RICH_FALLBACK_BATCH_SIZE` (`25`), skipping empty Pass 1 `manifest.txt` handshakes, streaming `rsync --progress` telemetry into `cli-progress.js` heartbeats + per-book stdout status lines, and reporting accurate `Readable Catalog` + `Catalog Metadata Cache` + per-format deletion telemetry alongside `content_format = 'none'` reconciliation on oversized `.txt`-only misses while capping rich fallback archives at `MAX_R2_ARCHIVE_BYTES` with `isValidZipBuffer` (`PK\x03\x04` magic-byte) verification, request canonical `pg<id>.txt` (dropping retired `pg<id>.txt.utf8`) in `::gutenberg-epub` manifests and normalize legacy non-UTF-8 text payloads via `normalizeTextBufferToUtf8` (`windows-1252` -> UTF-8, re-enforcing `MAX_R2_BOOK_BYTES`) before gzipping, require native or WSL `rsync` cleanly inside `resolveTransferEngine` (zero HTTPS mirror scraping fallback), parallelize `putR2Object` writes via `DEFAULT_R2_PUT_CONCURRENCY` (`8`), emit conditional purge tags (`--purge-tags-file`) strictly for deleted or `--force`-overwritten assets, fail non-zero via `shouldFailR2SyncRun` on total or `>= 50%` infrastructure failures, decode `ListObjectsV2` XML entities in a single pass via `XML_ENTITY_MAP` (`CWE-116` safe), validate R2 endpoints strictly via `isAllowedR2EndpointUrl` with `redirect: 'manual'` and bounded payload limits (`MAX_R2_BOOK_BYTES`, `MAX_R2_ARCHIVE_BYTES`, `MAX_R2_COVER_BYTES`), and invoke `rsync`/`wsl` strictly with `{ shell: false }`.
- **Design Rationale (`@rationale`)**:
  - Scanning private R2 prefixes with `ListObjectsV2` consumes ~157 Class A operations across ~78,000 books without requiring SQL indexes, sharing zero-dependency SigV4 transport helpers in `scripts/lib/r2-sigv4.js`, targeted `rsync --files-from` with automatic multi-host failover (`ftp.ibiblio.org` fastest primary to `aleph.gutenberg.org` failover, or `--rsync-host=aleph` when pinned) requesting canonical `pg<id>.txt` and normalizing legacy `ISO-8859-1`/`Windows-1252` fallback texts to UTF-8 complies strictly with Project Gutenberg Robot Access & Mirroring policies without bulk HTTP requests or browser mojibake, state read-fail guards + union merges prevent concurrent `catalog-sync`/`r2-sync` cooldown corruption, and prioritizing `PRIORITY_HERO_BOOK_IDS` followed by `download_count DESC` accelerates Quote Pool and classic asset readiness.
- **Governing Decisions (`@adr`)**: [ADR-083](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-085](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL` · Helpers: `scripts/lib/cli-common.js`, `scripts/lib/cli-progress.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/lib/r2-delta-planner.js`, `scripts/lib/r2-sigv4.js`, `scripts/lib/r2-sync-reporting.js`, `scripts/lib/r2-sync-state.js`
- **Test Contract**: [`scripts/sync-r2-assets.test.ts`](../../scripts/sync-r2-assets.test.ts) (21 tests)

#### [`scripts/verify-build.js`](../../scripts/verify-build.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: 7-Gateway Closed-Loop Quality Engine orchestrator delegating Pass 0.5 secret/boundary scanning, SQL security, live loopback HTTP probes, and Pass 5 checks to `scripts/lib/verify/{pass05-secret-scanner,sql-security-validator,live-server-probe,pass5-schema-and-graph,pass5-docs-and-architecture,pass5-release-and-freshness}.js` across secret/boundary scans (`Pass 0.5`), 7-Pillar SAST with single-pass `npm audit --json` & offline license SCA (`Pass 0.75`), TypeScript (`Pass 1`), V8 coverage thresholds (`Pass 3`), zero-spawn MSW API/query/route verification from `coverage/test-results.json` (`Pass 2`), DAG-ordered living docs sync (`Pass 4`), bidirectional ADR/schema/graph/contract/colocation parity (`Pass 5`), ESLint/Knip (`Pass 6`), and Next.js production build + loopback HTTP probes (`Pass 7`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce zero live secrets, zero `ast-parse-error` bypasses across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` and `.husky/` hooks, `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`) `@scope`/`@invariant` contracts, strict bidirectional heading/count parity on `docs/SYSTEM_CONTRACTS.md`, bidirectional TOC + corpus parity across `docs/ARCHITECTURE.md` and `docs/architecture/*.md`, active/archive Hub ↔ corpus parity (`loadDecisionsCorpus`, `## ✅ Active ADR Index`, `## 📦 Archived ADR Index`), active-only `@adr` enforcement (banning `archivedAdrSet` and `retiredAdrSet`), duplicate `Partially Superseded` boilerplate guard (`> 3` identical), grandfathered `ADR-093+` hygiene bounds (`> 12 KB` warn / `> 25 KB` cap, `<= 3,000` chars/line, `< 3` inline `vX.Y.Z` tags), circular `SECURITY.md` symbol parity (`auditSecurityDocumentationParity`), dynamic legal/privacy/deletion disclosure parity (`auditLegalDocumentationParity`), CSP/R2 AST hardening (`validateCspBuilderAst`, `validateR2ClientSecurityAst`), comment-stripped SQL parser/RLS/function parity (`validateSqlSchemaSecurity`), 4-layer Rule 9 deletion/cache/guest-wipe parity (`validateRule9AuthStoreParityAst`), single-pass blocking full-tree `high`/`critical` CVE audits (`npm audit --json`, `15s` timeout, classifying HTTP `403`/`429`/`502`/`503`/`504` and `ETIMEDOUT` cleanly), fail-closed CI enforcement on `Pass 7` loopback probes, `README.md` Diagram 1 + `jurisdictionBaselines` + SQL index parity, `package.json` script documentation parity (`README.md` / `docs/PIPELINE_GUIDE.md` / `DEVELOPMENT.md` + `scriptMetaMap`), diff-scoped Gate 7 `scripts/lib/` export-vs-`@scope` advisories (advisory-only changelog drift under `--security-only`), stale 40-char Action SHA bans across editable guides, `.github/workflows/ci.yml` canonical generated-artifact circular parity (`.husky/pre-commit`, optional `.husky/pre-push`, `livingDocs`, `README.md`, `.agents/AGENTS.md`, `docs/PIPELINE_GUIDE.md`, `.github/pull_request_template.md`), relative Markdown link validity, dynamic recursive `scripts/` co-location outside `STANDALONE_RUNNER_SCRIPTS`, `src/proxy.test.ts` co-location, on-disk suite-count enforcement in `Pass 2`, fail-closed `coverage/coverage-summary.json` check in `Pass 3`, shell-free subprocess generator execution + idempotent `ROADMAP.md` writes in `Pass 4`, and zero-drift workflow/threshold/1:1 test co-location compliance across `--security-only`, `--fast`, and `--pass6-verified` execution modes.
- **Design Rationale (`@rationale`)**:
  - Providing a single fail-closed CLI orchestrator shared by pre-commit hooks, local verification, and GitHub Actions CI eliminates blind spots between static security rules, database schemas, build outputs, and living documentation.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/generate-changelog.js`, `scripts/generate-roadmap.js`, `scripts/lib/ast-parser.js`, `scripts/lib/sast-validators.js`, `scripts/lib/verify/live-server-probe.js`, `scripts/lib/verify/pass05-secret-scanner.js`, `scripts/lib/verify/pass5-docs-and-architecture.js`, `scripts/lib/verify/pass5-release-and-freshness.js`, `scripts/lib/verify/pass5-schema-and-graph.js`, `scripts/lib/verify/sql-security-validator.js`
- **Test Contract**: _Covered via runtime/verification harness_
