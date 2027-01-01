/**
 * @module scripts/lib/architecture/doc-syncers
 * @scope Cross-document Markdown synchronization helpers extracted from `scripts/generate-architecture-matrix.js` (`buildCodebaseMapMarkdown`, `syncReadmeArchitectureDiagrams`, `syncSecurityArchitectureDocument`, `syncWorkflowRunbookDocument`, `syncPipelineGuideCiBlock`).
 * @invariant Accept explicit `rootDir` and `runtimeSpec` parameters so every syncer stays testable against isolated temporary fixtures with zero module-level workspace mutations, preserving idempotent marker replacement across `README.md`, `SECURITY.md`, `docs/GITHUB_ACTIONS.md`, and `docs/PIPELINE_GUIDE.md`.
 * @rationale Separating cross-document Markdown compilation and marker-sync routines from AST graph extraction cuts `scripts/generate-architecture-matrix.js` roughly in half while keeping all 14 lookup maps and Pass 5 parity checks untouched.
 * @adr ADR-079, ADR-081
 */

const fs = require('fs');
const path = require('path');
const {
  extractServiceWorkerMetadata,
  extractSqlSchemaEntities,
  extractWorkflowSpecCatalog,
} = require('../ast-parser');
const { compareCodepoint } = require('../cli-common');

function buildCodebaseMapMarkdown({
  timestamp,
  appPages,
  routes,
  components,
  hooks,
  stores,
  utilities,
  dbCatalog,
  discoveredWorkflowCount,
  testHarness,
}) {
  return [
    '# Bookarium Codebase Map & Subsystem Routing Index',
    '',
    '> **Auto-Generated Routing Index**: Compiled idempotently via `scripts/generate-architecture-matrix.js` (`npm run docs:sync` / `npm run docs:sync:fast`). Designed for instant developer and AI-agent lookup across Bookarium\'s 12 core subsystems.',
    `> **Last Synchronized**: \`${timestamp}\``,
    '',
    '---',
    '',
    '## 🧭 Subsystem Routing Matrix',
    '',
    '| Subsystem | Entrypoints | Core Modules | DB Tables / RPCs | Diagrams | Active ADRs | Primary Tests |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    '| **Catalog & Search** | [`/`](<../src/app/(app)/page.tsx>) · [`/api/books`](../src/app/api/books/route.ts) | [`HomeClient.tsx`](../src/components/presentation/HomeClient.tsx), [`AppShellChromeProvider.tsx`](../src/components/presentation/AppShellChromeProvider.tsx), [`supabase-provider.ts`](../src/lib/catalog/supabase-provider.ts), [`supabase-query-builder.ts`](../src/lib/catalog/supabase-query-builder.ts), [`useBooks.ts`](../src/hooks/queries/useBooks.ts) | `books`, `catalog_taxonomies`, `query_books_by_facet` | [`Diagram 1`](ARCHITECTURE.md), [`Diagram 13`](architecture/integrations-failure-and-ops.md), [`Diagram 18`](architecture/routes-hooks-and-engines.md) | `ADR-008`, `ADR-038`, `ADR-053`, `ADR-080`, `ADR-086`, `ADR-090` | [`supabase-provider.test.ts`](../src/lib/catalog/supabase-provider.test.ts), [`supabase-query-builder.test.ts`](../src/lib/catalog/supabase-query-builder.test.ts), [`AppShellChromeProvider.test.tsx`](../src/components/presentation/AppShellChromeProvider.test.tsx) |',
    '| **Compendium Atlas** | [`/compendium`](<../src/app/(app)/compendium/page.tsx>) · [`/api/books/taxonomies`](../src/app/api/books/taxonomies/route.ts) | [`CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx), [`CompendiumCollectionView.tsx`](../src/components/compendium/CompendiumCollectionView.tsx), [`CompendiumCollectionStats.tsx`](../src/components/compendium/CompendiumCollectionStats.tsx), [`CompendiumArchiveObservatory.tsx`](../src/components/compendium/CompendiumArchiveObservatory.tsx), [`CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`CompendiumAuthorStats.tsx`](../src/components/compendium/CompendiumAuthorStats.tsx), [`CompendiumChartPrimitives.tsx`](../src/components/compendium/CompendiumChartPrimitives.tsx), [`compendium-utils.ts`](../src/lib/compendium-utils.ts), [`compendium-stats-helpers.ts`](../src/lib/compendium-stats-helpers.ts), [`compendium-collection-stats.ts`](../src/lib/compendium-collection-stats.ts), [`compendium-corpus-stats.ts`](../src/lib/compendium-corpus-stats.ts), [`useCatalogTaxonomies.ts`](../src/hooks/queries/useCatalogTaxonomies.ts) | `catalog_taxonomies` (`stats JSONB`), `books` | [`Diagram 1`](ARCHITECTURE.md), [`Diagram 18`](architecture/routes-hooks-and-engines.md) | `ADR-091`, `ADR-093` | [`CompendiumClient.test.tsx`](../src/components/compendium/CompendiumClient.test.tsx), [`CompendiumCollectionView.test.tsx`](../src/components/compendium/CompendiumCollectionView.test.tsx), [`CompendiumCollectionStats.test.tsx`](../src/components/compendium/CompendiumCollectionStats.test.tsx), [`CompendiumArchiveObservatory.test.tsx`](../src/components/compendium/CompendiumArchiveObservatory.test.tsx), [`CompendiumAuthorStats.test.tsx`](../src/components/compendium/CompendiumAuthorStats.test.tsx), [`CompendiumChartPrimitives.test.tsx`](../src/components/compendium/CompendiumChartPrimitives.test.tsx), [`route.test.ts`](../src/app/api/books/taxonomies/route.test.ts) |',
    '| **Focus Reader & Rich Archives** | [`/read/[id]`](<../src/app/(app)/read/[id]/page.tsx>) · [`/api/books/content`](../src/app/api/books/content/route.ts) · [`/api/books/translations`](../src/app/api/books/translations/route.ts) | [`BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`ReaderOverlaysHost.tsx`](../src/components/reader/ReaderOverlaysHost.tsx), [`ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx), [`ReaderShareModal.tsx`](../src/components/reader/ReaderShareModal.tsx), [`EpubContentRenderer.tsx`](../src/components/reader/EpubContentRenderer.tsx), [`epub-reader.ts`](../src/lib/epub/epub-reader.ts), [`gutenberg.worker.ts`](../src/workers/gutenberg.worker.ts), [`useReaderSpeech.ts`](../src/hooks/reader/useReaderSpeech.ts), [`useReaderSpeechOrchestrator.ts`](../src/hooks/reader/useReaderSpeechOrchestrator.ts) | `books`, `book_translations`, `reading_progress` | [`Diagram 2`](architecture/reader-components-and-state.md), [`Diagram 6`](architecture/event-bus-and-runtime-flows.md), [`Diagram 17`](architecture/reader-components-and-state.md) | `ADR-010`, `ADR-012`, `ADR-017`, `ADR-018`, `ADR-089` | [`ReaderShareModal.test.tsx`](../src/components/reader/ReaderShareModal.test.tsx), [`epub-reader.test.ts`](../src/lib/epub/epub-reader.test.ts), [`route.security.test.ts`](../src/app/api/books/content/route.security.test.ts) |',
    '| **Bookshelf, Favorites & Bookmarks** | [`/bookshelf`](<../src/app/(app)/page.tsx>) · [`/favorites`](<../src/app/(app)/page.tsx>) · [`/bookmarks`](<../src/app/(app)/page.tsx>) (via [`next.config.ts`](../next.config.ts)) | [`useBookshelfStore.ts`](../src/stores/useBookshelfStore.ts), [`bookshelf-cloud-sync.ts`](../src/lib/bookshelf-cloud-sync.ts), [`bookshelf-outbox.ts`](../src/lib/bookshelf-outbox.ts), [`offline-storage.ts`](../src/lib/offline-storage.ts) | `bookshelves`, `bookshelf_items`, `user_favorites`, `reading_progress`, `user_book_curation` | [`Diagram 3`](architecture/reader-components-and-state.md), [`Diagram 7`](architecture/event-bus-and-runtime-flows.md) | `ADR-003`, `ADR-013`, `ADR-014`, `ADR-020`, `ADR-069`, `ADR-070` | [`useBookshelfStore.test.ts`](../src/stores/useBookshelfStore.test.ts), [`bookshelf-cloud-sync.test.ts`](../src/lib/bookshelf-cloud-sync.test.ts) |',
    '| **Commonplace Notebook** | [`/notebook`](<../src/app/(app)/page.tsx>) (via [`next.config.ts`](../next.config.ts)) | [`useAnnotationStore.ts`](../src/stores/useAnnotationStore.ts), [`annotation-cloud-sync.ts`](../src/lib/annotation-cloud-sync.ts), [`fellow-marginalia-sync.ts`](../src/lib/fellow-marginalia-sync.ts) | `user_annotations` | [`Diagram 2`](architecture/reader-components-and-state.md), [`Diagram 15`](architecture/security-and-fellowship.md) | `ADR-019`, `ADR-068` | [`useAnnotationStore.test.ts`](../src/stores/useAnnotationStore.test.ts), [`annotation-cloud-sync.test.ts`](../src/lib/annotation-cloud-sync.test.ts) |',
    '| **Copyright & Geo-IP** | [`/copyright`](<../src/app/(public)/copyright/page.tsx>) · [`/privacy`](<../src/app/(public)/privacy/page.tsx>) · [`/terms`](<../src/app/(public)/terms/page.tsx>) | [`copyright-engine.ts`](../src/lib/copyright-engine.ts), [`country-resolver.ts`](../src/lib/country-resolver.ts), [`jurisdiction-gate.ts`](../src/app/api/books/content/jurisdiction-gate.ts) | `books` (`copyright`, `max_author_death_year`, `min_author_birth_year`) | [`Diagram 6`](architecture/event-bus-and-runtime-flows.md), [`Diagram 13`](architecture/integrations-failure-and-ops.md), [`Diagram 19`](architecture/routes-hooks-and-engines.md) | `ADR-036`, `ADR-042`, `ADR-044` | [`copyright-engine.test.ts`](../src/lib/copyright-engine.test.ts), [`page.test.tsx`](<../src/app/(public)/copyright/page.test.tsx>) |',
    '| **Auth, Sessions & Erasure** | [`/account`](<../src/app/(app)/account/page.tsx>) · [`/auth/callback`](../src/app/auth/callback/route.ts) · [`/auth/verify`](<../src/app/(app)/auth/verify/page.tsx>) · [`/auth/confirm-deletion`](<../src/app/(app)/auth/confirm-deletion/page.tsx>) | [`useAuthStore.ts`](../src/stores/useAuthStore.ts), [`auth-credentials-actions.ts`](../src/lib/auth-credentials-actions.ts), [`auth-profile-sync.ts`](../src/lib/auth-profile-sync.ts), [`sync-utils.ts`](../src/lib/sync-utils.ts), [`ConnectedAccountSecuritySection.tsx`](../src/components/account/ConnectedAccountSecuritySection.tsx), [`AccountDeleteModal.tsx`](../src/components/account/AccountDeleteModal.tsx) | `profiles`, `get_own_profile`, `update_scholar_username`, `request_account_deletion_challenge`, `cancel_account_deletion_challenge`, `delete_current_user`, `get_active_sessions`, `revoke_user_session` | [`Diagram 5`](architecture/event-bus-and-runtime-flows.md), [`Diagram 14`](architecture/security-and-fellowship.md) | `ADR-005`, `ADR-035`, `ADR-072` | [`useAuthStore.test.ts`](../src/stores/useAuthStore.test.ts), [`sync-utils.test.ts`](../src/lib/sync-utils.test.ts) |',
    '| **Fellowship, Habits & Profiles** | [`/u/[username]`](<../src/app/(app)/u/[username]/page.tsx>) · [`/api/profiles/card`](../src/app/api/profiles/card/route.ts) · [`/api/profiles/revalidate`](../src/app/api/profiles/revalidate/route.ts) | [`useFellowshipStore.ts`](../src/stores/useFellowshipStore.ts), [`fellowship-mutations.ts`](../src/lib/fellowship-mutations.ts), [`useHabitsStore.ts`](../src/stores/useHabitsStore.ts), [`useAccoladesStore.ts`](../src/stores/useAccoladesStore.ts), [`accolades-engine.ts`](../src/lib/accolades-engine.ts) | `reader_circles`, `symposium_sessions`, `invite_rate_limit_events`, `user_reading_habits`, `user_accolades`, `get_public_profile_by_username`, `get_public_reading_habits`, `get_fellow_profiles`, `invite_scholar_by_username` | [`Diagram 15`](architecture/security-and-fellowship.md) | `ADR-027`, `ADR-030`, `ADR-033`, `ADR-055` | [`useFellowshipStore.test.ts`](../src/stores/useFellowshipStore.test.ts), [`accolades-engine.test.ts`](../src/lib/accolades-engine.test.ts) |',
    '| **R2 Assets & Pipelines** | [`/covers/[file]`](../src/app/covers/[file]/route.ts) · [`/og/books/[file]`](../src/app/og/books/[file]/route.ts) | [`r2-client.ts`](../src/lib/r2-client.ts), [`sync-gutenberg-catalog.js`](../scripts/sync-gutenberg-catalog.js) (`scripts/lib/catalog/*`), [`sync-r2-assets.js`](../scripts/sync-r2-assets.js) (`r2-{sync-state,delta-planner,sync-reporting}.js`), [`ingest-translations.js`](../scripts/ingest-translations.js), [`sync-featured-quotes.js`](../scripts/sync-featured-quotes.js) (`scripts/lib/quotes/*`), [`purge-vercel-cache.js`](../scripts/purge-vercel-cache.js) | `books`, `catalog_taxonomies`, `book_translations` | [`Diagram 8`](architecture/database-and-pipelines.md), [`Diagram 10`](architecture/integrations-failure-and-ops.md), [`Diagram 12`](architecture/integrations-failure-and-ops.md) | `ADR-040`, `ADR-082`, `ADR-083`, `ADR-084`, `ADR-085`, `ADR-087` | [`sync-gutenberg-catalog.test.ts`](../scripts/sync-gutenberg-catalog.test.ts), [`sync-r2-assets.test.ts`](../scripts/sync-r2-assets.test.ts) |',
    '| **SEO & `(public)` ISR Hubs** | [`/genres`](<../src/app/(public)/genres/page.tsx>) · [`/collections`](<../src/app/(public)/collections/page.tsx>) · [`/authors`](<../src/app/(public)/authors/page.tsx>) · [`/eras`](<../src/app/(public)/eras/page.tsx>) · [`/popular`](<../src/app/(public)/popular/page.tsx>) · [`/languages/[code]`](<../src/app/(public)/languages/[code]/page.tsx>) · [`sitemap.ts`](../src/app/sitemap.ts) · [`robots.ts`](../src/app/robots.ts) | [`DiscoveryHubView.tsx`](../src/components/presentation/DiscoveryHubView.tsx) (Pure Server), [`DiscoveryDirectoryShell.tsx`](../src/components/presentation/DiscoveryDirectoryShell.tsx), [`seo-hubs.ts`](../src/lib/seo-hubs.ts), [`seo-hub-data.ts`](../src/lib/catalog/seo-hub-data.ts) | `books`, `catalog_taxonomies`, `query_books_by_facet` | [`Diagram 16`](architecture/routes-hooks-and-engines.md) | `ADR-016`, `ADR-090`, `ADR-091`, `ADR-092` | [`seo-hubs.test.ts`](../src/lib/seo-hubs.test.ts), [`sitemap.test.ts`](../src/app/sitemap.test.ts) |',
    '| **Security, Proxy & Dual CSP** | [`src/proxy.ts`](../src/proxy.ts) · [`src/instrumentation.ts`](../src/instrumentation.ts) · [`next.config.ts`](../next.config.ts) | [`csp.ts`](../src/lib/csp.ts), [`api-utils.ts`](../src/lib/api-utils.ts), [`rate-limiter.ts`](../src/lib/rate-limiter.ts), [`redirect-sanitizer.ts`](../src/lib/redirect-sanitizer.ts), [`bookarium-security.js`](../scripts/eslint-rules/bookarium-security.js) (`scripts/eslint-rules/*`), [`sast-validators.js`](../scripts/lib/sast-validators.js) (`scripts/lib/sast/*`) | All `16` RLS tables (`schema.sql`) | [`Diagram 14`](architecture/security-and-fellowship.md), [`Diagram 20`](architecture/security-and-fellowship.md) | `ADR-021`, `ADR-022`, `ADR-073`, `ADR-092` | [`proxy.test.ts`](../src/proxy.test.ts), [`instrumentation.test.ts`](../src/instrumentation.test.ts), [`bookarium-security.test.ts`](../scripts/eslint-rules/bookarium-security.test.ts), [`sast-validators.test.ts`](../scripts/lib/sast-validators.test.ts) |',
    '| **Governance, Contracts & CI** | [`verify-build.js`](../scripts/verify-build.js) (`scripts/lib/verify/*`) · [`approval-gate.js`](../scripts/approval-gate.js) · [`plan-impact.js`](../scripts/plan-impact.js) · [`ci.yml`](../.github/workflows/ci.yml) | [`ast-parser.js`](../scripts/lib/ast-parser.js) (`scripts/lib/ast/*`), [`schema-workflow-parser.js`](../scripts/lib/schema-workflow-parser.js), [`generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js), [`diagrams.js`](../scripts/lib/architecture/diagrams.js), [`doc-syncers.js`](../scripts/lib/architecture/doc-syncers.js), [`slice-builders.js`](../scripts/lib/architecture/slice-builders.js), [`generate-contracts-docs.js`](../scripts/generate-contracts-docs.js), [`generate-changelog.js`](../scripts/generate-changelog.js) | [`schema.sql`](../supabase/schema.sql) ↔ [`database.types.ts`](../src/types/database.types.ts) | [`Diagram 9`](architecture/ast-topology-and-tooling.md) | `ADR-079`, `ADR-081` | [`ast-parser.test.ts`](../scripts/lib/ast-parser.test.ts), [`schema-workflow-parser.test.ts`](../scripts/lib/schema-workflow-parser.test.ts), [`diagrams.test.ts`](../scripts/lib/architecture/diagrams.test.ts), [`doc-syncers.test.ts`](../scripts/lib/architecture/doc-syncers.test.ts), [`slice-builders.test.ts`](../scripts/lib/architecture/slice-builders.test.ts), [`plan-impact.test.ts`](../scripts/plan-impact.test.ts) |',
    '',
    '---',
    '',
    '## 📂 Live AST-Compiled Inventory',
    '',
    '| Layer / Asset | Count | Canonical Doc |',
    '| :--- | ---: | :--- |',
    `| **App Router Pages, Layouts & Metadata** | \`${appPages.length}\` | [\`architecture/routes-hooks-and-engines.md\`](architecture/routes-hooks-and-engines.md) |`,
    `| **API & Asset Route Handlers** | \`${routes.length}\` | [\`architecture/routes-hooks-and-engines.md\`](architecture/routes-hooks-and-engines.md) |`,
    `| **UI & Feature Components** | \`${components.length}\` | [\`architecture/reader-components-and-state.md\`](architecture/reader-components-and-state.md) |`,
    `| **Custom React Hooks & Queries** | \`${hooks.length}\` | [\`architecture/routes-hooks-and-engines.md\`](architecture/routes-hooks-and-engines.md) |`,
    `| **Zustand State Stores** | \`${stores.length}\` | [\`architecture/reader-components-and-state.md\`](architecture/reader-components-and-state.md) |`,
    `| **Domain Engines & Utilities** | \`${utilities.length}\` | [\`architecture/routes-hooks-and-engines.md\`](architecture/routes-hooks-and-engines.md) |`,
    `| **PostgreSQL RLS Tables / Indexes / Functions** | \`${dbCatalog.tables.length}\` / \`${dbCatalog.indexes.length}\` / \`${dbCatalog.functions.length}\` | [\`architecture/database-and-pipelines.md\`](architecture/database-and-pipelines.md) |`,
    `| **GitHub Actions Workflows** | \`${discoveredWorkflowCount}\` | [\`GITHUB_ACTIONS.md\`](GITHUB_ACTIONS.md) |`,
    `| **Co-Located Vitest Suites** | \`${testHarness.totalSuites}\` | [\`QUALITY_AUDIT_REPORT.md\`](QUALITY_AUDIT_REPORT.md) |`,
    `| **Behavioral Contracts & Decisions** | Hub + Slices | [\`SYSTEM_CONTRACTS.md\`](SYSTEM_CONTRACTS.md) · [\`DECISIONS.md\`](DECISIONS.md) |`,
    '',
  ].join('\n');
}

