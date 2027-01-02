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
      '**Batch B (`GAP-04`, `GAP-05`, `GAP-06`) — Zero-Tracker Full-Stack Observability, Quota-Proof First-Party Client Crash Beacon & Twice-Weekly Supabase Keep-Alive**: Add Edge-safe server reporter (`src/lib/server-error-reporter.ts`, `476` → `477` suites) emitting sanitized single-line JSON and optional SSRF-validated HTTPS webhook alerts (`ERROR_ALERT_WEBHOOK_URL`) via Next.js `after()` capped at `<= 1` / fingerprint / `15m` and `<= 3` / `15m` per isolate (`1.5s` timeout); add quota-proof first-party `POST /api/client-errors` (`clientErrorsRateLimiter` `10/min/IP`, `2 KiB` cap, `204 no-store`, proxy-excluded) and `src/lib/client-error-reporter.ts` (`<= 3`/session, `100%` fatal / `10%` minor sampling, `/auth/*` & extension filtering, `477` → `479` suites); and add zero-`npm ci` `.github/workflows/supabase-keepalive.yml` (`cron: 13 4 * * 1,4`, `11` → `12` workflows) (`ADR-073`, `ADR-085`, `ADR-092`, `ADR-094`).',
      '**Batch C (`GAP-02`) — Ephemeral PostgreSQL 17 CI Schema Verification**: Add parallel `schema-verify` job to `.github/workflows/ci.yml` (`postgres:17-alpine`, `POSTGRES_HOST_AUTH_METHOD: trust`, `10m` timeout, placed after `validate:` preserving `syncPipelineGuideCiBlock()`) executing `supabase/verify/ci-auth-shim.sql`, double-applying `supabase/schema.sql` without `-1`/`--single-transaction`, and asserting `9` live behavioral groups (`handle_new_user`, column grants/`invite_rate_limit_events`, `update_scholar_username`, bookshelf guards, `enforce_user_row_quota` transition table, `extensions.unaccent` FTS/`query_books_by_facet`, fellowship dual-`100%` auto-complete, deletion challenge/`delete_current_user`, and public/session RPCs) in `supabase/verify/ci-schema-assertions.sql` (`ADR-073`, `ADR-079`, `ADR-081`, `ADR-086`).',
      '**Batch D (`GAP-08`, `GAP-12`) — Read-Only Commonplace Notebook Export & Keyless Edge-CDN-Shared Shelf Recommendations**: Add 100% client-side offline-ready Commonplace Notebook exporter (`src/lib/notebook-export.ts`, `NotebookExportModal.tsx`, `479` → `481` suites) supporting Markdown (`.md`), sandboxed zero-`<script>` standalone HTML5 (`.html` with strict CSP `<meta>` & pure-CSS Day/Sepia/Dark switcher), and plain-text (`.txt`) downloads grouped by volume with `buildBookShareUrl(bookId)` links, CRLF/control-char/`<`/`>` hygiene, and explicit opt-in `includeFellows: false` default beside `"Clear All Highlights"` in `NotebookView`; and add lazy-gated keyless `"What to Read Next"` shelf recommendations (`src/lib/shelf-recommendations.ts`, `BookshelfRecommendationsStrip.tsx`, `481` → `483` suites) mounted below Bookshelf pagination via `IntersectionObserver` (`rootMargin: 200px`), strictly reusing the `32` canonical single-facet `topic=` + `sort=popular` default `24`-item Edge CDN keys (`128` global keys) with 100% client-side exclusion, `<= 2★` dampening, and max-2-per-author ranking (`ADR-038`, `ADR-072`, `ADR-080`, `ADR-089`, `ADR-090`).',
      '**Batch E (`GAP-09`) — In-Reader Classic Dictionary & Private R2 Webster\'s 1913 Shards**: Add zero-external-API classic dictionary lookup inside `TextHighlightPopover` (`Define` button for single non-fellow words, `bookLanguage` threaded from `BookReaderClient` via `ReaderOverlaysHost`) backed by `src/lib/dictionary-lookup.ts` (archaic `-eth`/`-est` & inflected English stemmer + built-in `CLASSIC_ARCHAIC_GLOSSARY` offline/Day-1 fallback), `useDictionaryLookup` (`QueryClientContext`-guarded, `staleTime: Infinity`), cookie-free `GET /api/dictionary?prefix=` (`dictionaryRateLimiter` `60/min/IP`, `guardScraperBotRequest`, bounded `64`-entry `5m` LRU, `30d` CDN `Vercel-Cache-Tag: dictionary` capped at `702` global keys, promoted to `TIER_1` `318` → `319`, excluded from `src/proxy.ts`), `fetchR2DictionaryShard` (`MAX_R2_DICTIONARY_SHARD_BYTES = 512 KiB`), and offline zero-dependency `scripts/build-dictionary-shards.js` (`dict/en/<prefix>.json.gz`, `483` → `487` suites) (`ADR-080`, `ADR-082`, `ADR-084`, `ADR-095`).',
      '**Batch F (`GAP-10`, Milestone 12) — Dual-Page Open-Book Spread Reader Mode & 20-Key Preferences**: Add opt-in responsive 2-page open-book spread (`>= 1024px` via `useSpreadViewport` `useSyncExternalStore`, `487` → `488` suites) in `ReaderSurface` using two independent untransformed sibling leaf containers (`reader-content-body` / `reader-content-body-right`, center spine gutter, blank verso end-of-section ornament, zero CSS `columns-2`) preserving monotonic `Y` bookmark geometry; add chapter-aligned odd/even spread math (`alignPageToSpreadStart`, `resolveSpreadPair`) with `±2` stepping, `3d -> fade` coercion, spread-aware highlights (`[data-chapter-page]`), Spoiler Shield, right-leaf bookmarks, concatenated TTS offset splitting, `ReaderFooter` spread counters, `ReaderControls` & `AccountTypographySubPanel` toggles with 2-column specimen preview, and `pageLayout` in `FACTORY_PREFERENCES` (`19` → `20` cloud keys, backward-compatible `\'single\'` fallback, zero SQL migration) (`ADR-018`, `ADR-068`, `ADR-080`, `ADR-089`, `ADR-096`).',
      '**Batch G (`GAP-13`, `GAP-14`, Milestone 13, `[RUN BEFORE PUSH]`) — Zero-UGC Seasonal Reading Challenges & Double-Opt-In Public Scholar Directory**: Add 4 rotating curated quarterly public-domain reading anthologies (`src/config/challenges-config.ts`, `src/lib/challenges-engine.ts`, `SeasonalChallengesCard.tsx`, `\'seasonal-anthologist\'` accolade in `ACCOLADES_CATALOG` `14` → `15`, mounted in Account Habits tab & Guest/Offline workspace, `0` new tables, `$0` quota); and add double-opt-in Public Scholar Directory (`profiles.show_in_directory` default `false`, `idx_profiles_public_directory`, `get_public_scholar_directory()` RPC omitting free-text `bio`/`preferences`, Group 10 CI assertion, quota-proof 10-page Edge-cached `GET /api/profiles/directory` promoted to `TIER_1` `319` → `320` with `profileDirectoryRateLimiter` `60/min/IP` & `Vercel-Cache-Tag: scholar-directory`, `useScholarDirectory`, lazy collapsed `ScholarDirectorySubTab`, `"Share Your Sanctuary Link"` callout in `ReaderCircleSubTab`, and `/privacy` disclosure; `488` → `494` suites) (`ADR-027`, `ADR-033`, `ADR-080`, `ADR-097`).',
    ],
    Changed: [
      '**Batch B Observability Wiring & Error Boundary Hardening (`GAP-04`, `GAP-05`)**: Route `src/instrumentation.ts`, `src/lib/r2-client.ts` (including previously silent text/archive stream timeout & invalid-payload branches), `src/proxy.ts` (`updateSession` catch), and all `11` API/auth `catch` handlers through `reportServerError`; mount `installGlobalClientErrorHandlers()` inside `Providers` and `PublicShellClient`; add inline dark sanctuary fallback styles to `global-error.tsx` and shared `attemptOneTimeChunkReload()` recovery to `(public)/error.tsx` and `(app)/error.tsx`; update `src/mocks/handlers.ts`, `contracts-catalog.js` (`315` → `318`), `runtime-boundaries.js` (`ERROR_ALERT_WEBHOOK_URL`), `pass05-secret-scanner.js`, and generator/doc metadata (`ADR-073`, `ADR-080`, `ADR-092`, `ADR-094`).',
      '**Batch C (`GAP-03`) — AST Parse Cache, Pure-Node Suite Migrations & Local Verifier DX**: Add bounded `2,048`-entry `parseModuleAstCached` / `clearAstParseCache` in `scripts/lib/ast/dependency-graph.js` (exact `entry.source === source` check) adopted by `contracts-catalog.js`, `cross-boundary-coupling.js`, and `architecture-catalogs.js`; migrate `8` suites from `jsdom` to pure `node` (`vitest.config.mts` + `architecture-catalogs.js` `isNodeSuite()` mirror, tiny test-only stubs); add local-only `--skip-build` / `--skip-tests` flags to `scripts/verify-build.js` (fail-closed rejected when `CI=true`); and batch independent read-only Pass 7 probes in `scripts/lib/verify/live-server-probe.js` (`PROBE_BATCH_SIZE = 6`, keeping `/` nonce-rotation checks sequential) (`ADR-079`, `ADR-080`, `ADR-081`).',
      '**V8 Coverage Headroom Push & Tiered Floor Upgrade (`95/95/92/85` → `96/96/93/86`)**: Replace `13` inline `= () => {}` prop defaults in `AccountPreferencesSection.tsx` with a single module-level `NOOP` helper (zero behavior change) and expand co-located pure-Node, API, Reader, Account, and core library test suites (`dictionary-lookup`, `r2-client`, `server-error-reporter`, `client-error-reporter`, `api/profiles/revalidate`, `api/books/content`, `ConnectedAccountPreferencesSection`, `AccountTypographySubPanel`, `NotebookExportModal`, `useSpreadViewport`, `ReaderSurface`, `TextHighlightPopover`, `compendium-collection-stats`, `auth-profile-sync`, `offline-cover-cache`, `reader-bookmark-geometry`), upgrading enforced `vitest.config.mts` thresholds and all Pass 5-checked scripts, guides, and GitHub templates to `96/96/93/86` (`ADR-073`, `ADR-080`).',
    ],
    Refactored: [],
    Fixed: [
      '**Batch C (`ast-parser.test.ts` Pre-Batch-B Drift)**: Align `scripts/lib/ast-parser.test.ts` with live Batch B tier counts (`TIER_1` `33` → `35`, `TIER_2` `56` → `57`, total `315` → `318`) and `clientErrors: 10` inside synthetic and live `rateLimits` assertions (`ADR-073`, `ADR-094`).',
      '**UI/UX Audit Batch A (`F-01`, `F-02`, `F-03`, `F-04`, `F-09`) — Overlay Stacking, Single-Mount Previews & Focus Containment**: Elevate blocking dialogs/alerts above reader chrome (`Modal`/`AuthModal`/`AccoladeCelebrationModal`/`BottomSheetDrawerShell` portaled at `z-[10010]`, `ConfirmActionModal`/`DeleteAnnotationModal` at `z-[10015]`, `providers.tsx` banners at `z-[10018]`, `ReaderShareModal` backdrop `z-[10004]`), add `ariaLabel`/`ariaLabelledBy` on `Modal` (`GutenbergInfoModal`, `ShelfFormModal`), and focus dialog containers (`autoFocus: \'container\'`) with non-passive backdrop listeners preserving zero-CLS no-lock scrolling on `BottomSheetDrawerShell`. Gate `HomeOverlays` previews via SSR-safe `useSyncExternalStore` (`min-width: 1024px`). Upgrade `useDialogFocusTrap` with a topmost-dialog stack, `Escape` `preventDefault`/`stopPropagation`, JSDOM-safe hidden filtering, ref-counted scroll lock, and `inertBackground`; isolate reader `Escape` across `TextHighlightPopover`, `ReaderHighlightAdjustOverlay`, `BookReaderClient`, and `useReaderExitBookmark`; and mark hidden `ReaderHeader`, `ReaderFooter`, and `Navbar` `inert` (`ADR-058`, `ADR-080`, `ADR-081`).',
      '**UI/UX Audit Batch B (`F-05`, `F-06`, `F-08`, `F-10`) — Unified 3-Theme Contrast, Sepia Parity & Spine Calibration**: Define `--warning`/`--warning-foreground` (`globals.css`, `tailwind.config.ts`), add `color-scheme: light/dark` across `:root`/`.dark`/`.sepia`, calibrate `--input` (`>= 3.09:1`), `--destructive` (`#b91c1c`/`#fca5a5`), Light/Sepia `::selection`, `.sepia .spine-board-edge*`, and all 15 light-surface `--spine-muted-ink` values (`>= 5.08:1`, bumping `BookshelfSpine` author text to `10px`). Add `sepia:` overrides across all 7 highlight tokens, `BOOKMARK_DRAWER_TOKEN`, `FELLOW_NOTEBOOK_CARD_TOKEN`, and all 53 UI/legal/reader files; align `READER_THEMES.sepia.popoverBg` and `TextHighlightPopover` to dark espresso (`#3c281e`); add warm parchment backing (`#f7efe2`) on EPUB `<img>`/`<svg>`/`<math>` in Sepia; upgrade `Input`/`Textarea`/`Switch` (`24x44px`, `border-input`); and route tinted emerald/info status tokens in `Alert`, `Badge`, `EditorialUnderlineTabs`, `ThemeIcon`, `AccountIdentityCard`, `AuthPasswordFields`, and `SymposiumPactsSubTab` to WCAG AA (`ADR-001`, `ADR-019`, `ADR-055`, `ADR-079`, `ADR-080`).',
      '**UI/UX Audit Batch C (`F-07`, `F-11`, `F-12`, `F-13`, `F-28`, `F-30`) — Semantic HTML, Keyboard/ARIA & Reduced Motion**: Export `buttonVariants`, switch `Button` destructive styling to `bg-destructive`/`text-destructive-foreground`, map disabled non-button links to `aria-disabled`, and default `ConfirmActionModal` to `sm` buttons with optional `backdropClassName`. Remove all 12 nested `<Link><Button>` pairs (`PrivateProfileNotice` secondary link → `ROUTES.COMPENDIUM`). Add Skip-to-Main-Content links, `<main id="main-content" tabIndex={-1}>` across routes and 6 error/loading/404 boundaries (`global-error.tsx` `role="alert"` + `type="button"`), and sequential headings (`ExLibrisBookplate` `headingLevel`). Upgrade `EditorialUnderlineTabs` (Arrow/Home/End, `div[role=tablist]`), `StarRating` (focus tracking, `24px`, contrast), and `Navbar` (menu cycling, `focus-visible:`, `aria-describedby`). Add keyboard-accessible `<mark>` highlights, `TextHighlightPopover` focus trap, `GlobalTitleTooltip` `aria-describedby` keeping Enter/Space copy feedback, `OfflineStorageLimitCard` quota bar/denial notice, and reduced-motion guards (`ADR-079`, `ADR-080`, `ADR-081`, `ADR-086`, `ADR-089`).',
      '**UI/UX Audit Batch D (`F-14`, `F-15`, `F-23`, `F-24`, Reader `F-31`) & `HomeClient.test.tsx` Fix**: Measure live `reader-speech-bar` rect in `TextHighlightPopover`, add safe-area/resize clamping to `ReaderFloatingToolsPod`, elevate Zoom HUD (`z-[10002]`, `role="status"`), and make `ReaderLoadingView`/`ReaderErrorView` scrollable with offline guidance and a Library link. Mirror right-leaf spread bookmarks (`side="right"`), add outer-margin rails, widen mobile gutter (`pl-8 pr-5`), and restore focus rings on active bookmarks and `CollectionFloatingSearch`. Scale EPUB prose in `em`, drop dead `<a>` underlines, add `scroll-mt-28` and reduced-motion fragment scroll, and restore hidden bars on `Escape`/button. Add device-local `singleKeyShortcutsEnabled` (WCAG 2.1.4 `/` toggle), modal guards, `role="dialog"` on `ReaderControls`/`ReaderAnnotationsDrawer`, `aria-live` regions, `menuitemradio` speed presets, `!isSupported` Speech fallback, `text-base sm:text-xs` reader inputs, `min-h-6` targets, and desktop `matchMedia` stubs in `HomeClient.test.tsx` (`ADR-018`, `ADR-058`, `ADR-080`, `ADR-089`, `ADR-096`).',
      '**UI/UX Audit Batch E (`F-16`, `F-17`, `F-25`, `F-26`, Discovery/Bookshelf `F-31`, `F-33`)**: Pass live offline store counts into `CatalogOfflineView`, drop `#book-grid-content` `z-20`, lift shelf rows to `z-[45]` with first-row downward `BookshelfSpineHoverCard` flip and `ArrowLeft`/`ArrowRight`/`Escape` spine nav, unclip `BookCard` topic popovers with focus-in/restore, and add mobile active filter chips, hero scroll feedback, 1-char `CollectionFloatingSearch` alert, `Footer` `hasFloatingDock`/SR/focus polish, and dock-safe `providers.tsx` banners. Add `HeroFeaturedBook3D` mobile link/shuffle (`Next passage`), `HeroSearch` `type="search"`/deduped `<h2>`s, `scroll-mt-32`, native `<button>` `CatalogTelemetryBadge`, WAI-ARIA Arrow/Home/End radiogroups (`QuickColorSwatchPopover`, `ReadingStatusSelector`, `NotebookQuoteCard`, filter drawers), `aria-pressed` filter pills, textarea `aria-label`s, fellows export hint, named shelf-delete copy, `text-base` inputs, `>= 24px`/`40px` targets, truncated `title` tooltips, `aspect-[3/4]` skeletons, and `<img>` dimensions/`decoding="async"` (`ADR-008`, `ADR-038`, `ADR-080`, `ADR-089`, `ADR-093`).',
      '**UI/UX Audit Batch F (`F-18`, `F-19`, `F-20`, `F-21`, `F-22`, `F-27`, `F-29`, Privacy `F-31`, `F-34`) — Zero-FOUC Public Theme Sync, Auth/Turnstile A11y & Polish**: Add SHA-256-hashed `PUBLIC_PREPAINT_THEME_SCRIPT` (`467 B`, `src/lib/csp.ts`, `next.config.ts`, zero `\'unsafe-inline\'`) on `(public)/layout.tsx` & `global-not-found.tsx`, `appleWebApp` metadata, `#f9f8f6` manifest `background_color`, dynamic `<meta name="theme-color">` sync, `activeView={null}` on legal pages (`/privacy` `text-xs`), responsive SSR hub header/`Sign In`/`PublicThemeToggleButton`/`BackToTop`, and unused Tailwind token cleanup. Add `role="meter"`, Turnstile theme sync/loading/Retry, `autoComplete`/`aria-invalid`/`role="alert"`/`status` on auth & account forms, distinct Sepia chart tokens, `320px` overflow fixes, dossier focus-on-open, inline guest accolade filters, non-dimmed mobile `CompendiumBottomDock` (`w-10 h-10`), roving `radiogroup`/`tablist` keys, `aria-pressed`/`progressbar`/`img`/unique link labels, bulletized Rule-9 `AccountDeleteModal`, and empty-shelf/TTS/clipboard polish (`ADR-005`, `ADR-022`, `ADR-072`, `ADR-080`, `ADR-086`, `ADR-092`, `ADR-093`).',
    ],
    Security: [],
  },
};

