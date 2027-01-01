# Multi-Agent Quick Reference - Bookarium

> **Canonical Governance & Topology**: Read [`.agents/AGENTS.md`](.agents/AGENTS.md) for the complete immutable rules (`Rule 0`–`Rule 10`), [`docs/CODEBASE_MAP.md`](docs/CODEBASE_MAP.md) for the 1-page subsystem routing matrix, [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for Diagrams `1`–`20`, and [`docs/DECISIONS.md`](docs/DECISIONS.md) for Domain-grouped ADRs.

## Hard-Stop Guardrails (Always Enforce)
1. **Approval-First & Plan Artifacts (`Rule 0`)**: Never modify files, change architecture, or install dependencies without prior user approval. Author implementation plans as user-facing `implementation_plan.md` artifacts (`RequestFeedback: true`) in **6-Stage order** (`Stage 0a/0b/0c/0d` → `Stage 1` → `Stage 2` → `Stage 2→3` → `Stage 3` → `Stage 4a/4b/4c` → `Stage 5`); run `npm run plan:impact` in `Stage 0b` and `Stage 5b`.
2. **Public Domain, Copyright & R2 Purity (`Rule 4`)**: Keep reader access 100% free with zero end-user API keys, pass `copyright=false`, enforce `src/lib/copyright-engine.ts` (`US 1930`, `Life+70/80/100`), serve runtime assets strictly via private R2 (`src/lib/r2-client.ts`, zero runtime PG fallback), acquire only the 2 official weekly catalog feeds over HTTPS primary with `rsync` failover, and use `rsync`-only bulk asset syncs.
3. **Human-Only Git (`Rule 5`)**: Never execute `git commit` or `git push`. Emit Windows PowerShell here-string commit commands only when asked, strictly from live `git status --short` / `git diff HEAD` / untracked reads.
4. **Never Hand-Edit Generated Docs (`Rule 1`)**: Update upstream sources (`scripts/generate-*.js`, JSDoc `@scope`/`@invariant`/`@adr`, `docs/DECISIONS.md`) and run `npm run docs:sync` (or `npm run docs:sync:fast` during rapid iteration).
5. **Testing, Coverage & Verification (`Rule 3`, `Rule 6`)**: Maintain 1:1 co-located `*.test.ts(x)` suites with `@testing-library/react` and MSW v3 (`476` suites), zero `any` outside tests/mocks, `--max-warnings 0`, and V8 floors (`95/95/92/85`). Run targeted `vitest` + `typecheck` + `lint` automatically on every batch; run full 476-suite `npm test` and 7-Gateway `npm run verify` (including the 9-rule `bookarium-security` AST taint suite) when requested or debugging.
6. **Schema Parity, 4-Layer Erasure & SQL Hand-Off (`Rule 9`, `Rule 10`)**: Keep SQL idempotent with strict RLS across all 16 tables, maintain 4-layer deletion & guest-wipe parity, preserve 78k-row `public.books` index invariants, and output copy-paste SQL blocks labeled **`[RUN BEFORE PUSH]`**, **`[RUN AFTER PUSH]`**, or **`[SAFE BEFORE OR AFTER PUSH]`** whenever `supabase/schema.sql` changes.

## Fast Discovery Pointers
- **Subsystem → Files / Tables / ADRs / Tests**: [`docs/CODEBASE_MAP.md`](docs/CODEBASE_MAP.md) · `npm run plan:impact` (`scripts/plan-impact.js`)
- **Full Rules (`Rule 0`–`Rule 10`)**: [`.agents/AGENTS.md`](.agents/AGENTS.md)
- **Plan Template (`T1`–`T6` & `Stage 5b`)**: [`.agents/PLAN_TEMPLATE.md`](.agents/PLAN_TEMPLATE.md)
- **Audit Template (Spine-Only & `T1`–`T6` Handoff)**: [`.agents/AUDIT_TEMPLATE.md`](.agents/AUDIT_TEMPLATE.md)
- **Architecture Hub & Subdocs**: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Behavioral Contracts**: [`docs/SYSTEM_CONTRACTS.md`](docs/SYSTEM_CONTRACTS.md)
- **Active / Archived ADRs**: [`docs/DECISIONS.md`](docs/DECISIONS.md)
- **Infrastructure, Quotas & Guardrails**: [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md)
- **Workflows & Pipelines**: [`docs/GITHUB_ACTIONS.md`](docs/GITHUB_ACTIONS.md) · [`docs/PIPELINE_GUIDE.md`](docs/PIPELINE_GUIDE.md)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
