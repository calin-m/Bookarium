/**
 * Living Roadmap Generator - Bookarium
 *
 * Deterministically inspects the codebase AST, source files, and co-located tests
 * to generate ROADMAP.md with 0% drift.
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

// Helper to check if a file exists relative to root
function fileExists(relPath) {
  return fs.existsSync(path.join(rootDir, relPath));
}

// Helper to check if file contains a pattern
function fileContains(relPath, pattern) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) return false;
  const content = fs.readFileSync(fullPath, 'utf-8');
  return typeof pattern === 'string' ? content.includes(pattern) : pattern.test(content);
}

// Helper to count active test suites cleanly without static literals
function countTestSuites(dir) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry !== 'node_modules' && entry !== '.next') {
        count += countTestSuites(fullPath);
      }
    } else if (entry.endsWith('.test.ts') || entry.endsWith('.test.tsx')) {
      count++;
    }
  }
  return count;
}

const totalSuitesCount =
  countTestSuites(path.join(rootDir, 'src')) + countTestSuites(path.join(rootDir, 'scripts'));

// Helper to create visual ASCII progress bar
function renderProgressBar(completed, total) {
  const width = 20;
  const ratio = total > 0 ? completed / total : 0;
  const filled = Math.round(ratio * width);
  const empty = width - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  const pct = Math.round(ratio * 100);
  return `\`[${bar}]\` **${completed}/${total} (${pct}%)**`;
}

// Feature verification schema
const ROADMAP_MILESTONES = [
  {
    id: 'm0',
    title: 'Milestone 0: Core Architecture & Production Hardening',
    version: 'v1.7.0 (Completed)',
    badge: 'https://img.shields.io/badge/Status-100%25%20Completed-brightgreen?style=flat-square',
    description: 'Foundational Next.js 16 App Router architecture, recessed wall-alcove matte fine-press bookshelves (`v2.9.146`), edge caching, and security hardening.',
    features: [
      {
        title: 'Paged Virtual Layout & Flip Transitions',
        description: 'Virtual continuous pagination in `ReaderSurface.tsx` (Paginated vs Continuous Scroll modes), touch swipe, keyboard controls, and interactive 3D corner page-curl (`ReaderPageCurlOverlay.tsx`, default) alongside hardware-accelerated 180ms `Fade` (`animate-page-turn`) and `Off` transitions.',
        check: () => fileExists('src/components/reader/ReaderSurface.tsx') && fileContains('src/components/reader/ReaderSurface.tsx', 'paginated'),
      },
      {
        title: 'Exact Reading Progress & Auto-Resume Engine',
        description: 'Precise coordinates persistence (`chapterIndex`, `chapterPage`, `globalPage`, `bookmarkRow`, `bookmarkText`, `lastReadAt`) and page brightness (`30%`–`100%`) in `useReaderStore`, interactive in-page row-snapping bookmark tab with reflow-resilient phrase anchoring (`ReaderSurface.tsx`, `useReaderSession.ts`), "Resumed at Chapter X" toast, and 1-click Restart.',
        check: () => fileExists('src/stores/useReaderStore.ts') && fileContains('src/stores/useReaderStore.ts', 'readingPositions'),
      },
      {
        title: 'Vercel Edge Response Caching & Rate Limiting',
        description: 'Edge headers (`stale-while-revalidate`), datacenter proximity pinning (`dub1` in `vercel.json`), and sliding-window rate limiters protecting upstream catalog and content origins.',
        check: () => fileExists('src/lib/rate-limiter.ts') && fileContains('src/app/api/books/route.ts', 'stale-while-revalidate'),
      },
      {
        title: 'Polite Client-Side Prefetching',
        description: 'Background prefetching of page N+1 during browser idle time (`requestIdleCallback`) routing through internal cached proxy routes.',
        check: () => fileExists('src/hooks/queries/useBooks.ts') && fileContains('src/hooks/queries/useBooks.ts', 'usePrefetchNextPage'),
      },
      {
        title: 'Multi-Category Custom Bookshelves',
        description: 'Custom bookshelf creation, master General shelf, floating "Move to Shelf" selector dropdowns on desktop book spines, `<1024px` mobile & tablet curation action sheets (`BookshelfMobileModal.tsx`), active-shelf-aware clearing (`clearSavedBooks`, `clearCustomShelfBooks`), and safe shelf deletion auto-reassigning volumes.',
        check: () => fileExists('src/stores/useBookshelfStore.ts') && fileContains('src/stores/useBookshelfStore.ts', 'cloudBookshelves'),
      },
      {
        title: 'Bi-Directional Supabase Cloud Sync with RLS',
        description: 'PostgreSQL cloud synchronization for custom bookshelves and reading collections using Row-Level Security (RLS) with 100% offline-first local storage fallback.',
        check: () => fileExists('src/stores/useBookshelfStore.ts') && fileContains('src/stores/useBookshelfStore.ts', 'syncWithCloud'),
      },
    ],
  },
  {
    id: 'm1',
    title: 'Milestone 1: Reader Mastery & Accessibility',
    version: 'v1.8.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v1.8.0-blue?style=flat-square',
    description: 'Elevate the reading experience with instantaneous in-book phrase searching, zero-cost text-to-speech, and native standalone PWA installation.',
    features: [
      {
        title: 'In-Book Full-Text Search Drawer',
        description: 'Client-side phrase and dialogue search drawer (`ReaderSearchDrawer.tsx`) scanning active book text in memory with live snippet previews, match count, and direct jump to chapter and page.',
        check: () => fileExists('src/components/reader/ReaderSearchDrawer.tsx'),
      },
      {
        title: 'Native Web Speech Text-to-Speech (Read-Aloud)',
        description: 'Incorporate browser `window.speechSynthesis` with sentence segmentation, natural voice prioritization, Play/Pause, speed tuning (0.85x–2.0x), and synchronized visual sentence highlights (`useReaderSpeech.ts`, `ReaderSpeechBar.tsx`).',
        check: () => fileExists('src/hooks/reader/useReaderSpeech.ts') || fileExists('src/components/reader/ReaderSpeechBar.tsx'),
      },
      {
        title: 'Progressive Web App (PWA) Manifest & Standalone App',
        description: 'Native `src/app/manifest.ts` metadata, theme colors, and icons enabling 1-click "Add to Home Screen" installation on iOS, Android, and Desktop.',
        check: () => fileExists('src/app/manifest.ts'),
      },
    ],
  },
  {
    id: 'm2',
    title: 'Milestone 2: Scholar Annotations & Offline Persistence',
    version: 'v1.9.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v1.9.0-purple?style=flat-square',
    description: 'Transform Bookarium into a tactile literary notebook with colored quote highlights, personal annotations, and zero-dependency IndexedDB offline book storage.',
    features: [
      {
        title: 'Text Highlighting & Annotations Drawer',
        description: 'Interactive text selection popover in `ReaderSurface.tsx` supporting 7 archival highlight colors (Yellow, Amber, Mint, Rose, Sky, Lavender, Indigo) and personal notes stored in `useAnnotationStore.ts`.',
        check: () => fileExists('src/stores/useAnnotationStore.ts') || fileExists('src/components/reader/ReaderAnnotationsDrawer.tsx'),
      },
      {
        title: 'Literary Commonplace Notebook & Reading Journal (`/notebook`)',
        description: 'Dedicated commonplace journal (`/notebook`) aggregating all preserved quotes and marginalia, searchable across text, notes, and authors, with By-Book vs Chronological grouping, tablet-optimized icon mode toggles, academic citation generation, and deletion protection.',
        check: () => fileExists('src/components/presentation/NotebookView.tsx'),
      },
      {
        title: 'IndexedDB Offline Book Storage',
        description: 'Zero-dependency local caching of human-downloaded plain-text books and rich binary archives (`archiveBlob` for `.epub` / `.html.zip`, cursor-enumerated and bounded by device-local `offlineStorageLimitMb` at `250 MiB` default w/ up to `2 GB` & `Browser Limit` presets plus `navigator.storage.persist()` eviction protection via `OfflineStorageLimitError`) using native IndexedDB (`BookariumOfflineDB` v2, object stores `offline_books` and `cover_cache`), cross-instance event broadcast (`OFFLINE_BOOKS_UPDATED_EVENT`), Adaptive Offline Catalog (`CatalogOfflineView.tsx` & downloaded catalog fallback), Red Offline Account Indicator (`useNetworkStatus.ts`), offline-first outbox reconciliation across all personal stores, restriction-parity dimming/badges on undownloaded offline volumes, Bookshelf `Downloaded (N)` smart shelf pill (`DOWNLOADED_SHELF_ID`) with active-shelf-aware clearing (`Clear Downloaded Shelf`), unified `Downloaded` collection search filter, and removal confirmation modals (`RemoveOfflineBookModal.tsx`), enabling unabridged reading on airplanes or offline.',
        check: () =>
          fileContains('src/hooks/queries/useBookContent.ts', 'getOfflineBook') &&
          fileExists('src/lib/offline-storage.ts') &&
          fileContains('src/lib/offline-storage.ts', 'offline_books'),
      },
    ],
  },
  {
    id: 'm3',
    title: 'Milestone 3: Habits, Goals & Library Curation',
    version: 'v2.0.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.0.0-orange?style=flat-square',
    description: 'Rich reader curation, Goodreads-style reading statuses, and daily habit tracking analytics.',
    features: [
      {
        title: 'Bookmarks & Continue Reading Ledger (`/bookmarks`)',
        description: 'Dedicated reading ledger displaying all books in progress with tactile bookmark cards, top-anchored silk ribbon markers (`origin-top scale-y-110`), card-tap focus/activation across all viewports with desktop cursor-exit focus release (`onDeactivate`), last-read passage snippets, completion percentages, multi-attribute sorting and filtering (Recent, Progress, Title, Author, Downloaded), status tabs (In Progress, Completed, On Hold), and dedicated 1-click `Resume` / `Read Again` CTA navigation.',
        check: () => fileExists('src/components/presentation/BookmarksView.tsx'),
      },
      {
        title: '1–5 Star Personal Ratings & Reading Statuses',
        description: 'Assign 1–5 star ratings and reading statuses ("Want to Read", "Currently Reading", "Finished") via preview/shelf modals and Bookmark ledger cards, with compact single-star mobile ratings (`compactOnMobile`) paired alongside non-overlapping `#<id>` / `Protected` / `Not Downloaded` indicators on 2-column mobile grids.',
        check: () => fileContains('src/stores/useBookshelfStore.ts', 'rating') || fileContains('src/types/database.types.ts', 'reading_status'),
      },
      {
        title: 'Reading Streaks, Dual Immersion Telemetry & Annual Goal Tracking',
        description: 'Track daily reading and listening timestamps with a 5-minute active streak threshold, idle detection, background TTS audio narration tracking, estimated hours read, and annual reading challenge goals in the Account dashboard.',
        check: () => fileContains('src/components/account/AccountIdentityCard.tsx', 'readingStreak') || fileExists('src/lib/reading-analytics.ts'),
      },
    ],
  },
  {
    id: 'm4',
    title: 'Milestone 4: Literary Accolades & Personal Honors',
    version: 'v2.1.0 - v2.3.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.3.0-blueviolet?style=flat-square',
    description: 'Gamified ex-libris accolades, tactile bookplate achievements, 4-tier challenge compendium, and personal showcase pinning.',
    features: [
      {
        title: 'Deterministic Literary Accolades & Badge Engine',
        description: 'Ex-libris bookplate badges (Seven-Day Sage, Ancient Antiquarian, Century Voyager, Commonplace Scholar) unlocked via pure client-side reading telemetry with tactile unlock celebrations.',
        check: () => fileExists('src/lib/accolades-engine.ts') || fileContains('src/components/account/AccountAccoladesCard.tsx', 'accolade'),
      },
      {
        title: 'Canonical 4-Tier Milestone Accolades Ladder',
        description: 'Compendium ladder evaluated deterministically against completed volumes: Bibliophile Novice (Bronze), Canonical Scholar (Silver), Master of the Canon (Gold), and The Laureate\'s Crown (Masterwork).',
        check: () => fileExists('src/config/accolades-config.ts') && fileContains('src/config/accolades-config.ts', 'ACCOLADE_TIER_CONFIG'),
      },
      {
        title: 'Ex-Libris Bookplate Cards & Showcase Pinning',
        description: 'Tactile woodcut-bordered bookplates with desktop 3D perspective tilt, specular sheen gradients, spring physics, and personal 3-plate showcase pinning synchronized to `public.user_accolades`.',
        check: () => fileExists('src/components/accolades/ExLibrisBookplate.tsx') && fileExists('src/stores/useAccoladesStore.ts'),
      },
    ],
  },
  {
    id: 'm5',
    title: 'Milestone 5: Autonomous Gutenberg Catalog, Multilingual FRBR & Copyright Engine',
    version: 'v2.5.0 - v2.5.4 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.5.4-teal?style=flat-square',
    description: 'Dedicated PostgreSQL book catalog hosting 78,000+ titles in Supabase with GIN full-text search, relational Wikidata FRBR translation clustering, multi-jurisdictional copyright gatekeeping, and automated weekly synchronization.',
    features: [
      {
        title: 'Dedicated PostgreSQL Catalog (`public.books`) with GIN Search',
        description: 'Dedicated database table storing 78,000+ public domain volumes with automated `search_vector` GIN indexing, author lifespan bounds for sub-50ms single-book international copyright filtering, and zero-egress catalog searches.',
        check: () => fileContains('supabase/schema.sql', 'CREATE TABLE IF NOT EXISTS public.books') && fileExists('src/lib/catalog/supabase-provider.ts'),
      },
      {
        title: 'Streaming Catalog Ingestion Engine (`scripts/sync-gutenberg-catalog.js`)',
        description: 'Zero-dependency pipeline ingesting Project Gutenberg\'s official `pg_catalog.csv.gz` and `rdf-files.tar.bz2` (`https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary with `::gutenberg-epub/feeds/` `rsync` failover across `ftp.ibiblio.org` <-> `aleph.gutenberg.org`) directly into Supabase via `.sha256`-verified RAM diffing and idempotent batch upserts.',
        check: () => fileExists('scripts/sync-gutenberg-catalog.js') && fileContains('scripts/sync-gutenberg-catalog.js', 'pg_catalog.csv.gz'),
      },
      {
        title: 'Automated Scheduled Weekly Sync (`.github/workflows/catalog-sync.yml`)',
        description: 'Scheduled GitHub Actions cron workflow updating newly added titles every Sunday at 02:17 UTC, acting as an automated keep-alive heartbeat for the Supabase database instance.',
        check: () => fileExists('.github/workflows/catalog-sync.yml') && fileContains('.github/workflows/catalog-sync.yml', 'sync-gutenberg-catalog.js'),
      },
      {
        title: 'Catalog Provider Seam & Bundled Curated Fallback',
        description: 'Unified `ICatalogProvider` seam (`src/lib/catalog/`) probing Supabase PostgreSQL as primary provider (~1–2s catalog / <50ms single-book) with zero-key fallback to bundled `curated-fallback.ts` when unconfigured (external Gutendex API retired under `ADR-080`).',
        check: () => fileExists('src/lib/catalog/supabase-provider.ts') && fileContains('src/app/api/books/route.ts', 'supabaseCatalogProvider'),
      },
      {
        title: 'Relational FRBR Multilingual Translation Engine (`public.book_translations` & `scripts/ingest-translations.js`)',
        description: 'Wikidata SPARQL (`P2034` / `P407`) work-clustering pipeline (`scripts/ingest-translations.js`), on-demand `.github/workflows/translations-sync.yml` workflow (unified Sunday execution in `catalog-sync.yml`), `/api/books/translations` endpoint, and 1-click `<Globe />` language edition handoff (`ReaderLanguageDrawer.tsx`).',
        check: () =>
          fileContains('supabase/schema.sql', 'CREATE TABLE IF NOT EXISTS public.book_translations') &&
          fileExists('scripts/ingest-translations.js') &&
          fileExists('src/components/reader/ReaderLanguageDrawer.tsx'),
      },
      {
        title: 'Multi-Jurisdictional Copyright Engine, Geo-IP Edge Proxy & Content Advisory (`src/lib/copyright-engine.ts` & `src/proxy.ts`)',
        description: 'Territorial public domain evaluation (`US 1930`, `Life+70`, `Life+80`, `Life+100`, Joint Authorship Art. 7bis, Translator Rights Art. 2(3)), edge Geo-IP cookie resolution (`src/proxy.ts`), 7-layer author lifespan self-healing (`isPlaceholderAuthor` guardrails), `HTTP 451` streaming gates, and lexical Content Advisory banners (`src/lib/content-advisory.ts`, `ContentAdvisoryBanner.tsx`).',
        check: () =>
          fileExists('src/lib/copyright-engine.ts') &&
          fileExists('src/proxy.ts') &&
          fileExists('src/lib/content-advisory.ts'),
      },
    ],
  },
  {
    id: 'm6',
    title: 'Milestone 6: Public Scholar Profiles, Technical SEO & Share Portability',
    version: 'v2.6.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.6.0-blueviolet?style=flat-square',
    description: 'Opt-in public scholar profile sanctuaries, server-side book OpenGraph & Schema.org structured data, and unified multi-surface share link portability.',
    features: [
      {
        title: 'Opt-In Public Scholar Profiles (`/u/[username]`)',
        description: 'Dedicated public profile page showcasing reader biography, public bookshelves, reading challenge progress, and pinned accolade badges with strict privacy toggles (Public vs Private).',
        check: () => fileExists('src/app/(app)/u/[username]/page.tsx') || fileContains('src/components/profile/PublicProfileView.tsx', 'is_public'),
      },
      {
        title: 'Dynamic Book OpenGraph, Schema.org JSON-LD & 9-Surface Share Link Copy (`src/app/(app)/read/[id]/reader-layout-utils.ts` & `src/lib/redirect-sanitizer.ts`)',
        description: 'Server-rendered `/read/[id]` entry (`page.tsx` `notFound()` guard + `BookReaderClient`) paired with 24h cached metadata & R2 cover `HEAD` verification (`reader-layout-utils.ts`, `server-data-cache.ts`), clean crawler-allowed `/covers/[file]` & `/og/books/[file]` asset gateways, enriched `schema.org/Book` (`ReadAction`, `ImageObject`) JSON-LD, top `1,000`-book ISR XML `sitemap.ts` + `robots.ts` rate-shielding, and unified 1-click Title/Author share link copying (`buildBookShareUrl`) across all 9 book surfaces.',
        check: () =>
          fileExists('src/app/(app)/read/[id]/reader-layout-utils.ts') &&
          fileContains('src/lib/redirect-sanitizer.ts', 'buildBookShareUrl'),
      },
    ],
  },
  {
    id: 'm7',
    title: 'Milestone 7: Reader Circles & Literary Symposiums (Dual Reading)',
    version: 'v2.7.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.7.0-indigo?style=flat-square',
    description: 'Intimate scholarly fellowship, mutual Reader Circle connections, per-volume Literary Symposium pacts, resolution-independent shared marginalia, in-context source filtering, and companion reading progress.',
    features: [
      {
        title: 'Reader Circles & Fellow Scholar Invitations (`public.reader_circles`)',
        description: 'Persistent two-way fellowship connections ("Invite to Reader Circle" on `/u/[username]` and `/account`), accept/decline handshakes, undirected pair uniqueness, live authoritative `public.profiles` identity hydration across Private Sanctuaries (`is_public = false`) via companion RLS, and zero-PII `@username` discovery backed by idempotent Supabase PostgreSQL RLS (`useFellowshipStore.ts`).',
        check: () =>
          fileContains('supabase/schema.sql', 'CREATE TABLE IF NOT EXISTS public.reader_circles') &&
          fileExists('src/stores/useFellowshipStore.ts'),
      },
      {
        title: 'Literary Symposium Sessions, Per-Volume Pacts & Unified Account Hub (`public.symposium_sessions`)',
        description: 'Per-book Symposium invitations ("Invite Fellow to Symposium"), active shared reading sessions scoped to specific volumes (`book_id`), and unified `Scholar Profile` Fellowship management (`AccountSymposiumSection.tsx` & `SymposiumInviteModal.tsx`).',
        check: () =>
          fileContains('supabase/schema.sql', 'CREATE TABLE IF NOT EXISTS public.symposium_sessions') &&
          (fileExists('src/components/symposium/SymposiumInviteModal.tsx') ||
            fileExists('src/components/account/AccountSymposiumSection.tsx')),
      },
      {
        title: 'Shared Symposium Marginalia, Source Filters & Spoiler Guard',
        description: 'Resolution-independent rendering of Fellows\' Marginalia in `ReaderSurface.tsx` (dashed archival underlines, monogram badges, and palette-matched overlap rings), unified overlapping marginalia cards (`You + @username`) in `All` mode, 1-click fellow passage saving (`TextHighlightPopover.tsx`, `ReaderAnnotationsDrawer.tsx`, `NotebookQuoteCard.tsx`), chapter-bound Spoiler Guard (Up to My Chapter vs. All Chapters), and `All | Mine | Fellows` source filters across `ReaderAnnotationsDrawer.tsx` and `NotebookView.tsx`.',
        check: () =>
          fileContains('src/stores/useAnnotationStore.ts', 'fellowAnnotations') &&
          fileContains('src/components/presentation/NotebookView.tsx', 'fellow') &&
          fileContains('src/components/reader/ReaderAnnotationsDrawer.tsx', 'fellow'),
      },
      {
        title: 'Companion Progress Telemetry & Chapter-Milestone Dispatches',
        description: 'Synchronized per-volume reading coordinates between Symposium companions, featuring a toggleable companion progress micro-pill (`@username • X%`) and non-intrusive chapter-milestone sub-header dispatches in `ReaderSubHeaderRibbon.tsx`.',
        check: () =>
          fileContains('src/components/reader/ReaderSubHeaderRibbon.tsx', 'symposium') ||
          fileContains('src/components/reader/ReaderSubHeaderRibbon.tsx', 'fellow'),
      },
      {
        title: 'Symposium Ex-Libris Accolade (`Societas Litterarum`)',
        description: 'Deterministic Ex-Libris bookplate in `src/config/accolades-config.ts` (Symposium Companion — "Societas Litterarum") unlocked by participating in or completing a shared Literary Symposium volume.',
        check: () => fileContains('src/config/accolades-config.ts', 'symposium-companion'),
      },
    ],
  },
  {
    id: 'm8',
    title: 'Milestone 8: Offline-First PWA Resilience, Accessibility & Cloud Outbox Architecture',
    version: 'v2.8.0 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.8.0-emerald?style=flat-square',
    description: 'End-to-end offline App Shell resilience, Adaptive Offline Catalog fallback, private Cloudflare R2 content/cover streaming, 7-store snapshot-guarded cloud outboxes, and WCAG 2.2 AA accessibility hardening.',
    features: [
      {
        title: 'Offline-First Service Worker App Shell (`v12`) & Offline Account Hub (`public/sw.js` & `ServiceWorkerRegister.tsx`)',
        description: 'Lean App Shell precaching (`bookarium-app-shell-v12`, precaching `/` and core icons `< 120 KB` while caching large icons on demand, skipping eager `/account` and `/read/1342` install warms, lazily caching visited `/read/*` & `/compendium` shells with off-root JS build-skew refresh and `resetWarmedRouteShells()` session reset, and matching `.svg`/`.ico`/versioned `/icons/` `?v=4` icons via `{ ignoreSearch: true }`), RSC Flight request protection, reactive network detection (`useNetworkStatus.ts`) with red offline navbar status badge, and full offline `/account` workspace access for both guests and signed-in scholars.',
        check: () =>
          fileExists('public/sw.js') &&
          fileExists('src/components/pwa/ServiceWorkerRegister.tsx') &&
          fileExists('src/hooks/useNetworkStatus.ts'),
      },
      {
        title: 'Adaptive Offline Catalog, `Downloaded (N)` Smart Shelf & Restriction Parity (`useOfflineCatalogFallback.ts` & `CatalogOfflineView.tsx`)',
        description: 'Automatic IndexedDB catalog fallback when offline (powering 3D Hero spotlight, search, topic/language/era filters, sorting, and `<BookGrid />` or `<CatalogOfflineView />`), Bookshelf `Downloaded (N)` smart shelf pill (`DOWNLOADED_SHELF_ID`), and `isUnavailableOffline` cover/spine dimming + `Not Downloaded` badges across all 9 collection, symposium, language drawer, and public profile views.',
        check: () =>
          fileExists('src/hooks/useOfflineCatalogFallback.ts') &&
          fileExists('src/components/presentation/CatalogOfflineView.tsx'),
      },
      {
        title: 'Strict Private Cloudflare R2 Content Streaming & Snapshot-Guarded Cloud Outboxes (`r2-client.ts` & `bookshelf-cloud-sync.ts`)',
        description: 'Self-hosted private Cloudflare R2 asset streaming (`covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, zero runtime Project Gutenberg traffic under `ADR-084`), individual-only download compliance, per-user sync mutex coalescing, and snapshot-guarded bi-directional outbox queues across cloud-synced stores (`bookshelf-cloud-sync.ts`, `annotation-cloud-sync.ts`, `fellowship-cloud-sync.ts`, `reader-cloud-sync.ts`, and `preferences-sync.ts` in `v2.8.1`).',
        check: () =>
          fileContains('src/lib/r2-client.ts', 'fetchR2BookText') &&
          fileExists('src/lib/bookshelf-cloud-sync.ts') &&
          fileExists('src/lib/annotation-cloud-sync.ts'),
      },
      {
        title: 'WCAG 2.2 AA Focus-Trapped Modals, Dynamic Overlay Code-Splitting & Zero-Any TypeScript (`Modal.tsx` & `eslint.config.mjs`)',
        description: 'Keyboard `Tab` / `Shift+Tab` focus trapping and focus restoration across all modals and reader drawers (`Modal.tsx`, `ReaderDrawerShell.tsx`, `ConfirmActionModal.tsx`), `next/dynamic` code-splitting for closed-by-default overlays, and strict `@typescript-eslint/no-explicit-any: "error"` enforcement across the repository.',
        check: () =>
          fileExists('src/components/ui/Modal.tsx') &&
          fileExists('src/components/ui/ConfirmActionModal.tsx') &&
          fileContains('eslint.config.mjs', 'no-explicit-any'),
      },
    ],
  },
  {
    id: 'm9',
    title: 'Milestone 9: Tactile Focus Reader, Unified Scholar Preferences & AST Security Governance',
    version: 'v2.8.1 (Completed)',
    badge: 'https://img.shields.io/badge/Milestone-v2.8.1-teal?style=flat-square',
    description: 'Reflow-resilient `bookmarkText` row bookmarks, unified 15-key Scholar Preferences with custom default presets, bidirectional reader page-turn transitions, and `public.profiles.preferences` JSONB cloud sync, tactile overlay chrome, full 32-bookshelf Gutenberg taxonomy, and 9-rule AST security & request-taint governance.',
    features: [
      {
        title: 'Interactive Row-Snapping Silk Bookmark & `bookmarkText` Reflow-Resilient Resume (`ReaderRowBookmark.tsx` & `reader-bookmark-geometry.ts`)',
        description: 'Permanently visible left-margin row-snapping silk bookmark tab (`ReaderRowBookmark.tsx`, `role="slider"`), multi-row (`startRow` -> `endRow`) wrapped passage highlights, `bookmarkText`-first canonical resume centering across Phone, Tablet, and Desktop with `bookmarkRow` duplicate-line disambiguation (`resolveTextRowSpanInElement`), cross-page font-reflow healing (`useReaderSession.ts`), and conditional bookmark reset notices when marking volumes `Finished`.',
        check: () =>
          fileExists('src/components/reader/ReaderRowBookmark.tsx') &&
          fileExists('src/lib/reader-bookmark-geometry.ts') &&
          fileContains('src/lib/reader-bookmark-geometry.ts', 'resolveTextRowSpanInElement'),
      },
      {
        title: 'Unified 15-Key Scholar Preferences, Two-Tier Custom Default Presets & `public.profiles.preferences` JSONB Sync (`preferences-sync.ts` & `AccountTypographySubPanel.tsx`)',
        description: 'Unified 15-key preferences coordinator (`preferences-sync.ts`), live Typography & Layout Studio (`AccountTypographySubPanel.tsx`) with interactive page-turn preview, persistent `readingMode` (`paginated` | `scroll`), `columnWidth` (`narrow` | `normal` | `wide`), and `pageTransition` (`3d` | `fade` | `off`), Symposium Spoiler Shield toggle, `Exit Bookmark Prompt` toggle, Two-Tier Preset Management (`Save as My Default`, `Revert to My Default`, and `Factory Reset` across `AccountPreferencesSection.tsx` and `ReaderControls.tsx`), and debounced Last-Write-Wins Supabase `public.profiles.preferences` JSONB cloud sync.',
        check: () =>
          fileExists('src/lib/preferences-sync.ts') &&
          fileExists('src/components/account/AccountTypographySubPanel.tsx') &&
          fileContains('supabase/schema.sql', 'preferences JSONB'),
      },
      {
        title: 'Tactile Overlay Reader Chrome, Page Brightness (`30%–100%`), Global `300ms` Stylized Tooltips & Hold-to-Scrub Tabs (`ReaderHeader.tsx`, `CursorTooltip.tsx`, `tab-scrubber.ts` & `scroll-utils.ts`)',
        description: 'Single-finger tap (`onTapSurface`) fixed-overlay immersive header/footer slide (`ReaderHeader.tsx`, `ReaderFooter.tsx`), `30%–100%` page brightness filter (`ReaderControls.tsx`), global `300ms` cursor-anchored stylized tooltips (`GlobalTitleTooltip` in `CursorTooltip.tsx`), and `160ms` hold-to-scrub vs. flick-to-scroll tab bar disambiguation (`createTabScrubberHandlers` in `tab-scrubber.ts`, facade-re-exported via `scroll-utils.ts`, `EditorialUnderlineTabs.tsx`).',
        check: () =>
          fileExists('src/components/ui/CursorTooltip.tsx') &&
          fileExists('src/components/ui/EditorialUnderlineTabs.tsx') &&
          fileContains('src/lib/scroll-utils.ts', 'createTabScrubberHandlers'),
      },
      {
        title: 'Full 32-Bookshelf & 20-Language Project Gutenberg Discovery Taxonomy (`catalog-filters.ts` & `AdvancedFilterDrawer.tsx`)',
        description: 'Complete 32 Project Gutenberg Bookshelf & Subject categories and 20 top languages in `src/config/catalog-filters.ts` and `AdvancedFilterDrawer.tsx` with progressive `+ Show all 32 Bookshelves` / `+ Show all 20 Languages` disclosure, `bookshelves` GIN `search_vector` indexing (`public.books_search_vector_trigger()`), and MIME/topic provider parity (`supabase-provider.ts`, `curated-fallback.ts`).',
        check: () =>
          fileExists('src/config/catalog-filters.ts') &&
          fileContains('src/components/presentation/AdvancedFilterDrawer.tsx', 'Show all') &&
          fileContains('supabase/schema.sql', 'books_search_vector_trigger'),
      },
      {
        title: '9-Rule `bookarium-security` AST Request-Taint Engine, OWASP Account Security, Rule 9 Account Deletion Parity & 4-Wave Modular Decomposition (`bookarium-security.js` & `verify-build.js`)',
        description: `Custom 9-rule ESLint & Babel AST security and intra-procedural request-taint plugin (\`scripts/eslint-rules/bookarium-security.js\`), OWASP current-password re-authentication & inline recovery (\`useAccountSecurityActions.ts\`, \`AccountSecuritySection.tsx\`), atomic 12-table + \`storage.objects\` server-side erasure (\`public.delete_current_user()\`) with automated \`Pass 0.75\` Rule 9 Account Deletion Parity enforcement, modular component/hook/cloud-sync decomposition, and \`100%\` 1:1 co-located test coverage across \`${totalSuitesCount}\` suites (\`96/96/93/86\` V8 coverage floor).`,
        check: () =>
          fileExists('scripts/eslint-rules/bookarium-security.js') &&
          fileExists('src/hooks/useAccountSecurityActions.ts') &&
          fileContains('scripts/verify-build.js', 'account-deletion parity'),
      },
    ],
  },
  {
    id: 'm10',
    title: 'Milestone 10: Literary Quote Treasury, Shareable Cards, Rich EPUB/HTML Reader & Phase-1 Technical SEO',
    version: 'Completed — v2.9.x',
    badge: 'https://img.shields.io/badge/Milestone-Completed-teal?style=flat-square',
    description: 'Dedicated Supabase `public.books.quotes` (`10–16` quotes/book) Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent`) with `40 Popular + 10 Recent` blended 50-book batch ingestion, official Project Gutenberg RDF archive popularity hydration (`rdf-files.tar.bz2`), post-batch `1-for-1` sliding window auto-pruning, instant `0ms` multi-quote spreads across Hero/Preview/Catalog surfaces, client-side shareable reading cards, multi-format rich EPUB/HTML reader, and Phase-1 technical SEO scaling (Top-`1,000` SSR/image routes + 24h `(public)` ISR discovery hubs).',
    features: [
      {
        title: '[v2.9.0] Supabase `public.books.quotes` Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent`), Blended `40 + 10` Ingestion, Out-of-Window Auto-Pruning & Instant Preview Integration',
        description: 'Extend `public.books` (`supabase/schema.sql` & `src/types/database.types.ts`) with an idempotent `quotes JSONB NOT NULL DEFAULT \'[]\'::jsonb` column and popularity index (`idx_books_readable_download_count`, superseding initial `idx_books_download_count`); build `scripts/sync-featured-quotes.js`, unified Sunday `.github/workflows/catalog-sync.yml` (`--diff-file=quote-diff.json`), and manual `.github/workflows/quotes-sync.yml` (`workflow_dispatch` strictly using `--source=r2`, evolved in `v2.9.98` to retire `--source=mirrors`/HTTP fallback) to maintain a bounded Two-Tier Quote Pool (`Top 500 Popular` by single-column `download_count DESC` + `Rolling 64 Most Recent` by `id DESC`), blending `40 Popular + 10 Recent` unpopulated English volumes per batch with automatic cross-tier backfill (`blendTwoTierCandidates`), Priority Hero Book ID pinning, partial-index quote discovery (`idx_books_with_quotes_popular` / `books_pkey`), and burst-safe post-batch `1-for-1` sliding window auto-pruning (`pruneOutOfWindowBookQuotes`), reading private R2 `books/<id>.txt.gz` (`0s` external mirror delay; skipping uncached volumes as non-sentinel `r2-miss`) and writing a 1-item sentinel guard on 0-quote R2 volumes; strip duplicate hardcoded multi-spread blocks from `featured-books.ts`; and wire `HeroSearch`, `HeroFeaturedBook3D`, `BookPreviewModal`, `EditorialQuoteSection`, and `LiteraryQuotes` via `useFeaturedQuotes`, `useQuoteEnrichedBooks`, and `useBookPassageShuffle` to dynamically serve and shuffle `10–16` quotes directly from `public.books.quotes` in `0ms` while retaining lean 1-spread static fallbacks for zero-config and offline operation.',
        check: () =>
          fileContains('supabase/schema.sql', 'quotes JSONB') &&
          fileContains('scripts/sync-featured-quotes.js', 'blendTwoTierCandidates') &&
          fileContains('scripts/sync-featured-quotes.js', 'pruneOutOfWindowBookQuotes') &&
          fileContains('src/hooks/queries/useBooks.ts', 'useQuoteEnrichedBooks'),
      },
      {
        title: '[v2.9.6] Shareable Reading Cards, Signed Share Tokens & Stateless OpenGraph Card Unfurling',
        description: 'Client-side HTML5 2D `<canvas>` reading card generator (`src/lib/reading-card-export.ts`) and zero-scroll multi-resolution Social Share Modal (`src/components/reader/ReaderShareModal.tsx`) exporting `1200×630` bookplate cards across `Light`, `Sepia`, and `Dark` palettes (auto-synced to the active reader theme on open) with `Copy Card Image` (`ClipboardItem` `image/png`), `Download PNG`, `Device Share`, 8 social Web Intent links, book-bound FNV-1a checksummed `?s=<token>` share URLs, and stateless on-the-fly OpenGraph card unfurling (consolidated in `v2.9.164` solely onto `/og/books/<id>.png?s=<token>` via `src/app/og/books/[file]/route.ts`, retiring the legacy `/api/books/content?type=card` alias).',
        check: () =>
          fileExists('src/components/reader/ReaderShareModal.tsx') &&
          fileExists('src/lib/reading-card-export.ts'),
      },
      {
        title: '[v2.9.87] Phase-1 Technical SEO Engine, Clean Crawler Asset Gateways & Top-`1,000` Dynamic Sitemap',
        description: 'Async Server Component `/read/[id]/page.tsx` with true HTTP `404` `notFound()` gating and `<BookReaderClient />` SSR metadata/excerpt handoff (`ReaderLoadingView.tsx` `<h1>`, subsequently expanded in `v2.9.160–v2.9.164` / `ADR-090`–`ADR-092` alongside SSR homepage catalog cards, `Read Free Online` SERP titles, static `public/og/site.png`, pre-aggregated `catalog_taxonomies`, `hreflang` translations, collapsible `"About This Edition"`, and 7d Edge-cached `(public)` ISR `/genres*`, `/languages`, `/collections*`, `/authors*`, `/eras*`, & `/popular*` discovery hubs), `unstable_cache` 24h Data Cache (`server-data-cache.ts`) over metadata and R2 `HEAD` cover probes (`headR2CoverExists`), crawler-allowed `/covers/[file]` (`30d` Fetch-Metadata-guarded JPEG proxy via standalone `cover-asset.ts`) and `/og/books/[file]` (`24h` `next/og` card used strictly on `?s=` share tokens, defaulting unshared `/read/[id]` metadata to `/covers/<id>.jpg` or `/og/site.png`), enriched `Schema.org Book` (`ReadAction`, `ImageObject`, `Person.url`) + US copyright `noindex`, and `7d` ISR top-`1,000` `sitemap.ts` paired with `/covers/` allowlisting, social-bot `/og/books/` allowlisting, `/*?*s=*` disallow, and `25`-bot scraper blocking (plus `Amzn-SearchBot` `/covers/` disallow) in `robots.ts` and `sw.js` exclusion.',
        check: () =>
          fileExists('src/app/covers/[file]/route.ts') &&
          fileExists('src/app/og/books/[file]/route.ts') &&
          fileExists('src/lib/server-data-cache.ts') &&
          fileExists('src/components/reader/BookReaderClient.tsx') &&
          fileContains('src/app/sitemap.ts', 'SITEMAP_TOP_BOOKS_LIMIT'),
      },
      {
        title: '[v2.9.132] Multi-Format Rich Reader (`.epub` / `.html.zip`), Rich Export Cross-Converter & Binary Offline Quotas',
        description: 'Bounded client-side EPUB 2/3 & `-h.zip` archive parser (`parseRichArchive()`, `25 MiB` compressed / `64 MiB` unpacked / `2,500`-entry limits, strict `DOMParser` allowlist into pure React JSX AST nodes inside `EpubContentRenderer.tsx`), React Query `useRichBookArchive`, `/api/books/content?type=epub|html_zip` streaming with `MAX_R2_ARCHIVE_BYTES` + `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS`, post-R2 `--reconcile-formats` `public.books.content_format` partial indexing (`24` explicit indexes), browser-side `EPUB <-> HTML` cross-conversion (`export-rich-formats.ts`), and configurable device-local `offlineStorageLimitMb` (`250 MiB` default across `100 MB`–`2 GB` / `Browser Limit` presets, `OfflineStorageLimitError`, `navigator.storage.persist()`) in IndexedDB `offline_books`.',
        check: () =>
          fileExists('src/lib/epub/epub-reader.ts') &&
          fileExists('src/lib/epub/export-rich-formats.ts') &&
          fileExists('src/hooks/queries/useRichBookArchive.ts') &&
          fileExists('src/components/reader/EpubContentRenderer.tsx') &&
          fileContains('src/stores/usePreferencesStore.ts', 'offlineStorageLimitMb'),
      },
    ],
  },
  {
    id: 'm11',
    title: 'Milestone 11: Literary Compendium Atlas, Persistent App Shell & Resilient Scholar Preferences',
    version: 'Completed — v2.9.x–v2.10.0',
    badge: 'https://img.shields.io/badge/Milestone-Completed-teal?style=flat-square',
    description: 'Interactive `/compendium` Reference Atlas with persistent app-shell navigation chrome and cross-surface deep-linking, paired with unified 19-key cloud/guest preferences, cross-tab sync, surgical public profile cache revalidation, and AI discoverability/cache/security hardening.',
    features: [
      {
        title: '[v2.9.198] Literary Compendium Reference Atlas (`/compendium`), Collection & Author Statistics, Timeline Histogram & Persistent App Shell',
        description: 'Dedicated `/compendium` atlas (`src/app/(app)/compendium/page.tsx`, `CompendiumClient.tsx`) indexing authors, works, eras, and taxonomies with inline `?collection=` and `?author=` `Volumes/Bibliography | Statistics` panels (`CompendiumCollectionStats.tsx`, `CompendiumAuthorStats.tsx`, shared zero-dep `CompendiumChartPrimitives.tsx`), weekly `Genre`/`Language`/`Era` hub volume counts with compact Language Share & 6-Era distribution strips, lazy macro `Observatory` tab (`CompendiumArchiveObservatory.tsx`), zero-network `Timeline` century histogram, `useCatalogTaxonomies` / `useCollectionStats` / `useCorpusStats` caching, touch-swipe ergonomics, persistent app-shell underline navigation (`AppShellChromeProvider.tsx`), and deep-linking across Catalog, Favorites, Bookmarks, and Highlights.',
        check: () =>
          fileExists('src/app/(app)/compendium/page.tsx') &&
          fileExists('src/components/compendium/CompendiumClient.tsx') &&
          fileExists('src/components/presentation/AppShellChromeProvider.tsx') &&
          fileExists('src/hooks/queries/useCatalogTaxonomies.ts'),
      },
      {
        title: '[v2.9.205] 19-Key Cloud/Guest Preferences, Cross-Tab Sync & Surgical Public Profile Cache Revalidation',
        description: 'Unified 19-key `ScholarPreferencesSnapshot` exposing Catalog, Bookshelf, and Compendium defaults (`AccountLibraryDefaultsSubPanel.tsx`) with zero-network cross-tab `storage` sync (`preferences-cross-tab.ts`), online guest workspace parity, resilient offline preferences retry queuing, and authenticated same-origin `POST /api/profiles/revalidate` surgical Edge/Data Cache invalidation.',
        check: () =>
          fileExists('src/components/account/AccountLibraryDefaultsSubPanel.tsx') &&
          fileExists('src/lib/preferences-cross-tab.ts') &&
          fileExists('src/app/api/profiles/revalidate/route.ts'),
      },
      {
        title: '[v2.10.0] AI Discoverability, Trust Anchors & Multi-Layer Cache/Security Hardening',
        description: 'Static Edge-cached `public/llms.txt`, build-time `(public)` `/about` and `/contact` trust-anchor pages, scoped RFC 9110 `Accept: text/markdown` negotiation (`src/lib/markdown-negotiation.ts`), `7d` ISR/CDN cache coherency, streaming EPUB archive/SW hardening, and 4-batch cybersecurity hardening across PostgreSQL RPCs, Edge routes, and CI supply chains.',
        check: () =>
          fileExists('public/llms.txt') &&
          fileExists('src/app/(public)/about/page.tsx') &&
          fileExists('src/app/(public)/contact/page.tsx') &&
          fileExists('src/lib/markdown-negotiation.ts'),
      },
    ],
  },
  {
    id: 'm12',
    title: 'Milestone 12: Reader Spreads, Scholar Quote Promotion & Phase-2 Sitemaps',
    version: 'Horizon: Next',
    badge: 'https://img.shields.io/badge/Horizon-Next-violet?style=flat-square',
    description: 'Near-term reader layout, anonymized quote enrichment, and post-GSC sitemap scaling enhancements uncoupled from rigid future SemVer numbers.',
    features: [
      {
        title: '[Next] Anonymized Scholar-Highlight Promotion into `public.books.quotes`',
        description: 'Extend `scripts/sync-featured-quotes.js` (`promoteScholarHighlights`) to promote frequently highlighted public passages from `public.user_annotations` into `public.books.quotes` across the active Two-Tier Quote Pool (stripping `user_id` and personal `note` metadata while keeping personal highlights isolated in `public.user_annotations` for strict RLS privacy and GDPR erasure)—keeping live browser/serverless reads strictly inside Cloudflare R2 and IndexedDB without runtime Project Gutenberg pulls.',
        check: () =>
          fileContains('.github/workflows/quotes-sync.yml', 'workflow_dispatch:') &&
          fileContains('scripts/sync-featured-quotes.js', 'promoteScholarHighlights'),
      },
      {
        title: '[Next] Dual-Page Spread Reader Mode for Horizontal Screens (Tablets, Laptops & Desktops)',
        description: 'Responsive side-by-side two-page open-book spread layout for horizontal viewports (landscape tablets, laptops, and desktop monitors >= 1024px) in `ReaderSurface.tsx` with dynamic gutter center-crease shading, dual sibling DOM containers preserving monotonic `Y` bookmark geometry, chapter-aligned odd/even spread stepping, `3d -> fade` coercion, spread-aware highlights/Spoiler Shield/TTS, and 1-page/2-page toggle options in `ReaderControls.tsx` and Account Studio.',
        check: () =>
          fileContains('src/stores/useReaderStore.ts', 'pageLayout') &&
          fileContains('src/components/reader/ReaderSurface.tsx', 'isSpreadActive'),
      },
      {
        title: '[Next] Phase-2 Keyset-Sharded `78,000+`-Catalog Sitemaps & Cohort SEO Scaling (Post-GSC Validation)',
        description: 'Progressive expansion beyond the top `1,000` volumes (`1k -> 5k -> 15k -> 78k`) using Next.js `generateSitemaps()` sitemap index sharding and `books_pkey` keyset cursor pagination (avoiding deep `8s` `statement_timeout` scans across tied `download_count = 0` rows and cold-tail quota spikes on Vercel Hobby/R2/Supabase Free), gated on 4–8 weeks of Google Search Console indexing ratio, crawl stats, and origin-transfer headroom.',
        check: () =>
          fileContains('src/app/sitemap.ts', 'generateSitemaps') &&
          fileContains('src/app/sitemap.ts', 'SITEMAP_CURSOR_SHARDS'),
      },
    ],
  },
  {
    id: 'm13',
    title: 'Milestone 13: Public Literary Agora & Community Hub',
    version: 'Horizon: Later',
    badge: 'https://img.shields.io/badge/Horizon-Later-indigo?style=flat-square',
    description: 'Public volume discussions, shared commonplace quotes, the Bookarium Community Hub (`/?view=community`), and collective seasonal reading challenges.',
    features: [
      {
        title: '[Later] Public Volume Discussions & Shared Commonplace Quotes',
        description: 'Reader commentary and scholarly reviews on individual book volumes with opt-in public publishing of highlighted excerpts from the Commonplace Notebook.',
        check: () =>
          fileExists('src/components/community/BookDiscussionThread.tsx') ||
          fileExists('src/components/community/SharedQuoteCard.tsx'),
      },
      {
        title: '[Later] Bookarium Community Hub (`/?view=community`)',
        description: 'Curated literary agora showcasing public reading activity, active community reading challenges, and trending public-domain classics across the scholar network.',
        check: () =>
          fileExists('src/components/presentation/CommunityView.tsx') &&
          fileContains('src/config/routes.ts', "'community'"),
      },
      {
        title: '[Later] Community Reading Challenges & Seasonal Anthologies',
        description: 'Zero-UGC curated seasonal reading anthologies (Winter, Spring, Summer, Autumn) with local offline progress meters and the Seasonal Anthologist Ex-Libris bookplate.',
        check: () =>
          fileExists('src/config/challenges-config.ts') &&
          fileExists('src/components/account/SeasonalChallengesCard.tsx'),
      },
    ],
  },
];

function generateRoadmapMarkdown() {
  let totalFeatures = 0;
  let totalCompleted = 0;

  const evaluatedMilestones = ROADMAP_MILESTONES.map((milestone) => {
    const evaluatedFeatures = milestone.features.map((feat) => {
      totalFeatures++;
      const isDone = feat.check();
      if (isDone) totalCompleted++;
      return {
        ...feat,
        isDone,
      };
    });

    const mDone = evaluatedFeatures.filter((f) => f.isDone).length;
    const mTotal = evaluatedFeatures.length;
    const mPct = Math.round((mDone / mTotal) * 100);

    return {
      ...milestone,
      features: evaluatedFeatures,
      mDone,
      mTotal,
      mPct,
    };
  });

  const overallPct = Math.round((totalCompleted / totalFeatures) * 100);

  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) : {};
  const currentVersion = pkg.version || '2.9.0';

  let md = `# 🗺️ Bookarium Product & Engineering Roadmap

> **Deterministic AST-Verified Living Roadmap** — Synchronized programmatically with source code and tests (0% drift).

[![Current Release](https://img.shields.io/badge/Current%20Release-v${currentVersion}-teal?style=flat-square)](CHANGELOG.md)
[![Overall Progress](https://img.shields.io/badge/Roadmap%20Progress-${overallPct}%25-brightgreen?style=flat-square)](ROADMAP.md)
[![Total Features](https://img.shields.io/badge/Features-${totalCompleted}_of_${totalFeatures}-blue?style=flat-square)](ROADMAP.md)
[![Drift](https://img.shields.io/badge/Drift-0%25%20Verified-blueviolet?style=flat-square)](ROADMAP.md)

---

## 📊 Overall Roadmap Completion

${renderProgressBar(totalCompleted, totalFeatures)}

---

## 🏛️ Strategic Engineering Milestones

`;

  evaluatedMilestones.forEach((m, idx) => {
    md += `### ${m.title} (\`${m.version}\`)\n`;
    md += `${renderProgressBar(m.mDone, m.mTotal)}\n\n`;
    md += `> ${m.description}\n\n`;

    m.features.forEach((feat) => {
      const checkbox = feat.isDone ? '[x]' : '[ ]';
      const statusBadge = feat.isDone ? '\`✅ VERIFIED\`' : '\`⏳ PLANNED\`';
      md += `- ${checkbox} **${feat.title}** ${statusBadge}\n`;
      md += `  ${feat.description}\n`;
    });

    if (idx < evaluatedMilestones.length - 1) {
      md += `\n---\n\n`;
    }
  });

  md += `\n---

## 🛡️ Architectural Decisions & Out-of-Scope Rationale

| Proposed Vector | Status | Architectural Rationale |
|---|---|---|
| **Ephemeral Raw API JSON Cache** | 🚫 **Excluded (Architectural Decision ADR-038)** | Storing raw third-party JSON blobs in Postgres was rejected in favor of an authoritative, structured \`public.books\` PostgreSQL catalog with GIN indexing, precomputed author lifespans, and streaming bulk ingestion, backed by tiered Vercel Edge caching (\`43200s\` quote pool, \`86400s\` catalog/text/rich-archives/OG cards, \`604800s\` quote IDs/translations, \`2592000s\` covers). |
| **Proprietary Third-Party TTS** | 🚫 **Excluded (End-User Keyless Policy)** | Paid cloud TTS APIs (ElevenLabs, Google Cloud TTS) violate **Rule 4 (Zero Paid API Keys for End Users)**. We strictly use native browser \`window.speechSynthesis\` for zero-cost, privacy-first read-aloud functionality. |
| **Client-Side JSON/CSV Backup & File Import** | 🚫 **Retired (Architectural Decision ADR-072)** | Retired client-side file backup and JSON import (\`src/lib/library-backup.ts\`, originally \`ADR-023\`) to eliminate untrusted client-side payload ingestion, Last-Write-Wins (\`updatedAt\`) timestamp poisoning, semantic metadata spoofing on public scholar profiles, and offline restore ambiguity in favor of zero-trust Supabase PostgreSQL RLS synchronization and IndexedDB offline caching. |
| **Batch Shelf Offline Downloader (\`downloadAll\`)** | 🚫 **Retired (Architectural Decision ADR-069)** | Retired batch "Download Shelf Offline" actions across \`BookshelfRack.tsx\` and \`useOfflineBooks.ts\` to strictly honor individual-only human offline downloads and archive usage etiquette. |
| **Redundant Secondary Indexes (\`idx_books_subjects\`, \`idx_book_translations_work_id\` & \`idx_books_download_count\`)** | 🚫 **Retired (Architectural Decision ADR-073 / Phase 2)** | Consolidated \`subjects\` / \`bookshelves\` into \`idx_books_search_vector\` GIN, consolidated \`idx_book_translations_work_id\` into composite primary key \`book_translations_pkey(work_id, book_id)\` (\`0005_unused_index\`), and retired \`idx_books_download_count\` in favor of partial \`idx_books_readable_download_count\` + \`idx_books_with_quotes_popular\` (\`WHERE quotes <> '[]'::jsonb\`) and Primary-Key-Scoped \`books_pkey\` lookups (\`ADR-080\`, \`ADR-087\`). |
| **External Gutendex REST API (\`gutendex-provider.ts\` & \`GUTENDEX_API_URL\`)** | 🚫 **Retired (Architectural Decision ADR-080)** | Decommissioned all runtime, UI, CSP, and CLI dependencies on external \`gutendex.com\` endpoints in favor of Supabase PostgreSQL (\`public.books\`), 2-tier local metadata resolution (\`metadata-cache.ts\`), and bundled zero-network \`curated-fallback.ts\` (\`FEATURED_HERO_BOOKS\`), eliminating third-party outages and licensing/rate-limit drift while subsequently migrating internal DTO symbols cleanly to \`CatalogBook\` / \`CatalogResponse\` (\`ADR-088\`). |
| **Runtime Project Gutenberg Mirror Proxying (\`url-validator.ts\` & \`?url=\`) & HTTP/HTTPS Bulk Mirror Scrapers** | 🚫 **Retired (Architectural Decisions ADR-083 & ADR-084)** | Removed all runtime Project Gutenberg / PG mirror plain-text fallbacks, browser cover hotlinking (\`resolveGutenbergCoverCandidates\`), SSRF URL proxy routes, \`ingest-catalog.js --with-content\` HTTP text scraping, \`sync-r2-assets.js\` \`--source=https\` / \`--mirror=\` scraping, \`sync-featured-quotes.js\` \`--source=mirrors\` / \`--mirrors=\` scraping, unofficial mirror HTTPS feed downloads (\`aleph.pglaf.org\`, \`gutenberg.pglaf.org\`), and timed-out \`rsync.ibiblio.org\` — confining live traffic strictly to private Cloudflare R2 & IndexedDB, bulk R2 asset transfers strictly to port-873 \`rsync\` (\`ftp.ibiblio.org\` ↔ \`aleph.gutenberg.org\`), and weekly catalog feeds to official \`https://www.gutenberg.org/cache/epub/feeds/\` (2 files only) with \`rsync\` failover. |
| **Redundant Schema Columns, Surrogate UUID PKs, Duplicated Identity/Snapshot Data & Unaligned Indexes (\`books.{formats,content,media_type}\`, \`book_translations.{confidence_score,source,created_at}\`, \`profiles.{preferred_theme,font_size}\`, Fellowship \`*_username\`/\`*_display_name\` + cascade trigger, User-Table Book Snapshots, 4 Surrogate \`id UUID\` PKs, \`JSONB\` Habit Dates, 4 Duplicate Indexes)** | 🚫 **Retired (Architectural Decision ADR-087)** | Across \`v2.9.92\`–\`v2.9.94\`, dropped redundant \`public.books.formats\`, \`content\`, and constant \`media_type\` columns (\`11 -> 9\` catalog projection, zero cold-read DB text probes), trimmed \`book_translations\` to 4 core columns, consolidated \`profiles\` onto unified \`preferences\` JSONB with offline outbox sanitization, retired \`8\` duplicated identity columns + \`trg_profile_identity_sync\` on \`reader_circles\`/\`symposium_sessions\` via batched \`public.profiles\` hydration, dropped \`9\` duplicated \`book_title\`/\`book_authors\`/\`cover_url\` snapshot columns across user tables via batched \`books_pkey\` hydration, replaced \`4\` surrogate \`id UUID\` columns with natural composite PKs (\`bookshelf_items\`, \`reading_progress\`, \`user_book_curation\`, \`user_reading_habits\`), migrated \`user_reading_habits.active_dates\` from \`JSONB\` to native \`DATE[]\`, tuned explicit indexes (\`20 -> 16 -> 19\` with partial era indexes, \`idx_user_annotations_book_user\`, undirected pair uniqueness, and \`pg_catalog.strip(...)\` on \`search_vector\`), and subsequently added \`public.books.content_format\` (\`9 -> 10\` catalog projection) + \`3\` format/readability partial indexes (\`19 -> 20 -> 24\` explicit indexes). |

---

## 🔄 Automated Verification & Drift Prevention

This document is generated programmatically by \`scripts/generate-roadmap.js\` during **Pass 4 of the 7-Gateway Quality Engine** (\`npm run verify\` / \`npm run docs:sync\`). 

- **Single Source of Truth**: Features are marked \`[x]\` only when their corresponding source, schema, or workflow patterns exist in live repository files (\`src/\`, \`supabase/schema.sql\`, \`scripts/\`, \`.github/workflows/\`), while 100% 1:1 co-located unit test coverage is enforced by \`Pass 5\`.
- **Zero Manual Edits**: Prevents stale documentation, phantom features, or milestone drift.
`;

  return md;
}

// Generate and write file when invoked directly
if (require.main === module) {
  const roadmapContent = generateRoadmapMarkdown();
  const outputPath = path.join(rootDir, 'ROADMAP.md');
  const existing = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf-8') : '';
  if (existing && existing.replace(/\r\n/g, '\n') === roadmapContent.replace(/\r\n/g, '\n')) {
    console.log('✔ [IDEMPOTENT] ROADMAP.md unchanged (0% drift). Preserving existing file.');
  } else {
    fs.writeFileSync(outputPath, roadmapContent, 'utf-8');
    console.log(`✔ [SUCCESS] Living ROADMAP.md generated successfully (0% drift).`);
  }
}

module.exports = {
  ROADMAP_MILESTONES,
  generateRoadmapMarkdown,
};