// Exhaustive milestone catalog adhering to Keep a Changelog 1.0.0 & SemVer
const ACTIVE_RELEASES = [
  {
    version: '2.10.0',
    date: '2027-01-01',
    title: 'Compendium Analytics & Observatory, AI Discoverability, Cache Coherency & Cybersecurity Hardening',
    sections: {
      Added: [
        '**Compendium Inline Collection SPA View Batch D (`COMP-12`: `CompendiumCollectionView`, `ROUTES.COMPENDIUM_COLLECTION`, `robots.ts`)**: Add inline `/compendium?collection=<slug>` browsing (`464` → `465` suites) keeping Reading List and Category clicks inside the persistent `/compendium` app shell with live visitor jurisdiction filtering, sibling collection pills, `limit: 48` sort controls, capped-48 disclosure, and inline Book Dossier drill-down while disallowing `/*?*collection=*` in `robots.ts` to protect canonical `/collections/[slug]` SEO authority; align `AppShellChromeProvider.test.tsx` with Batch B\'s `120ms` focus/hover prefetch debounce (`ADR-080`, `ADR-093`).',
        '**Compendium Statistics Batch 1 (`STAT-01`–`STAT-03`, `STAT-05`)**: Add zero-schema inline `Volumes | Statistics` analytics for all Reading Lists & Categories (`CompendiumCollectionStats`, `useCollectionStats`, `taxonomy-aggregator.js` Pass 2 populating existing `catalog_taxonomies.stats JSONB` + uncapped `distinctLanguages` on authors), extract shared zero-dep primitives (`compendium-stats-helpers.ts`, `compendium-collection-stats.ts`, `CompendiumChartPrimitives.tsx`, `465` → `469` suites), add clickable `Archive Shelves` -> `?collection=` and unblocked cached `fullStats`, add a zero-network `Timeline` 7-century `Authors | Volumes` histogram (`CompendiumArchivePanels`), and upgrade populated `/api/books/taxonomies` responses to `7d` `Vercel-CDN-Cache-Control: s-maxage=604800` with `Vercel-Cache-Tag: catalog,taxonomies` (`ADR-036`, `ADR-080`, `ADR-093`).',
        '**Compendium Statistics Batch 2 (`STAT-04`, `[RUN BEFORE PUSH]`)**: Expand `public.catalog_taxonomies.kind` `CHECK` (`chk_catalog_taxonomies_kind_valid`) to include `genre`, `language`, and `era` (`+58` fixed hub rows, `~6 KB`, `stats: null`) aggregated weekly via `HUB_GENRE_DEFS`/`HUB_LANGUAGE_DEFS`/`HUB_ERA_DEFS` matching `GENRE_FACETS`, `CATALOG_LANGUAGES`, and `LITERARY_ERAS` 1:1; widen `TaxonomyKind`, `/api/books/taxonomies`, `useCatalogTaxonomies`, `seo-hub-data.ts`, and `CompendiumPage` SSR hydration across all `6` kinds; enable `Most Volumes` / `A–Z` sorting on `/compendium` `Genres` & `Languages`; and add compact CSS Language Distribution Share and 6-Era Corpus strips with in-RAM verified author count fallback pre-sync (`ADR-080`, `ADR-090`, `ADR-091`, `ADR-093`).',
        '**Compendium Statistics Batch 3 (`STAT-08`, `[RUN BEFORE PUSH]`)**: Add lazy macro Archive Observatory 8th tab (`?tab=observatory`, `CompendiumArchiveObservatory`, `compendium-corpus-stats.ts`, `469` → `471` suites) summarizing all indexed public-domain volumes across 4 KPIs and 4 views (`Overview & Clearance`, `Centuries & Subjects`, `Most-Read Classics`, `Top Authors`) backed by `1` weekly `kind = \'corpus\', slug = \'global\'` snapshot row (`~2.5 KB` JSONB) in `public.catalog_taxonomies`, `?corpus_stats=1` (`1`-entry `__bookariumCorpusStatsCache`, `7d` Edge CDN `catalog,taxonomies` / `5m` pending), `useCorpusStats`, and instant directory-index fallback offline/pre-sync (`ADR-036`, `ADR-080`, `ADR-093`).',
        '**AI Discoverability & Trust Anchors Batch A (`AID-02`, `AID-03`, `AID-04`, `AID-06`)**: Add static Edge-cached `public/llms.txt` (`llmstxt.org` when-to-use guide & canonical URL map, excluded from `src/proxy.ts` and allowed in `robots.ts`), add build-time static `(public)` `/about` and `/contact` pages (`revalidate = false`, expanding `publicIsrPrefixes` / `allowedPublicIsrSources` from `9` → `11`, `471` → `475` suites, linked from Footer `About & Legal`, `robots.ts`, and `sitemap.ts`), enrich `Organization` JSON-LD with `sameAs` + `contactPoint` on both root layouts, and fix homepage sequential `H1 → H2 → H3` heading hierarchy across `HeroFeaturedBook3D`, `HeroSearch`, `HomeClient`, `BookCard`, and `EditorialQuoteSection` with zero visual change (`ADR-016`, `ADR-090`, `ADR-092`).',
        '**AI Discoverability Scoped Markdown Negotiation Batch B (`AID-05`)**: Add pure RFC 9110 `Accept: text/markdown` negotiation helper (`src/lib/markdown-negotiation.ts` + pure-Node suite, `475` → `476` suites) and wire it strictly into `src/proxy.ts` for `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app `404` paths (`404 no-store`, `Vary: Accept`) ahead of SSR while appending `Accept` to `Vary` on `/` HTML responses (leaving `(public)` `7d` ISR hubs untouched and scanner/bot guards fail-closed), plus 3 `Pass 7` loopback assertions in `scripts/lib/verify/live-server-probe.js` (`ADR-016`, `ADR-092`).',
        'Add `UNRELEASED` changelog buffer and `npm run release:cut` (`scripts/cut-release.js` + `scripts/cut-release.test.ts`) automating SemVer bump computation (`--auto`/`patch`/`minor`/`major`), active-release archiving, and 6-file version sync, plus guarded 3-job `release.yml` auto-publishing on `master` (subsequently switched to `workflow_run` after `CI Pipeline`: `check-release` → `verify` → `publish`) (`ADR-079`).',
        'Add pure-Node `node:vm` Service Worker runtime suite (`src/test/service-worker.test.ts`, bumping total suites from `460` → `461`) executing live `public/sw.js` across `install`/`activate`/`message`/`fetch` security and offline boundaries, and close high-risk branch coverage gaps across `useAuthStore.test.ts`, `epub-reader.test.ts`, `offline-storage.test.ts`, `offline-cover-cache.test.ts`, `AccountDeleteModal.test.tsx`, `confirm-deletion/page.test.tsx`, `auth/callback/route.test.ts`, `middleware.test.ts`, `r2-client.test.ts`, and `api-utils.test.ts` (`ADR-080`).',
        'Extract Pass 0.5 secret/Trojan-Source/JWT/env/client→server AST scanner from `scripts/verify-build.js` into `scripts/lib/verify/pass05-secret-scanner.js` (shell-free `execFileSync`) with co-located `scripts/lib/verify/pass05-secret-scanner.test.ts`, add `scripts/approval-gate.test.ts` and `scripts/open-browser.test.ts` (shrinking `STANDALONE_RUNNER_SCRIPTS` from `10` → `8`, promoting `pass05-secret-scanner.js` into `TIER_4_CONTRACTED_MODULES` `100` → `101` / `267` → `268`, and raising total suites from `461` → `464`) (`ADR-073`, `ADR-079`, `ADR-081`).',
        'Close high-ROI UX, sync, and thin-suite coverage gaps across `11` existing `src/` Vitest suites (`ReaderFooter.test.tsx`, `reader-layout-utils.test.ts`, `fellowship-mutations.test.ts`, `reader-cloud-sync.test.ts`, `bookshelf-cloud-sync.test.ts`, `providers.test.tsx`, `useAuthModalController.test.ts`, `useNotebookViewController.test.ts`, `ReaderOverlaysHost.test.tsx`, `useReaderSpeechOrchestrator.test.ts`, and `AppShellChromeProvider.test.tsx`) (`ADR-080`).',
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
        'Align `ReaderCircleSubTab.tsx` invitation guidance copy with `invite_scholar_by_username(TEXT)` and `reader_circles` INSERT RLS so scholars know their own sanctuary may remain Private while the invited companion must have a Public Scholar Profile (`ADR-033`, `ADR-080`, `ADR-086`).',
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
  },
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
];;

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