function syncReadmeArchitectureDiagrams({ rootDir, runtimeSpec, indexContent, combinedContent }) {
  const readmePath = path.join(rootDir, 'README.md');
  if (!fs.existsSync(readmePath)) return;

  // Extract Diagram 1 (End-to-End System Context & Data Flow) from the hub document
  const startMarker = '### 1. End-to-End System Context & Data Flow';
  const startIdx = indexContent.indexOf(startMarker);
  let diagram1Block = '';
  if (startIdx !== -1) {
    const mermaidStart = indexContent.indexOf('```mermaid', startIdx);
    const mermaidEnd = indexContent.indexOf('```', mermaidStart + 10);
    if (mermaidStart !== -1 && mermaidEnd !== -1) {
      diagram1Block = indexContent.slice(mermaidStart, mermaidEnd + 3);
    }
  }

  // Count total diagrams across docs/ARCHITECTURE.md + docs/architecture/*.md (line-anchored to ignore inline code mentions)
  const totalArchDiagrams = (combinedContent.match(/^```mermaid\b/gm) || []).length;

  const swMeta = extractServiceWorkerMetadata(rootDir);
  const directoryRows = [
    '| # | Architectural Diagram | Primary Layer & Subsystem | Living Architecture Specification |',
    '|---|---|---|---|',
    '| **1** | **End-to-End System Context & Data Flow** | Global System Context, Edge Proxy & Client SPA | [docs/ARCHITECTURE.md#1-end-to-end-system-context--data-flow](docs/ARCHITECTURE.md#1-end-to-end-system-context--data-flow) |',
    '| **2** | **Focus Reader State & Typography Engine** | Reader Runtime, Web Speech & Virtual Pagination | [docs/architecture/reader-components-and-state.md#2-focus-reader-state--typography-engine-diagram-2](docs/architecture/reader-components-and-state.md#2-focus-reader-state--typography-engine-diagram-2) |',
    '| **3** | **Bookmarks & Continue Reading Ledger Architecture** | Offline Ledger, Row Snap & Metadata Curation | [docs/architecture/reader-components-and-state.md#3-bookmarks--continue-reading-ledger-architecture-diagram-3](docs/architecture/reader-components-and-state.md#3-bookmarks--continue-reading-ledger-architecture-diagram-3) |',
    '| **4** | **Cross-Store, Worker & DOM Event Bus Diagram** | Reactivity, Custom Events & Worker IPC | [docs/architecture/event-bus-and-runtime-flows.md#1-cross-store-worker--dom-event-bus-diagram-diagram-4](docs/architecture/event-bus-and-runtime-flows.md#1-cross-store-worker--dom-event-bus-diagram-diagram-4) |',
    '| **5** | **Cold Launch & 7-Store Cloud Reconciliation** | Edge Geo-IP, Hydration & RLS Outbox Replay | [docs/architecture/event-bus-and-runtime-flows.md#1-cold-launch-edge-geo-ip-resolution-hydration--7-store-cloud-outbox-reconciliation-diagram-5](docs/architecture/event-bus-and-runtime-flows.md#1-cold-launch-edge-geo-ip-resolution-hydration--7-store-cloud-outbox-reconciliation-diagram-5) |',
    '| **6** | **Focus Reader Launch & R2 Stream** | HTTP 451 Gatekeeping, Cloudflare R2 & Worker AST | [docs/architecture/event-bus-and-runtime-flows.md#2-focus-reader-launch-jurisdictional-gatekeeping-http-451-cloudflare-r2-streaming--worker-ast-diagram-6](docs/architecture/event-bus-and-runtime-flows.md#2-focus-reader-launch-jurisdictional-gatekeeping-http-451-cloudflare-r2-streaming--worker-ast-diagram-6) |',
    `| **7** | **Offline Mutation Queueing & Reconnect Replay** | PWA App Shell ${swMeta.versionLabel}, IndexedDB & Outbox Queue | [docs/architecture/event-bus-and-runtime-flows.md#3-offline-mutation-queueing-adaptive-offline-catalog--reconnect-outbox-replay-diagram-7](docs/architecture/event-bus-and-runtime-flows.md#3-offline-mutation-queueing-adaptive-offline-catalog--reconnect-outbox-replay-diagram-7) |`,
    '| **8** | **GitHub Actions & Database Ingestion Topology** | Cron Pipelines, Concurrency Locks, Feeds & Service-Role Upserts | [docs/architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology-diagram-8](docs/architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology-diagram-8) |',
    '| **9** | **Hermetic Testing, MSW v3 & V8 Coverage Pipeline** | 4-Tier Test Suites, AST Taint & 7 Gateways | [docs/architecture/ast-topology-and-tooling.md#1-hermetic-testing-msw-v3-interception-sastowasp--v8-coverage-pipeline-diagram-9](docs/architecture/ast-topology-and-tooling.md#1-hermetic-testing-msw-v3-interception-sastowasp--v8-coverage-pipeline-diagram-9) |',
    '| **10** | **External Integration Topology Diagram** | Cloudflare R2, Supabase, CLI Mirror Feeds & Timeouts | [docs/architecture/integrations-failure-and-ops.md#1-external-integration-topology-diagram-diagram-10](docs/architecture/integrations-failure-and-ops.md#1-external-integration-topology-diagram-diagram-10) |',
    '| **11** | **Multi-Tier Failover & Self-Healing Decision Diagram** | Circuit Breakers, Strict R2 Delivery & Worker Fallback | [docs/architecture/integrations-failure-and-ops.md#1-multi-tier-failover--self-healing-decision-diagram-diagram-11](docs/architecture/integrations-failure-and-ops.md#1-multi-tier-failover--self-healing-decision-diagram-diagram-11) |',
    `| **12** | **Edge Routing, Regional Compute & Cron Topology** | Vercel Edge PoPs, ${runtimeSpec.vercel.region} Serverless & Weekly Cron | [docs/architecture/integrations-failure-and-ops.md#1-edge-routing-regional-compute-pinning-${runtimeSpec.vercel.region}--autonomous-cron-topology-diagram-12](docs/architecture/integrations-failure-and-ops.md#1-edge-routing-regional-compute-pinning-${runtimeSpec.vercel.region}--autonomous-cron-topology-diagram-12) |`,
    '| **13** | **Multi-Tier Caching, Egress Shielding & R2 Serving** | 5-Layer Cache Hierarchy, Edge TTLs & Cloudflare R2 Cover/Text Proxy | [docs/architecture/integrations-failure-and-ops.md#2-multi-tier-caching-supabase-egress-shielding--cloudflare-r2-covertext-serving-diagram-13](docs/architecture/integrations-failure-and-ops.md#2-multi-tier-caching-supabase-egress-shielding--cloudflare-r2-covertext-serving-diagram-13) |',
    '| **14** | **Auth, Password Recovery, Session Revocation & Origin Flow** | Edge Refresh Bypass, PKCE/OTP, JWT AMR & Pre-Null Teardown | [docs/architecture/security-and-fellowship.md#3-authentication-password-recovery-session-revocation--origin-security-flow-diagram-14](docs/architecture/security-and-fellowship.md#3-authentication-password-recovery-session-revocation--origin-security-flow-diagram-14) |',
    '| **15** | **Literary Fellowship, Symposium & Marginalia Guard Topology** | Reader Circles, Symposiums, Fellow Highlights & DB Triggers | [docs/architecture/security-and-fellowship.md#1-reader-circles-symposium-lifecycle-fellow-marginalia--trigger-guards-diagram-15](docs/architecture/security-and-fellowship.md#1-reader-circles-symposium-lifecycle-fellow-marginalia--trigger-guards-diagram-15) |',
    '| **16** | **Technical SEO Crawler Routing & Structured Metadata** | Crawler vs. rsc=1 Bypass, /covers/, /og/books/, Sitemap & Schema.org | [docs/architecture/routes-hooks-and-engines.md#1-technical-seo-crawler-routing-and-structured-metadata-architecture-diagram-16](docs/architecture/routes-hooks-and-engines.md#1-technical-seo-crawler-routing-and-structured-metadata-architecture-diagram-16) |',
    '| **17** | **Multi-Format Rich Archive Lifecycle & Cross-Conversion** | R2 Pass 3 Fallback, Edge Stream, archiveBlob, Pure-JSX AST & EPUB/HTML Export | [docs/architecture/reader-components-and-state.md#17-multi-format-rich-archive-lifecycle--cross-conversion-diagram-17](docs/architecture/reader-components-and-state.md#17-multi-format-rich-archive-lifecycle--cross-conversion-diagram-17) |',
    '| **18** | **Catalog Search, Adaptive Facet RPC & Compendium Atlas** | B-Tree vs. GIN Planner, 5m LRU & Pre-Aggregated Stats | [docs/architecture/routes-hooks-and-engines.md#3-catalog-search-adaptive-facet-rpc--compendium-atlas-architecture-diagram-18](docs/architecture/routes-hooks-and-engines.md#3-catalog-search-adaptive-facet-rpc--compendium-atlas-architecture-diagram-18) |',
    '| **19** | **Multi-Jurisdictional Copyright Engine & Dynamic Vary Collapsing** | US 1930, Life+70/80/100, HTTP 451 & Global PD CDN Coalescing | [docs/architecture/routes-hooks-and-engines.md#4-multi-jurisdictional-copyright-engine--dynamic-vary-collapsing-diagram-19](docs/architecture/routes-hooks-and-engines.md#4-multi-jurisdictional-copyright-engine--dynamic-vary-collapsing-diagram-19) |',
    '| **20** | **Edge Proxy Trust Zones, Dual CSP & Fetch Metadata Isolation** | (app) Nonce CSP vs. (public) ISR CSP, 25-Bot 403 & Hotlink Guards | [docs/architecture/security-and-fellowship.md#4-edge-proxy-trust-zones-dual-csp--fetch-metadata-hotlink-isolation-diagram-20](docs/architecture/security-and-fellowship.md#4-edge-proxy-trust-zones-dual-csp--fetch-metadata-hotlink-isolation-diagram-20) |',
  ];

  const replacementBlock = [
    '<!-- BEGIN:architecture-diagrams -->',
    '## 🏛️ System Architecture',
    '',
    '> For the modular architecture hub (`Diagram 1` + Subsystem TOC linking all 7 `docs/architecture/` specifications with `Diagrams 2–20`, C4 models, temporal sequence workflows, and failure recovery trees), see [**docs/ARCHITECTURE.md**](docs/ARCHITECTURE.md).',
    '',
    '### 1. End-to-End System Context & Data Flow',
    '',
    diagram1Block,
    '',
    '---',
    '',
    `### 📚 Living Architecture Directory (${totalArchDiagrams} Interactive Diagrams)`,
    '',
    directoryRows.join('\n'),
    '<!-- END:architecture-diagrams -->',
  ].join('\n');

  const readmeContent = fs.readFileSync(readmePath, 'utf-8');
  const updatedReadme = readmeContent.replace(
    /<!-- BEGIN:architecture-diagrams -->[\s\S]*?<!-- END:architecture-diagrams -->/,
    replacementBlock
  );

  if (updatedReadme !== readmeContent) {
    fs.writeFileSync(readmePath, updatedReadme, 'utf-8');
  }
}

function syncSecurityArchitectureDocument({ rootDir, runtimeSpec }) {
  const securityPath = path.join(rootDir, 'SECURITY.md');
  if (!fs.existsSync(securityPath)) return;

  let eslintRuleNames = [];
  try {
    const securityPlugin = require('../../eslint-rules/bookarium-security');
    const rulesObj =
      (securityPlugin && (securityPlugin.rules || securityPlugin.bookariumSecurityPlugin?.rules)) || {};
    eslintRuleNames = Object.keys(rulesObj);
  } catch {
    eslintRuleNames = [];
  }

  const sastModule = require('../sast-validators');
  const sastExports = Object.keys(sastModule);
  const sastConstants = sastExports.filter((name) => /^[A-Z0-9_]+$/.test(name));
  const sastValidators = sastExports.filter((name) => !/^[A-Z0-9_]+$/.test(name));

  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const schemaText = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, 'utf-8') : '';
  const sqlEntities = extractSqlSchemaEntities(schemaText);
  const publicTableList = sqlEntities.tableNames.map((name) => `\`public.${name}\``);
  if (sqlEntities.hasMigrationLedger) {
    publicTableList.push('`supabase_migrations.schema_migrations`');
  }
  const publicTableCount = sqlEntities.tableNames.length;
  const totalDbTableCount = publicTableCount + (sqlEntities.hasMigrationLedger ? 1 : 0);

  const formattedRules = eslintRuleNames.map((rule) => `\`${rule}\``).join(', ');
  const formattedValidators = sastValidators.map((fn) => `\`${fn}\``).join(', ');
  const formattedConstants = sastConstants.map((c) => `\`${c}\``).join(', ');
  const userLinkedTablesList =
    sqlEntities.userScopedTables && sqlEntities.userScopedTables.length > 0
      ? sqlEntities.userScopedTables.map((name) => `\`${name}\``).join(', ')
      : '`invite_rate_limit_events`, `symposium_sessions`, `reader_circles`, `user_accolades`, `user_annotations`, `reading_progress`, `user_favorites`, `user_book_curation`, `user_reading_habits`, `bookshelf_items`, `bookshelves`, `profiles`';
  const userLinkedCount =
    sqlEntities.userScopedTables && sqlEntities.userScopedTables.length > 0
      ? sqlEntities.userScopedTables.length
      : 12;
  const requiredHeadersList = Array.isArray(sastModule.REQUIRED_SECURITY_HEADERS)
    ? sastModule.REQUIRED_SECURITY_HEADERS.map((h) => `\`${h}\``).join(', ')
    : '';

  const blockLines = [
    '<!-- BEGIN:security-architecture -->',
    '## Security Architecture & Core Safeguards',
    '',
    'Bookarium incorporates multi-layered security controls designed into its architecture and synchronized deterministically from live source AST (`scripts/generate-architecture-matrix.js` via `npm run docs:sync`) and enforced in `Pass 5` (`auditSecurityDocumentationParity`):',
    '',
    '> **Visual Security Architecture Diagrams**: For live AST-synced Mermaid flowcharts covering Edge CSP nonces, Login-CSRF `/auth/verify`, fail-closed JWT `amr` recovery/deletion, Fellowship RPC guards, and external trust boundaries, see [**Security Trust Zones & Fellowship Topology**](docs/architecture/security-and-fellowship.md) and [**External Integrations, Failure Modes & Edge Ops**](docs/architecture/integrations-failure-and-ops.md).',
    '',
    '1. **Zero Secret Footprint, Trojan Source Defense, Env Parity & Transitive Boundary Isolation (Pass 0.5 Scanner)**:',
    '   - Automated pre-commit scanning (`scripts/verify-build.js`) prevents accidental commits of API keys, RSA/EC/OpenSSH private keys, GitHub PATs (`github_pat_` & `ghp_`), Supabase tokens (`sbp_`, `sbs_`, `sb_secret_`), Cloudflare R2 / AWS S3 credentials (`AKIA`/`ASIA`, `r2_access_key_id`, `r2_secret_access_key`), OpenAI/Anthropic (`sk-proj-`, `sk-ant-`), Google Cloud/Gemini (`AIza`), npm (`npm_`), Vercel (`vercel_`), and Stripe (`sk_live_`, `rk_live_`) tokens, Base64URL-decoded Supabase `service_role` JWTs, Slack/Discord webhooks, PostgreSQL connection strings with embedded credentials, Unicode Trojan Source bidirectional overrides (`CVE-2021-42574`) and hidden zero-width control characters, tracked `.env*`/`.pem`/`.key` files, oversized binaries (`> 5 MB`), undocumented `NEXT_PUBLIC_*` / `NEXT_PUBLIC_R2_*` variables (`validateEnvAndPrivilegeBoundariesAst` against `.env.example`, blocking `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in client modules), or direct/transitive client$\\to$server AST dependency leaks (`src/lib/supabase/server.ts`, `src/lib/supabase/middleware.ts`, `src/lib/r2-client.ts`, `next/headers`, `fs`, `child_process`, `zlib`, `net`, `tls`).',
    `2. **7-Pillar OWASP Pre-Commit SAST, Supply-Chain License SCA & ${eslintRuleNames.length}-Rule AST Taint Suite (Pass 0.75 & Pass 7)**:`,
    `   - Automated pre-commit gates (\`npm run security:audit\`, \`scripts/lib/sast-validators.js\`, and \`scripts/eslint-rules/bookarium-security.js\`) enforce seven security pillars alongside a custom ${eslintRuleNames.length}-rule ESLint & Babel AST engine (${eslintRuleNames.length - 2} security/taint rules + 2 engineering/policy governance rules, reported distinctly from \`Pass 5\` documentation/governance checks):`,
    '     1. **Supply-Chain Lockfile Sanity, Offline Copyleft License SCA, Workflow Integrity & CVE Audit**: Enforces `package-lock.json` `lockfileVersion >= 3`, mandatory `sha512-` SRI integrity digests and `https://registry.npmjs.org/` resolution origins on all non-bundled entries (exempting only workspace links and `inBundle`/`bundled` children beneath verified registry+SRI ancestors), `package.json` specifier synchronization, offline `BANNED_PACKAGE_LICENSES` (`GPL`/`AGPL` copyleft detection matching PR `dependency-review.yml`), lockfile `hasInstallScript` allowlisting (`ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES`), and blocks unauthorized lifecycle hooks including `\'dependencies\'` (`validatePackageLockAndLifecycle`); scans `.github/workflows/*.yml` and `.github/dependabot.yml` for explicit read-only top-level `permissions:` (banning `write-all` and top-level write scopes), 40-char immutable commit-SHA `uses:` pinning, `persist-credentials: false` on every `actions/checkout`, anti-`pull_request_target` write safety, `set -euo pipefail` + `limit=0` validation on sync workflows, full-span `${{ ... }}` untrusted context & comment-resilient YAML block-scalar `run:` shell interpolation safety (including `format`/`toJSON`, `needs.*.outputs`, `github.ref`, & `inputs.*`), per-job zero-checkout `gh` CLI `--repo`/`GH_REPO` scoping, `always() && !cancelled()` guards, `catalog-sync.yml` `refs/heads/master` + `--require-checksum` checks, `release.yml` read-only `verify` vs zero-checkout `contents: write` `publish` job isolation, per-job comment-stripped `workflow_run` `head_sha` `head_repository.full_name == github.repository` enforcement, and Dependabot `cooldown` (`>= 1d`) (`validateGitHubWorkflowSecurity`); and runs a single-pass blocking full-tree `npm audit --json` audit (`0` High/Critical CVEs across runtime & devDependencies, plus `moderate` advisory visibility warnings).',
    '     2. **API Route Rate Limiting, Per-Method Guard & R2/SSRF Boundary (`validateApiRoutesSecurityAst`, `validateR2ClientSecurityAst`, paired with `no-unsafe-fetch`, `no-client-server-boundary-violation`, & `no-secret-env-or-public-route-leak`)**: Verifies per-HTTP-method `RateLimiter.check()` across function, HOF, and `ExportSpecifier` handlers, `isGlobalFetchCall`, and control-flow-dominating `isAllowedR2EndpointUrl()` guards with zero tainted `fetch()` targets across public API routes plus strict R2-only upstream endpoint verification (`redirect: \'manual\'`, banning runtime Project Gutenberg and mirror host literals across `/api/books/content` and `src/lib/r2-client.ts` via `validateR2ClientSecurityAst`), paired with Pillar 4 ESLint AST rules banning `gutendex.com` / `copyright=true` / direct PG fetches (`enforce-gutenberg-and-copyright-policy`), enforcing per-handler `buildApiSecurityHeaders()` (with no cross-handler bleed), rejecting client/response `{ ...process.env }` spreads (excluding CLI `scripts/`), enforcing `sameSite`/`secure` cookies across function and arrow route handlers, and `@/lib/server-rsc-nav` / `node:http(s)` client isolation (`ADR-080`, `ADR-084`).',
    '     3. **DOM XSS, Reverse Tabnabbing, ReDoS, Double-Escaping & CLI Execution Guard (`no-dangerous-execution`, `no-unsafe-dom-injection`)**: Blocks `eval()`, `new Function()`, string-based `setTimeout`/`setInterval`, non-`false` `shell:` options (`{ shell: true }`, `{ shell: \'/bin/sh\' }`) and raw shell spawns in `src/` and `scripts/` (requiring shell-free `spawn(..., { shell: false })` + `sanitizeLocalDevUrl` in `scripts/open-browser.js`), catastrophic backtracking ReDoS regex literals and static `new RegExp()` literals (`CWE-1333`), `dangerouslySetInnerHTML`, `.innerHTML =`, `.outerHTML =`, `iframe.srcdoc`, `.setAttribute(\'srcdoc\'|\'href\'|\'src\', ...)`, `document.write()`, `.insertAdjacentHTML()`, `.createContextualFragment()`, `.setHTMLUnsafe()`/`.parseHTMLUnsafe()`, `DOMParser.parseFromString` outside `epub-reader.ts` (and `image/svg+xml` everywhere), chained XML/HTML entity `.replace()` double-escaping and double-unescaping (`CWE-116` / `js/double-escaping`), static, TS-cast/constant-folded, and dynamic JSX `href`/`src` URI scheme expressions (`javascript:`/`vbscript:`/`data:text/html,`), `<a target="_blank">` / `window.open(..., \'_blank\')` missing `noopener`/`noreferrer` (`CWE-1022`), and wildcard `postMessage(data, \'*\')` (`CWE-345`), while `sanitizeBookFormatUrl()` constrains client format URLs (`extractBookFormats`) to `https:` (plus opt-in `blob:` exclusively for offline cover previews).',
    '     4. **Open Redirect Sanitization, Categorized Sanitizers, Server/Client/CLI Request Taint & Gutenberg Policy AST Guards (`no-unvalidated-redirect`, `no-tainted-request-sink`, `enforce-gutenberg-and-copyright-policy`)**: Enforces literal-first scoped `sanitizeRedirectPath` and `resolveCanonicalAuthOrigin` (`src/lib/redirect-sanitizer.ts`, `validateRedirectRoutesAst`) across `redirect()`, `permanentRedirect()`, and `Location` headers; performs flow-sensitive AST taint tracking with reassignment eviction, compound-assignment taint propagation, recursive pattern destructuring (`extractPatternBindingNames`), and De Morgan `&&`/`||` guard soundness across server request sources (`request params`, `searchParams.get/getAll()`, `request.headers.get()`, `cookies.get/getAll()`, `request.formData()/formData.get()`, `request.json()`), client navigation sources (`useSearchParams().get()`, `window.location.{href,search,hash,pathname}`, `document.referrer` -> `router.push()`/`replace()` & JSX `href`/`src`/`action`/`formAction` exempting static non-protocol-relative `/path` and `ROUTES.*` prefixes), and CLI `scripts/` `process.argv` inputs (to `shell`, `\'local-dev-url\'`-narrowed `spawn(..., { shell: false })` args, global/alias/optional-chaining `fetch`, `new Request()`, Node `https.get`/`http.get`, `redirect`/`Location`, `DOMParser.parseFromString`, PostgREST `.or()`/`.filter()` `CWE-943`, dynamic `new RegExp()` `CWE-1333`, and external navigation while exempting local CLI flags passed to `fs` paths/computed keys) using categorized sanitizer sets with array/conditional sanitizer intersection (`getNodeSanitizedSinks`); and runs `enforce-gutenberg-and-copyright-policy` to block literal/template/concatenated `fetch()` calls targeting Project Gutenberg hosts across `src/**` & non-test `scripts/**` and enforce 78k-row `public.books` index invariants.',
    '     5. **MIT License & Public Domain (`copyright=false`) Verification**: Verifies `package.json` MIT licensing and validates `copyright !== true` public domain filtering on catalog hooks via Babel AST (`validatePublicDomainFilterAst`).',
    `     6. **PostgreSQL Row Level Security (RLS), Column-Locked Preferences, Privacy-Scoped RPCs, Trigger Isolation & 4-Layer Rule 9 Teardown Parity**: Statically verifies via comment-stripped SQL parsing (\`validateSqlSchemaSecurity\`, \`stripSqlComments\`, \`extractSqlFunctions\`) \`ENABLE ROW LEVEL SECURITY\` across all ${totalDbTableCount} database tables (${publicTableCount} public tables + \`supabase_migrations.schema_migrations\`), explicit 15-column \`GRANT SELECT\` and 13-column \`GRANT UPDATE\` on \`public.profiles\` (with revoked direct \`INSERT\`/\`DELETE\` and \`UPDATE (username)\` privileges, locking \`public.profiles.preferences\` & \`deletion_requested_at\` paired with \`public.get_own_profile()\`, rate-limited \`public.update_scholar_username(TEXT)\` & index-aligned \`public.get_public_profile_by_username(TEXT)\`), 100% DDL/policy/trigger idempotency (\`CREATE TABLE IF NOT EXISTS\`, \`CREATE INDEX IF NOT EXISTS\`, \`DROP POLICY IF EXISTS\`, \`DROP TRIGGER IF EXISTS\`), \`(select auth.uid())\` \`InitPlan\` scalar subquery wrapping (\`0003_auth_rls_initplan\`) and single-permissive-policy-per-action consolidation (\`0006_multiple_permissive_policies\`), strict non-\`SELECT\` permissive write-RLS isolation (including policies omitting \`FOR\` and requiring exclusive \`TO service_role\`, default-shelf deletion guard \`AND is_default = false\` on \`public.bookshelves\` \`DELETE\`, plus \`status = 'pending'\` + target \`is_public = true\` and accepted-circle \`EXISTS\` checks on \`reader_circles\` / \`symposium_sessions\` inserts), \`SET search_path = ''\` (including trailing attribute clauses and \`$tag$\` delimiters) and \`REVOKE EXECUTE ... FROM PUBLIC, anon\` across all \`SECURITY DEFINER\` functions (including \`public.get_own_profile()\`, 1D-validated privacy-scoped \`public.get_fellow_profiles(UUID[])\`, append-only \`public.invite_rate_limit_events\`-backed \`public.invite_scholar_by_username(TEXT)\` with unified \`uid:<uuid>\` keys, \`24h\` post-decline cooldowns, and unconnected private-handle \`'not_found'\` masking, \`public.request_account_deletion_challenge()\`, \`public.cancel_account_deletion_challenge()\`, toggle-gated \`public.get_public_reading_habits(UUID)\` & \`public.get_public_profile_by_username(TEXT)\`, \`public.query_books_by_facet()\` (\`SET statement_timeout = '2s'\`, \`v_offset > 2400\` / massive \`> 1200\` / \`'en'\` \`>= 500\` empty-set return, \`'en'\` B-Tree fast path & zero massive \`COUNT(*) OVER()\`), challenge-bound 30-min JWT \`amr\`-gated \`public.delete_current_user()\`, and owner-scoped session RPCs \`public.get_active_sessions()\` with SQL-level IP masking and \`public.revoke_user_session(UUID)\` (plus active \`auth.sessions\` checks across all 9 authenticated \`SECURITY DEFINER\` RPCs)), full PostgREST RPC revocation (\`REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated\`) across all \`RETURNS TRIGGER\` functions in \`supabase/schema.sql\`, monotonic participant column-lock & server-side dual-100 auto-completion, circle/symposium insert rate-limit & \`24h\` decline cooldown, pinned-accolade & cascade triggers (\`public.enforce_fellowship_update_guard()\`, \`public.enforce_invite_rate_limit()\`, \`public.enforce_pinned_accolade_limit()\`, \`public.cascade_delete_symposium_on_circle_removal()\`, \`public.enforce_profile_immutability()\` on \`INSERT\`/\`UPDATE\`, \`public.enforce_bookshelf_immutability()\` (\`trg_bookshelves_immutability_guard\` locking \`id\`/\`user_id\`/\`is_default\`/\`created_at\` on \`BEFORE UPDATE\`)), 9-table statement-level transition-table advisory-locked per-user row quota triggers (\`public.enforce_user_row_quota()\`, \`AFTER INSERT ... REFERENCING NEW TABLE AS inserted_rows FOR EACH STATEMENT\`), 1D \`array_ndims\`/\`cardinality\`, finite \`NaN\`-free payload/position, bounded \`book_id\` (\`1..10,000,000\` across 6 tables), and \`annual_goal_year\` (\`1970..2100\`) \`CHECK\` constraints (all 20 \`NOT VALID\` constraints of 28 total promoted via idempotent \`VALIDATE CONSTRAINT\` to \`convalidated = true\`, incl. \`chk_reading_progress_bounds\`), AST call-graph Rule 9 teardown parity (\`validateRule9AuthStoreParityAst\`, enforcing fail-closed atomic \`delete_current_user()\` error checks, explicit 14-col/per-action outbox payload allowlists in \`auth-payload-utils.ts\` / \`bookshelf-outbox.ts\` / \`annotation-cloud-sync.ts\`, \`prepareStoreForAuthenticatedUser\` cross-account isolation, device/quote/SW Cache Storage cleanup, and local-only \`clearGuestDeviceData()\`), and 1:1 table/column parity with \`src/types/database.types.ts\` (\`Pass 5\`).`,
    `     7. **OWASP HTTP Security Headers, Dual-Layout CSP Boundary, Proxy/Auth AST Guard, Compiled Manifest Parity, Live Loopback HTTP Probe & Service Worker AST Guard**: Verifies all ${Array.isArray(sastModule.REQUIRED_SECURITY_HEADERS) ? sastModule.REQUIRED_SECURITY_HEADERS.length : 7} hardened security headers (${requiredHeadersList}) with absent \`X-Powered-By\` (\`poweredByHeader: false\`) and exact Supabase \`connect-src\` origin pinning, CSP \`object-src 'none'\`, \`frame-ancestors 'none'\`, \`form-action 'self'\`, \`base-uri 'self'\`, \`worker-src 'self' blob:\`, \`!isDev && isHttps\`-gated \`upgrade-insecure-requests\`, zero production \`'unsafe-inline'\` in \`script-src\` on \`/(.*)\` and all \`(app)\` routes (path-scoped \`publicIsrCspHeader\` restricted strictly to the 11 zero-auth \`(public)\` static/ISR prefixes), non-inverted \`isDev\`-gated \`unsafe-eval\` stripping, \`!isDev\` HSTS, and \`X-Frame-Options: DENY\` in both \`next.config.ts\` (\`validateNextConfigSecurityHeadersAst\`) and \`src/lib/csp.ts\` (\`validateCspBuilderAst\`), Edge proxy/opt-in geo/auth-cookie hardening rejecting hardcoded falsy \`secure\` attributes (\`validateProxyAndAuthHardeningAst\`), compiled \`.next/routes-manifest.json\` parity (\`validateNextBuildHeaderManifest\` in \`Pass 7\`), live loopback \`127.0.0.1\` \`next start\` response probing (\`validateLiveHttpSecurityResponse\` verifying runtime OWASP headers, absent \`X-Powered-By\`, per-request cryptographic CSP nonce rotation on \`/\` & \`/auth/verify\`, nonce-free \`(public)\` static legal/ISR hub & API caching, \`403\` Fetch Metadata anti-deeplink/cross-site rejections on \`/api/books/content\` & \`/covers/*\`, \`400\` legacy \`type=card\` / SSRF / param / invalid-ID rejections, \`/auth/verify\` \`no-store\` + \`Referrer-Policy: origin\` headers, \`307\` canonical \`?s=\` redirects, and \`no-store\` + \`CORP: same-origin\` origin-locked \`/auth/callback\` redirects), and Babel AST verification of \`public/sw.js\` (\`validateServiceWorkerSecurity\`).`,
    '3. **Continuous Cloud Code Scanning & PR Supply-Chain Review (GitHub CodeQL & Dependency Review)**:',
    '   - [`.github/workflows/codeql.yml`](.github/workflows/codeql.yml) (`push`/`pull_request` on `main`/`master`/`dev` + `cron: 30 1 * * 1`) continuously analyzes `javascript-typescript` and `actions` workflows into GitHub Security SARIF alerts, while [`.github/workflows/dependency-review.yml`](.github/workflows/dependency-review.yml) gates PRs against high/critical dependency CVEs and incompatible copyleft (`GPL`/`AGPL`) licenses.',
    '4. **PostgreSQL Row Level Security (RLS)**:',
    `   - Cloud synchronization utilizes Supabase PostgreSQL with strict RLS policies (\`(select auth.uid()) = user_id\`, participant isolation, and read-only public catalog policies) across all ${totalDbTableCount} database tables: ${publicTableList.join(', ')}. Users cannot read, mutate, or delete private records belonging to other accounts.`,
    '5. **Public Domain Integrity & Safe Ingestion**:',
    '   - All catalog queries strictly enforce `copyright=false`. Ingested Gutenberg texts are parsed through isolated Web Workers and sanitized reflow algorithms to guard against script injection (XSS), while weekly catalog ingestion (`scripts/sync-gutenberg-catalog.js`, `scripts/lib/gutenberg-rsync.js`) uses official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`pg_catalog.csv.gz` & `rdf-files.tar.bz2` only, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic port-873 `rsync` failover (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`, `--list-only` `expectedBytes` checks, `30s` CI progress heartbeats, `< 64 KB/s` throttle failover), `MAX_RDF_UNCOMPRESSED_BYTES` (`6 GiB`) / `MAX_RDF_LINE_BYTES` (`2 MiB`) + `tarProc.kill()` streaming bounds, fail-closed `tar`/`rsync` exit status, strict integer flag parsing, wire `SHA-256` digests, and companion `.sha256` sidecars (`crypto.timingSafeEqual`).',
    '6. **Offline-First Data Isolation**:',
    '   - Stored books, notes, and reading positions reside in client-side browser storage (`localStorage` and `IndexedDB`) and are never exposed to untrusted third-party trackers or ad networks.',
    '7. **Automated Validator, Policy & Custom ESLint Rule Inventory (AST-Synced)**:',
    `   - **${eslintRuleNames.length} Custom ESLint & Babel AST Rules (\`scripts/eslint-rules/bookarium-security.js\` delegating to \`scripts/eslint-rules/{network-and-redirect-rules,dom-exec-and-taint-rules,boundary-policy-and-test-rules}.js\`)**: ${formattedRules}.`,
    `   - **${sastValidators.length} Stateless SAST / Parity Validators (\`scripts/lib/sast-validators.js\` barrel over \`scripts/lib/sast/*\`)**: ${formattedValidators}.`,
    `   - **${sastConstants.length} Enforced Security Policy Constants**: ${formattedConstants}.`,
    '',
    '---',
    '',
    '## 🛡️ Enterprise Defense-in-Depth & Resiliency Matrix',
    '',
    'Bookarium implements a comprehensive defense-in-depth model across the edge, serverless runtime, CI/CLI ingestion pipelines, and offline client layers:',
    '',
    '| Security Vector | Implementation & File Path | Protection Mechanism |',
    '|---|---|---|',
    `| **Sliding-Window Rate Limiting** | [\`src/lib/rate-limiter.ts\`](src/lib/rate-limiter.ts) & [\`src/lib/api-utils.ts\`](src/lib/api-utils.ts) | Zero-dependency \`globalThis\`-anchored sliding-window rate limiters with MRU tail refresh and IPv6 \`/64\` prefix normalization (\`getRateLimitClientKey\`) isolating serverless compute, Supabase Auth, and private Cloudflare R2 reads by endpoint mode (\`booksApiRateLimiter\`: ${runtimeSpec.rateLimits.booksApi} req/min on \`/api/books\` and \`/api/books/translations\`; \`catalogTaxonomiesRateLimiter\`: ${runtimeSpec.rateLimits.catalogTaxonomies} req/min on \`/api/books/taxonomies\`; \`bookContentRateLimiter\`: ${runtimeSpec.rateLimits.bookContent} req/min on verified same-origin \`/api/books/content\` text & archives; \`bookContentUnverifiedRateLimiter\`: ${runtimeSpec.rateLimits.bookContentUnverified} req/min on contextless raw text & archives; \`bookCardRateLimiter\`: ${runtimeSpec.rateLimits.bookCard} req/min on \`/og/books/[file]\` \`next/og\`; \`bookCoverRateLimiter\`: ${runtimeSpec.rateLimits.bookCover} req/min on \`type=cover\` & \`/covers/[file]\`; \`profileCardRateLimiter\`: ${runtimeSpec.rateLimits.profileCard} req/min on \`/api/profiles/card\`; \`profileRevalidateRateLimiter\`: ${runtimeSpec.rateLimits.profileRevalidate} req/min on \`/api/profiles/revalidate\`; \`authCallbackRateLimiter\`: ${runtimeSpec.rateLimits.authCallback} req/min on \`/auth/callback\`; \`clientErrorsRateLimiter\`: ${runtimeSpec.rateLimits.clientErrors} req/min on \`/api/client-errors\`), with automatic 30s GC + \`>= 10s\` throttled capacity eviction, fail-closed rightmost-hop IP extraction, \`429 Too Many Requests\` (\`Cache-Control: no-store, max-age=0\` + \`Retry-After\`), and companion Vercel Dashboard Firewall / WAF rules. |`,
    `| **${eslintRuleNames.length}-Rule ESLint & Babel AST Request-Taint Engine** | [\`scripts/eslint-rules/bookarium-security.js\`](scripts/eslint-rules/bookarium-security.js) & [\`scripts/verify-build.js\`](scripts/verify-build.js) (\`scripts/lib/verify/*\`) | Dual-engine static security analyzer running continuously in ESLint 10 (\`npm run lint\`) and standalone Babel AST verification across \`src/\`, \`scripts/**/*.{js,cjs}\`, \`public/sw.js\`, and root JS/TS config files (\`npm run security:audit\`, with explicit \`ast-parse-error\` reporting), delegating rules to \`scripts/eslint-rules/{network-and-redirect-rules,dom-exec-and-taint-rules,boundary-policy-and-test-rules}.js\` and enforcing all ${eslintRuleNames.length} custom rules (${formattedRules}) across server, client (\`useSearchParams()\`/\`window.location\`/\`document.referrer\` -> \`router.push\`/\`replace\` & JSX navigation/src), and CLI (\`process.argv\`, non-\`false\` \`shell:\` ban, \`'local-dev-url'\`-narrowed \`spawn\`, Node \`https.get\`/\`http.get\`) paths with reassignment eviction, De Morgan guard soundness, & array/conditional sanitizer intersection. |`,
    '| **Stateless Babel AST Validators, Offline Copyleft SCA & Circular Security Doc Parity** | [`scripts/lib/sast-validators.js`](scripts/lib/sast-validators.js) & [`scripts/lib/sast-validators.test.ts`](scripts/lib/sast-validators.test.ts) | Isolated pure validators tested adversarially in Vitest enforcing offline `package-lock.json` `GPL`/`AGPL` copyleft & non-bundled SRI detection (`BANNED_PACKAGE_LICENSES`, `BANNED_LIFECYCLE_HOOKS` incl. `\'dependencies\'`), AST env/API (dominance + HOF/specifier handlers)/redirect/public-domain/Rule-9/SW/header/workflow/SQL/hook checks, `Pass 7` compiled routes-manifest & live `127.0.0.1` `next start` HTTP/redirect probe verification (`validateLiveHttpSecurityResponse`), and fail-closed `Pass 5` circular parity across `SECURITY.md` (`auditSecurityDocumentationParity`). |',
    '| **Catalog Feed HTTPS Primary, `rsync` Failover & Snapshot `.sha256` Integrity** | [`scripts/sync-gutenberg-catalog.js`](scripts/sync-gutenberg-catalog.js), [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js) & [`.github/workflows/catalog-sync.yml`](.github/workflows/catalog-sync.yml) | Acquires strictly the 2 official bulk feed archives (`pg_catalog.csv.gz`, `rdf-files.tar.bz2`) via `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`redirect: \'manual\'`, `<= 3` hops validated against `ALLOWED_OFFICIAL_PG_FEED_HOSTS`, HTTPS-only, empty credentials/port via `assertAllowedOfficialPgFeedUrl`, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic `rsync` `::gutenberg-epub/feeds/` failover (`ftp.ibiblio.org` -> `aleph.gutenberg.org`, `--list-only --no-motd` freshness ranking, `30s` CI progress heartbeats, `< 64 KB/s` throttle failover past `45s`), bounds RDF decompression (`6 GiB` total / `2 MiB` line + `tarProc.kill()`), validates strict integer `--limit=`/`--batch-size=` flags and Markdown-escaped step summaries, fails closed on non-zero `tar`/`rsync` exit codes so damaged/incomplete archives never parse or partially mutate Supabase, logs wire `SHA-256` digests & active transport to `$GITHUB_STEP_SUMMARY`, preserves cached/live-DB `copyright: true` flags and defers unverified brand-new rows during total RDF outages (`reconcileBatchWithoutRdfRights`), and protects `catalog-cache` GitHub Release snapshots with atomic `.sha256` sidecars, independent job-output `snapshot_sha256` verification, `--require-checksum`, `refs/heads/master` branch guards, and `crypto.timingSafeEqual` verification. |',
    '| **Authoritative Catalog & Cloud Outage Immunity** | [`src/lib/catalog/`](src/lib/catalog/), [`src/lib/r2-client.ts`](src/lib/r2-client.ts), [`src/stores/useBookshelfStore.ts`](src/stores/useBookshelfStore.ts) & [`src/lib/bookshelf-cloud-sync.ts`](src/lib/bookshelf-cloud-sync.ts) | Primary Supabase PostgreSQL catalog (`public.books`) with bundled curated archive fallback (`src/lib/catalog/curated-fallback.ts`) when unconfigured, fail-closed `HTTP 503` protection against degraded CDN caching, and strict private Cloudflare R2 asset streaming (`covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, failing closed with `404`/`503` and zero runtime Project Gutenberg fallback or browser cover hotlinking). Reading positions, bookmarks, audio telemetry, account profiles, annotations, and downloaded texts/archives remain 100% functional offline via IndexedDB and local Zustand storage, with automatic `online` event reconciliation (`flushOutbox`). |',
    '| **HTTP Security Headers & Dual-Layout CSP Boundary** | [`next.config.ts`](next.config.ts), [`src/lib/csp.ts`](src/lib/csp.ts) & [`src/proxy.ts`](src/proxy.ts) | Enforces `poweredByHeader: false` (`X-Powered-By` stripped) and strict zero-`\'unsafe-inline\'` production `script-src` Content-Security-Policy on `/(.*)` and all `(app)` routes with per-request 128-bit cryptographic nonces (`\'nonce-<base64>\' \'strict-dynamic\'`), while path-scoping `publicIsrCspHeader` (`script-src \'self\' \'unsafe-inline\'`, zero prod `\'unsafe-eval\'`, `object-src \'none\'`, `frame-ancestors \'none\'`) strictly to the 11 cookie-free zero-auth `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) alongside `COOP: same-origin`, HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, and `Permissions-Policy`. |',
    '| **Public Auth Bot & Abuse Defense (Turnstile & Honeypot)** | [`src/components/auth/TurnstileChallengePanel.tsx`](src/components/auth/TurnstileChallengePanel.tsx), [`src/components/auth/TurnstileWidget.tsx`](src/components/auth/TurnstileWidget.tsx), [`src/components/auth/AuthModal.tsx`](src/components/auth/AuthModal.tsx), [`src/components/auth/EmailSentView.tsx`](src/components/auth/EmailSentView.tsx), [`src/components/account/AccountDeleteModal.tsx`](src/components/account/AccountDeleteModal.tsx), [`src/components/account/AccountPasswordFormCard.tsx`](src/components/account/AccountPasswordFormCard.tsx), [`src/components/account/AccountIdentityCard.tsx`](src/components/account/AccountIdentityCard.tsx), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<src/app/(app)/auth/confirm-deletion/page.tsx>) & [`src/stores/useAuthStore.ts`](src/stores/useAuthStore.ts) | Shared zero-dependency lazy-loaded Cloudflare Turnstile Managed CAPTCHA panel (`TurnstileChallengePanel` / `TurnstileWidget`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `render=explicit`, automatic single-use token reset on submission/view change, zero scripts/UI rendered when blank) protecting `AuthModal` (sign-in, sign-up, magic link, forgot-password), `EmailSentView` resends, `AccountPasswordFormCard` password updates & reset emails, `AccountIdentityCard` verification resends, `AccountDeleteModal`, and `/auth/confirm-deletion` resend confirmation while forwarding `captchaToken` verification across all 5 public Supabase GoTrue endpoints (`signInWithPassword`, `signUpWithPassword`, `signInWithOtp`, `resetPasswordForEmail`, `resendVerificationEmail`), paired with an off-screen `website_url` Honeypot input (`tabIndex={-1}`, `aria-hidden="true"`) in `AuthModal` that silently blocks automated form-filling bots. |',
    `| **SSRF, R2 SigV4 & CLI Feed Bounding** | [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), [\`src/lib/r2-client.ts\`](src/lib/r2-client.ts), [\`scripts/lib/r2-sigv4.js\`](scripts/lib/r2-sigv4.js), [\`scripts/sync-gutenberg-catalog.js\`](scripts/sync-gutenberg-catalog.js), [\`scripts/sync-r2-assets.js\`](scripts/sync-r2-assets.js), [\`scripts/scan-r2-content.js\`](scripts/scan-r2-content.js), [\`scripts/ingest-translations.js\`](scripts/ingest-translations.js) & [\`scripts/sync-featured-quotes.js\`](scripts/sync-featured-quotes.js) | Server-only and CI AWS SigV4 R2 requests (\`R2_ACCOUNT_ID\`/\`R2_BUCKET_NAME\` regex validation, \`assertValidR2ConfigIfPresent\` partial/malformed fail-fast, read-fail/union-merged \`_meta/r2-sync-state.json.gz\` protection with \`unrecoverableTexts\` rich-fallback cooldown separation, \`isAllowedR2EndpointUrl\`, \`redirect: 'manual'\`, pre-read \`stat.size\` checks & per-pass \`--max-size=\` rsync caps across \`MAX_R2_COVER_BYTES\`, \`MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB\`, & \`MAX_R2_ARCHIVE_BYTES\`, bounded \`${runtimeSpec.r2.maxBookMb} MB\` gzip \`maxOutputLength\`, \`${runtimeSpec.r2.maxArchiveMb} MiB\` \`MAX_R2_ARCHIVE_BYTES\` w/ \`PK\\x03\\x04\` magic-byte verification & \`${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s\` idle timeout, \`${runtimeSpec.r2.maxCoverMb} MB\` JPEG \`FF D8 FF\` cover ceiling, Read-Only Vercel vs bucket-scoped Read/Write CI token separation, \`RICH_FALLBACK_BATCH_SIZE = ${runtimeSpec.cli.r2RichFallbackBatchSize}\`, plus zero-\`npm ci\` literal \`indexOf\` R2 \`.txt.gz\` integrity auditing & Markdown-escaped summaries), operand-guarded shell-free targeted \`spawn('rsync', ..., { shell: false })\` (\`assertSafeRsyncOperand\`, \`--\` separators, \`['--', 'rsync', ...]\` WSL boundary) with strict host/filename allowlists (\`RSYNC_HOSTS\`, \`isAllowedRsyncFeedFile\`, \`resolveFeedRsyncRemoteSpec\`, \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\` throttle warmup) and zero bulk HTTP/HTTPS PG book/cover scraping (only the 2 official \`/cache/epub/feeds/\` HTTPS catalog archives), fail-closed \`filterValidCatalogBookIds\`, and strict \`copyright !== true\` upload ban + \`${Math.round(runtimeSpec.cli.r2MinActiveForPrune / 1000)}k\`-book withdrawn delete guard. |`,
    `| **API Query Allowlisting, Bounds & CORP / Fetch Metadata Isolation** | [\`src/lib/api-utils.ts\`](src/lib/api-utils.ts), [\`src/lib/catalog/query-parser.ts\`](src/lib/catalog/query-parser.ts), [\`src/lib/catalog/supabase-query-builder.ts\`](src/lib/catalog/supabase-query-builder.ts), [\`src/lib/catalog/catalog-mappers.ts\`](src/lib/catalog/catalog-mappers.ts) & [\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) | Strict per-route query parameter allowlists (\`hasUnexpectedQueryParams\` across \`/api/books\`, \`/api/books/taxonomies\` [\`kind\` or mutually exclusive \`author_slug\` matching \`/^[a-z0-9-]{1,80}$/\`], \`/api/books/translations\`, \`/api/books/content\` [\`id\`, \`type\` only — legacy \`type=card\` retired -> \`400 no-store\`], rejecting unknown params and production \`?country=\` with \`400 no-store\`), numeric/length caps, \`nosniff\`, \`Cross-Origin-Resource-Policy\` (\`cross-origin\` exclusively for \`/og/books/[file]\`, \`/og/site.png\`, and \`/api/profiles/card\` OpenGraph PNGs; \`same-origin\` across catalog JSON, taxonomies JSON, translations JSON, text/archive streams, cover proxies, and error responses), and W3C Fetch Metadata anti-deeplink, cross-site & raw-text scraper UA isolation (\`guardContentAssetRequest\` + \`isDisallowedRawTextBotUserAgent\` -> \`403 no-store\` without mutating \`Vary\`). |`,
    '| **Open Redirect, Login-CSRF & Canonical Auth Origin Defense** | [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts), [`src/app/(app)/auth/verify/page.tsx`](<src/app/(app)/auth/verify/page.tsx>), [`src/app/providers.tsx`](src/app/providers.tsx) & [`src/lib/redirect-sanitizer.ts`](src/lib/redirect-sanitizer.ts) | Path sanitization (`sanitizeRedirectPath`) guaranteeing OAuth and magic-link redirect paths strictly originate from trusted relative roots while rejecting ASCII control chars (`/%09/`, `%0a`, `%0d`), backslashes, and WHATWG URL origin escapes, paired with `authCallbackRateLimiter`, `512`-char token caps, Login-CSRF protection routing bare `GET /auth/callback?token_hash=...` (`307 no-store`) through a zero-inline-script `/auth/verify` confirmation form (`Cache-Control: no-store, max-age=0`, `Referrer-Policy: origin`, suppressing `@vercel/analytics/next` and `@vercel/speed-insights/next` while `sanitizeVercelTelemetryEvent` drops `/auth/*` events and strips sensitive auth query/hash tokens, and warning already-signed-in users before replacing sessions on `magiclink`/`email`/`signup`/`invite`) backed by shared `isSameOriginBrowserRequest`-checked `POST /auth/callback` (handling privacy-forced `Origin: null` under `Sec-Fetch-Site: same-origin` and rightmost trusted proxy origins via `resolveTrustedRequestOrigin`), and canonical origin normalization (`resolveCanonicalAuthOrigin` blocking loopback origins on Vercel/configured production, `buildAuthRedirectUrl`) so protected Vercel preview URLs never leak into outgoing confirmation emails. |',
    '| **Next.js Edge Session Proxy & Protocol-Aware Cookies** | [`src/proxy.ts`](src/proxy.ts), [`src/lib/markdown-negotiation.ts`](src/lib/markdown-negotiation.ts), [`src/lib/csp.ts`](src/lib/csp.ts), [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts), [`src/lib/api-utils.ts`](src/lib/api-utils.ts) & [`src/lib/supabase/client.ts`](src/lib/supabase/client.ts) | Lightweight edge proxy excluding stateless CDN/API routes (`/covers/*`, `/og/*`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, `/api/client-errors`), `/.well-known/*`, and all 11 read-only `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) via `config.matcher`, fast-rejecting CMS/webshell/secret & missing root metadata probes (`isScannerProbePathname` -> cacheable `404`) and all `25` disallowed scraper bots (`isDisallowedScraperBotUserAgent` -> non-cacheable `403` `private, no-store, max-age=0`), serving scoped RFC 9110 `Accept: text/markdown` responses strictly on `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app `404` paths (`404 no-store`, `Vary: Accept`) while appending `Accept` to `Vary` on `/` HTML responses (never `(public)` ISR hubs), scrubbing client-supplied `x-nonce`/`x-bookarium-*` headers, stamping per-request 128-bit CSP nonces strictly on matched `(app)` HTML document navigations (skipping `/auth/callback` redirects), enforcing `guardContentAssetRequest` directly inside `/covers/[file]` and `/api/books/content`, conditionally stamping `bookarium-geo-country` only on non-prefetch, non-bot, non-callback HTML routes when changed, and invoking `@supabase/ssr` `updateSession` with local JWT `expires_at`/`exp` (`90s` margin) fast-path, single-call `getSession()` rotation, `sanitizeForwardedUserAgent`, and protocol-aware `Secure` cookies. |',
    `| **ReDoS & Main Thread Protection** | [\`src/lib/gutenberg/\`](src/lib/gutenberg/) & [\`src/lib/gutenberg-parser.ts\`](src/lib/gutenberg-parser.ts) | Non-backtracking linear-time regular expressions (bounded trailing newlines/whitespace and non-overlapping quote quantifiers across \`segmentation.ts\` & \`passages.ts\`) and bounded passage analysis window (default ${runtimeSpec.parser.passageScanBytes.toLocaleString('en-US')} characters, expanding up to ${(900 * 1024).toLocaleString('en-US')} when \`maxPassages > 5\`) eliminating regular expression denial of service (ReDoS) and event loop freezing on massive multi-megabyte classical tomes. |`,
    `| **Client-Side EPUB / HTML Archive Sanitization, Export CSP & Zip-Bomb Defense** | [\`src/lib/epub/epub-reader.ts\`](src/lib/epub/epub-reader.ts), [\`src/lib/epub/export-rich-formats.ts\`](src/lib/epub/export-rich-formats.ts), [\`src/lib/gutenberg/export-html.ts\`](src/lib/gutenberg/export-html.ts), [\`src/lib/gutenberg/export-shared.ts\`](src/lib/gutenberg/export-shared.ts), [\`src/lib/utils.ts\`](src/lib/utils.ts) & [\`src/components/reader/EpubContentRenderer.tsx\`](src/components/reader/EpubContentRenderer.tsx) | Pre-decompression \`fflate\` filter bounds enforce \`${runtimeSpec.epub.maxCompressedMb} MiB\` compressed / \`${runtimeSpec.epub.maxUnpackedMb} MiB\` unpacked / \`${runtimeSpec.epub.maxEntryCount.toLocaleString('en-US')}\`-entry / \`500\`-spine limits, \`MAX_ARCHIVE_DOM_DEPTH\` (\`64\`) recursion capping, stored-entry and DEFLATE unpacked size integrity, duplicate check, and Windows drive/traversal rejection before inflation; namespace-scoped (\`html\`/\`svg\`/\`math\`) \`DOMParser\` allowlist enforces strict \`xmlns\`, safe \`fill\`/\`stroke\` hex/color literals (banning \`url(...)\`), drops stray HTML \`<title>\`, scopes \`epub-\` IDs/\`#href\`s to \`containerRef\`, renders pure React JSX AST nodes (zero \`dangerouslySetInnerHTML\`, \`<script>\`, \`<iframe>\`, \`on*\`, \`@font-face\`, external HTTP media, or \`image/svg+xml\` \`blob:\` URLs), pairs magic-byte raster sniffing (\`detectRasterImageMimeType\`) + strict \`resolveBookCoverUrl\` URI validation, embeds \`<meta http-equiv="Content-Security-Policy">\` in standalone \`.html\` exports, and enforces \`evaluateLocalBookCopyright\` / \`verifyLocalBookCopyrightAccess\` across offline archives and exports. |`,
    `| **Relational Data Purge, Remote Session Revocation & Account Deletion** | [\`src/stores/useAuthStore.ts\`](src/stores/useAuthStore.ts), [\`src/lib/sync-utils.ts\`](src/lib/sync-utils.ts), [\`src/lib/auth-profile-sync.ts\`](src/lib/auth-profile-sync.ts), [\`src/lib/auth-credentials-actions.ts\`](src/lib/auth-credentials-actions.ts), [\`src/lib/auth-recovery.ts\`](src/lib/auth-recovery.ts) & [\`src/app/providers.tsx\`](src/app/providers.tsx) | Pre-sign-out 7-store flush (\`flushAllPendingWritesBeforeSignOut\`), \`prepareStoreForAuthenticatedUser\` cross-account isolation (\`waitForActiveLocalStoreCleanup\`), \`MIN_PASSWORD_LENGTH = 8\` & \`requestPasswordReauthentication()\`/\`reauthNonce\` password/email-update verification + atomic RPC-first cascading cleanup across all ${userLinkedCount} user-linked PostgreSQL tables (${userLinkedTablesList}, incl. target-side \`invite_rate_limit_events\` UUID markers) via fail-closed \`public.delete_current_user()\` enforcing a fresh (\`<= 30 min\`) signed JWT \`amr\` \`'otp'\`/\`'magiclink'\` check (\`isDeletionSessionAmrVerified\`, cleared on cancellation via \`cancel_account_deletion_challenge()\`) and \`auth.users\`/\`storage.objects\` erasure, offline pre-guards, minimized \`bookarium-auth-profile\` \`localStorage\` PII (\`sanitizePersistedAuthUser()\`), cross-device deletion callback notice (\`/?auth_notice=deletion_cross_device\`), best-effort post-cascade \`{ scope: 'global' }\` session revocation with guaranteed \`{ scope: 'local' }\` cookie-clearing fallback on error/throw (matching \`signOut('global')\` failure fallback, distinct from single-browser default \`signOut('local')\`, \`{ scope: 'others' }\` peer revocation via \`auth-credentials-actions.ts\`, owner-scoped \`public.get_active_sessions()\`/\`public.revoke_user_session(UUID)\` controls, and automatic visible-tab/focus/reconnect \`verifyActiveSessionValidity\` teardown on \`403 session_not_found\`), guest \`clearGuestDeviceData()\` device reset on \`/account\` (\`device-wipe\` \`BroadcastChannel\`), and complete erasure of \`useAuthStore\` session/profile state plus all 8 local user/preference Zustand stores (\`useBookshelfStore\`, \`useAnnotationStore\`, \`useHabitsStore\`, \`useAccoladesStore\`, \`useFellowshipStore\`, \`useReaderStore\`, \`usePreferencesStore\`, \`useThemeStore\`, preserving guest theme on standard non-wipe sign-outs while clearing authenticated \`customDefaults\`/\`customDefaultsUpdatedAt\`/\`speechVoiceURI\`) (preserving \`useJurisdictionStore\`), \`clearAccountSessionsCache()\`, \`bookarium-app-shell-*\` Cache Storage, IndexedDB offline volumes, and local quote caches. |`,
    '| **Anti-Enumeration Scholar Sanctuaries** | [`src/components/profile/PrivateProfileNotice.tsx`](src/components/profile/PrivateProfileNotice.tsx), [`src/app/(app)/u/[username]/page.tsx`](<src/app/(app)/u/[username]/page.tsx>), [`src/app/(app)/u/[username]/layout.tsx`](<src/app/(app)/u/[username]/layout.tsx>) & [`src/app/api/profiles/card/route.ts`](src/app/api/profiles/card/route.ts) | Strict opt-in privacy default (`is_public = false`), unified "Scholar Sanctuary Not Found" state & neutral generic Bookarium OpenGraph PNG fallback preventing user enumeration across private and non-existent handles (`503 no-store` on transient DB unavailability), strict whitespace-checked unpadded Base64URL handle-salted `?s=` profile card tokens (`decodeProfileCardShareToken`), and zero-PII exposure ensuring emails and auth credentials are never queried or rendered. |',
    '| **Jurisdictional Copyright & Geo-IP Resolution** | [`src/lib/country-resolver.ts`](src/lib/country-resolver.ts) & [`src/lib/copyright-engine.ts`](src/lib/copyright-engine.ts) | Strict territorial copyright compliance enforcing U.S. 17 U.S.C. § 304 (`<= 1930`), Life+70 (EU/UK/CA/AU), Life+80 (CO/ES/GQ/GT/HN/VC/WS incl. Life+75 conservative), and Life+100 (MX/CI/JM incl. Life+95 conservative) rules with fail-closed author longevity heuristics. In production, Vercel edge IP headers (`x-vercel-ip-country`) and opt-in `TRUST_CLOUDFLARE_HEADERS`-gated `cf-ipcountry` (mapping anonymous/Tor proxy codes `T1`/`A1`/`A2` explicitly to `\'XX\'` `LIFE_70` via `normalizeEdgeGeoCountry` so they never fail open to `\'US\'`) strictly gate catalog filtering (`GLOBAL` normalized on `?pool=quotes`/`include_restricted_metadata=true`, coordinated with dynamic `resolveVaryCountryHeader()`) and return `HTTP 451 Unavailable For Legal Reasons` (`s-maxage=86400`, country-varied; or `503 no-store` on `resolveBookMetadataStatus` `unavailable`) for protected text, archive, and card streams. In local development, automatically infers developer\'s physical country via System Timezone (`Europe/Bucharest` $\\rightarrow$ `RO` / Life+70) with optional `.env.local` (`DEV_COUNTRY=XX`) and browser query override (`?country=XX`) support. |',
    '<!-- END:security-architecture -->',
  ].join('\n');

  const securityContent = fs.readFileSync(securityPath, 'utf-8');
  const markerRegex = /<!-- BEGIN:security-architecture -->[\s\S]*?<!-- END:security-architecture -->/;
  if (!markerRegex.test(securityContent)) {
    throw new Error(
      'SECURITY.md is missing "<!-- BEGIN:security-architecture -->" / "<!-- END:security-architecture -->" markers.'
    );
  }
  const updatedSecurity = securityContent.replace(markerRegex, () => blockLines);
  const normalizeEol = (s) => String(s || '').replace(/\r\n/g, '\n');
  if (normalizeEol(updatedSecurity) === normalizeEol(securityContent)) {
    console.log('✔ [IDEMPOTENT] SECURITY.md security architecture unchanged. Preserving existing file.');
  } else {
    fs.writeFileSync(securityPath, updatedSecurity, 'utf-8');
    console.log('✔ [SUCCESS] AST-synced SECURITY.md security architecture updated successfully.');
  }
}

function syncWorkflowRunbookDocument({ rootDir, runtimeSpec }) {
  const actionsDocPath = path.join(rootDir, 'docs', 'GITHUB_ACTIONS.md');
  if (!fs.existsSync(actionsDocPath)) return;

  const { workflows, dependabotUpdates } = extractWorkflowSpecCatalog(rootDir);
  if (workflows.length === 0) return;

  const workflowDisplayOrder = [
    'catalog-sync.yml',
    'catalog-tag-sync.yml',
    'r2-sync.yml',
    'r2-content-scan.yml',
    'translations-sync.yml',
    'quotes-sync.yml',
    'cache-purge.yml',
    'ci.yml',
    'codeql.yml',
    'dependency-review.yml',
    'release.yml',
  ];

  const sortedWorkflows = [...workflows].sort((a, b) => {
    const ia = workflowDisplayOrder.indexOf(a.filename);
    const ib = workflowDisplayOrder.indexOf(b.filename);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return compareCodepoint(a.filename, b.filename);
  });

  const secretOrder = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'R2_ACCOUNT_ID',
    'R2_BUCKET_NAME',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'GUTENBERG_CONTACT_EMAIL',
    'VERCEL_API_TOKEN',
    'VERCEL_PROJECT_ID',
    'VERCEL_TEAM_ID',
  ];
  const sortSecrets = (list) =>
    [...list].sort((a, b) => {
      const ia = secretOrder.indexOf(a);
      const ib = secretOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return compareCodepoint(a, b);
    });

  const workflowRunbookMeta = {
    'catalog-sync.yml': {
      requiredSecrets: [
        'NEXT_PUBLIC_SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'R2_ACCOUNT_ID',
        'R2_BUCKET_NAME',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
      ],
      starredSecrets: ['R2_SECRET_ACCESS_KEY'],
      appendBuiltinToken: true,
    },
    'catalog-tag-sync.yml': {
      requiredNoneLabel: 'Built-in `GITHUB_TOKEN`',
    },
    'r2-sync.yml': {
      dispatchOnlyNote: 'Manual Backfill',
      requiredSecrets: ['R2_ACCOUNT_ID', 'R2_BUCKET_NAME', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
      starredSecrets: ['R2_SECRET_ACCESS_KEY'],
      appendBuiltinToken: true,
    },
    'r2-content-scan.yml': {
      dispatchOnlyNote: 'Manual Read Audit',
      noNpmCiNote: '~5s',
      requiredSecrets: ['R2_ACCOUNT_ID', 'R2_BUCKET_NAME', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
      starredSecrets: ['R2_SECRET_ACCESS_KEY'],
    },
    'quotes-sync.yml': {
      dispatchOnlyNote: 'Manual Override',
      requiredSecrets: [
        'NEXT_PUBLIC_SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'R2_ACCOUNT_ID',
        'R2_BUCKET_NAME',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
      ],
    },
    'translations-sync.yml': {
      dispatchOnlyNote: 'Manual Override',
      requiredSecrets: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
    },
    'cache-purge.yml': {
      dispatchOnlyNote: 'Selective Purge',
      noNpmCiNote: '~5s',
      requiredSecrets: ['VERCEL_API_TOKEN', 'VERCEL_PROJECT_ID'],
      starredSecrets: ['VERCEL_API_TOKEN', 'VERCEL_PROJECT_ID'],
    },
    'ci.yml': {
      requiredNoneLabel: '**None** *(Zero keys)*',
    },
    'codeql.yml': {
      noNpmCiNote: 'Native CodeQL',
      requiredNoneLabel: '**None** *(Public Repo)*',
    },
    'dependency-review.yml': {
      noNpmCiNote: 'GitHub Graph',
      requiredNoneLabel: '**None** *(Public Repo)*',
    },
    'release.yml': {
      dispatchHint: ' (`tag` optional)',
      requiredNoneLabel: 'Built-in `GITHUB_TOKEN`',
    },
  };

  const weekdayNames = [
    'Sundays',
    'Mondays',
    'Tuesdays',
    'Wednesdays',
    'Thursdays',
    'Fridays',
    'Saturdays',
    'Sundays',
  ];
  const formatCronDescription = (cronExpr) => {
    const parts = String(cronExpr || '').trim().split(/\s+/);
    if (parts.length !== 5) return '';
    const [minute, hour, dom, mon, dow] = parts;
    if (dom === '*' && mon === '*' && /^[0-7]$/.test(dow) && /^\d+$/.test(hour) && /^\d+$/.test(minute)) {
      const dayLabel = weekdayNames[Number(dow)];
      return ` (${dayLabel} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} UTC)`;
    }
    return '';
  };

  const formatWorkflowTriggersCell = (wf, meta) => {
    const parts = [];
    const hasPushBranches = wf.pushBranches.length > 0;
    const hasPrBranches = wf.pullRequestBranches.length > 0;
    const hasPushTags = wf.pushTags.length > 0;

    if (hasPushBranches && hasPrBranches && wf.pushBranches.join(',') === wf.pullRequestBranches.join(',')) {
      parts.push(`\`push\` & \`pull_request\` on ${wf.pushBranches.map((b) => `\`${b}\``).join(', ')}`);
    } else {
      if (Array.isArray(wf.workflowRunWorkflows) && wf.workflowRunWorkflows.length > 0) {
        const wfNames = wf.workflowRunWorkflows.map((w) => `\`${w}\``).join(', ');
        const branchSuffix =
          Array.isArray(wf.workflowRunBranches) && wf.workflowRunBranches.length > 0
            ? ` on ${wf.workflowRunBranches.map((b) => `\`${b}\``).join(', ')}`
            : '';
        parts.push(`\`workflow_run\` (${wfNames}${branchSuffix})`);
      }
      if (hasPushTags) {
        parts.push(`\`push\` tags ${wf.pushTags.map((t) => `\`${t}\``).join(', ')}`);
      }
      if (hasPushBranches) {
        parts.push(`\`push\` on ${wf.pushBranches.map((b) => `\`${b}\``).join(', ')}`);
      }
      if (hasPrBranches) {
        parts.push(`\`pull_request\` on ${wf.pullRequestBranches.map((b) => `\`${b}\``).join(', ')}`);
      }
    }

    if (wf.cron) {
      parts.push(`\`cron: ${wf.cron}\`${formatCronDescription(wf.cron)}`);
    }

    if (wf.hasWorkflowDispatch) {
      if (parts.length === 0) {
        const note = meta.dispatchOnlyNote ? ` *(${meta.dispatchOnlyNote})*` : '';
        parts.push(`\`workflow_dispatch\` only${note}`);
      } else {
        parts.push(`\`workflow_dispatch\`${meta.dispatchHint || ''}`);
      }
    }

    return parts.join('<br>+ ');
  };

  const formatPermissionsCell = (wf) => {
    const hasTop = wf.topPermissions.length > 0;
    const hasJob = wf.jobPermissions.length > 0;
    if (hasTop && hasJob) {
      return `Top: ${wf.topPermissions.map((p) => `\`${p}\``).join(', ')}<br>Job: ${wf.jobPermissions.map((p) => `\`${p}\``).join(', ')}`;
    }
    if (hasTop) return wf.topPermissions.map((p) => `\`${p}\``).join(', ');
    if (hasJob) return wf.jobPermissions.map((p) => `\`${p}\``).join(', ');
    return '—';
  };

  const formatConcurrencyCell = (wf) => {
    if (!wf.concurrencyGroup) return '—';
    const isPrCancel = String(wf.concurrencyCancelInProgress || '').includes('pull_request');
    return `\`${wf.concurrencyGroup}\`${isPrCancel ? ' *(PR cancel)*' : ''}`;
  };

  const formatNpmCiCell = (wf, meta) => {
    if (wf.usesNpmCi) return 'Yes';
    return `**No** *(${meta.noNpmCiNote || '~5s'})*`;
  };

  const formatSecretsCells = (wf, meta) => {
    const externalSecrets = wf.secrets.filter((s) => s !== 'GITHUB_TOKEN');
    const reqSet = new Set(meta.requiredSecrets || []);
    const starSet = new Set(meta.starredSecrets || []);
    const requiredList = sortSecrets(externalSecrets.filter((s) => reqSet.has(s)));
    const optionalList = sortSecrets(externalSecrets.filter((s) => !reqSet.has(s)));

    const formatSecretToken = (name) => `\`${name}\`${starSet.has(name) ? '\\*' : ''}`;

    let requiredCell;
    if (requiredList.length > 0) {
      const reqLines = requiredList.map(formatSecretToken);
      if (meta.appendBuiltinToken) reqLines.push('+ built-in `GITHUB_TOKEN`');
      requiredCell = reqLines.join('<br>');
    } else {
      requiredCell = meta.requiredNoneLabel || '—';
    }

    const optionalCell = optionalList.length > 0 ? optionalList.map(formatSecretToken).join('<br>') : '—';
    return { requiredCell, optionalCell };
  };

  const matrixRows = sortedWorkflows.map((wf) => {
    const meta = workflowRunbookMeta[wf.filename] || {};
    const triggersCell = formatWorkflowTriggersCell(wf, meta);
    const permissionsCell = formatPermissionsCell(wf);
    const concurrencyCell = formatConcurrencyCell(wf);
    const orderedTimeouts = Array.isArray(wf.jobTimeouts) && wf.jobTimeouts.length > 0 ? wf.jobTimeouts : wf.timeoutMinutes ? [wf.timeoutMinutes] : [];
    const timeoutCell = orderedTimeouts.length > 0 ? orderedTimeouts.map((m) => `\`${m}m\``).join(' / ') : '—';
    const npmCiCell = formatNpmCiCell(wf, meta);
    const { requiredCell, optionalCell } = formatSecretsCells(wf, meta);
    return `| **${wf.name}** | [\`${wf.file}\`](../${wf.file}) | ${triggersCell} | ${permissionsCell} | ${concurrencyCell} | ${timeoutCell} | ${npmCiCell} | ${requiredCell} | ${optionalCell} |`;
  });

  const workflowsMatrixBlock = [
    '<!-- BEGIN:workflows-matrix -->',
    `Bookarium maintains **${workflows.length}** GitHub Actions workflows (validated 1:1 against [\`.github/workflows/\`](../.github/workflows) by **Pass 5** in [\`scripts/verify-build.js\`](../scripts/verify-build.js)):`,
    '',
    '| Workflow Name | File | Triggers & Exact Schedule | Permissions | Concurrency Lock | Timeout | `npm ci` | Required Secrets | Optional Secrets |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...matrixRows,
    '<!-- END:workflows-matrix -->',
  ].join('\n');

  const npmDep = dependabotUpdates.find((u) => u.ecosystem === 'npm');
  const actionsDep = dependabotUpdates.find((u) => u.ecosystem === 'github-actions');
  const formatDependabotCooldown = (npmEntry, actionsEntry) => {
    const npmDays = Number.isInteger(npmEntry?.cooldownDays) && npmEntry.cooldownDays > 0
      ? npmEntry.cooldownDays
      : null;
    const actionsDays = Number.isInteger(actionsEntry?.cooldownDays) && actionsEntry.cooldownDays > 0
      ? actionsEntry.cooldownDays
      : null;
    if (npmDays !== null && actionsDays !== null) {
      return npmDays === actionsDays
        ? `${npmDays}-day`
        : `npm ${npmDays}-day / actions ${actionsDays}-day`;
    }
    if (npmDays !== null) return `${npmDays}-day`;
    if (actionsDays !== null) return `${actionsDays}-day`;
    return 'configured';
  };
  const dependabotCooldownLabel = formatDependabotCooldown(npmDep, actionsDep);
  const npmInterval = npmDep?.interval || 'weekly';
  const actionsInterval = actionsDep?.interval || npmInterval;
  const npmBranch = npmDep?.targetBranch || 'master';
  const actionsBranch = actionsDep?.targetBranch || npmBranch;
  const scheduleSummary =
    npmInterval === actionsInterval && npmBranch === actionsBranch
      ? `Automated \`${npmInterval}\` PRs targeting \`${npmBranch}\``
      : `Automated PRs (\`npm\`: \`${npmInterval}\` → \`${npmBranch}\`, \`github-actions\`: \`${actionsInterval}\` → \`${actionsBranch}\`)`;
  const dependabotRow = `| **Dependabot** | [\`.github/dependabot.yml\`](../.github/dependabot.yml) | ${scheduleSummary} with ${dependabotCooldownLabel} release \`cooldown\` for \`npm\` dependencies (\`open-pull-requests-limit: ${npmDep?.openPullRequestsLimit ?? 5}\`, \`${npmDep?.prefix || 'chore(deps)'}\`) and \`github-actions\` commit-SHA updates (\`open-pull-requests-limit: ${actionsDep?.openPullRequestsLimit ?? 3}\`, \`${actionsDep?.prefix || 'chore(ci)'}\`). |`;

  const actionGroups = new Map();
  for (const wf of sortedWorkflows) {
    for (const act of wf.actions) {
      const normalizedRepo = act.repo.startsWith('github/codeql-action/')
        ? 'github/codeql-action/*'
        : act.repo;
      const key = `${normalizedRepo}@${act.sha}`;
      if (!actionGroups.has(key)) {
        actionGroups.set(key, {
          repo: normalizedRepo,
          sha: act.sha,
          versionTag: act.versionTag,
          workflows: new Set(),
        });
      }
      actionGroups.get(key).workflows.add(wf.filename);
    }
  }

  const formatPinLabel = (entry) =>
    `\`${entry.repo}@${entry.sha}\`${entry.versionTag ? ` (\`${entry.versionTag}\`)` : ''}`;
  const findGroupEntries = (repoName) =>
    [...actionGroups.values()].filter((g) => g.repo === repoName);

  const actionPinRows = [dependabotRow];
  const handledActionRepos = new Set();

  const checkoutEntries = findGroupEntries('actions/checkout');
  if (checkoutEntries.length > 0) {
    handledActionRepos.add('actions/checkout');
    const checkoutWfs = new Set(checkoutEntries.flatMap((e) => [...e.workflows]));
    const depthZeroWfs = sortedWorkflows
      .filter((w) => w.usesFetchDepthZero)
      .map((w) => `\`${w.filename}\``);
    const omittedWfs = sortedWorkflows
      .filter((w) => !checkoutWfs.has(w.filename))
      .map((w) => `\`${w.filename}\``);
    const details = [];
    if (depthZeroWfs.length > 0) details.push(`\`fetch-depth: 0\` in ${depthZeroWfs.join(', ')} \`verify\` job`);
    if (omittedWfs.length > 0) details.push(`omitted in ${omittedWfs.join(', ')}`);
    const suffix = details.length > 0 ? ` (${details.join('; ')})` : '';
    actionPinRows.push(
      `| **Checkout Action** | ${checkoutEntries.map(formatPinLabel).join('<br>')} | Used across \`${checkoutWfs.size}\` workflows${suffix}. |`
    );
  }

  const setupNodeEntries = findGroupEntries('actions/setup-node');
  if (setupNodeEntries.length > 0) {
    handledActionRepos.add('actions/setup-node');
    const setupNodeWfs = sortedWorkflows.filter((w) =>
      setupNodeEntries.some((e) => e.workflows.has(w.filename))
    );
    const nodeVersions = [
      ...new Set(setupNodeWfs.map((w) => w.nodeVersion).filter(Boolean)),
    ].sort(compareCodepoint);
    const zeroNpmWfs = setupNodeWfs
      .filter((w) => !w.usesNpmCache && !w.usesNpmCi)
      .map((w) => `\`${w.filename}\``);
    const cacheDisabledNpmWfs = setupNodeWfs
      .filter((w) => !w.usesNpmCache && w.usesNpmCi)
      .map((w) => `\`${w.filename}\``);
    const noCacheParts = [];
    if (zeroNpmWfs.length > 0) {
      noCacheParts.push(`${zeroNpmWfs.join(' and ')} (zero npm dependencies)`);
    }
    if (cacheDisabledNpmWfs.length > 0) {
      noCacheParts.push(`${cacheDisabledNpmWfs.join(' and ')} (cache disabled for cache-poisoning mitigation)`);
    }
    const noCacheClause =
      noCacheParts.length > 0
        ? ` (enables \`cache: 'npm'\` except ${noCacheParts.join('; ')})`
        : '';
    actionPinRows.push(
      `| **Node.js Setup** | ${setupNodeEntries.map(formatPinLabel).join('<br>')} | Pins \`node-version: '${nodeVersions[0] || runtimeSpec.engines.nodeMajor}'\` across ${setupNodeWfs.length} Node.js workflows${noCacheClause}. |`
    );
  }

  const codeqlEntries = findGroupEntries('github/codeql-action/*');
  if (codeqlEntries.length > 0) {
    handledActionRepos.add('github/codeql-action/*');
    const codeqlWfs = [...new Set(codeqlEntries.flatMap((e) => [...e.workflows]))]
      .sort(compareCodepoint)
      .map((f) => `\`${f}\``);
    actionPinRows.push(
      `| **CodeQL Action (\`init\` / \`analyze\`)** | ${codeqlEntries.map(formatPinLabel).join('<br>')} | Executes multi-target \`javascript-typescript\` and \`actions\` SARIF analysis inside ${codeqlWfs.join(', ')}. |`
    );
  }

  const depReviewEntries = findGroupEntries('actions/dependency-review-action');
  if (depReviewEntries.length > 0) {
    handledActionRepos.add('actions/dependency-review-action');
    const depWfs = [...new Set(depReviewEntries.flatMap((e) => [...e.workflows]))]
      .sort(compareCodepoint)
      .map((f) => `\`${f}\``);
    actionPinRows.push(
      `| **Dependency Review Action** | ${depReviewEntries.map(formatPinLabel).join('<br>')} | Enforces \`high\` CVE and \`GPL\`/\`AGPL\` license checks on PR dependency changes inside ${depWfs.join(', ')}. |`
    );
  }

  const releaseEntries = findGroupEntries('softprops/action-gh-release');
  if (releaseEntries.length > 0) {
    handledActionRepos.add('softprops/action-gh-release');
    const relWfs = [...new Set(releaseEntries.flatMap((e) => [...e.workflows]))]
      .sort(compareCodepoint)
      .map((f) => `\`${f}\``);
    actionPinRows.push(
      `| **Release Publisher** | ${releaseEntries.map(formatPinLabel).join('<br>')} | Publishes GitHub Releases from extracted \`CHANGELOG.md\` notes inside ${relWfs.join(', ')}. |`
    );
  }

  const extraEntries = [...actionGroups.values()]
    .filter((g) => !handledActionRepos.has(g.repo))
    .sort((a, b) => compareCodepoint(`${a.repo}@${a.sha}`, `${b.repo}@${b.sha}`));
  for (const extra of extraEntries) {
    const usedIn = [...extra.workflows].sort(compareCodepoint).map((f) => `\`${f}\``).join(', ');
    actionPinRows.push(
      `| **\`${extra.repo}\`** | ${formatPinLabel(extra)} | Pinned SHA action executed inside ${usedIn}. |`
    );
  }

  const actionsPinsBlock = [
    '<!-- BEGIN:actions-pins -->',
    '| Component | Configuration / Pin | Scope & Schedule |',
    '| :--- | :--- | :--- |',
    ...actionPinRows,
    '',
    `> **Workflow Security Posture (Pass 0.75 Enforced)**: All ${workflows.length} workflows declare explicit least-privilege read-only top-level \`permissions:\` (forbidding \`write-all\`, scoping \`contents: write\` strictly per job—e.g., \`release.yml\` read-only \`verify\` vs. zero-checkout \`publish\` and \`catalog-tag-sync.yml\` \`sync_tag\`), pin every external \`uses:\` step to a 40-character immutable commit SHA (\`/@[0-9a-f]{40}$/\`), set \`persist-credentials: false\` on every \`actions/checkout\` step (passing \`--repo\` / \`GH_REPO\` explicitly in zero-checkout \`gh\` jobs and pairing \`always()\` conditions with \`!cancelled()\`), enforce a ${dependabotCooldownLabel} release \`cooldown\` in \`.github/dependabot.yml\`, run \`npm ci --ignore-scripts\` where npm dependencies are installed, forbid combining \`pull_request_target\` with write permissions, and bind values via \`env:\` instead of directly interpolating \`\${{ ... }}\` (\`github.event.*\`, \`inputs.*\`, \`needs.*.outputs\`, \`github.ref\`) inside comment-resilient \`run:\` shell blocks (including YAML chomping block scalars \`|-\`/\`>-\`).`,
    '<!-- END:actions-pins -->',
  ].join('\n');

  const rawActionsDoc = fs.readFileSync(actionsDocPath, 'utf-8');
  const matrixRegex = /<!-- BEGIN:workflows-matrix -->[\s\S]*?<!-- END:workflows-matrix -->/;
  const pinsRegex = /<!-- BEGIN:actions-pins -->[\s\S]*?<!-- END:actions-pins -->/;
  if (!matrixRegex.test(rawActionsDoc) || !pinsRegex.test(rawActionsDoc)) {
    throw new Error(
      'docs/GITHUB_ACTIONS.md is missing "<!-- BEGIN:workflows-matrix -->" or "<!-- BEGIN:actions-pins -->" markers.'
    );
  }

  let updatedActionsDoc = rawActionsDoc.replace(matrixRegex, () => workflowsMatrixBlock);
  updatedActionsDoc = updatedActionsDoc.replace(pinsRegex, () => actionsPinsBlock);

  const normalizeEol = (s) => String(s || '').replace(/\r\n/g, '\n');
  if (normalizeEol(updatedActionsDoc) === normalizeEol(rawActionsDoc)) {
    console.log('✔ [IDEMPOTENT] docs/GITHUB_ACTIONS.md workflow & pin tables unchanged. Preserving existing file.');
  } else {
    fs.writeFileSync(actionsDocPath, normalizeEol(updatedActionsDoc), 'utf-8');
    console.log('✔ [SUCCESS] AST/YAML-synced docs/GITHUB_ACTIONS.md workflow & pin tables updated successfully.');
  }
}

