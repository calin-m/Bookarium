# Bookarium Implementation Plan Template (`implementation_plan.md`)

> Copy this structure whenever authoring an `implementation_plan.md` artifact (`Rule 0`, `RequestFeedback: true`). Replace every placeholder with exact file paths, symbol names, lookup keys, or grep-verified `N/A` exclusions — never leave vague entries like `"relevant docs"` or `"etc."`.

---

## Stage 0 — Pre-Plan Impact Audit (`0a / 0b / 0c / 0d`)

### Stage `0a` — Working Tree Baseline
- Output summary of `git status --short` (fold any undocumented uncommitted changes into this plan).

### Stage `0b` — Change-Type Trigger Matrix (`T1`–`T6`) & Scalability Check
Run `npm.cmd run plan:impact -- <planned-files>` first to generate exact `T1`–`T6`, Stage `4a`, Stage `4c`, Diagram/ADR, and co-located test hits; then tick every trigger that applies and confirm nothing was missed:

- [ ] **T1 — New / Split / Moved `src/` or `scripts/` Module**:
  - 1:1 co-located `*.test.ts(x)` (+ `src/mocks/handlers.ts` if API/route)
  - Parent module JSDoc `@scope` / `@invariant` / `@adr` (e.g., `ast-parser.js` if new helper/export)
  - `scripts/generate-architecture-matrix.js` (`scriptMetaMap`, lookup maps) + `CODEBASE_MAP.md` (`scripts/lib/architecture/doc-syncers.js`)
  - `TIER_1`..`TIER_4` in `scripts/lib/ast-parser.js` if cross-boundary or security-critical
- [ ] **T2 — New or Sharded Generated Doc / Artifact**:
  - `.github/workflows/ci.yml` (`git diff --exit-code`) + `.husky/pre-commit` (`approval-gate.js` + `verify-build.js --security-only`)
  - `scripts/verify-build.js` (`Pass 4` + `Pass 5`) + `scripts/generate-architecture-matrix.js` (`livingDocs`)
  - `README.md` (Living Docs table + `docs:sync`), `docs/PIPELINE_GUIDE.md`, `docs/GITHUB_ACTIONS.md`, `.github/pull_request_template.md`, `.agents/AGENTS.md`
- [ ] **T3 — New / Changed `package.json` Script or Dependency**:
  - `README.md`, `DEVELOPMENT.md`, `docs/PIPELINE_GUIDE.md`, `scripts/generate-architecture-matrix.js` (`purposeMap` / `overridePurposeMap`), `knip.json`, `.agents/hooks.json`
- [ ] **T4 — New / Changed Pass 5 Gate, Security Rule, or `ast-parser.js` Export**:
  - `scripts/lib/ast-parser.js` / `scripts/verify-build.js` `@scope` + `@invariant`
  - `docs/PIPELINE_GUIDE.md` (Pass 5 row), `.github/pull_request_template.md` (Pass 5 checkbox), `.agents/AGENTS.md` (Rule 8 item 9), `SECURITY.md` (if Pillar 1–7 / AST rule)
- [ ] **T5 — Workflow / Action SHA / Cron / Secret Change**:
  - `.github/workflows/*.yml`, `docs/GITHUB_ACTIONS.md` (synced markers only — never duplicate inline SHAs), `docs/PIPELINE_GUIDE.md` (`<!-- BEGIN:ci-workflow-steps -->`), `workflowResponsibilityMap` + Diagrams `8`/`12`, `.env.example` / `DEVELOPMENT.md` / `varMetaMap`
- [ ] **T6 — SQL Schema / RLS / RPC / Legal / Cache Change**:
  - `supabase/schema.sql` (+ `Rule 9` rollout timing label), `src/types/database.types.ts`, DB maps & Diagrams `1`/`12`/`13`/`18`/`19`, `CODEBASE_MAP.md`, `docs/INFRASTRUCTURE.md`, `/privacy` / `/terms` / `/copyright` / `AccountDeleteModal.tsx`

- **Rule 10 Scalability Check**: DB / Edge / R2 / Client PWA / CI impact.

### Stage `0c` — ADR Placement (`Rule 7`)
- Choose one: **(1) No ADR** (`CHANGELOG.md` only) · **(2) Refine active `ADR-XXX`** · **(3) Mint new `ADR-NNN`** (and archive any superseded ADR).

### Stage `0d` — Roadmap Check
- For new user-facing features or major capabilities, ask the user whether to add/update an entry in `scripts/generate-roadmap.js` (`ROADMAP.md`). Write `N/A` for tactical fixes/refactors/governance updates.

---

## Stage 1 — Schema, Types, Env, Configs & Workflows
- Exact files, migrations, and SQL rollout label (`[RUN BEFORE PUSH]`, `[RUN AFTER PUSH]`, `[SAFE BEFORE OR AFTER PUSH]`, or two-step split). Write `None` if untouched.

---

## Stage 2 — Implementation (`src/**` & `scripts/**`)
- Exact modules, functions, and `@scope`/`@invariant`/`@rationale`/`@adr` updates.

---

## Stage 2->3 — `@invariant` Code-Reality Check
- Re-read every edited `@invariant` line and confirm 1:1 fidelity with live code paths before updating tests or guides.

---

## Stage 3 — Co-Located Tests & Tier 1 Checks
- 1:1 `*.test.ts(x)` additions/updates + `npx.cmd vitest run <targeted-suites>`, `npm.cmd run typecheck`, `npm.cmd run lint`.

---

## Stage 4 — Documentation & Generator Targets (`4a / 4b / 4c`)

| Sub-Stage | Exact Target File(s) & Section / Lookup Key | Planned Update (or grep-verified `N/A`) |
| :--- | :--- | :--- |
| **Stage `4a`** (Upstream Generators & Verifiers) | _e.g. `scripts/generate-architecture-matrix.js` (`scriptMetaMap`, `livingDocs`), `scripts/verify-build.js`_ | _Exact change_ |
| **Stage `4b`** (Release Ledger & ADRs) | _e.g. `scripts/generate-changelog.js` (`ACTIVE_RELEASES[0]`), `docs/DECISIONS.md`_ | _Exact change_ |
| **Stage `4c`** (Editable Static Guides & Templates) | _e.g. `README.md`, `docs/PIPELINE_GUIDE.md`, `.agents/AGENTS.md`_ | _Exact change_ |

---

## Stage 5 — Verification & Live-Diff Drift Sweep (`5a / 5b`)

### Stage `5a` — Automated Gates
1. `npm.cmd run docs:sync:fast` ×2 (verify run 2 logs `[IDEMPOTENT]` across all generated specs).
2. Targeted `vitest`, `typecheck`, `lint`, `knip`, `gate:approve`.
3. `npm.cmd run security:audit` (sandboxed first, then unsandboxed if Pillar 1 hits `403 Forbidden`).

### Stage `5b` — Mandatory Post-Execution Live-Diff Drift Sweep
1. Run `npm.cmd run plan:impact` (no args — auto-scans `git diff --name-only HEAD` + untracked files) and `git status --short` to inspect every `??` new file and `M` modified file.
2. Grep `README.md`, `docs/*.md`, `.github/pull_request_template.md`, `.agents/AGENTS.md`, and `scripts/generate-*.js` for any newly added doc/script/npm-script/export to confirm zero omitted cross-references.
3. Never rely on silent JS `.replace()` in refactor scripts — always assert replacements matched or use `edit_file`.

---

## Re-Plan If
- List concrete stop conditions requiring a return to planning mode.
