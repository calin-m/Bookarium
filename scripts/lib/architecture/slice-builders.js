/**
 * @module scripts/lib/architecture/slice-builders
 * @scope Living architecture Markdown hub and 7-subdoc compiler exporting `ARCH_SUBDOC_SPECS`, `relativizeArchitectureLinks`, and `buildArchitectureSlices`.
 * @invariant Receive the 3 Markdown-phase generator lookup maps (`signalMetaMap`, `utilityDescriptions`, `workflowResponsibilityMap`) via `ctx.lookupMaps` so all 14 audited map literals (`11` in `scripts/generate-architecture-matrix.js` + `3` in `scripts/lib/ast-parser.js`) remain physically anchored, accept `rootDirPath` explicitly in `relativizeArchitectureLinks` for hermetic link verification, and produce 100% byte-identical hub and `docs/architecture/*.md` output.
 * @rationale Moving pure Markdown bucket assembly out of `generate-architecture-matrix.js` cuts the generator in half while keeping every AST-audited lookup registry anchored in place.
 * @adr ADR-079, ADR-080, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const {
  resolveImportPath,
  REQUIRED_GOVERNANCE_DOCS,
  GENERATOR_LOOKUP_MAP_COUNT,
  PROTECTED_CONTRACTED_MODULES,
} = require('../ast-parser');

const ARCH_SUBDOC_SPECS = [
  {
    file: 'docs/architecture/reader-components-and-state.md',
    slug: 'reader-components-and-state.md',
    title: 'Focus Reader, Components, Zustand State & Domain Contracts',
    diagrams: 'Diagrams 2–3, 17',
    summary:
      'Focus Reader state & typography (`Diagram 2`), Bookmarks & Continue Reading ledger (`Diagram 3`), Multi-Format Rich Archive lifecycle (`Diagram 17`), Babel-extracted Component Props Matrix, 10 Zustand stores, config tokens, and TypeScript models.',
  },
  {
    file: 'docs/architecture/event-bus-and-runtime-flows.md',
    slug: 'event-bus-and-runtime-flows.md',
    title: 'Event Bus, Reactive Signals & Runtime Execution Workflows',
    diagrams: 'Diagrams 4–7',
    summary:
      'Cross-store/Worker/DOM Event Bus (`Diagram 4`), reactive signals & account erasure matrices, and temporal `sequenceDiagram` flows for Cold Launch, Focus Reader/R2 Stream, and Offline Replay (`Diagrams 5–7`).',
  },
  {
    file: 'docs/architecture/routes-hooks-and-engines.md',
    slug: 'routes-hooks-and-engines.md',
    title: 'API Routes, App Router, Hooks, Domain Engines, SEO & Edge Proxy',
    diagrams: 'Diagrams 16, 18–19',
    summary:
      'Edge & Serverless API route handlers, App Router entrypoints, TanStack Query & Reader hooks, pure domain engines, Technical SEO & Structured Metadata routing (`Diagram 16`), Catalog Search, Adaptive `query_books_by_facet` & `/compendium` Atlas (`Diagram 18`), Multi-Jurisdictional Copyright Engine & Dynamic `Vary` Collapsing (`Diagram 19`), Web Worker + PWA Service Worker runtime, and `src/proxy.ts`.',
  },
  {
    file: 'docs/architecture/database-and-pipelines.md',
    slug: 'database-and-pipelines.md',
    title: 'Background Data Pipelines, Database RLS & Query-to-Index Contracts',
    diagrams: 'Diagram 8',
    summary:
      'GitHub Actions & Database Ingestion Topology (`Diagram 8`), CLI & workflow inventory, PostgreSQL RLS policies/functions/indexes, seed artifacts, and 78k-row anti-timeout query contracts.',
  },
  {
    file: 'docs/architecture/integrations-failure-and-ops.md',
    slug: 'integrations-failure-and-ops.md',
    title: 'Caching Strategy, External Integrations, Failure Modes & Edge Ops',
    diagrams: 'Diagrams 10–13',
    summary:
      'Multi-tier data pulling & caching strategy, External Integration Boundaries (`Diagram 10`), Failure Modes & Self-Healing (`Diagram 11`), Edge Routing & Weekly Cron (`Diagram 12`), 5-Layer CDN/R2 Caching (`Diagram 13`), and Performance Budgets.',
  },
  {
    file: 'docs/architecture/security-and-fellowship.md',
    slug: 'security-and-fellowship.md',
    title: 'Environment Bindings, Security Trust Zones & Fellowship Topology',
    diagrams: 'Diagrams 14–15, 20',
    summary:
      'AST-verified `.env.example` bindings, Trust-Zone request-taint topology, Auth/Recovery & Session Revocation (`Diagram 14`), Edge Proxy Trust Zones, Dual CSP & Fetch Metadata Hotlink Isolation (`Diagram 20`), and Reader Circles, Symposium & Trigger Guards (`Diagram 15`).',
  },
  {
    file: 'docs/architecture/ast-topology-and-tooling.md',
    slug: 'ast-topology-and-tooling.md',
    title: 'Testing Pipeline, Repository Topology, AST Call Graph & Node Tooling',
    diagrams: 'Diagram 9',
    summary:
      'Hermetic Testing & SAST Pipeline (`Diagram 9`), suite distribution, Repository & Living Docs map, cross-boundary & `src/`/`scripts/` AST topology matrices, Node.js dependency stack, CLI tools, and workspace manifests.',
  },
];

function relativizeArchitectureLinks(markdown, targetRelPath, rootDirPath = path.resolve(__dirname, '../../..')) {
  const isSubdoc = targetRelPath.startsWith('docs/architecture/');
  const docsPrefix = isSubdoc ? '../' : '';
  const repoPrefix = isSubdoc ? '../../' : '../';
  const out = [];
  let inFence = false;
  for (const line of String(markdown || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }
    const rewritten = line.replace(/\]\((?:<([^>\r\n]+)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))\)/g, (full, angleTarget, plainTarget) => {
      const rawTarget = angleTarget || plainTarget;
      const wrap = (dest) =>
        angleTarget || dest.includes('(') || dest.includes(')') ? `](<${dest}>)` : `](${dest})`;
      if (
        !rawTarget ||
        /^(?:https?:|mailto:|file:|#|\.\.\/|\.\/|architecture\/)/i.test(rawTarget)
      ) {
        return full;
      }
      const hashIdx = rawTarget.indexOf('#');
      const pathPart = hashIdx === -1 ? rawTarget : rawTarget.slice(0, hashIdx);
      const hashPart = hashIdx === -1 ? '' : rawTarget.slice(hashIdx);
      if (!pathPart) return full;
      if (pathPart.startsWith('docs/architecture/')) {
        const subName = pathPart.slice('docs/architecture/'.length);
        return isSubdoc ? wrap(`${subName}${hashPart}`) : wrap(`architecture/${subName}${hashPart}`);
      }
      if (pathPart.startsWith('docs/')) {
        const docSub = pathPart.slice('docs/'.length);
        return wrap(`${docsPrefix}${docSub}${hashPart}`);
      }
      const diskCheckRel = pathPart.endsWith('/') ? pathPart.slice(0, -1) : pathPart;
      if (diskCheckRel && fs.existsSync(path.join(rootDirPath, diskCheckRel))) {
        return `](${repoPrefix}${pathPart}${hashPart})`;
      }
      return full;
    });
    out.push(rewritten);
  }
  return out.join('\n');
}

function buildArchitectureSlices(ctx) {
  const {
    rootDir: rootDirPath,
    timestamp,
    runtimeSpec,
    securityRuleCount,
    graph,
    totalLinks,
    circularHealth,
    layerViolations,
    orphans,
    crossBoundary,
    scriptsGraph,
    components,
    stores,
    routes,
    appPages,
    hooks,
    utilities,
    configs,
    typeDefs,
    swMeta,
    workers,
    testHarness,
    harnessAstDeps,
    publicAssets,
    workspaceConfigs,
    envCatalog,
    dbCatalog,
    contractScopeByFile,
    nodeScripts,
    workflowCatalog,
    discoveredWorkflowCount,
    repoTopology,
    nodeEcosystem,
    diagrams,
    lookupMaps,
  } = ctx;

  const {
    signalMetaMap,
    utilityDescriptions,
    workflowResponsibilityMap,
    globalsCssDescription = '',
  } = lookupMaps;

  function deriveScriptSuiteMeta(scriptSuiteRel) {
    const normalized = String(scriptSuiteRel || '').replace(/\\/g, '/');
    let layer = 'CLI Pipeline & Governance Test Suite';
    if (normalized.startsWith('scripts/lib/ast/')) layer = 'AST Parser Library Test Suite';
    else if (normalized.startsWith('scripts/lib/sast/')) layer = 'SAST Validator Library Test Suite';
    else if (normalized.startsWith('scripts/lib/verify/')) layer = 'Verification Engine Test Suite';
    else if (normalized.startsWith('scripts/lib/catalog/')) layer = 'Catalog Pipeline Library Test Suite';
    else if (normalized.startsWith('scripts/lib/quotes/')) layer = 'Quotes Pipeline Library Test Suite';
    else if (normalized.startsWith('scripts/lib/architecture/')) layer = 'Architecture Generator Test Suite';
    else if (normalized.startsWith('scripts/eslint-rules/')) layer = 'ESLint Security Rules Test Suite';
    else if (normalized.startsWith('scripts/lib/')) layer = 'Shared CLI Helper Test Suite';

    const companionRel = normalized.replace(/\.test\.ts$/, '.js');
    const companionScope = contractScopeByFile.get(companionRel);
    const role = companionScope
      ? `Hermetic unit tests verifying \`${companionRel}\` — ${companionScope}`
      : `Hermetic unit tests verifying \`${companionRel}\`.`;
    return { layer, role };
  }

  const { buildCodebaseMapMarkdown } = require('./doc-syncers');

  const sliceBuckets = new Map();
  let lines = [];
  const switchBucket = (bucketKey) => {
    lines = [];
    sliceBuckets.set(bucketKey, lines);
  };

  switchBucket('hubIntro');
  lines.push(
    '# Architecture Matrix & Living Technical Reference — Bookarium',
    '',
    '> **Auto-Generated Living Architecture**: Programmatically compiled from Source AST via `scripts/lib/ast-parser.js` (Governance Rule 2).  ',
    '> **Fast Subsystem Index**: For a compact 1-page lookup mapping subsystems to entrypoints, modules, tables/RPCs, diagrams, ADRs, and tests, see [`CODEBASE_MAP.md`](CODEBASE_MAP.md).  ',
    `> **Last Synchronized**: \`${timestamp}\`  `,
    `> **Topology Health**: \`${graph.size}\` Modules Analyzed • \`${totalLinks}\` Static Linkages • \`${circularHealth.cycleCount}\` Circular Dependencies • \`${layerViolations.length}\` Layer Violations • \`${orphans.length}\` Orphaned Modules`,
    '',
    '---',
    '',
    '## 🏛️ System Architecture & Data Flow',
    '',
    'Bookarium delivers a **100% Free, End-User Zero-Key Public Domain Reader** backed by self-hosted Supabase PostgreSQL + private Cloudflare R2 storage (`books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, `covers/<id>.jpg`), bundled Curated Archive fallback (`curated-fallback.ts`), real-time telemetry, and offline-first deterministic state isolation.',
    '',
    '### 1. End-to-End System Context & Data Flow',
    '',
    ...diagrams.diagram1,
  );

  switchBucket('readerDiagramsAndState');
  lines.push(
    '### 2. Focus Reader State & Typography Engine (Diagram 2)',
    '',
    ...diagrams.diagram2,
    '',
    '---',
    '',
    '### 3. Bookmarks & Continue Reading Ledger Architecture (Diagram 3)',
    '',
    ...diagrams.diagram3,
    '',
    '---',
    '',
    '### 17. Multi-Format Rich Archive Lifecycle & Cross-Conversion (Diagram 17)',
    '',
    ...diagrams.diagram17,
    '',
    '---',
    '',
    '## 🧩 Component Catalog & Props Interface Matrix',
    '',
    `Auto-extracted dynamically from **${components.length} Production UI Components** using Babel AST:`,
    '',
    '| Component | Category | Exported Props Interface | Primary Props & Signals | Module Link |',
    '| :--- | :--- | :--- | :--- | :--- |',
  );

  const formatComponentCategory = (cat) => {
    if (cat === 'ui') return 'UI';
    if (cat === 'presentation/bookshelf') return 'Presentation (Bookshelf)';
    return cat.charAt(0).toUpperCase() + cat.slice(1);
  };

  for (const c of components) {
    const categoryTitle = formatComponentCategory(c.category);
    lines.push(
      `| **\`${c.name}\`** | ${categoryTitle} | ${c.propsInterface} | ${c.propSignals} | [\`${c.file}\`](${c.file}) |`
    );
  }

  lines.push(
    '',
    '---',
    '',
    '## ⚡ State Management & Store Architecture',
    '',
    `Zustand client-side state stores programmatically verified across **${stores.length} State Modules** (\`${stores.length - 1}\` persisted + \`1\` session-only):`,
    ''
  );

  // All 10 Zustand stores derive descriptions directly from source JSDoc `@scope` contracts.

  for (let i = 0; i < stores.length; i++) {
    const s = stores[i];
    const desc = contractScopeByFile.get(s.file) || 'Application state store.';
    lines.push(`### ${i + 1}. \`${s.name}\` ([\`${s.file}\`](${s.file}))`);
    lines.push(`* **Storage Key**: ${s.storageKey}`);
    lines.push(`* **Role & State**: ${desc}`);
    lines.push('');
  }

  lines.push(
    '---',
    ''
  );

  switchBucket('eventBusAndFlows');
  lines.push(
    '## 🔄 Event Bus, Cross-Store Reactivity & State-Flow Topology',
    '',
    'Bookarium coordinates state transitions across 10 Zustand stores, IndexedDB, off-thread Web Workers, the PWA Service Worker, and Supabase Cloud via a deterministic reactive event bus:',
    '',
    '### 1. Cross-Store, Worker & DOM Event Bus Diagram (Diagram 4)',
    '',
    ...diagrams.diagram4,
    '',
    '### 2. Reactive Signals, Custom Events & Worker IPC Matrix',
    '',
    '| Event / Signal Channel | Emitter Module | Subscriber Module(s) | Payload Contract | Architectural Side-Effect |',
    '| :--- | :--- | :--- | :--- | :--- |',
  );


  for (const sig of crossBoundary.signalChannels) {
    if (!sig.isCustomSignal) continue;
    const key = `${sig.kind}:${sig.name}`;
    const meta = signalMetaMap[key];
    const emittersCell =
      sig.emitters.length > 0
        ? sig.emitters.map((e) => `[\`${e}\`](${e})`).join(', ')
        : '_Dynamic Runtime Emitter_';
    const subscribersCell =
      sig.subscribers.length > 0
        ? sig.subscribers.map((s) => `[\`${s}\`](${s})`).join(', ')
        : '_Broadcast Receiver_';
    const displayName =
      sig.kind === 'BroadcastChannel' ? `BroadcastChannel: ${sig.name}` : sig.name;
    const payloadStr =
      meta?.payload ||
      (sig.detailKeys.length > 0
        ? `\`${sig.kind}<{ ${sig.detailKeys.join(', ')} }>\``
        : `\`${sig.kind}<void>\``);
    const effectStr = meta?.effect || 'Cross-boundary runtime signal channel.';
    lines.push(
      `| **\`${displayName}\`** | ${emittersCell} | ${subscribersCell} | ${payloadStr} | ${effectStr} |`
    );
  }

  lines.push(
    '| **`window` `online` / `offline`** | Browser Network Stack | [`src/hooks/useNetworkStatus.ts`](src/hooks/useNetworkStatus.ts), [`src/app/providers.tsx`](src/app/providers.tsx) | `Event` (`navigator.onLine`) | Switches UI to offline restriction parity (`isUnavailableOffline`), activates IndexedDB catalog fallback, and flushes all 7 cloud-synced store outboxes upon reconnect. |',
    '| **`supabase.auth.onAuthStateChange`** | [`src/app/providers.tsx`](src/app/providers.tsx) | [`src/stores/useAuthStore.ts`](src/stores/useAuthStore.ts), [`src/lib/sync-utils.ts`](src/lib/sync-utils.ts) | `(event, session)` | Hydrates scholar profile, verifies active JWT session (`verifyActiveCloudSession`), triggers `syncAllStoresWithCloud`, and reconciles `public.profiles.preferences` JSONB. |',
    '| **`setReadingStatus(id, "finished")`** | [`src/stores/useBookshelfStore.ts`](src/stores/useBookshelfStore.ts) | [`src/stores/useReaderStore.ts`](src/stores/useReaderStore.ts), [`src/stores/useHabitsStore.ts`](src/stores/useHabitsStore.ts), [`src/stores/useAccoladesStore.ts`](src/stores/useAccoladesStore.ts) | `(bookId: number, status: ReadingStatus)` | Clears `bookmarkRow` (`0`) and `bookmarkText` (`undefined`), updates `completed_books_count`, and evaluates Ex-Libris accolades. |',
    '| **`removeFellow` / `leaveSymposium`** | [`src/stores/useFellowshipStore.ts`](src/stores/useFellowshipStore.ts) | [`src/stores/useAnnotationStore.ts`](src/stores/useAnnotationStore.ts) | `(circleId: string)` / `(sessionId: string)` | Invokes `pruneFellowAnnotationsByFellow` / `pruneFellowAnnotationsForSymposium` to evict stale co-reader marginalia immediately. |',
    `| **\`schedulePreferencesCloudSync\`** | [\`src/lib/preferences-sync.ts\`](src/lib/preferences-sync.ts) | [\`src/stores/usePreferencesStore.ts\`](src/stores/usePreferencesStore.ts), [\`src/stores/useReaderStore.ts\`](src/stores/useReaderStore.ts), [\`src/stores/useThemeStore.ts\`](src/stores/useThemeStore.ts), [\`src/stores/useAnnotationStore.ts\`](src/stores/useAnnotationStore.ts) | \`ProfilePreferencesPayload\` (\`active\`, \`customDefaults\`, \`customDefaultsUpdatedAt\`, \`updatedAt\`) | Coalesces ${runtimeSpec.stores.preferencesKeyCount} typography, theme, layout, page-turn animation, exit-bookmark reminder, spoiler-shield, and speech settings into a 500ms debounced / 0ms immediate LWW cloud upsert with independent preset timestamp reconciliation. |`,
    '| **`Worker: GutenbergWorkerInput`** | [`src/hooks/reader/useGutenbergParserWorker.ts`](src/hooks/reader/useGutenbergParserWorker.ts) | [`src/workers/gutenberg.worker.ts`](src/workers/gutenberg.worker.ts) | `{ id, bookIdentity?, contentText?, fontSize }` | Executes off-thread `parseGutenbergChapters` (omitting `contentText` on `fontSize` ticks once `bookIdentity` is confirmed cached) and `calculateVolumePageSpread`; replies with `{ id, chaptersWithPagination, totalVolumePages }` (`GutenbergWorkerOutput`). |',
    `| **\`ServiceWorker: CACHE_URLS\`** | [\`src/components/pwa/ServiceWorkerRegister.tsx\`](src/components/pwa/ServiceWorkerRegister.tsx) | [\`public/sw.js\`](public/sw.js) | \`{ type: "CACHE_URLS", urls: string[] }\` | Warms \`${swMeta.cacheName}\` CacheStorage with lean \`/\` install precaching (skipping eager \`/account\` and \`/read/1342\`) and lazy visited \`/read/*\` & \`/compendium\` shells plus loaded \`/_next/static/\` JS/CSS chunks. |`,
    '',
    '### 3. Client Storage, Conflict-Resolution & Account Erasure Parity Matrix (Rule 9 / GDPR Art. 17)',
    '',
    '| Storage Domain / Store | Local Storage Key & Medium | Cloud PostgreSQL Table(s) | Sync & Conflict-Resolution Strategy | 4-Layer Account Erasure & Guest Wipe Parity (`Rule 9`) |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **`useBookshelfStore`** | `bookarium-bookshelf-storage` (`localStorage`, `partialize` slim DTOs w/o `quotes`, `500`-tombstone cap) | `public.bookshelves`, `public.bookshelf_items`, `public.user_favorites`, `public.user_book_curation` | Sequential Outbox Replay (`bookshelf-outbox.ts`, `flushTypedOutbox`), Pre-Flush Curation LWW Pruning & `lastCurationSyncAt`, `500`-Row Chunked Upserts/Deletes (`bookshelf-shelf-crud.ts`, `executeSyncCurationMutation`), Timestamp-Aware Deletion Tombstones (`shouldTombstoneDeleteRemoteRow`, immediate online prune), & Non-Regressive Metadata Merge (`bookshelf-cloud-sync.ts`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearBookshelf()` (`savedBooks`, `favoriteBooks`, `outbox`, `cloudBookshelves`, `lastCurationSyncAt`) |',
    '| **`useReaderStore`** | `bookarium-reader-preferences` (`localStorage`, `partialize` w/o `isOpen`/`isMobileTrayOpen`/`currentBook.quotes`, `500`-tombstone cap) | `public.reading_progress` | 2,000ms Debounced Single-Book Upsert + Batched Multi-Book Upsert (`reader-cloud-sync.ts`: `upsertReadingProgressBatch`, `executeFlushPendingPositions`) + `SELECT`-Gated Ghost Cleanup (`isGhostCloudRow`) + Paginated Deterministic Pull (`book_id ASC`, `5,000`-row truncation guard) & Authoritative Non-Dirty Deletion Pruning (`readerSyncController`, `dirtyPositionBookIds`, `clearUploadedDirtyPositions`) + Timestamp Last-Write-Wins + Tombstones (`deletedPositionBookIds`) + Fractional `scroll_offset` (`page + row/1000`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetReaderSession()` (sign-out) / `clearAllVolumes()` + factory typography reset (full wipe) |',
    '| **`useAnnotationStore`** | `bookarium-annotations-storage` (`localStorage`, `partialize` w/o `fellowAnnotations`/`isFellowMarginaliaTruncated`/`isSyncing`, `500`-tombstone cap) | `public.user_annotations` | Pre-Flush `UPSERT_ANNOTATION` LWW Guard + Outbox Replay (`flushTypedOutbox` in `sync-primitives.ts`) + Tombstones (`tombstones`) + LWW Timestamp (`updatedAt`) + Deterministic Paginated Pull (`id ASC`, `5,000`-row fellow truncation notice) + Passive `120s` View Cooldown (`annotationSyncController`) + Symposium Marginalia (`fellow-marginalia-sync.ts`, independent fellow cooldown maps, `hasReadableSymposiums`, `reconcileFellowAnnotationsWithSymposiums`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearAllAnnotations()` (wipes personal & fellow marginalia + outbox) |',
    '| **`useFellowshipStore`** | `bookarium-fellowship-storage` (`localStorage`) | `public.reader_circles`, `public.symposium_sessions` | `5,000ms` Debounced Mid-Book Progress (`SYMPOSIUM_PROGRESS_DEBOUNCE_MS`) + Outbox Queue (`pendingSymposiumProgress`, `executeFlushPendingSymposiumProgress`) + Paginated Pulls (`fetchPaginatedUserRows`, `id ASC`, `5,000` cap) + Passive `120s` View Cooldown (`fellowshipSyncController`) + `200`-UUID Batched `get_fellow_profiles` RPC & `15m` LRU (`clearFellowProfileCache`) + Participant RLS (`requester_id`/`recipient_id`, `host_id`/`fellow_id`) + Live Batched `public.profiles` Hydration (`hydrateReaderCircleRow` / `hydrateSymposiumSessionRow`) + `enforce_fellowship_update_guard()` | 1. `delete_current_user()` RPC + participant `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearFellowshipState()` |',
    '| **`useHabitsStore`** | `bookarium-habits-storage` (`localStorage`, `partialize` w/o `isSyncing`) | `public.user_reading_habits` | Union Merge of `activeDates[]` (`DATE[]`, `filterValidIsoDates`, clamped to `5,000` newest dates) + Initial-Sync `Math.max` / Post-Sync Additive Delta Immersion Merge (`pendingReadingSeconds`, `pendingListeningSeconds`, `lastHabitsSyncAt`) + LWW `(annualGoal, annualGoalYear)` (`goalUpdatedAt`, clamped `1970..2100`) + `habitsSyncController` | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetHabits()` |',
    '| **`useAccoladesStore`** | `bookarium-accolades-storage` (`localStorage`) | `public.user_accolades` | Pending Pin Mutation Queue (`pendingPinUpdates`, `flushPendingPinUpdates`) + `accoladesSyncController` + Idempotent `(user_id, accolade_id)` Upsert | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetAccolades()` |',
    '| **`useAuthStore`** | `bookarium-auth-profile`, `bookarium-pending-store-cleanup`, `bookarium-consumed-recovery` (`localStorage`, 2h TTL) | `public.profiles`, `public.invite_rate_limit_events`, `auth.users`, `auth.sessions`, `storage.objects` | Profile & Credentials Modularization (`auth-payload-utils.ts`, `auth-profile-sync.ts`, `auth-credentials-actions.ts`), Cross-Account Cleanup Barrier (`moduleLastKnownUserId`, `prepareStoreForAuthenticatedUser`, `waitForActiveLocalStoreCleanup`), Pre-Sign-Out 7-Store Flush (`flushAllPendingWritesBeforeSignOut`), Passive Auth Cooldown (`authMinSyncIntervalMs` on mount & token refresh), Pre-Sync Active JWT Guard (`verifyActiveCloudSession` delegating teardowns to `resetClientAuthState`), Durable Interrupted-Reload Teardown Marker (`bookarium-pending-store-cleanup`), Fail-Closed JWT AMR, Server Deletion Challenge (`request_account_deletion_challenge()`), Cross-Tab Recovery (`auth-recovery.ts`) & `device-wipe` `BroadcastChannel`, Remote Revocation Check (`verifyActiveSessionValidity`), Browser IP/UA Reconciliation, & Owner-Scoped Session Inspection/Revocation | ' +
      `1. Atomic RPC-first fail-closed \`delete_current_user()\` (enforcing a fresh \`<= 30 min\` signed JWT \`amr\` \`'otp'\`/\`'magiclink'\` check and \`extractSupabaseError\`, offline pre-guard; cleared on cancel via \`cancel_account_deletion_challenge()\`) purges all ${dbCatalog.userScopedTables.length || 12} user tables (incl. target-side \`invite_rate_limit_events\` UUID markers), \`storage.objects\`, and \`auth.users\` alongside \`cancelAllPendingCloudDebounceTimers()\`, \`registerQueryClientClearer\` cache clearing, and best-effort \`{ scope: 'global' }\` sign-out with guaranteed \`{ scope: 'local' }\` cookie fallback; \`sanitizePersistedAuthUser()\` minimizes \`bookarium-auth-profile\` \`localStorage\` PII<br>2. Standard \`signOut()\`, \`verifyActiveCloudSession\` resets, and \`verifyActiveSessionValidity\` teardowns share coalesced \`resetClientAuthState\` (guaranteed \`scope: 'local'\` fallback on failed \`signOut('global')\` with \`global_signout_partial\` alert banner) preserving IndexedDB \`offline_books\` & local guest theme while canceling pending cloud debounce timers, clearing registered React Query caches, clearing \`clearAccountSessionsCache()\` & authenticated \`customDefaults\`/\`customDefaultsUpdatedAt\`/\`speechVoiceURI\`, & evicting \`bookarium-app-shell-*\` Cache Storage; guest \`clearGuestDeviceData()\` on \`/account\` invokes full \`wipeDeviceStorage: true\` reset without server calls |`,
    `| **\`usePreferencesStore\` & \`useThemeStore\`** | \`bookarium-navigation-preferences\`, \`bookarium-theme-preference\` (\`localStorage\`) | \`public.profiles.preferences\` (\`JSONB\`) | 500ms Debounced (0ms Immediate Theme/Preset) Independent LWW Timestamps (\`preferencesUpdatedAt\` for \`active\` & \`customDefaultsUpdatedAt\` for \`customDefaults\`) across ${runtimeSpec.stores.preferencesKeyCount}-key snapshots + pre-flush stale-preferences guard (\`auth-profile-sync.ts\`) + device-local \`speechVoiceURI\` & \`offlineStorageLimitMb\` (\`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` default) | Reset to \`FACTORY_PREFERENCES\` (\`theme: "light"\`, \`stickyScrollEnabled: true\`, default TTS, \`bookshelfViewMode: "shelf"\`, \`offlineStorageLimitMb: ${runtimeSpec.stores.defaultOfflineStorageLimitMb}\`) via \`clearLocalUserStores({ wipeDeviceStorage: true })\` |`,
    `| **Quote Pool & Passage LRU Caches** | \`bookarium-quote-enriched-books-v1\`, \`bookarium-extracted-passages-v1\` (\`localStorage\`) | \`public.books.quotes\` (\`JSONB\`, Read-Only) | \`${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h\` TTL ${runtimeSpec.queryLimits.defaultQuotePoolLimit}-volume (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`) 2-spread rotating pool (\`useBooks.ts\`) + \`${runtimeSpec.caches.extractedPassagesTtlDays}-day\` TTL / \`${runtimeSpec.caches.maxExtractedPassages}\`-book LRU dynamically extracted passages (\`useBookPassageShuffle.ts\`, \`useHasMounted()\`-gated for zero SSR/client mismatch) | Public domain literary quote caches (zero user PII); both \`bookarium-extracted-passages-v1\` (\`clearCachedBookPassages()\`) and \`bookarium-quote-enriched-books-v1\` (\`clearCachedQuotePool()\`) purged on \`wipeDeviceStorage: true\` |`,
    `| **\`offline-storage\` (IndexedDB)** | \`${runtimeSpec.caches.offlineDbName}\` (\`v${runtimeSpec.caches.offlineDbVersion}\`: \`offline_books\` + \`cover_cache\`) | _Device-Local Unabridged & Rich Archive Cache_ | Human-initiated Offline Saves (\`networkMode: "always"\`, plain \`.txt\` & binary \`archiveBlob\` for \`.epub\` / \`.html.zip\` plus persisted \`translators\` bounded by \`offlineStorageLimitMb\` ${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB default) + Asynchronous Author Lifespan Back-Fill (\`patchOfflineBookAuthors\`) + Magic-Byte Validated R2 Cover Cache (\`${runtimeSpec.caches.maxCachedCovers}\` LRU / \`${runtimeSpec.caches.coverCacheTtlDays}d\` TTL) | Wiped completely via \`clearAllOfflineBooks()\` during \`clearLocalUserStores({ wipeDeviceStorage: true })\` |`,
    '| **Reader Scroll, Recovery Guard & SSR Hydration Cookies** | `bookarium-reader-scroll-*` (`sessionStorage`), `bookarium-consumed-recovery` (`localStorage`, 2h TTL), `bookarium-geo-country`, `bookarium-theme-preference`, `bookarium-auth-hint`, `bookarium-client-ip-sync` (`maxAge=120`), `sb-*-auth-token` (`Cookie`, protocol-aware `Secure`) | _Ephemeral / Edge SSR Session_ | Synchronous Edge Geo-IP Stamping (`src/proxy.ts`), Zero-Flash SSR Theme/Auth Hint Hydration (`src/app/(app)/layout.tsx`), Post-Server-Login/Refresh IP Sync (`reconcileClientSessionOrigin`), Cross-Tab Single-Use Recovery Consumption Guard (`auth-recovery.ts`), & Per-Tab Scroll Offset Restoration | `sessionStorage` scroll cleared alongside `bookarium_auto_heal_attempted` & full `localStorage` consumed-recovery key purged (`clearConsumedRecoveryMarker(null)`) on full device wipe / account deletion (`userId`-scoped clear on single-user sign-out); `bookarium-auth-hint` reset to `guest`; `bookarium-client-ip-sync` expired (`max-age=0`); `bookarium-theme-preference` reset to `light`; `sb-*-auth-token` session cookies cleared |',
    '',
    '---',
    '',
    '## ⏱️ Runtime Execution Workflows (Temporal Sequence Diagrams)',
    '',
    '### 1. Cold Launch, Edge Geo-IP Resolution, Hydration & 7-Store Cloud Outbox Reconciliation (Diagram 5)',
    '',
    ...diagrams.diagram5,
    '',
    '### 2. Focus Reader Launch, Jurisdictional Gatekeeping (`HTTP 451`), Cloudflare R2 Streaming & Worker AST (Diagram 6)',
    '',
    ...diagrams.diagram6,
    '',
    '### 3. Offline Mutation Queueing, Adaptive Offline Catalog & Reconnect Outbox Replay (Diagram 7)',
    '',
    ...diagrams.diagram7,
  );

  switchBucket('routesHooksDomain');
  lines.push(
    '## 🌐 API Routes, App Router Entrypoints, Query Hooks & Reader Engine',
    '',
    '### 1. API & Server Route Handlers (Edge Proxy, Auth & Telemetry)',
    '',
    '| Endpoint / Route | Method(s) | Source File | Cache & Security Strategy | Upstream Target |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const r of routes) {
    let cacheDesc = 'Edge Proxy';
    let upstream = 'Project Gutenberg Infrastructure';
    if (r.path === '/api/books') {
      cacheDesc = `\`s-maxage=${runtimeSpec.routeCache.booksSearch.sMaxAge}\` (Catalog & country-filtered \`?ids=...&has_quotes=true\`, \`Vercel-Cache-Tag: catalog\` or \`catalog,quotes\` when \`has_quotes=true\`, \`Vary: ${runtimeSpec.routeCache.translations.vary}\` [opt-in \`cf-ipcountry\` via \`TRUST_CLOUDFLARE_HEADERS\`], \`MAX_CATALOG_PAGE=${runtimeSpec.queryLimits.maxCatalogPage}\` / \`MAX_CATALOG_OFFSET=${runtimeSpec.queryLimits.maxCatalogOffset.toLocaleString('en-US').replace(/,/g, '_')}\`) / \`s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge}\` (\`?pool=quotes\`, \`Vercel-Cache-Tag: quotes\`, ${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h rotating \`DEFAULT_QUOTE_POOL_LIMIT=${runtimeSpec.queryLimits.defaultQuotePoolLimit}\` with \`GLOBAL\` country normalization) / \`s-maxage=${runtimeSpec.routeCache.booksLookup.sMaxAge}\` (strictly \`include_restricted_metadata=true\` [\`Vercel-Cache-Tag: catalog\` or \`catalog,quotes\` when \`has_quotes=true\`, \`Vary: Accept-Encoding\`, \`GLOBAL\` country normalization]) • \`guardScraperBotRequest\` (` + "`25`" + `-bot \`403 private, no-store\`), Query Allowlist (\`400 no-store\`), \`CORP: same-origin\` & \`nosniff\` • \`globalThis\` \`booksApiRateLimiter\` (\`${runtimeSpec.rateLimits.booksApi} req/min\`) • \`503/504 no-store\` DB-down & \`57014\` timeout guard`;
      upstream = 'Supabase `public.books` (`supabase-provider.ts` • `supabase-query-builder.ts` • `book-hydrator.ts` • `catalog-mappers.ts`) -> `curated-fallback.ts` (unconfigured search fallback, omits `Vercel-Cache-Tag`)';
    } else if (r.path === '/api/books/content') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.contentText.maxAge}, s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentText.swr}\` + \`Vercel-CDN-Cache-Control: public, s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentText.swr}\` (decompressed UTF-8 plain text streamed directly from R2 with zero isolate RAM buffering so Next.js / Vercel Edge compress cleanly without double-encoding or exceeding Vercel's 4.5 MB limit, \`maxDuration = 120\`, \`supportsCancellation: true\`, & \`type=epub|html_zip\` binary fallback archives w/ \`Content-Disposition: attachment\`, sandboxed CSP \`default-src 'none'; sandbox; frame-ancestors 'none'\`, \`Vercel-Cache-Tag: book-content,book:<id>\`, \`CORP: same-origin\`, & \`availableFormat\` on plain-text \`404\` with pre-R2 format-mismatch short-circuits; legacy \`type=card\` retired -> \`400 no-store\`; isolated from \`next/og\` / \`sharp\` & excluded from \`src/proxy.ts\`) / \`max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentCover.swr}\` (\`type=cover\` \`Vercel-Cache-Tag: covers,cover:<bookId>\`, strict R2-only via \`cover-asset.ts\`, confirmed \`not_found\` \`404\` cached \`24h\` at Edge + \`5m\` negative LRU + \`coalesceInFlight\`, \`unconfigured\`/\`502\` \`no-store\`, \`CORP: same-origin\`, metadata check bypassed) • Pre-Limiter Query Allowlist (\`id\`, \`type\` only), Route-Level Fetch Metadata Anti-Deeplink, Cross-Site & Raw-Text Scraper Bot Guard (\`guardContentAssetRequest\` -> \`403 no-store\`), IPv6 \`/64\` Normalized Mode-Scoped & Stacked Context-Scoped \`globalThis\` Limiters (\`${runtimeSpec.rateLimits.bookContent}\` verified text/archive / \`${runtimeSpec.rateLimits.bookContentUnverified}\` contextless text/archive / \`${runtimeSpec.rateLimits.bookCover}\` cover req/min), In-Flight R2 Request Coalescing (\`acquireCoalescedR2TextStream\` with isolated internal \`AbortController\` & orphaned-stream cancel), Fail-Closed \`503\`/\`404\` R2 & Coalesced/5m-Isolate/24h-Data-Cache Metadata (\`resolveBookMetadataStatus\`, per-ID \`bookarium-content-metadata-v1\` tagged \`books-metadata,book:<id>\`) Enforcement & \`jurisdiction-gate.ts\` \`HTTP 451\` + Global-PD \`Vary: Accept-Encoding\` Collapse`;
      upstream = 'Cloudflare R2 (`covers/{id}.jpg`, `books/{id}.txt.gz`, `books/{id}.epub`, `books/{id}.html.zip`) & `jurisdiction-gate.ts` (zero `next/og`)';
    } else if (r.path === '/covers/[file]') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentCover.swr}\` (\`Vercel-Cache-Tag: covers,cover:<bookId>\`, primary canonical cover endpoint excluded from \`src/proxy.ts\` and crawler-allowed outside \`/api/*\`, strict R2 JPEG proxy via standalone \`cover-asset.ts\` without \`next/og\` / \`sharp\`, \`400 no-store\` on invalid \`<id>.jpg\`, confirmed \`not_found\` \`404\` cached \`24h\` at Edge + \`5m\` negative LRU + \`coalesceInFlight\`, \`404 no-store\` on unconfigured, \`502\`/\`503 no-store\` on unhandled upstream errors, \`CORP: same-origin\`) • Strict Zero-Param Allowlist (dev \`?country\` only), Route-Level Fetch Metadata Anti-Deeplink & Cross-Site Guard (\`guardContentAssetRequest\` -> \`403 no-store\` on browser navigation/iframe/cross-site while allowing headerless SEO/social bots and same-origin \`<img>\`), \`bookCoverRateLimiter\` (\`${runtimeSpec.rateLimits.bookCover} req/min\`)`;
      upstream = 'Cloudflare R2 (`covers/{id}.jpg` via standalone `cover-asset.ts`)';
    } else if (r.path === '/og/books/[file]') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.contentText.maxAge}, s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentText.swr}\` (crawler-allowed stateless \`1200×630\` OpenGraph PNG card excluded from \`src/proxy.ts\` via \`asset-renders.ts\` + \`og-card-renderer.ts\`, \`CORP: cross-origin\`, \`400 no-store\` on non-\`<id>.png\`) • \`guardScraperBotRequest\` (\`25\`-bot \`403 private, no-store\`), Strict Allowlist (\`s\` share token + dev \`?country\` only), Unified US (\`copyright === true\`) + Non-US \`HTTP 451\`/\`503\` Gate (\`enforceBookAssetJurisdictionGate\`), \`bookCardRateLimiter\` (\`${runtimeSpec.rateLimits.bookCard} req/min\`)`;
      upstream = 'Supabase `public.books` Metadata (`metadata-cache.ts`), `FEATURED_HERO_BOOKS`, & `next/og` (`asset-renders.ts` • `og-card-renderer.ts`)';
    } else if (r.path === '/api/books/taxonomies') {
      cacheDesc = `\`max-age=3600, s-maxage=604800, stale-while-revalidate=2592000\` + \`Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000\` (\`Vercel-Cache-Tag: catalog,taxonomies\`, \`Vary: Accept-Encoding\`; pending \`rowExists && stats === null\` rows on \`?author_slug=\` / \`?collection_kind=&collection_slug=\` / \`?corpus_stats=1\` use \`max-age=60, s-maxage=300\`) • \`guardScraperBotRequest\` (\`25\`-bot \`403 private, no-store\`), Query Allowlist (mutually exclusive \`kind\`, \`author_slug\`, paired \`collection_kind\`/\`collection_slug\` matching \`/^[a-z0-9-]{1,80}$/\`, or \`corpus_stats=1\`, \`400 no-store\`), \`CORP: same-origin\` & \`nosniff\` • \`globalThis\` \`catalogTaxonomiesRateLimiter\` (\`${runtimeSpec.rateLimits.catalogTaxonomies} req/min\`) • Separate 5m L4 \`BoundedLruCache\` instances (\`__bookariumTaxonomiesCache\` max \`8\`, \`__bookariumAuthorStatsCache\` max \`64\`, \`__bookariumCollectionStatsCache\` max \`64\`, & \`__bookariumCorpusStatsCache\` max \`1\` entry) + \`coalesceInFlightWithLeader\` cold-miss coalescing (paginated \`.range()\` up to \`2000\` rows, standard directory projections exclude \`stats\`, caching strictly non-empty live Supabase responses) • \`503 no-store\` DB outage & Mode-0 curated/null untagged \`no-store\` fallback`;
      upstream = 'Supabase `public.catalog_taxonomies` -> Mode-0 `CURATED_*_TAXONOMIES` (`catalog-filters.ts`)';
    } else if (r.path === '/api/books/translations') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.translations.maxAge}, s-maxage=${runtimeSpec.routeCache.translations.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.translations.swr}\`, \`Vary: Accept-Encoding\` (global PD) / \`${runtimeSpec.routeCache.translations.vary}\` (or \`cf-ipcountry, Accept-Encoding\` outside Vercel), \`Vercel-Cache-Tag: translations\` (\`200\` responses) • \`guardScraperBotRequest\` (\`25\`-bot \`403 private, no-store\`), Query Allowlist, Strict ID (\`1..${runtimeSpec.queryLimits.maxTranslationBookId.toLocaleString('en-US').replace(/,/g, '_')}\`), \`CORP: same-origin\` & \`nosniff\` • \`globalThis\` \`booksApiRateLimiter\` (\`${runtimeSpec.rateLimits.booksApi} req/min\`) & Jurisdictional Filter`;
      upstream = 'Supabase `public.book_translations` & `public.books`';
    } else if (r.path === '/api/dictionary') {
      cacheDesc = `\`max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000\` + \`Vercel-CDN-Cache-Control: public, s-maxage=2592000, stale-while-revalidate=2592000\` (\`Vercel-Cache-Tag: dictionary\`, \`Vary: Accept-Encoding\`, max \`702\` global 2-letter prefix keys; confirmed \`not_found\` \`404\` \`s-maxage=86400\`) • \`guardScraperBotRequest\` (\`25\`-bot \`403 private, no-store\`), Strict Allowlist (\`prefix\` matching \`/^[a-z]{1,2}$/\`, \`400 no-store\`), \`dictionaryRateLimiter\` (\`${runtimeSpec.rateLimits.dictionary} req/min\`), bounded \`64\`-entry \`5m\` isolate LRU + \`coalesceInFlight\`, \`CORP: same-origin\` & \`nosniff\`, \`503 no-store\` fail-closed on unconfigured/error R2`;
      upstream = 'Cloudflare R2 (`dict/en/<prefix>.json.gz`, `MAX_R2_DICTIONARY_SHARD_BYTES = 512 KiB`)';
    } else if (r.path === '/api/profiles/card') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.profileCardPublic.maxAge}, s-maxage=${runtimeSpec.routeCache.profileCardPublic.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.profileCardPublic.swr}\` (\`Vercel-Cache-Tag: scholar-card,scholar-card:<handle>\`, confirmed \`public\` scholars & valid-syntax \`private_or_missing\` neutral fallback) / \`max-age=${runtimeSpec.routeCache.profileCardNeutral.maxAge}, s-maxage=${runtimeSpec.routeCache.profileCardNeutral.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.profileCardNeutral.swr}\` (invalid/malformed handles only, untagged, \`maxDuration = 15\`, backed by per-handle \`300s\` \`createOptionalDataCache\` in \`profile-layout-utils.ts\`) • \`guardScraperBotRequest\` (\`25\`-bot \`403 private, no-store\`), Strict Query Allowlist (\`username\`, visual-only signed \`s\`), \`CORP: cross-origin\` & \`nosniff\`, \`profileCardRateLimiter\` (\`${runtimeSpec.rateLimits.profileCard} req/min\`), & \`proxy.ts\` Cookie/Session Skip`;
      upstream = 'Supabase `public.profiles` (`public-profile-queries.ts`), `user_reading_habits`, `user_accolades`, `bookshelves` & `next/og` (`profile-card-render.ts` • `og-card-renderer.ts`)';
    } else if (r.path === '/api/profiles/revalidate') {
      cacheDesc = `\`No-Store Authenticated Surgical Purge\` • \`profileRevalidateRateLimiter\` (\`${runtimeSpec.rateLimits.profileRevalidate} req/min\`), Strict Same-Origin CSRF Guard (\`isSameOriginBrowserRequest\`) + JSON \`Content-Type\` (\`415\`), Bounded \`2 KB\` Optional \`previousUsername\` (vacated-handle check via \`get_public_profile_by_username\`, fail closed on live owners/errors), Authoritative Handle via \`get_own_profile()\`, \`evictServerProfileCache\` + \`revalidateTag(tag, { expire: 0 })\` (\`scholar-profile:<handle>\`, \`scholar-card:<handle>\`) + \`revalidatePath('/u/<handle>', 'layout')\` (max \`2\` handles), \`CORP: same-origin\` & \`nosniff\``;
      upstream = 'Supabase Auth (`getUser`, `get_own_profile`, `get_public_profile_by_username`) & Next.js Data/Layout Cache (`next/cache`)';
    } else if (r.path === '/auth/callback') {
      cacheDesc =
        `\`No-Store Auth Exchange\` • \`authCallbackRateLimiter\` (\`${runtimeSpec.rateLimits.authCallback} req/min\`), Bounded \`512\`-Char Token Caps, PKCE (\`redirectType=recovery\`) & OTP Recovery Scoping, Cross-Device Recovery & Account Deletion Notice Routing, Sanitized \`User-Agent\` Forwarding, Non-Recovery \`bookarium-client-ip-sync\` Cookie Stamping + Control-Char-Hardened Canonical Origin Redirect Sanitizer`;
      upstream = 'Supabase Auth (`exchangeCodeForSession`, `verifyOtp`)';
    }
    lines.push(`| **\`${r.path}\`** | \`${r.methods}\` | [\`${r.file}\`](${r.file}) | ${cacheDesc} | ${upstream} |`);
  }

  // 29 of 46 App Router entrypoints derive descriptions directly from source JSDoc `@scope` contracts.
  // App Router entrypoints derive descriptions directly from source JSDoc `@scope` contracts (`globals.css` injected directly).

  lines.push(
    '',
    '### 2. App Router Pages, Layouts, Providers & Styling Entrypoints',
    '',
    '| Route / URI | Entrypoint Type | Rendering Strategy | Source File | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const p of appPages) {
    const desc =
      contractScopeByFile.get(p.file) ||
      (p.file === 'src/app/globals.css' ? globalsCssDescription : '') ||
      'Next.js App Router entrypoint.';
    lines.push(`| **\`${p.route}\`** | ${p.kind} | ${p.rendering} | [\`${p.file}\`](${p.file}) | ${desc} |`);
  }

  lines.push(
    '',
    '### 3. Custom Hooks (Data Queries & Reader Subsystems)',
    '',
    '| Hook Name | Subsystem / Layer | Source File | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  // Custom hooks derive descriptions directly from source JSDoc `@scope` contracts.

  for (const h of hooks) {
    const role = contractScopeByFile.get(h.file) || 'Application custom hook.';
    const sub = h.category.charAt(0).toUpperCase() + h.category.slice(1);
    lines.push(`| **\`${h.name}\`** | ${sub} | [\`${h.file}\`](${h.file}) | ${role} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🧠 Domain Engines & Pure Computational Utilities',
    '',
    `Pure business logic, historical engines, and layout algorithms verified across **${utilities.length} Domain Modules** using Babel AST:`,
    '',
    '| Engine / Utility | Subsystem / Layer | Source File | Primary Exported Primitives | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  // Domain utilities derive descriptions directly from source JSDoc `@scope` contracts,
  // with `utilityDescriptions` covering unannotated barrels (e.g. `src/lib/gutenberg/index.ts`).

  for (const u of utilities) {
    const desc =
      contractScopeByFile.get(u.file) || utilityDescriptions[u.name] || 'Domain utility module.';
    const exportsSummary =
      u.exports.length > 0
        ? u.exports.slice(0, 5).map((e) => `\`${e}\``).join(', ') +
          (u.exports.length > 5 ? ` _(+${u.exports.length - 5} more)_` : '')
        : '_Internal Module Primitives_';
    lines.push(
      `| **\`${u.name}\`** | ${u.subsystem} | [\`${u.file}\`](${u.file}) | ${exportsSummary} | ${desc} |`
    );
  }


  const dynamicWorkflowRows = [];
  const workflowCount = discoveredWorkflowCount;
  if (workflowCount > 0) {
    const wfOrder = [
      'catalog-sync.yml',
      'catalog-tag-sync.yml',
      'supabase-keepalive.yml',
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
    const sortedWorkflows = [...workflowCatalog.workflows].sort((a, b) => {
      const ia = wfOrder.indexOf(a.filename);
      const ib = wfOrder.indexOf(b.filename);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return compareCodepoint(a.filename, b.filename);
    });

    for (const wf of sortedWorkflows) {
      const wfFile = wf.filename;
      const parsedBranches = [...new Set([...wf.pushBranches, ...wf.pullRequestBranches])];
      const formattedBranchList =
        parsedBranches.length > 0 ? parsedBranches.map((b) => `\`${b}\``).join(', ') : '`main`, `master`, `dev`';
      let triggerDesc = '`push` / `pull_request` (`master`)';
      if (wfFile === 'codeql.yml') {
        triggerDesc = `\`push\` / \`pull_request\` + \`cron: ${wf.cron ? wf.cron : '30 1 * * 1'}\` (Mondays)`;
      } else if (wfFile === 'ci.yml') {
        triggerDesc = `\`push\` / \`pull_request\` (${formattedBranchList})`;
      } else if (wfFile === 'dependency-review.yml') {
        const prBranches = wf.pullRequestBranches.length > 0 ? wf.pullRequestBranches.map((b) => `\`${b}\``).join(', ') : formattedBranchList;
        triggerDesc = `\`pull_request\` (${prBranches})`;
      } else if (wf.cron) {
        const isWeeklySundayCron = /^\S+\s+\S+\s+\*\s+\*\s+(?:0|7|SUN)$/i.test(wf.cron);
        triggerDesc = isWeeklySundayCron
          ? `\`cron: ${wf.cron}\` (Sundays) / On-Demand`
          : `\`cron: ${wf.cron}\` / On-Demand`;
      } else if (wfFile === 'release.yml') {
        triggerDesc = '`workflow_run` (`CI Pipeline` on `master`) / `push` (`tags: v*`) / On-Demand (`workflow_dispatch`)';
      } else if (wfFile === 'cache-purge.yml') {
        triggerDesc = 'On-Demand (`workflow_dispatch`) • Standalone Manual Cache Purge';
      } else if (wfFile === 'r2-content-scan.yml') {
        triggerDesc = 'On-Demand (`workflow_dispatch`) • Zero `npm ci` R2 Content Integrity Audit';
      } else if (wfFile === 'catalog-tag-sync.yml') {
        const tagBranches = wf.pushBranches.length > 0 ? wf.pushBranches.map((b) => `\`${b}\``).join(', ') : '`master`';
        triggerDesc = `\`push\` (${tagBranches}) / On-Demand (\`workflow_dispatch\`)`;
      } else if (wfFile === 'supabase-keepalive.yml') {
        triggerDesc = `\`cron: ${wf.cron ? wf.cron : '13 4 * * 1,4'}\` (Mon & Thu) / On-Demand (\`workflow_dispatch\`)`;
      } else if (wf.hasWorkflowDispatch) {
        triggerDesc = 'On-Demand (`workflow_dispatch`) • Chained in `catalog-sync.yml`';
      }
      const resp =
        workflowResponsibilityMap[wfFile] ||
        'Automated GitHub Actions CI/CD workflow.';
      dynamicWorkflowRows.push(
        `| **\`${wfFile}\`** | GitHub Actions Workflow | [\`.github/workflows/${wfFile}\`](.github/workflows/${wfFile}) | ${triggerDesc} | ${resp} |`
      );
    }
  }

  switchBucket('pipelinesAndDb');
  lines.push(
    '## 🔄 Background Data Pipelines & Automation Engines',
    '',
    'Automated ingestion pipelines, periodic synchronization jobs, and GitHub Actions CI/CD workflows (outside `src/`):',
    '',
    '### 1. GitHub Actions & Database Ingestion Topology (Diagram 8)',
    '',
    ...diagrams.diagram8,
    '',
    '### 2. CLI Pipelines & GitHub Actions Workflows Inventory',
    '',
    `> **Operator Runbook**: For complete trigger schedules, \`workflow_dispatch\` inputs, required/optional GitHub Secrets, \`catalog-cache\` release bootstrap behavior, and copy-paste local CLI commands across all ${workflowCount} workflows, see [\`docs/GITHUB_ACTIONS.md\`](docs/GITHUB_ACTIONS.md).`,
    '',
    '| Pipeline / Tool | Execution Mode | Source File | Schedule / Trigger | Architectural Responsibility & Database Index Contract |',
    '| :--- | :--- | :--- | :--- | :--- |',
    `| **\`sync-gutenberg-catalog\`** | Node.js Streaming CLI | [\`scripts/sync-gutenberg-catalog.js\`](scripts/sync-gutenberg-catalog.js) & [\`scripts/lib/gutenberg-rsync.js\`](scripts/lib/gutenberg-rsync.js) | \`npm run catalog:sync\` / Sunday Cron (\`17 2 * * 0\`) | Restores \`gutenberg-catalog-cache.json.gz\` (\`--cache-file\`, even under \`--update-existing\` while still disabling diff skip), acquires official Project Gutenberg \`rdf-files.tar.bz2\` (121MB, \`<pgterms:downloads>\` + \`<dcterms:rights>\` copyright flags inside bounded \`6 GiB\`/\`2 MiB\` \`parseRdfCatalogSignalsStream\` limits with \`tarProc.kill()\`) and \`pg_catalog.csv.gz\` (5.3MB) via official \`https://www.gutenberg.org/cache/epub/feeds/\` HTTPS primary (\`--feed-source=auto|https|rsync\`, default \`auto\`) with automatic operand-guarded \`rsync\` failover (\`ftp.ibiblio.org\` -> \`aleph.gutenberg.org\` \`::gutenberg-epub/feeds/\`, configured via \`--rsync-host=auto|aleph|ibiblio\`), validates strict integer \`--limit=\`/\`--batch-size=\`, runs ~1s \`--list-only --no-motd\` freshness checks (\`rankFeedHostsByFreshness\`) + exact expected-byte truncation verification + \`< 64 KB/s\` throttle failover past \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\` warmup + live \`--progress\` telemetry via \`scripts/lib/cli-progress.js\` (\`isFileLeadingBytesHtml\` rejection), preserves live-DB/cached \`copyright: true\` flags & defers unverified brand-new rows during total RDF outages (\`reconcileBatchWithoutRdfRights\`), diffs all 78,000+ books and withdrawn IDs 100% in RAM (\`filterChangedOrNewBooks\` & \`reconcileWithdrawnCatalogBooks\` preserving \`quotes\`), upserts only new/changed rows, syncs \`public.catalog_taxonomies\` (pre-aggregated \`category\`, \`reading_list\`, and \`author\` counts via \`syncCatalogTaxonomies\` & 2-pass \`buildCatalogTaxonomyRows\` storing bounded nullable \`stats JSONB\` for winning top-500 authors (incl. uncapped \`distinctLanguages\`) plus all winning \`category\`/\`reading_list\` collections, \`58\` fixed \`genre\`/\`language\`/\`era\` hub count rows (\`stats: null\`), \`1\` global \`corpus\`/\`global\` snapshot row, and full-run stale pruning), reconciles post-R2 formats (\`--reconcile-formats --require-checksum\` guarded by \`STEP_RECONCILE_OUTCOME\`), appends Markdown-escaped \`## 📚 Gutenberg Catalog Sync Integrity Summary\` (with Catalog Format Breakdown & Duration) + \`## 🔄 Post-R2 Format Reconciliation\` (final patched snapshot \`SHA-256\`) to \`$GITHUB_STEP_SUMMARY\`, writes \`quote-diff.json\` (\`--diff-output\`), and hands off the patched snapshot + \`.sha256\` sidecar (\`>= 50,000\` safety floor) on \`refs/heads/master\` to the secret-free \`publish-cache\` job (\`contents: write\`) while \`catalog-sync\` keeps top-level \`contents: read\`. |`,
    '| **`sync-r2-assets`** | Node.js Delta & `rsync` CLI | [`scripts/sync-r2-assets.js`](scripts/sync-r2-assets.js), [`scripts/lib/r2-sigv4.js`](scripts/lib/r2-sigv4.js) & [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js) | `npm run r2:sync` / Chained Sunday Step 2 (`--max-minutes=25`) & `r2-sync.yml` | Validates R2 secrets via `assertValidR2ConfigIfPresent` (clean `exit 0` skip only when all 4 `R2_*` vars unset; fail-fast on partial/malformed configs), shares AWS SigV4 transport in [`scripts/lib/r2-sigv4.js`](scripts/lib/r2-sigv4.js) and operand-guarded multi-host `rsync` transport (`assertSafeRsyncOperand`, `--` separators, `[\'--\', \'rsync\', ...]`, allowed `RSYNC_HOSTS`/modules) in [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js), scans private R2 `books/` and `covers/` prefixes via paginated `ListObjectsV2`, diffs against `--cache-file` or PK-ordered Supabase `public.books` (`--catalog-source=auto\\|snapshot\\|supabase`), protects `_meta/r2-sync-state.json.gz` (`90-day` cooldowns across `missingCovers`, `missingTexts`, `oversizedTexts`, & `unrecoverableTexts`) across HTTP/corrupt read failures + race-safe `mergeR2SyncStates` + `try ... finally` checkpoints (reconciling oversized `.txt`-only rows to `none` and clearing stale keys via `clearBookTextCooldowns()` on upload), enforces `copyright !== true`, gates `.txt` delta planning on RDF `pg_formats` while tracking `noReadablePgFormatCount`, prunes copyrighted/withdrawn/superseded multi-extension objects with per-format + distinct-ID accounting (`MIN_ACTIVE_CATALOG_FOR_PRUNE = 50,000`), probes `--rsync-host=auto` `--list-only` feed freshness before delta batches (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`), skips empty Pass 1 manifests, sub-chunks Pass 3 `.epub`/`.html.zip` fallback (`<= MAX_R2_ARCHIVE_BYTES`, `PK` magic-byte verified, gated independently on `unrecoverableTexts` and RDF `pg_formats`) at `RICH_FALLBACK_BATCH_SIZE = 25` with `isOverBudget()` checkpoints, enforces `readVerifiedLocalBatchFile` pre-read `stat.size` checks and exact per-pass `--max-size=` caps (`MAX_R2_COVER_BYTES`, `MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB`, `MAX_R2_ARCHIVE_BYTES`), transfers missing deltas via multi-host shell-free `rsync --files-from` (`--no-motd --progress` `parseRsyncProgressLine` heartbeats + ordered per-book rich stdout status lines) + `DEFAULT_R2_PUT_CONCURRENCY = 8` uploads prioritizing `PRIORITY_HERO_BOOK_IDS` + `download_count DESC`, writes conditional `--purge-tags-file` (`covers`/`book-content`) and `--format-report-out` reconciliation JSON, gates exit status via `shouldFailR2SyncRun`, and logs `Bucket Coverage`, `Readable Catalog`, `Catalog Metadata Cache`, `Active Formats`, escaped `rsync Host Order / Used`, + bounded `Changed Volumes` (`Content (.txt.gz / Rich)`) tables to `$GITHUB_STEP_SUMMARY`. |',
    '| **`scan-r2-content`** | Node.js Read-Only R2 Scanner | [`scripts/scan-r2-content.js`](scripts/scan-r2-content.js), [`scripts/lib/r2-sigv4.js`](scripts/lib/r2-sigv4.js) & [`scripts/lib/cli-progress.js`](scripts/lib/cli-progress.js) | `npm run r2:scan` / Manual `r2-content-scan.yml` | Zero-dependency read-only R2 integrity audit listing `books/<id>.txt.gz` objects via `ListObjectsV2` (or direct `--ids`) using `scripts/lib/r2-sigv4.js`, streaming live TTY/CI discovery & scan heartbeats, immediate `[MATCH]` alerts, and capped inline error logs via `scripts/lib/cli-progress.js` (silenced cleanly under `--json`), gunzipping up to `MAX_R2_BOOK_BYTES` (`15 MB`) in parallel streams (`concurrency=32` default), matching configurable terms (`asiafilm` default) via `indexOf` (`CWE-1333` ReDoS-safe), supporting `0`-Class-B `--dry-run` inventory checks and `--max-minutes` cutoffs, and publishing Markdown-escaped matched book tables (`terms`, `prefix`) to `$GITHUB_STEP_SUMMARY`. |',
    '| **`ingest-translations`** | Node.js Batch & Sync CLI | [`scripts/ingest-translations.js`](scripts/ingest-translations.js) | `npm run translations:sync` / Chained Sunday Step 3 | FRBR relational translation ingestion engine traversing Wikidata `wdt:P629` edition-to-work links with `WIKIDATA_SPARQL_TIMEOUT_MS` (`45,000ms`) socket timeout aborts, bounded exponential retries (`3` attempts), and `Defense 3` fallback (suppressing destructive pruning), portable `Bookarium-Gatekeeper/1.0` headers (`resolveUserAgent`, `resolveSiteOriginFallback`), `clusterAndValidateTranslations` (catalog-authoritative `languages[0]`, `is_original` from `?workLangCode`, omnibus quarantine, author-compatibility filtering), fail-closed retry-hardened `copyright !== true && content_format !== \'none\'` catalog verification (`fetchCatalogBooksForTranslationValidation` / `filterValidCatalogBookIds`), stale copyrighted/none-format row pruning (`<= 500`/run), `--output`-gated SQL seed generation (`WHERE b.copyright = false AND b.content_format <> \'none\'`), retry/bisected `upsertTranslationBatchesWithRetry` live Supabase upserts (`book_translations_pkey`, `idx_book_translations_book_id`), and Markdown-escaped `appendTranslationsStepSummary` (`## 🌐 Relational Translations Sync — Run Report`) `$GITHUB_STEP_SUMMARY` reporting. |',
    '| **`sync-featured-quotes`** | Node.js R2 Quote CLI | [`scripts/sync-featured-quotes.js`](scripts/sync-featured-quotes.js) | `npm run quotes:sync` / Chained Sunday Step 4 | Consumes `quote-diff.json` (`--diff-file`) from Step 1 (or falls back to index scans on standalone runs), enforces strict private R2-only reads (`books/<id>.txt.gz` via `fetchBookTextFromR2` at `0s` external delay with `--source=r2`, rejecting retired `--source=mirrors`/`--mirrors=`/`--delay-range=` flags and recording uncached entries as non-sentinel `r2-miss` skips) to maintain the Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent`) in `public.books.quotes`, excludes `copyright === true`, scans quoted rows via partial index `idx_books_with_quotes_popular`, applies Option-A `1-for-1` out-of-window pruning up to `2,000` (`--max-prune`), gates infra outages via `shouldFailFeaturedQuotesRun`, and logs `Text Source`, `From R2`, `Out-of-Window (Pruned)`, & `🧹 Pruned` rows in `$GITHUB_STEP_SUMMARY`. |',
    '| **`purge-vercel-cache`** | Node.js CI Cache CLI | [`scripts/purge-vercel-cache.js`](scripts/purge-vercel-cache.js) | Chained CI Step (`dry_run != true`) & `cache-purge.yml` | Calls Vercel `POST https://api.vercel.com/v1/edge-cache/invalidate-by-tags?projectIdOrName={projectId}[&teamId={teamId}]` by default for SWR purges (or `dangerously-delete-by-tags` with `--hard-delete`) for `--tags=...` (`catalog,quotes,translations[,covers,book-content,book-og]`, conditional `r2-sync.yml` purges, or selective manual subsets via `cache-purge.yml` with `--target` & `--dry-run`) with bounded retry backoff, `$GITHUB_STEP_SUMMARY` reporting, and clean `exit 0` skip when `VERCEL_API_TOKEN` / `VERCEL_PROJECT_ID` are unset. |',
    '| **`ingest-catalog`** | Node.js Batch CLI | [`scripts/ingest-catalog.js`](scripts/ingest-catalog.js) | `npm run catalog:ingest` / On-Demand | Curated masterworks starter metadata seeding (`supabase/seed_books.sql`) and portable origin/User-Agent resolvers (`resolveSiteOriginFallback`); legacy `--with-content` PG HTTP text scraping deprecated in favor of private Cloudflare R2 + `npm run r2:sync`. |',
    ...dynamicWorkflowRows
  );

  lines.push(
    '',
    '---',
    '',
    '## 🗄️ Database Architecture & Row Level Security (RLS) Policies',
    '',
    `Bookarium uses Supabase PostgreSQL for optional cloud synchronization and dedicated database catalog serving, verified across **${dbCatalog.tables.length} Database Tables** (${dbCatalog.policyCount} RLS policies & ${dbCatalog.checkConstraintCount} payload ceiling CHECK constraints) with strict Row Level Security (Rule 9):`,
    '',
    '| Table Name | Read Access / RLS | Write Authority & Mutating Actors | Runtime Consumers (Stores, Providers & CLI) | Domain Role & Security Description |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const t of dbCatalog.tables) {
    lines.push(`| **\`${t.name}\`** | ${t.rls} | ${t.writeAuth} | ${t.store} | ${t.description} |`);
  }

  lines.push(
    '',
    `### 1. Stored Logic, Triggers & RPC Functions (${dbCatalog.functions.length} Functions / Guards)`,
    '',
    'Programmatically extracted from `CREATE OR REPLACE FUNCTION` and `CREATE TRIGGER` statements in [`supabase/schema.sql`](supabase/schema.sql):',
    '',
    '| Database Function / Trigger | Type | Target Table(s) | Functionality & Security Scope |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const fn of dbCatalog.functions) {
    lines.push(
      `| **\`${fn.name}\`** | ${fn.type} | ${fn.targetTables} | ${fn.description} |`
    );
  }

  lines.push(
    '',
    `### 2. Search, Uniqueness & Foreign-Key Indexes (${dbCatalog.indexes.length} Explicit Indexes)`,
    '',
    'Programmatically extracted from `CREATE [UNIQUE] INDEX IF NOT EXISTS` statements in [`supabase/schema.sql`](supabase/schema.sql):',
    '',
    '| Index Name | Index Type | Target Table | Indexed Expression & Filter | Query & Integrity Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const idx of dbCatalog.indexes) {
    lines.push(
      `| **\`${idx.name}\`** | ${idx.type} | \`${idx.table}\` | ${idx.definition} | ${idx.description} |`
    );
  }

  lines.push(
    '',
    '### 3. Schema DDL, Offline SQL Seeds & Authority Cache Artifacts',
    '',
    '| Artifact File | Classification | File Size | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const s of dbCatalog.seedArtifacts) {
    lines.push(`| [\`${s.file}\`](${s.file}) | ${s.kind} | \`${s.size}\` | ${s.role} |`);
  }

  lines.push(
    '',
    '### 4. Query-to-Index Execution Plan & 78k-Row Anti-Timeout Contracts',
    '',
    'Because `public.books` stores `78,000+` volumes (with `77,500+` rows having `download_count = 0` and bounded `quotes JSONB` spreads across `<= 564` rows) under Supabase PostgREST role limits (`anon`: `3s`, `authenticated`: `8s` `statement_timeout`), every runtime and CLI query adheres to a strict index-alignment contract:',
    '',
    '| Query Caller & Module | PostgREST / SQL Query Shape | Target PostgreSQL Index | Chunk / Limit Bound | Enforced Anti-Timeout Invariants (Forbidden Anti-Patterns) |',
    '| :--- | :--- | :--- | :--- | :--- |',
    `| **Catalog Search & Browse** ([\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) & \`supabase-query-builder.ts\`) | \`SELECT <CATALOG_METADATA_COLUMNS> ... WHERE copyright = false AND content_format <> 'none' ... ORDER BY download_count DESC\` (or \`id ASC/DESC\`), routing pure bookshelf and non-English language facets through adaptive B-Tree/GIN \`public.query_books_by_facet(...)\` (\`SET statement_timeout = '2s'\`, \`v_offset > 2400\` / massive \`> 1200\` / \`'en'\` \`>= 500\` empty-set return, \`>= 3,000\`-row & \`'en'\` native B-Tree fast path w/ zero massive \`COUNT(*) OVER()\` & \`idx_books_readable_download_count\` \`reltuples\` fallback vs. \`+ 0\` GIN sort barrier + \`PGRST202\` fallback) + optional \`textSearch(search_vector)\`, \`overlaps(bookshelves, languages)\`, \`gte/lte(min_author_birth_year, max_author_death_year)\`, \`content_format\` MIME pushdown | \`idx_books_readable_download_count\`, \`idx_books_readable_id\`, \`idx_books_non_txt_format\`, \`idx_books_search_vector\` (GIN), \`idx_books_bookshelves\` (GIN), \`idx_books_languages\` (GIN), \`idx_books_author_death_year\` (partial), \`idx_books_author_birth_year\` (partial), \`books_pkey\` | \`range(from, to)\` (\`<= 100\` rows; short-circuited when \`from >= MAX_CATALOG_OFFSET = ${runtimeSpec.queryLimits.maxCatalogOffset.toLocaleString('en-US').replace(/,/g, '_')}\` / \`MAX_CATALOG_PAGE = ${runtimeSpec.queryLimits.maxCatalogPage}\`) + \`count: "planned"\` (filtered) / \`count: "estimated"\` (unfiltered or \`hasQuotes\`) / count-free \`backfillQuery\` | **Never** select unrequested \`quotes\` in catalog list queries (10-column \`CATALOG_METADATA_COLUMNS\` in \`catalog-mappers.ts\` adds \`content_format\` while omitting \`quotes\` and retired \`formats\`/\`content\`/\`media_type\`; \`quotes\` is only selected via \`CATALOG_WITH_QUOTES_COLUMNS\` when \`hasQuotes=true\`); **never** chain \`.order('id', { ascending: true })\` onto single-column \`idx_books_readable_download_count\`, emit \`count: "estimated"\` on selective multi-filter/backfill scans, or retry \`57014\` statement timeouts (\`HTTP 504\`). |`,
    '| **Single-Book & Batch ID Lookup** ([`src/lib/catalog/supabase-provider.ts`](src/lib/catalog/supabase-provider.ts), `book-hydrator.ts`, [`src/hooks/queries/useBooks.ts`](src/hooks/queries/useBooks.ts)) | `SELECT ... FROM public.books WHERE id = $1` or `.in(\'id\', normalizedIds)` via 7-day Edge-cached `/api/books?ids=...&has_quotes=true&include_restricted_metadata=true` (`useFeaturedQuotes` when `cachedSpreads.length < 3` and book is opened/shuffled) | `books_pkey` (`INTEGER PRIMARY KEY`) | `1` to `100` IDs per query | Direct B-Tree Primary Key lookup (`< 2ms`); cached 7d on Vercel Edge (`s-maxage=604800`, strictly with `include_restricted_metadata=true`); backfills all 16 spreads on demand when the 2-spread pool is cached. |',
    `| **Quote-Enriched Books Discovery** ([\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) & \`supabase-query-builder.ts\` \`fetchQuoteEnrichedPool\` via \`/api/books?pool=quotes\` & [\`src/hooks/queries/useBooks.ts\`](src/hooks/queries/useBooks.ts) \`fetchQuoteEnrichedBooks\`) | Step 1: \`FEATURED_HERO_BOOKS\` + \`LITERARY_QUOTES\` IDs + \`select('id').eq('copyright', false).neq('content_format', 'none').order('download_count', DESC).limit(${runtimeSpec.cli.quotePopularPoolSize})\` + \`order('id', DESC).limit(${runtimeSpec.cli.quoteRecentPoolSize})\`; Step 2: \`selectRotatingQuotePoolCandidateIds\` ${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h window slice -> \`.in('id', selectedCandidateIds).neq('quotes', '[]').order('download_count', DESC).limit(${runtimeSpec.queryLimits.defaultQuotePoolLimit})\` (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`) with native PostgREST 2-spread projection (\`quote0:quotes->0, quote1:quotes->1\`) | \`idx_books_readable_download_count\` + \`books_pkey\` (\`.in('id', selectedCandidateIds)\`) | \`~${runtimeSpec.cli.quotePopularPoolSize + runtimeSpec.cli.quoteRecentPoolSize}\` candidate IDs -> \`limit = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\` default (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`, Edge CDN \`s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge}\`, browser \`max-age=${runtimeSpec.routeCache.booksQuotePool.maxAge}\`, \`~22 KB\` wire transfer) | **Never** execute an unbounded \`.neq('quotes', '[]').order('download_count', DESC)\` without \`.in('id', ...)\` (prevents 78,000-row index walk); 14 weekly 12h batches (\`672\` slots/week) cycle all ${runtimeSpec.cli.quotePopularPoolSize + runtimeSpec.cli.quoteRecentPoolSize} books at \`~44 KB/day\`. |`,
    `| **Featured Quotes Sync Pipeline** ([\`scripts/sync-featured-quotes.js\`](scripts/sync-featured-quotes.js), \`catalog-sync.yml\` Step 4 & \`quotes-sync.yml\`) | Step 1: Consumes \`quote-diff.json\` (\`--diff-file\`) from \`sync-gutenberg-catalog.js\` (or \`ORDER BY download_count DESC LIMIT 1000\` + \`.in('id', PRIORITY_HERO_BOOK_IDS)\` + \`ORDER BY id DESC LIMIT 320\` on standalone manual runs); Step 2: \`fetchAllQuotedBookIds\` across partial index \`idx_books_with_quotes_popular\` (\`1,000\`/page up to \`MAX_PAGES = 20\` / \`20,000\` rows max) + \`resolveBookMetadataByIds\` via \`books_pkey\`; Step 3: \`.in('id', selectedIds)\` for \`quotes\` (reading book texts strictly from private R2 \`books/<id>.txt.gz\` with zero PG mirror scraping) + post-batch \`computeOutOfWindowPrunePlan\` Option-A \`1-for-1\` pruning (\`<= ${runtimeSpec.cli.quoteMaxPrunePerRun.toLocaleString('en-US')}\`/run) | \`books_pkey\` & \`idx_books_with_quotes_popular\` (+ \`idx_books_readable_download_count\` on standalone fallback) | \`1,000\` IDs/page (\`fetchAllQuotedBookIds\`); \`200\` IDs/chunk (\`resolveBookMetadataByIds\` / \`fetchQuotedBookIds\`); \`25\` IDs/chunk (\`pruneOutOfWindowBookQuotes\`, \`50ms\` yield past \`500\` IDs, \`DEFAULT_MAX_PRUNE_PER_RUN = ${runtimeSpec.cli.quoteMaxPrunePerRun}\`) | **Zero full-table scans (\`< 15ms\` per page)**: \`idx_books_with_quotes_popular\` restricts discovery strictly to quoted rows (\`WHERE quotes <> '[]'::jsonb\`), \`quote-diff.json\` eliminates unquoted pool scans on Sunday runs, and unabridged book text is never stored in PostgreSQL. |`,
    `| **Gutenberg Catalog Sync Pipeline** ([\`scripts/sync-gutenberg-catalog.js\`](scripts/sync-gutenberg-catalog.js) & \`catalog-sync.yml\` Step 1) | Step 1: In-RAM diff via \`gutenberg-catalog-cache.json.gz\` (\`--cache-file\`) in \`filterChangedOrNewBooks\` (cold-start fallback: \`.select(CATALOG_DIFF_SELECT_COLUMNS).in('id', batchIds)\`) plus RDF-outage copyright verification (\`reconcileBatchWithoutRdfRights\` checking uncached \`public.books\` copyright flags and deferring brand-new unverified IDs); Step 2: \`upsert(toUpsert, { onConflict: 'id', ignoreDuplicates: false })\` on new/changed rows only via sticky dynamic write chunks (\`[${runtimeSpec.cli.catalogMinWriteChunk}, ${runtimeSpec.cli.catalogMaxWriteChunk}]\`); Step 3: In-RAM withdrawn-book detection via \`cachedBookIds\` in \`reconcileWithdrawnCatalogBooks\` (cold-start fallback: keyset \`select('id').gt('id', lastId).order('id', ASC).limit(1000)\`) | \`books_pkey\` (\`ON CONFLICT (id)\` & cold-start keyset scan) | \`0\` DB reads for unchanged rows when snapshot cached (\`200\` rows/batch on cold start); sticky dynamic write chunks (\`100 -> 50 -> 25\` on \`57014\`); \`${runtimeSpec.cli.catalogMinActiveForPrune.toLocaleString('en-US')}\` min-catalog & \`${runtimeSpec.cli.catalogMaxWithdrawnPrune}\` max-prune circuit breakers | **Zero read egress on unchanged rows, zero \`quotes\` overwrite, zero RDF-outage copyright downgrade & zero GIN dirtying on \`download_count\` updates**: \`gutenberg-catalog-cache.json.gz\` (\`catalog-cache\` GitHub Release) diffs 78,000+ books in RAM (~39 MB/week egress saved) and writes \`quote-diff.json\`. |`,
    '| **FRBR Translations Sync & Lookup** ([`scripts/ingest-translations.js`](scripts/ingest-translations.js), `/api/books/translations`) | `SELECT ... FROM public.book_translations WHERE book_id = $1` -> `WHERE work_id = $2`; write path pre-filters via `.select(\'id, copyright\').in(\'id\', chunk)` and bisects timed-out/FK batches via `upsertTranslationBatchesWithRetry` | `idx_book_translations_book_id`, `book_translations_pkey (work_id, book_id)`, `books_pkey` | `500` IDs/FK pre-check; `250` rows/upsert batch (bisecting transient errors down to `25`, non-transient to `1`) | 2-hop indexed B-Tree join resolves all multilingual editions of a work in `< 5ms` with zero full-table scans, while retry/bisected FK-checked batches survive empty DBs and transient timeouts cleanly. |',
    '| **7-Store Scholar Cloud Outbox Sync** ([`src/lib/sync-utils.ts`](src/lib/sync-utils.ts), `sync-primitives.ts`, `bookshelf-outbox.ts`, `bookshelf-shelf-crud.ts`, `bookshelf-cloud-sync.ts`, `reader-cloud-sync.ts`, `annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`, `fellowship-cloud-sync.ts`, `auth-profile-sync.ts`, `preferences-sync.ts`) | Pre-sign-out 7-store `flushAllPendingWritesBeforeSignOut` + pre-sync active JWT session check (`verifyActiveCloudSession`) + user-scoped `.eq(\'user_id\', user.id)` / `.or(\'requester_id.eq...,recipient_id.eq...\')` with per-user in-flight Promise coalescing (`coalesceInFlightByUser`), batched `public.books` cold-device hydration (`fetchCatalogBooksByIds` in `book-hydrator.ts`), & batched multi-book `reading_progress` upsert (`upsertReadingProgressBatch`) | `profiles_pkey` / `unique_profile_username_lower`, `bookshelves_pkey` / `unique_user_default_bookshelf` / `unique_user_shelf_name`, `PRIMARY KEY (bookshelf_id, book_id)` / `idx_bookshelf_items_user_id`, `PRIMARY KEY (user_id, book_id)` (`user_favorites`, `reading_progress`, `user_book_curation`), `PRIMARY KEY (user_id)` (`user_reading_habits`), `idx_user_annotations_user_book`, `idx_user_annotations_book_user`, `unique_user_accolade`, `UNIQUE(requester_id, recipient_id)` / `idx_reader_circles_recipient` / `unique_reader_circles_pair`, `UNIQUE(book_id, host_id, fellow_id)` / `idx_symposium_sessions_host` / `idx_symposium_sessions_fellow` / `unique_symposium_sessions_pair` | Per-user rows (`2,000ms` debounce on single-book `reading_progress`; `500ms` / `0ms` immediate on `profiles.preferences`; batched upsert on multi-book offline sync) | Every `WHERE user_id = (select auth.uid())` RLS policy is backed by a natural composite PK or dedicated B-Tree index on `user_id` / participant ID, Symposium marginalia scans use `(book_id, user_id)`, and undirected pair unique indexes block symmetric invite duplicates. |'
  );

  switchBucket('configsAndTypes');
  lines.push(
    '## 📚 Configuration, Anthologies & Design Token Catalog',
    '',
    `Programmatically extracted from **${configs.length} Configuration Modules** in \`src/config/\` using Babel AST:`,
    '',
    '| Configuration Module | Source File | Exported Constants & Fixtures | Exported Pure Functions | Canonical Interfaces / Types |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const c of configs) {
    const constsStr = c.constants.length > 0 ? c.constants.map((cn) => `\`${cn}\``).join(', ') : '_None_';
    const fnsStr = c.functions.length > 0 ? c.functions.map((fn) => `\`${fn}\``).join(', ') : '_None_';
    const typesStr = c.types.length > 0 ? c.types.map((tp) => `\`${tp}\``).join(', ') : '_None_';
    lines.push(`| **\`${c.name}\`** | [\`${c.file}\`](${c.file}) | ${constsStr} | ${fnsStr} | ${typesStr} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 📐 Domain Type Contracts & Data Models',
    '',
    `Programmatically extracted from **${typeDefs.length} TypeScript Type Modules** in \`src/types/\` using Babel AST:`,
    '',
    '| Type Definition Module | Source File | Exported Interfaces | Exported Type Aliases |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const t of typeDefs) {
    const ifacesStr = t.interfaces.length > 0 ? t.interfaces.map((i) => `\`${i}\``).join(', ') : '_None_';
    const aliasesStr = t.typeAliases.length > 0 ? t.typeAliases.map((a) => `\`${a}\``).join(', ') : '_None_';
    lines.push(`| **\`${t.name}\`** | [\`${t.file}\`](${t.file}) | ${ifacesStr} | ${aliasesStr} |`);
  }

  switchBucket('workersAndProxy');
  lines.push(
    '## ⚙️ Background Web Worker, Offline PWA & Static Asset Pipeline (`src/workers/` & `public/`)',
    '',
    '### 1. Off-Thread Compute & Service Worker Runtime',
    '',
    '| Worker Module | Source File | Architectural Responsibility |',
    '| :--- | :--- | :--- |'
  );

  for (const w of workers) {
    lines.push(`| **\`${w.name}\`** | [\`${w.file}\`](${w.file}) | ${w.role} |`);
  }

  lines.push(
    '',
    `### 2. Static & PWA Multi-Resolution Asset Inventory (\`public/\` — ${publicAssets.length} Assets)`,
    '',
    '| Asset File | Format | Size | Architectural Role & Platform Target |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const asset of publicAssets) {
    lines.push(`| [\`${asset.file}\`](${asset.file}) | \`${asset.format}\` | \`${asset.size}\` | ${asset.role} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🌐 Root Edge Reverse Proxy & Geographic Layer',
    '',
    '| Module | Source File | Responsibilities & Security Directives |',
    '| :--- | :--- | :--- |',
    '| **`proxy`** | [`src/proxy.ts`](src/proxy.ts) & [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts) | Next.js 16 Edge proxy excluding stateless CDN/API routes (`/covers/*`, `/og/*`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`), `/.well-known/*`, and all 11 read-only `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) via `config.matcher`, fast-rejecting scanner & missing root metadata probes (`isScannerProbePathname`) with cacheable `404` (`s-maxage=86400`) and all `25` disallowed scraper bots (`isDisallowedScraperBotUserAgent`) with non-cacheable `403` (`private, no-store, max-age=0`), serving scoped RFC 9110 `Accept: text/markdown` responses via `src/lib/markdown-negotiation.ts` strictly on `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app `404` paths (`404 no-store`, `Vary: Accept`) while appending `Accept` to `Vary` on `/` HTML responses (never `(public)` ISR hubs), scrubbing untrusted incoming internal/CSP headers (`x-nonce`, `content-security-policy*`, `x-bookarium-share-token`, `x-bookarium-country`), stamping per-request 128-bit cryptographic CSP nonces (`generateCspNonce` + `buildContentSecurityPolicy` w/ `!isDev && isHttps` HTTPS upgrades) strictly on matched `(app)` HTML document routes (`shouldAttachDocumentCspNonce`) plus `/auth/verify` `no-store` / `Referrer-Policy: origin` defense (while `/covers/[file]` and `/api/books/content` enforce `guardContentAssetRequest` directly in-route without proxy overhead), resolving client IP country (`x-vercel-ip-country` or opt-in `TRUST_CLOUDFLARE_HEADERS`-gated `cf-ipcountry`), forwarding `x-bookarium-country` strictly on matched HTML routes and writing `bookarium-geo-country` conditionally only on non-prefetch, non-crawler, non-callback HTML requests when changed, delegating SSR refreshes to `updateSession` with local JWT `expires_at`/`exp` (`90s` margin) fast-path & single-call `getSession()` rotation (skipping `/auth/*`, prefetches, `x-bookarium-sw-precache: 1`, and all `rsc: 1` navigations including `/account` while forwarding Edge-safe `sanitizeForwardedUserAgent` from `src/lib/supabase/client.ts` and stamping `bookarium-client-ip-sync` on rotated auth cookies), forwarding validated `?s=<token>` share parameters via `x-bookarium-share-token`, and handling development query override (`?country=XX`, ignored on page routes in production) alongside `next.config.ts` OWASP security headers. |',
    '',
  );

  switchBucket('seoAndMetadata');
  lines.push(
    '---',
    '',
    '## 🔍 Technical SEO, Crawler Discovery & Structured Metadata Architecture',
    '',
    '### 1. Technical SEO Crawler Routing and Structured Metadata Architecture (Diagram 16)',
    '',
    ...diagrams.diagram16,
    '',
    '### 2. Surface-by-Surface Indexing, Structured Data & Asset Policy Matrix',
    '',
    '| Surface / Route | Source File(s) | Indexing & Robots Rule | Canonical Image & Edge Cache | JSON-LD Structured Data |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **Home Catalog (`/` & Views)** | [`src/app/(app)/layout.tsx`](<src/app/(app)/layout.tsx>), [`src/app/(app)/page.tsx`](<src/app/(app)/page.tsx>), [`src/components/presentation/HomeClient.tsx`](src/components/presentation/HomeClient.tsx), [`src/lib/catalog/seo-hub-data.ts`](src/lib/catalog/seo-hub-data.ts), [`src/lib/markdown-negotiation.ts`](src/lib/markdown-negotiation.ts) | `index, follow` (`force-dynamic` geo/theme SSR; `24h` `unstable_cache` initial catalog cards bypassing DB on `rsc=1`; zero PG preconnect; scoped `Accept: text/markdown` negotiation on `/` `200 s-maxage=86400` & unknown `404 no-store`, `Vary: Accept` on `/` HTML) | `/og/site.png` (`summary_large_image`) | `Organization` (`sameAs`, `contactPoint`), `WebSite` (`SearchAction`) & `WebApplication` (`isAccessibleForFree`) |',
    '| **Discovery Hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/[code]`)** | [`src/app/(public)/layout.tsx`](<src/app/(public)/layout.tsx>), [`src/app/(public)/genres/page.tsx`](<src/app/(public)/genres/page.tsx>), [`src/app/(public)/genres/[slug]/page.tsx`](<src/app/(public)/genres/[slug]/page.tsx>), [`src/app/(public)/collections/page.tsx`](<src/app/(public)/collections/page.tsx>), [`src/app/(public)/collections/[slug]/page.tsx`](<src/app/(public)/collections/[slug]/page.tsx>), [`src/app/(public)/authors/page.tsx`](<src/app/(public)/authors/page.tsx>), [`src/app/(public)/authors/[slug]/page.tsx`](<src/app/(public)/authors/[slug]/page.tsx>), [`src/app/(public)/eras/page.tsx`](<src/app/(public)/eras/page.tsx>), [`src/app/(public)/eras/[slug]/page.tsx`](<src/app/(public)/eras/[slug]/page.tsx>), [`src/app/(public)/popular/page.tsx`](<src/app/(public)/popular/page.tsx>), [`src/app/(public)/languages/[code]/page.tsx`](<src/app/(public)/languages/[code]/page.tsx>), [`src/lib/seo-hubs.ts`](src/lib/seo-hubs.ts), [`src/lib/catalog/seo-hub-data.ts`](src/lib/catalog/seo-hub-data.ts) | `index, follow`; 7d Edge ISR (`revalidate = 604800`, zero proxy hits, path-scoped CSP); HTTP `404` `notFound()` on invalid slugs/codes/pages (`> MAX_HUB_PAGE = 2`); Edge `308` `/page/1` redirects in `next.config.ts` | `/og/site.png` (`summary_large_image`) + `/covers/<id>.jpg`; `7d` ISR + `unstable_cache` | `CollectionPage`, `ItemList` (+ author `Person`) & `BreadcrumbList` |',
    '| **Focus Reader (`/read/[id]`)** | [`src/app/(app)/read/[id]/layout.tsx`](<src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/read/[id]/page.tsx`](<src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<src/app/(app)/read/[id]/reader-layout-utils.ts>) | `index, follow`; HTTP `404` `notFound()` on invalid/missing IDs; `noindex` on US-restricted / `content_format === \'none\'` / fallback missing; single `h1`, `hreflang` + collapsible `"About This Edition"` links | `/covers/<id>.jpg` (`twitter.card: summary`) or `/og/site.png` (`summary_large_image`) default; `/og/books/<id>.png?s=...` strictly on share tokens; `24h` `unstable_cache` + isolate taxonomy LRU | `Book` (`MediaObject` encoding, `inLanguage`, `ReadAction`, `ImageObject`, `Person.url` + lifespans) & 3-tier `BreadcrumbList` (suppressed when `noindex`) |',
    '| **Scholar Profile (`/u/[username]`)** | [`src/app/(app)/u/[username]/layout.tsx`](<src/app/(app)/u/[username]/layout.tsx>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<src/app/(app)/u/[username]/profile-layout-utils.ts>) | Canonical `/u/<username>` when `is_public`; uniform `noindex, nofollow` anti-enumeration fallback | `/api/profiles/card` (`max-age=300, s-maxage=300` `5m` public & valid-syntax neutral, tagged `scholar-card,scholar-card:<handle>` / `24h` untagged invalid handles; `15s` `serverProfileCache` + per-handle `5m` Data Cache + surgical `POST /api/profiles/revalidate`; social unfurlers only — blocked by `/api/*` for Googlebot) | `ProfilePage` & `Person` (`bio_book_id` attribution when set) |',
    '| **About, Contact, Privacy, Terms & Copyright Info** | [`src/app/(public)/about/layout.tsx`](<src/app/(public)/about/layout.tsx>), [`src/app/(public)/contact/layout.tsx`](<src/app/(public)/contact/layout.tsx>), [`src/app/(public)/privacy/layout.tsx`](<src/app/(public)/privacy/layout.tsx>), [`src/app/(public)/terms/layout.tsx`](<src/app/(public)/terms/layout.tsx>), [`src/app/(public)/copyright/layout.tsx`](<src/app/(public)/copyright/layout.tsx>), [`public/llms.txt`](public/llms.txt) | `index, follow` (inherited), listed in `sitemap.xml` (`0.5`; `/llms.txt` excluded from `sitemap.xml` and allowed in `robots.ts`), build-time static (`revalidate = false`), path-scoped `(public)` CSP; `/llms.txt` served static (`1h` browser / `24h` CDN Edge guide) | `/og/site.png` (`summary_large_image` OpenGraph & Twitter) | Inherits root `WebApplication` & `Organization` (`sameAs`, `contactPoint`) |',
    '| **Account & Protected Auth Portals** | [`src/app/(app)/account/layout.tsx`](<src/app/(app)/account/layout.tsx>), [`src/app/(app)/auth/confirm-deletion/layout.tsx`](<src/app/(app)/auth/confirm-deletion/layout.tsx>), [`src/app/(app)/auth/verify/layout.tsx`](<src/app/(app)/auth/verify/layout.tsx>) | Explicit `robots: { index: false, follow: false }` & `robots.ts` `disallow` | None (`Noindex` private hubs) | None |',
    '| **Book Cover Proxy (`/covers/[file]`)** | [`src/app/covers/[file]/route.ts`](src/app/covers/[file]/route.ts) | Explicitly `allow`ed in `robots.ts`; browser `document`/`cross-site` hotlinks blocked (`403 no-store`) | Private R2 `covers/<id>.jpg` (`30d` CDN cache, `Vercel-Cache-Tag: covers`; excluded from `sw.js`) | Referenced via `Book.image` / `thumbnailUrl` |',
    '| **OpenGraph Cards (`/og/books/[file]` & `/og/site.png`)** | [`src/app/og/books/[file]/route.ts`](src/app/og/books/[file]/route.ts), [`public/og/site.png`](public/og/site.png) | `/og/site.png` allowed for `*` (JSON-LD & coverless default); `/og/books/` restricted to explicit social-unfurler allowlist in `robots.ts` (`?s=` shares only); `HTTP 451` / `503` book jurisdiction gate | Static `1200×630` Edge PNG (`/og/site.png`, `7d` `s-maxage`) & stateless `next/og` book PNG (`/og/books/[file]`, `24h` `s-maxage`, `CORP: cross-origin`, `Life+100` `Vary: Accept-Encoding`; excluded from `sw.js`) | Fallback `Book.image` (`/og/site.png`) & `?s=` Reading Card previews |',
    `| **Robots & Dynamic Sitemap** | [\`src/app/robots.ts\`](src/app/robots.ts), [\`src/app/sitemap.ts\`](src/app/sitemap.ts), [\`public/llms.txt\`](public/llms.txt) | Allows Search/AI-Search crawlers (\`/compendium\`, \`/genres/\`, \`/collections/\`, \`/authors/\`, \`/eras/\`, \`/popular\`, \`/languages/\`, \`/about\`, \`/contact\`, \`/privacy\`, \`/terms\`, \`/copyright\`, \`/llms.txt\`, \`/og/site.png\`); reserves \`/og/books/\` for social unfurlers; blocks \`/api/*\`, \`/auth/*\`, \`/account\`, personal views, \`/*?*s=*\`, \`/compendium\` query params (\`author\`, \`collection\`, \`tab\`, \`book\`), filter/ID/country params, & \`/\` for \`25\` bulk AI-training/SEO scrapers (plus \`Amzn-SearchBot\` \`/covers/\` disallow) | \`/sitemap.xml\`: \`7d\` ISR + \`unstable_cache\` (\`v3\`, \`tags: ['sitemap', 'catalog']\`), featured classics (\`0.9\`), \`/compendium\` (\`0.85\`), Discovery Hubs (\`genres\`, \`collections >= 15 books\`, top \`150\` \`authors\`, \`eras\`, \`popular\`, \`languages\`), \`/about\`/\`/contact\`/\`/privacy\`/\`/terms\`/\`/copyright\` (\`0.5\`), & Top \`${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')}\` US PD (\`0.8\`, real \`updated_at\`) | XML Sitemap Index feed |`,
    '',
    '### 3. Catalog Search, Adaptive Facet RPC & Compendium Atlas Architecture (Diagram 18)',
    '',
    ...diagrams.diagram18,
    '',
    '### 4. Multi-Jurisdictional Copyright Engine & Dynamic Vary Collapsing (Diagram 19)',
    '',
    ...diagrams.diagram19,
    '',
  );

  switchBucket('workspaceConfig');
  lines.push(
    '## 🔧 Workspace Configuration, Styling, Deployment & Governance Matrix',
    '',
    `Root build, compiler, styling, deployment, static analysis, and multi-agent governance manifests verified across **${workspaceConfigs.length} Workspace Configuration Files**:`,
    '',
    '| Configuration / Manifest | Source File | Subsystem / Layer | Architectural & Governance Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const wc of workspaceConfigs) {
    lines.push(`| **\`${wc.name}\`** | [\`${wc.file}\`](${wc.file}) | ${wc.layer} | ${wc.responsibility} |`);
  }

  switchBucket('testingRepoAst');
  lines.push(
    '## 🧪 Hermetic Testing, MSW v3 Network Isolation & Coverage Architecture',
    '',
    `Bookarium enforces a 4-tier hermetic testing and security verification architecture across **${testHarness.totalSuites} Test Suites** (\`${testHarness.srcSuiteCount}\` co-located \`src/**/*.test.{ts,tsx}\` suites + \`${testHarness.scriptSuites.length}\` CLI pipeline suites in \`scripts/\`) with zero external network calls:`,
    '',
    '### 1. Hermetic Testing, MSW v3 Interception, SAST/OWASP & V8 Coverage Pipeline (Diagram 9)',
    '',
    ...diagrams.diagram9,
    '',
    '### 2. Test Harness & Interception Primitives Matrix',
    '',
    '| Test Harness Module | Source File | Testing Layer | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const tm of testHarness.harnessModules) {
    lines.push(`| **\`${tm.name}\`** | [\`${tm.file}\`](${tm.file}) | ${tm.layer} | ${tm.role} |`);
  }


  for (const scriptSuite of testHarness.scriptSuites) {
    const baseName = path.basename(scriptSuite);
    const { layer: scriptSuiteLayer, role: scriptSuiteRole } = deriveScriptSuiteMeta(scriptSuite);
    lines.push(
      `| **\`${baseName}\`** | [\`${scriptSuite}\`](${scriptSuite}) | ${scriptSuiteLayer} | ${scriptSuiteRole} |`
    );
  }

  lines.push(
    '',
    `### 3. Architectural Layer Test Suite Distribution (${testHarness.totalSuites} Suites)`,
    '',
    '| Architectural Layer | Target File Scope | Co-Located Suites | Verified Assertions | Hermetic & Security Testing Strategy |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  if (Array.isArray(testHarness.layerBreakdown)) {
    for (const lb of testHarness.layerBreakdown) {
      lines.push(
        `| **${lb.layer}** | ${lb.scope} | \`${lb.suites}\` | \`${lb.tests}\` | ${lb.strategy} |`
      );
    }
  }

  lines.push(
    '',
    '---',
    '',
    '## 🗂️ Repository Directory & Living Documentation Topology Map',
    '',
    '### 1. Structural Directory Map',
    '',
    '| Workspace Path | Architectural Layer & Contents |',
    '| :--- | :--- |'
  );

  for (const dir of repoTopology.directories) {
    lines.push(`| **\`${dir.path}\`** | ${dir.role} |`);
  }

  lines.push(
    '',
    '### 2. Living Documentation & Governance Artifacts Catalog',
    '',
    '| Document / Artifact | Maintenance Mode | Generator / Verification Script | Scope & Architectural Purpose |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const doc of repoTopology.livingDocs) {
    const primaryLink = doc.file.includes(' ')
      ? doc.file
          .split(' & ')
          .map((f) => `[\`${f.trim()}\`](${f.trim()})`)
          .join(' & ')
      : `[\`${doc.file}\`](${doc.file})`;
    lines.push(`| **${primaryLink}** | ${doc.mode} | ${doc.generator} | ${doc.role} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🔗 AST Module Interconnection & Topology Matrix',
    '',
    'Every source file is analyzed for upstream imports, downstream consumers, Babel AST parse integrity (`getAstParseErrors`), static circular dependencies (`hasCycles`), enforced architectural layer boundaries (`detectLayerViolations`: `src/components/ui/**` isolated from `stores/`, `app/`, and feature component folders; `src/lib/**` isolated from `components/`, `hooks/`, and `app/`, with `import type` exempted), runtime cross-boundary callers, and its co-located Vitest suite to guarantee zero broken, circular, boundary-violating, orphaned, or untested code:',
    '',
    '### 1. Client & SSR ↔ Internal API Route Callers (AST-Extracted)',
    '',
    '| Endpoint Route | Route Handler | AST-Verified Client / SSR Callers |',
    '| :--- | :--- | :--- |',
  );

  const routeFileByPath = new Map(routes.map((rt) => [rt.path, rt.file]));
  for (const apiItem of crossBoundary.apiRouteCallers) {
    const handlerFile = routeFileByPath.get(apiItem.route);
    const handlerCell = handlerFile ? `[\`${handlerFile}\`](${handlerFile})` : '_Handler_';
    const callersCell = apiItem.callers.map((c) => `[\`${c}\`](${c})`).join(', ');
    lines.push(`| **\`${apiItem.route}\`** | ${handlerCell} | ${callersCell} |`);
  }

  lines.push(
    '',
    '### 2. Supabase PostgreSQL Tables & RPC Caller Topology (AST-Extracted)',
    '',
    '| Database Entity / RPC | Kind | AST-Verified `src/` & `scripts/**/*.js` Callers |',
    '| :--- | :--- | :--- |'
  );

  for (const tp of crossBoundary.dbTouchpoints) {
    const callersCell = tp.callers.map((c) => `[\`${c}\`](${c})`).join(', ');
    lines.push(`| **\`${tp.table}\`** | PostgreSQL Table | ${callersCell} |`);
  }
  for (const rpc of crossBoundary.rpcCallers) {
    const callersCell = rpc.callers.map((c) => `[\`${c}\`](${c})`).join(', ');
    lines.push(`| **\`${rpc.rpc}\`** | \`SECURITY DEFINER\` RPC | ${callersCell} |`);
  }

  lines.push(
    '',
    '### 3. Cross-Layer Storage Keys, Caches & SSR Cookies (AST-Extracted)',
    '',
    '| Storage Key / Cookie / DB | Zustand Persist Store | AST-Verified Writers | AST-Verified Readers |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const st of crossBoundary.storageKeyBindings) {
    const persistCell =
      st.persistedBy.length > 0
        ? st.persistedBy.map((f) => `[\`${f}\`](${f})`).join(', ')
        : '_None_';
    const fallbackIoLabel =
      st.persistedBy.length > 0 ? '_Managed by Persist Middleware_' : '_None_';
    const writersCell =
      st.writers.length > 0 ? st.writers.map((f) => `[\`${f}\`](${f})`).join(', ') : fallbackIoLabel;
    const readersCell =
      st.readers.length > 0 ? st.readers.map((f) => `[\`${f}\`](${f})`).join(', ') : fallbackIoLabel;
    lines.push(`| **\`${st.key}\`** | ${persistCell} | ${writersCell} | ${readersCell} |`);
  }

  lines.push(
    '',
    '### 4. CLI, AST & Security Script Dependency Matrix (`scripts/`)',
    '',
    '| Script Module | Internal `scripts/` Requires | Downstream Script Consumers | DB Tables (`.from()`) |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const sNode of scriptsGraph.nodes) {
    const sLabel = sNode.file.replace(/^scripts\//, '');
    const reqCell =
      sNode.requires.length > 0
        ? sNode.requires.map((r) => `[\`${r.replace(/^scripts\//, '')}\`](${r})`).join(', ')
        : '_Standalone_';
    const consCell =
      sNode.consumedBy.length > 0
        ? sNode.consumedBy.map((c) => `[\`${c.replace(/^scripts\//, '')}\`](${c})`).join(', ')
        : '_CLI / Workflow Entrypoint_';
    const dbCell =
      sNode.dbTables.length > 0 ? sNode.dbTables.map((t) => `\`${t}\``).join(', ') : '_None_';
    lines.push(`| [\`${sLabel}\`](${sNode.file}) | ${reqCell} | ${consCell} | ${dbCell} |`);
  }

  lines.push(
    '',
    '### 5. Source Module AST Topology Matrix (`src/`)',
    '',
    '| Module / Component | Upstream Dependencies (`_(type)_` = type-only) | Downstream Consumers (`_(type)_` = type-only) | Co-Located Test Suite | Role & Responsibilities |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  const sortedFiles = Array.from(graph.keys()).sort();
  const ambiguousBasenames = new Set(['page.tsx', 'layout.tsx', 'route.ts', 'index.ts']);
  const testSuiteSet = new Set(testHarness.testSuites || []);

  const formatModuleLabel = (fileRel) => {
    const base = path.basename(fileRel);
    if (ambiguousBasenames.has(base)) {
      return fileRel.replace(/^src\//, '');
    }
    return base;
  };

  const resolveCoLocatedTestLink = (fileRel) => {
    const baseNoExt = fileRel.replace(/\.(ts|tsx|js|jsx)$/, '');
    const candidates = [
      `${baseNoExt}.test.ts`,
      `${baseNoExt}.test.tsx`,
      `${baseNoExt}.security.test.ts`,
      `${baseNoExt}.security.test.tsx`,
    ];
    const matchedLinks = [];
    for (const cand of candidates) {
      if (testSuiteSet.has(cand)) {
        const label = ambiguousBasenames.has(path.basename(fileRel))
          ? cand.replace(/^src\//, '')
          : path.basename(cand);
        matchedLinks.push(`[\`${label}\`](${cand})`);
      }
    }
    if (matchedLinks.length > 0) {
      return matchedLinks.join(', ');
    }
    if (
      fileRel.startsWith('src/types/') ||
      fileRel === 'src/lib/gutenberg/index.ts' ||
      fileRel === 'src/lib/gutenberg/types.ts'
    ) {
      return '_Type Contract / Barrel_';
    }
    return '_Tested via Parent Suite_';
  };

  const classifyModuleRole = (fileRel) => {
    if (fileRel.endsWith('/route.ts') || fileRel.endsWith('/route.js')) return 'Server Route Handler';
    if (fileRel.endsWith('/page.tsx')) return 'App Router Page';
    if (fileRel.endsWith('/layout.tsx')) return 'App Router Layout';
    if (/src\/app\/(?:\([^)]+\)\/)?loading\.tsx$/.test(fileRel)) return 'App Streaming / Delayed Loader';
    if (/src\/app\/(?:\([^)]+\)\/)?(error|global-error|not-found|global-not-found)\.tsx$/.test(fileRel)) return 'App Error / 404 Boundary';
    if (/src\/app\/(manifest|robots|sitemap)\.ts$/.test(fileRel)) return 'App Metadata Route';
    if (fileRel === 'src/app/providers.tsx') return 'Root Client Provider';
    if (fileRel.startsWith('src/app/')) return 'Server Route Utility';
    if (fileRel.startsWith('src/components/presentation/bookshelf/') || fileRel.startsWith('src/components/bookshelf/')) return 'Bookshelf Presentation Component';
    if (fileRel.startsWith('src/components/presentation/')) return 'Presentation Component';
    if (fileRel.startsWith('src/components/reader/')) return 'Focus Reader Component';
    if (fileRel.startsWith('src/components/account/')) return 'Account Hub Component';
    if (fileRel.startsWith('src/components/accolades/')) return 'Accolades & Bookplate Component';
    if (fileRel.startsWith('src/components/auth/')) return 'Authentication Component';
    if (fileRel.startsWith('src/components/compendium/')) return 'Compendium Reference Atlas Component';
    if (fileRel.startsWith('src/components/profile/')) return 'Scholar Sanctuary Component';
    if (fileRel.startsWith('src/components/pwa/')) return 'PWA Lifecycle Component';
    if (fileRel.startsWith('src/components/share/')) return 'Social Share Component';
    if (fileRel.startsWith('src/components/symposium/')) return 'Literary Symposium Component';
    if (fileRel.startsWith('src/components/layout/')) return 'Layout Component';
    if (fileRel.startsWith('src/components/motion/')) return 'Motion & Transition Primitive';
    if (fileRel.startsWith('src/components/ui/')) return 'UI Primitive';
    if (fileRel.startsWith('src/hooks/queries/')) return 'TanStack Query Hook';
    if (fileRel.startsWith('src/hooks/reader/')) return 'Reader Subsystem Hook';
    if (fileRel.startsWith('src/hooks/')) return 'Custom React Hook';
    if (fileRel.startsWith('src/stores/')) return 'Zustand State Store';
    if (fileRel.startsWith('src/lib/adapters/')) return 'Domain Schema Adapter';
    if (fileRel.startsWith('src/lib/epub/')) return 'EPUB & Rich Archive Engine';
    if (fileRel.startsWith('src/lib/gutenberg/')) return 'Gutenberg AST Engine';
    if (fileRel.startsWith('src/lib/catalog/')) return 'Catalog Provider Seam';
    if (fileRel.startsWith('src/lib/supabase/')) return 'Supabase SSR / Client Adapter';
    if (fileRel.startsWith('src/lib/')) return 'Domain Engine / Utility';
    if (fileRel.startsWith('src/config/')) return 'Configuration & Fixtures';
    if (fileRel.startsWith('src/types/')) return 'Domain Type Contract';
    if (fileRel.startsWith('src/workers/')) return 'Background Web Worker';
    if (fileRel === 'src/proxy.ts') return 'Edge Reverse Proxy';
    if (fileRel === 'src/instrumentation.ts') return 'Server Instrumentation Hook';
    return 'Production Module';
  };

  const srcFileSet = new Set(graph.keys());
  for (const file of sortedFiles) {
    const data = graph.get(file);
    const label = formatModuleLabel(file);
    const typeOnlyResolvedSet = new Set(data.typeOnlyImports || []);
    const uniqueImportsMap = new Map();
    for (const rawImp of data.imports) {
      const display = rawImp.replace(/^@\//, '');
      const resolved = resolveImportPath(rawImp, file, srcFileSet);
      const isTypeOnly = Boolean(resolved && typeOnlyResolvedSet.has(resolved));
      if (!uniqueImportsMap.has(display)) {
        uniqueImportsMap.set(display, isTypeOnly);
      } else if (!isTypeOnly) {
        uniqueImportsMap.set(display, false);
      }
    }
    const importsStr =
      uniqueImportsMap.size > 0
        ? Array.from(uniqueImportsMap.entries())
            .map(([disp, isTypeOnly]) => (isTypeOnly ? `\`${disp}\` _(type)_` : `\`${disp}\``))
            .join(', ')
        : '_Root Primitive_';

    const typeOnlyConsumerSet = new Set(data.typeOnlyConsumedBy || []);
    const uniqueConsumersMap = new Map();
    for (const consumerRel of data.consumedBy) {
      const cLabel = formatModuleLabel(consumerRel);
      const isTypeOnly = typeOnlyConsumerSet.has(consumerRel);
      if (!uniqueConsumersMap.has(cLabel)) {
        uniqueConsumersMap.set(cLabel, isTypeOnly);
      } else if (!isTypeOnly) {
        uniqueConsumersMap.set(cLabel, false);
      }
    }
    const consumersStr =
      uniqueConsumersMap.size > 0
        ? Array.from(uniqueConsumersMap.entries())
            .map(([cLabel, isTypeOnly]) =>
              isTypeOnly ? `\`${cLabel}\` _(type)_` : `\`${cLabel}\``
            )
            .join(', ')
        : file.includes('page.tsx') || file.includes('route.ts') || file.includes('layout.tsx')
          ? '_App Route Entry_'
          : '_Direct Root Consumer_';

    const coLocatedTestLink = resolveCoLocatedTestLink(file);
    const roleTitle = classifyModuleRole(file);

    lines.push(
      `| [\`${label}\`](${file}) | ${importsStr} | ${consumersStr} | ${coLocatedTestLink} | ${roleTitle} |`
    );
  }

  for (const harnessNode of harnessAstDeps) {
    const hLabel = harnessNode.file.replace(/^src\//, '');
    const hImports = Array.from(new Set(harnessNode.imports.map((i) => i.replace('@/', ''))));
    const hImportsStr =
      hImports.length > 0 ? hImports.map((i) => `\`${i}\``).join(', ') : '_Root MSW Fixtures_';
    const hConsumers = Array.from(new Set(harnessNode.consumedBy.map((c) => formatModuleLabel(c))));
    const hConsumersStr =
      harnessNode.file === 'src/test/setup.ts'
        ? `_JSDOM Vitest Bootstrap (\`vitest.config.mts\` · \`${testHarness.jsdomSuites}\` suites)_`
        : harnessNode.file === 'src/test/setup-node.ts'
          ? `_Pure-Node Vitest Bootstrap (\`vitest.config.mts\` · \`${testHarness.nodeSuites}\` suites)_`
          : harnessNode.file === 'src/test/factories.ts'
            ? '_Shared Across Vitest Suites (`src/test/factories.ts`)_'
            : hConsumers.length > 0
              ? hConsumers.map((c) => `\`${c}\``).join(', ')
              : '_Test Suite Bootstrap_';
    const hTestLink =
      harnessNode.file === 'src/mocks/handlers.ts'
        ? resolveCoLocatedTestLink(harnessNode.file)
        : harnessNode.file === 'src/mocks/server.ts' && testSuiteSet.has('src/mocks/handlers.test.ts')
          ? '[`handlers.test.ts`](src/mocks/handlers.test.ts)'
          : harnessNode.file === 'src/test/setup-node.ts'
            ? `_Bootstraps ${testHarness.nodeSuites} Pure-Node Suites_`
            : harnessNode.file === 'src/test/factories.ts'
              ? '_Shared Fixture Factories_'
              : `_Bootstraps ${testHarness.jsdomSuites} JSDOM Suites_`;
    const hRoleTitle =
      harnessNode.file === 'src/mocks/handlers.ts'
        ? 'MSW v3 Mock Handlers & Fixtures'
        : harnessNode.file === 'src/mocks/server.ts'
          ? 'MSW v3 Node Server Instance'
          : harnessNode.file === 'src/test/setup-node.ts'
            ? 'Pure-Node Vitest & MSW Bootstrap'
            : harnessNode.file === 'src/test/factories.ts'
              ? 'Typed Zero-Any Test Fixture Factories'
              : 'Vitest JSDOM & MSW Bootstrap';

    lines.push(
      `| [\`${hLabel}\`](${harnessNode.file}) | ${hImportsStr} | ${hConsumersStr} | ${hTestLink} | ${hRoleTitle} |`
    );
  }

  switchBucket('integrationsFailureOps');
  lines.push(
    '## ⚡ Data Pulling & Caching Strategy',
    '',
    '1. **Authoritative Supabase Catalog & Bundled Curated Fallback**: Primary search queries execute against dedicated Supabase PostgreSQL (`public.books`) using full-text GIN search (~1–2s catalog responses, <50ms single-book lookups), falling back cleanly to the bundled Curated Archive (`src/lib/catalog/curated-fallback.ts`) when Supabase is unconfigured without external third-party catalog REST dependencies, unconditionally enforcing `copyright=false`.',
    '2. **Unified Visible Telemetry & Zero-CLS Radar**: `StickyCatalogToolbar.tsx` (`CatalogTelemetryBadge.tsx`) renders a unified Zero-CLS API connectivity, latency, and archive query telemetry pill with locked geometry (`min-w-[72px] sm:min-w-[78px]`) supporting 4 states (Online Idle `ms`/`s`, Active Querying with micro-spinner and pulse `•••`, Pending Measure, and Offline), paired with a collision-aware compact popover card that automatically flips upwards when docked at the hero fold or downwards when stuck at the top, complete with touch tap-toggle interaction and provider telemetry across Bookarium DB (`supabase`) and Archive Cache (`cache`).',
    '3. **Customizable Batch Sizing**: Readers can dynamically toggle batch sizes (`Show: [6 | 12 | 24]`) without page reloads.',
    '4. **Multi-Tier Vercel Edge CDN Caching, Geographic Vary Partitioning, Tag Invalidation & Cloudflare R2 Cover Proxy**: Public API and clean crawler asset routes offload >99% of repeat traffic to the Vercel Global Edge CDN with route-specific TTLs, minimal `Vary` keys, and instant post-ingestion, R2-delete/overwrite, or manual `Vercel-Cache-Tag` purging (`scripts/purge-vercel-cache.js` calling `POST https://api.vercel.com/v1/edge-cache/invalidate-by-tags` by default for SWR purges, or `dangerously-delete-by-tags` with `--hard-delete` for R2 deletes/overwrites, at the end of live CI syncs, conditionally after `r2-sync.yml`, or selectively via `.github/workflows/cache-purge.yml`): `/api/books?pool=quotes` caches the 48-volume 2-spread rotating quote pool for `12h` (`max-age=3600, s-maxage=43200, swr=604800, Vary: Accept-Encoding`, `Vercel-Cache-Tag: quotes`, normalized to `GLOBAL` country); `/api/books` caches 10-column catalog searches (and `?ids=...&has_quotes=true`) for `24h` (`max-age=300, s-maxage=86400, swr=604800, Vary: x-vercel-ip-country, Accept-Encoding` or `cf-ipcountry, Accept-Encoding` outside Vercel, `Vercel-Cache-Tag: catalog` or `catalog,quotes`); `/api/books/taxonomies` caches weekly pre-aggregated Reading Lists, Categories, Top Authors, fixed Genre/Language/Era hub counts, and on-demand author/collection/corpus stats for `7d` (`max-age=3600, s-maxage=604800, swr=2592000` + `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000`, `Vary: Accept-Encoding`, `Vercel-Cache-Tag: catalog,taxonomies`; pending `stats: null` rows stay `s-maxage=300`); `/api/books?include_restricted_metadata=true` caches explicit bibliographic metadata batches for `7d` (`max-age=86400, s-maxage=604800, swr=2592000, Vary: Accept-Encoding`, normalized to `GLOBAL`, `Vercel-Cache-Tag: catalog` or `catalog,quotes` when `has_quotes`/`include_quotes=true`); `/api/books/translations` caches FRBR work clusters for `7d` (`max-age=86400, s-maxage=604800, swr=2592000, Vary: Accept-Encoding` for globally PD clusters else `x-vercel-ip-country, Accept-Encoding` / `cf-ipcountry, Accept-Encoding`, `Vercel-Cache-Tag: translations`); `/api/books/content` plain text & `type=epub|html_zip` archives (`Vercel-Cache-Tag: book-content,book:<id>`, legacy `type=card` retired) cache with decoupled `1h` browser / `7d` Vercel Edge CDN headers (`max-age=3600, s-maxage=604800, swr=2592000` + `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000`), while `/og/books/[file]` (`Vercel-Cache-Tag: book-og,book:<id>`, `CORP: cross-origin`, with Edge-cached `307` canonical redirects via `og-card-renderer.ts` for malformed `?s=` tokens) caches for `24h` (`max-age=86400, s-maxage=86400, swr=604800`, both collapsing `Vary` to `Accept-Encoding` on `Life+100`-cleared classics via `jurisdiction-gate.ts` and keeping `x-vercel-ip-country, Accept-Encoding` on borderline works); both `/api/books/content?type=cover` and crawler-allowed `/covers/[file]` cache private Cloudflare R2 cover images (`covers/<id>.jpg`, confirmed `404` Edge-cached `24h`, `503 no-store` on outage, `Vercel-Cache-Tag: covers,cover:<id>`) for `30d` (`max-age=2592000, s-maxage=2592000, swr=2592000`); and `/api/profiles/card` caches confirmed `public` and valid-syntax neutral scholar sanctuary OpenGraph cards for `5m` (`max-age=300, s-maxage=300, swr=3600`, `Vercel-Cache-Tag: scholar-card,scholar-card:<handle>`) vs. `24h` Edge / `1h` browser (`max-age=3600, s-maxage=86400, swr=604800`, untagged) on invalid-syntax neutral `ADR-033` fallbacks (`503 no-store` on temporary DB unavailability, `profile-card-render.ts`, `CORP: cross-origin`, `Vary: Accept-Encoding`, backed by `15s` `serverProfileCache`, per-handle `300s` `createOptionalDataCache` + authenticated same-origin `POST /api/profiles/revalidate` surgical purge and Edge-cached `307` canonical redirects on malformed `?s=`), complemented by 13 `(public)` discovery hubs (11 `7d` Edge ISR `revalidate = 604800` + 2 build-time static `/genres` & `/eras` `revalidate = false`) and `unstable_cache` across `/read/[id]` metadata (`book:<id>`, `cover:<id>`), R2 `HEAD` cover probes, and the top-1,000 dynamic `sitemap.ts` (`revalidate = 604800`).',
    '5. **Jurisdictional Copyright Gatekeeping & Bibliographic Preservation**: The streaming route (`/api/books/content`) intercepts requests from non-US jurisdictions, verifying author/translator death years against Berne/local terms and returning `HTTP 451 Unavailable For Legal Reasons` for protected titles. Concurrently, the catalog pipeline supports `includeRestrictedMetadata=true` for explicit IDs, ensuring personal collections (Notebook, Bookmarks) and reader error screens display authentic bibliographic citations (titles, authors, subjects) without opening prohibited full-text streams.',
    `6. **Direct Content Streaming & Private Cloudflare R2 Hosting (Zero Runtime PG Fallback)**: Plain text and rich fallback archives stream directly on CDN misses from private Cloudflare R2 (\`books/<id>.txt.gz\`, \`books/<id>.epub\` \`[MAX_R2_ARCHIVE_BYTES = ${runtimeSpec.r2.maxArchiveMb} MiB, PK magic-byte verified, ${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s stream timeout]\`, and \`books/<id>.html.zip\` streamed via AWS SigV4 with fail-closed \`404 + availableFormat\` / \`503\` unconfigured / \`502\` upstream responses, zero Supabase \`books.content\` queries, zero isolate text LRU, and zero runtime PG fallback) with in-flight promise coalescing (\`inFlightR2TextStreams\` via \`acquireCoalescedR2TextStream\`) and a ${runtimeSpec.caches.metadataCacheTtlMin}m contributor metadata cache (\`bookMetadataCache\`, per-ID tagged \`unstable_cache\`).`,
    `7. **Native IndexedDB Offline Cache & Device Quota**: Explicitly human-downloaded unabridged plain-text volumes and binary archives (\`archiveBlob\` for \`epub\` / \`html_zip\`) are stored locally in browser IndexedDB (\`offline_books\`, bounded by \`offlineStorageLimitMb\` defaulting to \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` via \`OfflineStorageLimitError\`) for 100% offline access (opening a volume online never auto-caches book bodies), with client-side jurisdictional protection preventing illicit cross-border reading.`,
    `8. **Fault-Isolated Weekly Catalog Synchronization, Checkpointed \`rsync\` R2 Delta Assets & R2-Only Quotes**: Project Gutenberg's official \`rdf-files.tar.bz2\` and \`pg_catalog.csv.gz\` feeds (\`78,000+\` public domain titles) are acquired via official \`https://www.gutenberg.org/cache/epub/feeds/\` HTTPS primary (\`--feed-source=auto|https|rsync\`) with automatic multi-host \`rsync\` failover (\`ftp.ibiblio.org\` -> \`aleph.gutenberg.org\` \`::gutenberg-epub/feeds/\` via \`scripts/lib/gutenberg-rsync.js\` with preflight \`--list-only\` freshness ranking, \`--progress\` telemetry, and \`< 64 KB/s\` throttle failover past \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\`) via GitHub Actions (\`.github/workflows/catalog-sync.yml\`) or \`npm run catalog:sync\`, preserving cached/DB \`copyright: true\` flags and deferring unverified brand-new rows on RDF outages (\`reconcileBatchWithoutRdfRights\`), diffing all 78,000+ rows in RAM against \`gutenberg-catalog-cache.json.gz\` (~39 MB/week read egress saved), and chaining fault-isolated (\`continue-on-error: true\` + end-of-job outcome checks) Cloudflare R2 delta sync (\`scripts/sync-r2-assets.js\` via targeted multi-host \`rsync\` with \`assertValidR2ConfigIfPresent\`, read-fail state protection + remote union merge + \`try ... finally\` checkpoints, Pass 3 \`RICH_FALLBACK_BATCH_SIZE = ${runtimeSpec.cli.r2RichFallbackBatchSize}\`, bounded concurrency \`${runtimeSpec.r2.defaultPutConcurrency}\`, mid-batch budget checks, and conditional \`covers\`/\`book-content\` purge tags), post-R2 \`--reconcile-formats\` patching before the secret-free \`publish-cache\` job publishes the snapshot, Wikidata translations (\`${Math.round(runtimeSpec.cli.wikidataSparqlTimeoutMs / 1000)}s\` timeout + bisected FK-safe retries), strict R2-only quotes (\`sync-featured-quotes.js --source=r2 --diff-file=quote-diff.json\`), and \`if: always()\` Edge cache purging.`,
    '',
    '---',
    '',
    '## 🌍 External Integration & Boundary Contracts Map',
    '',
    'Bookarium enforces strict boundary isolation, anti-SSRF hostname validation, and zero-`\'unsafe-inline\'` production `script-src` Content-Security-Policy on `/(.*)` and all `(app)` routes (per-request `\'nonce-...\' \'strict-dynamic\'` via `src/lib/csp.ts`, path-scoped `publicIsrCspHeader` strictly on zero-auth `(public)` static/ISR routes, `worker-src \'self\' blob:`, `connect-src`, `img-src`, `style-src`, `font-src`) across every outbound and inbound external integration:',
    '',
    '### 1. External Integration Topology Diagram (Diagram 10)',
    '',
    ...diagrams.diagram10,
    '',
    '### 2. External Integration Contracts, Timeouts & Security Matrix',
    '',
    '| External System / Endpoint | Initiating Layer | Protocol & Auth Mechanism | Timeout & Rate-Limit Policy | Security, Anti-SSRF & Policy Guardrails | Primary Adapter Module |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    `| **Cloudflare R2 Private S3 API (\`https://<account>.r2.cloudflarestorage.com\`)** | \`/api/books/content\` (\`type=cover\`, text/\`txt.gz\`, & \`type=epub|html_zip\` via \`useRichBookArchive\`), \`/covers/[file]\`, \`/read/[id]\` HEAD, + CI \`sync-r2-assets.js\`, \`scan-r2-content.js\` & \`sync-featured-quotes.js\` | HTTPS AWS Signature V4 (\`AWS4-HMAC-SHA256\`, \`REGION=auto\`; Read-Only token in Vercel / Read-Write bucket token in GitHub Secrets) | \`${Math.round(runtimeSpec.r2.defaultTimeoutMs / 1000)}s\` plain-text \`AbortController\` (\`R2_DEFAULT_TIMEOUT_MS\`), \`${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s\` archive stream idle timeout (\`R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS\`), \`8s\` cover fetch (\`cover-asset.ts\`), & \`4s\` SSR HEAD probe (\`headR2CoverExists\`); mode-scoped \`bookCoverRateLimiter\` (\`${runtimeSpec.rateLimits.bookCover}/min\`) & \`bookContentRateLimiter\` (\`${runtimeSpec.rateLimits.bookContent}/min\`); bounded parallel CI \`PutObject\` concurrency (\`DEFAULT_R2_PUT_CONCURRENCY = ${runtimeSpec.r2.defaultPutConcurrency}\`) & read scan concurrency (\`DEFAULT_SCAN_CONCURRENCY = ${runtimeSpec.cli.scanDefaultConcurrency}\`) + per-item \`--max-minutes\` checks | Zero \`NEXT_PUBLIC_*\` exposure, strict \`assertValidR2ConfigIfPresent\` partial/malformed config fail-fast (exit \`0\` only when all 4 \`R2_*\` unset), \`isAllowedR2EndpointUrl\`, \`redirect: 'manual'\`, read-fail & remote-merge \`_meta/r2-sync-state.json.gz\` checkpointing, \`copyright !== true\` upload ban & \`MIN_ACTIVE_CATALOG_FOR_PRUNE = ${runtimeSpec.cli.r2MinActiveForPrune.toLocaleString('en-US')}\` delete guard, conditional \`covers\`/\`book-content\` Edge purge tags, \`MAX_R2_BOOK_BYTES\` (\`${runtimeSpec.r2.maxBookMb} MB\`), \`MAX_R2_ARCHIVE_BYTES\` (\`${runtimeSpec.r2.maxArchiveMb} MiB\` w/ \`PK\\x03\\x04\` magic-byte validation across \`fetchR2BookArchiveStream\` / \`headR2AvailableArchiveFormat\`), & \`MAX_R2_COVER_BYTES\` (\`${runtimeSpec.r2.maxCoverMb} MB\`) caps | [\`src/lib/r2-client.ts\`](src/lib/r2-client.ts), [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), [\`scripts/lib/r2-sigv4.js\`](scripts/lib/r2-sigv4.js), [\`scripts/sync-r2-assets.js\`](scripts/sync-r2-assets.js), [\`scripts/scan-r2-content.js\`](scripts/scan-r2-content.js), [\`scripts/sync-featured-quotes.js\`](scripts/sync-featured-quotes.js) |`,
    `| **Supabase PostgREST (\`https://*.supabase.co/rest/v1\`)** | Browser Client, Edge Routes & CLI | HTTPS REST • \`NEXT_PUBLIC_SUPABASE_ANON_KEY\` (RLS JWT) or CLI \`SUPABASE_SERVICE_ROLE_KEY\` | 60s healthcheck TTL + 1 server cold retry on non-\`57014\` errors + \`2.5s\`/\`1.5s\`/\`4s\` PostgREST abort timeouts; \`anon: 3s\` / \`authenticated: 8s\` \`statement_timeout\`; CLI adaptive halving | All ${dbCatalog.tables.length} tables enforce \`ENABLE ROW LEVEL SECURITY\`; CSP \`connect-src https://*.supabase.co\`; \`sanitizeSupabaseUrl\` | [\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts), [\`src/lib/supabase/client.ts\`](src/lib/supabase/client.ts) |`,
    '| **Supabase Auth & Turnstile (`https://*.supabase.co/auth/v1`, `challenges.cloudflare.com`)** | Browser Client, `src/proxy.ts` & `/auth/callback` | HTTPS PKCE Code Exchange, Token-Hash OTP & Turnstile `captchaToken` (`exchangeCodeForSession`, `verifyOtp`) | Document Edge SSR cookie refresh (`updateSession` with local JWT `expires_at`/`exp` `90s`-margin fast-path, single-call `getSession()` rotation near expiry, and sanitized `User-Agent` forwarding, bypassing all `rsc=1` & prefetch routes) + client `checkInitialUser` / `fetchProfile` (`auth-profile-sync.ts`) coalescing + `10m` (`SESSION_HEARTBEAT_INTERVAL_MS`) visible-tab, `5m` `visibilitychange`, & `15s` sequenced `online` `verifyActiveSessionValidity` revocation checks (seeded on clean `checkInitialUser`); 60s email resend cooldown | Open-redirect sanitization (`sanitizeRedirectPath`, `resolveCanonicalAuthOrigin`, `stripRecoveryFromRedirectPath`); fail-closed JWT `amr` & single-use recovery verification (`verifyPasswordRecoverySession`, `isRecoverySessionAmrVerified`) + cross-device `recovery_cross_device` routing; browser IP/UA origin reconciliation (`reconcileClientSessionOrigin`); shared `TurnstileChallengePanel` / `TurnstileWidget` CAPTCHA (`AuthModal`, `EmailSentView`, `AccountDeleteModal`, `/auth/confirm-deletion`, & `/account` security cards) & Honeypot bot guard; OWASP current-password re-auth (`auth-credentials-actions.ts`) | [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts), [`src/lib/auth-recovery.ts`](src/lib/auth-recovery.ts), [`src/lib/auth-profile-sync.ts`](src/lib/auth-profile-sync.ts), [`src/lib/auth-credentials-actions.ts`](src/lib/auth-credentials-actions.ts), [`src/components/auth/AuthModal.tsx`](src/components/auth/AuthModal.tsx), [`src/components/auth/TurnstileChallengePanel.tsx`](src/components/auth/TurnstileChallengePanel.tsx), [`src/components/auth/TurnstileWidget.tsx`](src/components/auth/TurnstileWidget.tsx), [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts), [`src/lib/supabase/server.ts`](src/lib/supabase/server.ts) |',
    '| **Gutenberg Catalog Archives (`rdf-files.tar.bz2` & `pg_catalog.csv.gz`)** | Node.js CLI & GitHub Actions (`catalog-sync.yml`) | Official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto\\|https\\|rsync`) with automatic `rsync` `::gutenberg-epub/feeds/` failover (`ftp.ibiblio.org` -> `aleph.gutenberg.org`, `--list-only` freshness check + `--progress` ticker + `< 64 KB/s` throttle failover) & `tar -xOjf` / `zlib.createGunzip` | Weekly Sunday `02:17 UTC` schedule + manual `rsync_host` (`auto\\|aleph\\|ibiblio`); exact expected-byte truncation, HTML leading-byte outage rejection & non-zero `tar`/`rsync` fail-closed guards | Allowlisted rsync hosts & feed filenames (`RSYNC_HOSTS`, `isAllowedRsyncFeedFile`, `resolveFeedRsyncRemoteSpec`, `rankFeedHostsByFreshness`), wire `SHA-256` digest computation + `$GITHUB_STEP_SUMMARY` transport logging, `.sha256`-verified (`timingSafeEqual`) in-RAM `gutenberg-catalog-cache.json.gz` diffing (retained under `--update-existing`), RDF-outage copyright verification & new-book deferral (`reconcileBatchWithoutRdfRights`), extracts `<dcterms:rights>` & 30-day `download_count`, computes `max_author_death_year`, updates `public.catalog_taxonomies`, and emits `quote-diff.json` | [`scripts/sync-gutenberg-catalog.js`](scripts/sync-gutenberg-catalog.js) & [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js) |',
    `| **Wikidata SPARQL (\`https://query.wikidata.org/sparql\`)** | Node.js CLI & GitHub Actions (\`catalog-sync.yml\` Step 3 & on-demand \`translations-sync.yml\`) | HTTPS GET SPARQL JSON (\`P2034\` Gutenberg ID + \`P407\` Language) | Weekly Sunday \`02:17 UTC\` sequential pipeline (\`catalog-sync.yml\`) + manual \`workflow_dispatch\`; \`${Math.round(runtimeSpec.cli.wikidataSparqlTimeoutMs / 1000)}s\` socket/request timeout (\`WIKIDATA_SPARQL_TIMEOUT_MS\`) | 5 Pipeline Blockers & 7 Hardening Defenses; offline snapshot fallback (\`scripts/data/wikidata-translations-cache.json\`); strict retry-hardened FK pre-check + bisected upsert retries | [\`scripts/ingest-translations.js\`](scripts/ingest-translations.js) |`,
    '| **Vercel Edge Cache Purge API (`https://api.vercel.com/v1/edge-cache/invalidate-by-tags` default SWR / `dangerously-delete-by-tags` `--hard-delete`)** | GitHub Actions & Node.js CLI (`catalog-sync.yml`, `r2-sync.yml`, `translations-sync.yml`, `quotes-sync.yml`, `cache-purge.yml`) | HTTPS POST JSON (`{ tags, target }`, `16` tags/request max) • Bearer `VERCEL_API_TOKEN`, `?projectIdOrName=VERCEL_PROJECT_ID`, optional `&teamId=VERCEL_TEAM_ID` | Bounded retries (`0..5`, default `2`) on `429`/`5xx`/network faults honoring `Retry-After`; clean `exit 0` skip when secrets unset or zero-diff | Validated purge target (`production`/`preview`), trimmed deduplicated tags (`catalog`, `quotes`, `translations`, `covers`, `book-content`, `book:<id>`, `cover:<id>`), secret-safe redacted error reporting, `$GITHUB_STEP_SUMMARY` ledger | [`scripts/purge-vercel-cache.js`](scripts/purge-vercel-cache.js) |',
    '| **Self-Hosted Google Fonts & Vercel Edge Telemetry** | Root Layouts (`src/app/(app)/layout.tsx`, `src/app/(public)/layout.tsx`), `PublicShellClient.tsx` & Providers (`src/app/providers.tsx`) | Build-Time Bundled WOFF2 (`next/font/google`), Edge WAF Security Logs & Cookie-Free Beacon (`@vercel/analytics/next` WebDriver-filtered, `@vercel/speed-insights` `sampleRate={0.1}`) | Local origin cache + 24h ephemeral request hash (IP + UA + daily salt); non-blocking async beacon | Zero external Google Font hosts in CSP (`style-src \'self\' \'unsafe-inline\'`, `font-src \'self\' data:`, `worker-src \'self\' blob:`, per-request `\'nonce-...\' \'strict-dynamic\'` on `(app)` + path-scoped `publicIsrCspHeader` on `(public)`); zero advertising/tracking cookies under ePrivacy Art. 5(3) + GDPR Art. 6(1)(f) WAF disclosure | [`src/app/(app)/layout.tsx`](<src/app/(app)/layout.tsx>), [`src/app/(public)/layout.tsx`](<src/app/(public)/layout.tsx>), [`src/components/layout/PublicShellClient.tsx`](src/components/layout/PublicShellClient.tsx), [`src/app/providers.tsx`](src/app/providers.tsx), [`src/lib/csp.ts`](src/lib/csp.ts), [`next.config.ts`](next.config.ts) |',
    '',
    '---',
    '',
    '## 🛡️ Failure Modes, Circuit Breakers & Retry Topology',
    '',
    'Every network, storage, compute, and database dependency in Bookarium is protected by a multi-tier circuit breaker, fallback provider, or self-healing mechanism so the reading experience never crashes:',
    '',
    '### 1. Multi-Tier Failover & Self-Healing Decision Diagram (Diagram 11)',
    '',
    ...diagrams.diagram11,
    '',
    '### 2. Comprehensive Failure Mode, Degraded-State & Self-Healing Matrix',
    '',
    '| Failure Scenario / Fault Domain | Detection Mechanism | Circuit-Breaker / Retry Policy | Automatic Fallback / Self-Healing Action | User-Facing Experience |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **1. Supabase Unconfigured or Temporarily Unhealthy** | `isSupabaseConfigured()` & 60s healthcheck in [`src/lib/catalog/supabase-provider.ts`](src/lib/catalog/supabase-provider.ts) | `60,000ms` healthcheck circuit-breaker TTL avoids repeated failing DB probes | Routes unconfigured `/api/books` searches cleanly to bundled [`src/lib/catalog/curated-fallback.ts`](src/lib/catalog/curated-fallback.ts) (`source: "cache"`, `no-store`) and fails closed with `HTTP 503` on transient configured DB outages | Unconfigured local previews browse curated classics offline; live DB outages report honest recoverable states. |',
    '| **2. `/api/books` Gateway Timeout or Transient `503`/`504`** | `CatalogRequestError` & `isStatementTimeoutError` (`SQLSTATE 57014` -> `HTTP 504`) in [`src/lib/catalog/supabase-provider.ts`](src/lib/catalog/supabase-provider.ts) & [`src/hooks/queries/useBooks.ts`](src/hooks/queries/useBooks.ts) | Bounded `15,000ms` `AbortController` + `shouldRetryCatalogQuery` failing fast with zero retries on `504`, aborts, `400`, and `429` (1 retry reserved for transient `503`/network drops) + `CatalogTelemetryBadge` error radar | Surfaces recoverable Retry state cleanly in `BookGrid` and degrades to IndexedDB volumes (`useOfflineCatalogFallback.ts`) when offline | Eliminates duplicate `57014` retry storms, third-party outages, and silent data corruption while keeping cached reading uninterrupted. |',
    `| **3. Missing R2 Cover / Unconfigured or Unavailable R2 Text/Archive (\`!isR2Configured()\`)** | Status check in [\`src/lib/r2-client.ts\`](src/lib/r2-client.ts), [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts) & [\`src/app/covers/[file]/route.ts\`](src/app/covers/[file]/route.ts) | Strict \`404\` on all R2 cover (\`type=cover\`, \`/covers/[file]\`) and text/archive misses (\`headR2AvailableArchiveFormat\` populates \`availableFormat\` on \`.txt.gz\` \`404\`; \`cancelUnreadBody\` closes rejected bodies; \`request.signal\` + \`${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s\` archive stream idle abort; \`503\` unconfigured / \`502\` upstream R2 error; zero runtime PG fallback); SSR SEO layouts gate \`/covers/<id>.jpg\` behind cached \`headR2CoverExists\` | Missing covers flip \`useOfflineCoverImage\` directly to \`imageError = true\` rendering dark typographic cover cards and fall back SEO Schema.org \`image\` to static \`/og/site.png\` with zero \`404\` image crawls or Satori CPU; unconfigured local environments fall back cleanly to IndexedDB downloaded volumes (\`useOfflineBooks\`) while \`epub\`/\`html_zip\` fallback books route cleanly to \`useRichBookArchive\` | Covers fail visibly to crisp typographic cards with zero external hotlinking or SEO \`404\` schema images; fallback \`.epub\`/\`.html.zip\` editions read & convert cleanly without runtime Project Gutenberg requests. |`,
    '| **4. Missing or `"Anonymous"` Author Lifespans** | `isPlaceholderAuthor()` & `!hasAuthorLifespans()` in [`src/lib/book-metadata.ts`](src/lib/book-metadata.ts) | 2-Tier server LRU ([`src/app/api/books/content/metadata-cache.ts`](src/app/api/books/content/metadata-cache.ts) via `bounded-lru.ts`) + client [`src/hooks/useCollectionAutoHeal.ts`](src/hooks/useCollectionAutoHeal.ts) | Resolves lifespans via Supabase -> `FEATURED_HERO_BOOKS` + multi-pool `normalizeAuthorWithLifespans()` / `resolveBestAuthorListFromPools()` and back-fills IndexedDB (`patchOfflineBookAuthors`) & Zustand stores | Prevents false `HTTP 451` blocks and heals legacy saved/offline volumes automatically without external API calls. |',
    '| **5. Global & Jurisdictional Copyright Restriction (`HTTP 451`)** | `isBookPublicDomainInJurisdiction()` in [`src/lib/copyright-engine.ts`](src/lib/copyright-engine.ts) | Global `copyright === true` gate (US + non-US) plus deterministic Berne (`Life+70`, `Life+80`, `Life+100`, Art. 7bis, Art. 2(3)) evaluation | Blocks streaming and card/text delivery (`HTTP 451`, cached `24h` per country via `s-maxage=86400`), excludes `copyright: true` from catalog/quotes/translations, and renders `CopyrightNoticeBanner` on saved restricted works | Clear global/territorial legal notice with public-domain unlock year where applicable; personal collection citations keep titles/authors. |',
    `| **6. Complete Device Offline State (\`navigator.onLine = false\`)** | \`useSyncExternalStore\` in [\`src/hooks/useNetworkStatus.ts\`](src/hooks/useNetworkStatus.ts) & [\`public/sw.js\`](public/sw.js) | Instantaneous 0ms transition; Service Worker \`${swMeta.versionLabel}\` intercepts \`/read/*\` & App Shell routes | [\`src/hooks/useOfflineCatalogFallback.ts\`](src/hooks/useOfflineCatalogFallback.ts) serves IndexedDB volumes in Catalog; uncached books dim with \`Not Downloaded\` badges | Downloaded volumes read & search 100% offline; uncached triggers cleanly disable with clear offline guidance. |`,
    '| **7. Web Worker Initialization or Runtime Error** | `worker.onerror` or `Worker === undefined` in [`src/hooks/reader/useGutenbergParserWorker.ts`](src/hooks/reader/useGutenbergParserWorker.ts) | Automatic fallback on worker construction failure or `worker.onerror` | Executes `parseGutenbergChapters` & `calculateVolumePageSpread` synchronously via `useMemo` on the main thread | Focus Reader segments chapters and renders pages smoothly even in restricted WebViews. |',
    '| **8. Font-Size or Viewport Reflow Shifting Bookmark Line** | `useRowBookmarkController` (`attemptedBookmarkLayout` / `resolvedBookmarkSpan`) & `resolveTextRowSpanInElement` in [`src/hooks/reader/useRowBookmarkController.ts`](src/hooks/reader/useRowBookmarkController.ts) & [`src/lib/reader-bookmark-geometry.ts`](src/lib/reader-bookmark-geometry.ts) | Canonical text-span matching (`findCanonicalTextSpan`) + binary-searched DOM `Range` client rects | Re-anchors `bookmarkRow` to the exact sentence (`bookmarkText`) across font sizes (`12px–36px`) and column widths | Reader silk bookmark and scroll position stay locked to the exact passage across devices and display tweaks. |',
    `| **9. Concurrent Multi-Tab, Strict-Mode Mount, Catalog Burst or Offline Cloud Sync Mutations** | \`inFlightInitialUserCheck\` + \`authTransitionSeq\` (\`useAuthStore\`), \`createUserSyncController\` / \`coalesceInFlightByUser\` (across \`sync-utils.ts\` and store sync engines), \`inFlightAllFellowAnnotationSyncs\` / \`inFlightBookFellowAnnotationSyncs\` in [\`src/lib/fellow-marginalia-sync.ts\`](src/lib/fellow-marginalia-sync.ts), \`outboxFlushController\` & \`bookshelfSyncController\` in [\`src/lib/bookshelf-outbox.ts\`](src/lib/bookshelf-outbox.ts), and per-key \`inFlight\` Promise coalescing in [\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) | Per-user active Promise identity reuse (\`p1 === p2\`), \`MAX_DIRTY_RERUNS\`-bounded mid-flight \`dirty*Users\` follow-up passes (\`onDirtyCapped\` cooldown invalidation in \`sync-primitives.ts\`), SQLSTATE \`22*\`/\`23*\` permanent poison-pill outbox eviction, surgical entity-scoped failure rollbacks preserving concurrent updates & completed deletes (\`useFellowshipStore\`), \`PASSIVE_SYNC_COOLDOWN_MS\` (\`${Math.round(runtimeSpec.hooks.passiveSyncCooldownMs / 1000)}s\` mount/token), \`lastSyncTimeRef\` (\`${Math.round(runtimeSpec.hooks.visibilitySyncCooldownMs / 1000)}s\` \`visibilitychange\` cooldown), \`2,000ms\` \`reading_progress\` debounce, \`5,000ms\` \`symposium_sessions\` debounce, & \`flushAllPendingWritesBeforeSignOut\` pre-sign-out flush | Deduplicates overlapping catalog/DB/marginalia queries and mount/token-refresh/tab-focus syncs, flushes dirty edits & debounced writes across all 7 synced stores prior to sign-out, queues offline mutations in \`localStorage\` outboxes with tombstones, applies fail-closed surgical optimistic rollbacks, & replays cleanly on \`online\` | Zero duplicate Supabase queries, zero lost mid-debounce edits on sign-out, zero duplicate shelf items, and zero phantom social invites, clobbered concurrent updates, or resurrected deleted books/circles. |`,
    '| **10. CLI Sync Timeout (`57014`), Hung SPARQL, Feed Throttle / Rsync Fault, RDF Outage, or R2 State Fault** | Error/code inspection in [`scripts/sync-gutenberg-catalog.js`](scripts/sync-gutenberg-catalog.js), [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js), [`scripts/ingest-translations.js`](scripts/ingest-translations.js), [`scripts/sync-r2-assets.js`](scripts/sync-r2-assets.js), & [`scripts/sync-featured-quotes.js`](scripts/sync-featured-quotes.js) | Sticky catalog write chunks (`100 -> 50 -> 25`), `rsync` `--list-only` freshness ranking (`ftp.ibiblio.org` ↔ `aleph.gutenberg.org`) + `< 64 KB/s` throttle failover past `45s` + operand-guarded multi-host retries (`assertSafeRsyncOperand`, `--`, `isRsyncTransportError`), `6 GiB`/`2 MiB` RDF streaming limits + `tarProc.kill()`, pre-read `stat.size` & per-pass `--max-size=` bounds, `45s` `WIKIDATA_SPARQL_TIMEOUT_MS`, bisected `upsertTranslationBatchesWithRetry` (`250 -> 25` transient / `1` non-transient) + fail-closed `filterValidCatalogBookIds`, & failure-ratio exit gates (`shouldFailR2SyncRun`, `shouldFailFeaturedQuotesRun`) | Verifies exact archive byte count & HTML guards before Supabase writes; preserves cached/DB `copyright: true` flags and defers brand-new unverified rows via `reconcileBatchWithoutRdfRights` during RDF outages; protects `_meta/r2-sync-state.json.gz` via read-fail guards + union merges + `try ... finally` checkpoints; falls back to `wikidata-translations-cache.json` cleanly | Weekly 78,000-book catalog, R2 asset deltas, quotes, and translations recover deterministically without silent copyright downgrades or corrupted cooldowns. |',
    '| **11. Edge Quote Pool Gateway Unavailable (`GET /api/books?pool=quotes` -> `HTTP 503`)** | `!result` when `queryOptions.pool === "quotes"` in [`src/app/api/books/route.ts`](src/app/api/books/route.ts) & [`src/hooks/queries/useBooks.ts`](src/hooks/queries/useBooks.ts) | Returns `503` with `Cache-Control: no-store, max-age=0` (never falling back to unquoted fallback data or poisoning Edge CDN cache) | `fetchQuoteEnrichedBooks` cascades from Edge `/api/books?pool=quotes` -> Direct Client Supabase -> `localStorage` (`bookarium-quote-enriched-books-v1`) -> Static Curated Anthology (`FEATURED_HERO_BOOKS` & `LITERARY_QUOTES`) | 3D Hero Book, Classic of the Day, and Words That Shaped Humanity render authentic literary quotes with zero empty states or text swaps. |',
    '| **12. Cross-Device PKCE Reset / Deletion Link or Spoofed / Expired / Replayed `?recovery=true`** | PKCE exchange error with `isRecoveryRedirectPath(next)` / `isConfirmDeletionRedirectPath(next)` in [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts) & [`src/lib/auth-recovery.ts`](src/lib/auth-recovery.ts) (`isRecoverySessionAmrVerified`, `readConsumedRecoverySentAt`) | Strict `3600s` recovery TTL + `10s` clock skew; cross-tab single-use `bookarium-consumed-recovery` (`localStorage` 2h TTL + memory) check before honoring `recovery` | Routes PKCE misses to `/?auth_notice=recovery_cross_device` (opening `AuthModal` in `forgot_password`) or `/?auth_notice=deletion_cross_device` (opening `AuthModal` with same-browser deletion guidance); `verifyPasswordRecoverySession()` refreshes `getUser()` and invokes `clearRecoveryParamInUrl` when unverified, expired, or consumed | Cross-device reset and deletion links provide clear same-browser/resubmit guidance, while spoofed or stale `/account?recovery=true` tabs fail closed to `Current Password` re-auth. |',
    '| **13. Remotely Revoked Session, Cleared Auth Cookie, Interrupted Reload Cleanup, or AWS `18.x` IP Attribution** | [`src/stores/useAuthStore.ts`](src/stores/useAuthStore.ts) (`verifyActiveSessionValidity`, `verifyActiveCloudSession`, `resetClientAuthState` & `reconcileClientSessionOrigin`) + `STORAGE_KEYS.PENDING_STORE_CLEANUP` wired in [`src/app/providers.tsx`](src/app/providers.tsx), [`src/lib/sync-utils.ts`](src/lib/sync-utils.ts) & [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts) | Coalesced `15,000ms` online / `300,000ms` `visible` focus cooldowns and `600,000ms` (`10m`) visible-only interval (`verifyActiveSessionValidity`), pre-sync cookie check (`verifyActiveCloudSession`), & boot marker scan (`initializeAuth`) | Tears down local state atomically via coalesced `resetClientAuthState` (`scope: "local"`, finishing `clearLocalUserStores({ wipeDeviceStorage: false })` before committing `user: null`) on `400/401/403 session_not_found` or cleared cookies (`!session && !hasSupabaseAuthCookie()`), stamps/flushes `bookarium-pending-store-cleanup` on reload (preserving guest & offline `offline_books`), and reconciles `bookarium-client-ip-sync` (`maxAge=120`) + `sanitizeForwardedUserAgent` | Revoked sessions and expired/cleared auth cookies reset cleanly with zero stranded bookshelf/favorites/notes behind `user: null`, surviving offline drops & reloads while attributing real browser IP/UA cleanly. |',
    '| **14. Post-Sync Vercel Edge Cache Purge Transient Fault, Downstream Chain Error, or Unset Secrets** | `parsePurgeCliArgs` & `purgeVercelEdgeCache` in [`scripts/purge-vercel-cache.js`](scripts/purge-vercel-cache.js) paired with `continue-on-error: true` + `if: always()` in `catalog-sync.yml` & `--purge-tags-file` across `r2-sync.yml` | Bounded retry backoff (`maxRetries: 2` default, `0..5`) on `429` (`Retry-After`), `5xx`, and network faults; fault-isolated downstream chaining (`r2_sync`, `trans_sync`, `quotes_sync`) with final `Verify Downstream Step Outcomes` check | Exits cleanly (`exit 0`) with a skip notice when `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` are unset; still purges succeeded upstream tags (`catalog,quotes,translations[,covers,book-content]`) when one sibling step fails; recovers selectively via manual `.github/workflows/cache-purge.yml` | Forks and keyless CI runs complete without errors, while live deployments invalidate stale data, cover, and plain-text Edge tags automatically or on demand. |',
    `| **15. Oversized / Malformed Rich Archive or Exceeded Device Offline Storage Cap** | \`parseRichArchive()\` (\`MAX_ARCHIVE_COMPRESSED_BYTES = ${runtimeSpec.r2.maxArchiveMb} MiB\`, \`${runtimeSpec.epub.maxUnpackedMb} MiB\` unpacked, \`${runtimeSpec.epub.maxEntryCount.toLocaleString('en-US')}\` entries, \`500\` \`MAX_ARCHIVE_SPINE_ITEMS\`) in [\`src/lib/epub/epub-reader.ts\`](src/lib/epub/epub-reader.ts), \`useRichBookArchive\` + \`offline-storage.ts\` (\`offlineStorageLimitMb\`, \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` default) | Pre-decompression \`fflate\` filter rejects zip bombs, stored-entry size mismatches, duplicate entries, Windows drive paths, & traversals before inflating; namespace-scoped DOM sanitizer + raster magic-byte sniffing reject unsafe SVG/HTML tags & blobs; \`verifyLocalBookCopyrightAccess\` enforces \`HTTP 451\` locally; & \`saveOfflineBook\` pre-checks \`offlineStorageLimitMb\` (\`OfflineStorageLimitError\`) & origin quota before saving \`archiveBlob\` | Unpacks safely via namespace-scoped \`DOMParser\` JSX allowlist, skips unsupported non-prose SVG/MathML tags cleanly, revokes extracted \`blob:\` URLs on unmount, blocks jurisdiction-protected local archives fail-closed, and prompts reader quota controls on \`OfflineStorageLimitError\` | Oversized, restricted, or hostile EPUB/HTML-ZIP files fail cleanly with actionable errors and zero XSS or IndexedDB quota corruption. |`,
    '',
    '---',
    '',
    '## 🚀 Deployment, Edge Caching & Operational Topology',
    '',
    '> **Infrastructure & Hosting Reference**: For the end-to-end **Infrastructure-to-User communication topology** (secret isolation, Edge CDN vs. direct RLS paths), `Mode 0`–`Mode 2` deployment profiles, Free vs. Paid provider quotas, and hard platform coding guardrails, see [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md).',
    '',
    `### 1. Edge Routing, Regional Compute Pinning (\`${runtimeSpec.vercel.region}\`) & Autonomous Cron Topology (Diagram 12)`,
    '',
    ...diagrams.diagram12,
    '',
    '### 2. Multi-Tier Caching, Supabase Egress Shielding & Cloudflare R2 Cover/Text Serving (Diagram 13)',
    '',
    ...diagrams.diagram13,
    '',
    '### 3. 5-Layer Caching & TTL Hierarchy Matrix',
    '',
    '| Cache Layer | Storage / Execution Location | Cached Artifacts & Scope | TTL & Eviction Policy | Partitioning & Consistency Key |',
    '| :--- | :--- | :--- | :--- | :--- |',
    `| **L1: Browser In-Memory** | TanStack React Query v5 (\`QueryClient\`), \`book-hydrator.ts\` (\`clientBookHydrationCache\`), & \`pagination.ts\` | Windowed catalog sub-pages, 10m / 500-entry \`clientBookHydrationCache\`, predictive next-page prefetches, aligned \`${runtimeSpec.caches.bookContentCacheTtlMin}m\` \`useBookContent\` & \`useRichBookArchive\` (\`staleTime\` & \`gcTime\`), \`effectiveCountry\`-keyed translations, and paginated chapter slices (revoking raster \`blob:\` URLs cleanly on volume change/unmount) | Session memory (\`staleTime\`, aligned \`gcTime\`, 10m / 500 LRU + \`clearPaginationCache()\`) | Query keys scoped by \`['books', params, effectiveCountry]\`, \`['book-content', canonicalUrlKey, bookId, effectiveCountry]\`, \`['rich-book-archive', bookId, format, effectiveCountry]\`, \`['db-book-translations', currentBookId, effectiveCountry]\`, & \`['ast-book-translations', currentBookId, searchQuery, effectiveCountry]\` |`,
    `| **L2: Browser Persistent** | \`localStorage\` (${stores.length - 1} persisted stores incl. \`bookshelfViewMode\` + \`offlineStorageLimitMb\` + \`bookarium-quote-enriched-books-v1\` + \`bookarium-extracted-passages-v1\`), \`IndexedDB\` (\`${runtimeSpec.caches.offlineDbName}\` v${runtimeSpec.caches.offlineDbVersion}: \`offline_books\` + \`cover_cache\`), \`CacheStorage\` (\`${swMeta.cacheName}\`) | User collections/outboxes, unabridged \`.txt\` & binary \`archiveBlob\` (\`epub\`/\`html_zip\`) offline volumes enforced against device-local \`offlineStorageLimitMb\` (\`OfflineStorageLimitError\`, default \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\`), ${runtimeSpec.queryLimits.defaultQuotePoolLimit}-volume (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`) rotating quote pool (\`${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h\` fresh), read-only \`>= 3\`-spread reuse of ${runtimeSpec.caches.extractedPassagesTtlDays}-day \`bookarium-extracted-passages-v1\` (\`${runtimeSpec.caches.maxExtractedPassages}\` books max), single-tx dual-store \`getOfflineBookCover\` + \`{ cache: "force-cache" }\` R2-backed cover LRU (\`${runtimeSpec.caches.maxCachedCovers}\` covers max, \`${runtimeSpec.caches.coverCacheTtlDays}d\` TTL via \`offline-storage.ts\`), and PWA App Shell (\`${swMeta.cacheName}\`) | Persistent across restarts; device \`maxStorageBytes\` pre-check & origin quota safety in \`saveOfflineBook\`; \`${runtimeSpec.caches.coverCacheTtlDays}d\` TTL / \`${runtimeSpec.caches.maxExtractedPassages}\` passage & \`${runtimeSpec.caches.maxCachedCovers}\` cover LRU bounds; SW \`activate\` prunes old caches | Origin-locked; IndexedDB texts & \`archiveBlob\` editions verified against active jurisdiction on read |`,
    `| **L3: Vercel Edge CDN** | Global Edge PoP HTTP Cache (\`Cache-Control\`, \`Vercel-CDN-Cache-Control\` & \`Vercel-Cache-Tag\`) | \`GET /api/books\` (\`max-age=${runtimeSpec.routeCache.booksSearch.maxAge}, s-maxage=${runtimeSpec.routeCache.booksSearch.sMaxAge}, swr=${runtimeSpec.routeCache.booksSearch.swr}\` country-filtered search & plain \`?ids=...&has_quotes=true\`, tag \`catalog\`/\`catalog,quotes\`; \`max-age=${runtimeSpec.routeCache.booksQuotePool.maxAge}, s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge}, swr=${runtimeSpec.routeCache.booksQuotePool.swr}\` \`?pool=quotes\`, tag \`quotes\`; \`max-age=${runtimeSpec.routeCache.booksLookup.maxAge}, s-maxage=${runtimeSpec.routeCache.booksLookup.sMaxAge}, swr=${runtimeSpec.routeCache.booksLookup.swr}\` strictly \`include_restricted_metadata=true\`, tag \`catalog\`/\`catalog,quotes\`); \`GET /api/books/taxonomies\` (\`max-age=3600, s-maxage=604800, swr=2592000\` + \`Vercel-CDN-Cache-Control: s-maxage=604800\`, tag \`catalog,taxonomies\`; \`?author_slug=\`, \`?collection_kind=&collection_slug=\` & \`?corpus_stats=1\` \`s-maxage=300\` on real rows with \`stats: null\`); \`GET /api/books/content\` (decompressed UTF-8 text & \`epub\`/\`html_zip\`, legacy \`type=card\` retired; \`max-age=${runtimeSpec.routeCache.contentText.maxAge}, Vercel-CDN s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge}, swr=${runtimeSpec.routeCache.contentText.swr}\`, tag \`book-content,book:<id>\`) & \`/og/books/[file]\` (\`max-age=${runtimeSpec.routeCache.contentCard.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCard.sMaxAge}, swr=${runtimeSpec.routeCache.contentCard.swr}\`) + static \`public/og/site.png\` (\`max-age=86400, s-maxage=604800, swr=86400\`); \`GET /covers/[file]\` & \`/api/books/content?type=cover\` (\`max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}\`, tag \`covers,cover:<id>\`); \`GET /api/profiles/card\` (\`max-age=${runtimeSpec.routeCache.profileCardPublic.maxAge}, s-maxage=${runtimeSpec.routeCache.profileCardPublic.sMaxAge}, swr=${runtimeSpec.routeCache.profileCardPublic.swr}\` public & valid-syntax neutral, tagged / \`s-maxage=${runtimeSpec.routeCache.profileCardNeutral.sMaxAge}\` invalid handles, untagged); \`/translations\` (\`max-age=${runtimeSpec.routeCache.translations.maxAge}, s-maxage=${runtimeSpec.routeCache.translations.sMaxAge}, swr=${runtimeSpec.routeCache.translations.swr}\`, tag \`translations\`); 13 \`(public)\` discovery hubs (\`11\` \`7d\` ISR \`revalidate=604800\`, \`MAX_HUB_PAGE = 2\`, Edge \`/page/1\` \`308\` redirects); & \`/sitemap.xml\` (\`revalidate=604800\`, top \`${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')}\` IDs + bounded hubs) | ${Math.round(runtimeSpec.routeCache.booksQuotePool.sMaxAge / 3600)}h fresh (Quote Pool); ${Math.round(runtimeSpec.routeCache.profileCardPublic.sMaxAge / 60)}m fresh / ${Math.round(runtimeSpec.routeCache.profileCardPublic.swr / 3600)}h SWR (\`/api/profiles/card\` public & valid-syntax neutral, purged on save via \`/api/profiles/revalidate\`); ${Math.round(runtimeSpec.routeCache.contentCard.sMaxAge / 3600)}h fresh / ${Math.round(runtimeSpec.routeCache.contentCard.swr / 86400)}d SWR (Catalog, \`HTTP 451\`, \`/og/books/[file]\`, & invalid-handle neutral cards); 1h browser / 7d Edge / 30d SWR (Content, Archives & Taxonomies); 7d CDN (\`/og/site.png\`, \`(public)\` ISR Hubs, \`/sitemap.xml\`); ${Math.round(runtimeSpec.routeCache.contentCover.sMaxAge / 86400)}d browser+Edge / ${Math.round(runtimeSpec.routeCache.contentCover.swr / 86400)}d SWR (Covers \`/covers/[file]\` & \`type=cover\`); ${Math.round(runtimeSpec.routeCache.translations.sMaxAge / 86400)}d fresh (\`include_restricted_metadata=true\` & Translations); instant CI \`invalidate-by-tags\` SWR purge (\`--hard-delete\` for legal/R2 deletes) | \`Vary: Accept-Encoding\` (Quote Pool, Taxonomies, Restricted-Metadata, \`type=cover\`, \`/covers/[file]\`, \`/og/site.png\`, \`/api/profiles/card\`, global-PD \`/translations\`, & \`Life+100\`-cleared \`/content\` + \`/og/books/[file]\`) / \`Vary: ${runtimeSpec.routeCache.translations.vary}\` (or \`cf-ipcountry, Accept-Encoding\` outside Vercel: Catalog, borderline \`/translations\`, & borderline works) |`,
    `| **L4: Serverless & \`globalThis\` Caches** | Node.js Serverless Instance (\`${runtimeSpec.vercel.region}\`) & Next.js Data Cache | Contributor lifespans via \`BoundedLruCache\` / \`getSharedBookMetadataCache\` ([\`src/app/api/books/content/metadata-cache.ts\`](src/app/api/books/content/metadata-cache.ts) + \`bounded-lru.ts\`, \`${runtimeSpec.caches.metadataCacheTtlMin}m\` TTL, warmed by \`reader-layout-utils.ts\`), 5m \`__bookariumCoverNotFoundCache\` (max \`2,000\` entries), 5m \`__bookariumSsrTaxonomiesCache\` (max \`8\` entries), 5m / 8-entry \`__bookariumTaxonomiesCache\`, 5m / 64-entry \`__bookariumAuthorStatsCache\`, & 5m / 64-entry \`__bookariumCollectionStatsCache\`, & 5m / 1-entry \`__bookariumCorpusStatsCache\` ([\`src/app/api/books/taxonomies/route.ts\`](src/app/api/books/taxonomies/route.ts)), Satori OG PNG caches (\`__bookariumBookCardPngLru\` in \`og-card-renderer.ts\`, \`__bookariumPublicScholarCardCache\` max \`64\` entries in \`profile-card-render.ts\`, \`__bookariumBookNotFoundLruCache\` max \`500\` entries / \`5m\` TTL in \`metadata-cache.ts\`, & \`__bookariumNeutralScholarCardBytes\` in \`profile-card-render.ts\`) & in-flight \`coalesceInFlight\` coalescing ([\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), \`cover-asset.ts\`, \`metadata-cache.ts\`, \`jurisdiction-gate.ts\`, \`profile-layout-utils.ts\`, \`seo-hub-data.ts\`, & \`asset-renders.ts\`), ${Math.round(runtimeSpec.queryLimits.catalogCacheTtlMs / 60000)}m / ${runtimeSpec.queryLimits.maxCatalogCacheEntries}-entry global Quote Pool & \`jurisdictionRule\`-normalized catalog/translations LRUs + 60s healthcheck, 5m \`__bookariumTranslationIndexCache\` / 24h \`bookarium-translation-index-v2\` (\`tags: ['translations']\`, compact 4-tuple serialization, \`50,000\`-row / \`1.8 MB\` byte cap eliminating per-ID \`book_translations\` misses in \`resolveBookTranslationClusterEditions\`), \`createOptionalDataCache\` \`unstable_cache\` across per-ID \`/read/[id]\` \`bookarium-reader-book-v4\` (\`tags: ['books-metadata', 'book:<id>', 'cover:<id>']\`) + sibling \`bookarium-reader-translation-books-v1\` (zero negative-ID writes), per-ID \`bookarium-content-metadata-v1\` (\`tags: ['books-metadata', 'book:<id>']\`), SSR \`/\`, \`7d\` \`(public)\` ISR hubs & top-${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')} \`sitemap.ts\`, and \`globalThis\` SSR anchors \`5m\` \`__bookariumServerMetadataCache\` / \`__bookariumConfirmedNotFoundIds\` / taxonomy lookup maps ([\`src/app/(app)/read/[id]/reader-layout-utils.ts\`](<src/app/(app)/read/[id]/reader-layout-utils.ts>)) + \`${runtimeSpec.caches.profileCacheTtlSec}s\` \`__bookariumServerProfileCache\` & \`300s\` \`bookarium-public-scholar-summary-v1\` ([\`src/app/(app)/u/[username]/profile-layout-utils.ts\`](<src/app/(app)/u/[username]/profile-layout-utils.ts>)) | \`${Math.round(runtimeSpec.queryLimits.catalogCacheTtlMs / 60000)}m\` / \`${runtimeSpec.queryLimits.maxCatalogCacheEntries}\` entries (Catalog & Translations LRUs); \`5m\` isolate / \`24h\` Data Cache / \`50,000\`-row \`1.8 MB\` 4-tuple cap (\`bookarium-translation-index-v2\`); \`5m\` / \`2,000\` entries (\`__bookariumCoverNotFoundCache\`); \`5m\` / \`8\` entries (\`__bookariumSsrTaxonomiesCache\`, \`__bookariumTaxonomiesCache\`) & \`5m\` / \`64\` entries (\`__bookariumAuthorStatsCache\`, \`__bookariumCollectionStatsCache\`) & \`5m\` / \`1\` entry (\`__bookariumCorpusStatsCache\`); \`${runtimeSpec.caches.profileCacheTtlSec}s\` / \`${runtimeSpec.caches.maxProfileCacheEntries}\` max entries (\`serverProfileCache\`); \`${runtimeSpec.caches.metadataCacheTtlMin}m\` / \`${runtimeSpec.caches.maxServerMetadataEntries}\` max entries LRU (\`serverMetadataCache\` / \`confirmedNotFoundIds\`); \`${runtimeSpec.caches.metadataCacheTtlMin}m\` taxonomy map LRUs; \`${runtimeSpec.caches.metadataCacheTtlMin}m\` / \`${runtimeSpec.caches.maxMetadataCacheEntries.toLocaleString('en-US')}\` max entries (Metadata LRU); \`64\`-entry \`__bookariumBookCardPngLru\`; \`60s\` TTL (Healthcheck); \`7d\` ISR + \`unstable_cache\` | Keyed by normalized query (sorted \`ids\`) + \`jurisdictionRule\` / global Quote Pool, \`[bookId, jurisdictionRule]\`, \`bookarium-translation-index-v2\`, \`bookarium-reader-translation-books-v1\`, \`bookarium-content-metadata-v1:<id>\`, \`bookarium-ssr-home-catalog-v4\`, \`bookarium-ssr-genre-hub-v2\`, \`bookarium-ssr-taxonomies-v1\`, \`bookarium-ssr-collection-hub-v1\`, \`bookarium-ssr-author-hub-v1\`, \`bookarium-ssr-era-hub-v1\`, \`bookarium-ssr-popular-hub-v1\`, \`bookarium-ssr-language-hub-v1\`, \`bookarium-reader-book-v4:<id>\`, \`bookarium-sitemap-top-books-v3\`, \`bookarium-public-scholar-summary-v1\`, or \`bookarium-public-scholar-card\` (no negative writes) |`,
    `| **L5: Cloud Object Storage, DB & Seeds** | Private Cloudflare R2, Supabase PostgreSQL & \`supabase/seed_*.sql\` | Pre-seeded R2 \`covers/<id>.jpg\`, \`books/<id>.txt.gz\`, \`books/<id>.epub\`, & \`books/<id>.html.zip\`, \`78,000+\` catalog rows (\`public.books\`), Two-Tier Bounded Quote Pool (\`<= ${runtimeSpec.cli.quotePopularPoolSize + runtimeSpec.cli.quoteRecentPoolSize}\` books in \`public.books.quotes\`), FRBR clusters (\`public.book_translations\`), and offline Wikidata cache | R2 served via SigV4 (\`s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}\` covers / \`${runtimeSpec.routeCache.contentText.sMaxAge}\` texts & archives); PostgreSQL catalog updated weekly via GitHub Actions | R2 bucket \`covers/\` + \`books/\` prefix keys; Supabase indexed by ${dbCatalog.indexes.length} explicit B-Tree & GIN \`search_vector\` indexes |`,
    '',
    '### 4. Runtime Performance Budgets, Thresholds & Hardware-Tier Adaptation Matrix',
    '',
    '| Subsystem / Parameter | Configured Threshold / Budget | Governing Module | Architectural Rationale |',
    '| :--- | :--- | :--- | :--- |',
    `| **Hardware Performance Tiers (\`high\` / \`medium\` / \`low\`)** | \`high\`: >${runtimeSpec.performanceTier.mediumMaxCores} cores & >${runtimeSpec.performanceTier.mediumMaxMemoryGb}GB RAM; \`medium\`: <=${runtimeSpec.performanceTier.mediumMaxCores} cores or <=${runtimeSpec.performanceTier.mediumMaxMemoryGb}GB RAM; \`low\`: <=${runtimeSpec.performanceTier.lowMaxCores} cores or <=${runtimeSpec.performanceTier.lowMaxMemoryGb}GB RAM (\`prefers-reduced-motion\` disables \`allowHeavyMotion\` independently without downgrading \`tier\` or \`enablePrefetching\`) | [\`src/hooks/usePerformanceTier.ts\`](src/hooks/usePerformanceTier.ts) | Scales 3D cover animations, navbar underline physics, and transition complexity to guarantee 60fps across devices. |`,
    `| **Virtual Page Density** | \`${runtimeSpec.parser.charsPerPageBase.toLocaleString('en-US')} chars/page\` (scaled dynamically by \`fontSize\`) | [\`src/lib/gutenberg/pagination.ts\`](src/lib/gutenberg/pagination.ts) | Prevents DOM bloat on 1,200-page masterworks by rendering only the active virtual page spread in \`Paginated\` mode. |`,
    `| **Reading Streak & Idle Immersion Guard** | \`5 minutes\` daily threshold • \`${runtimeSpec.hooks.readingIdleTimeoutMs.toLocaleString('en-US')}ms\` (${Math.round(runtimeSpec.hooks.readingIdleTimeoutMs / 60000)}-min) visual idle cutoff (bypassed during active TTS) • \`${Math.round(runtimeSpec.hooks.readingFlushIntervalMs / 1000)}s\` batch flush cadence (+ \`pagehide\`/unmount flush; pause-only on \`visibilitychange\`) | [\`src/hooks/useReadingTimer.ts\`](src/hooks/useReadingTimer.ts), [\`src/hooks/reader/useReaderHabitTelemetry.ts\`](src/hooks/reader/useReaderHabitTelemetry.ts), [\`src/lib/reading-analytics.ts\`](src/lib/reading-analytics.ts) | Ensures reading streaks reflect genuine literary immersion while crediting hands-free Read-Aloud listening and avoiding tab-switch DB write bursts. |`,
    '| **Tactile Spine Tap & Pull-Out Choreography** | `120ms` micro-lead flush recessed-alcove pull-forward enlargement (`-translate-y-1 scale-[1.07]` `cubic-bezier(0.22, 1, 0.36, 1)` drawing inclined volumes forward along their resting lean backed by stationary `::before` wedge hit-buffers to eliminate cursor-escape jitter while `isActive` draws straight to `0°` and hover preview cards stay `0°` plumb) | [`src/components/presentation/BookshelfRack.tsx`](src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/bookshelf/BookshelfSpine.tsx`](src/components/presentation/bookshelf/BookshelfSpine.tsx), [`src/config/spine-styles.ts`](src/config/spine-styles.ts) | Allows readers to visually witness flush-packed (`1px` seam) fine-press volumes nestled in built-in `.shelf-wall-recess` alcoves above uninterrupted `.shelf-wood-ledge` timber sills across `8` Light/Dark/Sepia CSS-variable swatches, genre-driven `5`-material finishes (`vellum`, `laid-paper`, `buckram`, `canvas`, `leather` w/ adjacent swatch & texture de-duplication), `4` binding finishes, `3.5px` cover/page depth slivers, and plumb inspection cards at zero resting network load (`ShelfBookCoverPreview` mounts lazily on hover/focus or modal open). |',
    `| **Universal Ambient Dock Inactivity Idle Dimming** | \`${runtimeSpec.hooks.dockIdleTimeoutMs.toLocaleString('en-US')}ms\` scroll/touch idle timeout -> \`opacity-30 hover:opacity-100 focus-within:opacity-100\` (<\`180ms\` wake) | [\`src/components/presentation/CollectionBottomDock.tsx\`](src/components/presentation/CollectionBottomDock.tsx), [\`src/components/account/AccountBottomDock.tsx\`](src/components/account/AccountBottomDock.tsx), [\`src/components/compendium/CompendiumBottomDock.tsx\`](src/components/compendium/CompendiumBottomDock.tsx), [\`src/components/presentation/StickyCatalogToolbar.tsx\`](src/components/presentation/StickyCatalogToolbar.tsx) | Keeps navigation controls 1 tap away across all screen sizes and page heights while resting unobtrusively without blocking reading real estate. |`,
    '| **Catalog Filter Bar Flush Viewport Docking** | Exact `123px` (`7.6875rem`) clearance: `65px` (Navbar) + `(100dvh - 123px)` (Hero) + `58px` (Toolbar) = `100dvh` | [`src/components/presentation/HeroSearch.tsx`](src/components/presentation/HeroSearch.tsx), [`src/components/presentation/StickyCatalogToolbar.tsx`](src/components/presentation/StickyCatalogToolbar.tsx) | Guarantees the catalog filter bar sits 100% flush on the bottom viewport fold without clipping or detached gaps across desktop and tablet viewports. |',
    '| **Tactile Multi-Touch & Curl Lock Suppression** | Non-passive `{ passive: false }` 2-finger `touchmove`, `14px` horizontal curl lock (`isInteractiveCurlActiveRef`), & WebKit `gesturestart` `preventDefault()` | [`src/hooks/reader/useReaderGestures.ts`](src/hooks/reader/useReaderGestures.ts), [`src/components/reader/ReaderSurface.tsx`](src/components/reader/ReaderSurface.tsx) | Disambiguates in-app tactile typography zoom and horizontal `3D Flip` sheet curls from native browser canvas scrolling/magnification on tactile screens. |',
    `| **Global Stylized Cursor Tooltip Delay** | \`${runtimeSpec.hooks.tooltipDelayMs}ms\` hover delay (\`0ms\` instant on Favorite/Bookshelf action buttons) | [\`src/hooks/useCursorTooltip.ts\`](src/hooks/useCursorTooltip.ts), [\`src/components/ui/CursorTooltip.tsx\`](src/components/ui/CursorTooltip.tsx) | Eliminates accidental tooltip flicker during normal mouse traversal while providing instant feedback on primary actions. |`,
    '| **Debounced Cloud Sync & Pre-Sign-Out Flush Coalescing** | `2,000ms` debounce window (`reading_progress`), `5,000ms` mid-book debounce (`symposium_sessions` via `SYMPOSIUM_PROGRESS_DEBOUNCE_MS`, immediate `100%`/exit flush), `500ms` default / `0ms` immediate (`profiles.preferences`), & unified 7-store `flushAllPendingWritesBeforeSignOut` before sign-out | [`src/lib/reader-cloud-sync.ts`](src/lib/reader-cloud-sync.ts), [`src/lib/fellowship-cloud-sync.ts`](src/lib/fellowship-cloud-sync.ts), [`src/lib/preferences-sync.ts`](src/lib/preferences-sync.ts), [`src/lib/sync-utils.ts`](src/lib/sync-utils.ts) | Prevents rapid page flips, slider drags, or pinch-zoom frames from flooding Supabase PostgREST while guaranteeing pending edits flush safely before sign-out. |',
    `| **API Sliding-Window Rate Limiters (\`globalThis\`)** | \`booksApiRateLimiter\`: \`${runtimeSpec.rateLimits.booksApi} req/min\` (\`/api/books\`, \`/api/books/translations\`) • \`catalogTaxonomiesRateLimiter\`: \`${runtimeSpec.rateLimits.catalogTaxonomies} req/min\` (\`/api/books/taxonomies\`) • \`bookContentRateLimiter\`: \`${runtimeSpec.rateLimits.bookContent} req/min\` (verified same-origin text & archives) • \`bookContentUnverifiedRateLimiter\`: \`${runtimeSpec.rateLimits.bookContentUnverified} req/min\` (contextless text & archives) • \`bookCardRateLimiter\`: \`${runtimeSpec.rateLimits.bookCard} req/min\` (\`/og/books/[file]\`) • \`bookCoverRateLimiter\`: \`${runtimeSpec.rateLimits.bookCover} req/min\` (\`type=cover\`, \`/covers/[file]\`) • \`dictionaryRateLimiter\`: \`${runtimeSpec.rateLimits.dictionary} req/min\` (\`/api/dictionary\`) • \`profileCardRateLimiter\`: \`${runtimeSpec.rateLimits.profileCard} req/min\` (\`/api/profiles/card\`) • \`profileDirectoryRateLimiter\`: \`${runtimeSpec.rateLimits.profileDirectory} req/min\` (\`/api/profiles/directory\`) • \`profileRevalidateRateLimiter\`: \`${runtimeSpec.rateLimits.profileRevalidate} req/min\` (\`/api/profiles/revalidate\`) • \`authCallbackRateLimiter\`: \`${runtimeSpec.rateLimits.authCallback} req/min\` (\`/auth/callback\`) via IPv6 \`/64\` normalized keys + companion Vercel WAF IP rules | [\`src/lib/rate-limiter.ts\`](src/lib/rate-limiter.ts), [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), [\`src/app/api/profiles/card/route.ts\`](src/app/api/profiles/card/route.ts), [\`src/app/api/profiles/directory/route.ts\`](src/app/api/profiles/directory/route.ts), [\`src/app/api/profiles/revalidate/route.ts\`](src/app/api/profiles/revalidate/route.ts), [\`src/app/auth/callback/route.ts\`](src/app/auth/callback/route.ts) | Mode-scoped \`globalThis\` buckets with MRU tail refresh protect serverless compute and private R2 reads from scraping or OG compute abuse without starving text readers during cover/card bursts (keeping Vercel Attack Challenge Mode off). |`,
  );

  switchBucket('securityAndFellowship');
  lines.push(
    '## 🔐 Environment Variable, Config & Security Trust-Zone Dependency Map',
    '',
    '### 1. AST-Extracted Environment Variable Binding Matrix (`.env.example` <-> Codebase AST)',
    '',
    'Programmatically extracted from [`.env.example`](.env.example) (variable names only — zero secret values) and cross-referenced via Babel AST against all consuming modules in `src/`, `next.config.ts`, `scripts/`, and `.github/workflows/`:',
    '',
    '| Environment Variable | Exposure & Security Scope | Unconfigured / Local Fallback & Operator Notes | Architectural Purpose | AST-Verified Consuming Modules |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const envItem of envCatalog) {
    const consumersFormatted =
      envItem.consumers.length > 0
        ? envItem.consumers.map((c) => `[\`${c}\`](${c})`).join(', ')
        : '_Template / Runtime Environment_';
    lines.push(
      `| **\`${envItem.name}\`** | ${envItem.scope} | ${envItem.fallback} | ${envItem.purpose} | ${consumersFormatted} |`
    );
  }

  lines.push(
    '',
    '### 2. Security Trust Zones & Intra-Procedural Request-Taint Topology (`Sources -> Sanitizers -> Sinks`)',
    '',
    'Enforced continuously by [`scripts/eslint-rules/bookarium-security.js`](scripts/eslint-rules/bookarium-security.js) (`Pass 0.75` & `Pass 6`) and [`scripts/verify-build.js`](scripts/verify-build.js) (`Pass 0.5`):',
    '',
    '| Untrusted Input Source (Taint Origin) | Trust Boundary Transition | Canonical Sanitizer / Validator Module | Enforced Security Invariants | Protected Downstream Sink |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **Public API Query Params, Fetch Metadata, Format URLs & SW `CACHE_URLS`** | Browser / Edge -> `/api/books/**` & `public/sw.js` | [`src/lib/api-utils.ts`](src/lib/api-utils.ts) (`hasUnexpectedQueryParams`, `buildApiSecurityHeaders`, `isHttpsRequest`, `guardContentAssetRequest`, `isDisallowedRawTextBotUserAgent`), [`src/lib/catalog/query-parser.ts`](src/lib/catalog/query-parser.ts) (`parseCatalogQuery`), [`src/lib/utils.ts`](src/lib/utils.ts) (`sanitizeBookFormatUrl`) & [`public/sw.js`](public/sw.js) (`sanitizePrecacheUrl`) | Strict per-route allowlists (`400 no-store`), `403 no-store` browser Fetch Metadata deeplink/cross-site isolation across text & covers plus raw-text scraper UA/dest blocks (headerless crawlers & same-origin `<img>` exempt; retired `type=card` returns `400 no-store`, untouched `Vary`), `https:`-only format links (optional `blob:` on `coverImage`), same-origin non-`/auth/`/non-`/api/`/non-`/covers/`/non-`/og/` bounded `CACHE_URLS` (`<= 100`), `CORP` & `copyright=false` | `SupabaseCatalogProvider`, `BookCard`, `CACHE_NAME` & `next/og` |',
    '| **Private Cloudflare R2 Object Request (`covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`)** | `/api/books/content` -> Cloudflare R2 | [`src/lib/r2-client.ts`](src/lib/r2-client.ts) (`isAllowedR2EndpointUrl`, `getR2Config`, `signR2GetRequest`, `fetchR2CoverBytes`, `fetchR2BookText`, `fetchR2BookArchiveStream`, `headR2AvailableArchiveFormat`) | Strictly server-only `R2_*` credentials, regex-locked account/bucket identifiers, `AWS4-HMAC-SHA256`, `redirect: \'manual\'`, strict `2 MB` JPEG (`FF D8 FF`) cover, bounded `15 MB` gzip `maxOutputLength`, & bounded `25 MiB` (`MAX_R2_ARCHIVE_BYTES`) archive caps with `PK\\x03\\x04` magic-byte verification, `Content-Disposition: attachment`, & sandboxed CSP (`503`/`404` fail-closed; zero runtime PG fallback) | `NextResponse` in `/api/books/content` |',
    '| **Auth Callback & Client Navigation Redirect (`?next=`, `origin`, `x-forwarded-host`, `?recovery=`, `document.referrer`)** | External OAuth / Magic Link / Recovery / Client Query -> `/auth/callback`, `/account` & `router.push`/`replace` | [`src/lib/redirect-sanitizer.ts`](src/lib/redirect-sanitizer.ts) (`sanitizeRedirectPath`, `resolveCanonicalAuthOrigin`, `isRecoveryRedirectPath`, `stripRecoveryFromRedirectPath`), [`src/lib/auth-recovery.ts`](src/lib/auth-recovery.ts) (`isRecoverySessionAmrVerified`) & [`scripts/eslint-rules/bookarium-security.js`](scripts/eslint-rules/bookarium-security.js) (`no-tainted-request-sink`) | Rejects `//`, `http:`, `javascript:`, backslash tricks, and foreign hosts; locks non-local redirect origins to `SITE_CONFIG.SITE_URL` (`NEXT_PUBLIC_SITE_URL` -> normalized `VERCEL_PROJECT_PRODUCTION_URL` fallback); tracks client `useSearchParams()` / `document.referrer` into `router.push()`/`replace()` (exempting static `/path` & `ROUTES.*` prefixes); strips `?recovery=true` on non-recovery flows and enforces JWT `amr` + `3600s` TTL + single-use consumption | `NextResponse.redirect()` in `/auth/callback`, client `useRouter()` navigation, & `AccountSecuritySection` password update mode |',
    '| **Forwarded Browser `User-Agent` Header (`req.headers.get("user-agent")`)** | Incoming HTTP Request -> SSR Auth Client & Edge Refresh | [`src/lib/supabase/client.ts`](src/lib/supabase/client.ts) (`sanitizeForwardedUserAgent`) | Strips CR/LF/control header-injection characters, trims whitespace, and clamps strings to `512` chars (`undefined` if empty) without importing `next/headers` into Edge middleware | Outbound `User-Agent` headers in `src/lib/supabase/server.ts`, `src/lib/supabase/middleware.ts`, & `/auth/callback` |',
    `| **Persisted Cloud Preferences & Dynamic Object Keys (\`profiles.preferences\`)** | Cloud / Local Storage -> Client State Hydration | [\`src/lib/preferences-sync.ts\`](src/lib/preferences-sync.ts) (\`sanitizePreferencesSnapshot\`) & [\`scripts/eslint-rules/bookarium-security.js\`](scripts/eslint-rules/bookarium-security.js) (\`no-tainted-request-sink\`) | Strict ${runtimeSpec.stores.preferencesKeyCount}-key schema normalization, finite range clamping, and prototype-pollution key rejection (\`__proto__\`, \`constructor\`, \`prototype\`) | Zustand Stores (\`usePreferencesStore\`, \`useReaderStore\`, \`useThemeStore\`, \`useAnnotationStore\`) |`,
    '| **Privileged Server Credentials (`SUPABASE_SERVICE_ROLE_KEY`, `R2_*`)** | Node.js CLI / Edge / R2 -> Client Bundle Guard | [`scripts/verify-build.js`](scripts/verify-build.js) (`Pass 0.5`), [`scripts/lib/sast-validators.js`](scripts/lib/sast-validators.js) & `no-client-server-boundary-violation` | Transitive Babel AST import graph and literal checks block `src/lib/supabase/server.ts`, `src/lib/r2-client.ts`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `NEXT_PUBLIC_R2_*` exposure in `"use client"` bundles | Isolated strictly to `scripts/**/*.js` CLI & server-only `src/lib/r2-client.ts` |',
    '| **Fellowship Participant Mutations, Privacy RPCs & Profile Locks (`reader_circles`, `symposium_sessions`, `profiles`, `bookshelves`, `invite_rate_limit_events`)** | Direct Client PostgREST -> Supabase DB | [`supabase/schema.sql`](supabase/schema.sql) (`enforce_fellowship_update_guard`, `enforce_invite_rate_limit`, `enforce_pinned_accolade_limit`, `cascade_delete_symposium_on_circle_removal`, `enforce_profile_immutability`, `enforce_bookshelf_immutability`, `update_scholar_username`, `invite_scholar_by_username`, `get_fellow_profiles`, `get_own_profile`, `get_public_profile_by_username`, `get_public_reading_habits`, `get_public_scholar_directory`, `request_account_deletion_challenge`, `cancel_account_deletion_challenge`, 9-table statement-level `enforce_user_row_quota`, 1D array & 20 validated payload/ID `CHECK` constraints) | Locks relational keys, monotonic state transitions (including dual-`100` progress gating for `active -> completed`), acceptance authority, immutable `profiles.{id, created_at, deletion_requested_at}` on `INSERT`/`UPDATE`, `14`-column `GRANT UPDATE` + revoked direct `profiles` `INSERT`/`DELETE`/`UPDATE (username)`, & `profiles.preferences` (`16`-column `GRANT SELECT`); blocks direct client deletion of default shelves (`bookshelves` `DELETE` RLS `AND is_default = false`); enforces `status = \'pending\'`, target `is_public = true`, & accepted-circle `EXISTS` checks on `reader_circles` / `symposium_sessions` inserts; enforces append-only `10/15m` global & `3/15m` per-target invite throttles across RPC & direct `INSERT` (`uid:` key) while stripping unaccepted non-public handles/`display_name` oracles; revokes trigger RPC execution; clamps 1D arrays, 3-pin accolades, & finite `NaN`-free position/text/ID/year bounds (all 20 `NOT VALID` constraints of 28 total promoted via `VALIDATE CONSTRAINT`) | `public.reader_circles`, `public.symposium_sessions`, `public.profiles`, `public.bookshelves`, `public.reading_progress`, `public.user_reading_habits`, `public.user_accolades`, `public.invite_rate_limit_events` |',
    '',
    '### 3. Authentication, Password Recovery, Session Revocation & Origin Security Flow (Diagram 14)',
    '',
    ...diagrams.diagram14,
    '',
    '### 4. Edge Proxy Trust Zones, Dual CSP & Fetch Metadata Hotlink Isolation (Diagram 20)',
    '',
    ...diagrams.diagram20,
    '',
    '---',
    '',
    '## 🤝 Literary Fellowship, Symposium Pacts & Marginalia Guard Topology',
    '',
    '### 1. Reader Circles, Symposium Lifecycle, Fellow Marginalia & Trigger Guards (Diagram 15)',
    '',
    ...diagrams.diagram15,
  );

  switchBucket('nodeAndCli');
  lines.push(
    '## 🟢 Node.js Runtime, Dependency Stack & Supply-Chain Governance',
    ''
  );

  const activeNodeMajor = Number.parseInt(String(runtimeSpec.engines?.nodeMajor || '24'), 10) || 24;
  lines.push(
    `Bookarium executes on **Node.js \`${nodeEcosystem.engines.node || '>=24.0.0'}\`** with **npm \`${nodeEcosystem.engines.npm || '>=10.0.0'}\`** (Node ${activeNodeMajor} LTS recommended). All dependency versions are programmatically synchronized from \`package.json\` via AST compilation (Rule 2):`,
    '',
    '| Package | Live Version | Classification & Tier | Architectural Responsibility in Bookarium |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const pkg of nodeEcosystem.packages) {
    lines.push(`| **\`${pkg.name}\`** | \`${pkg.version}\` | ${pkg.tier} | ${pkg.purpose} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🛠️ Node.js CLI & Automation Scripts Catalog (`scripts/`)',
    '',
    'Comprehensive inventory of standalone Node.js automation, ingestion, and verification modules in `scripts/`:',
    '',
    '| Script Module | File Path | Primary Invocation | Core Node.js APIs & Engines | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const s of nodeScripts) {
    lines.push(`| **\`${s.name}\`** | [\`${s.file}\`](${s.file}) | ${s.npmCommand} | ${s.nodeApis} | ${s.responsibility} |`);
  }

  switchBucket('hubFooter');
  lines.push(
    '## 🛡️ 7-Gateway Quality Engine Architecture',
    '',
    'Bookarium enforces a deterministic 7-stage quality assurance pipeline (`scripts/verify-build.js` via `npm run verify`) gating all releases and commits:',
    '',
    '| Gateway Pass | Stage Name | Target & Tooling | Enforcement & Governance |',
    '| :--- | :--- | :--- | :--- |',
    '| **Pass 0.5** | Secrets, File/Path, AST Env & Transitive Graph Scanner | Secret regex, JWT decoder, `.env.example` & Babel AST env/client-privilege/import-graph analyzers | Zero live keys/JWTs, forbidden files, undocumented bracket/destructured/aliased `process.env.*` vars, client `SUPABASE_SERVICE_ROLE_KEY`, or transitive client->server imports |',
    `| **Pass 0.75** | 7-Pillar SAST, Lockfile, Workflow & Full AST Suite | Lockfile SRI/registry/GPL-AGPL license check, SHA-pinned/permissions workflow scanner, \`npm audit\`, ${securityRuleCount}-rule AST taint engine, SQL RLS, plus \`sast-validators.js\` Babel AST API/Redirect/Public-Domain/Rule-9/SW/Header auditors | Enforces lockfile SHA-512/registry integrity & offline GPL/AGPL copyleft ban, 40-char commit-SHA & \`permissions:\` GitHub Actions hardening, 0 High/Critical CVEs, standalone AST coverage across \`src/\`, \`scripts/\`, \`public/sw.js\`, & \`next.config.ts\` (with explicit \`ast-parse-error\` reporting), server + client \`router.push()\`/\`replace()\` taint, Pillar-3 XSS/eval deduplication, API route limiter/manual-redirect checks, PostgreSQL RLS + AST Rule-9 teardown parity, AST \`public/sw.js\` guards, and AST-verified \`X-Frame-Options: DENY\` / \`object-src 'none'\` CSP headers |`,
    '| **Pass 1** | TypeScript Strict Compilation | `next typegen && tsc --noEmit` | Strict type safety across all components, stores, hooks, and types |',
    '| **Pass 2** | MSW Server & React Query Validation | Pass 3 `coverage/test-results.json` | Zero-spawn check asserting all on-disk suites across `src/hooks/queries/`, `src/app/api/`, `src/app/auth/callback/`, `src/app/covers/`, & `src/app/og/` passed inside Pass 3 |',
    `| **Pass 3** | Unit & Integration Test Suites | \`vitest run --coverage\` | Tiered ${runtimeSpec.coverageThresholds.lines}/${runtimeSpec.coverageThresholds.statements}/${runtimeSpec.coverageThresholds.functions}/${runtimeSpec.coverageThresholds.branches}% coverage floor across all co-located suites |`,
    '| **Pass 4** | Living AST Documentation Sync | `docs:sync` toolchain | Auto-generates living `ARCHITECTURE.md` hub, `7` `docs/architecture/*.md` subsystem specs, `docs/CODEBASE_MAP.md`, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `GUTENBERG_PARSER.md`, `SYSTEM_CONTRACTS.md` + `6` `docs/contracts/*.md` slices, `ROADMAP.md`, `CHANGELOG.md`, `QUALITY_AUDIT_REPORT.md`, and synced blocks inside `README.md`, `docs/GITHUB_ACTIONS.md`, and `docs/PIPELINE_GUIDE.md` |',
    `| **Pass 5** | ADR, Schema, Inventory, Doc Parity & Test Co-Location | Markdown/SQL/TS AST & filesystem co-location verification | Validates contiguous ADR sequence & 4-field schema, ${REQUIRED_GOVERNANCE_DOCS.length} mandatory governance docs, bidirectional \`docs/ARCHITECTURE.md\`<->\`docs/architecture/*.md\` TOC & corpus parity, circular \`SECURITY.md\` symbol/table/feed parity (\`auditSecurityDocumentationParity\`), dynamic \`/privacy\`/\`/terms\`/\`/copyright\`/\`AccountDeleteModal\` technical & erasure parity (\`auditLegalDocumentationParity\`), 0 broken Mermaid diagrams (\`validateMermaidDiagramsInMarkdown\`), \`@scope\`/\`@invariant\`/\`@adr\` behavioral contracts across ${PROTECTED_CONTRACTED_MODULES.length} Tier-1..Tier-4 protected modules + bidirectional \`docs/SYSTEM_CONTRACTS.md\` heading/count parity, semantic command/metric/workflow-count parity, dead-path & \`${GENERATOR_LOOKUP_MAP_COUNT}\`-map orphaned generator lookup key checks, placeholder-prose guards, 1:1 \`src/\`<->architecture corpus inventory, 1:1 SQL<->TS schema parity, 0 circular/parse-error/layer-violation/orphan modules, and 100% 1:1 co-located \`.test.ts(x)\` suites across \`src/\` & CLI/AST scripts |`,
    `| **Pass 6** | Code Quality, Custom AST Security Lint & Dead Code Audit | \`eslint . --max-warnings 0\` (\`bookarium-security\`) & Knip | Zero ESLint errors or warnings across Next.js, TypeScript, and ${securityRuleCount} custom AST/taint security rules (\`src/\`, \`scripts/\`, \`public/sw.js\`, \`next.config.ts\` audited via Pass 0.75); zero dead files/exports |`,
    '| **Pass 7** | Production Application Build & Live HTTP Smoke Probe | `next build --webpack` + `.next/routes-manifest.json` + loopback `next start` probe | Optimized production Next.js bundle compilation within byte budget, compiled security header parity (`X-Frame-Options: DENY`, `object-src \'none\'`, `frame-ancestors \'none\'`), and live runtime HTTP verification of headers, `400` SSRF/param blocking, and origin-locked `/auth/callback` redirects |',
    '',
    '---',
    '',
    '## 🔒 Verification & Compliance',
    '',
    'This architecture document is verified deterministically by **Pass 4 of the 7-Gateway Quality Engine** (`npm run verify`).',
    ''
  );

  const cleanSlice = (arr) => {
    const copy = [...(arr || [])];
    while (copy.length > 0 && (copy[copy.length - 1] === '' || copy[copy.length - 1] === '---')) {
      copy.pop();
    }
    while (copy.length > 0 && (copy[0] === '' || copy[0] === '---')) {
      copy.shift();
    }
    return copy;
  };

  const joinSections = (...bucketKeys) => {
    const combined = [];
    for (let i = 0; i < bucketKeys.length; i++) {
      const part = typeof bucketKeys[i] === 'string'
        ? cleanSlice(sliceBuckets.get(bucketKeys[i]))
        : cleanSlice(bucketKeys[i]);
      if (part.length === 0) continue;
      if (combined.length > 0) {
        combined.push('', '---', '');
      }
      combined.push(...part);
    }
    return combined;
  };

  const tocLines = [
    '## 📚 Modular Subsystem Architecture Directory',
    '',
    'Every subsystem matrix, temporal sequence flow, security boundary, and AST dependency catalog is compiled deterministically into focused documents under `docs/architecture/` while this entrypoint retains the global **Diagram 1** system overview:',
    '',
    '| Subsystem Reference Document | Diagrams Included | Architectural Coverage |',
    '| :--- | :--- | :--- |',
    ...ARCH_SUBDOC_SPECS.map(
      (spec) => `| [**${spec.title}**](architecture/${spec.slug}) | ${spec.diagrams} | ${spec.summary} |`
    ),
  ];

  const rawIndexMarkdown =
    joinSections('hubIntro', tocLines, 'hubFooter').join('\n') + '\n';
  const indexContent = relativizeArchitectureLinks(rawIndexMarkdown, 'docs/ARCHITECTURE.md', rootDirPath);

  const buildSubdoc = (spec, bodyLines) => {
    const headerLines = [
      `# ${spec.title} — Bookarium`,
      '',
      `> **Auto-Generated Living Architecture Slice** • [← Back to Architecture Hub](../ARCHITECTURE.md)  `,
      `> **Last Synchronized**: \`${timestamp}\`  `,
      `> **Topology Health**: \`${graph.size}\` Modules Analyzed • \`${totalLinks}\` Static Linkages • \`${circularHealth.cycleCount}\` Circular Dependencies • \`${layerViolations.length}\` Layer Violations • \`${orphans.length}\` Orphaned Modules`,
      '',
      '---',
      '',
      ...bodyLines,
      '',
      '---',
      '',
      '> *Compiled from Source AST by [`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js) — [← Return to Architecture Hub](../ARCHITECTURE.md).*',
    ];
    return relativizeArchitectureLinks(headerLines.join('\n') + '\n', spec.file, rootDirPath);
  };

  const readerHeadingPrefix = [
    '## 🏛️ Focus Reader, Typography & Continue Reading Architecture',
    '',
    ...cleanSlice(sliceBuckets.get('readerDiagramsAndState')),
  ];

  const subdocBodies = new Map([
    ['docs/architecture/reader-components-and-state.md', joinSections(readerHeadingPrefix, 'configsAndTypes')],
    ['docs/architecture/event-bus-and-runtime-flows.md', joinSections('eventBusAndFlows')],
    ['docs/architecture/routes-hooks-and-engines.md', joinSections('routesHooksDomain', 'workersAndProxy', 'seoAndMetadata')],
    ['docs/architecture/database-and-pipelines.md', joinSections('pipelinesAndDb')],
    ['docs/architecture/integrations-failure-and-ops.md', joinSections('integrationsFailureOps')],
    ['docs/architecture/security-and-fellowship.md', joinSections('securityAndFellowship')],
    ['docs/architecture/ast-topology-and-tooling.md', joinSections('testingRepoAst', 'nodeAndCli', 'workspaceConfig')],
  ]);

  const subFiles = new Map();
  for (const spec of ARCH_SUBDOC_SPECS) {
    const bodyLines = subdocBodies.get(spec.file) || [];
    subFiles.set(spec.file, buildSubdoc(spec, bodyLines));
  }

  const combinedContent = [indexContent, ...subFiles.values()].join('\n\n');
  const codebaseMapContent = buildCodebaseMapMarkdown({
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
  });

  return { indexContent, subFiles, combinedContent, codebaseMapContent };
}

module.exports = {
  ARCH_SUBDOC_SPECS,
  relativizeArchitectureLinks,
  buildArchitectureSlices,
};