function syncPipelineGuideCiBlock({ rootDir }) {
  const ciPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
  const guidePath = path.join(rootDir, 'docs', 'PIPELINE_GUIDE.md');
  if (!fs.existsSync(ciPath) || !fs.existsSync(guidePath)) return;

  const ciRaw = fs.readFileSync(ciPath, 'utf-8').replace(/\r\n/g, '\n');
  const ciLines = ciRaw.split('\n');
  const stepsIdx = ciLines.findIndex((l) => /^(\s+)steps:\s*$/.test(l));
  if (stepsIdx === -1) {
    throw new Error('.github/workflows/ci.yml is missing a "steps:" section.');
  }
  const indentMatch = ciLines[stepsIdx].match(/^(\s+)steps:\s*$/);
  const baseIndent = indentMatch ? indentMatch[1].length : 0;
  const extracted = [];
  for (let i = stepsIdx; i < ciLines.length; i++) {
    const line = ciLines[i];
    if (i > stepsIdx && line.trim() !== '') {
      const leading = line.match(/^ */)[0].length;
      if (leading < baseIndent) break;
    }
    extracted.push(line.slice(Math.min(baseIndent, line.match(/^ */)[0].length)));
  }
  while (extracted.length > 0 && extracted[extracted.length - 1].trim() === '') {
    extracted.pop();
  }

  const replacementBlock = [
    '<!-- BEGIN:ci-workflow-steps -->',
    '```yaml',
    ...extracted,
    '```',
    '<!-- END:ci-workflow-steps -->',
  ].join('\n');

  const guideRaw = fs.readFileSync(guidePath, 'utf-8');
  const markerRegex = /<!-- BEGIN:ci-workflow-steps -->[\s\S]*?<!-- END:ci-workflow-steps -->/;
  if (!markerRegex.test(guideRaw)) {
    throw new Error(
      'docs/PIPELINE_GUIDE.md is missing "<!-- BEGIN:ci-workflow-steps -->" / "<!-- END:ci-workflow-steps -->" markers.'
    );
  }
  const updatedGuide = guideRaw.replace(markerRegex, () => replacementBlock);
  const normalizeEol = (s) => String(s || '').replace(/\r\n/g, '\n');
  if (normalizeEol(updatedGuide) === normalizeEol(guideRaw)) {
    console.log('✔ [IDEMPOTENT] docs/PIPELINE_GUIDE.md CI workflow block unchanged. Preserving existing file.');
  } else {
    fs.writeFileSync(guidePath, normalizeEol(updatedGuide), 'utf-8');
    console.log('✔ [SUCCESS] YAML-synced docs/PIPELINE_GUIDE.md CI workflow block updated successfully.');
  }
}

module.exports = {
  buildCodebaseMapMarkdown,
  syncReadmeArchitectureDiagrams,
  syncSecurityArchitectureDocument,
  syncWorkflowRunbookDocument,
  syncPipelineGuideCiBlock,
};
