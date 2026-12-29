# Architecture Matrix & Living Technical Reference — Bookarium

> **Auto-Generated Living Architecture**: Programmatically compiled from Source AST via `scripts/lib/ast-parser.js` (Governance Rule 2).  
> **Fast Subsystem Index**: For a compact 1-page lookup mapping subsystems to entrypoints, modules, tables/RPCs, diagrams, ADRs, and tests, see [`CODEBASE_MAP.md`](CODEBASE_MAP.md).  
> **Last Synchronized**: `2026-12-29`  
> **Topology Health**: `415` Modules Analyzed • `2084` Static Linkages • `0` Circular Dependencies • `0` Layer Violations • `0` Orphaned Modules

---

## 🏛️ System Architecture & Data Flow

Bookarium delivers a **100% Free, End-User Zero-Key Public Domain Reader** backed by self-hosted Supabase PostgreSQL + private Cloudflare R2 storage (`books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, `covers/<id>.jpg`), bundled Curated Archive fallback (`curated-fallback.ts`), real-time telemetry, and offline-first deterministic state isolation.

### 1. End-to-End System Context & Data Flow

```mermaid
flowchart TD
    User["👤 Reader / Scholar"]

    subgraph ClientLayer ["Client PWA & Offline Runtime (Next.js 16 + React 19)"]
        AppShell["🖥️ App Shell, Providers & SW\n(providers.tsx • AppShellChromeProvider [<Navbar />] • ServiceWorkerRegister • v11 • Vercel Telemetry)"]
        CatalogViews["📚 Catalog, Compendium, Discovery Hubs, Shelves, Bookmarks, Notebook & Sanctuary\n(/ • /compendium • /genres* • /collections* • /authors* • /eras* • /popular* • /languages/* • /bookshelf • /bookmarks • /notebook • /u/[username])"]
        ReaderRuntime["📖 Focus Reader, Web Speech & Drawers\n(/read/[id] • Worker Plain-Text AST • Pure-JSX EPUB/HTML-ZIP • Export)"]
        AccountLegal["🔐 Account Hub & Legal Governance\n(/account • Turnstile Auth • Privacy • Terms • Copyright)"]
        Stores["⚡ 10 Zustand Stores & Cloud Outbox\n(9 LocalStorage + Jurisdiction • 19-Key Prefs • 7-Store RLS Sync)"]
        OfflineIDB[("📦 IndexedDB Offline Cache (BookariumOfflineDB)\n(.txt & binary archiveBlob capped at 250 MiB default • 300 covers)")]
        TanStack["🔄 TanStack Query v5 Layer\n(useBooks SSR initialData • useBookContent • useRichBookArchive • useBookTranslations)"]
    end

    subgraph EdgeLayer ["Vercel Global Edge, Proxy & Serverless Routes (dub1)"]
        RootProxy["🛡️ Root Proxy (src/proxy.ts)\n(Matched (app) HTML/Auth Routes • Excludes /api/books/content & (public) Hubs • Scraper 403 • CSP Nonce)"]
        ApiCatalog["⚡ Catalog, Taxonomies & 24h ISR Discovery Hubs\n(/ • (public) 24h ISR /genres*../languages/* • /api/books • /api/books/taxonomies • /api/books/translations • /api/profiles/card & /revalidate • Sitemap)"]
        ApiContent["📦 Non-OG R2 Proxy, OG Cards & Auth Gateways\n(/api/books/content [Life+100 Vary] • /covers/[file] • /og/books/[file] • public/og/site.png • /auth/callback)"]
        PolicyEngine["⚖️ Multi-Jurisdiction & Safety Engine\n(US 1930, Life+70/80/100 • Joint/Translator • 24h LRU • Advisories)"]
        CuratedFallback["📚 Curated Fallback Archive\n(featured-books.ts • 27 Classics)"]
    end

    subgraph InfraAndOps ["Cloud Persistence, Private R2 & Autonomous CLI Ops"]
        SupabaseCloud[("🗄️ Supabase PostgreSQL + Auth (16 RLS Tables • 24 Indexes)\n(78k+ books • FRBR translations • profiles • shelves • progress • habits)")]
        CloudflareR2[("☁️ Cloudflare R2 Private Bucket\n(covers/*.jpg • books/*.txt.gz • *.epub • *.html.zip • _meta state)")]
        OpsPipelines["🔄 GitHub Actions & CLI Sync Engines\n(catalog-sync + Fault-Isolated R2/Trans/Quotes • Purge • 7-Gateway CI)"]
        ExternalSources["🏛️ Official PG rsync & Wikidata CC0\n(ftp.ibiblio.org ↔ aleph • SPARQL • CLI Only)"]
    end

    User --> RootProxy
    RootProxy --> AppShell
    AppShell --> CatalogViews
    AppShell --> ReaderRuntime
    AppShell --> AccountLegal
    CatalogViews --> TanStack
    ReaderRuntime --> TanStack
    CatalogViews <--> Stores
    ReaderRuntime <--> Stores
    AccountLegal <--> Stores
    ReaderRuntime <--> OfflineIDB
    CatalogViews -->|"Adaptive Offline Catalog"| OfflineIDB
    TanStack -->|"API & Metadata"| ApiCatalog
    TanStack -->|"Text, EPUB, HTML-ZIP & Covers"| ApiContent
    ApiCatalog --> PolicyEngine
    ApiContent --> PolicyEngine
    PolicyEngine --> SupabaseCloud
    PolicyEngine -.->|"No-DB Fallback"| CuratedFallback
    ApiContent -->|"SigV4 Zero-Egress"| CloudflareR2
    Stores -->|"7-Store RLS Sync & Auth"| SupabaseCloud
    OpsPipelines -->|"Weekly Delta, FRBR & Quotes"| SupabaseCloud
    OpsPipelines <-->|"R2 Sync & Scans"| CloudflareR2
    OpsPipelines -.->|"CLI-Only rsync & SPARQL"| ExternalSources
    OpsPipelines -.->|"Selective Tag Purge"| RootProxy
```

---

## 📚 Modular Subsystem Architecture Directory

Every subsystem matrix, temporal sequence flow, security boundary, and AST dependency catalog is compiled deterministically into focused documents under `docs/architecture/` while this entrypoint retains the global **Diagram 1** system overview:

| Subsystem Reference Document | Diagrams Included | Architectural Coverage |
| :--- | :--- | :--- |
| [**Focus Reader, Components, Zustand State & Domain Contracts**](architecture/reader-components-and-state.md) | Diagrams 2–3, 17 | Focus Reader state & typography (`Diagram 2`), Bookmarks & Continue Reading ledger (`Diagram 3`), Multi-Format Rich Archive lifecycle (`Diagram 17`), Babel-extracted Component Props Matrix, 10 Zustand stores, config tokens, and TypeScript models. |
| [**Event Bus, Reactive Signals & Runtime Execution Workflows**](architecture/event-bus-and-runtime-flows.md) | Diagrams 4–7 | Cross-store/Worker/DOM Event Bus (`Diagram 4`), reactive signals & account erasure matrices, and temporal `sequenceDiagram` flows for Cold Launch, Focus Reader/R2 Stream, and Offline Replay (`Diagrams 5–7`). |
| [**API Routes, App Router, Hooks, Domain Engines, SEO & Edge Proxy**](architecture/routes-hooks-and-engines.md) | Diagrams 16, 18–19 | Edge & Serverless API route handlers, App Router entrypoints, TanStack Query & Reader hooks, pure domain engines, Technical SEO & Structured Metadata routing (`Diagram 16`), Catalog Search, Adaptive `query_books_by_facet` & `/compendium` Atlas (`Diagram 18`), Multi-Jurisdictional Copyright Engine & Dynamic `Vary` Collapsing (`Diagram 19`), Web Worker + PWA Service Worker runtime, and `src/proxy.ts`. |
| [**Background Data Pipelines, Database RLS & Query-to-Index Contracts**](architecture/database-and-pipelines.md) | Diagram 8 | GitHub Actions & Database Ingestion Topology (`Diagram 8`), CLI & workflow inventory, PostgreSQL RLS policies/functions/indexes, seed artifacts, and 78k-row anti-timeout query contracts. |
| [**Caching Strategy, External Integrations, Failure Modes & Edge Ops**](architecture/integrations-failure-and-ops.md) | Diagrams 10–13 | Multi-tier data pulling & caching strategy, External Integration Boundaries (`Diagram 10`), Failure Modes & Self-Healing (`Diagram 11`), Edge Routing & Weekly Cron (`Diagram 12`), 5-Layer CDN/R2 Caching (`Diagram 13`), and Performance Budgets. |
| [**Environment Bindings, Security Trust Zones & Fellowship Topology**](architecture/security-and-fellowship.md) | Diagrams 14–15, 20 | AST-verified `.env.example` bindings, Trust-Zone request-taint topology, Auth/Recovery & Session Revocation (`Diagram 14`), Edge Proxy Trust Zones, Dual CSP & Fetch Metadata Hotlink Isolation (`Diagram 20`), and Reader Circles, Symposium & Trigger Guards (`Diagram 15`). |
| [**Testing Pipeline, Repository Topology, AST Call Graph & Node Tooling**](architecture/ast-topology-and-tooling.md) | Diagram 9 | Hermetic Testing & SAST Pipeline (`Diagram 9`), suite distribution, Repository & Living Docs map, cross-boundary & `src/`/`scripts/` AST topology matrices, Node.js dependency stack, CLI tools, and workspace manifests. |

---

## 🛡️ 7-Gateway Quality Engine Architecture

Bookarium enforces a deterministic 7-stage quality assurance pipeline (`scripts/verify-build.js` via `npm run verify`) gating all releases and commits:

| Gateway Pass | Stage Name | Target & Tooling | Enforcement & Governance |
| :--- | :--- | :--- | :--- |
| **Pass 0.5** | Secrets, File/Path, AST Env & Transitive Graph Scanner | Secret regex, JWT decoder, `.env.example` & Babel AST env/client-privilege/import-graph analyzers | Zero live keys/JWTs, forbidden files, undocumented bracket/destructured/aliased `process.env.*` vars, client `SUPABASE_SERVICE_ROLE_KEY`, or transitive client->server imports |
| **Pass 0.75** | 7-Pillar SAST, Lockfile, Workflow & Full AST Suite | Lockfile SRI/registry/GPL-AGPL license check, SHA-pinned/permissions workflow scanner, `npm audit`, 9-rule AST taint engine, SQL RLS, plus `sast-validators.js` Babel AST API/Redirect/Public-Domain/Rule-9/SW/Header auditors | Enforces lockfile SHA-512/registry integrity & offline GPL/AGPL copyleft ban, 40-char commit-SHA & `permissions:` GitHub Actions hardening, 0 High/Critical CVEs, standalone AST coverage across `src/`, `scripts/`, `public/sw.js`, & `next.config.ts` (with explicit `ast-parse-error` reporting), server + client `router.push()`/`replace()` taint, Pillar-3 XSS/eval deduplication, API route limiter/manual-redirect checks, PostgreSQL RLS + AST Rule-9 teardown parity, AST `public/sw.js` guards, and AST-verified `X-Frame-Options: DENY` / `object-src 'none'` CSP headers |
| **Pass 1** | TypeScript Strict Compilation | `next typegen && tsc --noEmit` | Strict type safety across all components, stores, hooks, and types |
| **Pass 2** | MSW Server & React Query Validation | Pass 3 `coverage/test-results.json` | Zero-spawn check asserting all on-disk suites across `src/hooks/queries/`, `src/app/api/`, `src/app/auth/callback/`, `src/app/covers/`, & `src/app/og/` passed inside Pass 3 |
| **Pass 3** | Unit & Integration Test Suites | `vitest run --coverage` | Tiered 95/95/92/85% coverage floor across all co-located suites |
| **Pass 4** | Living AST Documentation Sync | `docs:sync` toolchain | Auto-generates living `ARCHITECTURE.md` hub, `7` `docs/architecture/*.md` subsystem specs, `docs/CODEBASE_MAP.md`, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `GUTENBERG_PARSER.md`, `SYSTEM_CONTRACTS.md` + `6` `docs/contracts/*.md` slices, `ROADMAP.md`, `CHANGELOG.md`, `QUALITY_AUDIT_REPORT.md`, and synced blocks inside `README.md`, `docs/GITHUB_ACTIONS.md`, and `docs/PIPELINE_GUIDE.md` |
| **Pass 5** | ADR, Schema, Inventory, Doc Parity & Test Co-Location | Markdown/SQL/TS AST & filesystem co-location verification | Validates contiguous ADR sequence & 4-field schema, 19 mandatory governance docs, bidirectional `docs/ARCHITECTURE.md`<->`docs/architecture/*.md` TOC & corpus parity, circular `SECURITY.md` symbol/table/feed parity (`auditSecurityDocumentationParity`), dynamic `/privacy`/`/terms`/`/copyright`/`AccountDeleteModal` technical & erasure parity (`auditLegalDocumentationParity`), 0 broken Mermaid diagrams (`validateMermaidDiagramsInMarkdown`), `@scope`/`@invariant`/`@adr` behavioral contracts across 269 Tier-1..Tier-4 protected modules + bidirectional `docs/SYSTEM_CONTRACTS.md` heading/count parity, semantic command/metric/workflow-count parity, dead-path & `14`-map orphaned generator lookup key checks, placeholder-prose guards, 1:1 `src/`<->architecture corpus inventory, 1:1 SQL<->TS schema parity, 0 circular/parse-error/layer-violation/orphan modules, and 100% 1:1 co-located `.test.ts(x)` suites across `src/` & CLI/AST scripts |
| **Pass 6** | Code Quality, Custom AST Security Lint & Dead Code Audit | `eslint . --max-warnings 0` (`bookarium-security`) & Knip | Zero ESLint errors or warnings across Next.js, TypeScript, and 9 custom AST/taint security rules (`src/`, `scripts/`, `public/sw.js`, `next.config.ts` audited via Pass 0.75); zero dead files/exports |
| **Pass 7** | Production Application Build & Live HTTP Smoke Probe | `next build --webpack` + `.next/routes-manifest.json` + loopback `next start` probe | Optimized production Next.js bundle compilation within byte budget, compiled security header parity (`X-Frame-Options: DENY`, `object-src 'none'`, `frame-ancestors 'none'`), and live runtime HTTP verification of headers, `400` SSRF/param blocking, and origin-locked `/auth/callback` redirects |

---

## 🔒 Verification & Compliance

This architecture document is verified deterministically by **Pass 4 of the 7-Gateway Quality Engine** (`npm run verify`).
