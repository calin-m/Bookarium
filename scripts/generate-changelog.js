const fs = require('fs');
const path = require('path');
const { loadDecisionsCorpus } = require('./lib/ast-parser');
const ARCHIVED_RELEASES = require('./data/releases-archive.json');

const rootDir = path.resolve(__dirname, '..');
const changelogPath = path.join(rootDir, 'CHANGELOG.md');
const readmePath = path.join(rootDir, 'README.md');

// Pending changes accumulated between explicit `npm run release:cut` releases
const UNRELEASED = {
  title: '',
  sections: {
    Added: [
      'Add `UNRELEASED` changelog buffer and `npm run release:cut` (`scripts/cut-release.js` + `scripts/cut-release.test.ts`) automating SemVer bump computation (`--auto`/`patch`/`minor`/`major`), active-release archiving, and 6-file version sync, plus guarded 3-job `release.yml` auto-publishing on `master` (subsequently switched to `workflow_run` after `CI Pipeline`: `check-release` → `verify` → `publish`) (`ADR-079`).',
      'Add pure-Node `node:vm` Service Worker runtime suite (`src/test/service-worker.test.ts`, bumping total suites from `460` → `461`) executing live `public/sw.js` across `install`/`activate`/`message`/`fetch` security and offline boundaries, and close high-risk branch coverage gaps across `useAuthStore.test.ts`, `epub-reader.test.ts`, `offline-storage.test.ts`, `offline-cover-cache.test.ts`, `AccountDeleteModal.test.tsx`, `confirm-deletion/page.test.tsx`, `auth/callback/route.test.ts`, `middleware.test.ts`, `r2-client.test.ts`, and `api-utils.test.ts` (`ADR-080`).',
      'Extract Pass 0.5 secret/Trojan-Source/JWT/env/client→server AST scanner from `scripts/verify-build.js` into `scripts/lib/verify/pass05-secret-scanner.js` (shell-free `execFileSync`) with co-located `scripts/lib/verify/pass05-secret-scanner.test.ts`, add `scripts/approval-gate.test.ts` and `scripts/open-browser.test.ts` (shrinking `STANDALONE_RUNNER_SCRIPTS` from `10` → `8`, promoting `pass05-secret-scanner.js` into `TIER_4_CONTRACTED_MODULES` `100` → `101` / `267` → `268`, and raising total suites from `461` → `464`) (`ADR-073`, `ADR-079`, `ADR-081`).',
      'Close high-ROI UX, sync, and thin-suite coverage gaps across `11` existing `src/` Vitest suites (`ReaderFooter.test.tsx`, `reader-layout-utils.test.ts`, `fellowship-mutations.test.ts`, `reader-cloud-sync.test.ts`, `bookshelf-cloud-sync.test.ts`, `providers.test.tsx`, `useAuthModalController.test.ts`, `useNotebookViewController.test.ts`, `ReaderOverlaysHost.test.tsx`, `useReaderSpeechOrchestrator.test.ts`, and `AppShellChromeProvider.test.tsx`) (`ADR-080`).',
      '**Compendium Inline Collection SPA View Batch D (`COMP-12`: `CompendiumCollectionView`, `ROUTES.COMPENDIUM_COLLECTION`, `robots.ts`)**: Add inline `/compendium?collection=<slug>` browsing (`464` → `465` suites) keeping Reading List and Category clicks inside the persistent `/compendium` app shell with live visitor jurisdiction filtering, sibling collection pills, `limit: 48` sort controls, capped-48 disclosure, and inline Book Dossier drill-down while disallowing `/*?*collection=*` in `robots.ts` to protect canonical `/collections/[slug]` SEO authority; align `AppShellChromeProvider.test.tsx` with Batch B\'s `120ms` focus/hover prefetch debounce (`ADR-080`, `ADR-093`).',
      '**Compendium Statistics Batch 1 (`STAT-01`–`STAT-03`, `STAT-05`)**: Add zero-schema inline `Volumes | Statistics` analytics for all Reading Lists & Categories (`CompendiumCollectionStats`, `useCollectionStats`, `taxonomy-aggregator.js` Pass 2 populating existing `catalog_taxonomies.stats JSONB` + uncapped `distinctLanguages` on authors), extract shared zero-dep primitives (`compendium-stats-helpers.ts`, `compendium-collection-stats.ts`, `CompendiumChartPrimitives.tsx`, `465` → `469` suites), add clickable `Archive Shelves` -> `?collection=` and unblocked cached `fullStats`, add a zero-network `Timeline` 7-century `Authors | Volumes` histogram (`CompendiumArchivePanels`), and upgrade populated `/api/books/taxonomies` responses to `7d` `Vercel-CDN-Cache-Control: s-maxage=604800` with `Vercel-Cache-Tag: catalog,taxonomies` (`ADR-036`, `ADR-080`, `ADR-093`).',
      '**Compendium Statistics Batch 2 (`STAT-04`, `[RUN BEFORE PUSH]`)**: Expand `public.catalog_taxonomies.kind` `CHECK` (`chk_catalog_taxonomies_kind_valid`) to include `genre`, `language`, and `era` (`+58` fixed hub rows, `~6 KB`, `stats: null`) aggregated weekly via `HUB_GENRE_DEFS`/`HUB_LANGUAGE_DEFS`/`HUB_ERA_DEFS` matching `GENRE_FACETS`, `CATALOG_LANGUAGES`, and `LITERARY_ERAS` 1:1; widen `TaxonomyKind`, `/api/books/taxonomies`, `useCatalogTaxonomies`, `seo-hub-data.ts`, and `CompendiumPage` SSR hydration across all `6` kinds; enable `Most Volumes` / `A–Z` sorting on `/compendium` `Genres` & `Languages`; and add compact CSS Language Distribution Share and 6-Era Corpus strips with in-RAM verified author count fallback pre-sync (`ADR-080`, `ADR-090`, `ADR-091`, `ADR-093`).',
      '**Compendium Statistics Batch 3 (`STAT-08`, `[RUN BEFORE PUSH]`)**: Add lazy macro Archive Observatory 8th tab (`?tab=observatory`, `CompendiumArchiveObservatory`, `compendium-corpus-stats.ts`, `469` → `471` suites) summarizing all indexed public-domain volumes across 4 KPIs and 4 views (`Overview & Clearance`, `Centuries & Subjects`, `Most-Read Classics`, `Top Authors`) backed by `1` weekly `kind = \'corpus\', slug = \'global\'` snapshot row (`~2.5 KB` JSONB) in `public.catalog_taxonomies`, `?corpus_stats=1` (`1`-entry `__bookariumCorpusStatsCache`, `7d` Edge CDN `catalog,taxonomies` / `5m` pending), `useCorpusStats`, and instant directory-index fallback offline/pre-sync (`ADR-036`, `ADR-080`, `ADR-093`).',
      '**AI Discoverability & Trust Anchors Batch A (`AID-02`, `AID-03`, `AID-04`, `AID-06`)**: Add static Edge-cached `public/llms.txt` (`llmstxt.org` when-to-use guide & canonical URL map, excluded from `src/proxy.ts` and allowed in `robots.ts`), add build-time static `(public)` `/about` and `/contact` pages (`revalidate = false`, expanding `publicIsrPrefixes` / `allowedPublicIsrSources` from `9` → `11`, `471` → `475` suites, linked from Footer `About & Legal`, `robots.ts`, and `sitemap.ts`), enrich `Organization` JSON-LD with `sameAs` + `contactPoint` on both root layouts, and fix homepage sequential `H1 → H2 → H3` heading hierarchy across `HeroFeaturedBook3D`, `HeroSearch`, `HomeClient`, `BookCard`, and `EditorialQuoteSection` with zero visual change (`ADR-016`, `ADR-090`, `ADR-092`).',
      '**AI Discoverability Scoped Markdown Negotiation Batch B (`AID-05`)**: Add pure RFC 9110 `Accept: text/markdown` negotiation helper (`src/lib/markdown-negotiation.ts` + pure-Node suite, `475` → `476` suites) and wire it strictly into `src/proxy.ts` for `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app `404` paths (`404 no-store`, `Vary: Accept`) ahead of SSR while appending `Accept` to `Vary` on `/` HTML responses (leaving `(public)` `7d` ISR hubs untouched and scanner/bot guards fail-closed), plus 3 `Pass 7` loopback assertions in `scripts/lib/verify/live-server-probe.js` (`ADR-016`, `ADR-092`).',
    ],
    Changed: [
      '**Batch A2 (Part 1) — Worker Caching, Archive Yielding, `Int32Array` Maps & Search Perf (`gutenberg.worker.ts`, `useGutenbergParserWorker`, `epub-reader`, `useRichBookArchive`, `reader-bookmark-geometry`, `reader-annotator`, `in-book-search`, `ReaderSearchDrawer`, `ReaderSurface`, `BookReaderClient`, `useReaderHabitTelemetry`)**: Cache `rawChapters` by `bookIdentity` to omit `contentText` re-cloning on `fontSize` ticks and duplicate `rawChapters` replies while retaining stale chapters (`isProcessing: true`) and loading gates on initial parse; yield every `12ms` + honor `AbortSignal` in `parseRichArchive`; migrate offset/canonical maps to `Int32Array` w/ `6`-entry FIFO cache; add `WeakMap` search indexing, `useDeferredValue`, scroll-mode match scrolling, and `apiBook.id === numericId` telemetry guard (`ADR-010`, `ADR-014`, `ADR-017`, `ADR-089`).',
      '**Batch A2 (Part 2) — Tooltips, Typewriters, Web Speech, EPUB `#fragment` Links & Quote Cards (`useCursorTooltip`, `CursorTooltip`, `BookCard`, `BookshelfSpineHoverCard`, `HeroSearch`, `TypewriterPlaceholder`, `speech-utils`, `useReaderSpeech`, `epub-pagination`, `EpubContentRenderer`, `reading-card-export`, `ReaderShareModal`, `TextHighlightPopover`, `ReaderOverlaysHost`)**: Stop hidden tooltip re-renders via imperative DOM positioning and pause offscreen/hidden typewriter timers; harden Web Speech (`240`-char clause splitting, GC ref pinning, natural `onend`, offline/local retry fallback, `visibilitychange` recovery); wire cross-page/cross-spine EPUB `#fragment` navigation and lazy Quote Share Cards from `TextHighlightPopover` (`ADR-018`, `ADR-079`, `ADR-080`, `ADR-089`, `ADR-090`).',
      'Decouple `scripts/generate-roadmap.js` (`ROADMAP.md`) from future SemVer locks into completed (`M10`–`M11`, backfilling `/compendium` Reference Atlas & 19-Key Preferences + Profile Cache Revalidation) and `Horizon: Next`/`Later` (`M12`–`M13`) AST-verified milestones; trim `syncReleaseVersionFiles()` and `ci.yml`/`.husky/pre-commit` parity from 9 files to 6 (removing patch churn from `release.yml`, `bug_report.yml`, and `docs/GITHUB_ACTIONS.md`); add `Stage 0d` Roadmap governance prompt; and relax Pass 5 Gate 8 (`[Unreleased]`-aware parsing, `>= 1` bullets/release, full-changelog `latestAdrId` lookup unblocking `2.10.0` MINOR bumps) (`ADR-079`, `ADR-081`).',
      'Harden Vitest harness isolation (`src/test/setup.ts` `animate()` timer draining, `vi.restoreAllMocks()` across `6` leaking suites, Zustand store resets across `4` suites, and replacing wall-clock `setTimeout` sleeps in `3` suites), align `src/mocks/handlers.ts` with live API routes (additive `/api/books` envelope, `?author_slug=`, `type=epub|html_zip`, `55179` `404 { availableFormat }`, strict non-whitespace translation IDs, and `/api/profiles/card`, `/og/books/:file`, `/auth/callback` mocks), eliminate single-test bottlenecks in `sync-utils.test.ts` and `epub-reader.test.ts`, and route `10` pure-Node suites out of `jsdom` (`vitest.config.mts`, `scripts/lib/ast/architecture-catalogs.js`) (`ADR-079`, `ADR-080`).',
      '**Batch F (`F-17`, `F-18`) — Hook Velocity, Single-Pass `npm audit --json`, Zero-Spawn Pass 2 & Lookup-Map Retirement (`.husky/pre-commit`, `.agents/hooks.json`, `scripts/{approval-gate,verify-build,generate-architecture-matrix,generate-contracts-docs,generate-quality-report}.js`, `scripts/lib/**`, `package.json`, `supabase/archive/adr-087-phase2-contraction.sql`)**: Shift `.husky/pre-commit` to fast fail-closed local gates (`--security-only` w/ advisory Gate 7 changelog check, `typecheck`, `lint`, no auto-staging) and initially add `.husky/pre-push` (`validatePrePushHookContent`, subsequently removed below in favor of CI + on-demand verify); collapse 3 serial `npm audit` calls into single-pass `npm audit --json` and verify Pass 2 MSW suites from Pass 3 `coverage/test-results.json`; migrate `@scope` JSDoc onto `14` App Router files + `21` hooks and auto-derive script test metadata to retire `4` lookup maps (`18 -> 14`); prune dead `minimatch@^10.0.0` override (retaining `knip.json` `sharp` ignore); and archive applied `ADR-087` Phase-2 contraction DDL (`ADR-081`).',
      'Streamline verify/hook/CI cadence & harden verification engine: remove `.husky/pre-push` (`.agents/hooks.json` `prePush: []`) so `git push` skips duplicate local runs and avoids post-commit report mutation; switch `release.yml` to `workflow_run` after `CI Pipeline` (`master`) with `skip_verify` on CI-verified pushes plus `git diff --exit-code`, `workflow_dispatch` duplicate guard, and explicit `make_latest: true`; move `next-env.d.ts` to `.gitignore` with `typecheck: "next typegen && tsc --noEmit"`; fail closed on `Pass 7` loopback probe in CI, clear `NEXT_PUBLIC_SITE_URL` in `live-server-probe.js`, and remove duplicate cross-site cover probe; classify `npm audit` HTTP `403`/`429`/`502`/`503`/`504` & `ETIMEDOUT` cleanly (`15s` timeout); tighten `approval-gate.js` (`typecheck`+`lint` on `pre-commit`); and harden Pass 2/3/4 (`auth/callback`/`covers`/`og` + suite counts, `--reporter=default`, fail-closed `coverage-summary.json`, `execFileSync` generators, idempotent `ROADMAP.md`) (`ADR-079`, `ADR-081`).',
      'Apply open Dependabot updates (`#64`–`#69`): bump `@tanstack/react-query` (`5.108.7` → `5.108.9`), `lucide-react` (`1.89.0` → `1.96.0`), `zustand` (`5.1.0` → `5.1.1`), `knip` (`6.56.2` → `6.58.0`), `eslint` (`10.16.0` → `10.17.0`), and `softprops/action-gh-release` (`v3.0.6` → `v3.1.1`).',
      '**Compendium Quota, Perf & Hub Parity Batch B (`COMP-6`, `COMP-7`, `COMP-8`, `COMP-11`)**: Convert `(public)` ISR hub cards in `DiscoveryHubView` to pure Server Component archival CSS spine/monogram bookplates (deleting `DiscoveryHubCoverImage.{tsx,test.tsx}`, `465` → `464` suites, eliminating 24 `/covers/<id>.jpg` requests/page, `~97%` lighter hubs, zero `429`/cover-`404` churn); add `ids`-scoped `include_quotes=true` (`Vercel-Cache-Tag: catalog,quotes`) for single-request cold `/compendium?book=<id>` Dossier loads and fix the `useFeaturedQuotes` `100%` cache-miss bug on 2-spread cached quote-pool volumes (`mapDatabaseBookToCatalogBook` preserves `[]` when selected vs. `undefined` when omitted); skip SSR taxonomy fetches on `x-bookarium-sw-precache: 1` SW `/compendium` precaches (`isServiceWorkerPrecacheRequest`) and debounce `Navbar` Compendium focus prefetch (`120ms`); and add `/compendium` header nav + Dossier card links across `(public)` hubs (`ADR-016`, `ADR-038`, `ADR-080`, `ADR-090`, `ADR-091`, `ADR-092`, `ADR-093`).',
      '**Vercel Cache Coherency, Surgical Tag Parity & 7d ISR Batch C (`VC-01`–`VC-07`)**: Retire `bookContentLruCache` so `/api/books/content` always streams via `ReadableStream` with decoupled `max-age=3600` / `Vercel-CDN-Cache-Control: s-maxage=604800`, `maxDuration = 120`, and `supportsCancellation: true`; shorten isolate caches ahead of `unstable_cache` (`metadata-cache`, `reader-layout-utils`, `translation-cluster-index`, `seo-hub-data`) from `24h` → `5m` and `serverProfileCache` from `5m` → `15s`; tag `bookarium-content-metadata-v1` and `bookarium-reader-book-v4` per-ID (`book:<id>` / `cover:<id>`) and extend `cache-purge.yml` with `purge_books_metadata`, `purge_sitemap`, `purge_taxonomies`, and env-sanitized `custom_tags`; switch `/api/profiles/card` valid-syntax neutral cards to `s-maxage=300` + `Vercel-Cache-Tag` (`maxDuration = 15` on profile routes); align all `11` `(public)` ISR hubs and `sitemap.ts` to `revalidate = 604800` (`7d`) with Edge `/page/1` `308` redirects and `staticGenerationMinPagesPerWorker: 250`; and add `MAX_IN_MEMORY_TRANSLATION_BYTES = 1_800_000` (`ADR-016`, `ADR-033`, `ADR-080`, `ADR-084`, `ADR-086`, `ADR-092`).',
      '**Local Cache Perf, IDB Priority, SW `v12` & CI Notice Fix Batch D (`LC-04`–`LC-06`, `INFRA-04`)**: Add `store.count()` fast-path, `tx.oncomplete` settling, `1h` LRU touch, bounded `warmedCoverIds`, `clearCoverCache()`-first eviction, and singleton `openDB()` (`offline-cover-cache.ts`, `offline-storage.ts`); bump `public/sw.js` (`v11` → `bookarium-app-shell-v12`) with `< 120 KB` core icon precaching, off-root JS build-skew detection, `collectAllStaticAssetUrlsFromHtml` pruning safety, and `resetWarmedRouteShells()` on sign-out/wipe; skip redundant `useOfflineBooks` mount rescans, reuse `getOfflineBookCover()`, memoize `EXTRACTED_PASSAGES_CACHE_KEY` (`useBookPassageShuffle.ts`), and stop cross-tab theme cookie ping-pong (`useThemeStore.ts`, `preferences-cross-tab.ts`); and fix `r2-sync.yml` reconciliation key (`data?.formats`) (`ADR-069`, `ADR-086`).',
      '**GitHub Collaboration Templates & Generator Alignment Batch A (`GHT-01`–`GHT-06`, `GHT-08`)**: Remove nonexistent `triage`/`discussion` labels from `bug_report.yml` and `feature_request.yml`, add security/legal private-disclosure routing in `bug_report.yml`, expand issue-form domains (`/compendium`, `(public)` hubs & `/llms.txt`, `/u/[username]`, Fellowship, TTS, EPUB/HTML archives, Copyright `HTTP 451`) and add required Cloudflare R2 compliance checkbox; add `Rule 9` SQL rollout timing & 4-layer erasure parity, fix Pass 0.75/1/4/5/6/7 attribution & Unicode arrows, and remove stale `.husky/pre-push` note in `.github/pull_request_template.md`; refresh `good_first_issue.yml` (all 4 V8 floors, `CODEBASE_MAP.md`, `DEVELOPMENT.md`), `.github/assets/README.md` (`public/og/site.png`, exact theme hexes), `next.config.ts` JSDoc (`11` prefixes, `7d` ISR), and `scripts/generate-architecture-matrix.js` descriptions (`ADR-079`, `ADR-080`, `ADR-081`, `ADR-092`).',
      '**Dependabot React Group, Dynamic Cooldown Parsing & `.github/` Parity Batch B (`GHT-07`, `GHT-09`)**: Group lockstep `react`, `react-dom`, `@types/react`, and `@types/react-dom` inside `.github/dependabot.yml`; parse `cooldown.default-days` (`cooldownDays`) in `scripts/lib/schema-workflow-parser.js` and replace hardcoded `3-day` cooldown strings in `scripts/lib/architecture/doc-syncers.js` and `scripts/generate-architecture-matrix.js` (also surfacing per-ecosystem schedule/branch differences); track `.github/` templates, `FUNDING.yml`, and `dependabot.yml` (`T5`) in `scripts/plan-impact.js`; and add `.github/FUNDING.yml` handle alignment plus `ci.yml` `README.md`/`package.json`/`package-lock.json` PR-template parity checks in `scripts/lib/verify/pass5-docs-and-architecture.js` (`ADR-073`, `ADR-079`, `ADR-081`).',
      '**Behavioral Contract Tier Promotion & SEO/Diagram Parity Sweep**: Promote all `43` already-complete 4-tag modules (`src/lib/markdown-negotiation.ts`, `/about` & `/contact` pages, `(app)` root/account/loading/global-not-found, `5` hooks, `4` governance/security scripts, and `27` feature/Compendium components) into `TIER_2`–`TIER_4` of `scripts/lib/ast/contracts-catalog.js` (`272` → `315` protected, zero source JSDoc churn) and align `scripts/lib/architecture/slice-builders.js` (SEO matrix), `scripts/lib/architecture/diagrams.js` (Diagram 16: `/about`, `/contact`, `/llms.txt`, `11` `(public)` prefixes, `7d` sitemap ISR, scoped Markdown), `scripts/generate-architecture-matrix.js` (`src/lib/` role), `docs/INFRASTRUCTURE.md`, and `README.md` (`ADR-079`, `ADR-081`, `ADR-092`, `ADR-093`).',
      'Apply open Dependabot updates (`#70`–`#73`): bump `@types/react` (`^19.3.2` → `^19.3.4`), `@supabase/supabase-js` (`^2.119.2` → `^2.121.0`), `@vitejs/plugin-react` (`^6.3.1` → `^6.4.0`), and `framer-motion` (`^15.0.2` → `^15.0.3`) (`ADR-080`).',
    ],
    Refactored: [],
    Fixed: [
      'Pass `--latest=false` on `catalog-sync.yml` `gh release create catalog-cache` so the permanent data-snapshot release never displaces official `vX.Y.Z` app releases as GitHub\'s "Latest" badge (`ADR-079`).',
      '**Batch A1 — Auth Callback, Rich Reader Parity & Offline PWA Resilience (`next.config.ts`, `src/proxy.ts`, `src/app/auth/callback/route.ts`, `BookReaderClient`, `ReaderSurface`, `EpubContentRenderer`, `ReaderControls`, `ReaderOverlaysHost`, `useReaderSpeechOrchestrator`, `useReaderBookIdentity`, `public/sw.js`, `ServiceWorkerRegister`, `src/app/(app)/error.tsx`, `live-server-probe.js`)**: Switch `/auth/verify` to `Referrer-Policy: origin` and accept `Origin: null` (`Sec-Fetch-Site: same-origin`) plus reverse-proxy forwarded hosts in `POST /auth/callback`; flatten full `.epub`/`.html.zip` chapter blocks & prose in Continuous Scroll mode with scroll-top reset and speech parity; emit synchronized virtual block/`<br>` spaces and inherited `lineHeight` in `EpubContentRenderer` (plus `onImageLoad`, overlap ring, display-name badge, adjust/hint parity); probe offline IndexedDB `contentFormat`, isolate mismatched cached `/read/<id>` SSR props, sync `document.title`, protect `/read/*`, `/compendium`, and `/account` SW shells with build-skew refresh/pruning, and add one-time online `ChunkLoadError` recovery (`ADR-022`, `ADR-073`, `ADR-089`, `ADR-091`, `ADR-093`).',
      '**Batch B (`F-03`) — Multi-Device Cloud Sync Data-Loss Prevention (`bookshelf-outbox`, `bookshelf-cloud-sync`, `useBookshelfStore`, `annotation-cloud-sync`, `auth-profile-sync`, `usePreferencesStore`, `preferences-sync`)**: Compare tombstone timestamps vs. remote `created_at` (`shouldTombstoneDeleteRemoteRow`) so newer re-saves/re-favorites win and confirmed tombstones prune immediately online when not in flight; pre-fetch `user_book_curation`, `user_annotations`, and `get_own_profile()` before flushing timestamped offline edits so stale outbox items never clobber newer remote state; prevent cleared-curation resurrection via `lastCurationSyncAt`; and reconcile `customDefaultsUpdatedAt` independently from active typography `updatedAt` (`ADR-005`, `ADR-013`, `ADR-019`, `ADR-068`, `ADR-069`, `ADR-072`, `ADR-086`).',
      '**Batch B (`F-06`) — `localStorage` `partialize`, Tombstone Caps & `QuotaExceededError` Recovery (`safe-storage`, `providers`, `useAnnotationStore`, `useBookshelfStore`, `useReaderStore`)**: Add `partialize` + `onRehydrateStorage` cleanup across all 3 high-growth stores (excluding transient `fellowAnnotations`, `isFellowMarginaliaTruncated`, `isSyncing`, `isOpen`, `isMobileTrayOpen`, and multi-KB `CatalogBook.quotes` while keeping `subjects`/`bookshelves` and capping tombstones at `500`); detect `QuotaExceededError` in `safeLocalStorage.setItem`, run one non-destructive emergency compaction of rebuildable caches before retrying, and emit throttled `bookarium:storage-quota-exceeded` driving a dismissible `role="alert"` banner in `Providers` (`ADR-003`, `ADR-069`, `ADR-080`).',
      '**Batch B (`F-08`) — PostgREST Pagination, Tie-Breakers, `200`-UUID Batching & Additive Habits Sync (`bookshelf-shelf-crud`, `reader-cloud-sync`, `fellowship-cloud-sync`, `fellow-marginalia-sync`, `useNotebookViewController`, `NotebookView`, `useHabitsStore`)**: Paginate `executeDeleteCloudBookshelf` / `reader_circles` / `symposium_sessions` past `1,000` rows and chunk upserts/`in()` deletes at `500` rows; chain duck-typed secondary PK `.order()` tie-breakers (`book_id ASC` / `id ASC`); skip local-only bookmark pruning when `reading_progress` hits `5,000` rows; chunk `get_fellow_profiles` RPC calls into `200`-UUID batches; surface a `fellow-marginalia-truncation-notice` at `5,000` shared notes; and add `lastHabitsSyncAt` + `pendingReadingSeconds`/`pendingListeningSeconds` additive multi-device delta merging, LWW `(annualGoal, annualGoalYear)` clamped `[1970, 2100]`, and `5,000`-date `activeDates` clamping (`ADR-014`, `ADR-027`, `ADR-055`, `ADR-068`, `ADR-080`, `ADR-086`).',
      '**Batch C (`F-10`) — WCAG 2.2 AA Contrast, Keyboard Guards, ARIA & Virtual SPA History (`useCatalogFilters`, `useReaderKeyboardShortcuts`, `BookReaderClient`, `HeroFeaturedBook3D`, `CursorTooltip`, `ReaderRowBookmark`, `globals.css`, `library-tokens`, `Navbar`, `EditorialUnderlineTabs`, `AccountBottomDock`, `AccountHabitsCard`, `CollectionBottomDock`, `NotebookFilterStrip`, `ReaderAnnotationsDrawer`, `TextHighlightPopover`)**: Push browser history on view/page transitions (`replaceState` for search/filter edits); guard reader shortcuts against modifiers, `contentEditable`, overlays, and scroll mode while announcing turns via polite `aria-live`; replace nested `HeroFeaturedBook3D` `role="button"` with a sibling pin toggle + `inert` closed spread; add `role="tooltip"`, keyboard `focusin`/`focusout`/`Escape` tooltips, `End` key + pointer/mouse dedupe on `ReaderRowBookmark`, and `>= 24×24 px` targets; and upgrade `:root`/`.dark`/`.sepia` `--primary`/`--destructive`/`--input` + `amber-700` badge tokens to WCAG 2.2 AA (`ADR-080`).',
      '**Batch C (`F-12`, `F-13`) — 3-Way `--webpack` Parity, Lazy Overlays/Views, Static `(public)` Legal Pages & Lightweight `/auth/verify` (`package.json`, `next.config.ts`, `src/proxy.ts`, `src/app/providers.tsx`, `src/app/(public)/{privacy,terms,copyright}/*`, `HomeOverlays`, `HomeClient`, `TypewriterPlaceholder`, `useFellowshipStore`, `Navbar`, `sast/*`, `live-server-probe`, `contracts-catalog`, `plan-impact`)**: Align `"build"` to `next build --webpack`; latch dynamic `HomeOverlays` + lazy `NotebookView`/`BookmarksView` with online idle pre-warming; swap `TypewriterPlaceholder` to `usePrefersReducedMotion`, drop `framer-motion` from `Navbar`, and add primitive `selectIncomingInviteCount`; relocate `/privacy`, `/terms`, and `/copyright` into `src/app/(public)/` (`revalidate = false`, `9` `publicIsrPrefixes`, `signInHref="/?auth=sign_in"`); and short-circuit heavy auth/sync/SW effects on `/auth/verify` while consuming `?auth=sign_in` (`ADR-080`, `ADR-092`).',
      '**Batch D (`F-09`) — Fellowship Private-Handle Masking, `24h` Decline Cooldowns, Symposium Throttling & Live Companion Lifecycle (`supabase/schema.sql`, `fellowship-mutations`, `fellowship-cloud-sync`, `useFellowshipStore`, `useReaderCloudSync`, `useReaderHabitTelemetry`, `ReaderAnnotationsDrawer`, `ReaderOverlaysHost`, `BookReaderClient`)**: Mask unconnected private profiles as `\'not_found\'` in `invite_scholar_by_username(TEXT)`; reuse `invite_rate_limit_events` (`7-day` pruning, `bookarium.account_erasure` bypass) for `24h` post-decline cooldowns and `symposium_sessions` `10/15m` & `3/15m` insert throttling (`P0001` error mapping); auto-promote dual-`100%` symposiums to `\'completed\'` in `enforce_fellowship_update_guard()` with `.select().maybeSingle()` store sync; add `60s` visible-tab active-Symposium polling, manual `drawer-refresh-fellows-btn`, and FIFO-capped persisted `dismissedSymposiumMilestones` (`ADR-055`, `ADR-068`, `ADR-080`, `ADR-086`, `ADR-087`).',
      '**Batch D (`F-11`) — Accent-Insensitive Weighted FTS, Transliteration/Prefix Rescue & Calibrated Facet Counts (`supabase/schema.sql`, `smart-search`, `supabase-query-builder`, `supabase-provider`, `curated-fallback`)**: Provision `extensions.unaccent` with 2-arg `SET search_path = \'\'`-safe `books_search_vector_trigger()` weighting (`A` positional `title`, `B` `authors`+`translators`, `C` `subjects`+`bookshelves` + one-time conditional backfill); add `foldSearchDiacritics`, `CLASSICAL_AUTHOR_TRANSLITERATION_GROUPS` / `expandSearchTokenVariants`, `buildCatalogSearchTsQuery`, zero-result `page === 1` GIN prefix rescue, and `matchesSmartSearch` in `curated-fallback.ts`; and calibrate `query_books_by_facet(...)` via `MAX(us_book_count) >= 3000` gating and a bounded `LIMIT 600` overlap/jurisdiction retention sample (`ADR-080`, `ADR-086`, `ADR-091`).',
      '**Batch E (`F-07`, `F-15`, `F-16`) — FRBR `P629` Translations, Server Observability & Edge Route Hardening**: Traverse Wikidata `wdt:P629` edition→work links with retries, catalog-authoritative `languages[0]`/`is_original`, omnibus/author defenses, stale pruning, and compact 4-tuple `bookarium-translation-index-v2` (`50,000` rows, `464` → `465` suites); add `src/instrumentation.ts` sanitized `onRequestError` logs, typed `r2-client.ts` error logs, `catalog-sync.yml` `90m` timeout / decoupled `--hard-delete` purge / Sunday failure alert, `cache-purge.yml` `purge_book_og`, bulk `book-og` purge tags, and `256 MiB` snapshot pre-write guard; enforce `guardScraperBotRequest` across proxy-excluded API/OG/cover routes, production `upgrade-insecure-requests` on `(public)` ISR CSP, scanner-safe `GET /auth/callback?token_hash=` exemption, and `TRUSTED_PROXY_HOPS` (`ADR-010`, `ADR-022`, `ADR-073`, `ADR-085`, `ADR-086`, `ADR-092`).',
      '**Batch F (`F-18`) — Compiled Security/SW/Feed Doc Parity & Query Test `act(...)` Cleanup (`doc-syncers.js`, `slice-builders.js`, `pass5-docs-and-architecture.js`, `generate-contracts-docs.js`, `useBooks.test.ts`, `useRichBookArchive.test.tsx`, `README.md`, `docs/INFRASTRUCTURE.md`)**: Fix compiled `isDisallowedScraperBotUserAgent` docs from `cacheable 403 s-maxage=86400` to `non-cacheable 403 private, no-store, max-age=0` and `6` → `9` `(public)` prefixes; update stale `v10`, `gzip-passthrough`, and feed-transport prose; widen Pass 5 SW version parity across `README.md` and `docs/INFRASTRUCTURE.md`; link `src/test/service-worker.test.ts` for `public/sw.js` in `docs/contracts/edge-and-api.md`; and unmount/clean up mounted hooks before `useJurisdictionStore.setState(...)` in `useBooks.test.ts` and `useRichBookArchive.test.tsx` (`ADR-081`).',
      '**Pre-Push Code-Quality & Regression Fixes (`CQ-1`–`CQ-4`, `CQ-6`–`CQ-11`, `CQ-13`–`CQ-23`)**: Return empty past `p_offset > 2400` and use `idx_books_readable_download_count` `reltuples` fallback in `query_books_by_facet()`; wrap `enforce_user_row_quota()` + 9 triggers in atomic `BEGIN; ... COMMIT;`; lock `id`/`created_at` in `enforce_bookshelf_immutability()` and polish deletion/invite MVCC order & GUC resets; wrap `signOut()` calls in `Navbar`/`account/page` with `global_signout_partial` alert banner; switch `TurnstileWidget` to `strategy="lazyOnload"`; expand `/auth/verify` warning (`email` + recovery param) and `/auth/confirm-deletion` race/offline/timeout guards; cancel orphaned coalesced R2 streams; add canonical origin to `/api/profiles/revalidate`; tighten `TRUSTED_PROXY_HOPS`/`Host`, case-insensitive telemetry stripping, `approval-gate.js` `set -e` ordering, `sync-gutenberg-catalog.js` redirect/body-cancel handling, comment-stripped job-scoped `workflow_run` SAST, and zero-indent YAML list parsing (`ADR-005`, `ADR-022`, `ADR-073`, `ADR-080`, `ADR-081`, `ADR-086`).',
      'Fix `scripts/purge-vercel-cache.js` master CI unconfigured-skip test failure (`TypeError: logger.warn is not a function`): include `GITHUB_ACTIONS` and `GITHUB_REF` inside injected `deps.env` instead of reading global `process.env`, and guard `logger.warn` with a `logger.log` fallback (`ADR-080`).',
      '**Compendium UI/UX Polish Batch A (`COMP-1`–`COMP-5`: `CompendiumClient`, `CompendiumArchivePanels`, `CompendiumAuthorBibliographyView`, `CompendiumBookDossier`, `CompendiumPublicDomainPassport`, `CompendiumDossierActionRail`)**: Remove the out-of-place Directory `"Back to Catalog"` link and redundant header `border-b`, match `<main>` padding (`py-6 sm:py-12`) with compact `<SectionHeader />` copy (`REFERENCE ATLAS • PUBLIC DOMAIN` / `Literary Compendium`), and add `pb-20` bottom-dock clearance; fix 4 Sepia contrast gaps (`sepia:text-amber-300` / `sepia:text-emerald-300`); clear `query` on directory tab switches and render shared `<CompendiumEmptyFilterState />` cards (with `Reset filters`) across all 6 filterable tabs; and unify `shadow-booksaw hover:shadow-booksaw-hover` elevation, `flex flex-col justify-between` card alignment, `xl:grid-cols-4` taxonomy grid density, and `rounded-lg` dossier rail buttons (`ADR-080`, `ADR-093`).',
      '**Compendium Copy, Mobile Ergonomics & A11y Polish Batch C (`COMP-9`, `COMP-10`)**: Add `formatEraYearRange` (`800 BCE–500`) and `selectHubSiblingEntries` (`src/lib/seo-hubs.ts`) across `(public)` era/collection/author hubs and Compendium Eras cards; fix singular `volume` pluralization, `Languages` KPI full-catalog sub-label, `"Public Author Page →"` wording, `?author=` subtitle, capped-48 notice, `/popular` breadcrumb deduplication, context-aware `Browse All <Directory>` CTA, and plain-text academic citations (zero `*` asterisks); hide the mobile `<640px` A–Z wall and empty scroll-top `Historical Eras` dock, align `Pages` labels and `Filter dated authors…` placeholder, upgrade `h1`→`h2` heading hierarchy, donut slice contrast, `h-9` pagination buttons (hiding `Prev`/`Next` on 1-page lists), icon `title` tooltips, `focus:outline-hidden`, and `<Skeleton />` loading states (`ADR-016`, `ADR-036`, `ADR-080`, `ADR-090`, `ADR-091`, `ADR-093`).',
      '**Full-Project Code-vs-Doc Drift Remediation (`DRIFT-01`–`DRIFT-25`)**: Clear `sessionStorage[\'bookarium-chunk-reload-path\']` inside `wipeDeviceStorage: true` teardown (`useAuthStore.ts` + co-located test) with `/privacy` and `AccountGuestWorkspace` disclosure parity; align `9` `src/` `@scope`/`@invariant` contracts (`seo-hub-data`, `metadata-cache`, `CompendiumClient`, `DiscoveryHubView`, `TurnstileChallengePanel`, `CompendiumBottomDock`, `CompendiumBookDossier`, `AppShellChromeProvider`, `src/proxy.ts`); fix `6` upstream doc generators (`diagrams.js`, `slice-builders.js`, `doc-syncers.js`, `generate-architecture-matrix.js`, `generate-roadmap.js`, `ast-parser.js`), active ADRs/`docs/DECISIONS.md` titles, statuses, & exact slice sizes, and `8` static guides/templates (`README.md`, `docs/INFRASTRUCTURE.md`, `CONTRIBUTING.md`, `docs/PIPELINE_GUIDE.md`, `docs/GITHUB_ACTIONS.md`, `.agents/AGENTS.md`, `.agents/PLAN_TEMPLATE.md`, `.github/pull_request_template.md`) (`ADR-015`, `ADR-016`, `ADR-022`, `ADR-040`, `ADR-044`, `ADR-069`, `ADR-073`, `ADR-079`, `ADR-080`, `ADR-081`, `ADR-082`, `ADR-084`, `ADR-085`, `ADR-086`, `ADR-087`, `ADR-091`, `ADR-092`, `ADR-093`).',
      '**Local Cache Correctness Batch B (`LC-01`, `LC-02`, `LC-03`)**: Move `useRichBookArchive` `blob:` URL revocation from component unmount to `QueryCache` `removed`/replacement subscriptions so remounted `.epub`/`.html.zip` editions and React StrictMode keep inline images intact; centralize `buildBookContentQueryKey` (4-tuple normalized country key) and `isCorruptedBinaryBookText` inside `src/lib/book-metadata.ts` (re-exported from `useBookContent.ts`) and adopt both across `useOfflineBooks.downloadBook()` and `book-export-runner.ts` to eliminate duplicate multi-MB fetches and orphaned cache entries; and stop swallowing `!response.ok` outages in `useCatalogTaxonomies`, `useAuthorStats` (adding `60s` `staleTime` for pending `stats: null` rollups), and Tier-1 `useBookTranslations` (`ADR-010`, `ADR-020`, `ADR-080`, `ADR-086`, `ADR-089`, `ADR-091`, `ADR-093`).',
      'Avoid clean-runner GitHub CI 15s timeouts in `scripts/lib/ast/architecture-catalogs.test.ts` by adding an opt-out `{ includeLayerBreakdown = true }` flag to `extractTestHarnessCatalog` (skipping the uncached 471-file Babel AST loop when asserting live `vitest.config.mts` suite counts while preserving default generator behavior and temp-dir unit coverage), and route `compendium-stats-helpers`, `compendium-collection-stats`, and `compendium-corpus-stats` into `PURE_NODE_LIB_SUITES` in `vitest.config.mts` (`ADR-079`, `ADR-080`).',
    ],
    Security: [
      '**Security Audit Batch A (`SEC-1`, `SEC-2`, `SEC-11`, `SEC-12` item 1) — `/auth/verify` Telemetry Token Guard, Guaranteed Local Sign-Out Fallback & Shared-Browser Cleanup (`src/app/providers.tsx`, `src/stores/useAuthStore.ts`, `src/hooks/useAccountSessionsManager.ts`)**: Suppress `@vercel/analytics/next` alongside `@vercel/speed-insights/next` on `/auth/verify` and sanitize telemetry `beforeSend` events via `sanitizeVercelTelemetryEvent` (dropping `/auth` and `/auth/*` routes and stripping `token_hash`/`token`/`code`/`type`/`next`/`access_token`/`refresh_token` query params and auth hash tokens); inspect `extractSupabaseError` on `supabase.auth.signOut({ scope })` with a guaranteed `{ scope: \'local\' }` cookie-clearing fallback whenever `{ scope: \'global\' }` returns an error or throws in `signOut(\'global\')` and `deleteAccount()`; reset `customDefaultsUpdatedAt` on non-wipe sign-out; and clear in-memory `sessionsCache` via `clearAccountSessionsCache()` and `finally`-scoped eviction in `useAccountSessionsManager` (`ADR-005`, `ADR-022`, `ADR-072`, `ADR-080`, `ADR-086`, `ADR-092`).',
      '**Security Audit Batch B (Part 1 — Edge API, CSRF, Geo-IP, Abort & CSP: `SEC-3`, `SEC-7`, `SEC-8`, `SEC-13`, `SEC-14`)**: Add rightmost-hop `resolveTrustedRequestOrigin` and strict `isSameOriginBrowserRequest` (`src/lib/api-utils.ts`) used by `POST /api/profiles/revalidate` (JSON `415` check + `get_public_profile_by_username` vacated-handle verification blocking cross-user cache-purge IDOR) and `POST /auth/callback`; map anonymous/Tor geo codes (`T1`/`A1`/`A2`) explicitly to `\'XX\'` (`LIFE_70`) in `src/lib/country-resolver.ts`; decouple coalesced R2 text fetches in `/api/books/content` via an internal `AbortController`; remove plaintext `cspNonce`/`CspNonceContext` serialization from `(app)/layout.tsx`, `providers.tsx`, and `TurnstileWidget.tsx`; and add an active-session switch warning on `/auth/verify` (`ADR-022`, `ADR-033`, `ADR-036`, `ADR-042`, `ADR-073`, `ADR-082`, `ADR-086`, `ADR-092`).',
      '**Security Audit Batch B (Part 2 — CI, CLI Feeds & Hook Hardening: `SEC-9`, `SEC-10`, `SEC-15`, `SEC-17`)**: Harden `sync-gutenberg-catalog.js` official HTTPS feed fetches with `redirect: \'manual\'` + `ALLOWED_OFFICIAL_PG_FEED_HOSTS` (`<= 3` hops); tighten `approval-gate.js` hook validation to a strict end-anchored allowlist grammar (banning single pipes, `set +o errexit`, `exit`, and command substitution); and gate `release.yml` `check-release` at job level on `head_repository.full_name == github.repository` (with matching SAST check in `supply-chain-and-workflows.js`) plus independent job-output SHA-256 verification across `release.yml` (`notes_sha256`) and `catalog-sync.yml` (`snapshot_sha256`) (`ADR-079`, `ADR-080`, `ADR-081`).',
      '**Security Audit Batch C (`SEC-4`, `SEC-5`, `SEC-6`, `SEC-12` items 2–4) — PostgreSQL RLS, RPC & Trigger Hardening (`[RUN BEFORE PUSH]`)**: Close private renamed-handle oracle and shared `uid:` rate-bucket leak in `invite_scholar_by_username(TEXT)`; add `SET statement_timeout = \'2s\'`, `p_offset` cap `<= 2400`, and `\'en\'` B-Tree fast path to `query_books_by_facet()`; convert all 9 `enforce_user_row_quota()` triggers to `REFERENCING NEW TABLE AS inserted_rows FOR EACH STATEMENT` ($O(N)$ vs. $O(N^2)$) with `schema-workflow-parser.js` support; purge target-side `invite_rate_limit_events` UUID markers in `delete_current_user()`; add `cancel_account_deletion_challenge()` wired into `/auth/confirm-deletion`; and lock `bookshelves.is_default`/`user_id` via `enforce_bookshelf_immutability()` (`ADR-005`, `ADR-035`, `ADR-055`, `ADR-072`, `ADR-080`, `ADR-086`, `ADR-087`).',
      'Resolve GitHub CodeQL High alerts `#12` and `#13` (`actions/cache-poisoning/poisonable-step`) in `.github/workflows/release.yml`: move `CHANGELOG.md` extraction (pure POSIX `awk` + `sha256sum`, zero repo code execution) and artifact upload into `check-release`, run `verify` strictly on manual/tag dispatches against immutable triggering `github.sha` (removing dynamic `ref:` checkout and `cache: \'npm\'`), and gate `publish` on `needs: [check-release, verify]` verifying `needs.check-release.outputs.notes_sha256` (`ADR-079`, `ADR-081`).',
      'Bump `minimatch@^11.0.0` override in `package.json` (`^11.0.10` → `^11.0.25`, dev-only transitive dependency) to remediate `GHSA-p9q2-3w37-w9wr` (`CWE-407`, moderate) and return `npm audit --json` to `0` total advisories across the full tree (`ADR-080`).',
      '**Live Infrastructure & Bot Shield Batch A (`INFRA-01`, `INFRA-05`)**: Pin live Vercel `nodeVersion` (`26.x` → `24.x`) to match CI; stage live Vercel WAF updates (Rule 3 `meta-webindexer` `deny`, Rule 1 `/covers/` `120 req/60s`, Rule 4 `/compendium` `60 req/60s`, Rule 5 `Throttle Amzn-SearchBot` `15 req/60s` fixed_window per IP); expand `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`24` → `25`, adding `meta-webindexer`) across `src/lib/api-utils.ts`, `src/app/robots.ts`, and living architecture/security docs; and add an explicit `Amzn-SearchBot` `robots.ts` rule keeping canonical pages indexed while disallowing `/covers/` (`ADR-016`, `ADR-090`, `ADR-092`).',
      '**Cybersecurity Audit Batch A (`SEC-H1`, `SEC-H2`, `SEC-L13`)**: Preserve `hero.translators` in `getFeaturedHeroFallback` and remove configured-Supabase `FEATURED_HERO_BOOKS` rescue inside `resolveBookMetadataStatus` (`src/app/api/books/content/metadata-cache.ts`) so missing rows fail closed (`not_found` negative-cached) and transient DB outages return `unavailable` (`503 no-store`) instead of poisoning 7-day Edge CDN caches with restricted translations; lock all 6 secret-bearing `workflow_dispatch` workflows (`.github/workflows/{catalog-sync,r2-sync,quotes-sync,translations-sync,cache-purge,r2-content-scan}.yml`) strictly to `if: github.ref == \'refs/heads/master\'` with matching SAST enforcement in `scripts/lib/sast/supply-chain-and-workflows.js`; harden `isRdfCopyrightedNotice` (`scripts/lib/catalog/rdf-csv-parsers.js`) against negated public-domain and mixed copyright phrases; and parameterize `enforceBookAssetJurisdictionGate` (`cacheTagScope`) so cached `HTTP 451` `/og/books/[file]` responses carry `Vercel-Cache-Tag: book-og,book:<id>` (`ADR-036`, `ADR-073`, `ADR-081`, `ADR-083`, `ADR-085`, `ADR-092`).',
      '**Cybersecurity Audit Batch B (`SEC-M1`, `SEC-M2`, 2-step SQL rollout: `Step 1 [RUN BEFORE PUSH]` + `Step 2 [RUN AFTER PUSH]`)**: Inline active `auth.sessions` verification across all `9` authenticated `SECURITY DEFINER` RPCs (`supabase/schema.sql`) and clamp `extractSupabaseSessionExpiresAtMs` to `Math.min(expires_at, jwt.exp)` (`src/lib/supabase/middleware.ts`); add rate-limited `public.update_scholar_username(TEXT)` (`10/15m` committed `uname:%` tracking in `invite_rate_limit_events`, excluded from Reader Circle counters), revoke direct `profiles` `UPDATE (username)` (`14` → `13` columns), add `database.types.ts` parity, and route all username mutations through `applyProfilePatch` (`src/lib/auth-profile-sync.ts`, `PGRST202` legacy fallback) (`ADR-005`, `ADR-033`, `ADR-035`, `ADR-072`, `ADR-080`, `ADR-086`, `ADR-087`).',
      '**Cybersecurity Audit Batch B (`SEC-M4`, `SEC-L2`, `SEC-L3`, `SEC-I1`)**: Eliminate `COUNT(*) OVER()` full-sort DoS on `\'en\'` (`>= 500` empty, native B-Tree) and `>= 3,000`-row massive shelves (`> 1200` empty) in `query_books_by_facet()`; freeze `symposium_sessions.book_title` post-acceptance and completed progress in `enforce_fellowship_update_guard()`; remove the `-5s` backward `amr` grace window in `delete_current_user()`; and guard `get_public_reading_habits()` against BC date underflow (`>= DATE \'1970-01-01\'`) (`ADR-005`, `ADR-033`, `ADR-086`, `ADR-087`).',
      '**Cybersecurity Audit Batch C (Part 1 — Auth, Telemetry, Cache & Erasure: `SEC-M3`, `SEC-M6`, `SEC-M7`, `SEC-L1`, `SEC-L4`, `SEC-L8`, `SEC-L9`, `SEC-L10`, `SEC-I3`)**: Call non-blocking `signOut({ scope: \'others\' })` after `updatePassword` commits (`otherSessionsRevoked` feedback, sessions cache clear & cross-tab broadcast); warn unconditionally on `/auth/verify` including `recovery` regardless of `?next=`; add monotonic reset epochs + `AbortController` to `offline-cover-cache.ts`; settle `clearAllOfflineBooks()` on `transaction.oncomplete`/`onabort` and propagate `cover_cache` errors; clear `sessionStorage` recovery keys, `canonicalIndexMapCache`, `clientBookHydrationCache`, `coverPaletteCache`, and legacy `bookarium-covers-v1`; strip `deletion_requested_at` via `sanitizePersistedAuthProfile`; suppress telemetry across `/auth/*` and expand stripped params; and tighten `resolveBookCoverUrl` to allowlisted relative asset paths and same-origin `blob:` URLs (`ADR-005`, `ADR-020`, `ADR-022`, `ADR-070`, `ADR-072`, `ADR-080`, `ADR-082`, `ADR-086`).',
      '**Cybersecurity Audit Batch C (Part 2 — EPUB/Archive & Service Worker: `SEC-M5`, `SEC-L5`, `SEC-L6`, `SEC-L7`)**: Migrate `unzipBoundedArchive` (`src/lib/epub/epub-reader.ts`) to streaming `fflate.Unzip` (`UnzipInflate`/`UnzipPassThrough`, `256 KiB` slices) enforcing live unpacked byte bounds and `MAX_ARCHIVE_DEFLATE_RATIO = 100` (`> 1 MiB` unpacked), cap OPF-less fallback spines at `500`, isolate `el.namespaceURI` HTML/SVG/MathML tags, add `ALLOWED_RENDER_ATTRS` in `EpubContentRenderer.tsx`, and strip `data-epub-target-doc` on export; harden `public/sw.js` (`bookarium-app-shell-v12`) with strict `event.origin` checks, `no-cache`/`Vary: *`/`text/markdown` non-caching, exact `/auth`/`/api`/`/covers`/`/og` bypasses, and non-navigation `Accept: text/markdown` root pass-through (`ADR-016`, `ADR-017`, `ADR-018`, `ADR-073`, `ADR-080`, `ADR-089`).',
      '**Cybersecurity Audit Batch D (`SEC-H3`, `SEC-M8`, `SEC-M9`, `SEC-M10`, `SEC-L11`, `SEC-L12`, `SEC-L14`)**: Add `R2_STREAM_IDLE_TIMEOUT_MS` (`15s`) + `externalSignal` abort teardown to `fetchR2BookTextStream` (`src/lib/r2-client.ts`); isolate nonexistent taxonomy slugs in `60s` `256`-entry negative-hit LRUs (`src/app/api/books/taxonomies/route.ts`); export `validateCatalogQueryParams` failing malformed `/api/books` enum/boolean params closed (`400 no-store`); enforce streamed `2048`-byte body capping (`413`), caller-profile verification, and per-user rate limiting in `POST /api/profiles/revalidate`; align `parseContentAssetTarget` to rightmost `x-forwarded-host` + `NEXT_PUBLIC_SITE_URL`; and harden live Vercel R2 `preview` scoping, staged WAF rules, and GitHub security settings (`ADR-016`, `ADR-022`, `ADR-033`, `ADR-080`, `ADR-082`, `ADR-086`, `ADR-091`, `ADR-093`).',
    ],
  },
};

// Exhaustive milestone catalog adhering to Keep a Changelog 1.0.0 & SemVer
const ACTIVE_RELEASES = [
  {
    version: '2.9.205',
    date: '2026-12-26',
    title: 'User Settings Completeness, Resilient Preferences Sync & Public Profile Cache Revalidation',
    sections: {
      Added: [
        'Add authenticated, same-origin `POST /api/profiles/revalidate` (`ROUTES.API_PROFILE_REVALIDATE`, `profileRevalidateRateLimiter`: `20 req/min`, CSRF-checked, deriving caller handle via `get_own_profile()` + optional validated `previousUsername`) to surgically evict `serverProfileCache` (`evictServerProfileCache`), `scholar-profile:<handle>` / `scholar-card:<handle>` Data Cache tags (`{ expire: 0 }`), and `/u/<handle>` layout caches; add zero-network cross-tab `storage` preference sync (`src/lib/preferences-cross-tab.ts`, mounted in `src/app/providers.tsx`); and add `<AccountLibraryDefaultsSubPanel />` exposing cloud-synced Catalog (`grid`/`shelf`, `6`/`12`/`24`), Bookshelf (`shelf`/`grid`), and Compendium (`pagination`/`load_more`, `12`/`24`/`48`) defaults inside `/account` (`ADR-022`, `ADR-033`, `ADR-080`, `ADR-086`, `ADR-093`).',
      ],
      Changed: [
        'Lower `/api/profiles/card` public Edge TTL from `24h` to `5m` (`max-age=300, s-maxage=300, stale-while-revalidate=3600`, `Vercel-Cache-Tag: scholar-card,scholar-card:<handle>`) while retaining `24h` Edge shielding on neutral/private fallbacks; expand `ScholarPreferencesSnapshot` to `19` cloud-synced keys (`bookshelfViewMode`, `catalogViewMode`, `catalogPageSize`, `compendiumBrowseMode`, `compendiumPageSize`) while keeping `speechVoiceURI` strictly device-local across `usePreferencesStore`, `preferences-sync.ts`, `ConnectedAccountPreferencesSection.tsx`, and `BookReaderClient.tsx`; and expose the Guest Preferences & Local Habits workspace (`guest-online-workspace` + bottom dock) to online guests in `AccountGuestWorkspace.tsx` and `account/page.tsx` without duplicating `OfflineStorageLimitCard` (`ADR-033`, `ADR-069`, `ADR-072`, `ADR-080`, `ADR-086`).',
      ],
      Fixed: [
        'Wire `clearPublicScholarProfileCache()` into `auth-profile-sync.ts` public/visibility mutations and `useAuthStore.ts` `clearLocalUserStores()`, and enqueue transient online preferences-only write failures (`isPreferencesOnlyPayload`) into `pendingProfileUpdates` with `profileSyncController.invalidateCooldown(user.id)` so reconnect and visibility syncs recover cleanly (`ADR-033`, `ADR-072`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.204',
    date: '2026-12-26',
    title: 'Compendium Touch-Swipe Ergonomics & Mobile Filter-Bar Parity',
    sections: {
      Fixed: [
        'Remove unnecessary `data-no-swipe="true"` guards from the wrapped A–Z initial-letter jump bar (`CompendiumDirectoryFilterBar.tsx`) and outer `CompendiumAuthorStats.tsx` `<section>` (keeping `EditorialUnderlineTabs` and `CompendiumBottomDock` protected), refine `useMobileViewSwipe.ts` (`isSwipeSuppressedTarget`) so native `<select>` controls and unfocused `<input>`/`<textarea>` elements permit horizontal view swipes while actively focused text fields still guard selection drags, and hide the inline `compendium-filter-form` on `< 640px` viewports (`hidden sm:flex`) for responsive parity with Bookshelf, Notebook, and Bookmarks via the always-visible `CompendiumBottomDock` + `CompendiumFilterDrawer` (`ADR-080`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.203',
    date: '2026-12-26',
    title: 'Server Data Cache, R2 Short-Circuits, Build Pacing & Service Worker Efficiency (Batch C)',
    sections: {
      Changed: [
        'Flatten nested `unstable_cache` on `/read/[id]` (`reader-layout-utils.ts`) into `bookarium-reader-book-v4` (`{ book, hasCover }`, tags `books-metadata,catalog,covers`) paired with sibling top-level `bookarium-translation-index-v1` + cluster-shared `bookarium-reader-translation-books-v1` while warming `getSharedBookMetadataCache()`; set `staticGenerationMinPagesPerWorker: 100` in `next.config.ts` so prerendered routes share 1 worker cache, add isolate taxonomy LRU/coalescing (`__bookariumSsrTaxonomiesCache`, `clearSsrTaxonomyCache`) and build-export-only transient timeout re-throws in `seo-hub-data.ts` (`ADR-016`, `ADR-080`, `ADR-086`, `ADR-091`, `ADR-092`).',
        'Cache confirmed R2 cover `not_found` `404` responses at the Edge (`CONTENT_COVER_NOT_FOUND_CACHE_CONTROL`: `s-maxage=86400`, `Vercel-Cache-Tag: covers,cover:<bookId>`) with a `5m` isolate negative LRU (`__bookariumCoverNotFoundCache`, `clearCoverNotFoundCache`) and `coalesceInFlight` (`cover-asset.ts`, keeping `unconfigured`/`502` `no-store`); short-circuit guaranteed-`404` R2 `GET`/`HEAD` calls on incompatible `contentFormat` (`api/books/content/route.ts`); add `coalesceInFlight` + `24h` `bookarium-content-metadata-v1` (`metadata-cache.ts`) and `300s` `bookarium-public-scholar-summary-v1` (`profile-layout-utils.ts`) (`ADR-016`, `ADR-033`, `ADR-036`, `ADR-082`, `ADR-084`, `ADR-086`).',
      ],
      Fixed: [
        'Extend `public/sw.js` (`bookarium-app-shell-v10` -> `bookarium-app-shell-v11`, synced across `/privacy`, tests, and guides) cache-first matching to `.svg`/`.ico` with `{ ignoreSearch: true }` fallback for precached `?v=4` icons, and canonicalize comma-separated `ids` ascending inside `supabase-provider.ts` `searchCacheKey` (`ADR-080`, `ADR-086`, `ADR-091`).',
      ],
    },
  },
  {
    version: '2.9.202',
    date: '2026-12-26',
    title: 'Client Cloud Sync, Fellow Marginalia & Query Cache Efficiency (Batch B)',
    sections: {
      Changed: [
        'Throttle `onAuthStateChange` profile syncs (`AUTH_EVENT_PROFILE_COOLDOWN_MS = 15_000`, skipping `TOKEN_REFRESHED` when `profile.id === user.id`), gate `bookarium:auth-token-refreshed` store syncs behind visible tabs and `VISIBILITY_SYNC_COOLDOWN_MS` (`300_000 ms`) with `refetchOnReconnect: false`, remove duplicate manual login `syncWithCloud` calls (`useAuthModalController.ts`), and add a `60s` bounded LRU + `5s` token-refresh cooldown in `useAccountSessionsManager.ts` (`ADR-005`, `ADR-035`, `ADR-080`, `ADR-086`).',
        'Introduce cycle-free `PASSIVE_VIEW_SYNC_COOLDOWN_MS = 120_000` (`sync-primitives.ts` re-exported via `sync-utils.ts`) across Account/Notebook/Reader/`/u/` mounts, remove the duplicate unsequenced Notebook mount `syncWithCloud` effect (`useNotebookViewController.ts`), add a `15m` `BoundedLruCache` for `get_fellow_profiles` (`fellowship-cloud-sync.ts`), and skip empty-fellowship refetches on profile edits (`auth-profile-sync.ts`) (`ADR-005`, `ADR-033`, `ADR-055`, `ADR-068`, `ADR-069`, `ADR-086`).',
      ],
      Fixed: [
        'Decouple fellow-marginalia cooldowns from personal `lastUserSyncAt` (`fellow-marginalia-sync.ts`) so Wave-1 personal syncs (`skipFellowAnnotations: true`) never silently skip Wave-2 fellow annotation refreshes; guard/coalesce `executeRestoreReadingPositionFromCloud` behind offline/session/warm-controller checks (`reader-cloud-sync.ts`); canonicalize `useBooks` / `usePrefetchNextPage` query keys (`canonicalizeUseBooksParams`); treat null-lifespan SSR `initialBook` & warm `localShelfBook` as complete (`useReaderBookIdentity.ts`); drop unowned symposium auto-heal IDs (`useCollectionAutoHeal.ts`); and add a `2m` public-profile cache + own-profile `cloudBookshelves` reuse (`usePublicScholarProfile.ts`) (`ADR-004`, `ADR-014`, `ADR-033`, `ADR-068`, `ADR-070`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.201',
    date: '2026-12-26',
    title: 'Auth & Edge Proxy Efficiency Hardening (Batch A)',
    sections: {
      Changed: [
        'Add local session expiry fast-path (`extractSupabaseSessionExpiresAtMs` + `SESSION_REFRESH_MARGIN_MS = 90_000` in `src/lib/supabase/middleware.ts`) supporting unchunked and contiguous `.0`/`.1` `base64-` JSON cookies and JWT `exp` fallback, switching near-expiry SSR rotation from `getUser()` to single-call `getSession()` while skipping `updateSession()` on all `rsc: 1` navigations including `/account` (`src/proxy.ts`) (`ADR-022`, `ADR-035`, `ADR-072`, `ADR-080`, `ADR-086`, `ADR-092`).',
        'Exclude `/.well-known/` from `src/proxy.ts` `config.matcher`, fast-reject 6 missing root metadata probes (`/ads.txt`, `/app-ads.txt`, `/humans.txt`, `/browserconfig.xml`, `/site.webmanifest`, `/sitemap_index.xml`) in `isScannerProbePathname()`, and skip CSP nonce minting (`src/lib/csp.ts`) and `bookarium-geo-country` cookie stamping on `/auth/callback` redirects while preserving `/auth/verify` protections (`ADR-022`, `ADR-080`, `ADR-092`).',
      ],
      Fixed: [
        'Seed `lastSessionCheckAtMs` and broadcast `session-verified` on clean `checkInitialUser()` resolution, add optional `minCooldownMs` to `verifyActiveSessionValidity()`, sequence `online` reconnect syncs behind `ONLINE_SESSION_CHECK_COOLDOWN_MS = 15_000` (`src/app/providers.tsx`), anchor `hasSupabaseAuthCookie()` to `SUPABASE_AUTH_COOKIE_PATTERN` (rejecting PKCE `*-code-verifier` cookies), skip unchanged `syncAuthCookieHint()` writes, stabilize `ConnectedAccountSecuritySection` `useImperativeHandle`, and align stale `60s` revocation copy with the `10m` heartbeat (`ADR-035`, `ADR-072`, `ADR-080`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.200',
    date: '2026-12-26',
    title: 'Compendium Hover-Intent Prefetch, Retry/GC Alignment & Back-Navigation Underline Reset',
    sections: {
      Fixed: [
        'Add a `120 ms` hover-intent debounce (`COMPENDIUM_PREFETCH_HOVER_DELAY_MS`, cancelled on `mouseLeave`, `click`, or unmount while keeping `onFocus` immediate) on the `Compendium` link in `Navbar.tsx` to prevent accidental mouse-through Edge prefetches, and align `prefetchCatalogTaxonomies()` (`useCatalogTaxonomies.ts`) with `retry: 0` and shared `24h` `gcTime` (`CATALOG_TAXONOMIES_GC_TIME_MS`) (`ADR-080`, `ADR-091`, `ADR-093`).',
        'Reset `optimisticView` in `AppShellChromeProvider.tsx` during React 19 render-phase `prevNormalizedPath` reconciliation so returning from `/compendium` to `/` via Browser Back or `<Link href="/">` clears the optimistic `Compendium` underline immediately (`ADR-080`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.199',
    date: '2026-12-26',
    title: 'Living Documentation, Architecture Diagrams, Behavioral Contracts & ADR Parity Sync',
    sections: {
      Changed: [
        'Fix line-anchored Mermaid fence counting (`/^```mermaid\\b/gm`) across `doc-syncers.js` and `pass5-docs-and-architecture.js` (`21` -> `20 Interactive Diagrams`), compute live `nodeSuites`/`jsdomSuites` (`136`/`320`) dynamically from `vitest.config.mts` inside `extractTestHarnessCatalog`, route `compendium/` and `layout/` suites to `Catalog & Presentation` in `generate-quality-report.js`, and promote `39` already-tested annotated modules into `TIER_2`–`TIER_4` `PROTECTED_CONTRACTED_MODULES` (`224` -> `263`) (`ADR-079`, `ADR-080`, `ADR-081`, `ADR-084`).',
        'Synchronize generator metadata, Diagrams `1`/`2`/`8`/`9`/`10`/`15`/`16`/`18`, `CODEBASE_MAP.md`, `SECURITY.md`, `ROADMAP.md`, `README.md`, `AGENTS.md`, `.agents/AGENTS.md`, `CONTRIBUTING.md`, `PIPELINE_GUIDE.md`, `GITHUB_ACTIONS.md`, and `INFRASTRUCTURE.md` with HTTPS-primary catalog feeds, SWR `invalidate-by-tags`, `dub1`/`02:17 UTC`/`24` indexes/`48` RLS policies, `RF-15` validated constraints and default-shelf `DELETE` guard, `AppShellChromeProvider`, `DiscoveryHubView` Server Component split, and Batch 7A/7B modular directories (`ADR-087`, `ADR-093`).',
        'Refresh `@scope` headers on `7` refactored script facades, fix missing `(app)` route-group `@module` tags across `8` files, add full JSDoc contract headers to `HomeClient.tsx`, `DiscoveryHubView.tsx`, `account/page.tsx`, and `loading.tsx`, untangle `ADR-087` item numbering + record `RF-15`, align `ADR-093` with `1h` taxonomy `staleTime`/mobile swipe/`12`-surface links/`AppShellChromeProvider`, and cite `ADR-087` on `v2.9.197` (`ADR-079`, `ADR-081`, `ADR-087`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.198',
    date: '2026-12-26',
    title: 'Persistent App Shell Navbar, Zero-Splash Transitions & Compendium Navigation Parity',
    sections: {
      Changed: [
        'Lift `<Navbar />` into a persistent `AppShellChromeProvider` inside `src/app/(app)/layout.tsx` (rendering strictly on primary shell paths and gracefully falling back outside the provider for isolated unit tests), giving `Catalog`, `Compendium`, `Bookshelf`, `Notebook`, `Bookmarks`, and `Account` a single mounted header with `0 ms` optimistic underline gliding while preserving `/compendium` SEO metadata, canonical URL, and SSR `initialTaxonomies` (`ADR-005`, `ADR-008`, `ADR-022`, `ADR-080`, `ADR-090`, `ADR-092`, `ADR-093`).',
        'Replace the full-viewport `(app)/loading.tsx` splash and `CompendiumLoadingFallback` with `150ms`-delayed in-content loaders (`.animate-delayed-loading` in `globals.css`) below the persistent navbar, export `HEADER_VIEW_ORDER` (`views.config.ts`) for directional route-crossing slides via `pendingDirectionRef`, remember the latest filtered Catalog URL (`CN-10`) on return from `/compendium` or `/account`, and add hover/focus `prefetchCatalogTaxonomies()` pre-warming (`CN-08`) (`ADR-080`, `ADR-091`, `ADR-093`).',
        'Bring `CompendiumClient` and `/account` into full navigation parity: wire `stickyScrollEnabled` -> `useScrollDirection` (`CN-05`), `useTouchDevice()` swipe gating (`CN-06`), `data-view-transition-stage="true"` nested-animation suppression (`CN-07`), and same-tab `Compendium` directory reset + smooth scroll-to-top (`CN-04`), adding `AppShellChromeProvider.test.tsx` (`455` -> `456` suites) (`ADR-080`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.197',
    date: '2026-12-26',
    title: 'PostgreSQL Constraint Validation & Default-Shelf RLS Hardening (RF-15)',
    sections: {
      Security: [
        'Harden `public.bookshelves` `"Users can delete their own bookshelves"` RLS `DELETE` policy with `AND is_default = false` (preserving InitPlan `(select auth.uid())` and `SECURITY DEFINER` account erasure in `delete_current_user()`) so authenticated users cannot delete their master default shelf directly via PostgREST (`ADR-022`, `ADR-079`, `ADR-080`, `ADR-081`, `ADR-087`, `ADR-093`).',
        'Add 7 idempotent bounded `CHECK` constraints (`book_id` `1..10,000,000` across `bookshelf_items`, `user_favorites`, `reading_progress`, `user_annotations`, `user_book_curation`, and `symposium_sessions`, plus `annual_goal_year` `1970..2100` on `user_reading_habits`) and an idempotent non-blocking `VALIDATE CONSTRAINT` pass promoting all 20 constraints (`13` existing `NOT VALID` + `7` new) to `convalidated = true` (`ADR-022`, `ADR-080`, `ADR-081`, `ADR-087`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.196',
    date: '2026-12-26',
    title: 'ESLint Security Rules & Sync Pipeline Script Decomposition (Batch 7B)',
    sections: {
      Changed: [
        'Decompose `scripts/eslint-rules/bookarium-security.js` (`3,243` → `164` LOC facade preserving exact `1..9` rule order and `{ meta, rules, runStandaloneAstSecurityAudit }` for `SECURITY.md` parity) into 3 thematic modules directly inside `scripts/eslint-rules/` (`network-and-redirect-rules.js`, `dom-exec-and-taint-rules.js`, `boundary-policy-and-test-rules.js`) while moving 3 cross-rule helpers (`isGlobalObjectIdentifier`, `isFetchReferenceExpr`, `extractLocationHeaderValueExpr`) into `security-taint-helpers.js` (`ADR-021`, `ADR-022`, `ADR-073`, `ADR-080`, `ADR-081`, `ADR-082`, `ADR-084`, `ADR-092`, `ADR-093`).',
        'Decompose `scripts/sync-gutenberg-catalog.js` (`3,671` → `1,973` LOC facade, exact 67 exports) into 4 acyclic helpers under `scripts/lib/catalog/` (`rdf-csv-parsers.js`, `snapshot-cache.js`, `taxonomy-aggregator.js`, `format-reconciler.js`) while retaining all 6 Lock #1 literal scalars, feed acquisition (`https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary + `rsync` failover), `.sha256`/`expectedBytes`, and the Rule-9 carve-out physically inside the facade (`ADR-040`, `ADR-073`, `ADR-080`, `ADR-083`, `ADR-084`, `ADR-085`, `ADR-087`, `ADR-093`).',
        'Decompose `scripts/sync-r2-assets.js` (`2,596` → `1,681` LOC, exact 69 exports) via `scripts/lib/{r2-sync-state,r2-delta-planner,r2-sync-reporting}.js` and `scripts/sync-featured-quotes.js` (`2,290` → `713` LOC, exact 39 exports) via `scripts/lib/quotes/{quote-extractor,quote-pool-window,quote-reporting}.js` preserving all 7 Lock #1 literal scalars and env boundaries, fix `scripts/plan-impact.js` `extractStandaloneRunnerScripts()` to check `scripts/lib/verify/pass5-schema-and-graph.js` before `scripts/verify-build.js`, and add 13 new 1:1 co-located test suites (`442` → `455` suites) (`ADR-074`, `ADR-079`, `ADR-080`, `ADR-081`, `ADR-083`, `ADR-084`, `ADR-085`, `ADR-087`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.195',
    date: '2026-12-25',
    title: 'Governance, AST, SAST & Architecture Matrix Script Decomposition (Batch 7A)',
    sections: {
      Changed: [
        'Decompose `scripts/lib/ast-parser.js` (`5,027` → `819` LOC facade, exact 45 exports) into 5 acyclic sub-modules under `scripts/lib/ast/` (`dependency-graph.js`, `runtime-spec-extractor.js`, `architecture-catalogs.js`, `contracts-catalog.js`, `cross-boundary-coupling.js`) while keeping audited `workerRoleMap`, `roleMap`, and `varMetaMap` physically declared in `ast-parser.js` and preserving `224` protected contracted modules (`ADR-079`, `ADR-080`, `ADR-081`, `ADR-084`, `ADR-093`).',
        'Decompose `scripts/lib/sast-validators.js` (`3,844` → `66` LOC strict 20-key barrel) into 5 acyclic sub-modules under `scripts/lib/sast/` (`ast-utils.js`, `supply-chain-and-workflows.js`, `headers-csp-and-sw.js`, `runtime-boundaries.js`, `doc-and-legal-parity.js`) with adjusted `path.resolve(__dirname, \'../../..\')` defaults and exact `SECURITY.md` barrel parity, and decompose `scripts/generate-architecture-matrix.js` (`2,588` → `1,299` LOC) via `scripts/lib/architecture/slice-builders.js` keeping all 15 audited lookup maps declared in place (`ADR-021`, `ADR-022`, `ADR-073`, `ADR-080`, `ADR-081`, `ADR-082`, `ADR-089`, `ADR-092`).',
        'Decompose `scripts/verify-build.js` (`4,413` → `1,203` LOC, exact 7 exports) into 5 sub-modules under `scripts/lib/verify/` (`sql-security-validator.js`, `live-server-probe.js`, `pass5-schema-and-graph.js`, `pass5-docs-and-architecture.js`, `pass5-release-and-freshness.js`) converting Gate 7 to shell-free `execFileSync` with zero `exec`/`execSync` in `scripts/lib/**`, adding 16 new 1:1 co-located test suites (`426` → `442` suites) and registering all 16 modules/suites in `scriptMetaMap`, `scriptSuiteMetaMap`, `generate-quality-report.js`, and `plan-impact.js` (`ADR-073`, `ADR-079`, `ADR-080`, `ADR-081`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.194',
    date: '2026-12-25',
    title: 'Pure Domain Engine Modularization (Batch 6)',
    sections: {
      Changed: [
        'Extract zero-import `reader-selection-bounds.ts` (word/sentence/paragraph snapping and `[MIN_ADJUSTED_SELECTION_LENGTH, MAX_ADJUSTED_SELECTION_LENGTH]` clamping, keeping `resolveInitialSelectionOffsets`/`countSpanOccurrencesInText` in `reader-annotator.ts` to stay acyclic) and zero-React `reader-session-coordinates.ts` (coordinate resolution, resume notices, incoming adoption, adjacent page previews, bookmark transitions, page jumps, and persistence dedup behind `useReaderSession.ts`) (`ADR-003`, `ADR-014`, `ADR-018`, `ADR-019`, `ADR-055`, `ADR-058`, `ADR-068`, `ADR-070`, `ADR-080`, `ADR-093`).',
        'Extract `translation-cluster-index.ts` (24h `bookarium-translation-index-v1` FRBR index, `MAX_IN_MEMORY_TRANSLATION_ROWS`, 2-step indexed fallback, and abort/timeout guards behind `supabase-provider.ts`) and dependency-injected `offline-cover-cache.ts` (`createOfflineCoverCache` with explicit named facade exports in `offline-storage.ts`, preserving all local `extractRuntimeSpecConstants` scalars and Rule-9 wipe hooks) (`ADR-020`, `ADR-038`, `ADR-069`, `ADR-070`, `ADR-080`, `ADR-082`, `ADR-086`, `ADR-087`, `ADR-089`).',
        'Extract zero-DOM `epub-pagination.ts` (block collection, `nonProse` exclusion, single-file HTML-ZIP splitting, and cumulative `ChapterSection[]` pagination while keeping `DOMParser` strictly in `epub-reader.ts`) and `compendium-author-stats.ts` (`buildAuthorStatsSnapshot`, `AuthorStats*` types, and shared `PASSPORT_REPRESENTATIVES` behind `compendium-utils.ts`), adding 6 new 1:1 co-located test suites (`420` → `426` suites) and registering all 6 engines in `PROTECTED_CONTRACTED_MODULES` (`218` → `224`) (`ADR-017`, `ADR-036`, `ADR-080`, `ADR-089`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.193',
    date: '2026-12-25',
    title: 'Catalog, Account, Auth, Profile & Notebook Mega-Component Sub-Componentization (Batch 5B)',
    sections: {
      Changed: [
        'Extract `BookCardTopicPills.tsx` (isolating tag popover state & ARIA/`Escape`/outside-pointer listeners) and `BookIdCopyChip.tsx` from `BookCard.tsx`, and extract `useCatalogWindowedPagination.ts` (24-batch slicing, partial-batch skipping, auto-clamp, and sort scroll-lock RAF) plus pure `resolveFeaturedBookPayload()` in `book-metadata.ts` from `HomeClient.tsx` (`ADR-010`, `ADR-038`, `ADR-080`, `ADR-093`).',
        'Create store-connected `ConnectedAccountSecuritySection.tsx` (mirroring `ConnectedAccountPreferencesSection.tsx`, exposing imperative `refreshSessions()` and mounting `<AccountDeleteModal />`) and `AccountWorkspaceSkeleton.tsx`, and export reusable `useEmailVerificationResend()` from `useAccountSecurityActions.ts` to eliminate 46-prop drilling in `account/page.tsx` while keeping `AccountSecuritySection.tsx` and its 707-line suite untouched (`ADR-005`, `ADR-072`, `ADR-080`, `ADR-086`).',
        'Extract `useAuthModalController.ts` (preserving Turnstile non-reset on validation early returns) and `AuthPasswordFields.tsx` from `AuthModal.tsx`, `usePublicProfileFellowshipActions.ts` and `PublicProfileHeaderCard.tsx` from `PublicProfileView.tsx` (preserving unconditional hooks before `!profile.is_public`), and `useNotebookViewController.ts` from `NotebookView.tsx` (preserving active barrel re-exports and `#notebook-content-anchor` focus hook) with 10 new 1:1 co-located test suites (`410` → `420` suites) (`ADR-008`, `ADR-017`, `ADR-033`, `ADR-035`, `ADR-053`, `ADR-055`, `ADR-080`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.192',
    date: '2026-12-25',
    title: 'Reader & Compendium Mega-Component Sub-Componentization (Batch 5A)',
    sections: {
      Changed: [
        'Extract `ReaderOverlaysHost.tsx` (10 `next/dynamic` secondary drawers/modals + open-latch state + re-exported `preloadReaderDrawers()`) and `useReaderSpeechOrchestrator.ts` from `BookReaderClient.tsx`, and extract `useReaderPageCurlController.ts` (3D curl physics, snapshot diffing, LRU scroll-top recording, and `clearActiveFlipsRef` cycle break) and `useSpeechSafeBandAutoscroll.ts` from `ReaderSurface.tsx` while updating Tier-3/Tier-4 JSDoc contracts (`ADR-001`, `ADR-012`, `ADR-018`, `ADR-019`, `ADR-058`, `ADR-068`, `ADR-089`, `ADR-090`).',
        'Extract `CompendiumDirectoryFilterBar.tsx` (isolating staged draft keystrokes from 48-card directory re-renders with `data-no-swipe="true"` A–Z bar) and `CompendiumAuthorBibliographyView.tsx` (lazy `CompendiumAuthorStats` + `useAuthorStats` + author-change sub-tab reset) from `CompendiumClient.tsx`, and consolidate the inline directory grids into existing `CompendiumArchivePanels.tsx` (`CompendiumAuthorsGridPanel`, shared `CompendiumTaxonomyGridPanel`, and `CompendiumHubDirectoryGrid`) (`ADR-080`, `ADR-090`, `ADR-093`).',
        'Extract `CompendiumDossierActionRail.tsx`, `CompendiumPublicDomainPassport.tsx` (collapsible `Covered Countries & Exceptions` breakdown + render-phase reset), and `CompendiumAcademicCitations.tsx` (`useCopyFeedback`) from `CompendiumBookDossier.tsx`, and add an in-file `<HorizontalMetricBarList />` inside `CompendiumAuthorStats.tsx` deduplicating View 2 `Top Subjects` and `Archive Shelves` cards with 9 new 1:1 co-located test suites (`401` → `410` suites) (`ADR-016`, `ADR-080`, `ADR-089`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.191',
    date: '2026-12-25',
    title: 'Cloud-Sync & Offline DRY, Fellowship/Auth Store Modularization & Quote-Pool Parity',
    sections: {
      Changed: [
        'Add shared `fetchPaginatedUserRows<TRow>()` (`sync-primitives.ts`) and `hasVerifiedCloudSyncSession()` (`useAuthStore.ts`) eliminating 5 duplicated PostgREST `.range()` loops/casts (`bookshelf-cloud-sync`, `annotation-cloud-sync`, `reader-cloud-sync`, `fellow-marginalia-sync`, `usePublicScholarProfile`) and 14 repeated session-verification gates across 9 sync modules (`ADR-005`, `ADR-069`, `ADR-080`, `ADR-086`).',
        'Extract Reader Circle and Symposium CRUD mutations into `src/lib/fellowship-mutations.ts` (shrinking `useFellowshipStore.ts` by ~727 LOC with zero circular runtime imports) and move the 4 non-Rule-9 session/challenge actions (`verifyPasswordRecoverySession`, `verifyDeletionSession`, `revokeSession`, `requestAccountDeletion`) into `auth-credentials-actions.ts` while keeping the entire Rule 9 erasure graph intact in `useAuthStore.ts` (`ADR-055`, `ADR-072`, `ADR-080`, `ADR-086`, `ADR-087`).',
        'Share `enrichNonRegressiveCatalogBook()` between `bookshelf-cloud-sync.ts` and `useBookshelfStore.ts`, extract `prefetchValidatedCoverBlob()` + single-pass taxonomies + `toCatalogBook` reuse in `useOfflineBooks.ts`, and unify `QUOTE_POOL_ID_SCAN_SPECS` and `mapQuotePoolRowsToCatalogBooks()` in pure `catalog-mappers.ts` across `supabase-provider.ts` and `useBooks.ts` (fixing `useBooks.ts` fallback `formats: {}` drift to canonical R2 format maps) (`ADR-038`, `ADR-080`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.190',
    date: '2026-12-25',
    title: 'Reusable UI Micro-Primitives, Author/Lifespan Unification & PostgREST Type Narrowing',
    sections: {
      Changed: [
        'Export store-free `<CopyBookLinkButton />` from `CursorTooltip.tsx` (adopted across 9 surfaces), add pure `<BookStatusBadge />` with unified `sepia:` contrast tokens (adopted across 8 surfaces), and share `getBookCoverStateClasses()` (`utils.ts`) across `BookCard`, `BookmarkCard`, `ShelfBookCoverPreview`, and `CompendiumBookDossier` (`ADR-079`, `ADR-080`, `ADR-089`, `ADR-093`).',
        'Unify author name formatting in `formatAuthorName()` (`utils.ts`: comma lifespans, lineage & nobility suffixes matching `sync-gutenberg-catalog.js`), delegate `formatAuthorDisplayName()` and replace 3-item `PLACEHOLDER_AUTHOR_NAMES` with canonical `isPlaceholderAuthor()` in `seo-hubs.ts`, and consolidate 5 duplicate UI lifespan formatters onto `formatAuthorLifespan()` in `book-metadata.ts` (`ADR-016`, `ADR-080`, `ADR-090`, `ADR-091`, `ADR-093`).',
        'Add `CatalogMetadataRow` and `parseAuthorJsonArray()` in `catalog-mappers.ts` to eliminate PostgREST/`Json` double casts across `catalog-mappers.ts`, `seo-hub-data.ts`, `supabase-provider.ts`, `reader-layout-utils.ts`, `/api/books/taxonomies`, and `useBooks.ts`, and drop unnecessary `window.requestIdleCallback` / `window.setTimeout` casts in `useBooks.ts`, `useOfflineBooks.ts`, and `BookReaderClient.tsx` (`ADR-038`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.189',
    date: '2026-12-25',
    title: 'Zustand Selector Isolation & Zero-JS (public) ISR Discovery Hubs',
    sections: {
      Changed: [
        'Add narrow `useHydratedReaderAppearance()` in `useReaderStore.ts` (keeping `useHydratedReader()` unchanged) and replace whole-store `useHydrated*()` subscriptions with targeted `useShallow`/atomic selectors across `BookReaderClient.tsx`, `src/app/(app)/account/page.tsx`, `BookshelfMobileModal.tsx`, `ConnectedAccountPreferencesSection.tsx`, `AccountAccoladesCard.tsx`, and `HighlightBioPickerModal.tsx` so page turns, scroll settles, and sync flags no longer trigger unnecessary full-tree re-renders (`ADR-014`, `ADR-093`).',
        'Extract minimal `\'use client\'` leaf `DiscoveryHubCoverImage.tsx` so `DiscoveryHubView.tsx` becomes a pure Server Component across all `9` `(public)` ISR discovery hub route templates (eliminating `CatalogBook[]` RSC flight serialization), and add shared `parseBoundedHubPage`, `buildDiscoveryPageMetadata` (`seo-hubs.ts`), and Server Component `DiscoveryDirectoryShell.tsx` across all `13` `(public)` discovery pages (`ADR-016`, `ADR-090`, `ADR-091`, `ADR-092`).',
      ],
    },
  },
  {
    version: '2.9.188',
    date: '2026-12-25',
    title: 'Archive Integrity, Edge/CSP Isolation, Query Abort Forwarding & Modal A11y',
    sections: {
      Security: [
        'Enforce DEFLATE unpacked size integrity (`data.byteLength === expectedOriginalSize`) inside `unzipBoundedArchive` alongside `MAX_ARCHIVE_DOM_DEPTH = 64` recursion capping across `epub-reader.ts` and `EpubContentRenderer.tsx`, drop unused `challenges.cloudflare.com` from `publicIsrCspHeader` (`next.config.ts`), align `resolveCanonicalShareOrigin` loopback gating with its `@invariant` (`shouldAllowLoopbackOrigin`), remove stale `buildShareUrl`/`parseCatalogQueryParams` entries from `security-taint-helpers.js`, isolate `catalogTaxonomiesRateLimiter` (`60 req/min`) on `/api/books/taxonomies`, enforce `{ allowWhitespace: false }` in `/api/books/translations`, and standardize `mapMissingBookTextError` on `createNoStoreErrorResponse` (`ADR-017`, `ADR-022`, `ADR-073`, `ADR-080`, `ADR-089`, `ADR-091`, `ADR-092`).',
      ],
      Fixed: [
        'Forward TanStack Query `AbortSignal` into `fetchBookContent` (`useBookContent.ts`) and `fetchAndParseRichArchive` (`useRichBookArchive.ts`) so cancelled navigations abort immediately without wasted IndexedDB fallbacks, post `{ id, error: true }` from `gutenberg.worker.ts` on parse exceptions to trigger `syncFallback` cleanly in `useGutenbergParserWorker.ts` while sampling head + tail slices for `bookIdentity`, and add `aria-modal="true"` (`ReaderDrawerShell`), `role="dialog"` + `aria-controls` (`BookCard` topic popover), and `role="radiogroup"` / `role="radio"` (`QuickColorSwatchPopover`) (`ADR-014`, `ADR-089`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.187',
    date: '2026-12-25',
    title: 'Universal Book Title & Author Navigation to Literary Compendium',
    sections: {
      Changed: [
        'Add shared `CompendiumAuthorLinks.tsx` (`prefetch={false}`, comma-safe `"Last, First"` handling, `isPlaceholderAuthor` & offline degradation, `stopPropagation`) and route Book Titles to `/compendium?book=<ID>` (including restricted editions) and Authors to `/compendium?author=<Name>` across all 12 mobile and desktop surfaces (`BookCard`, `BookshelfSpineHoverCard`, `BookshelfMobileModal`, `BookmarkCard`, `NotebookVolumeGroup`, `NotebookQuoteCard` + `useNotebookMetadataResolver`, `HeroFeaturedBook2DCard`, `OpenBookLeftPageSpread`, `DownloadDrawer`, `PublicProfileBookshelvesSection`, `PublicProfileSymposiumsSection`, `SymposiumPactsSubTab`, `FellowshipInvitationsSubTab`), preserving standalone copy-link buttons and `Read`/`Resume`/`Jump` CTAs while keeping `ReaderHeader.tsx` opted out (`ADR-080`, `ADR-092`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.186',
    date: '2026-12-25',
    title: 'Compendium Mobile Swipe Integration & 1h Taxonomy Cache Alignment',
    sections: {
      Changed: [
        'Add `compendium` at its navbar position in `MOBILE_VIEW_ORDER` (`useMobileViewSwipe.ts`, `HomeClient.tsx`, `CompendiumClient.tsx`) using `useViewSwipeTransition` and `?dir=forward|backward` transitions, guarded by `data-no-swipe="true"` on the A–Z jump bar, `CompendiumBottomDock.tsx`, and `CompendiumAuthorStats.tsx` and disabled while the filter drawer or `?book=` dossier is open (`ADR-080`, `ADR-093`).',
        'Align `useCatalogTaxonomies` and `useAuthorStats` React Query `staleTime` from `12h` to `1h` (`gcTime` remains `24h`) to match `/api/books/taxonomies` HTTP `max-age=3600`, ensuring Sunday and manual `catalog-sync.yml` updates propagate to open tabs and returning browsers within `<= 1h` at zero extra Supabase load (`ADR-086`, `ADR-091`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.185',
    date: '2026-12-25',
    title: 'Anti-Drift Governance Hardening — Recursive AST Discovery, Circular Pass 5 Parity & Plan Template',
    sections: {
      Changed: [
        'Make `collectScriptFiles` recursive across `scripts/` (excluding `scripts/data/`), add `dataRequires` extraction to `analyzeScriptsDependencyGraph` to AST-derive `nodeApis` entries across all scripts in `scripts/generate-architecture-matrix.js`, auto-sync `docs/PIPELINE_GUIDE.md`\'s `<!-- BEGIN:ci-workflow-steps -->` block from `.github/workflows/ci.yml` via `syncPipelineGuideCiBlock` (`scripts/lib/architecture/doc-syncers.js`), remove duplicate inline Action SHAs from `docs/GITHUB_ACTIONS.md` narrative bullets, and fix `6` dead regexes with fail-loud match assertions in `scripts/generate-quality-report.js` (`ADR-079`, `ADR-081`).',
      ],
      Added: [
        'Add circular `Pass 5` parity guards in `scripts/verify-build.js` (negative stale 40-char Action SHA ban across editable guides, and `.github/workflows/ci.yml` canonical generated-artifact parity across `.husky/pre-commit`, `livingDocs`, `README.md`, `.agents/AGENTS.md`, `docs/PIPELINE_GUIDE.md`, and `.github/pull_request_template.md`), and add `.agents/PLAN_TEMPLATE.md` (`T1`–`T6` Change-Type Trigger Matrix + `Stage 5b` post-execution live-diff drift sweep) referenced by `.agents/AGENTS.md` and `AGENTS.md` (`ADR-079`, `ADR-081`).',
        'Add lightweight, count-free Spine-Only `.agents/AUDIT_TEMPLATE.md` (`.md` default with optional interactive HTML visual companion guidance, non-breaking/quota triage columns, opt-out framing, and `PLAN_TEMPLATE.md` `T1`–`T6` / `Stage 0c` handoff) referenced by `.agents/AGENTS.md` and `AGENTS.md` (`ADR-079`, `ADR-081`).',
        'Add read-only `npm run plan:impact` (`scripts/plan-impact.js` + `scripts/plan-impact.test.ts`) wired into `.agents/PLAN_TEMPLATE.md` (`Stage 0b` / `Stage 5b`), upgrade `Pass 5` (`scripts/verify-build.js`) with `T3` `package.json` script doc/`scriptMetaMap` parity and diff-scoped Gate 7 `scripts/lib/` export advisories, and add a compact Dev Fast-Path box in `DEVELOPMENT.md` (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.184',
    date: '2026-12-25',
    title: 'Generator Modularization — Changelog Archive Split & Architecture Lib Extraction',
    sections: {
      Refactored: [
        'Archive `193` frozen historical releases (`v1.0.0–v2.9.159`) from `scripts/generate-changelog.js` (`606 KB` -> `~52 KB`) into `scripts/data/releases-archive.json` while preserving identical `RELEASES` exports and byte-for-byte `CHANGELOG.md` compilation (`ADR-079`, `ADR-081`).',
        'Extract all `20` Mermaid diagram builders into `scripts/lib/architecture/diagrams.js` and cross-document syncers (`buildCodebaseMapMarkdown`, `syncReadmeArchitectureDiagrams`, `syncSecurityArchitectureDocument`, `syncWorkflowRunbookDocument`) into `scripts/lib/architecture/doc-syncers.js` with 1:1 co-located unit tests (`diagrams.test.ts`, `doc-syncers.test.ts`), cutting `scripts/generate-architecture-matrix.js` roughly in half while preserving all `15` lookup maps (`GENERATOR_LOOKUP_MAP_COUNT = 18`) and identical generated docs (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.183',
    date: '2026-12-25',
    title: 'Sharded System Contracts Hub, ADR-080 Index & Multi-Guide Consistency',
    sections: {
      Changed: [
        'Shard monolithic `506.7 KB` `docs/SYSTEM_CONTRACTS.md` into a compact Hub plus `6` balanced layer slices under `docs/contracts/*.md` (`scripts/generate-contracts-docs.js`, `scripts/lib/ast-parser.js` `loadContractsCorpus`) with bidirectional Pass 5, `.github/workflows/ci.yml`, and `.husky/pre-commit` parity, calibrate `computePriorityScore` to rank stateful orchestrators above stateless `src/components/ui/` atoms, and add a read-only Quick Topic Index to `docs/decisions/adr-080-084.md` (`ADR-079`, `ADR-081`).',
        'Tighten duplicated 7-Gateway and Edge Firewall prose across `docs/PIPELINE_GUIDE.md` and `DEVELOPMENT.md` into cross-links to canonical owners (`SECURITY.md`, `docs/INFRASTRUCTURE.md`), fix the stale `VERCEL_API_TOKEN` purge endpoint note in `DEVELOPMENT.md`, sync `docs/PIPELINE_GUIDE.md`\'s CI diff block with `docs/CODEBASE_MAP.md` and `docs/contracts/`, and align SQL function count wording (`18` RPC/trigger functions + `1` conditional `rls_auto_enable()` guard) across `.agents/AGENTS.md` and `README.md` (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.182',
    date: '2026-12-25',
    title: '@scope-First Architecture Matrix & Canonical 20-Diagram Topology',
    sections: {
      Changed: [
        'Derive `docs/architecture/*.md` descriptions for Zustand stores, domain utilities, App Router entrypoints, custom hooks, and CLI scripts directly from live Babel AST `@scope` JSDoc contracts (`scripts/generate-architecture-matrix.js`, eliminating `171` duplicated prose blocks while preserving unannotated fallback entries and `GENERATOR_LOOKUP_MAP_COUNT = 18`), and standardize global `(Diagram N)` labels across all subdoc diagram headings and `README.md` directory anchors (`ADR-079`, `ADR-081`).',
      ],
      Added: [
        'Add `3` additive Mermaid architecture diagrams — **Diagram 18** (Catalog Search, Adaptive `query_books_by_facet` & `/compendium` Atlas), **Diagram 19** (Multi-Jurisdictional Copyright Engine & Dynamic `Vary` Collapsing), and **Diagram 20** (`src/proxy.ts` Trust Zones, Dual CSP & Fetch Metadata Hotlink Isolation) — updating `docs/CODEBASE_MAP.md`, `ARCH_SUBDOC_SPECS`, and raising Pass 5\'s Mermaid diagram floor from `17` to `20` (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.181',
    date: '2026-12-25',
    title: 'Developer Governance Ergonomics — Codebase Map, Domain ADR Index, RPC Parity & Fast Sync',
    sections: {
      Added: [
        'Auto-generate a compact 1-page subsystem routing index at `docs/CODEBASE_MAP.md` (`scripts/generate-architecture-matrix.js`, gated in Pass 5, `.github/workflows/ci.yml`, and `.husky/pre-commit`), add a `## 🧭 Active ADRs by Domain` grouping across all `51` active ADRs in `docs/DECISIONS.md`, add additive `npm run docs:sync:fast` (`generate-quality-report.js --fast`) and `npm run test:changed` (`vitest related --run`) scripts (`package.json`, zero gates removed), and extend Pass 5 (`scripts/lib/schema-workflow-parser.js`, `scripts/verify-build.js`) with 1:1 SQL↔TS `Database[\'public\'][\'Functions\']` RPC parameter & `RETURNS TABLE` column parity (`ADR-079`, `ADR-081`).',
      ],
      Changed: [
        'Condense root `AGENTS.md` from `22.2 KB` down to a crisp `< 4 KB` Quick-Reference & Hard-Stop Guardrails card pointing to canonical `.agents/AGENTS.md` (preserving all Pass 5 hooks, `generate-quality-report.js` tokens, and Next.js auto-managed blocks verbatim), cutting duplicate per-turn context bloat roughly in half (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.180',
    date: '2026-12-25',
    title: 'Adaptive B-Tree / GIN-First Facet RPC Eliminating Large-Category 57014 Timeouts',
    sections: {
      Fixed: [
        'Add an adaptive B-Tree vs. GIN-first planner inside `public.query_books_by_facet(...)` (`supabase/schema.sql`, `[SAFE BEFORE OR AFTER PUSH]`, identical signature and `STABLE SECURITY INVOKER` privileges) backed by pre-aggregated `public.catalog_taxonomies.book_count`: high-cardinality categories/lists (`>= 3,000` rows, `p_offset < 500`, without narrow non-English/era/format filters) route onto native `idx_books_readable_download_count` / `idx_books_readable_id` `ORDER BY` returning pre-aggregated `book_count` when `p_include_total = true` (cutting `Category: Novels` `6,615 ms` / `7,292` buffers / temp disk spill to `0.4–5 ms` and `Category: British Literature` `407 ms` to `0.39 ms`), while retaining the `+ 0` GIN-first branch (`2–15 ms`) for rare languages and small bookshelves (`ADR-080`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.179',
    date: '2026-12-25',
    title: 'Compendium & Copyright UI/UX Polish — Centered Share Modal & Layout Consistency',
    sections: {
      Changed: [
        'Add optional `layout?: \'drawer\' | \'modal\'` (default `\'drawer\'` keeping `/read/[id]` unchanged) to `ReaderShareModal.tsx` reusing shared `<Modal maxWidth="xl" />` with app-shell tokens when `layout="modal"`, and apply it on `CompendiumBookDossier.tsx` alongside top-left `Back` navigation, a single full-width `<h1>` above the 2-column grid, a 2-tier left-rail action stack (`Read Online`, equal `Formats`/`Share`, 3-column icon row with optional `className` forwarding on `OfflineToggleIconButton.tsx`), non-overlapping flex citation `Copy` header, Sepia status contrast, and country counts + bounded scroll inside `#dossier-passport-regions-panel` (`ADR-079`, `ADR-080`, `ADR-089`, `ADR-093`).',
        'Align Compendium author and copyright layouts across phones and desktops: move `Back to Directory` top-left and relocate `CollectionSortDropdown` (`bibSort`) inside the `Bibliography` section header (`CompendiumClient.tsx`) so it hides on `Statistics`; refine `CompendiumAuthorStats.tsx` with tighter mobile padding, `tabular-nums`, ranked `#N` Popularity bars with `ChevronRight` (removing the pinned readout box), swatch-paired `Solo`/`Co-authored` Authorship Split with secondary translator/related lines, and color-coded statutory markers + 3-tick x-axis on the Lifespan Gantt; shorten Section 2 extended-life headings on `src/app/(app)/copyright/page.tsx` while keeping all country codes verbatim in body copy (`ADR-080`, `ADR-089`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.178',
    date: '2026-12-25',
    title: 'Full-Page Compendium Book Dossier & Reusable Progress-Free Share Modal',
    sections: {
      Changed: [
        'Convert `/compendium?book=<ID>` (`CompendiumBookDossier.tsx`, `CompendiumClient.tsx`) from a `max-w-2xl` slide-over modal into a full-page inline 2-column dossier view inside `<main>` (`max-w-7xl` sticky left rail + wider right bibliographic column with up to `6` featured passages, `xl:grid-cols-3` translations, native phone/tablet document scroll, zero new SSR route, zero SEO cannibalization with `/read/[id]`, and `Escape` guarded while Share/Formats are open), and reuse lazy-loaded `<ReaderShareModal />` (`allowProgressToggle={false}`, `showSymposiumSection={false}`, `titleLabel="Share Book Card"`, `cardKindLabel="book card"`) for full `1200×630` Canvas + 8-platform sharing without progress indicators (`ADR-080`, `ADR-089`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.177',
    date: '2026-12-25',
    title: 'Full-Corpus Pre-Aggregated Author Stats & Cleared/Restricted/Total Coverage Bars',
    sections: {
      Added: [
        'Add nullable `stats JSONB` column on `public.catalog_taxonomies` (`supabase/schema.sql`, `src/types/database.types.ts`, `[RUN BEFORE PUSH]`, `16` RLS tables & `24` explicit indexes unchanged) populated weekly in RAM across all readable volumes by `buildCatalogTaxonomyRows` (`scripts/sync-gutenberg-catalog.js`, zero R2 file downloads), and expose an allowlisted `O(log N)` PK lookup at `GET /api/books/taxonomies?author_slug=<slug>` (`s-maxage=86400`, dedicated `64`-entry L4 LRU, keeping standard directory projections slim without `stats`) consumed lazily by `useAuthorStats` only when the `Statistics` tab opens (`ADR-036`, `ADR-080`, `ADR-091`, `ADR-093`).',
      ],
      Changed: [
        'Upgrade `buildAuthorStatsSnapshot` (`src/lib/compendium-utils.ts`) and `<CompendiumAuthorStats />` (`src/components/compendium/CompendiumAuthorStats.tsx`) to consume full-corpus weekly `fullStats` (seamless fallback to the `limit: 48` sample when `stats` is `null`), render 3-color **Cleared** (`bg-emerald-500`) / **Restricted** (`bg-amber-500`) / **Total** (`bg-muted`) stacked copyright coverage bars with an explicit legend, and support cold `onSelectBookId` dossier click-through for top works outside the initial 48-row batch (`ADR-036`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.176',
    date: '2026-12-25',
    title: 'Compendium Author Statistics Switcher & Regional Public Domain Passport',
    sections: {
      Added: [
        'Add lazy-loaded `Bibliography` (default) | `Statistics` sub-tabs on `/compendium?author=<Name>` (`CompendiumClient.tsx`, `CompendiumAuthorStats.tsx`, `buildAuthorStatsSnapshot` in `src/lib/compendium-utils.ts`) powered by zero-dependency semantic SVG/HTML and theme-native CSS variables (Light/Dark/Sepia), surfacing a 4-KPI summary strip, explicit `limit: 48` sample disclosure, and 4 switcher views (`Popularity` clickable bars with tap-to-select readout, `Subjects & Themes`, `Formats & Languages` donuts + authorship split + clearance snapshot, and responsive `Lifespan & Eras` contemporaries Gantt with statutory release markers) at `0` extra Supabase queries (`ADR-036`, `ADR-080`, `ADR-093`).',
      ],
      Fixed: [
        'Preserve regional conglomerate labels on the 4-card Public Domain Passport inside `CompendiumBookDossier.tsx` (`getCountryMembershipContext` and `getPassportRegionGroups` in `src/lib/copyright-engine.ts`, updated `buildPublicDomainPassport` in `src/lib/compendium-utils.ts`) so visitors see both the tier label (e.g. `EU-27, UK, Canada & Default (Life + 70)`) and a dedicated `Your Region` pill (e.g. `Romania (EU-27)`, `Spain (EU-27 • Life + 80 exception)`, `Puerto Rico (US Territory)`), sync post-`v2.9.175` `Life + 75/80` and `Life + 95/100` labels, surface contributor death-year anchors, and add a closed-by-default collapsible `Covered Countries & Exceptions` chip breakdown linking to `/copyright` (`ADR-036`, `ADR-089`, `ADR-093`).',
      ],
    },
  },
  {
    version: '2.9.175',
    date: '2026-12-25',
    title: 'Extended Territorial Copyright Coverage for Life + 75/80/95 Jurisdictions',
    sections: {
      Fixed: [
        'Close the 6 missing `> Life + 70` territorial copyright gaps in `src/lib/copyright-engine.ts` by conservatively mapping Jamaica (`JM`, Life + 95) to `LIFE_100` (`MX`, `CI`, `JM`) and Equatorial Guinea (`GQ`, Life + 80), Guatemala (`GT`, Life + 75), Honduras (`HN`, Life + 75), Saint Vincent & the Grenadines (`VC`, Life + 75), and Samoa (`WS`, Life + 75) to `LIFE_80` (`CO`, `ES`, `GQ`, `GT`, `HN`, `VC`, `WS`), synchronizing Section 2 legal disclosures on `src/app/(app)/copyright/page.tsx` and co-located tests (`copyright-engine.test.ts`, `copyright/page.test.tsx`) with zero schema, RPC, or CDN `Vary` changes (`ADR-036`, `ADR-089`).',
      ],
    },
  },
  {
    version: '2.9.174',
    date: '2026-12-25',
    title: 'Build Pacing, 24h Translation Index Cache, Client Bundle Isolation & Duplicate Index Cleanup',
    sections: {
      Changed: [
        'Cache the entire compact `public.book_translations` table (`181` rows / `16 kB`) once per `24h` via `createOptionalDataCache` (`bookarium-translation-index-v1`, `tags: [\'translations\']`) and isolate `globalThis.__bookariumTranslationIndexCache` inside `resolveBookTranslationClusterEditions` (`src/lib/catalog/supabase-provider.ts`, reused by `queryRawReaderTranslations` in `reader-layout-utils.ts`), cutting redundant per-ID misses (`~99.9%` reduction) with `coalesceInFlight` cold-load protection, `is_original` OR-merge preservation, non-caching of transient errors, and a `MAX_IN_MEMORY_TRANSLATION_ROWS = 10_000` automatic fallback to 2-step indexed lookups (`ADR-080`, `ADR-086`, `ADR-087`).',
        'Pace static generation inside `next.config.ts` (`experimental.staticGenerationMaxConcurrency: 4`, `staticGenerationRetryCount: 2`) to stop 91-page deploy bursts from saturating Supabase\'s 10-connection PostgREST pool (zero runtime/header impact), repoint `src/hooks/usePublicScholarProfile.ts` from `@/lib/catalog/supabase-provider` to `@/lib/catalog/book-hydrator` to keep `supabase-provider.ts` strictly server-side, and retire legacy duplicate index `idx_reading_progress_user_book` in `supabase/schema.sql` (`[SAFE BEFORE OR AFTER PUSH]`, superseded by `reading_progress_pkey(user_id, book_id)`) (`ADR-021`, `ADR-080`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.173',
    date: '2026-12-25',
    title: 'GIN-First Facet Query RPC Eliminating 57014 Rare-Language & Bookshelf Timeouts',
    sections: {
      Fixed: [
        'Add read-only `STABLE SECURITY INVOKER` RPC `public.query_books_by_facet(...)` (`supabase/schema.sql`, `src/types/database.types.ts`) forcing `idx_books_bookshelves` / `idx_books_languages` `Bitmap Index Scan` via `+ 0` sort-barrier expressions (`download_count + 0`, `id + 0`) to eliminate `SQLSTATE 57014` (`anon` 3s timeout) on rare languages (e.g. `hu`: `3,120 ms` → `1.9–13.7 ms`) and small bookshelves (e.g. `Punch`: `1.6 ms`, `Science Fiction` `Life+70`: `2.8 ms`, `Category: Journals`: `5.2 ms`), wired via `buildCatalogFacetRpcParams` across `supabase-provider.ts` and `seo-hub-data.ts` (keeping English/unfiltered browse on `idx_books_readable_download_count`) with zero new indexes, zero `0028`/`0029` linter warnings, and transparent `PGRST202` fallback (`ADR-080`, `ADR-087`, `ADR-091`).',
      ],
    },
  },
  {
    version: '2.9.172',
    date: '2026-12-25',
    title: 'Phase 2 Infrastructure Optimization — Auth/Sync Cadence, Slim Projections & Zero-Downtime SQL Tuning',
    sections: {
      Changed: [
        'Cut GoTrue Auth RPS and passive PostgREST fan-outs: stop stamping `CLIENT_IP_SYNC=1` on hourly SSR token rotations in `src/lib/supabase/middleware.ts` (reserved for `/auth/callback` sign-in), stretch idle `auth.getUser()` heartbeat to `SESSION_HEARTBEAT_INTERVAL_MS = 600_000` with `SESSION_VALIDITY_CHECK_COOLDOWN_MS = 300_000` and cross-tab `BroadcastChannel` `\'session-verified\'` timestamp sharing in `useAuthStore.ts`, raise `VISIBILITY_SYNC_COOLDOWN_MS` to `300_000` forwarding `{ minSyncIntervalMs }` in `providers.tsx`, batch routine `useHabitsStore.ts` immersion writes on a `300_000ms` leading window (keeping `60s` local saves, `2s` streak-unlock flushes, and `pagehide`/unmount `useReadingTimer` exit flushes), and debounce `reading_progress` writes via `POSITION_SYNC_DEBOUNCE_MS = 12_000` (`ADR-080`, `ADR-086`).',
        'Replace all `12` user-table `.select(\'*\')` queries with explicit slim column projections across `bookshelf-cloud-sync.ts`, `reader-cloud-sync.ts`, `annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`, `fellowship-cloud-sync.ts`, `useFellowshipStore.ts`, `useHabitsStore.ts`, and `useAccoladesStore.ts` (omitting unused `user_accolades.metadata` JSONB and `id`), tighten `MAX_CATALOG_PAGE = 1500` / `MAX_CATALOG_OFFSET = 48_000`, and align the `3` remaining quote-pool scans (`supabase-provider.ts`, `useBooks.ts`, `sync-featured-quotes.js`) on `.eq(\'copyright\', false).neq(\'content_format\', \'none\')` (`ADR-080`, `ADR-087`, `ADR-091`).',
        'Apply zero-downtime PostgreSQL tuning in `supabase/schema.sql`: move all `9` `trg_*_row_quota` triggers from `BEFORE INSERT` to `AFTER INSERT` (`v_current_count > v_max_rows`, eliminating advisory locks and `EXISTS` probes on `ON CONFLICT DO UPDATE`), set `autovacuum_vacuum_scale_factor = 0.05` / `autovacuum_analyze_scale_factor = 0.02` on `reading_progress` and `user_reading_habits`, refactor `get_fellow_profiles(UUID[])` onto a single-pass `CROSS JOIN LATERAL`, widen `idx_bookshelf_items_user_id` to `(user_id, book_id)`, and retire redundant `idx_books_download_count` (`25 -> 24` explicit indexes; Expand-and-Contract `Step 2 — [RUN AFTER PUSH]`) (`ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.171',
    date: '2026-12-25',
    title: 'Phase 1 Infrastructure Optimization — Streaming R2 Text, Bounded ISR Writes, Scoped Marginalia & SWR Cache Purges',
    sections: {
      Fixed: [
        'Stream decompressed UTF-8 plain text from private Cloudflare R2 via `fetchR2BookTextStream` (`gunzipBounded` pre-header bomb check up to `MAX_R2_BOOK_BYTES`, verifying HTTP `200`, `0x1F 0x8B` magic bytes, and non-HTML leading text prior to headers, emitted in `64 KiB` `ReadableStream` chunks with `onCompleteText` cache warming bounded to `MAX_CACHEABLE_BOOK_CHARS`) so omnibus volumes (`4.5–15 MB`) bypass Vercel\'s buffered response limit without manual `Content-Encoding: gzip`; add bounded `.range()` pagination past PostgREST\'s `1,000`-row cap across `bookshelf-cloud-sync.ts`, `reader-cloud-sync.ts`, `annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`, `usePublicScholarProfile.ts`, `/api/books/taxonomies`, and `sync-gutenberg-catalog.js`; fix `sync-r2-assets.js` Pass 3 `\'too_large\'` → `\'oversized\'`, dangling R2 `clearTimer?.()`/`response.body` cleanup (`r2-sigv4.js`), `useReadingTimer` `userIdRef` stale closure, and `catalog-sync.yml` `inputs.rsync_host` forwarding (`ADR-080`, `ADR-084`, `ADR-087`).',
      ],
      Improved: [
        'Consolidate `/read/[id]` metadata, R2 cover `HEAD`, and raw translations into a single `bookarium-reader-book-v3` Data Cache bundle (throwing `NotFoundMetadataSentinel` on missing IDs and `PrivateOrMissingScholarSentinel` in `profile-layout-utils.ts` so negative lookups never consume Vercel ISR Writes, with a `5m` TTL `confirmedNotFoundIds` LRU); strip the `500`-item `verifiedAuthors` RSC payload across all 8 `(public)` hubs via `pickVerifiedAuthorsForBooks`; lock the `5` finite `(public)` dynamic routes (`91` compile-time paths) with `generateStaticParams` + `dynamicParams = false` (`revalidate = false` on DB-free `/genres` & `/eras`); add `prefetch={false}` across the remaining `35` `<Link>` usages; collapse `/api/books/translations` `Vary` on globally cleared clusters; add `maxDuration = 15` on `/covers/[file]`, `/og/books/[file]`, and `/auth/callback`; and filter `navigator.webdriver` on `<SpeedInsights sampleRate={0.1} />` inside `providers.tsx` (`ADR-080`, `ADR-091`, `ADR-092`).',
        'Scope `executeFetchAllFellowAnnotations` & `executeFetchFellowAnnotationsForBook` client-side via `buildFellowMarginaliaScope` (`.in(\'book_id\', ...).in(\'user_id\', ...)`, zero-query short-circuit when empty); project `content_format` in `metadata-cache.ts` to skip wasted 404 R2 `HEAD` calls; skip passive empty `user_reading_habits` default upserts in `useHabitsStore.ts`; and stamp `updated_at` strictly on changed `public.books` upsert payloads in `sync-gutenberg-catalog.js` (`ADR-080`, `ADR-087`).',
        'Default `scripts/purge-vercel-cache.js` to SWR `invalidate-by-tags` (retaining `--hard-delete` for `dangerously-delete-by-tags` takedowns), batch tags at `MAX_TAGS_PER_PURGE_REQUEST = 16`, emit surgical `book:<id>` / `cover:<id>` / `book-og` / `HTTP 451` tags (with `r2-swr-purge-tags.txt` for new covers), skip zero-diff weekly purges via `GITHUB_OUTPUT` mutation flags (`catalog_mutated`, `reconcile_mutated`, `trans_mutated`, `quotes_mutated`), update `ast-parser.js` template-tag & conditional-`Vary` extraction, and synchronize `INFRASTRUCTURE.md` and `GITHUB_ACTIONS.md` (`ADR-080`, `ADR-084`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.170',
    date: '2026-12-24',
    title: 'Literary Compendium Reference Atlas, Interactive Book Dossier & Card Title/Author Navigation',
    sections: {
      Added: [
        'Launch the `/compendium` Literary Compendium Reference Atlas under `src/app/(app)/compendium/` (`layout.tsx`, 24h `unstable_cache`-hydrated `page.tsx`, `CompendiumClient.tsx`, `CompendiumBookDossier.tsx`, `src/lib/compendium-utils.ts`), uniting a client-side 7-tab Directory & Archive Explorer (default `24`-item pagination `12/24/48` + optional `Load More` & numeric type-in `minBooks`), `?author=` bibliography views (Works vs. Related + contemporaries + `isPlaceholderData` guard), zero-RSC `window.history.pushState` (+ `popstate`) navigation, `useCatalogTaxonomies({ initialData })` 12h cache sharing, and an accessible `?book=` Bibliographic Dossier with cover, formats, authors & translators, relational translations (`isOriginal`), lazy passages, 4-rule Public Domain Passport, and MLA/APA/Chicago/BibTeX citations (`ADR-093`, `ADR-090`, `ADR-092`).',
        'Add Phase 3 Timeline archive view (`CompendiumArchivePanels.tsx`, `buildAuthorTimelineBuckets`), slide-in `<CompendiumFilterDrawer />` (`BottomSheetDrawerShell`), and floating `<CompendiumBottomDock />` (`AmbientCapsuleDock` + `useAmbientDockScrollState`): 100% client-side chronological `Timeline` with century jump bar & lifespan bars, dual-mode `CompendiumPaginationFooter`, and frosted bottom dock triggering the drawer, Search/Back, Quick Sort, and Back to Top (`ADR-080`, `ADR-093`).',
      ],
      Changed: [
        'Unwrap `CopyBookLinkBlock` on both `BookmarkCard.tsx` and `BookCard.tsx` into WCAG 2.2 AA sibling controls — clickable Title (Resume / `/read/[id]`, non-interactive when restricted or offline), clickable Author(s) linking to `/compendium?author=<Name>`, and an inline standalone Copy Link button — add a standalone `Compendium` `<Link href={ROUTES.COMPENDIUM} prefetch={false}>` (`ScrollText`) immediately after `Catalog` in `Navbar.tsx` with gliding-underline support (leaving `NAV_ITEMS`, mobile swipe order, and `Footer.tsx` `EXPLORE_LINKS` unchanged), index bare `/compendium` in `sitemap.ts` while disallowing `/*?*author=*`, `/*?*tab=*`, and `/*?*book=*` in `robots.ts` (`ADR-080`, `ADR-093`).',
      ],
      Fixed: [
        'Raise unfiltered `/api/books/taxonomies` limit from `1000` to `2000` with a 5-minute L4 `BoundedLruCache` (`__bookariumTaxonomiesCache`) and `coalesceInFlightWithLeader` cold-miss coalescing, unify `formatAuthorDisplayName`/`normalizeAuthorSlug` in `src/lib/seo-hubs.ts` with `scripts/sync-gutenberg-catalog.js` (stripping nobility suffixes and parentheticals), align `ERA_INTRO_COPY` keys with `LITERARY_ERAS`, expose bounded optional `limit` on `UseBooksParams`, preserve `isOriginal` in `useBookTranslations`, and add `enableFallbackSearch` opt-out for Book Dossier (`ADR-093`).',
        'Fix reader garbled UTF-8 replacement-character mojibake caused by double-compressed raw `Content-Encoding: gzip` passthrough on `GET /api/books/content`: remove `fetchR2BookGzipBytes`, `R2BookGzipFetchResult`, and `bookContentGzipLruCache` across `route.ts`, `metadata-cache.ts`, and `r2-client.ts` so decompressed UTF-8 text is compressed cleanly by Next.js / Vercel Edge, and add `isCorruptedBinaryBookText` in `useBookContent.ts` to reject corrupted binary network payloads and auto-heal corrupted cached IndexedDB entries.',
      ],
    },
  },
  {
    version: '2.9.169',
    date: '2026-12-23',
    title: 'Active/Archive ADR Architecture, Pass 5 Guardrails & Canonical Consolidation',
    sections: {
      Changed: [
        'Centralize ADR parsing behind a shared `loadDecisionsCorpus()` helper in `scripts/lib/ast-parser.js` (mirroring `loadArchitectureCorpus()` across active `docs/decisions/*.md` and `docs/decisions/archive/*.md`, computing `latestAdrId` via `Math.max`, and exposing `activeAdrSet`/`archivedAdrSet`), migrate all 4 readers (`verify-build.js`, `generate-changelog.js`, `generate-architecture-matrix.js`, `generate-quality-report.js`), deep-link `docs/SYSTEM_CONTRACTS.md` directly to slice files, and add Pass 5 active-only `@adr`, Hub-table parity, bulk-status boilerplate, and grandfathered future-ADR hygiene guards (`ADR-015`, `ADR-021`, `ADR-079`, `ADR-081`).',
        'Consolidate Bookarium\'s `92` ADRs into **`50` active canonical ADRs** (`docs/decisions/*.md`) and **`42` archived tombstones** (`docs/decisions/archive/archived-{001-045,046-088}.md`, preserving verbatim history and `1..92` contiguity) behind a compact `docs/DECISIONS.md` Hub Index + Decommissioned Ledger, repoint all `53` affected JSDoc `@adr` headers (plus `ADR-021` on `next.config.ts`), add Point-in-Time/`*(retired)*` annotations, and align Rules `0`, `1`, `7`, and `8` in `AGENTS.md`/`.agents/AGENTS.md` on the 3-part ADR lifecycle (`ADR-021`, `ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.168',
    date: '2026-12-22',
    title: 'ADR Status Metadata Restoration & Literal Drift Cleanup',
    sections: {
      Fixed: [
        'Restore `78` accidentally-overwritten `- **Status**:` lines in `docs/DECISIONS.md` (`ADR-001`–`ADR-080` minus retired `ADR-023` and `ADR-039`, removing the unrelated `public.books.content` boilerplate prefix while preserving all `7` evolution suffixes and `ADR-037`\'s provider supersession note) and align active literal claims (`bookarium-app-shell-v10`, `16` live RLS tables, `25` explicit indexes, and `24`-book / `6-12-24` pagination follow-up notes) across `ADR-039`, `ADR-064`, `ADR-069`, `ADR-079`, and the Decommissioned Decisions Ledger (`ADR-037`, `ADR-039`, `ADR-069`, `ADR-079`, `ADR-091`).',
      ],
    },
  },
  {
    version: '2.9.167',
    date: '2026-12-22',
    title: 'Unified Highlight & Note Naming Taxonomy & Mobile Notebook Source Filter Fix',
    sections: {
      Improved: [
        'Standardize user-facing copy across Notebook, Reader Drawer, Text Highlight Popover, Delete modals, and search placeholders (`src/config/views.config.ts`, `src/components/reader/{TextHighlightPopover,ReaderAnnotationCard,ReaderAnnotationsDrawer,DeleteAnnotationModal}.tsx`, `src/components/presentation/{NotebookView,NotebookQuoteCard}.tsx`, `src/components/presentation/notebook/{NotebookFilterStrip,NotebookVolumeGroup}.tsx`) on a clean 2-term taxonomy — **Highlight** (the saved colored passage) and **Note** (optional written commentary): unify fellow saving to `Save Highlight` -> `In My Notebook`, commentary actions/headers to `+ Add Note` / `Edit Note` / `My Note` / `Fellow\'s Note`, source filters to `All / My / Fellows\' Highlights`, drawer title to `Highlights & Notes`, and clear/delete CTAs to `Clear All Highlights` / `Delete Highlight?` / `Delete Note?` (`ADR-060`, `ADR-080`).',
        'Retire legacy Gutendex `32`-book batches in favor of **`24`-book API/SSR batches** (`query-parser.ts`, `supabase-provider.ts`, `curated-fallback.ts`, `seo-hub-data.ts` `bookarium-ssr-home-catalog-v4`) and **`6 / 12 / 24`** client page sizes with a unified **`12`** default across mobile, tablet, and desktop (`useCatalogFilters.ts`, `StickyCatalogToolbar.tsx`, `BookGrid.tsx`, `HomeClient.tsx`) so `2`-, `3`-, and `4`-column grids fill cleanly with zero orphan slots or `768px` orientation page jumps; fix `isApproachingBatchEnd` for 1-subpage (`24`) batches, wire `onPrefetchNextPage` to **Next** button hover/focus, and restrict idle prefetching to unfiltered default browsing (`usePrefetchNextPage` `enableIdlePrefetch`) (`ADR-080`, `ADR-090`, `ADR-092`).',
      ],
      Fixed: [
        'Fix the mobile Notebook filter drawer source ID (`\'own\'` -> `\'mine\'`) in `src/components/presentation/NotebookView.tsx` so selecting **My Highlights** on mobile properly matches `MarginaliaSourceFilter` (`ADR-060`).',
      ],
    },
  },
  {
    version: '2.9.166',
    date: '2026-12-22',
    title: 'Security & Cache-Safety Hardening, Offline PWA/Sync Fixes & Ingestion Pipeline Guards',
    sections: {
      Security: [
        'Prevent shared CDN cache-poisoning and jurisdiction bypasses across Edge boundaries (`src/proxy.ts`, `src/app/api/books/content/{jurisdiction-gate,metadata-cache}.ts`, `src/lib/catalog/query-parser.ts`, `src/lib/country-resolver.ts`): return `Cache-Control: private, no-store, max-age=0` on disallowed-bot `403` denials, replace the shared `consumeBookMetadataStatus` side-channel map with direct `resolveBookMetadataStatus()` results to eliminate concurrent US fail-open races, require `copyright !== true` + `US` + `MX` clearance before collapsing `Vary` to `Accept-Encoding`, gate `include_restricted_metadata=true` strictly on `Boolean(ids)`, and trust `x-vercel-ip-country` strictly on `VERCEL=1` or non-Cloudflare dev/test runs (`ADR-036`, `ADR-073`, `ADR-080`, `ADR-092`).',
      ],
      Fixed: [
        'Preserve anonymous root `/` HTML inside `clearServiceWorkerAppShellCaches(false)` on non-wipe sign-out while resetting `hasWarmedReaderShellForSession` (`resetReaderShellWarmup`) in `src/hooks/useOfflineBooks.ts` so offline PWA launches remain intact while `wipeDeviceStorage: true` continues full cache erasure; and sync `clearFavoriteBooks`, `clearSavedBooks`, and custom-shelf-only `toggleSaveBook` removals to Supabase with offline outbox fallbacks (`src/stores/useAuthStore.ts`, `src/stores/useBookshelfStore.ts`, `src/hooks/usePersonalCollectionsController.ts`, `ADR-080`, `ADR-089`).',
        'Move client-side `sign_up` validation above `try/finally { resetTurnstileWidget() }` and place the Terms of Service checkbox above the submit button in `src/components/auth/AuthModal.tsx` so validation errors never wipe solved Turnstile tokens; call `clearReadingPosition()` inside `useReaderSession.handleRestart()` so restarts clear remote `reading_progress` instead of snapping back on reload; and clear the 40ms inter-sentence `timeoutRef` across `useReaderSpeech` controls (`pause`, `skipNext`, `skipPrev`, `setRate`, `setVoice`, `speakSentence`) (`ADR-080`, `ADR-090`).',
        'Preserve cached `download_count` during RDF outages / `--no-rdf`, keep existing DB/cached `download_count` in `nextSnapshotBooksById` for skipped sub-threshold rows so weekly deltas accumulate accurately, deduplicate `byFormat` updates in `reconcileFormatsFromReport()` (`scripts/sync-gutenberg-catalog.js`), and add the Pass 3 `richSuspiciousZeroTransfer` exit `23`/`24` guard in `scripts/sync-r2-assets.js` (`ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.165',
    date: '2026-12-21',
    title: 'SSR Catalog Total Count Parity, PostgreSQL MVCC Bloat Prevention & CI AST Timeout Headroom',
    sections: {
      Added: [
        'Add versioned Terms of Service page (`/terms`, `ROUTES.TERMS`, `SITE_CONFIG.TOS_VERSION = \'2026-12\'`), required clickwrap Sign-Up agreement checkbox in `AuthModal.tsx` (recording `tos_accepted_version` in Supabase Auth `options.data` via `auth-credentials-actions.ts`, passive Google OAuth sign-up notice), cross-links across `Footer.tsx`, `/privacy`, `/copyright`, `robots.ts`, and `sitemap.ts`, and Pass 5/7 parity checks in `sast-validators.js` and `verify-build.js` (`ADR-044`, `ADR-092`).',
      ],
      Fixed: [
        'Request `{ count: \'estimated\' }` inside `querySsrHomeCatalogRaw` (`bookarium-ssr-home-catalog-v3` in `src/lib/catalog/seo-hub-data.ts`) and derive `next` from `rawRows.length >= SSR_HUB_BOOK_LIMIT` to eliminate the Page 1 `32`-volume count jump to `/api/books`; keep planner `count` stable across non-exhausted pages in `SupabaseCatalogProvider.searchBooks` (`!sqlExhausted`) instead of subtracting per-page `totalFiltered`; and raise the full-codebase standalone AST security audit timeout in `scripts/eslint-rules/bookarium-security.test.ts` from `30s` to `90s` for 2-vCPU CI coverage runs (`ADR-080`, `ADR-090`, `ADR-092`).',
        'Add scoped `semver` overrides (`semver@^6.0.0` → `^6.3.2` and `semver@^7.0.0` → `^7.8.6`) in `package.json` and matching `overridePurposeMap` entries in `scripts/generate-architecture-matrix.js` to patch transitive `eslint-config-next` dev-dependency ReDoS advisory `GHSA-rfgr-cjwv-66j6` with zero runtime bundle impact (`ADR-080`).',
      ],
      Improved: [
        'Add `hasSignificantDownloadCountChange` (`0 <-> >0`, `>= 50` & `>= 5%`, or `>= 500` deltas) in `scripts/sync-gutenberg-catalog.js` and tighten `public.books` storage parameters (`autovacuum_vacuum_scale_factor = 0.05`, `autovacuum_analyze_scale_factor = 0.02`) in `supabase/schema.sql` to curb weekly MVCC heap and GIN index bloat while keeping PostgreSQL `n_live_tup` planner estimates accurate (`ADR-087`).',
        'Co-locate Vercel serverless execution in `vercel.json` from `iad1` to `dub1` (matching Supabase `eu-west-1` to eliminate cross-Atlantic query latency) and add `ignoreCommand` to skip redundant preview builds on `dependabot/*` branches (`ADR-080`, `ADR-092`).',
      ],
    },
  },
  {
    version: '2.9.164',
    date: '2026-12-21',
    title: 'Vercel Quota Rescue (Phases 1 & 2) — Dual-Layout Hub ISR, Proxy Isolation, Global-PD Caching & Bounded Crawl-Budget SEO',
    sections: {
      Changed: [
        'Split `src/app/layout.tsx` into dual Next.js 16 root layouts (`src/app/(app)/layout.tsx` preserving strict per-request nonce CSP on interactive/auth/legal routes + `src/app/(public)/layout.tsx` compiling all `13` cookie-free discovery hubs as `24h` Edge ISR `revalidate = 86400` with `<PublicShellClient />` and `global-not-found.tsx`), scoping `publicIsrCspHeader` strictly to those 6 hub prefixes in `next.config.ts` and AST/Pass 7 validators (`ADR-092`).',
        'Exclude stateless CDN/API routes, `/api/books/content`, and all 6 `(public)` hub prefixes from `src/proxy.ts` `config.matcher`, replace serverless `src/app/og/site.png/route.ts` with static `public/og/site.png` (`7d` Edge cache), retire legacy `GET /api/books/content?type=card` (`400 no-store`), extract pure `jurisdiction-gate.ts` collapsing `Vary` to `Accept-Encoding` on `Life+100`-cleared classics, and reserve `/og/books/` in `src/app/robots.ts` for explicit social-unfurler crawlers (`ADR-073`, `ADR-090`, `ADR-092`).',
        'Decouple `/covers/[file]` and `/api/books/content` from `next/og` / `@img/sharp` / `resvg.wasm` via `cover-asset.ts` and `jurisdiction-gate.ts`, default unshared `/read/[id]` OG/JSON-LD metadata to `/covers/<id>.jpg` (`summary`) or `/og/site.png`, move `<Analytics />` into `Providers` / `PublicShellClient` with `navigator.webdriver` filtering, and set `sampleRate={0.1}` on `<SpeedInsights />` (`ADR-080`, `ADR-092`).',
      ],
      Improved: [
        'Add raw `.txt.gz` `Content-Encoding: gzip` passthrough (`fetchR2BookGzipBytes` & `bookContentGzipLruCache`) on `GET /api/books/content`, add `prefetch={false}` across `19` `<Link>` surfaces, memoize `seo-hub-data.ts` with `React.cache()` and `reader-layout-utils.ts` taxonomy lookup maps in isolate memory, seed `useBookTranslations` lazily from SSR `initialTranslations`, and bump Service Worker to `bookarium-app-shell-v10` (removing eager `/` precaching and `registration.update()` pings) (`ADR-080`, `ADR-091`, `ADR-092`).',
        'Bound crawl-budget SEO surfaces across `src/app/sitemap.ts` (`SITEMAP_TOP_BOOKS_LIMIT = 1000`, `SITEMAP_MAX_AUTHORS = 150`, `SITEMAP_MIN_COLLECTION_BOOKS = 15`), `src/lib/seo-hubs.ts` (`MAX_HUB_PAGE = 2`), and `src/app/robots.ts` (`/*?*s=*` disallow + `24`-bot `DISALLOWED_SCRAPER_BOT_USER_AGENTS`), and harden `verify-build.js` against non-string changelog bullets and balanced `(app)`/`(public)` Markdown links (`ADR-090`, `ADR-091`, `ADR-092`).',
        'Switch weekly catalog feeds (`pg_catalog.csv.gz` & `rdf-files.tar.bz2` in `scripts/sync-gutenberg-catalog.js`) to official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, `Content-Length`/HTML/`SHA-256` guards, `60s` idle timeout) with `rsync` failover + `30s` CI progress heartbeats (`gutenberg-rsync.js`), narrow `bookarium-security.js` carve-out, and Dependabot batch PRs `#57`–`#63` (`codeql-action` `v4.39.7`, `action-gh-release` `v3.0.6`, `next`/`eslint-config-next` `16.5.3`, `@babel/{parser,traverse}` `8.1.8`, `msw` `3.0.11`, `postcss` `8.5.35`, `knip` `6.56.2`) (`ADR-073`, `ADR-080`, `ADR-084`).',
      ],
    },
  },
  {
    version: '2.9.163',
    date: '2026-12-14',
    title: 'Framer Motion 15.0.2 & Node.js Types Patch Maintenance (PRs #55-#56)',
    sections: {
      Changed: [
        'Resolve Dependabot PRs `#55`–`#56` (`package.json`, `package-lock.json`, `README.md`, `docs/architecture/ast-topology-and-tooling.md`): upgrade `framer-motion` from `^15.0.1` to `^15.0.2` and `@types/node` from `^24.19.4` to `^24.19.5`, preserving scoped `minimatch` `overrides` (`^11.0.10`), cross-OS lockfile integrity, and synchronized `README.md` stack badges and tooling specs (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.162',
    date: '2026-12-13',
    title: 'Live SSR Telemetry Ping, Offline Shell Warmup & Dependabot Maintenance (PRs #48-#54)',
    sections: {
      Improved: [
        'Measure and cache the live Supabase query `latencyMs` inside `querySsrHomeCatalogRaw()` (`bookarium-ssr-home-catalog-v2` in `src/lib/catalog/seo-hub-data.ts`) paired with a streamlined compact `CatalogTelemetryBadge.tsx` popover on SSR homepage landings, and conditionally warm one `/read/<firstOfflineBookId>` Service Worker shell per online session in `useOfflineBooks.ts` for existing offline libraries (`ADR-080`, `ADR-090`).',
      ],
      Changed: [
        'Resolve Dependabot PRs `#48`–`#54` in one lockstep batch (`package.json`, `package-lock.json`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`): upgrade `@tanstack/react-query` (`^5.108.7`), `lucide-react` (`^1.89.0`), `@babel/parser` & `@babel/traverse` (`^8.1.6`), `@testing-library/user-event` (`^14.6.15`), `jsdom` (`^31.1.0`), `msw` (`^3.0.10`), and `knip` (`^6.55.0`), bump `github/codeql-action/init` and `analyze` together to `v4.39.6` (`819595899d1cfe1cc8699600736abce75d59edb3`), and add a `codeql-action` Dependabot group (`github/codeql-action*`) to prevent future split-version CodeQL failures (`ADR-073`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.161',
    date: '2026-12-13',
    title: 'Pre-Aggregated Catalog Taxonomies, Multi-Facet Discovery Authority Graph & Service Worker Shell Trim',
    sections: {
      Added: [
        'Provision idempotent `public.catalog_taxonomies` (`PRIMARY KEY (kind, slug)`, `idx_catalog_taxonomies_kind_count`, public-read/service-role RLS), `idx_books_bookshelves` (`GIN`), author-name FTS in `books_search_vector_trigger()`, weekly taxonomy sync/pruning (`scripts/sync-gutenberg-catalog.js`), and Edge-cached `GET /api/books/taxonomies` (`24h` `s-maxage`, `booksApiRateLimiter`, Mode-0 curated fallback), plus `10` new indexable SSR discovery routes (`/collections*`, `/authors*`, `/eras*`, `/popular*`, bounded `/genres/[slug]/page/[page]`) wired into `Footer.tsx`, `robots.ts`, `sitemap.ts`, and `DiscoveryHubView.tsx` (`ADR-091`).',
      ],
      Improved: [
        'Add `?bookshelf=` GIN `.overlaps()` + multi-term `expandTopicTokens` filtering across `supabase-query-builder.ts`, `/api/books`, `useBooks.ts`, `useCatalogFilters.ts`, `AdvancedFilterDrawer.tsx` (`useCatalogTaxonomies`), `CollectionFilterDrawer.tsx`, and `offline_books` (`subjects`, `bookshelves`, `languages` in `offline-storage.ts`), plus tailored genre/language editorial intros, linear BCP-47 `hreflang` alternates (`alternates.languages` + `x-default`), `Schema.org Person.url`, SSR translation/collection links, and collapsible `"About This Edition"` details on `/read/[id]` (`ADR-016`, `ADR-090`, `ADR-091`).',
      ],
      Changed: [
        'Trim Service Worker install precaching in `public/sw.js` (`bookarium-app-shell-v9`) and `ServiceWorkerRegister.tsx` to `/` + lazy `/read/*` warmups (removing eager `/account` and `/read/1342` precaching to curb origin requests), shift `catalog-sync.yml` Sunday cron to `17 2 * * 0`, sync `/privacy` (`15 public / 16 total`, `v9`, offline taxonomies), and expand hermetic test coverage by `12` suites (`376` total suites, `213` Tier-1..Tier-4 modules) (`ADR-080`, `ADR-091`).',
      ],
      Fixed: [
        'Eliminate SSR-to-client React hydration mismatch on initial `BookCard` cover rendering (`useOfflineCoverImage.ts`, `BookCard.tsx`, `HomeClient.tsx`) by gating `indexedDB` and `getMemoryCachedCoverUrl` lookups behind `useSyncExternalStore` + `ssrInitialSourceKey` without skeleton flicker, remove invalid non-HTTP helper export `clearSiteCardPngCache` from `src/app/og/site.png/route.ts` to unblock `next build` TypeScript route validation, and expand behavioral tests across `seo-hub-data`, `useAccountSecurityActions`, `PublicProfileView`, `auth-credentials-actions`, `book-export-runner`, `annotation-cloud-sync`, and `useOfflineCatalogFallback` (`ADR-080`, `ADR-087`, `ADR-090`).',
      ],
    },
  },
  {
    version: '2.9.160',
    date: '2026-12-13',
    title: 'SSR Catalog & Reader SEO Architecture, /og/site.png Social Card & 52 Discovery Hubs',
    sections: {
      Added: [
        'Introduce pure hub registry (`src/lib/seo-hubs.ts`), 24h `unstable_cache`-backed SSR gateway (`src/lib/catalog/seo-hub-data.ts`), `<DiscoveryHubView />`, `1200×630` Satori `/og/site.png` (`bookCardRateLimiter`, `CORP: cross-origin`), and `52` indexable discovery routes (`/genres`, `/genres/[slug]`, `/languages/[code]`) emitting `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD wired cleanly into `Footer.tsx`, `robots.ts`, `sitemap.ts` (`v3`), and 3-tier reader breadcrumbs (`ADR-090`).',
      ],
      Improved: [
        'Extract `<HomeClient />` so async `src/app/page.tsx` hydrates 24h-cached initial catalog cards via `useBooks` `initialData` (bypassed on `rsc=1`), upgrade `SITE_CONFIG.HOME_TITLE` / `HOME_DESCRIPTION`, `summary_large_image` `/og/site.png`, single-`<h1>` `HeroSearch.tsx` + `Direct EPUB, HTML, & Plain Text.`, `formatReaderDocumentTitle` (`— Read Free Online | Bookarium`, `78`-char cap), dynamic `og:locale`, and `"free online, EPUB & HTML"` fallback copy, plus consolidate `/read/[id]` onto a single `<h1>` with crawlable `<Link>` nav, editions, genre pill, and related books (`ADR-016`, `ADR-090`).',
      ],
      Fixed: [
        'Suppress `Book` and `BreadcrumbList` Schema.org JSON-LD scripts whenever `shouldNoIndex` is active in `src/app/read/[id]/layout.tsx`, validate `copyright !== true` and drop synthetic rolling `new Date()` `lastModified` stamps in `src/app/sitemap.ts` (`SITEMAP_TOP_BOOKS_LIMIT = 5000`), disallow personal app routes in `robots.ts`, and preserve Mode-0 graceful fallback across SSR catalog and hub loaders with zero SQL/RLS changes (`ADR-016`, `ADR-080`, `ADR-090`).',
      ],
    },
  },
];

const RELEASES = [...ACTIVE_RELEASES, ...ARCHIVED_RELEASES];

function generateChangelog() {
  let content = `# Changelog

All notable changes to Bookarium are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---
`;

  const hasUnreleased =
    UNRELEASED &&
    UNRELEASED.sections &&
    Object.values(UNRELEASED.sections).some(
      (items) => Array.isArray(items) && items.length > 0
    );

  if (hasUnreleased) {
    content += `\n## [Unreleased]\n`;
    if (UNRELEASED.title) {
      content += `### *${UNRELEASED.title}*\n\n`;
    }
    for (const [sectionName, items] of Object.entries(UNRELEASED.sections)) {
      if (Array.isArray(items) && items.length > 0) {
        content += `### ${sectionName}\n`;
        for (const item of items) {
          content += `- ${item}\n`;
        }
        content += '\n';
      }
    }
  }

  for (const rel of RELEASES) {
    content += `\n## [${rel.version}] - ${rel.date}\n`;
    if (rel.title) {
      content += `### *${rel.title}*\n\n`;
    }

    for (const [sectionName, items] of Object.entries(rel.sections)) {
      if (items && items.length > 0) {
        content += `### ${sectionName}\n`;
        for (const item of items) {
          content += `- ${item}\n`;
        }
        content += '\n';
      }
    }
  }

  // Link ADRs if available
  const decisionsCorpus = loadDecisionsCorpus(rootDir);
  if (decisionsCorpus.adrCount > 0) {
    content += `---

## Architectural Decision Records (ADRs)
The following key architectural decisions are recorded in [\`docs/DECISIONS.md\`](docs/DECISIONS.md):
`;
    for (const adr of decisionsCorpus.adrs) {
      content += `- **${adr.heading}**\n`;
    }
    content += '\n';
  }

  const nextContent = content.trim() + '\n';
  const existingContent = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath, 'utf-8') : '';
  if (existingContent && existingContent.replace(/\r\n/g, '\n') === nextContent.replace(/\r\n/g, '\n')) {
    console.log('✔ [IDEMPOTENT] CHANGELOG.md unchanged. Preserving existing file.');
    return;
  }

  fs.writeFileSync(changelogPath, nextContent, 'utf-8');
  console.log('✔ [SUCCESS] CHANGELOG.md generated successfully.');
}

function syncReadmeLatestRelease() {
  if (!fs.existsSync(readmePath)) return;
  const readmeContent = fs.readFileSync(readmePath, 'utf-8');
  const startMarker = '<!-- BEGIN:latest-release -->';
  const endMarker = '<!-- END:latest-release -->';

  const startIndex = readmeContent.indexOf(startMarker);
  const endIndex = readmeContent.indexOf(endMarker);

  if (startIndex === -1 || endIndex === -1) return;

  const latest = RELEASES[0];
  if (!latest) return;

  // Pick up to 6 highlights across all active sections (Added, Changed, Refactored, Fixed, Security)
  const topHighlights = [];
  const sectionOrder = ['Added', 'Changed', 'Refactored', 'Fixed', 'Security'];
  for (const sectionName of sectionOrder) {
    const items = latest.sections && latest.sections[sectionName];
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (topHighlights.length >= 6) break;
      if (!topHighlights.includes(item)) topHighlights.push(item);
    }
  }

  const findColonOutsideBackticks = (text) => {
    let inCode = false;
    for (let i = 0; i < text.length - 1; i++) {
      if (text[i] === '`') {
        inCode = !inCode;
        continue;
      }
      if (!inCode && text[i] === ':' && text[i + 1] === ' ') {
        return i;
      }
    }
    return -1;
  };

  const bullets = topHighlights
    .map((item) => {
      const colonIdx = findColonOutsideBackticks(item);
      if (colonIdx !== -1 && !item.startsWith('**')) {
        let heading = item.slice(0, colonIdx);
        // Condense long trailing file-path lists in heading while preserving ADR-XXX citations
        heading = heading.replace(/\s*\(([^()]*`[^()]*)\)$/, (fullMatch, inner) => {
          const adrs = [...inner.matchAll(/\bADR-\d{3}\b/g)].map((m) => m[0]);
          if (adrs.length > 0 && inner.split(',').length > 3) {
            return ` (\`${adrs.join('`, `')}\`)`;
          }
          return fullMatch;
        });
        return `- **${heading}**: ${item.slice(colonIdx + 2)}`;
      }
      if (!item.startsWith('**') && item.startsWith('Fixed ')) {
        return `- **Fix**: ${item}`;
      }
      return `- ${item}`;
    })
    .join('\n');

  const replacement = `${startMarker}
## 🛠️ Latest Improvements (v${latest.version})

${bullets}

> 📖 **Complete Historical Ledger**: For full chronological release notes, breaking changes, and migration details across all versions, see [**\`CHANGELOG.md\`**](CHANGELOG.md).
${endMarker}`;

  const updatedReadme =
    readmeContent.substring(0, startIndex) +
    replacement +
    readmeContent.substring(endIndex + endMarker.length);

  if (updatedReadme !== readmeContent) {
    fs.writeFileSync(readmePath, updatedReadme, 'utf-8');
  }
  console.log(`✔ [SUCCESS] README.md latest release section synchronized (v${latest.version}).`);
}

function syncReleaseVersionFiles() {
  const latest = RELEASES[0];
  if (!latest || !latest.version) return;
  const ver = String(latest.version).trim();
  const [major, minor] = ver.split('.');
  const majorMinor = `${major}.${minor}`;

  // 1. package.json
  const pkgJsonPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    const rawPkg = fs.readFileSync(pkgJsonPath, 'utf-8');
    const updatedPkg = rawPkg.replace(/"version":\s*"[^"]+"/, `"version": "${ver}"`);
    if (updatedPkg !== rawPkg) {
      fs.writeFileSync(pkgJsonPath, updatedPkg, 'utf-8');
    }
  }

  // 2. package-lock.json
  const lockPath = path.join(rootDir, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const rawLock = fs.readFileSync(lockPath, 'utf-8');
    const updatedLock = rawLock.replace(
      /^(\{\s*"name":\s*"bookarium",\s*"version":\s*)"[^"]+"([\s\S]*?"packages":\s*\{\s*"":\s*\{\s*"name":\s*"bookarium",\s*"version":\s*)"[^"]+"/,
      `$1"${ver}"$2"${ver}"`
    );
    if (updatedLock !== rawLock) {
      fs.writeFileSync(lockPath, updatedLock, 'utf-8');
    }
  }

  // 3. SECURITY.md
  const secPath = path.join(rootDir, 'SECURITY.md');
  if (fs.existsSync(secPath)) {
    const rawSec = fs.readFileSync(secPath, 'utf-8');
    const updatedSec = rawSec
      .replace(/\|\s*\*\*\d+\.\d+\.x\*\*\s*\|\s*✅\s*\|/, `| **${majorMinor}.x** | ✅ |`)
      .replace(/\|\s*<\s*\d+\.\d+\.0\s*\|\s*❌\s*\|/, `| < ${majorMinor}.0 | ❌ |`);
    if (updatedSec !== rawSec) {
      fs.writeFileSync(secPath, updatedSec, 'utf-8');
    }
  }
}

if (require.main === module) {
  syncReleaseVersionFiles();
  generateChangelog();
  syncReadmeLatestRelease();
}

module.exports = {
  UNRELEASED,
  ACTIVE_RELEASES,
  RELEASES,
  syncReleaseVersionFiles,
  generateChangelog,
  syncReadmeLatestRelease,
};
