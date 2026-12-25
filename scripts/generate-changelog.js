const fs = require('fs');
const path = require('path');
const { loadDecisionsCorpus } = require('./lib/ast-parser');

const rootDir = path.resolve(__dirname, '..');
const changelogPath = path.join(rootDir, 'CHANGELOG.md');
const readmePath = path.join(rootDir, 'README.md');

// Exhaustive milestone catalog adhering to Keep a Changelog 1.0.0 & SemVer
const RELEASES = [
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
  {
    version: '2.9.159',
    date: '2026-12-11',
    title: 'Click-Anywhere View Toggle, Notebook Recency Default, Account Deletion Polish & Persistent Offline Storage Quotas',
    sections: {
      Improved: [
        'Add opt-in `toggleOnActiveClick` binary switching to `SegmentedControl` across Catalog (`StickyCatalogToolbar`), Bookshelf (`src/app/page.tsx`), and `BookGrid` (`[Grid | Shelf]` pills flip immediately on clicking anywhere inside either segment border while preserving ARIA labels/states and non-binary controls), and switch Notebook `By Book` default and reset sorting (`NotebookView`, `notebook-sorting.ts`) from alphabetical `Book Title` to `Date Annotated` (`recent` descending) (`ADR-080`).',
      ],
      Fixed: [
        'Close post-deletion UX and teardown edge cases (`useAuthStore.ts`, `providers.tsx`, `auth/confirm-deletion/page.tsx`): surface a dismissible `account-deleted-notice` confirmation banner for `/?account_deleted=true` stripped via `window.history.replaceState` without opening `AuthModal`, align `/auth/confirm-deletion` warning and completion disclosures with Rule-9 telemetry/offline/cache parity, cancel pending cloud debounce timers across `preferences-sync`/`reader-cloud-sync`/`fellowship-cloud-sync`, purge the full `bookarium-consumed-recovery` key via `clearConsumedRecoveryMarker(null)` on wipe, and clear TanStack Query caches via cycle-free `registerQueryClientClearer` (`ADR-072`).',
      ],
      Changed: [
        'Upgrade `DEFAULT_OFFLINE_STORAGE_LIMIT_MB` (`100` -> `250 MiB`) and expand `OfflineStorageLimitPreset` to `100 MB`–`2 GB` + `Browser Limit` (`usePreferencesStore.ts`), switch `getAllOfflineBooks()` to `O(1)`-RAM `openCursor()` enumeration feeding exact single-pass `offlineBooksBytes` meters (`getAllOfflineBookMetasAndUsage`), guard cover pinning with `validatedCoverBlob`, add deduplicated `navigator.storage.persist()` (`requestPersistentOfflineStorage`), extract `<OfflineStorageLimitCard />` shared with online guests on `/account`, sync `/privacy` (`250 MiB default`), and expand suites to `356` (`ADR-020`, `ADR-089`).',
      ],
    },
  },
  {
    version: '2.9.158',
    date: '2026-12-11',
    title: 'Unified Bookshelf — Virtual Favorites Shelf, Persistent Shelf/Cards Toggle & Streamlined 4-Tab Navigation',
    sections: {
      Changed: [
        'Consolidate standalone `Favorites` into an always-visible virtual shelf (`FAVORITES_SHELF_ID = \'__favorites__\'`) inside Bookshelf positioned strictly between `General` and conditional `Downloaded` (`src/config/{routes,views.config}.ts`, `src/lib/{book-sorting,bookshelf-cloud-sync}.ts`, `src/stores/useBookshelfStore.ts`, `src/hooks/{useCatalogFilters,useMobileViewSwipe,usePersonalCollectionsController}.ts`), keeping `General` strictly limited to `savedBooks` (`Navbar` `Bookshelf` badge unchanged) while preserving backward-compatible `/favorites`, `/?view=favorites`, and `/?view=likes` normalization into Bookshelf\'s `Favorites` shelf (`ADR-066`, `ADR-080`).',
      ],
      Improved: [
        'Add a Catalog-matching `[Grid | Shelf]` presentation toggle (`Shelf` default, device-local `bookshelfViewMode` in `usePreferencesStore` excluded from `ScholarPreferencesSnapshot`) right of ascending/descending sort inside `CollectionToolbar` and left of Back-to-Top in `CollectionBottomDock`, lift `<BookshelfShelfControls />` above `<BookGrid />` so shelf pills stay visible across both views, merge `Popularity` + `0%` Date-Added tie-breaking under `Progress` into unified Bookshelf sorting, and expand co-located coverage to `355` suites (`ADR-080`).',
      ],
      Removed: [
        'Retire the top-level `Favorites` navigation tab (`5 -> 4` primary tabs) alongside the redundant `Favorites` sort preset (`FAVORITES_SORT_OPTIONS`, `FAVORITES_BASE_SORT_OPTIONS`, `BOOKSHELF_DRAWER_SORT_OPTIONS`) and `CollectionFilterDrawer` `Favorites Only` switch (`shelfFavoritesOnly`), streamlining collection navigation and filtering with zero SQL or RLS schema modifications (`ADR-066`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.157',
    date: '2026-12-10',
    title: 'Lockstep Next.js 16.5.1 & ESLint Config Patch Maintenance (PR #47)',
    sections: {
      Changed: [
        'Upgrade `next` and `eslint-config-next` in lockstep from `^16.5.0` to `^16.5.1` (`package.json`, `package-lock.json`, `README.md`, `docs/architecture/ast-topology-and-tooling.md`), resolving Dependabot PR `#47` while preserving scoped `minimatch` `overrides` (`^11.0.10`), all `8` cross-OS `@next/swc-*` and Linux optional binaries, and synchronized living documentation badges (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.156',
    date: '2026-12-10',
    title: 'Security Audit Track C Hardening — AST Taint Soundness, SAST Control-Flow Dominance, Hook/SQL Parity & Client Allowlists',
    sections: {
      Security: [
        'Harden ESLint & Babel AST taint soundness and literal redirect ordering (`scripts/eslint-rules/{bookarium-security,security-taint-helpers}.js`): Replace operator-blind guard extraction with De Morgan polarity-sound `extractUrlValidatorGuardedVars`, evict stale `sanitizedVars` on non-sanitized reassignments and compound ops (`+=`, `||=`, `??=`, `&&=`), scope `no-unvalidated-redirect` checks with literal-first validation (`//evil.com`/`javascript:`), add `permanentRedirect()`/`Location` header & JSX `href`/`src`/`action`/`formAction` sinks, `DOMParser.parseFromString` & `setHTMLUnsafe` guards, `formData.get`/`getAll`/`searchParams.getAll`/`new Request`/`window.location`/recursive pattern bindings, narrow `sanitizeLocalDevUrl` (`local-dev-url`), ban non-`false` `shell:` options & client/response `{ ...process.env }` spreads (excluding `scripts/`), and audit per-handler HOF/specifier API headers (`ADR-073`).',
        'Enforce SAST control-flow dominance, expanded workflow/lockfile gates, comment-stripped SQL parsing & `.husky/pre-commit` verification (`scripts/lib/sast-validators.js`, `scripts/{verify-build,approval-gate}.js`, `eslint.config.mjs`): Require dominating `isAllowedR2EndpointUrl()` guards and support HOF/`ExportSpecifier` handlers + `isGlobalFetchCall` in `validateApiRoutesSecurityAst`/`validateR2ClientSecurityAst`; ban `write-all` / top-level write scopes & full-span `${{ ... }}` untrusted contexts inside comment-resilient `run:` blocks; ban `\'dependencies\'` lifecycle hooks and require non-bundled lockfile SRI + non-falsy `secure` cookies + non-inverted `isDev` ternary CSPs; lint `public/sw.js` & root configs; run blocking full-tree `npm audit --audit-level=high`; and extract `validateSqlSchemaSecurity` & `validatePreCommitHookContent` (`ADR-073`).',
        'Upgrade client persistence & PostgREST outbox payload sanitization from blocklists to explicit column allowlists (`src/lib/{auth-payload-utils,bookshelf-outbox,annotation-cloud-sync}.ts`): Replace `NON_WRITABLE_PROFILE_COLUMNS` with the explicit 14-column `WRITABLE_PROFILE_COLUMNS` allowlist matching `public.profiles` `GRANT UPDATE` (plus `Array.isArray` rejection in `sanitizeProfileUpdatePayload`), enforce per-action allowlists across all 8 outbox action types in `sanitizeBookshelfOutboxAction` alongside explicit 5-column `UPSERT_CURATION` projection, and project strictly the 10 writable `user_annotations` columns in `ANNOTATION_OUTBOX_DISPATCHERS.UPSERT_ANNOTATION` (`ADR-087`).',
        'Expand security/payload unit & adversarial test suites across Track C remediations (`auth-payload-utils.test.ts`, `bookshelf-outbox.test.ts`, `annotation-cloud-sync.test.ts`, `security-taint-helpers.test.ts`, `bookarium-security.test.ts`, `sast-validators.test.ts`): Fix unsound test fixtures (`L404` `!urlParam`, top-level `contents: read` workflows), preserve clean outbox referential identity fast paths, and verify all closed evasion vectors (`112` targeted Track C tests green, `0` live AST violations across `src/`, `scripts/`, `public/sw.js`, and root configs) (`ADR-073`, `ADR-087`).',
      ],
      Documentation: [
        'Align AST `.env.example` discovery across root JS/TS configs & `public/sw.js` and polish Track A–C Pass 0.5/0.75 documentation parity (`scripts/lib/{ast-parser.js,ast-parser.test.ts}`, `scripts/generate-{architecture-matrix,quality-report}.js`, `docs/PIPELINE_GUIDE.md`, `.github/pull_request_template.md`, `AGENTS.md`): Extend `extractEnvironmentDependencyCatalog()` to `vitest.config.mts`, `eslint.config.mjs`, `postcss.config.mjs`, and `public/sw.js`, refresh fallback suite telemetry (`3,439`) and workflow security posture notes, and document blocking full-tree CVE, non-`false` `shell:`, and `.husky/pre-commit` gates (`ADR-073`).',
      ],
    },
  },
  {
    version: '2.9.155',
    date: '2026-12-10',
    title: 'Security Audit Track B Hardening — Rich Archive & Export Isolation, Client Copyright Parity, CI Least-Privilege & CLI Bounds',
    sections: {
      Security: [
        'Harden client rich-archive decompression, DOM sanitization, standalone exports, and parser regexes (`src/lib/epub/epub-reader.ts`, `EpubContentRenderer.tsx`, `src/lib/gutenberg/{export-shared,export-html,segmentation,passages}.ts`, `src/lib/epub/export-rich-formats.ts`): Enforce pre-decompression `fflate` `filter` zip-bomb/stored-size/Windows-drive checks and `MAX_ARCHIVE_SPINE_ITEMS = 500`, namespace-scoped `html`/`svg`/`math` DOM allowlists (`url(...)` ban, strict `xmlns`, stray `<title>` drop, `epub-` ID prefixing & `containerRef`-scoped anchor scrolling), magic-byte raster sniffing, XML-escaped `coverSrc`, `<meta http-equiv="Content-Security-Policy">` headers on `.html` exports, and linear-time ReDoS-safe regexes (`ADR-089`, `ADR-082`).',
        'Enforce offline and export jurisdictional copyright parity & strict cover URI allowlisting (`src/lib/{copyright-engine,book-metadata,offline-storage,utils,book-export-runner}.ts`, `useOfflineBooks.ts`, `useReaderBookIdentity.ts`, `useBookContent.ts`, `useRichBookArchive.ts`, `ReaderErrorView.tsx`, `DownloadDrawer.tsx`): Persist optional `translators` and enforce magic-byte `isValidRasterImageBlob` across `offline_books`/`cover_cache`, enforce shared `LegalRestrictionError` / `evaluateLocalBookCopyright` across authors and translators on local `.txt`/`archiveBlob` reads and exports (`451` prioritized over format errors), and block unsafe `resolveBookCoverUrl` schemes (`http:`, `//`, control chars, non-raster `data:`) (`ADR-070`, `ADR-082`, `ADR-089`).',
        'Enforce CLI streaming caps, rsync operand guards, fail-closed catalog checks, and Markdown summary escaping (`scripts/lib/gutenberg-rsync.js`, `scripts/{sync-r2-assets,sync-gutenberg-catalog,scan-r2-content,ingest-translations}.js`): Add `assertSafeRsyncOperand`, `--` separators (`[\'--\', \'rsync\', ...]`), pre-read `stat.size` checks and per-pass `--max-size=` wire caps (`MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB`), `MAX_RDF_UNCOMPRESSED_BYTES` (`6 GiB`) / `MAX_RDF_LINE_BYTES` (`2 MiB`) + `tarProc.kill()`, strict `--limit=`/`--batch-size=` parsing, default fail-closed `filterValidCatalogBookIds`, and `escapeMarkdownCell` across CI summaries (`ADR-083`).',
        'Isolate GitHub Actions release/sync privileges, add Dependabot cooldowns, and expand SAST validators (`.github/workflows/{catalog-sync,release,catalog-tag-sync}.yml`, `.github/dependabot.yml`, `scripts/lib/sast-validators.js`): Split `release.yml` into read-only `verify` + zero-checkout `contents: write` `publish` (`sha256sum -c`), scope `catalog-tag-sync.yml` `contents: write` to `sync_tag`, add `GH_REPO`/`--repo`, `--require-checksum`, `always() && !cancelled()`, and `refs/heads/master` snapshot gates to `catalog-sync.yml`, add 3-day `cooldown` in `dependabot.yml`, and upgrade `validateGitHubWorkflowSecurity` (`ADR-073`, `ADR-083`).',
      ],
    },
  },
  {
    version: '2.9.154',
    date: '2026-12-10',
    title: 'Security Audit Track A Hardening — Profile Privilege Locks, Cross-Account Isolation, Edge/Vary Hygiene, Fail-Closed Metadata & SW v8',
    sections: {
      Security: [
        '**PostgreSQL Least-Privilege Locks, Target Invite Gating & Progress Bounds (`supabase/schema.sql`, `src/lib/auth-payload-utils.ts`)**: Revoked direct client `INSERT`/`UPDATE`/`DELETE` on `public.profiles` with a 14-col `GRANT UPDATE`, dropped client `INSERT`/`DELETE` RLS policies, extended `enforce_profile_immutability()` to `BEFORE INSERT OR UPDATE`, stripped `id`/`created_at` in `NON_WRITABLE_PROFILE_COLUMNS`, gated `reader_circles` inserts on target `is_public = true`, closed the 5-min pending handle leak in `get_fellow_profiles()`, unified `uid:<uuid>` invite throttle keys, enforced dual-100 completion in `enforce_fellowship_update_guard()`, and guarded `chk_reading_progress_bounds` against `NaN` (`ADR-087`).',
        '**Cross-Account Isolation, Re-Authenticated Password Updates & 8-Char Floor (`useAuthStore`, `auth-credentials-actions`, `sync-utils`, `providers`, `password`, `AuthModal`, `AccountPasswordFormCard`, `useAccountSecurityActions`, `fellowship-cloud-sync`)**: Added `moduleLastKnownUserId` + `prepareStoreForAuthenticatedUser()` barrier (`waitForActiveLocalStoreCleanup` + `device-wipe` `BroadcastChannel`) so switched accounts purge prior state cleanly while preserving guest themes on non-wipe sign-out; enforced `MIN_PASSWORD_LENGTH = 8` on sign-up/security forms; wired `requestPasswordReauthentication()` / `reauthNonce`; and defaulted hidden pending names to `\'Fellow Scholar\'` (`ADR-072`, `ADR-086`).',
        '**Opt-In Edge Proxy IP/Country Headers, PoweredBy Removal & Verify Referrer/CSP Hardening (`next.config.ts`, `src/proxy.ts`, `api-utils`, `rate-limiter`, `country-resolver`, `csp`, `redirect-sanitizer`, `verify-build`, `sast-validators`, `ast-parser`)**: Set `poweredByHeader: false` and `/auth/verify` `no-store` + `Referrer-Policy: no-referrer` headers; omitted `x-bookarium-country` on `/covers/*` & `/api/profiles/*`; gated `cf-ipcountry`, `cf-connecting-ip`, and `x-real-ip` behind `TRUST_CLOUDFLARE_HEADERS`/`TRUST_X_REAL_IP` (returning `\'unknown\'` otherwise); throttled limiter capacity scans; gated `\'upgrade-insecure-requests\'` on `!isDev && isHttps`; rejected loopback auth origins on Vercel/prod; and added `/auth/verify` Pass 7 probes (`ADR-022`, `ADR-073`).',
        '**Fail-Closed Metadata Status (503 vs 404), Pre-Limiter Route Hygiene, R2 JPEG Magic Bytes, Card Codecs & SW `v8` (`api/books/*`, `covers/[file]`, `api/profiles/card`, `asset-renders`, `metadata-cache`, `r2-client`, `share-card-primitives`, `reading-card-export`, `profile-card-export`, `public/sw.js`)**: Separated `\'unavailable\'` (`503`) from `\'not_found\'` (`404`) across US + non-US `enforceBookAssetJurisdictionGate()`, `/covers/[file]`, and `UNAVAILABLE_NEUTRAL_CARD_HEADERS`; validated `/api/books/content` params ahead of single-hit rate limiters and normalized `?pool=quotes`/`include_restricted_metadata=true` to `\'GLOBAL\'`; enforced JPEG `FF D8 FF` magic bytes + strict canonical unpadded Base64URL tokens; and bumped `bookarium-app-shell-v8` (`ADR-022`, `ADR-069`, `ADR-089`).',
      ],
    },
  },
  {
    version: '2.9.153',
    date: '2026-12-10',
    title: 'Functional Regression Remediation — Reader Deep-Link Guard, Cover Recovery, Surgical Fellowship Rollbacks & Async Route Catching',
    sections: {
      Fixed: [
        '**Reader Navigation, Offline Cover Resilience & Personal Collections (`useReaderSurfaceAnnotations`, `BookReaderClient`, `ReaderSurface`, `useOfflineBooks`, `offline-storage`, `useOfflineCoverImage`, `usePersonalCollectionsController`)**: Added one-shot `appliedUrlAnnotationIdRef` + `jumpToRef` guards and `dismissAnnotationTarget` handlers on page flips so `?annotationId=` links never snap readers back mid-chapter; removed stray `layoutScrollCacheKey` from `ReaderSurface` initial snapshot state; preserved `useOfflineBooks` window listeners when `resetOfflineBooksCache()` runs with mounted subscribers; added `pinnedOfflineCoverIds`, MRU promotion, and defensive `URL.createObjectURL` guards alongside `useOfflineCoverImage` IndexedDB-then-R2 self-healing; and restored `useMemo` on `resolvedOfflineBooks` (`ADR-058`, `ADR-069`, `ADR-070`, `ADR-089`).',
        '**Fellowship Surgical Rollbacks, Auth Session Isolation, Modals & Export Signals (`useFellowshipStore`, `fellowship-cloud-sync`, `preferences-sync`, `auth-credentials-actions`, `sync-primitives`, `useAccountSessionsManager`, `DownloadDrawer`, `useDialogFocusTrap`, `BookPreviewModal`, `useBooks`, `book-export-runner`, `page`)**: Replaced whole-slice fellowship rollbacks with surgical entity-scoped updates preserving concurrent state and completed `removeFellow` deletions; re-checked active `user?.id` after session/catch awaits and bumped `sessionsRequestIdRef` on `userId` changes; healed legacy `preferences-sync` theme drift before single upload; required non-empty trimmed errors, reset `lastSyncByUser` via `onDirtyCapped`, excluded `[inert]`/`[aria-hidden]` ancestors in `getTabbableElementsInContainer` with spread focus transfer, extended timeout cleanup across `useBooks` fallbacks, cleaned up `DownloadDrawer` `activeBookId` exports, and cleared scroll locks inside `rAF` (`ADR-080`, `ADR-081`, `ADR-086`).',
        '**Server Metadata Isolation, Provider Timeout/Dedupe & Edge Route Error Catching (`reader-layout-utils`, `supabase-provider`, `og/books/[file]/route`, `api/books/content/route`, `api/profiles/card/route`, `api-utils`, `ast-parser`)**: Gated client RSC metadata resolution behind `hasFreshServerMetadata()` with bounded expiry eviction in `reader-layout-utils`; matched PostgREST plain-object abort/timeout errors as HTTP `504` and OR-merged `is_original` across multi-`work_id` translations in `supabase-provider`; awaited async OG/scholar card render returns inside top-level `try/catch` (`503 no-store`); restored strict whitespace rejection on `parseBookAssetFileId` and `/api/books/content`; and updated `ast-parser` to track `MAX_BOOK_ID` from `src/lib/api-utils.ts` (`ADR-080`, `ADR-086`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.152',
    date: '2026-12-09',
    title: 'Track 4 Code Quality Hardening — Structural Modularization, Domain/Edge Resilience & Governance Tooling',
    sections: {
      Changed: [
        '**CLI/Governance Leaf Libraries & UI/Hook Modularization (`scripts/lib/{cli-common,mermaid-validator,schema-workflow-parser}.js`, `scripts/eslint-rules/security-taint-helpers.js`, `BookshelfSpineHoverCard`, `book-export-runner.ts`, `PublicProfile*Section`, `BookshelfHeaderBar`, `useAccountSessionsManager.ts`, `useBookshelfCapacity.ts`)**: Extracted shared CLI, Mermaid, SQL/YAML, and AST taint helpers behind `ast-parser.js`/`bookarium-security.js` facades, consolidated 7 CLI scripts onto `cli-common.js` and `r2-sigv4.js`, modularized 5 oversized UI/export/session modules (`BookshelfSpine`, `DownloadDrawer`, `PublicProfileView`, `BookshelfRack`, `useAccountSecurityActions`), removed unreachable SSR branches in `useBookshelfCapacity.ts`, and expanded contracted modules `192 -> 195` (`ADR-058`, `ADR-081`).',
      ],
      Improved: [
        '**Edge Card Caching, Bounded Stores & O(N) Gutenberg Parsing (`api-utils.ts`, `og-card-renderer.ts`, `profile-card-render.ts`, `reader-layout-utils.ts`, `safe-storage.ts`, `offline-storage.ts`, `useHabitsStore.ts`, `segmentation.ts`, `passages.ts`, `354` Suites)**: Unified strict bounded `parsePositiveBookId`/`parseBookAssetFileId`, cancelled unread Satori PNG `ImageResponse` streams, added 64-entry LRU caching on `renderPublicScholarCardResponse`, added `24h` metadata TTL + per-request `isConfirmedMissing` isolation, shared `getCookieValue`, capped `coverObjectUrlCache` (`300`) + `fetchAndPatchOfflineCover` + `dailyActivitySeconds` (`90d`), upgraded TOC dedup to O(N) + 2-chapter quote splitting, and added `11` test suites (`99` `node` + `255` `jsdom`, `3,389` tests) (`ADR-080`, `ADR-086`).',
      ],
      Fixed: [
        '**Governance Verifier SQL, Multi-Cron, Diagram-Floor & Comment-Stripped Parity (`scripts/{verify-build,generate-quality-report,generate-architecture-matrix,generate-parser-docs}.js`, `scripts/lib/sast-validators.js`)**: Reused `extractSqlSchemaEntities().tableColumns` and all `wfSpec.crons` in `verify-build.js`, enforced the `< 17` Mermaid diagram floor, fixed `generate-quality-report.js` plugin loading, added Babel comment stripping in `auditLegalDocumentationParity`, and synchronized all generator lookup registries (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.151',
    date: '2026-12-09',
    title: 'Track 3 Code Quality Hardening — Dual-Project Vitest Speed, Test Isolation, Fellowship Rollback Guard & Branch Coverage',
    sections: {
      Changed: [
        '**Dual-Project Vitest 5 Runner & Zero-Actual Motion Stub (`vitest.config.mts`, `src/test/{setup.ts,setup-node.ts,factories.ts}`, `src/mocks/handlers.ts`, `BookCard.test.tsx`, `DownloadDrawer.test.tsx`)**: Split Vitest across disjoint `node` (`95` suites via `setup-node.ts`) and `jsdom` (`248` suites via `setup.ts`) projects sharing one Vite server, replaced `vi.importActual(\'framer-motion\')` with a synchronous zero-`any` stub, drained `pendingDynamicImports` in lifecycle hooks (+ `preloadReaderDrawers` mock in `DownloadDrawer.test.tsx`, `141.83s` full run), added `src/test/factories.ts`, and unified `mockBooks` to `buildR2BookFormats` (`ADR-034`, `ADR-058`).',
      ],
      Fixed: [
        '**Fellowship Epoch Rollback Guard & Hermetic Test Isolation (`src/stores/useFellowshipStore.ts`, `AccountSymposiumSection.test.tsx`, `25`+ Test Suites)**: Added `fellowshipStateEpoch` incremented on `clearFellowshipState()` to block stale optimistic rollbacks, awaited in-flight circle/symposium promises cleanly, converted Zustand action overrides & `vi.spyOn` leaks (`HeroFeaturedBook3D` + `14` suites) to `afterEach` restore, moved `offline-storage.test.ts` globals onto `vi.stubGlobal`, eliminated `setTimeout` sleeps (`7` suites) and `process.cwd()` `.tmp-*` dirs (`os.tmpdir()`, `9` sites) (`ADR-058`, `ADR-080`, `ADR-086`).',
      ],
      Improved: [
        '**Targeted Branch Coverage Lifts Across Lowest-Coverage Modules (`export-rich-formats.test.ts`, `supabase/server.test.ts`, `useRichBookArchive.test.tsx`, `bookshelf-outbox.test.ts`, `HeroFeaturedBook2DCard.test.tsx`, `ReaderDrawerBookmarkCard.test.tsx`)**: Added authentic multi-theme/MIME, `x-forwarded-proto`/loopback/production SSR cookie, offline EPUB/`retry`/malformed-`451`, optional `user_id` outbox, omitted-metadata, and Spacebar/static-quote tests, raising V8 coverage to `96.82%` lines / `95.53%` stmts / `95.56%` funcs / `87.99%` branches across `343` suites (`ADR-058`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.150',
    date: '2026-12-09',
    title: 'Track 2 Code Quality Hardening — Reader Code-Splitting, Shared Hooks, Render Memoization & WCAG Accessibility',
    sections: {
      Changed: [
        '**Shared Clock/Motion/Network/Offline Stores & Render Memoization (`useHourlyClock.ts`, `usePerformanceTier.ts`, `useNetworkStatus.ts`, `useOfflineBooks.ts`, `BookReaderClient.tsx`, `BookCard.tsx`, `BookshelfSpine.tsx`, `BookshelfRack.tsx`, `page.tsx`)**: Consolidated hourly clocks (`useHourlyClock`) and `usePrefersReducedMotion()` (`0->1`/`1->0`), moved `useNetworkStatus` and `useOfflineBooks` onto shared external stores (`O(1)` `Set`, coalesced sync, `preloadReaderDrawers()`), split `10` Reader drawers via `next/dynamic` + `mountedDrawers`, and memoized `BookCard`/`BookshelfSpine`/`BookshelfRack` (`ADR-020`, `ADR-058`, `ADR-069`, `ADR-080`).',
      ],
      Fixed: [
        '**Reader Lifecycle, Query Abort/Timeout Signals, Modal Teardown & Clean ESLint Hooks (`ReaderSurface.tsx`, `useReader{Session,Speech,HabitTelemetry}.ts`, `useBooks.ts`, `DownloadDrawer.tsx`, `BookPreviewModal.tsx`, `useScrollDirection.ts`, `useAccountSecurityActions.ts`, `use{PersonalCollectionsController,MobileViewportCardFocus}.ts`, `account/page.tsx`)**: Gated `prevSnapshot` cascades to `3D Paginated`, bounded `pageScrollTopCacheRef` (`100` entries), synced `resume()`/`defaultRate` + `jumpTo` restore guards, forwarded `AbortSignal` (`12s` timeout + warm settle skip), aborted closing drawer fetches, and removed all `3` `eslint-disable` comments (`ADR-018`, `ADR-069`, `ADR-080`).',
        '**WCAG 2.2 AA Control Semantics & Keyboard Access (`BookCard.tsx`, `BookshelfSpine.tsx`, `AuthModal.tsx`, `Navbar.tsx`, `BookPreviewModal.tsx`, Co-Located Tests — `343` Suites)**: Removed nested interactive controls on `BookCard`/`BookshelfSpine` (native `<button>` topics/ratings, `Escape` popover, `focus-within` preview), wired `AuthModal` `htmlFor`/`id` bindings & `role="alert"`, added `Navbar` `Primary navigation`/`aria-current="page"`/Spacebar `preventDefault()`/`ArrowDown`+`Escape`+blur Account menu, added `inert` inactive preview faces, and added `useHourlyClock.test.ts` (`ADR-058`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.149',
    date: '2026-12-09',
    title: 'Track 1 Code Quality Hardening — Cloud Sync Integrity, Auth Sequencing, Edge Cache & Stream Resilience',
    sections: {
      Fixed: [
        '**Sync, Outbox & IndexedDB Integrity (`sync-primitives.ts`, `bookshelf-{outbox,shelf-crud,cloud-sync}.ts`, `useBookshelfStore.ts`, `offline-storage.ts`, `annotation-cloud-sync.ts`, `reader-cloud-sync.ts`, `useReaderStore.ts`, `useAccoladesStore.ts`)**: Bounded `MAX_DIRTY_RERUNS` and evicted SQLSTATE `22*`/`23*` poison-pills in `flushTypedOutbox`, scoped `DELETE_BOOK` by `user_id`, deleted overlapping `defaultShelf` items ahead of `ON DELETE CASCADE` (`{ error }`-gated), added `.select(\'book_id\')` 0-row move fallbacks, gated sync timestamps/cooldowns on upload success, fixed numeric `toggleFavoriteBook`, propagated post-open IDB errors in `clearAllOfflineBooks()`, and added `toFiniteNumber`/`.is(\'bookmark_text\', null)`/`clearedBookIds` guards (`ADR-005`, `ADR-020`, `ADR-069`, `ADR-070`, `ADR-071`).',
        '**Auth Sequencing, Fellowship Rollbacks, Preferences Drift & Public Profiles (`useAuthStore.ts`, `auth-credentials-actions.ts`, `useFellowshipStore.ts`, `{fellow-marginalia,fellowship,preferences}-sync.ts`, `public-profile-queries.ts`, `profile-layout-utils.ts`, `/auth/callback`, `/api/profiles/card`)**: Ordered `initializeAuth` transitions via `authTransitionSeq`, normalized `toAuthError` rejections with `GitHub`/`Google` labels, coalesced `executeFetchFellowAnnotationsForBook` with `verifyActiveCloudSession` & `buildAnnotationBookMetaMap`, prevented phantom fellowship invites & rolled back failed mutations, kept `customDefaults` across theme drift, added RPC `.abortSignal()`, and failed closed on profile/auth errors (`ADR-005`, `ADR-070`, `ADR-086`).',
        '**Edge Cache, R2 Stream Signals, Metadata Sanitization & SW Durability (`supabase-provider.ts`, `/api/books/translations`, `r2-client.ts`, `/api/books/content`, `/og/books/[file]`, `metadata-cache.ts`, `reader-layout-utils.ts`, `public/sw.js`)**: Enforced `TRANSLATIONS_QUERY_TIMEOUT_MS`, multi-`work_id` dedupe, `content_format` in `fetchQuoteEnrichedPool`, and `503`/`504 no-store` translation outage responses; added `cancelUnreadBody`, live `externalSignal`/`request.signal` abort propagation, and fail-closed `503 no-store` catches on content/OG routes; sanitized `metadata-cache` contributors & `quote0` sentinels; and wrapped `public/sw.js` `cache.put`/`caches.match` inside `trackCacheBackgroundTask` (`ADR-010`, `ADR-016`, `ADR-070`, `ADR-082`, `ADR-086`, `ADR-089`).',
      ],
    },
  },
  {
    version: '2.9.148',
    date: '2026-12-09',
    title: 'Simplified Navbar Account Menu, Notification Bubbles & Non-Breaking Architecture/Contract Parity',
    sections: {
      Changed: [
        '**Simplified `Navbar` Account Dropdown & Unified Notification Bubbles (`src/components/presentation/Navbar{.tsx,.test.tsx}`, `docs/DECISIONS.md`, `README.md`)**: Streamlined signed-in dropdown items to `Account`, `Fellowship` (dynamically switching to `Invitations` with a solid amber count badge when incoming invites exist), `Public Profile`, and `Sign Out`, upgraded the `Account` button corner indicator to an `absolute` amber numeric bubble (`accountNotificationCount`, capped at `9+`) covering pending invitations and unverified email state, and added an inline `Verify` badge on the `Account` item when `!user.email_confirmed_at` (`ADR-011`, `ADR-055`, `ADR-061`, `ADR-080`).',
        '**ADR Governance Cap Reform, Retired-ADR Guard & `@adr` Tag Alignment (`scripts/verify-build.js`, `scripts/lib/ast-parser.js`, `docs/DECISIONS.md`, `src/`, `scripts/`)**: Removed Pass 5\'s artificial `1..3` ADR-per-release cap in `verify-build.js` while retaining `1..6` bullets, `<= 1,200`-char ceilings, active minor-series latest-ADR sync, and a new retired-ADR `@adr` guard (`retiredAdrSet`); added `src/lib/cover-palette.ts` and `src/hooks/useCoverPalette.ts` into `TIER_4_CONTRACTED_MODULES` (`190 -> 192` protected modules); resolved factual contradictions in `ADR-083`, `ADR-080`, `ADR-039`, and `ADR-073`; and fixed misattributed and missing `@adr` JSDoc citations (`ADR-081`).',
        '**Upstream Architecture Generators & Static Guides Parity (`scripts/generate-{architecture-matrix,parser-docs,roadmap,quality-report}.js`, `scripts/lib/ast-parser.js`, `README.md`, `DEVELOPMENT.md`, `docs/*.md`, `AGENTS.md`, `.agents/AGENTS.md`, `.github/pull_request_template.md`)**: Updated `blob:` object URLs and sentence TTS labels in Diagrams 17 & 4, `Navbar` Diagram 15 bubbles, `globals.css` bookshelf CSS, `useReaderSpeech` / `useCoverPalette` / `src/proxy.ts` / `SECURITY.md` Turnstile rows, `varMetaMap`, `GUTENBERG_PARSER.md` (`TOC_SEARCH_WINDOW_BYTES`, `DIVISION_KEYWORD_PATTERN`), `ROADMAP.md` `m0` + verification methodology, and static guide inaccuracies (`ADR-079`, `ADR-081`).',
      ],
      Fixed: [
        '**`AccountDeleteModal` Dispatch Lock, Contract Literals & Legal Disclosure Parity (`src/components/account/AccountDeleteModal{.tsx,.test.tsx}`, `src/app/{privacy,copyright}/page{.tsx,.test.tsx}`, `src/lib/gutenberg/metadata.ts`, `src/lib/cover-palette.ts`)**: Enforced the `@invariant` close-lock inside `handleClose` during active `isSendingDeletionEmail` dispatch, fixed `HEADER_SCAN_BYTES` (`5,000` vs `15,000`) in `metadata.ts` and `ShelfBookCoverPreview` scope in `cover-palette.ts`, updated `/privacy` Turnstile placement + `"Save Offline"` copy, and synced `/copyright` `.epub`/`.html.zip` `HTTP 451`/`s-maxage=86400` and `Bookarium-Gatekeeper/1.0` disclosures (`ADR-044`, `ADR-072`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.147',
    date: '2026-12-08',
    title: 'Synchronous Commit-Phase Read Aloud Text-Change & Viewport-Metrics Reconciliation',
    sections: {
      Fixed: [
        '**Commit-Phase Read Aloud Text Reconciliation & Viewport Metrics (`src/hooks/reader/useReaderSpeech{.ts,.test.ts}`, `src/components/reader/ReaderSurface.tsx`, `docs/DECISIONS.md`)**: Upgraded `prevTextRef` page/text-change detection and `speakSentenceRef` sync in `useReaderSpeech.ts` plus `onRegisterViewportMetricsGetter` registration in `ReaderSurface.tsx` from passive `useEffect` to commit-phase `useLayoutEffect`, added a defensive `prevTextRef.current = textRef.current` guard inside `play()`, and added a deterministic commit-phase regression test in `useReaderSpeech.test.ts`, closing a race where deferred passive effects after chapter restoration could invoke `speakSentence(0)` and overwrite immediate `play(startIndex)` bookmark/scroll playback (`ADR-018`).',
      ],
    },
  },
  {
    version: '2.9.146',
    date: '2026-12-08',
    title: 'Built-In Wall-Alcove Bookshelves, Genre Materiality & Pull-Forward Hover Enlargement',
    sections: {
      Added: [
        '**Theme-Adaptive Swatches, Genre-Driven 5-Material Textures & `resolveShelfRowLayout` (`src/config/spine-styles{.ts,.test.ts}`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/app/globals.css`)**: Added `8` Light/Dark/Sepia cloth swatches, `resolveSpineGenreFamily` paired with `5` pure-CSS textures (`vellum`, `laid-paper`, `buckram`, `canvas`, `leather` + offsets), adjacent swatch & texture de-duplication, `4` finishes (`quarter-bound`, `classic-rule`, etc.), `3.5px` depth slivers, width-scaled typography without numerals, `5px` pips, and silk ribbons (`ADR-006`, `ADR-080`).',
      ],
      Changed: [
        '**Built-In Recessed Wall Alcoves, Uninterrupted Timber Sills, Rich Badges (`EPUB`/`HTML`) & Lazy Previews (`ShelfBookCoverPreview{.tsx,.test.tsx}`, `BookshelfMobileModal.tsx`, `BookshelfRack.tsx`, `BookGrid.tsx`, `useFellowshipStore.ts`, `BookmarkCard.tsx`)**: Replaced `14px` gaps, bookends, shelf-name plaques, and `TXT` pills with flush `gap-[1px]` tracks inside inset `.shelf-wall-recess` alcoves above clean `.shelf-wood-ledge` timber sills and `.shelf-contact-shadow` strips, `book-shelf-skeleton`, `resolveBookSymposiumState`, and lazy cover+aura previews (`ADR-060`, `ADR-080`).',
      ],
      Fixed: [
        '**Zero-Jitter Pull-Forward Leaning Hover, Mobile Overflow & Suite Expansion (`BookshelfSpine.tsx`, `BookshelfRack.tsx`, `globals.css`, Co-Located Tests)**: Switched hover to draw spines forward (`-translate-y-1 scale-[1.07]`) along their resting lean backed by stationary `::before` wedge hit-buffers to stop cursor-escape oscillation while keeping `spine-hover-card` modals `0°` plumb and `isActive` draws straight, kept `w-max sm:w-full` overflow tracks (`min-h-[320px]`), and expanded suites `340 -> 342` (`ADR-006`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.145',
    date: '2026-12-08',
    title: 'Bidirectional Fellowship & Public Profile Interconnectivity, In-Reader Symposiums & AST Verifier Optimization',
    sections: {
      Added: [
        '**Privacy-Safe `ScholarIdentityLink`, Contextual `/u/[username]` Fellowship/Symposium Controls & `get_fellow_profiles` `is_public` Projection (`supabase/schema.sql`, `src/types/database.types.ts`, `src/components/profile/{ScholarIdentityLink,PublicProfileView}.tsx`, `src/components/symposium/SymposiumInviteModal.tsx`)**: Added `is_public BOOLEAN` to `public.get_fellow_profiles()`, propagated `fellowIsPublic`/`isPublic` across `fellowship-cloud-sync`, `fellow-marginalia-sync`, `useFellowshipStore`, and `useReaderHabitTelemetry`, and wired `<ScholarIdentityLink />` (`target="_blank"` inside `/read/[id]`) across Reader/Notebook/Symposium surfaces strictly for public handles while keeping private fellowships non-clickable; added incoming/outgoing accept-or-cancel controls, `Shared Literary Symposiums`, and per-book pact actions on `/u/[username]` (`ADR-055`, `ADR-087`).',
      ],
      Changed: [
        '**`Navbar` Reactive Invitations & Profile Links, `ReaderShareModal` `Read Together`, `SymposiumInviteModal` Shelf Picks & `BookmarkCard` Highlights (`src/components/presentation/{Navbar,BookmarkCard}.tsx`, `src/components/reader/{ReaderHeader,ReaderShareModal}.tsx`)**: Converted `Navbar` pending counts to reactive `useShallow` subscriptions with `Invitations` (`?tab=symposiums`) and `My Public Profile` quick links, surfaced `Read Together` in `ReaderShareModal` launching `SymposiumInviteModal` with categorized `Your Saved Books` / `Fellow\'s Public Shelves` suggestions and existing-pact warnings, and highlighted active/pending Symposium books amber on `BookmarkCard` (`ADR-055`, `ADR-080`).',
      ],
      Fixed: [
        '**Sent-Invite Visibility in `AccountSymposiumSection` & GitHub Actions `ast-parser.test.ts` `45s` Timeout (`src/components/account/AccountSymposiumSection.tsx`, `scripts/lib/ast-parser{.js,.test.ts}`)**: Included outgoing pending circle/symposium counts in `totalPendingCount` so sent invitations stay visible on `/account`, added `extractDeclaredEnvVarNames()` + `.env` pre-filtering + top-level AST body walking in `ast-parser.js` alongside Node-env `getRepoCrossBoundaryCatalog` caching (`~45s+` -> `1.3s`), and expanded suites `339 -> 340` (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.144',
    date: '2026-12-08',
    title: 'Synchronous Read Aloud Bookmark Sync, BookCard Hover Restoration & Cover-Extracted Card Auras',
    sections: {
      Added: [
        '**Theme-Adaptive Cover-Extracted Auras Across `BookmarkCard` & `BookCard` (`src/lib/cover-palette.ts`, `src/hooks/useCoverPalette.ts`, `src/components/presentation/{BookmarkCard,BookCard}.tsx`, `src/app/globals.css`)**: Added offscreen `16x16` client-side cover color extraction backed by a shared `200`-entry `BoundedLruCache` targeting separate Light (`Y = 0.24/0.28`) and Dark/Sepia (`Y = 0.31/0.25`) WCAG luminances with `[0.52, 0.82]` / `[0.46, 0.74]` chroma compression, `[0.78, 1.0]` vividness scaling, monochrome/error/restricted/offline suppression, `oklch`/`srgb` `.bookmark-card-cover-aura` washes (`20%/10%` Light, `17%/8%` Sepia, `15%/7%` Dark), and `BookCard` margin-reaching stage halo (`30%/22%/13%` Light) + top-spill (`15%/7%` Light) (`ADR-060`, `ADR-080`).',
      ],
      Fixed: [
        '**Synchronous Read Aloud Bookmark Start, `useLayoutEffect` Ref Sync & `outgoingBookmarkRow` 3D Curl Ownership (`src/hooks/reader/useReaderSpeech.ts`, `src/components/reader/ReaderSurface.tsx`, Co-Located Tests)**: Synchronized `sentencesRef` at commit phase via `useLayoutEffect`, updated `currentIndexRef.current` / `setCurrentSentenceIndex(targetIndex)` immediately inside `speakSentence` prior to `speechSynthesis.speak()`, deduplicated unchanged `populateVoices` partitions, and isolated `BookReaderClient.test.tsx` store/`window.history` resets so chapter swaps never flash sentence `0` or fail shuffled runs; captured departing `bookmarkRow` in `outgoing-peel` curl snapshots while preserving `prevPageBookmarkRow` on backward scrubs (`ADR-018`, `ADR-080`).',
      ],
      Changed: [
        '**Card-Level `BookCard` `Downloaded` → `Remove` Hover Transition Restoration (`src/components/presentation/BookCard.tsx`, `src/components/presentation/BookCard.test.tsx`, `docs/DECISIONS.md`)**: Restored outer `<Card className="group">` `group-hover:` badge hover transitions (`group-hover:hidden` / `hidden group-hover:inline`) on `book-card-offline-badge-*` while retaining Phase 1/3 `sepia:text-emerald-400`, `active:scale-95`, and `focus-visible:ring-2` accessibility tokens (`ADR-060`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.143',
    date: '2026-12-07',
    title: 'Notebook Ink-Bleed Card Washes & Phases 1–3 Non-Breaking UI Polish',
    sections: {
      Added: [
        '**Automatic `--notebook-card-tint` Directional Notebook Card Washes (`src/app/globals.css`, `src/config/annotation-tokens.ts`, `src/components/presentation/notebook/QuickColorSwatchPopover.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`)**: Added single-source `cardTintHex` tokens across all `7` archival highlight hues plus `FELLOW_NOTEBOOK_CARD_TOKEN` (`#d97706`) paired with a single Light/Sepia/Dark `.notebook-card-tint` `color-mix()` `135deg` fade-out rule in `globals.css`, preserving card color identity across active focus states alongside higher-contrast Sepia pills (`cardBgClass` `-100/80`/`-950/35`, `border-current/15`) and `bg-muted/85` reflection panels (`ADR-019`, `ADR-080`).',
      ],
      Changed: [
        '**Phase 1 Non-Breaking Theme Parity, CSS Fixes & UI Primitive Focus Rings (`src/app/globals.css`, `src/config/{library-tokens,annotation-tokens,accolades-config}.ts`, `src/components/ui/*.tsx`, `AccountTypographySubPanel.tsx`, `EditorialQuoteSection.tsx`, `StickyCatalogToolbar.tsx`, Reader/Presentation Callers)**: Activated `@custom-variant sepia` and aligned Light/Sepia/Dark `--muted`, `--secondary`, `--border`, `--success`, `--destructive`, selection, and scrollbar tokens; implemented `.animate-in.fade-in`/`zoom-in-95`/`slide-in-from-bottom-2` keyframes with `reduced-motion` support and replaced dead `backdrop-blur-2xs`, `scrollbar-none`, `py-0.2`, and opaque `glass` card rules; standardized `focus-visible:ring-2` and disabled states across `Modal`, `BottomSheetDrawerShell`, `Switch`, `Select`, `SegmentedControl`, `Textarea`, `Input`, `OfflineToggleIconButton`, `CopyBookLinkBlock`, `Pagination`, `EditorialUnderlineTabs`, `BackToTop`, and `StarRating`; and resolved Sepia/Dark contrast bugs in `EditorialQuoteSection`, `AccountTypographySubPanel` specimen preview, `ReaderHeader`/`ReaderFooter` active pills, `GutenbergInfoModal`, and amber/primary badges (`ADR-079`, `ADR-080`).',
        '**Phase 2 Non-Breaking Motion Exits, Reduced-Motion & Loading Skeletons (`src/components/ui/{Skeleton,Modal,BottomSheetDrawerShell,BackToTop}.tsx`, `src/components/motion/{motion-config,StaggerGroup}.ts(x)`, `src/lib/{tab-scrubber,scroll-utils}.ts`, `ReaderSpeechBar`, `TextHighlightPopover`, `BookshelfRack`, `SymposiumInviteModal`, `AuthModal`, `ExLibrisBookplate`, `BookPreviewModal`, `BookGrid`, `app/{account,u/[username]}/page.tsx`)**: Preserved `<AnimatePresence>` exit animations across reader, bookshelf, and symposium overlays (paired with lazy `hasOpenedSymposiumModal` latches and synced `AuthModal` heading transitions); unified `motionTokens` and added shared `prefersReducedMotion`/`resolveAccessibleScrollBehavior` plus `motion-reduce:animate-none` guards; and shipped pure `<Skeleton />` plus layout-matched skeletons across `/account`, `/u/[username]`, `AccountHabitsCard`, `AccountActiveSessionsCard`, `BookGrid` shelf mode, `ReaderLoadingView`, and quote-pool shimmers (`ADR-080`).',
        '**Phase 3 Non-Breaking Focus Reader Ergonomics, Card Hover Scoping, Disabled Tooltips & Mobile Craft (`tailwind.config.ts`, `Modal.tsx`, `Button.tsx`, `BookCard.tsx`, `BookPreviewModal.tsx`, `NotebookVolumeGroup.tsx`, Reader Chrome, Auth/Account Inputs, `app/{error,global-error,not-found,privacy/page,copyright/page}.tsx`)**: Wired reader theme surfaces across completion/delete/exit modals and drawers (`ReaderAnnotationCard` `.notebook-card-tint` + Copy Citation), prevented `ReaderSpeechBar`/ribbon/drawer overlaps, pinned `ReaderControls` headers, added slider keyboard/`Escape` dismissal, touch-pointer dedupe, and `ReaderFooter` empty-backspace drafts; enabled disabled `Button` tooltips via `disabled:cursor-not-allowed`, fixed `BookCard` `group/offline-badge` hover scoping, added `BookPreviewModal` `×` close controls, enforced `text-base sm:text-xs` mobile inputs, `max-w-prose` legal jump TOCs, `rounded-3xl` fallbacks, and pruned `0-hit` Tailwind tokens (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.142',
    date: '2026-12-07',
    title: 'Isolated framer-motion 15.0.1 Major Upgrade & Live Browser Motion Verification',
    sections: {
      Changed: [
        '**Isolated `framer-motion` `15.0.1` Upgrade (`package.json`, `package-lock.json`, `README.md`, `docs/architecture/ast-topology-and-tooling.md`)**: Upgraded `framer-motion` from `^14.14.0` to `^15.0.1` (`motion-dom@15.0.1`, `motion-utils@15.0.0`) with zero production code changes, verified cross-OS lockfile optional binaries and live production browser behavior (`AnimatePresence` `inert` modal/drawer exits and `ReaderPageCurlOverlay` 3D page curls), and synchronized the `README.md` `Framer Motion` badge and architecture tooling spec (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.141',
    date: '2026-12-07',
    title: 'Non-Breaking Queued Dependency & Action Batch, Node 24 @types/node Guard & AGENTS.md Sync',
    sections: {
      Changed: [
        '**Queued Minor/Patch Upgrades, Release Action Pin & Node 24 Dependabot Guard (`package.json`, `package-lock.json`, `.github/workflows/release.yml`, `.github/dependabot.yml`, `docs/GITHUB_ACTIONS.md`, `AGENTS.md`)**: Upgraded `@tanstack/react-query` (`5.108.6`), `fflate` (`0.8.4`), `lucide-react` (`1.88.0`), `@testing-library/user-event` (`14.6.14`), `@vitejs/plugin-react` (`6.3.1`), `knip` (`6.53.0`), and `msw` (`3.0.9`), bumped `softprops/action-gh-release` to `v3.0.5` (`88b7839...`) in `release.yml`, added a `@types/node` `semver-major` ignore in `.github/dependabot.yml` for Node 24 LTS parity, and retained Next.js `16.5.0`\'s managed `AGENTS.md` footer (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.140',
    date: '2026-12-06',
    title: 'Non-Breaking Dependabot Batch (#39–#46), Lockstep Next.js 16.5.0 & Dependabot Grouping',
    sections: {
      Changed: [
        '**Lockstep Dependency, GitHub Actions & Dependabot Grouping Maintenance (`package.json`, `package-lock.json`, `.github/workflows/*.yml`, `.github/dependabot.yml`, `docs/{PIPELINE_GUIDE,GITHUB_ACTIONS}.md`)**: Upgraded `next` + `eslint-config-next` (`16.5.0`), `tailwind-merge` (`3.7.3`), `@babel/parser` + `@babel/traverse` (`8.1.5`), and `concurrently` (`10.1.0`), bumped pinned SHAs to `actions/setup-node@v7.2.0` (`8` workflows), `actions/upload-artifact@v7.0.2`, and `actions/download-artifact@v8.0.2` (`catalog-sync.yml` `node24` pair), and added lockstep `groups:` (`nextjs`, `babel`, `vitest-testing`, `tailwind`, `github-artifacts`) to `.github/dependabot.yml` resolving Dependabot PRs `#39`–`#46` (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.139',
    date: '2026-12-06',
    title: 'Canonical Read Aloud Highlighting, Safe-Band Auto-Scroll & Bookmark/Scroll-Aware Playback',
    sections: {
      Fixed: [
        '**Canonical Read Aloud Highlight Parity, Annotation/EPUB Overlap Slicing, Pause Retention & Safe-Band Auto-Scroll (`src/lib/reader-annotator.ts`, `src/components/reader/{ReaderAnnotatedProse,EpubContentRenderer,ReaderSurface,BookReaderClient}.tsx`)**: Aligned `BookReaderClient` narration text 1:1 with rendered prose (`formatReaderDisplayContent` for plain text and active `richPagination` pages for rich editions), introduced `resolveHighlightedSentenceSpan` and `splitSliceWithSpeechRange` so active speech highlights track across hard wraps, dashes, italics, inline EPUB elements, and personal/fellow annotations with `currentSentenceOffsetRatio` duplicate disambiguation, retained active `<mark data-testid="speech-highlight">` spans while paused, isolated forward 3D curl underlays (`underlayHighlightedSentence: undefined`), and added safe-band viewport auto-scrolling above `ReaderSpeechBar` (`ADR-018`, `ADR-089`).',
      ],
      Added: [
        '**Bookmark- & Scroll-Aware Read Aloud Start + Optional `"Bookmark p. X"` Jump CTA (`src/lib/{speech-utils,reader-bookmark-geometry}.ts`, `src/hooks/reader/useReaderSpeech.ts`, `src/components/reader/{BookReaderClient,ReaderSpeechBar,ReaderSurface}.tsx`)**: Added raw-offset `segmentTextIntoSentenceSpans`, lazy viewport source-offset probing (`resolveFirstVisibleSourceOffset`), and `resolveSpeechStartSentenceIndex` so opening or playing Read Aloud begins from an active silk bookmark on the current page (or visible viewport line in plain-text scroll mode, defaulting to sentence `0` on unbookmarked pages), paired with a themed `"Bookmark p. X"` pill button in `ReaderSpeechBar` to jump directly to a remote bookmark and begin narration there (`ADR-018`).',
      ],
    },
  },
  {
    version: '2.9.138',
    date: '2026-12-05',
    title: 'CI README Coverage-Badge Drift Exemption & Live Full-Suite V8 Coverage Sync',
    sections: {
      Fixed: [
        '**CI Living Docs Check & Full V8 Coverage Refresh (`.github/workflows/ci.yml`, `docs/{GITHUB_ACTIONS,PIPELINE_GUIDE,QUALITY_AUDIT_REPORT}.md`, `README.md`)**: Isolated `README.md` inside `.github/workflows/ci.yml` (`set -euo pipefail`) behind `git diff --exit-code -I \'^\\[!\\[Code Coverage\\]\' -- README.md` so CI continues blocking real Diagram 1, Latest Release, or telemetry drift while tolerating sub-percent V8 coverage-badge floats across runs, aligned the CI workflow runbooks in `GITHUB_ACTIONS.md` and `PIPELINE_GUIDE.md`, and refreshed live `336`-suite V8 coverage metrics via full `npm test` (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.137',
    date: '2026-12-05',
    title: 'ADR-089 Extraction, Diagram Declutter & Diagram 17, Guide Deduplication & Rules Compression',
    sections: {
      Changed: [
        '**`ADR-089` Extraction, Historical ADR Pruning & Decommissioned Ledger Closure (`docs/DECISIONS.md`, `src/lib/epub/{epub-reader,export-rich-formats}.ts`, `src/hooks/queries/useRichBookArchive.ts`, `src/components/reader/EpubContentRenderer.tsx`)**: Consolidated multi-format rich archive parsing, pure-JSX rendering, `archiveBlob` offline limits, and `EPUB <-> HTML` cross-conversion into dedicated `ADR-089` (decoupling rich-reader `@adr` contracts from SEO directives), pruned stale claims across `13` historical decision records, and appended `5` missing `v2.9.120`–`v2.9.134` retirement entries to the Decommissioned Ledger (`ADR-089`).',
        '**Slim C4 Diagram 1, Diagram Deduplication & Diagram 17 Rich Archive Lifecycle (`scripts/generate-architecture-matrix.js`, `docs/ARCHITECTURE.md`, `docs/architecture/*.md`, `README.md`)**: Slimmed Diagram `1` from `103` cluttered nodes into a ~17-node C4 Container diagram, split the oversized `BookmarkCard` node in Diagram `3`, wired `extractWorkflowSpecCatalog()` into Diagram `8` and `testHarness.scriptSuites` into Diagram `9`, collapsed repeated workflow/TTL blocks in Diagram `12` (`EdgeCDN` & `3` grouped CI/Ops nodes), and added Diagram `17` (*Multi-Format Rich Archive Lifecycle & Cross-Conversion*) (`ADR-079`, `ADR-089`).',
        '**Canonical Guide Deduplication, Local-Dev Troubleshooting & Sub-22 KB Rules Compression (`README.md`, `CONTRIBUTING.md`, `DEVELOPMENT.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Trimmed duplicated R2/CI and 7-Gateway runbooks in `README.md` and `CONTRIBUTING.md` into canonical links, added Everyday Dev Commands, `?country=XX`/WSL `rsync` notes, and a Local-Dev/Supabase/R2 Troubleshooting table to `DEVELOPMENT.md`, compressed `.agents/AGENTS.md` below `22 KB` while preserving all `Pass 5` anchors, and formalized lightweight Stage `0c`, Stage `2->3`, and Stage `4a/4b/4c` checkpoints (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.136',
    date: '2026-12-05',
    title: 'Documentation Accuracy, Contract Tier Upgrades (`178 -> 189`) & Pass 5 Drift-Gate Hardening',
    sections: {
      Fixed: [
        '**Factual Documentation, Generator, Contract & CI Gate Alignment (`scripts/{generate-architecture-matrix,generate-parser-docs,generate-roadmap,generate-quality-report,verify-build}.js`, `.github/workflows/{ci,r2-sync}.yml`, `.env.example`, `src/components/reader/BookReaderClient.tsx`, `src/app/read/[id]/layout.tsx`, `src/hooks/useBookPassageShuffle.ts`, `src/app/privacy/page.tsx`, `docs/*.md`, `README.md`, `DEVELOPMENT.md`, `AGENTS.md`)**: Removed false plain-text fallback and auto-IDB-caching claims, aligned `.epub`/`.html.zip` (`parseRichArchive`, `MAX_R2_ARCHIVE_BYTES`, `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS`), `offlineStorageLimitMb` (`100 MiB` default), `content_format <> \'none\'` SEO gates, `catalog-sync.yml` two-job split (`contents: read` + `publish-cache`), `--rsync-host=auto` `--list-only` freshness ranking, `23` explicit indexes, and live suite counts; added full JSDoc to `src/lib/epub/epub-reader.ts` and README PR drift guarding in `ci.yml` (`ADR-081`, `ADR-083`, `ADR-087`).',
      ],
      Security: [
        '**Contract Tier Upgrades (`178 -> 189`), Fail-Loud AST Spec Extraction & Pass-5 Hardening (`scripts/lib/{ast-parser,sast-validators}.{js,test.ts}`, `scripts/verify-build.js`, `11` contracted modules)**: Promoted `gutenberg-rsync.js`, `auth/callback/route.ts`, and `EpubContentRenderer.tsx` while contracting `11` auth/reader/offline modules into `PROTECTED_CONTRACTED_MODULES`; separated `routeCache.contentArchive` and added `9` runtime constants + fail-loud `missingRuntimeConstants` tracking; replaced fragile regex checks with Babel TypeScript AST `database.types.ts` traversal, closed silent-skip `Pass 5` index/baseline/suite checks, and enforced cover-scoped `300 covers` + `100 MiB` offline quota legal parity in `auditLegalDocumentationParity` (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.135',
    date: '2026-12-05',
    title: 'Hydration-Safe Passage Cache Gating in useBookPassageShuffle',
    sections: {
      Fixed: [
        '**SSR / Client Hydration Parity on Hero Shuffle Button (`src/hooks/useBookPassageShuffle.ts`, `src/hooks/useBookPassageShuffle.test.ts`, `docs/DECISIONS.md`)**: Gated synchronous `readCachedBookPassages()` `localStorage` reads and `shouldFetchFullContent` inside `useBookPassageShuffle` behind `useHasMounted()` (`useSyncExternalStore` server snapshot `false`), eliminating the `disabled=""` vs. `disabled={false}` React hydration mismatch on `HeroFeaturedBook3D`\'s Shuffle `<Button>` and suppressing pre-mount `useBookContent` fetches (`ADR-074`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.134',
    date: '2026-12-05',
    title: 'R2 Pass 3 Live Observability, Mirror Freshness Ranking, `pg_formats` Planning & Unified Step Summaries',
    sections: {
      Fixed: [
        '**R2 Pass 3 Rich Sub-Batching, Freshness Ranking, Per-Book Logs & Coverage Accuracy (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`)**: Added `--rsync-host=auto` `--list-only --no-motd` freshness probing (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`), gated `rawNeedsText` on RDF `pg_formats` (bypassed on `--force`/`--recheck-missing`), skipped empty Pass 1 manifests, sub-chunked Pass 3 at `RICH_FALLBACK_BATCH_SIZE = 25` with live `rsync --progress` heartbeats (`parseRsyncProgressLine` + `cli-progress.js`) and per-book stdout outcomes, separated `.txt.gz`/`Readable Catalog`/multi-format prune metrics to eliminate phantom `Remaining` counts, and renamed telemetry to `Catalog Metadata Cache` (`ADR-083`).',
      ],
      Changed: [
        '**Unified Pipeline `$GITHUB_STEP_SUMMARY` Reporting (`scripts/{sync-gutenberg-catalog,ingest-translations,sync-featured-quotes,purge-vercel-cache}.js`, `scripts/lib/gutenberg-rsync.js`, tests & docs)**: Standardized `H2` step-summary headings across all ingestion steps, added PD `Catalog Format Breakdown`, `Withdrawn Books Pruned`, `Duration`, and `## 🔄 Post-R2 Format Reconciliation` (with final patched snapshot `SHA-256`) in `sync-gutenberg-catalog.js`, added `appendTranslationsStepSummary` in `ingest-translations.js`, and formatted `From R2` while removing retired `1.5h` cron ETA text in `sync-featured-quotes.js` (`ADR-083`, `ADR-085`).',
      ],
    },
  },
  {
    version: '2.9.133',
    date: '2026-12-04',
    title: 'Automatic Rich Fallback Backfill (`sync-r2-assets`) & Full Phase 1–2 Architecture, Contract & Docs Sync',
    sections: {
      Fixed: [
        '**Independent Rich-Fallback Cooldown & RDF Format Pre-Filtering (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`)**: Gated Pass 3 `.epub`/`.html.zip` fallback in `buildR2DeltaPlan()` on `unrecoverableTexts` (90-day cooldown bypassed by `--force`/`--recheck-missing`) and eligible RDF `book.pg_formats` (`epub`/`html_zip`) rather than `.txt`-only `missingTexts` cooldowns, extracted `clearBookTextCooldowns()` to clear stale `missingTexts`/`oversizedTexts`/`unrecoverableTexts` keys upon any successful R2 upload, and excluded queued rich-fallback books from `cooldownSkippedTexts` so default `catalog-sync.yml` runs automatically backfill untried missing-`.txt` books without manual checkboxes (`ADR-083`).',
      ],
      Changed: [
        '**Phase 1–2 Statement Coverage Hardening (`src/lib/{r2-client,epub/epub-reader}.test.ts`, `src/app/api/books/content/route.test.ts`, `src/components/reader/{EpubContentRenderer,BookReaderClient}.test.tsx`, `src/components/presentation/DownloadDrawer.test.tsx`)**: Expanded direct unit and component coverage for `fetchR2BookArchiveStream`, `headR2AvailableArchiveFormat`, `/api/books/content?type=epub|html_zip` streaming & `availableFormat` `404` discovery, EPUB 2 `.ncx`/container fallbacks & ZIP bounds, pure-JSX image/SVG/overlap rendering, `.html.zip` cross-conversions, and reader chrome/drawer callbacks (`ADR-016`, `ADR-087`).',
        '**Phase 1–2 Architecture Diagrams, Index Parity, Tier-4 Contracts & Guides (`scripts/generate-architecture-matrix.js`, `scripts/lib/{ast-parser.js,ast-parser.test.ts}`, JSDoc contracts, `docs/{DECISIONS,PIPELINE_GUIDE}.md`, `README.md`, `CONTRIBUTING.md`, `DEVELOPMENT.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Aligned `10-column` catalog projections, `idx_books_readable_*` / `idx_books_non_txt_format` index contracts, `r2-sync.yml` (`sync_txt`/`sync_epub`/`sync_html`/`auto_fallback_rich_format`), Diagrams `1`/`2`/`6`/`8`/`12`/`13`, and `SECURITY.md` archive limits (`25 MiB`); promoted `EpubContentRenderer.tsx` into `TIER_4_CONTRACTED_MODULES` (`177 -> 178`) and refreshed Phase 1–2 `@scope`/`@invariant` contracts (`ADR-016`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.132',
    date: '2026-12-04',
    title: 'In-Browser EPUB/HTML Reader, Binary Offline Caching & Client EPUB <-> HTML Cross-Conversion (Phase 2)',
    sections: {
      Added: [
        '**Bounded Client-Side EPUB 2/3 & `-h.zip` Reader Engine (`src/lib/epub/epub-reader.ts`, `src/hooks/queries/useRichBookArchive.ts`, `src/components/reader/EpubContentRenderer.tsx`, co-located tests)**: Added `fflate` zip-bomb-bounded unpacking (`25 MiB` compressed / `64 MiB` unpacked / `2,500` entries, path-traversal rejection) and strict `DOMParser` allowlist sanitization into pure React JSX AST nodes (`nonProse: true` on `<svg>`, `<math>`, and `<img>`, raster-only `blob:` URLs with automatic unmount revocation, zero `dangerouslySetInnerHTML`/`<script>`/`<iframe>`/`@font-face`/external HTTP sinks), plus `EpubContentRenderer` supporting highlights, fellow `@username` marginalia badges, TTS sentence highlighting, and dark-mode illustration backing (`ADR-016`).',
        '**Client-Side `EPUB <-> HTML` Rich Cross-Converter (`src/lib/epub/export-rich-formats.ts`, `src/components/presentation/DownloadDrawer.tsx`, co-located tests)**: Added lazy-imported `buildRichHtmlFromArchive` (Day/Sepia/Dark standalone `.html` with chunked Base64 raster images and zero `<script>`) and `buildEpubFromHtmlZipArchive` (valid EPUB 3 `.epub` with uncompressed entry-0 `mimetype`) so `.epub` and `.html.zip` fallback editions export natively between formats offline or online (`ADR-082`).',
        '**Device-Local Offline Storage Limit (`src/stores/usePreferencesStore.ts`, `src/lib/offline-storage.ts`, `src/components/account/{AccountPreferencesSection,ConnectedAccountPreferencesSection}.tsx`)**: Added `offlineStorageLimitMb` (`50 | 100 | 250 | 500 | null`, default `100 MiB`, excluded from cloud sync) and `OfflineStorageLimitError` pre-checks with live quota meter and preset selector (`ADR-020`).',
      ],
      Changed: [
        '**Pure-JSX Reader Integration & Binary Offline Parity (`src/components/reader/*`, `src/hooks/reader/*`, `src/lib/reader-bookmark-geometry.ts`, `src/hooks/useOfflineBooks.ts`, `src/components/presentation/*`, `src/components/symposium/SymposiumInviteModal.tsx`, `src/app/{page,privacy/page}.tsx`)**: Wired `useRichBookArchive` and `key={readerKey}` reset into `BookReaderClient`, ignored `[data-epub-nonprose="true"]` during selection and bookmark-row geometry, coerced `3D Flip` -> `fade` on rich pages, enabled `archiveBlob` IndexedDB downloads for `.epub`/`.html.zip`, unlocked Phase 1 UI guards (keeping `contentFormat === \'none\'` excluded and `.mobi` `Coming Soon`), and updated `/privacy` `offline_books` disclosures (`ADR-016`, `ADR-020`).',
      ],
    },
  },
  {
    version: '2.9.131',
    date: '2026-12-04',
    title: 'Multi-Format R2 Fallback Archives (.epub / .html.zip), Partial Catalog Indexes & Format-Aware Reader/Download Parity (Phase 1)',
    sections: {
      Added: [
        '**`public.books.content_format` Schema & 3 Partial Catalog Indexes (`supabase/schema.sql`, `src/types/{database.types,book.types}.ts`, `scripts/generate-architecture-matrix.js`)**: Added `content_format TEXT NOT NULL DEFAULT \'txt\' CHECK (content_format IN (\'txt\', \'epub\', \'html_zip\', \'none\'))` plus `idx_books_readable_download_count`, `idx_books_readable_id`, and `idx_books_non_txt_format` (`20 -> 23` explicit indexes) so public catalog queries, `sitemap.ts`, and `?mime_type=application/epub+zip|text/html` filters stay index-backed while excluding unarchived `\'none\'` records (`ADR-087`).',
        '**Weekly & Manual R2 Multi-Format Archive Fallback (`scripts/sync-{r2-assets,gutenberg-catalog,featured-quotes}.js`, `scripts/lib/r2-sigv4.js`, `scripts/ingest-{catalog,translations}.js`, `.github/workflows/{catalog-sync,r2-sync,cache-purge,quotes-sync}.yml`)**: Added 4 format checkboxes (`sync_txt`, `sync_epub`, `sync_html`, `auto_fallback_rich_format`), RDF `<pgterms:file>` `pg_formats` caching inside `gutenberg-catalog-cache.json.gz`, `.txt` -> `.epub` -> `.html.zip` `::gutenberg-epub` rsync fallback capped at `MAX_R2_ARCHIVE_BYTES` (`25 MiB`) with ZIP `PK` magic-byte checks, Rule 2 multi-extension R2 pruning, and post-`r2_sync` reconciliation ahead of snapshot upload (`ADR-083`).',
        '**Hardened `?type=epub|html_zip` R2 Streaming (`src/lib/{r2-client,api-utils}.ts`, `src/app/api/books/content/route.ts`, `scripts/lib/sast-validators.js`, `scripts/verify-build.js`)**: Exported `fetchR2BookArchiveStream` and `headR2AvailableArchiveFormat` (`PK\\x03\\x04` check, `maxDuration = 30`), streamed direct archive downloads with `Content-Disposition: attachment`, `Content-Security-Policy: default-src \'none\'; sandbox; frame-ancestors \'none\'`, `s-maxage=86400`, and `Vercel-Cache-Tag: book-content`, and enriched plain-text `404` payloads with `availableFormat` (`ADR-087`).',
      ],
      Changed: [
        '**Format-Aware Catalog, Downloads, Reader, Previews, Guards, SEO & Legal Disclosures (`src/lib/{utils,book-metadata,adapters/book.adapter,bookshelf-cloud-sync}.ts`, `src/lib/catalog/*`, `src/hooks/*`, `src/stores/useBookshelfStore.ts`, `src/components/presentation/*`, `src/components/reader/*`, `src/components/symposium/SymposiumInviteModal.tsx`, `src/config/catalog-filters.ts`, `src/app/{sitemap.ts,privacy/page.tsx,copyright/page.tsx,read/[id]/*}`)**: Wired native `.epub`/`.html.zip` `fetch()` Blob downloads and `Unavailable` format states in `DownloadDrawer` (keeping `Coming Soon` on `.mobi`), added calm format notices on `NotablePassagesSpread`, `BookPreviewModal`, and `ReaderErrorView`, gated offline saves and Symposiums fail-closed to plain-text books, bumped SSR data caches (`v2`) with `noindex` for `none`, and updated `/privacy` and `/copyright` (`ADR-016`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.130',
    date: '2026-12-04',
    title: 'Project Gutenberg ToS & Public Domain Precision, Per-Country Filtering Clarity, Export License Truthfulness & 78k+ Count Sync',
    sections: {
      Changed: [
        '**Public Domain Terminology & Upfront Per-Country Filtering Copy (`src/components/presentation/{HeroSearch,Footer,NotablePassagesSpread,BookGrid,StickyCatalogToolbar}.tsx`, `src/components/reader/ReaderErrorView.tsx`, `src/hooks/useBookCopyright.ts`, `src/config/{featured-books,views.config}.ts`, `src/app/layout.tsx`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `README.md`, `CONTRIBUTING.md`, `.agents/AGENTS.md`)**: Replaced book-facing `CC0` / `Zero-Copyright` labels (`CC0 / Free`, `CC0 / Public Domain`, `100% CC0 Public Domain`, `Pure Zero-Copyright (CC0) works.`) with `Public Domain` / `100% Public Domain` while reserving `CC0 1.0` strictly for Wikidata metadata, surfaced per-country copyright filtering in `HeroSearch` and `Footer`, updated `BookGrid`/`StickyCatalogToolbar` tooltips to reference the `public domain catalog index`, and aligned `ReaderErrorView`, root SEO metadata, `views.config.ts` (`SOME QUALITY BOOKS • PUBLIC DOMAIN`), and `feature_request.yml` (`ADR-036`).',
        '**Reader Modal Territorial Notice & `/copyright` MIT vs. PG™ Separation (`src/components/reader/GutenbergInfoModal.tsx`, `src/app/copyright/page.tsx`)**: Updated `GutenbergInfoModal` status to `Public Domain (US) · Regional checks apply` with local-copyright redistribution guidance and explicit PGLAF non-affiliation copy, and clarified `/copyright` Section 1 (per-country browse/search filtering vs. `HTTP 451` withholding) and Section 3 (Bookarium\'s MIT software code license vs. Project Gutenberg™ Section `1.E.8`/`1.E.9` rules on redistributed eBooks retaining PG™ headers or trademarks) (`ADR-036`).',
        '**Static `78,000+` Catalog Count Sync (`src/config/{site-config,views.config}.ts`, `src/components/presentation/{BookGrid,CatalogTelemetryBadge,StickyCatalogToolbar}.tsx`, `docs/{PIPELINE_GUIDE,DECISIONS}.md`)**: Updated remaining `70,000+` references across `SITE_CONFIG.DESCRIPTION`, `CATALOG_SEARCH_TYPEWRITER.prefix`, grid loading banners, telemetry popovers, page-jump tooltips, and documentation to `78,000+` (`ADR-036`).',
      ],
      Fixed: [
        '**Conditional Export License Colophon & EPUB `<dc:rights>` Truthfulness (`src/lib/gutenberg/{export-shared,export-epub}.ts`, co-located tests)**: Added `hasLicenseSection` to `PreparedBookExport` so `renderBookariumColophonXhtml` and EPUB `OEBPS/content.opf` `<dc:rights>` only state that an embedded Project Gutenberg™ License is `shown above` or `intact` when a parsed license section is actually present, referencing `pgUrl` cleanly otherwise (`ADR-082`).',
      ],
    },
  },
  {
    version: '2.9.129',
    date: '2026-12-03',
    title: 'Pass 0.5/0.75 SAST/AST Closure, 20-Module Contract Promotion & Living Docs Synchronization',
    sections: {
      Fixed: [
        '**Pass 0.5 Client->Server Edge Closure, Verify Diagnostics & Test/Extractor Fixes (`src/stores/useJurisdictionStore.{ts,test.ts}`, `src/components/presentation/DownloadDrawer.test.tsx`, `scripts/lib/ast-parser.js`, `scripts/verify-build.js`)**: Switched `useJurisdictionStore.ts` `GEO_COOKIE_NAME` import from `@/proxy` to `@/lib/country-resolver`, switched `verify-build.js` Pass 0.5 BFS from raw `imports` to `resolvedRuntimeImports` (adding `src/proxy.ts` to `serverOnlyTargets` and `next.config.ts` to `isAuditedEnvFile`), added `formatCommandOutput()` so failed subcommands never mask `stderr`, hardened `DownloadDrawer.test.tsx` dynamic-import `waitFor` assertions with `5000ms` headroom under 8-worker Pass 3 load, and fixed SQL `WHEN (...)` triggers (`17`), GitHub Actions `secrets`/`jobTimeouts`, `it.each` + `coverage/test-results.json` counting, and `findColonOutsideBackticks()` (`ADR-073`, `ADR-081`, `ADR-086`).',
        '**CodeQL `CWE-20` R2 Host Template Validation Fix (`scripts/lib/{sast-validators.js,sast-validators.test.ts}`)**: Replaced unanchored `.includes(\'.r2.cloudflarestorage.com\')` substring matching inside `validateR2ClientSecurityAst()` with parsed `new URL(...)` HTTPS hostname suffix validation (`isAnchoredR2HostTemplate()`) and added negative tests rejecting spoofed path/suffix/userinfo R2 templates (`ADR-073`, `ADR-081`).',
      ],
      Added: [
        '**Pass 0.75 SAST Blind-Spot Closure (`scripts/lib/{sast-validators.js,sast-validators.test.ts}`, `scripts/verify-build.js`, `package.json`)**: Exported `validateCspBuilderAst` (`src/lib/csp.ts` nonce/eval/`serializeJsonLd` checks in Pillar 7) and `validateR2ClientSecurityAst` (`src/lib/r2-client.ts` SigV4/`redirect: \'manual\'`/PG-ban checks in Pillar 2), upgraded `validateApiRoutesSecurityAst` to per-HTTP-method `RateLimiter.check()` verification, enforced `/covers/` and `/og/` exclusions in `validateServiceWorkerSecurity` (`statementBypassesAppShellCache`), un-nested `auditLegalDocumentationParity`, enforced `src/proxy.test.ts` co-location, and emitted `coverage/test-results.json` from `npm test` (`ADR-073`, `ADR-081`).',
        '**20-Module Priority Contract Promotion & JSDoc Fixes (`154 -> 174` Protected Modules = `50.0%`, `ADR-081`)**: Fixed `@scope`/`@invariant`/`@rationale` contracts and parser JSDoc across `book-sorting.ts`, `csp.ts`, `ReaderPageCurlOverlay.tsx`, and `gutenberg/{segmentation,pagination,metadata,export-html}.ts`; promoted `5` Tier-2 security/legal leaves (`ServiceWorkerRegister.tsx`, `/privacy`, `/copyright`, `AccountDeleteModal.tsx`, `content-advisory.ts`), `8` Tier-3 engines/orchestrators (`accolades-engine.ts`, `gutenberg/metadata.ts`, `book-tags.ts`, `speech-utils.ts`, `curated-fallback.ts`, `in-book-search.ts`, `notebook-sorting.ts`, `BookReaderClient.tsx`), and `7` Tier-4 hooks/UI primitives (`TIER_1: 24`, `TIER_2: 38`, `TIER_3: 53`, `TIER_4: 59`).',
      ],
      Changed: [
        '**Repo-Wide Architecture Matrix, ADR Ledger & Guide Reconciliation (`scripts/generate-*.js`, `docs/DECISIONS.md`, `README.md`, `DEVELOPMENT.md`, `docs/{INFRASTRUCTURE,PIPELINE_GUIDE,GITHUB_ACTIONS}.md`, `CONTRIBUTING.md`, `AGENTS.md`, `.agents/AGENTS.md`, `.env.example`, `.github/*`)**: Reconciled caching matrices, `storeDescriptions`, `tailwind.config.ts`, `scriptMetaMap`, `generate-quality-report.js` (`src/proxy.test.ts`), `generate-parser-docs.js`, `ADR-073` numbering, `Decommissioned & Superseded Decisions Ledger`, Issue/PR templates, and operator runbooks (`ADR-081`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.128',
    date: '2026-12-03',
    title: 'Zero-Drift Architecture, Contracts & Documentation Hardening',
    sections: {
      Changed: [
        '**Tier-1..Tier-4 Contract Expansion & `ast-parser.js` Hardening (`public-profile-queries.ts`, `usePublicScholarProfile.ts`, `TurnstileChallengePanel.tsx`, `tab-scrubber.ts`, `useOfflineToggleConfirm.ts`, `useReaderCloudSync.ts`, `scripts/lib/ast-parser.js`)**: Added `@scope`/`@invariant`/`@rationale`/`@adr` contracts across newly promoted modules, refreshed `26` modified Tier-1..Tier-4 module contracts, expanded `TIER_1`–`TIER_4_CONTRACTED_MODULES` (`135 -> 154` protected modules), and updated `forbiddenUiTargets` + `layerDefs` (`*.test.{ts,tsx}`) in `scripts/lib/ast-parser.js` (`ADR-086`).',
        '**AST Fallback & Build-Gate Hardening (`scripts/lib/ast-parser.js`, `scripts/verify-build.js`)**: Fixed silent AST extraction fallbacks (`extractRuntimeSpecConstants` reading `MAX_SHARED_BOOK_METADATA_ENTRIES` from `bounded-lru.ts` and `extractRouteCacheDirectives` parsing `ConditionalExpression` `Cache-Control` + `Vary: x-vercel-ip-country, Accept-Encoding` on `/api/books/translations`), and hardened `scripts/verify-build.js` `serverOnlyTargets`, `forbiddenExternalServerPackages` (`next/og`, `next/cache`), and `| Production Module |` placeholder guards (`ADR-086`, `ADR-087`).',
        '**Generator Catalog, Matrix & Script Corrections (`scripts/generate-*.js`)**: Corrected symbol names across `scripts/generate-architecture-matrix.js` (`utilityDescriptions`, `hookRoles`, `storeMap`, Caching & Failure Mode matrices, `SECURITY.md` compiler, Diagrams `1`/`2`/`4`/`13`/`14`/`15`/`16`, `share/` role classification), wrapped `19` JSX tags in backticks in `scripts/generate-changelog.js`, and aligned `scripts/generate-quality-report.js`, `scripts/generate-roadmap.js` (`332` suites), and `scripts/generate-parser-docs.js` (`rawChapters` cache, `formatReaderDisplayContent`, export helpers) (`ADR-079`, `ADR-086`).',
        '**Knip 6 Configuration & Rule-9 Legal Disclosure Sync (`knip.json`, `src/app/{privacy,copyright}/page.tsx`, `AccountDeleteModal.tsx`, governance docs)**: Updated `knip.json` for zero Knip 6 hints (`knip@6/schema.json`, `src/**/*.{ts,tsx,css}`), synchronized Rule-9 erasure/table/SW disclosures across `src/app/privacy/page.tsx`, `AccountDeleteModal.tsx`, `src/app/copyright/page.tsx`, and co-located tests, and aligned `docs/DECISIONS.md` historical notes, `README.md`, `docs/PIPELINE_GUIDE.md`, `docs/INFRASTRUCTURE.md`, `AGENTS.md`, and `.agents/AGENTS.md` (`ADR-086`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.127',
    date: '2026-12-03',
    title: 'Non-Breaking src/ DRY Refactoring (Phase 6): Focus Reader Decomposition, Tab-Scrubber Facade & Layered Reader SSR',
    sections: {
      Changed: [
        'Extracted pure reader/export helpers (`attachWindowDragListeners`, `resolveReflowedChapterPage`, `resolveSpoilerShieldBoundary`, `isFellowAnnotationVisibleUnderShield`, `formatReaderDisplayContent`, `hasMeaningfulReadingPosition`/`isEngagedReadingPosition`, `READER_FONT_FAMILY_CLASS`, and shared XHTML export cover/header/title-page builders) and decomposed `ReaderSurface.tsx` into `useHighlightAdjustSession`, `useRowBookmarkController`, `useReaderTextSelection`, and wrapper-free `<ReaderAnnotatedProse />` / `<ReaderSectionBanner />` (`ADR-082`, `ADR-086`).',
        'Decomposed `BookReaderClient.tsx` into `useReaderBookIdentity`, `useReaderCloudSync`, `useReaderKeyboardShortcuts`, and `useReaderSurfaceAnnotations` while unifying Header/Footer `handleToggleSpeech` so toggling Read Aloud off stops active speech synthesis outside state updaters (`ADR-086`).',
        'Extracted shared UI sub-components `<ReaderDrawerBookmarkCard />`, `<ReaderAnnotationCard />`, `<SpeechTransportControls />`, `<SpeechVoiceAndSpeedControls />`, `<ReaderSliderWithPresets />`, and `<ThemeIcon />` across Focus Reader drawers, speech/typography controls, and account preferences/share surfaces (`ADR-086`).',
        'Extracted `src/lib/tab-scrubber.ts` with backward-compatible explicit facade re-exports in `src/lib/scroll-utils.ts`, added `parseStrictReaderBookId` + layered `React.cache` resolvers (`resolveReaderRequestBook`, `resolveReaderLayoutContext`) in `src/app/read/[id]/*`, and added `15` co-located test suites (`317 -> 332` total suites) (`ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.126',
    date: '2026-12-03',
    title: 'Non-Breaking src/ DRY Refactoring (Phase 5): Auth/Account UI Decomposition, Isomorphic Profile Queries, Swipe Transitions & Offline Toggle Consolidation',
    sections: {
      Changed: [
        'Extracted shared `<TurnstileChallengePanel />` (`src/components/auth/TurnstileChallengePanel.tsx`), `<AccountPasswordFormCard />`, `<AccountConnectedAccountsCard />`, and `<AccountActiveSessionsCard />` out of `AccountIdentityCard`, `AccountDeleteModal`, `src/app/auth/confirm-deletion/page.tsx`, and `AccountSecuritySection` (preserving Rule-9 account deletion disclosures and single `<ConfirmActionModal />`), and deduplicated session refresh flows in `useAccountSecurityActions.ts` via `reloadActiveSessions()` (`ADR-033`, `ADR-086`).',
        'Decomposed `src/app/account/page.tsx` and `AccountPublicProfileSection` into `<ConnectedAccountPreferencesSection />`, `<AccountGuestWorkspace />`, `<AccountScholarBioField />`, and `<AccountSanctuaryVisibilityPanel />` while preserving swipe container geometry and form grid structure (`ADR-086`).',
        'Extracted strictly isomorphic `src/lib/public-profile-queries.ts` (zero `next/cache` or server-LRU coupling; optional `timeoutMs` abort signal support) and `src/hooks/usePublicScholarProfile.ts` without breaking `profile-layout-utils.ts` or `/api/profiles/card/route.ts` contracts (`ADR-080`, `ADR-086`).',
        'Consolidated `?dir=` view-swipe scroll transitions into `useViewSwipeTransition.ts` across Home and Account, unified offline toggle/removal confirmations into `useOfflineToggleConfirm.ts` and `<OfflineToggleIconButton />` across `7` presentation surfaces, extended `usePersonalCollectionsController.ts` with `activeCollectionView`, extracted `ssr: false` `<HomeOverlays />`, and added `14` co-located test suites (`303 -> 317` total suites) (`ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.125',
    date: '2026-12-03',
    title: 'Non-Breaking src/ DRY Refactoring (Phase 4): Store Cloud-Sync Decomposition, Auth Modularization, Pre-Sign-Out Flush & Multi-Pool Metadata Resolver',
    sections: {
      Changed: [
        '**`useAuthStore` Modularization, 7-Store Pre-Sign-Out Flush & `useHabitsStore` DRY (`src/stores/{useAuth,useHabits,useAccolades}Store.ts`, `src/lib/{auth-payload-utils,auth-profile-sync,auth-credentials-actions,sync-utils,preferences-sync}.ts`, `+3` new test suites)**: Extracted pure auth payload helpers, `createAuthProfileActions` (+ write-only `flushPendingProfileUpdates`), and `createAuthCredentialsActions` from `useAuthStore.ts` while keeping Rule-9 `delete_current_user` erasure, `revokeSession`, guest wipe, store teardown, and `verifyActiveCloudSession` inline; added clean-short-circuiting `flushAllPendingWritesBeforeSignOut(userId)` across all `7` synced stores (triggered dynamically inside `signOut`) alongside shared `recordImmersionDuration` in `useHabitsStore.ts` (`ADR-080`, `ADR-086`).',
        '**Synced Store Cloud-Sync Decompositions (`src/lib/{bookshelf-outbox,bookshelf-shelf-crud,bookshelf-cloud-sync,reader-cloud-sync,fellow-marginalia-sync,annotation-cloud-sync,fellowship-cloud-sync}.ts`, `src/stores/{useBookshelf,useReader,useAnnotation,useFellowship}Store.ts`, `+3` new test suites)**: Modularized outbox dispatch, shelf CRUD (`executeSyncCurationMutation`), tombstone collection merging (`reconcileTombstonedBookCollection`), Reader position batch/debounce sync (`executeFlushPendingPositions`), Fellowship progress debouncing/flushing (`buildSymposiumProgressPatch`, unified `executeFlushPendingSymposiumProgress`), and Fellow Marginalia sync (`0` cycles, full `p1 === p2` coalescing & spy compatibility preserved) (`ADR-086`).',
        '**Centralized Multi-Pool Book & Author-Lifespan Resolver (`src/lib/book-metadata.ts`, `src/lib/{offline-storage,reader-cloud-sync}.ts`, `src/stores/useBookshelfStore.ts`, `src/hooks/**`, `HighlightBioPickerModal.tsx`)**: Exported `normalizeAuthorWithLifespans`, `findBookInPools`, `selectRicherCatalogBook`, `findBestBookInPools`, `deduplicateRichestBooksById`, and `resolveBestAuthorListFromPools` in `book-metadata.ts` and adopted them across `8` catalog/offline/reader/notebook consumers with full unit coverage (`303/303` suites passing) (`ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.124',
    date: '2026-12-03',
    title: 'Non-Breaking src/ DRY Refactoring (Phase 3): Shared OG Card Renderer, Catalog Provider Modularization, Policy DRY & Test Mock Fixes',
    sections: {
      Changed: [
        '**Shared Server OG Card Renderer & Canonical Redirects (`src/lib/og-card-renderer.ts`, `src/app/api/profiles/card/{route,profile-card-render}.ts`, `src/app/api/books/content/{route,asset-renders}.ts`, `src/app/{og/books/[file],covers/[file]}/route.ts`)**: Extracted shared Satori archival shell/header/footer builders, isolate-cached PNG coalescing (`renderCachedOgCardPng`), and `307` canonical `?s=` redirect assembly (`createCanonicalShareCardRedirect`), split `profile-card-render.ts` out of `/api/profiles/card/route.ts`, and added `DEFAULT_R2_COVER_HEADERS` inside `asset-renders.ts` (`ADR-080`, `ADR-086`).',
        '**Catalog Provider Modularization & Offline Test Mock Fixes (`src/lib/catalog/{catalog-mappers,book-hydrator,supabase-query-builder,supabase-provider,curated-fallback}.ts`, `src/hooks/queries/{useBooks.ts,useBooks.test.ts}`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useReaderStore.ts`, `src/app/{sitemap.ts,api/books/content/metadata-cache.ts,u/[username]/profile-layout-utils.*,read/[id]/reader-layout-utils.ts}`, `src/components/presentation/{BookshelfRack,DownloadDrawer}.test.tsx`)**: Decomposed `supabase-provider.ts` into pure client+server mappers, PK/Edge hydrators, and query builder behind a backward-compatible facade, decoupling client callers from server catalog singletons, and upgraded offline-storage mocks via `importOriginal` (`ADR-086`).',
        '**Localized Server & Client Policy DRY (`src/lib/supabase/{client,server,middleware}.ts`, `src/lib/{api-utils,r2-client,copyright-engine,country-resolver}.ts`, `src/app/{robots.ts,layout.tsx,auth/callback/route.ts}`)**: Centralized `isSupabaseConfigured` + `SUPABASE_AUTH_COOKIE_PATTERN` in `supabase/client.ts`, `resolveForwardedProtoIsHttps` + `DISALLOWED_SCRAPER_BOT_USER_AGENTS` in `api-utils.ts`, `executeSignedR2Request` in `r2-client.ts`, `createAuthenticatedRedirectResponse` in `/auth/callback/route.ts`, `getJurisdictionTermYears` in `copyright-engine.ts`, and `resolveCountryFromHeaderAndCookieStore` in `country-resolver.ts` (`ADR-080`, `ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.123',
    date: '2026-12-03',
    title: 'Non-Breaking src/ DRY Refactoring (Phases 1 & 2): Shared LRU/Sync Primitives, Worker/Offline Fixes & Modal/A11y Consolidation',
    sections: {
      Changed: [
        '**Shared Bounded LRU Cache & Per-User Sync Primitives (`src/lib/{bounded-lru,sync-primitives}.ts`, `src/stores/*Store.ts`, `src/lib/{bookshelf-cloud-sync,catalog/supabase-provider}.ts`, `src/app/api/**`, `src/app/{u/[username]/profile,read/[id]/reader}-layout-utils.ts`)**: Unified `10` hand-rolled FIFO-LRU caches + `4` coalescers and typed `globalThis.__bookariumMetadataCache` access into `bounded-lru.ts`, and unified `7` store sync controllers + outbox flushers into `sync-primitives.ts` (adding in-flight dedupe + cross-account `user_id` drop to `useAnnotationStore.flushOutbox`) (`ADR-086`).',
        '**Runtime Cloud-Sync, Offline-Cache & Worker Performance Fixes (`src/stores/{useAuthStore,useBookshelfStore}.ts`, `src/app/providers.tsx`, `src/lib/offline-storage.ts`, `src/hooks/{useOfflineBooks,queries/useBookContent,reader/useGutenbergParserWorker,reader/useReaderSpeech}.ts`, `src/workers/gutenberg.worker.ts`)**: Coalesced concurrent `verifyActiveCloudSession` calls, forwarded `minSyncIntervalMs` on `bookarium:auth-token-refreshed`, registered `resetOfflineBooksCache` on `clearAllOfflineBooks()` + batched `OFFLINE_BOOKS_UPDATED_EVENT` + fixed cover re-patch `byteSize`, keyed `useBookContent` by `effectiveCountry`, cached `rawChapters` across `fontSize` ticks, and initialized `useReaderSpeech` voices once (`ADR-086`).',
        '**Confirmation Modal & Keyboard Focus-Trap Consolidation (`src/components/ui/{ConfirmActionModal,RemoveCollectionBookModal,RemoveOfflineBookModal}.tsx`, `src/components/presentation/{CollectionClearConfirmModal,BookmarksView,BookPreviewModal,bookshelf/BookshelfManageModals,bookshelf/BookshelfMobileModal}.tsx`, `src/components/reader/ReaderDrawerShell.tsx`)**: Extended `ConfirmActionModal` (`isLoading`, `tone`, optional `heading`) to unify `6` confirmation dialogs + local `ShelfFormModal`, and wired `useDialogFocusTrap` into `ReaderDrawerShell`, `BookshelfMobileModal`, and `BookPreviewModal` (`ADR-080`).',
        '**Shared Clipboard, Cooldown, Icon & Theme Helpers (`src/hooks/{useCooldownTimer,useAccountSecurityActions}.ts`, `src/components/auth/{AuthModal,GoogleBrandIcon}.tsx`, `src/components/accolades/{accolade-icons.ts,ExLibrisBookplate.tsx,AccoladeCelebrationModal.tsx}`, `src/components/account/{AccountPublicProfileSection,AccountSecuritySection,AccountIdentityCard,AccountAccoladesCard}.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/reader/{TextHighlightPopover,ReaderAnnotationsDrawer}.tsx`, `src/components/symposium/SymposiumInviteModal.tsx`)**: Adopted `useCopyFeedback` across `5` clipboard sites, extracted `useCooldownTimer`, `GoogleBrandIcon`, `ACCOLADE_ICON_MAP`, `resolveScholarInitials`, and `reader-themes` `popoverBg`, memoized `AccountAccoladesCard` context, and fixed `ReaderAnnotationsDrawer` icon class typo (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.122',
    date: '2026-12-03',
    title: 'Canonical R2 rsync Manifest Cleanup & Legacy Windows-1252/ISO-8859-1 Fallback UTF-8 Normalization',
    sections: {
      Changed: [
        '**Canonical `pg<id>.txt` Manifest Lookup & Fallback UTF-8 Transcoding (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`)**: Dropped retired `pg<id>.txt.utf8` lookups from `::gutenberg-epub` `rsync --files-from` manifests to halve `.txt` stat probes and avoid spurious `exit 23` partial-transfer noise on current EbookMaker trees; added zero-dependency `normalizeTextBufferToUtf8()` (strict `TextDecoder(\'utf-8\', { fatal: true })` zero-copy fast path with `windows-1252` fallback transcoding and post-transcode `MAX_R2_BOOK_BYTES` enforcement) across both `::gutenberg-epub` and `::gutenberg` fallback passes (`-8.txt` / legacy `.txt`) so all uploaded `books/<id>.txt.gz` volumes match `/api/books/content` `charset=utf-8` without mojibake, with `summary.textsTranscoded` telemetry (`ADR-083`).',
      ],
    },
  },
  {
    version: '2.9.121',
    date: '2026-12-03',
    title: 'SQL, RLS, RPC & Data-Integrity Security Hardening (Append-Only Invite Throttle, Deletion Challenge Binding & 1D Array Guards)',
    sections: {
      Security: [
        '**Append-Only Fellowship Invite Rate Limiter, Oracle Removal & Indexed Public Profile RPC (`supabase/schema.sql`, `src/types/database.types.ts`, `src/app/u/[username]/{page.tsx,profile-layout-utils.ts}`, `src/stores/useFellowshipStore.ts`)**: Added RLS-locked, zero-client-access `public.invite_rate_limit_events` (`15` total RLS tables) with 24h auto-pruning and `ON DELETE CASCADE` erasure; upgraded `invite_scholar_by_username()` + new `BEFORE INSERT` trigger `enforce_invite_rate_limit()` to enforce `10/15m` global & `3/15m` per-target invite caps unaffected by `reader_circles` `DELETE`, stripped the `display_name` `is_public` oracle on unaccepted invites, and masked renamed private handles in `get_fellow_profiles()`; added index-aligned `public.get_public_profile_by_username(TEXT)` hitting `unique_profile_username_lower` to eliminate unindexed `.ilike()` table scans on `/u/[username]` (`ADR-033`).',
        '**Explicit Account-Deletion Challenge Binding & Pillar 6 SQL Security Locks (`supabase/schema.sql`, `src/stores/useAuthStore.ts`, `src/app/privacy/page.tsx`, `src/components/account/AccountDeleteModal.tsx`, `scripts/verify-build.js`)**: Added server-locked `public.profiles.deletion_requested_at` + `public.request_account_deletion_challenge()` invoked before OTP dispatch and bound `public.delete_current_user()` (now purging `12` user tables) to require an explicit deletion challenge preceding the JWT `amr` OTP timestamp so routine Magic Link sign-ins cannot satisfy deletion, updated `/privacy` + `AccountDeleteModal` disclosures, and locked all new SQL invariants into `Pass 0.75` Pillar 6 (`ADR-073`).',
        '**1D Array DoS Guards, Monotonic Fellowship State Machines & DB Payload/Pin Ceilings (`supabase/schema.sql`, `src/app/u/[username]/page.tsx`)**: Upgraded `chk_user_reading_habits_active_dates_bound` to `array_ndims <= 1 AND cardinality <= 5000` (`NOT VALID`), rejected 2D `UUID[]` arrays in `get_fellow_profiles()`, filtered future streak dates (`d <= CURRENT_DATE + 1`) in `get_public_reading_habits()`, enforced monotonic state transitions in `enforce_fellowship_update_guard()`, capped `user_accolades` pinning at `<= 3` via `enforce_pinned_accolade_limit()` + `.limit(3)`, aligned `user_annotations.note <= 2000` & non-blank/non-negative `NOT VALID` checks, and scoped `enforce_user_row_quota()` with `AND user_id = NEW.user_id` (`ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.120',
    date: '2026-12-02',
    title: 'Zero-SQL Security Audit Remediation (Edge/Auth/Client/CI) & Automated AST/SAST Scanner Hardening',
    sections: {
      Security: [
        '**Edge Proxy, Geo/CDN Anti-Poisoning, Auth Cookies & Origin Pinning (`src/proxy.ts`, `src/lib/{csp,country-resolver,api-utils,redirect-sanitizer,reading-card-export}.ts`, `src/lib/supabase/{client,server,middleware}.ts`, `src/app/auth/callback/route.ts`, `src/app/api/books/{content/asset-renders,translations/route}.ts`, `src/app/api/profiles/card/route.ts`, `next.config.ts`)**: Scrubbed incoming spoofed CSP headers and extended Edge proxy coverage + hotlink blocking to `/covers/*` & `/og/*`; gated `cf-ipcountry`, `x-vercel-forwarded-for`, and `x-forwarded-host` on `VERCEL`, disabled geo-cookie fallback on stateless CDN APIs, and added `Accept-Encoding` to `/api/books/translations` `Vary`; pinned `connect-src` to exact configured Supabase origin and escaped JSON-LD via `serializeJsonLd()`; propagated protocol-aware `secure` auth cookies across browser/SSR/middleware clients with `no-store` + `CORP: same-origin` on all `/auth/callback` redirects; fixed IPv6 `[host%zone]:port`/octal normalization and `isHttpsRequest()` downgrade immunity; quantized reading-card tokens to 5% steps with 64-entry PNG LRU + coalescing (`ADR-022`).',
        '**Client Auth Isolation, Turnstile, ReDoS/XML Hardening & Bounded Service Worker (`src/stores/{useAuthStore,useFellowshipStore}.ts`, `src/lib/auth-recovery.ts`, `src/components/account/{AccountDeleteModal,AccountSecuritySection}.tsx`, `src/app/auth/confirm-deletion/page.tsx`, `src/hooks/useAccountSecurityActions.ts`, `src/lib/gutenberg/{segmentation,passages,export-shared}.ts`, `src/app/{layout,read/[id]/layout,u/[username]/layout}.tsx`, `public/sw.js`)**: Bound `pendingProfileUpdates` to `{ userId, patch }` to prevent cross-account offline flush leakage, added optional Turnstile `captchaToken` verification on password update & account deletion, persisted consumed recovery markers across tabs in `localStorage` with 2h TTL, purged cached HTML/RSC entries on sign-out, validated `.or()` PostgREST filter IDs via `isSafePostgrestFilterId()`, eliminated `O(N^3)` ReDoS in Gutenberg chapter/passage regexes + stripped XML 1.0 control chars in `escapeXmlText()`, and hardened `public/sw.js` with `credentials: \'omit\'` precaching + 50-entry FIFO dynamic cache eviction (`ADR-022`, `ADR-073`).',
        '**CI Least-Privilege Split, `rsync` Symlink Defense & Permanent AST/SAST Scanner Upgrades (`.github/workflows/*.yml`, `package.json`, `.env.example`, `scripts/{lib/gutenberg-rsync,lib/r2-sigv4,lib/sast-validators,eslint-rules/bookarium-security,sync-r2-assets,sync-gutenberg-catalog,ingest-translations,ingest-catalog,sync-featured-quotes,scan-r2-content,purge-vercel-cache,open-browser,approval-gate,verify-build}.js`)**: Split `catalog-sync.yml` into `contents: read` `sync` + secret-free `contents: write` `publish-cache`, replaced `service_role` with anon key in `r2-sync.yml`, added optional `R2_READ_*` secrets, `--require-checksum`, `set -euo pipefail`, and `limit=0` validation; enforced `--no-links --no-devices --no-specials`, `realpathSync` containment, JPEG magic-byte checks, decompression/XML byte caps, shell-free `explorer.exe` launch, and `"prepare": "husky"`; and encoded permanent regression guards across `bookarium-security.js`, `sast-validators.js` (`validateProxyAndAuthHardeningAst`, `ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES`), `approval-gate.js`, and `verify-build.js` (`ADR-073`, `ADR-083`).',
      ],
    },
  },
  {
    version: '2.9.119',
    date: '2026-12-02',
    title: 'Project Gutenberg License (1.E.1/1.E.5) Parity, Attribution Copy & Fail-Closed Ingestion Rights Guards',
    sections: {
      Fixed: [
        '**Verbatim Project Gutenberg License Reflow, Single-Section `1.E.1` Placement & Reading Card Trademark Separation (`src/lib/gutenberg/{reflow,segmentation,export-shared}.ts`, `src/lib/reading-card-export.ts`, `src/app/api/books/content/asset-renders.ts`, `src/config/{site-config,featured-books}.ts`, `src/components/reader/{GutenbergInfoModal,ReaderSurface}.tsx`, `src/app/copyright/page.tsx`, `README.md`)**: Added `preserveVerbatimTypography` to `reflowGutenbergParagraphs` and verbatim XHTML escaping for `Colophon & License` sections so `--` and `_` punctuation inside Project Gutenberg license matter never mutates across the Web Reader or `.html`/`.epub` exports; prepended verbatim `preBody` (`1.E.1`) to the top of single-section `Complete Volume` books (`id: 0`, preserving `chapterIndex: 0` coordinates); replaced `GUTENBERG #<id>` with neutral `ARCHIVE #<id>` on client Canvas and server `next/og` PNG cards (`1.E.5`); added `SITE_CONFIG.PROJECT_GUTENBERG_LICENSE` links in `GutenbergInfoModal` (`Archive Source:`) and `/copyright`; and fixed stale `CC0` / `"Streaming ... from Project Gutenberg"` / reader badge wording (`ADR-017`, `ADR-036`).',
      ],
      Security: [
        '**Fail-Closed RDF `<dcterms:rights>` Allowlist & Manual `--ids=` Catalog Clearance (`scripts/sync-gutenberg-catalog.js`, `scripts/sync-r2-assets.js`, co-located tests)**: Upgraded `isRdfCopyrightedNotice()` from a `"copyrighted"` blocklist to an explicit public-domain allowlist (conservatively flagging any non-empty rights notice lacking explicit `public domain`/`not copyrighted` wording as `copyright: true`) and hardened `sync-r2-assets.js` so manual `--ids=` runs require verified snapshot/Supabase catalog metadata and skip unverified IDs (`skippedUnverifiedIds`) fail-closed instead of synthesizing `{ copyright: false }` (`ADR-083`).',
      ],
    },
  },
  {
    version: '2.9.118',
    date: '2026-12-02',
    title: 'Full-Codebase Architecture Matrix, AST Extractor & System Contracts Parity Sweep (135 Protected Modules)',
    sections: {
      Fixed: [
        '**Architecture Matrix, AST Extractor & Contract Generator Drift Sweep (`scripts/generate-architecture-matrix.js`, `scripts/generate-contracts-docs.js`, `scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `src/{lib/api-utils,proxy,app/api/books/route,app/api/books/content/route,stores/useAnnotationStore,stores/useAuthStore}.ts`)**: Reconciled Web Worker IPC (`GutenbergWorkerInput` -> `GutenbergWorkerOutput`, synchronous `useMemo` fallback), `/api/books` `7d` vs. `24h` CDN TTLs, `/covers/[file]` & `/og/books/[file]` `400` invalid-ID status codes, `auth-token-refreshed` cooldowns, `0.45` viewport focus ratio, `usePerformanceTier` reduced-motion semantics, Account Erasure Matrix & utility/hook symbol names, and 6 drifted JSDoc contracts; fixed `classifyContractLayer` for `src/app/api/**` helpers, unattached `@scope` merging, multi-`@adr` validation, structural non-tautological `extractRouteCacheDirectives`, `next.config.ts` env-var coupling, neutral fallback prose, and test pluralization (`ADR-073`, `ADR-081`, `ADR-086`).',
      ],
      Changed: [
        '**Protected System Contracts Expansion (`120 -> 135`, `scripts/lib/ast-parser.js`, `src/lib/reading-card-export.ts`, `src/app/auth/confirm-deletion/page.tsx`, `src/app/{robots,sitemap}.ts`, `src/app/{read/[id],u/[username]}/layout.tsx`, `src/hooks/{usePerformanceTier,useReadingTimer}.ts`, `src/hooks/reader/{useGutenbergParserWorker,useReaderHabitTelemetry}.ts`)**: Registered `5` previously contracted auth/reader/account modules and authored verified pure-JSDoc `@scope`/`@invariant`/`@rationale`/`@adr` contracts for `10` high-impact security, SEO, and core runtime modules across Tiers 2–4 (`TIER_1: 20`, `TIER_2: 26`, `TIER_3: 40`, `TIER_4: 49`), keeping zero runtime overhead (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.117',
    date: '2026-12-02',
    title: 'Non-Breaking Anti-Scraper Hardening, IPv6 /64 Rate Keys & Egress Optimization',
    sections: {
      Security: [
        '**IPv6 `/64` Rate-Limit Masking, MRU Eviction & Raw-Text Scraper Shield (`src/lib/{api-utils,rate-limiter}.ts`, `src/proxy.ts`, `src/app/api/books/content/route.ts`, API & auth route callers, `scripts/verify-build.js`)**: Normalized IPv6 rate-limit partition keys to canonical `/64` prefixes (`normalizeRateLimitIp` / `getRateLimitClientKey`), refreshed active limiter buckets to MRU tail, tuned thresholds (`bookContentRateLimiter: 25/min`, `authCallbackRateLimiter: 15/min`, `bookCoverRateLimiter: 90/min`, plus `bookContentUnverifiedRateLimiter: 8/min` for contextless plain-text probes), blocked raw CLI/AI-trainer UAs and invalid non-`empty` destinations strictly on `/api/books/content` (`type=text`, leaving `/covers/*`, `type=cover`, `type=card`, Node probes, older browsers, and Search/AI-Search crawlers unblocked), and expanded `isScannerProbePathname()` (`ADR-022`).',
      ],
      Changed: [
        '**AI-Training vs. AI-Search `robots.ts` Split, Case-Folded Catalog Keys & Non-Breaking Egress Cuts (`src/app/robots.ts`, `src/app/read/[id]/layout.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/hooks/{useBookPassageShuffle,useReadingTimer}.ts`, `src/hooks/queries/useBooks.ts`, `src/lib/catalog/supabase-provider.ts`, `src/app/providers.tsx`, `src/stores/useAnnotationStore.ts`)**: Disallowed bulk AI pre-training and SEO-harvester bots (`GPTBot`, `CCBot`, `ClaudeBot`, `Bytespider`, `AhrefsBot`, etc.) while keeping Search Engines, social unfurlers, and AI Search assistants (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`) allowed; gated R2 cover `HEAD` on `bookData` presence; deferred preview `useBookContent` download until `useFeaturedQuotes` (`isLoading`) settles; lowercased search/topic query keys; raised `flushIntervalMs` (`60s`) + `pagehide` flush and `VISIBILITY_SYNC_COOLDOWN_MS` (`60s`); and coalesced `fetchAllFellowAnnotations` (`ADR-016`, `ADR-086`).',
        '**Non-Breaking Database Call Reductions & Reusable Hydration Helpers (`src/lib/catalog/supabase-provider.ts`, `src/app/u/[username]/page.tsx`, `src/hooks/useCollectionAutoHeal.ts`, `src/lib/{fellowship-cloud-sync,sync-utils,bookshelf-cloud-sync}.ts`, `src/stores/{useFellowshipStore,useAnnotationStore}.ts`, `src/components/reader/BookReaderClient.tsx`, `src/hooks/reader/useReaderHabitTelemetry.ts`)**: Offloaded `/u/[username]` public shelf book hydration to reusable `fetchCatalogBooksByIdsEdgeFirst` (canonical ascending `100`-ID Edge CDN chunks, own-profile local-store fast-path, `500`-entry/`10m` cache, direct Supabase fallback) and sorted `useCollectionAutoHeal` IDs ascending; gated `user_annotations` fellow scans via shared `hasReadableSymposiums` + `skipFellowAnnotations` to skip zero-symposium users and eliminate `/read/[id]` double scans; debounced mid-book `syncSymposiumProgress` writes (`5s`, immediate `100%`/offline, `pagehide`/unmount/`fetchFellowshipData` flush); and merged initial `bookshelf_items` uploads into single-roundtrip `.upsert(...).select()` (`ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.116',
    date: '2026-12-02',
    title: 'Living Documentation Audit, AST Cache-Control Disambiguation & Governance Synchronization',
    sections: {
      Fixed: [
        '**AST Cache-Header & Duplicate Package Overrides Remediation (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `package.json`, `.env.example`, `src/lib/safe-storage.ts`)**: Disambiguated `/api/profiles/card` public (`max-age=86400`) vs. uniform neutral (`max-age=3600, s-maxage=86400`) header extraction in `extractRuntimeSpecConstants` so zero phantom `s-maxage=300` tokens are emitted, removed the shadowed dead `"overrides"` key from `package.json`, aligned `.env.example` CI secret comments, and updated `safe-storage.ts` JSDoc rationale to Node 24 LTS (`ADR-073`, `ADR-081`).',
        '**Upstream Generator Matrices & 27-Doc Parity Sweep (`scripts/generate-{architecture-matrix,roadmap,parser-docs,quality-report}.js`, `docs/DECISIONS.md`, `README.md`, `DEVELOPMENT.md`, `CONTRIBUTING.md`, `AGENTS.md`, `.agents/AGENTS.md`, `docs/{INFRASTRUCTURE,PIPELINE_GUIDE}.md`, `.github/{pull_request_template.md,assets/README.md}`)**: Removed retired client `.delete()` fallback claims (`ADR-087`), added `authCallbackRateLimiter` and verified `30d`/`300s` Edge TTLs across diagrams and runbooks, refined `QUALITY_AUDIT_REPORT.md` domain buckets into `10` categories, documented `TOC_CLUSTER_BODY_THRESHOLD < 25000` plus Strategies `2`/`3` and single-line JSDoc tables in `GUTENBERG_PARSER.md`, and reconciled evolved ADRs, omitted subsystem notes, and `DECISIONS.md` Ledger entries (`ADR-073`, `ADR-081`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.115',
    date: '2026-12-02',
    title: 'Global & GDPR Privacy Disclosures, Retention Schedule & GitHub Actions R2 Runbook Alignment',
    sections: {
      Changed: [
        '**Global & GDPR Privacy Architecture Disclosures (`src/app/privacy/page.tsx`, `src/app/privacy/page.test.tsx`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Added explicit Data Controller identity with a deterministic maintainer repository fallback contact link alongside `NEXT_PUBLIC_LEGAL_CONTACT_FORM`, added an explicit GDPR Art. 13(2)(a) retention schedule covering active account tables, `auth.sessions`, bounded `localStorage` caches, and rolling hosting/Auth log criteria, upgraded Section 5 to GDPR Articles 15–21 (Right to Object and local supervisory authority complaint rights), expanded Section 6 global parity (`UK GDPR`, `PIPEDA`/`Law 25`, Swiss `FADP`, Brazil `LGPD`, Australia `APPs`), documented Section 7 `DPA`/`SCC` international data transfer safeguards, and updated the policy date to December 2026 (`ADR-033`).',
      ],
      Fixed: [
        '**`docs/GITHUB_ACTIONS.md` & Workflow Matrix R2/Secret Accuracy (`scripts/generate-architecture-matrix.js`, `docs/GITHUB_ACTIONS.md`)**: Moved `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY*` into `Required Secrets` on `catalog-sync.yml` (highlighting the fork-only `exit 0` bypass for both `r2_sync` and R2-only `quotes_sync` vs. live production R2 requirements), removed the misleading unset-skip `*` marker from strict fail-fast `quotes-sync.yml`, added `r2-sync.yml` under Supabase secrets, clarified active `GUTENBERG_CONTACT_EMAIL` consumption in `ingest-translations.js`, and refined Step 8 purge tags and `failed > 0` troubleshooting conditions (`ADR-083`, `ADR-084`).',
      ],
    },
  },
  {
    version: '2.9.114',
    date: '2026-12-01',
    title: 'Node.js 24 LTS Alignment & GitHub Actions v7 Upgrades',
    sections: {
      Changed: [
        '**Node.js 24 LTS Baseline & GitHub Actions `v7` Maintenance (`package.json`, `package-lock.json`, `.github/workflows/*.yml`, `.github/dependabot.yml`, `README.md`, `docs/`)**: Bumped `engines.node` to `>=24.0.0`, upgraded `@types/node` to `^24.19.4` (removing Dependabot\'s `@types/node` major ignore), updated `actions/checkout` (`v7.0.1`), `actions/setup-node` (`v7.1.0`), and `node-version: 24` across all CI/maintenance workflows (closing Dependabot PRs `#37` and `#38`), and synchronized badges, runbooks, and architecture docs (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.113',
    date: '2026-12-01',
    title: 'Warm Offline Snapshot Cache & Bookmarks DownloadDrawer Mount Parity',
    sections: {
      Fixed: [
        '**Warm Module-Level Offline Snapshot Cache & Pre-Mounted `DownloadDrawer` (`src/hooks/useOfflineBooks.ts`, `src/components/presentation/BookmarksView.tsx`)**: Added an in-memory `offlineSnapshotCache` inside `useOfflineBooks.ts` so `Downloaded` pills, the `Downloaded` shelf, and `DownloadDrawer` offline status hydrate synchronously on Frame 1 across view switches while still re-validating IndexedDB asynchronously, and kept `<DownloadDrawer>` mounted unconditionally in `BookmarksView.tsx` to match `src/app/page.tsx` (`ADR-080`).',
        '**Scaled 3D Book Spine Centering & Rating Toolbar Alignment (`src/app/globals.css`, `src/components/presentation/BookPreviewModal.tsx`)**: Scaled `.modal-preview-3d-stage.book-open .book-3d-rig` `translateX` (`0.42` / `0.37`) to keep the open spread spine centered above `personal-curation-toolbar`, and updated the toolbar to `w-fit` with `mt-3 lg:-mt-4` spacing (`ADR-080`).',
        '**Non-Breaking `minimatch` `11.0.10` Security Patch (`package.json`, `package-lock.json`)**: Scoped `minimatch@^10.0.0` and `minimatch@^11.0.0` overrides to `^11.0.10` and refreshed `package-lock.json` (`0` vulnerabilities), resolving Dependabot Alert `#10` (`GHSA-cf2h-pxjq-68xw`) across transitive `eslint` and `@typescript-eslint/typescript-estree` dependencies (`ADR-080`).',
        '**Weekly Dependabot Cadence & Full-Tree `Pillar 1` CVE Visibility (`.github/dependabot.yml`, `scripts/verify-build.js`)**: Switched Dependabot `npm` and `github-actions` schedules from `monthly` to industry-standard `weekly` (keeping Node 22 major-update ignores) and added a full-tree `npm audit --audit-level=moderate` visibility scan in `Pillar 1` alongside strict `--omit=dev --audit-level=high` gating (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.112',
    date: '2026-12-01',
    title: 'Annotated 3D Flip Curl Previews (N+1), Page-Level High-Water Spoiler Shield & Touch-on-Mark Swipe Ergonomics',
    sections: {
      Changed: [
        '**Continuous 3D Curl Highlights (`N+1` Preview), High-Water Spoiler Shield & `<mark>` Swipe Ergonomics (`src/hooks/reader/{useReaderSession,useReaderGestures}.ts`, `src/components/reader/{ReaderSurface,ReaderAnnotationsDrawer,BookReaderClient}.tsx`)**: Rendered personal, Fellow, and TTS speech highlights inside triggered and finger-scrubbed `3D Flip` sheets (`isOverlayPreview: true` `curl-*` markers, `nextPageAnnotations` previewing `N+1`), upgraded `Notes & Highlights` Spoiler Shield to track monotonic `furthestReadPosition` without needing a bookmark (`Ch. 1–X · p.Y`), and allowed horizontal curls/swipes starting over `<mark>` while keeping tap-to-popover clicks (`onClickCapture` swipe guard) and stationary OS text selection intact (`ADR-080`).',
        '**Pre-Paint Page Scroll Synchronization & Bookmark-Aligned `incoming-unfurl` Previews (`src/components/reader/{ReaderSurface,BookReaderClient}.tsx`)**: Moved paginated `scrollTo({ top: 0 })` and synchronous `resolveTextRowSpan` bookmark centering into pre-paint `useLayoutEffect` keyed per page (`activeChapterIndex:chapterPage`) to eliminate Frame-1 vertical flicker and `ResizeObserver` double settles, and forwarded `prevPageBookmarkRow` to align backward `incoming-unfurl` curl sheets cleanly (`ADR-080`).',
        '**Safe In-Range Dependency, CodeQL Pin & Dependabot Guardrails (`package-lock.json`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`)**: Updated `lucide-react`, `@supabase/supabase-js`, `@vercel/speed-insights`, `tailwind-merge`, `@babel/traverse`, `knip`, `msw`, and `postcss` within non-breaking semver bounds, patched `cross-spawn` to `7.1.2` (`GHSA-ghv9-86vm-4v8m`), bumped `github/codeql-action/{init,analyze}` to `v4.39.5`, and added `version-update:semver-major` ignores for `@types/node` and `typescript` in Dependabot (`ADR-080`).',
        '**Verified ESLint and GitHub Actions Maintenance (`package.json`, `package-lock.json`, `.github/workflows/{codeql,dependency-review,release}.yml`)**: Raised ESLint to compatible `10.16.0`, synchronized CodeQL `init` and `analyze` on one immutable `v4.39.5` SHA, and upgraded the existing-input-compatible Dependency Review (`v5.0.1`) and release publisher (`v3.0.4`) actions while retaining SHA pinning, least privilege, changelog-derived release notes, and Node 22 project execution (`ADR-080`).',
        '**3D Flip Scroll-Position Memory & Curl Bookmark Preview (`src/components/reader/{ReaderSurface,ReaderPageCurlOverlay}.tsx`)**: Added in-memory `pageScrollTopCacheRef` keyed per `(chapterIndex, chapterPage)` so backward `incoming-unfurl` curls apply `translateY(-outgoingScrollTop)` using the exact pre-flip scroll offset (falling back to `prevPageBookmarkRow` only on unvisited pages) without a post-flip jump, and rendered a non-interactive bookmark ribbon inside `ReaderPageCurlOverlay` sheets (`ADR-080`).',
        '**Bookmarks Card Download Formats Parity (`src/components/presentation/{BookmarkCard,BookmarksView}.tsx`)**: Added a `Download` formats button to `BookmarkCard` to the left of Favorites and Bookshelf, opening the lazy-loaded `DownloadDrawer` in `BookmarksView` (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.111',
    date: '2026-11-30',
    title: 'Interactive Finger-Scrubbed Tactile 3D Page Curls, Mobile Profile Reflow & AmbientSanctuaryGlow Polish',
    sections: {
      Added: [
        '**Live Finger-Following Horizontal Curl Scrubbing, Opaque Paper Stock, Touch-Location Bend & Velocity Settlement (`src/config/reader-config.ts`, `src/hooks/reader/useReaderGestures.ts`, `src/hooks/reader/useReaderSession.ts`, `src/components/reader/ReaderPageCurlOverlay.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/BookReaderClient.tsx`)**: Upgraded `3D Flip` on touchscreens so horizontal swipes track the finger live (`MotionValue` `progress` & vertical `anchorYRatio` with zero per-frame React re-renders), kept the curled reverse-paper flap 100% opaque (`opacity: 1` with `<= 0.35%` fold-seam overlap so underlying prose never bleeds through), bent the peel corner/belly around the touch point (`computeCurlGeometryPaths`), committed turns on `>= 35%` drag or `>= 0.45 px/ms` flicks (`resolveCurlSettleDurationSec`), and previewed read-only `prevPagePreview`/`nextPagePreview` slices (`incoming-unfurl` on backward drags) without mutating `useReaderSession`, bookmarks, or cloud progress until commit while keeping `Fade`/`Off`/`scroll`/low-tier modes zero-overhead (`ADR-080`).',
      ],
      Changed: [
        '**Mobile Public Profile Reflow & Reusable `AmbientSanctuaryGlow` Surface Illumination (`src/components/ui/AmbientSanctuaryGlow.tsx`, `src/components/profile/{PublicProfileView,PrivateProfileNotice}.tsx`, `src/components/account/AccountIdentityCard.tsx`, `src/components/presentation/{HeroSearch,EditorialQuoteSection,CatalogOfflineView,CollectionEmptyState}.tsx`, `src/components/reader/VolumeCompletionModal.tsx`, `src/components/auth/AuthModal.tsx`, `src/app/{not-found,error}.tsx`)**: Decluttered `PublicProfileView` on `< sm` viewports via a single-DOM `grid-cols-[auto_minmax(0,1fr)]` header lockup (pairing monogram seal + name/`@handle`, full-width `whitespace-nowrap` trust/date strip beneath, and full-width mobile action buttons) and extracted `AmbientSanctuaryGlow` (`warm`, `celebration`, `calm`, `alert`, `neutral`; `hero`/`card`/`compact`) across standalone focal hero, quote, completion, auth, offline, and empty/error sanctuaries while keeping repeating grids and reader prose flat (`ADR-033`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.110',
    date: '2026-11-30',
    title: 'Direction-Aware Reader Page-Turn Transitions (3D Flip, Fade & Off) & 15-Key Scholar Preferences Sync',
    sections: {
      Added: [
        '**Bidirectional Diagonal Paper-Curl Physics, Bookmark Parity, Fade/Off Modes & Navigation Tracking (`src/components/reader/ReaderPageCurlOverlay.tsx`, `src/config/reader-config.ts`, `src/hooks/reader/useReaderSession.ts`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/BookReaderClient.tsx`)**: Implemented reusable Framer Motion (`useMotionValue`, `useTransform`, `useMotionTemplate`) 6-point `clip-path` diagonal corner-peel and tapered conical reverse-paper flap (`400ms` `FLIP_DURATION_MS`) inside a sticky viewport-clipped `aria-hidden` overlay (`outgoingScrollTop` preserved) while keeping live `<article>` and `ReaderRowBookmark` untransformed (`transform: none`) for 1:1 `Fade`/`Off` bookmark layout parity; tracked navigation-only `pageTurnDirection` (`1 | -1`) and `pageTurnCount`; added hardware-tier baseline resolution (`resolveDefaultPageTransition`: `\'3d\'` on medium/high, `\'fade\'` on low tier when uncustomized); and enforced OS `prefers-reduced-motion` instant swaps plus `scroll`-mode fade fallbacks (`ADR-080`).',
        '**Dual Reader Controls & Account Studio Page-Turn Selector with Shared Curl Preview (`src/components/reader/ReaderControls.tsx`, `src/components/account/AccountTypographySubPanel.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/app/account/page.tsx`)**: Surfaced synchronized **`3D Flip | Fade | Off`** controls across both Focus Reader Controls (`ReaderControls`) and `/account?tab=preferences` (`AccountTypographySubPanel`, reusing `ReaderPageCurlOverlay` for interactive `Test Flip` Specimen Preview) integrated with `My Default`, `Factory Reset`, and `500ms` debounced `public.profiles.preferences` JSONB sync (`ADR-071`, `ADR-080`).',
      ],
      Changed: [
        '**15-Key `ScholarPreferencesSnapshot`, `Rule 9` Teardown Parity & Living Docs Sync (`src/stores/useReaderStore.ts`, `src/stores/usePreferencesStore.ts`, `src/lib/preferences-sync.ts`, `src/stores/useAuthStore.ts`, `scripts/{lib/ast-parser.test.ts,generate-roadmap.js,generate-architecture-matrix.js}`, `docs/DECISIONS.md`)**: Extended `FACTORY_PREFERENCES` (`pageTransition`), `useHydratedReader`, `clearLocalUserStores({ wipeDeviceStorage: true })` local teardown (`Rule 9`), all 13 co-located test suites (`286` total suites), AST telemetry specs (`15` keys), Milestone 9 notes, architecture matrices, and `ADR-071`/`ADR-080` (`ADR-071`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.109',
    date: '2026-11-30',
    title: 'Nonce-Based Production Content-Security-Policy (`strict-dynamic`), Worker CSP Parity & Explicit Profile Fallback Projection',
    sections: {
      Security: [
        '**Per-Request Cryptographic Nonce CSP & Zero-`\'unsafe-inline\'` Production `script-src` (`next.config.ts`, `src/lib/csp.ts`, `src/proxy.ts`, `src/app/{layout,providers}.tsx`, `src/components/auth/TurnstileWidget.tsx`, `scripts/{verify-build.js,lib/sast-validators.js}`)**: Removed `\'unsafe-inline\'` from production `script-src`, added explicit `worker-src \'self\' blob:` protecting `public/sw.js` and `gutenberg.worker.ts`, introduced `src/lib/csp.ts` (`generateCspNonce`, `shouldAttachDocumentCspNonce`, `buildContentSecurityPolicy`) to stamp fresh 128-bit `\'nonce-<base64>\' \'strict-dynamic\'` CSP strictly onto HTML document routes (scrubbing spoofed `x-nonce`, leaving `/api/*`, `/covers/*`, and `/og/*` CDN-cacheable and nonce-free), propagated `x-nonce` in memory via `CspNonceContext` into `TurnstileWidget`, and upgraded `sast-validators.js` + `Pass 7` loopback probes to assert production `script-src` non-`\'unsafe-inline\'`, matching HTML `<script nonce="...">` stamping, and per-request nonce rotation (`ADR-022`, `ADR-073`).',
        '**Explicit 15-Column `public.profiles` Fallback Projection (`src/stores/useAuthStore.ts`)**: Replaced `.select(\'*\')` in `fetchProfile()`\'s post-RPC fallback with the explicit 15 allowed non-`preferences` columns so empty or transient `get_own_profile()` responses never emit PostgreSQL `42501` permission-denied logs (`ADR-022`).',
      ],
    },
  },
  {
    version: '2.9.108',
    date: '2026-11-30',
    title: 'Batch 2 Security Hardening: Profile/Habit RPC Isolation, Atomic AMR Deletion, 9-Table Quotas, Satori Card Canonicalization & Login-CSRF Interstitial',
    sections: {
      Security: [
        '**PostgreSQL Column-Locked `profiles.preferences`, Privacy-Scoped Fellowship/Habit RPCs & 9-Table Quotas (`supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/{fellowship-cloud-sync,reading-analytics}.ts`, `src/stores/{useAuthStore,useFellowshipStore}.ts`, `src/app/u/[username]/{page.tsx,profile-layout-utils.ts}`)**: Locked `profiles.preferences` via explicit 15-column `GRANT SELECT` paired with `get_own_profile()`, tightened `profiles` and `user_reading_habits` `SELECT` RLS, replaced `lookup_scholar_by_username()` with `get_fellow_profiles()` and rate-limited (`20/10m`) `invite_scholar_by_username()` masking private outbound pending `display_name`, added toggle-gated `get_public_reading_habits()`, upgraded `enforce_user_row_quota()` with `pg_advisory_xact_lock` across 9 tables (`user_accolades`, `reading_progress`, `user_book_curation`), added `enforce_profile_immutability()`, and attached 4 `NOT VALID` `CHECK` constraints (`ADR-087`).',
        '**Fresh `amr` Account Deletion, Login-CSRF `/auth/verify` Interstitial & Minimized Local Auth Profile (`src/lib/auth-recovery.ts`, `src/stores/useAuthStore.ts`, `src/app/auth/{callback/route.ts,verify/{layout,page}.tsx,confirm-deletion/page.tsx}`, `src/config/routes.ts`)**: Enforced fresh (`<= 30 min`) JWT `amr` `' + "'otp'`/`'magiclink'" + '` verification in both `delete_current_user()` and `/auth/confirm-deletion` (`isDeletionSessionAmrVerified`), refactored `deleteAccount()` to atomic RPC-first fail-closed execution, routed bare `GET /auth/callback?token_hash=...` (`307 no-store`) to a zero-inline-script `/auth/verify` confirmation form backed by same-origin CSRF-checked `POST /auth/callback`, and trimmed `bookarium-auth-profile` `localStorage` persistence via `sanitizePersistedAuthUser()` (`ADR-022`).',
        '**Satori OG Card Canonicalization, Profile Card Caching & CI `npm audit` Strictness (`src/app/og/books/[file]/route.ts`, `src/app/api/books/content/route.ts`, `src/app/api/profiles/card/route.ts`, `src/app/u/[username]/profile-layout-utils.ts`, `src/lib/reading-card-export.ts`, `scripts/{verify-build.js,lib/sast-validators.js}`)**: Redirected malformed `?s=` tokens with Edge-cached `307` (`s-maxage=86400`) canonical URLs ahead of DB/Satori I/O (preserving ADR-033 parity on `/api/profiles/card`), added isolate-cached neutral scholar PNG bytes and `createOptionalDataCache` (`300s`), clarified FNV-1a share-token wording, updated `validateRule9AuthStoreParityAst` for atomic RPC deletion, and failed `Pass 0.75` `npm audit` closed on CI timeouts (`ADR-033`).',
      ],
    },
  },
  {
    version: '2.9.107',
    date: '2026-11-30',
    title: 'Governance Zero-Downtime SQL Rollout Timing Protocol & Split Expand-and-Contract Hand-Off Rules',
    sections: {
      Changed: [
        '**Mandatory SQL Deployment Timing Classification (`AGENTS.md`, `.agents/AGENTS.md`, `docs/DECISIONS.md`)**: Updated `Rule 0`, `Rule 1`, `Rule 9`, and `Rule 10` to require declared Stage-1 schema rollout timing in plans and explicit `[RUN BEFORE PUSH]`, `[RUN AFTER PUSH]`, or `[SAFE BEFORE OR AFTER PUSH]` banners (plus separated `Step 1` / `Step 2` expand-and-contract blocks) on every live chat SQL hand-off (`ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.106',
    date: '2026-11-30',
    title: 'Full-Stack Security Hardening: Fellowship RLS/Cascade Guards, Open Redirect & Edge Scanner Fast-404, SW/Shared-Device Teardown & CI/SAST Fixes',
    sections: {
      Security: [
        '**Supabase Fellowship RLS, `pending -> completed` Guard, Atomic Cascade Trigger & OAuth Name Bounds (`supabase/schema.sql`, `src/stores/useFellowshipStore.ts`, `src/app/u/[username]/{profile-layout-utils.ts,page.tsx}`)**: Enforced `status = \'pending\'` on `reader_circles` inserts and `status = \'pending\'`, zeroed fellow progress, and accepted-circle `EXISTS` on `symposium_sessions` inserts; closed host `pending -> completed` bypasses in `enforce_fellowship_update_guard()`; added `AFTER DELETE` trigger `cascade_delete_symposium_on_circle_removal()` on `reader_circles`; bounded `handle_new_user()` display names via `LEFT(..., 120)`; escaped SQL `ILIKE` `_`/`%` wildcards via `escapePostgrestIlikePattern()`; and surfaced Supabase write errors (`ADR-087`).',
        '**Open Redirect (`CWE-601`), Edge Scanner Fast-404, Header Scrubbing, CDN `Vary` & Route Bounds (`src/lib/redirect-sanitizer.ts`, `src/proxy.ts`, `src/app/auth/callback/route.ts`, `src/lib/{rate-limiter,api-utils}.ts`, `src/app/read/[id]/{layout,page}.tsx`, `src/app/api/books/{route,translations/route}.ts`, `src/app/layout.tsx`)**: Blocked WHATWG control-char redirects (`/%09/evil.com`), added `authCallbackRateLimiter` (`30/min`) and `512`-char token caps, fast-404ed `*.php`/`/wp-*`/`/.env`/`/.git` probes in `proxy.ts` while scrubbing untrusted `x-bookarium-*` headers, validated `/read/[id]` via `/^\\d{1,8}$/` (`<= 10_000_000`), fixed `/api/books?ids=...&has_quotes=true` `Vary` cache poisoning & `cf-ipcountry` busting, preferred Edge geo headers over cookies in `RootLayout`, hardened `getClientIp()`/`isHttpsRequest()`, and sanitized `/api/books/translations` `500` errors (`ADR-022`).',
        '**Service Worker Traversal Guard, Shared-Device Teardown, CSS Escaping & CI/SAST Hardening (`public/sw.js`, `src/stores/useAuthStore.ts`, `src/components/reader/ReaderSurface.tsx`, `.github/workflows/*.yml`, `scripts/lib/sast-validators.js`, `scripts/eslint-rules/bookarium-security.js`, `scripts/verify-build.js`)**: Validated SW HTML-extracted chunks strictly to same-origin `/_next/static/` without `..`/query strings and excluded `/covers/`/`/og/` in `sanitizePrecacheUrl`; wrapped `signOut()` in `try/finally`, cleared `preferencesUpdatedAt`, and evicted `bookarium-app-shell-*` Cache Storage on sign-out/wipe; escaped `?annotationId=` with `CSS.escape()`; added `persist-credentials: false`, `npm ci --ignore-scripts`, and quoted Bash arrays across CI workflows; and closed SAST YAML `|-`/`>-`, `${{ inputs.* }}`, `IfStatement:exit`, anchored `.match()`, and non-`/api/` route blind spots (`ADR-073`).',
      ],
    },
  },
  {
    version: '2.9.105',
    date: '2026-11-29',
    title: 'Repository-Wide Documentation Accuracy, Runtime Shelf/Cookie/Translation Fixes & AST Generator Parity',
    sections: {
      Fixed: [
        '**Runtime Shelf-Cleanup, Translation Jurisdiction, Cookie Security, CSP & SAST Parity (`src/stores/useBookshelfStore.ts`, `src/hooks/queries/useBookTranslations.ts`, `src/lib/safe-storage.ts`, `next.config.ts`, `scripts/lib/sast-validators.js`, `scripts/sync-featured-quotes.js`)**: Protected custom-shelf, favorite, and in-progress offline books during `clearSavedBooks()`, aligned `useBookTranslations` with `overrideCountry`, added `resolveClientCookieSecureAttribute()` (`; Secure` on `https:`), removed unused `fonts.googleapis.com`/`fonts.gstatic.com` CSP hosts, fixed `auditSecurityDocumentationParity` (`expectedBytes`/`--list-only`), and documented quote-sync CLI flags (`ADR-036`, `ADR-073`).',
      ],
      Changed: [
        '**AST Generator Registry, Parser Docs, Quality Report & Architecture Diagram Sync (`scripts/lib/ast-parser.js`, `scripts/generate-parser-docs.js`, `scripts/generate-quality-report.js`, `scripts/generate-roadmap.js`, `scripts/generate-architecture-matrix.js`)**: Promoted `overridePurposeMap` into audited lookup maps (`17 -> 18`), consolidated `Pass 3.5` into `Pass 3` (`9` active passes) with explicit coverage threshold flags, fixed parser FIFO/function-export/`921,600`-byte/`isShortVerse` specs, and aligned timeouts (`anon: 3s`/`authenticated: 8s`), `HTTP 451` `24h` caching, and `16` architecture diagrams (`ADR-073`, `ADR-081`).',
        '**ADR Ledger Prune, Infrastructure/Pipeline Guides & Legal/Hero Copy Alignment (`docs/DECISIONS.md`, `docs/GITHUB_ACTIONS.md`, `docs/INFRASTRUCTURE.md`, `docs/PIPELINE_GUIDE.md`, `DEVELOPMENT.md`, `CONTRIBUTING.md`, `README.md`, `src/app/{privacy,copyright}/page.tsx`, `AccountDeleteModal.tsx`, `Footer.tsx`)**: Pruned superseded statements and expanded the Decommissioned Decisions Ledger, updated live timeout/routing/workflow matrices, synced `78,000+` hero/footer/SEO counts, and aligned dev override cookie, non-existent avatar removal, and `<= 1930` US copyright copy (`ADR-036`, `ADR-073`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.104',
    date: '2026-11-29',
    title: 'Catalog Sync Workflow Documentation, Edge Purge Contract & Shared rsync Error Parity',
    sections: {
      Fixed: [
        '**Workflow Input/Flag Parity, `purge-vercel-cache` `@scope` & Shared `rsync` Errors (`scripts/generate-architecture-matrix.js`, `scripts/purge-vercel-cache.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/lib/gutenberg-rsync.test.ts`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`, `docs/DECISIONS.md`)**: Replaced the phantom `catalog_mode` token in `workflowResponsibilityMap[\'catalog-sync.yml\']` with exact `workflow_dispatch` inputs (`limit`, `update_existing`, `dry_run`, Step-1 `rsync_host`, `skip_r2`, `r2_limit`), aligned Step 2 R2 flags (`--rsync-host=auto`) and `GUTENBERG_CONTACT_EMAIL` scope across `GITHUB_ACTIONS.md`/`PIPELINE_GUIDE.md`, expanded `purge-vercel-cache.js` `@scope`/`@rationale` across all 5 Edge tags (`catalog`, `quotes`, `translations`, `covers`, `book-content`), evolved `ADR-085` Item 1, and generalized missing-`rsync` errors for both pipelines (`ADR-080`, `ADR-083`, `ADR-085`).',
      ],
    },
  },
  {
    version: '2.9.103',
    date: '2026-11-29',
    title: 'rsync-Only Gutenberg Catalog Feeds, ftp.ibiblio.org-First Priority, Freshness Probing & Live Progress Visualizer',
    sections: {
      Changed: [
        '**`rsync`-Only Catalog Acquisition, `--list-only` Freshness Probing & `ftp.ibiblio.org`-First Failover (`scripts/sync-gutenberg-catalog.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/sync-r2-assets.js`, `.github/workflows/catalog-sync.yml`, `.github/workflows/r2-sync.yml`)**: Retired all HTTPS catalog downloading, HTTP `Range` resume, `aleph.pglaf.org`/`gutenberg.pglaf.org` URLs, timed-out `rsync.ibiblio.org`, and `--feed-source` in favor of unified `--rsync-host=auto|aleph|ibiblio` prioritizing fast, current `ftp.ibiblio.org` -> `aleph.gutenberg.org` across both `catalog:sync` and `r2:sync`; added ~1s `probeRsyncFeedMetadata` (`--list-only --no-motd`) freshness ranking (`rankFeedHostsByFreshness`) + exact byte-count truncation verification, `parseRsyncProgressLine` `--progress` streaming into `cli-progress.js`, and elapsed-time `< 64 KB/s` throttle failover past `45s` (`ADR-080`, `ADR-083`, `ADR-084`).',
        '**Zero-PG-HTTP Security Policy, `/copyright` Disclosure Parity, Generators & Living Governance Docs (`scripts/eslint-rules/bookarium-security.js`, `scripts/lib/sast-validators.js`, `src/app/copyright/page.tsx`, `scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Removed `isAllowedRdfFeedUrl`/`isAllowedCsvFeedUrl`/`resolveFeedMirrors` from ESLint HTTP allowlists while tightening `enforce-gutenberg-and-copyright-policy` to ban all PG/PGLAF HTTP `fetch()` calls across both `src/` and `scripts/`, aligned `/copyright` + `auditLegalDocumentationParity` (`ftp.ibiblio.org`, `aleph.gutenberg.org`, `gutenberg-epub/feeds`, `Bookarium-Gatekeeper/1.0`, rejecting PGLAF HTTPS claims), evolved co-located test suites (`141/141` pending checks passing), and synced architecture diagrams, ADRs, and governance runbooks (`ADR-083`, `ADR-084`).',
      ],
    },
  },
  {
    version: '2.9.102',
    date: '2026-11-29',
    title: 'Resilient Gutenberg Catalog Feeds (aleph.pglaf.org SAN, Single-Stream Range Resume & Shared Multi-Host rsync Fallback)',
    sections: {
      Fixed: [
        '**Catalog Sync #24 Feed TLS SAN, Single-Stream `Range` Resume & Sustained-Throttle `rsync` Failover (`scripts/sync-gutenberg-catalog.js`, `.github/workflows/catalog-sync.yml`, `scripts/lib/gutenberg-rsync.js`)**: Replaced TLS-invalid `https://aleph.gutenberg.org` failover (`DNS:aleph.pglaf.org` cert mismatch) with `aleph.pglaf.org` -> `gutenberg.pglaf.org`, raised stream idle timeouts to `90_000ms` with `5_000ms` polite single-stream HTTP `Range`/`If-Range` spool resume (retaining zero partial Supabase writes on failed CSV fetches), added sustained `< 64 KB/s` throttle failover past `45s` warmup (`auto`), and extracted `scripts/lib/gutenberg-rsync.js` so `catalog:sync` falls back sequentially across `aleph.gutenberg.org::gutenberg-epub/feeds/` -> `rsync.ibiblio.org::gutenberg-epub/feeds/` (and supports `--feed-source=rsync`) (`ADR-080`, `ADR-083`, `ADR-084`).',
      ],
      Changed: [
        '**SAST Mirror Guard, `/copyright` Disclosure, Shared `rsync` Contract Promotion & Co-Located Suites (`scripts/sync-r2-assets.js`, `scripts/eslint-rules/bookarium-security.js`, `src/app/copyright/page.tsx`, `scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Re-exported shared `rsync` helpers in `sync-r2-assets.js` (`isRsyncTransportError` also matching `code 35` daemon `timeout waiting`), promoted `scripts/lib/gutenberg-rsync.js` into `TIER_4_CONTRACTED_MODULES` (`117 -> 118`) alongside `gutenberg-rsync.test.ts` (`281 -> 282` suites), added `aleph.pglaf.org` to `enforce-gutenberg-and-copyright-policy`, aligned `/copyright` & governance docs, and extended hermetic tests (`ADR-083`, `ADR-084`).',
      ],
    },
  },
  {
    version: '2.9.101',
    date: '2026-11-29',
    title: 'Client-Side Standalone Web HTML (.html) & EPUB 3 (.epub) Exporters via fflate, Cover Embedding & Closing Bookarium Colophon',
    sections: {
      Added: [
        '**Shared XHTML Serializer, Standalone HTML5 Exporter & Lazy-Loaded EPUB 3 Container Generator (`src/lib/gutenberg/export-shared.ts`, `export-html.ts`, `export-epub.ts`, `reflow.ts`, `segmentation.ts`, `package.json`)**: Added `preserveItalicMarkers` + `splitGutenbergItalicSegments` opt-in support and a unified `CWE-116`-safe single-pass `XML_ESCAPE_MAP` serializer converting Gutenberg chapters, verse blockquotes, ASCII `<pre>` blocks, and `<hr class="scene-break" />` rules ahead of a conversion-only **About This Bookarium Edition** page with canonical `/read/<id>` link and explicit PGLAF non-affiliation disclaimer; added zero-dep `.html` (`buildBookHtmlDocument` inheriting Bookarium Day/Sepia/Dark website themes with a zero-JS pure-CSS theme pill & chunked Base64 JPEG/PNG covers) and lazy `fflate` EPUB 3 (`OEBPS/styles.css` kept theme-neutral for e-readers, `+ toc.ncx`, & Dublin Core `content.opf`) exports (`ADR-017`, `ADR-082`).',
        '**Download Hub Multi-Format Wiring & Co-Located Export Suites (`src/components/presentation/DownloadDrawer.tsx`, `DownloadDrawer.test.tsx`, `export-{shared,html,epub}.test.ts`, `BookCard.tsx`, `BookshelfSpine.tsx`, `src/app/copyright/page.tsx`)**: Generalized `DownloadDrawer` to unlock active `.html` (passing `useThemeStore` active Day/Sepia/Dark theme) and `.epub` exports alongside `.txt` (keeping `.mobi` `"Coming Soon"`), resolving cached IndexedDB `getOfflineBookCover` + bounded `3s` R2 cover artwork cleanly with zero-network offline parity and updating tooltips, `/copyright` disclosure, and ZIP round-trip unit/component tests (`ADR-082`).',
      ],
      Changed: [
        '**Tier-4 Contract Sweep (`114 -> 117`) & Parser/Architecture Sync (`scripts/lib/ast-parser.js`, `ast-parser.test.ts`, `scripts/generate-parser-docs.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `README.md`)**: Promoted `export-shared.ts`, `export-html.ts`, and `export-epub.ts` into `TIER_4_CONTRACTED_MODULES` (`38 -> 41`; `114 -> 117` protected), registered `fflate` in `purposeMap` and all three export modules in `utilityDescriptions` + parser pipeline diagrams, updated `DownloadDrawer` Diagram 2 labels, and compiled living docs (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.100',
    date: '2026-11-29',
    title: 'Tier-4 Behavioral Contract Sweep (`111 -> 114`), Roadmap & Diagram 2 Parity, and Deterministic Turnstile Tests',
    sections: {
      Changed: [
        '**Tier-4 Contract Promotion (`111 -> 114`), Roadmap & Diagram 2 Sync (`src/config/views.config.ts`, `src/lib/smart-search.ts`, `src/components/ui/Input.tsx`, `scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-roadmap.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Promoted all pending high-coupling (`score >= 15`) modules (`views.config.ts` `21`, `smart-search.ts` `20`, `Input.tsx` `18`) into `TIER_4_CONTRACTED_MODULES` (`35 -> 38`; `111 -> 114` protected) with zero-runtime `@scope`/`@invariant` JSDoc headers, updated `ast-parser.test.ts` count assertions, aligned Milestone 3 `generate-roadmap.js` card-pill wording (`#<id>` vs. modal/ledger status) and Diagram 2 search labels, and synced downstream living documentation under Box-Capacity Auto-Bump (`ADR-008`, `ADR-080`, `ADR-081`).',
      ],
      Fixed: [
        '**Deterministic `act()` Flush for Turnstile Callback Auth Tests (`src/components/auth/EmailSentView.test.tsx`, `src/components/auth/AuthModal.test.tsx`, `src/components/auth/TurnstileWidget.test.tsx`)**: Replaced all five bare `await waitFor(() => { capturedOptions... })` callback triggers with synchronous `act()` blocks (plus cleared-notice assertions before clicking `Resend Email`), preventing uncommitted React 19 state closures from racing under parallel multi-worker Vitest runs (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.99',
    date: '2026-11-28',
    title: 'Exact `#ID` Search Across Discovery & Collections, Typewriter Search Placeholders, Click-to-Copy Card `#ID` Pills & Reader-Friendly Footer',
    sections: {
      Added: [
        '**Unified `#ID` Book Lookup Across Catalog, Offline Library & Personal Collections (`src/lib/smart-search.ts`, `src/lib/catalog/query-parser.ts`, `src/hooks/useCatalogFilters.ts`, `src/hooks/useOfflineCatalogFallback.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/lib/notebook-sorting.ts`, `src/components/account/HighlightBioPickerModal.tsx`)**: Added pure `#ID` parsing (`parseBookIdSearchQuery`, `resolvePureBookIdSet` capped at `MAX_ID_SEARCH_BATCH = 100`) supporting single, 1-digit (`#7`), and comma/space-separated `#ID` queries without disturbing unprefixed numeric searches (`1984`) or partial-ID collisions (`#134` vs `#1342`); Catalog requests route to Primary Key `?ids=` (`books_pkey`) in `useCatalogFilters` and `parseCatalogQuery`, while Offline Catalog, Bookshelf, Favorites, Bookmarks, Notebook, and Highlight Bio Picker match exact IDs locally (`ADR-008`).',
        '**Reusable `TypewriterInput` / `TypewriterPlaceholder` Primitive & Non-Overlapping Clearance (`src/components/ui/TypewriterPlaceholder.tsx`, `src/config/views.config.ts`, `Input.tsx`, `HeroSearch.tsx`, `CollectionToolbar.tsx`, `CollectionFloatingSearch.tsx`, `BookmarksView.tsx`, `NotebookView.tsx`, `ReaderSearchDrawer.tsx`, `ReaderTocDrawer.tsx`)**: Replaced static multi-field placeholders across all search bars with one reusable cycling typewriter component (type → pause → backspace → next keyword through `#ID`) using responsive `< 640px` `compactPrefix` presets, `relative isolate` + `z-10` stacking isolation, bare `<input>` passthrough on non-search `<Input>` fields, `useReducedMotion()` static fallbacks, and widened `HeroSearch` right clearance (`pr-28 sm:pr-32` / `pr-36 sm:pr-40`) preventing button overlap (`ADR-008`, `ADR-080`).',
      ],
      Changed: [
        '**Click-to-Copy `BookCard` `#<id>` Pills, Reader-Friendly `Footer` Copy & `README.md` Fence Repair (`src/components/presentation/BookCard.tsx`, `src/components/presentation/Footer.tsx`, `README.md`)**: Replaced default `CC0 / Free` and reading-status labels on `BookCard` with a compact `#<id>` clipboard copy button powered by `useCopyFeedback` (`COPY_FEEDBACK_DURATION_MS`, preserving `Protected`/`Not Downloaded` priority overrides and isolating interactive rating/reads modal clicks), softened `Footer` description copy for everyday readers, and removed an unclosed stray triple-backtick fence in `README.md` (`ADR-008`).',
        '**Non-Breaking Component Unification: `CopyBookLinkBlock`, `OfflineUnavailableNotice`, Compact Search `<Input>` & `BookGrid` Pagination (`src/components/ui/CursorTooltip.tsx`, `src/components/presentation/OfflineUnavailableNotice.tsx`, `src/components/presentation/CopyrightNoticeBanner.tsx`, `src/components/ui/Input.tsx`, `CollectionToolbar.tsx`, `ReaderSearchDrawer.tsx`, `ReaderTocDrawer.tsx`, `BookGrid.tsx`)**: Consolidated `[data-copy-book-id]` click/keyboard wrappers across 10 book metadata surfaces via `CopyBookLinkBlock`, introduced `OfflineUnavailableNotice` (`compact`/`dense`/`badge`) paired with `CopyrightNoticeBanner` `dense` hover cards, isolated `Input` typewriter overlay styling (`variant="search"`, `extractSafeOverlayTypography`, `containerTestId`, `showClear`, `rightAdornment`) across reader drawers and collection toolbars, and deduplicated `CatalogPaginationBar` in `BookGrid` (`ADR-079`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.98',
    date: '2026-11-28',
    title: 'Zero-HTTPS Project Gutenberg Compliance Hardening, Strict rsync & R2-Only Quotes, and Complete Volume License Colophon Parity',
    sections: {
      Changed: [
        '**Zero Bulk PG HTTP Scraping Across `r2:sync`, `quotes:sync`, Workflows & AST Security Rules (`scripts/sync-r2-assets.js`, `scripts/sync-featured-quotes.js`, `scripts/sync-gutenberg-catalog.js`, `.github/workflows/r2-sync.yml`, `.github/workflows/catalog-sync.yml`, `.github/workflows/quotes-sync.yml`, `scripts/eslint-rules/bookarium-security.js`, `scripts/lib/sast-validators.js`, `src/config/api-endpoints.ts`)**: Retired all bulk HTTPS mirror fallback modes (`--source=https`, `--source=mirrors`, `--mirror=`, `--delay-range=`, `gutenberg.readingroo.ms` feed/asset scraping, and unused `GUTENBERG_*_BASE_URL` constants); enforced native/WSL `rsync` (`aleph.gutenberg.org` ↔ `rsync.ibiblio.org`) for R2 asset syncs, Cloudflare R2-only reads (`books/<id>.txt.gz`) for quote extraction, strict `gutenberg.pglaf.org` / `aleph.gutenberg.org` weekly CSV/RDF feeds, AST bans on PG/mirror `fetch()` across both `src/` and `scripts/`, and SAST `/copyright` disclosure parity checks (`ADR-083`, `ADR-084`, `ADR-073`).',
        '**Complete Volume Header License Colophon Preservation & Copyright Manifest Alignment (`src/lib/gutenberg/segmentation.ts`, `src/app/copyright/page.tsx`, `src/lib/gutenberg/segmentation.test.ts`, `src/app/copyright/page.test.tsx`)**: Preserved Gutenberg header license/trademark notices (`preBody` including Section `1.E.1`) inside `sections[1]` (`Colophon & License`) whenever `Complete Volume` fallback segmentation activates without shifting `sections[0]` offsets for existing bookmarks or highlights, and updated `/copyright` Section 3 to reflect strict `rsync` bulk asset transfers, weekly `pglaf`/`aleph` catalog feeds, and private R2-only quote extraction (`ADR-084`, `ADR-073`).',
      ],
    },
  },
  {
    version: '2.9.97',
    date: '2026-11-28',
    title: 'Project Gutenberg Non-Affiliation Disclosure, PGLAF Anti-Endorsement Framing & SAST Parity',
    sections: {
      Changed: [
        '**Explicit Project Gutenberg (PGLAF) Non-Affiliation Disclosure & Neutral Archive Framing (`src/app/copyright/page.tsx`, `src/app/privacy/page.tsx`, `src/components/presentation/Footer.tsx`)**: Clarified in Section 3 of `/copyright` and Col 4 of the site-wide `Footer` that Bookarium is an independent open-source reader not officially affiliated with, sponsored by, or endorsed by Project Gutenberg or the Project Gutenberg Literary Archive Foundation (PGLAF), and renamed Section 6 (`/copyright`) to **Upstream Open Cultural Archives** and Section 7 (`/privacy`) to **Infrastructure Providers & Open Archives** (`ADR-044`).',
        '**Pass 5 Anti-Endorsement Legal Parity Enforcement & Co-Located Tests (`scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `src/app/copyright/page.test.tsx`, `src/app/privacy/page.test.tsx`, `src/components/presentation/Footer.test.tsx`, `docs/DECISIONS.md`)**: Extended `auditLegalDocumentationParity` to fail closed if `/copyright` drops explicit PGLAF non-affiliation tokens (`Project Gutenberg Literary Archive Foundation`, `not officially affiliated`) or if `/copyright` or `/privacy` reintroduce implied-partnership headings (`Open Cultural Preservation Partners`, `Infrastructure Partners`), with matching UI and adversarial SAST tests (`ADR-073`).',
      ],
    },
  },
  {
    version: '2.9.96',
    date: '2026-11-28',
    title: 'Global Reduced-Motion Enforcement, Exit-Safe Modal Springs & Tier-Gated Choreography',
    sections: {
      Changed: [
        '**Global `MotionConfig` Accessibility, Wax-Seal Spring Celebrations & Exit-Animated `AuthModal` (`src/app/providers.tsx`, `src/components/accolades/AccoladeCelebrationModal.tsx`, `src/components/auth/AuthModal.tsx`)**: Wrapped the root client tree in `<MotionConfig reducedMotion="user">` and latched `hasOpenedAuthModal` in `Providers` so dynamic `AuthModal` stays unloaded until opened while playing `AnimatePresence` exits and resetting transient inputs via `onExitComplete` and reopen guards; upgraded `AccoladeCelebrationModal` with `motionTokens.spring.snappy` modal enter/exit and bouncy wax-seal medallion choreography (`ADR-080`).',
        '**`AnimatePresence` Overlay Exits & Tier-Gated Compendium Staggers (`AccountBottomDock.tsx`, `Navbar.tsx`, `QuickColorSwatchPopover.tsx`, `ReaderSubHeaderRibbon.tsx`, `ReaderSpeechBar.tsx`, `ReaderFloatingToolsPod.tsx`, `ReaderFooter.test.tsx`, `ReaderSurface.tsx`, `BookCard.tsx`, `MotionReveal.tsx`, `StaggerGroup.tsx`, `AccountAccoladesCard.tsx`)**: Replaced one-way `animate-in` popovers, menus, ribbons, speed controls, floating tools shell (with aligned `ReaderFooter.test.tsx` shell assertions), font-zoom HUD, and card topic popovers with smooth `AnimatePresence` enter/exit springs while isolating `-translate-x-1/2` centering wrappers, and activated `usePerformanceTier().allowHeavyMotion` + `useHasMounted()`-gated `StaggerGroup`/`MotionReveal` cascades (`ADR-080`).',
        '**High-Coupling `Tier-4` Contract Sweep (`105 -> 111`) & Matrix Generator / Contributor Docs Parity (`motion-config.ts`, `Navbar.tsx`, `ConfirmActionModal.tsx`, `Select.tsx`, `annotation-tokens.ts`, `accolades.types.ts`, `scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `.agents/AGENTS.md`, `CONTRIBUTING.md`)**: Promoted all remaining `score >= 15` modules into `TIER_4_CONTRACTED_MODULES` with pure JSDoc contracts, separated `overridePurposeMap` from `purposeMap` so `eslint` devDependencies display accurately, synced Diagrams `2` & `16` plus `Providers` / Next.js 16 bundler prose (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.95',
    date: '2026-11-28',
    title: 'PowerShell Structured Commit Template & Full-Repository Living Documentation Alignment',
    sections: {
      Changed: [
        '**PowerShell Structured Commit Template & PR Guidance (`AGENTS.md`, `.agents/AGENTS.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`)**: Aligned Bookarium\'s commit conventions with Windows PowerShell single-quoted here-string execution (`@\' ... \'@ | git commit -F -`) and POSIX heredocs (`git commit -F - <<\'EOF\'`), standardizing standalone `[PHASE]`, `[WHY]`, `[WHAT]` domain-grouped sub-bullets, and `[VERIFICATION]` sections across contributor guides and PR templates (`ADR-079`).',
        '**Full-Repository Living Documentation, Mermaid Diagram & Storage Key Parity (`scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `docs/DECISIONS.md`, `README.md`, `.github/assets/README.md`)**: Pruned retired `public.books.content` edges from Architecture Diagrams `1` & `6`, corrected `EdgeCatalog` (`9-Col Catalog`) and Fellowship trigger labels in Diagrams `13` & `15`, aligned `useHabitsStore` (`bookarium-habits-storage`, `activeDates[]`), `usePreferencesStore` / `useThemeStore` (`bookarium-navigation-preferences`, `bookarium-theme-preference`, `stickyScrollEnabled: true`), and `useFellowshipStore` rows in the Client Storage Matrix, updated `Rules 0–10`, Milestone 9 `14-key` counts, and `ADR-087` out-of-scope summaries, added in-place retirement notes across historical ADRs, and clarified `README.md` filter/status copy (`ADR-079`, `ADR-087`).',
        '**Top-16 High-Coupling Contract Promotion, Layer Classification & AST Parity Audit (`scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `16` `src/` modules, `usePreferencesStore.ts`)**: Fixed `classifyContractLayer` to match all App Router HTTP handlers and extended `canonicalizeInternalApiRoute`, `extractCrossBoundaryCouplingCatalog`, and `extractRouteCacheDirectives` across `/api/profiles/card`, `/covers/[file]`, `/og/books/[file]`, SSR geo cookies, and passage/quote storage wrappers; promoted the top 16 high-coupling pending modules (`score >= 15`; `89 -> 105` protected) into `TIER_3`/`TIER_4` contracts; repaired `layerDefs`, Diagram `3`/`9`/`12`/`13`, rate/cache tables, and 8-store teardown terminology across generator/store specs; and expanded `ast-parser.test.ts` coverage (`ADR-079`, `ADR-081`, `ADR-087`).',
      ],
      Fixed: [
        '**Bookshelf & Favorites Warm-Sync Title Preservation, Self-Healing & Cross-Store Lookup (`src/lib/book-metadata.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/lib/reader-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `src/stores/useReaderStore.ts`, `src/hooks/useCollectionAutoHeal.ts`, `src/hooks/usePersonalCollectionsController.ts`, `src/hooks/reader/useContinueReadingLedger.ts`)**: Fixed the `v2.9.94` warm-sync regression where lean `bookshelf_items`/`user_favorites` rows overwrote authentic local titles with synthesized `"Volume #<id>"` stubs in `reconstructCloudBook`/`mergeCloudBookWithLocal`; expanded `isPlaceholderTitle()` to match `"Volume #<id>"`, enabled placeholder-title self-healing in `enrichSavedBooks`, `syncFavoriteBooks`, and `useCollectionAutoHeal`, hardened Favorites and Continue Reading pool-merge precedence against placeholder regressions, and added cycle-free in-memory cross-store lookup (`registerLocalBookPoolResolver`/`resolveLocalCachedBook`) ahead of `fetchCatalogBooksByIds` in `useReaderStore` (`ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.94',
    date: '2026-11-28',
    title: 'Book Metadata Single Source of Truth, Natural Composite Primary Keys & Native DATE[] Active Dates',
    sections: {
      Changed: [
        '**Book Metadata Single Source of Truth Across User Tables (`supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/catalog/supabase-provider.ts`, `src/lib/adapters/book.adapter.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `src/lib/reader-cloud-sync.ts`, `src/stores/useReaderStore.ts`, `src/app/u/[username]/page.tsx`, `src/app/privacy/page.tsx`)**: Retired `9` duplicated `book_title`, `book_authors`, and `cover_url` snapshot columns across `public.bookshelf_items`, `public.user_favorites`, and `public.reading_progress` (dropping the `3` obsolete snapshot `CHECK` constraints in `schema.sql` & `verify-build.js`), added chunked `O(log N)` primary-key batch hydration (`fetchCatalogBooksByIds`) for cold devices and `/u/[username]` public shelves with offline/withdrawn-ID fallbacks (`Volume #<id>` and no `ON DELETE CASCADE`), eliminated redundant cloud metadata-healing writes from `enrichSavedBooks` and `enrichReadingPositions`, added persisted offline outbox & `cloudBookshelfItems` sanitization (`sanitizeBookshelfOutboxAction`), and updated `/privacy` Section 4 disclosures (`ADR-087`).',
        '**Natural Composite Primary Keys & Native `DATE[]` Reading Habits (`supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useHabitsStore.ts`, `scripts/generate-architecture-matrix.js`, `README.md`, `docs/DECISIONS.md`)**: Dropped `4` redundant surrogate `id UUID` columns and duplicate `UNIQUE` B-Tree indexes across `public.bookshelf_items` (`PRIMARY KEY (bookshelf_id, book_id)`), `public.reading_progress` (`PRIMARY KEY (user_id, book_id)`), `public.user_book_curation` (`PRIMARY KEY (user_id, book_id)`), and `public.user_reading_habits` (`PRIMARY KEY (user_id)`), simplified `public.enforce_user_row_quota()` and tombstoned shelf deletes to composite `(bookshelf_id, book_id)` keys, and migrated `public.user_reading_habits.active_dates` from `JSONB` string arrays to native `DATE[]` with `COALESCE(array_length(active_dates, 1), 0) <= 5000` and strict client `YYYY-MM-DD` validation (`filterValidIsoDates`) (`ADR-073`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.93',
    date: '2026-11-28',
    title: 'PostgreSQL Index/RLS Scalability Hardening, Fellowship Identity Normalization & Full-Stack Scalability Governance',
    sections: {
      Changed: [
        '**PostgreSQL RLS, Index-Alignment & Undirected Uniqueness Hardening (`supabase/schema.sql`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Added the missing owner-scoped `UPDATE` RLS policy on `public.user_favorites` so cross-device `.upsert()` retries never hit `42501`, aligned `public.lookup_scholar_by_username()` with `lower(trim(p.username))` on `unique_profile_username_lower` while dropping the redundant case-sensitive `profiles_username_key` constraint, added `idx_user_annotations_book_user (book_id, user_id)` to prevent full-table scans on Symposium marginalia queries at scale, and added safe deduplication + undirected functional unique indexes (`unique_reader_circles_pair`, `unique_symposium_sessions_pair`; `16 -> 19` explicit indexes) blocking concurrent symmetric invite duplicates (`ADR-073`, `ADR-087`).',
        '**Fellowship Identity Normalization & Full-Stack Scalability Governance (`supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/fellowship-cloud-sync.ts`, `src/stores/useFellowshipStore.ts`, `scripts/generate-roadmap.js`, `README.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Retired `8` duplicated `*_username`/`*_display_name` columns from `public.reader_circles` and `public.symposium_sessions` along with the 4-`UPDATE` `public.handle_profile_identity_sync()` cascade trigger, simplified `enforce_fellowship_update_guard()`, narrowed `Database["public"]["Tables"]` 1:1 with PostgreSQL while preserving hydrated client view-models (`hydrateReaderCircleRow`, `hydrateSymposiumSessionRow`) backed by authoritative batched `public.profiles` lookups (including cold-device self hydration and offline fallbacks), and codified a **Full-Stack Scalability & Growth Architecture Standard** across `AGENTS.md` and `.agents/AGENTS.md` (`ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.92',
    date: '2026-11-28',
    title: 'Non-Breaking PostgreSQL Storage, Index & Query Hygiene (`books.content`/`media_type`, Duplicate Index & `profiles` Consolidation)',
    sections: {
      Changed: [
        '**PostgreSQL Index Pruning, Partial Era Indexes & Compacted `search_vector` (`supabase/schema.sql`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Dropped `4` redundant B-Tree indexes (`idx_book_translations_work_lang`, `idx_user_book_curation_user_book`, `idx_reader_circles_requester`, `idx_symposium_sessions_book`, reducing explicit indexes from `20` to `16` with full `PK`/`UNIQUE` leading-column coverage), upgraded `idx_books_author_death_year` and `idx_books_author_birth_year` to partial B-Tree indexes (`WHERE ... IS NOT NULL`), and updated `public.books_search_vector_trigger()` to preserve exact phrase positions on `title` while stripping unneeded positions from `subjects` and `bookshelves` via `pg_catalog.strip(...)` (`ADR-073`, `ADR-087`).',
        '**Zero-Downtime Retirement of `books.content`, `books.media_type`, `book_translations` Unused Metadata & `profiles.{preferred_theme, font_size}` (`src/app/api/books/content/route.ts`, `metadata-cache.ts`, `src/lib/catalog/supabase-provider.ts`, `src/lib/preferences-sync.ts`, `src/stores/useAuthStore.ts`, `src/app/privacy/page.tsx`, `src/types/database.types.ts`, `supabase/seed_*.sql`, `scripts/ingest-*.js`, `scripts/sync-*.js`)**: Eliminated the redundant cold-read `SELECT content FROM public.books` probe ahead of Cloudflare R2, shrank `CATALOG_METADATA_COLUMNS` from `10 -> 9` columns (synthesizing `media_type: "Text"`), trimmed `book_translations` to `(work_id, book_id, language, is_original)`, consolidated `profiles` writes onto unified `preferences` JSONB with idempotent SQL backfill and offline `pendingProfileUpdates` sanitization (`sanitizeProfileUpdatePayload`), and stripped retired fields in `deduplicateBatchById()` for backwards-compatible `catalog-cache` diffs (`ADR-084`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.91',
    date: '2026-11-28',
    title: 'Exhaustive Account Data Inventory & Private vs. Public Sanctuary Disclosures (/privacy)',
    sections: {
      Changed: [
        '**Transparent Account-Creation Data Inventory & Private vs. Public Profile Guide (`src/app/privacy/page.tsx`, `src/app/privacy/page.test.tsx`, `docs/DECISIONS.md`, `scripts/generate-architecture-matrix.js`)**: Expanded `/privacy` Section 4 to itemize sign-up provisioning data (`Full Name` / `display_name`, default `General` bookshelf, initial preferences, `is_public = false` default, bibliographic fields, timestamps, and shared Symposium annotation visibility under RLS) alongside a dedicated Private Sanctuary (default at sign-up) vs. opt-in Public Scholar Profile guide documenting `/account` (`Scholar Profile` -> `Edit` -> `Enable Public Scholar Profile`) and per-shelf `/bookshelf` visibility controls (`ADR-033`, `ADR-044`).',
      ],
    },
  },
  {
    version: '2.9.90',
    date: '2026-11-27',
    title: 'Reading Progress Title & Author Preservation, Offline Metadata Fallback & Zero-Extra-Query Cloud Backfill',
    sections: {
      Fixed: [
        '**Reading Progress Title & Author Preservation and Zero-Waste Healing (`src/lib/reader-cloud-sync.ts`, `src/lib/book-metadata.ts`, `src/stores/useReaderStore.ts`, `src/stores/useBookshelfStore.ts`, `src/components/reader/BookReaderClient.tsx`, `src/hooks/reader/useReaderSession.ts`, `src/hooks/reader/useReaderExitBookmark.ts`, `src/hooks/reader/useReaderHabitTelemetry.ts`, `src/hooks/useCollectionAutoHeal.ts`, `src/hooks/reader/useContinueReadingLedger.ts`)**: Eliminated empty/placeholder `book_title` and `book_authors` writes in `public.reading_progress` via cycle-safe shared metadata helpers (`extractBookPositionMetadata`, `hasAuthenticPositionTitle`, `hasAuthenticPositionAuthors`), placeholder-title replacement in `saveReadingPosition`/`enrichReadingPositions`, `shouldHealRemoteMetadata` backfill in `syncWithCloud`, local shelf + conditional IndexedDB `getOfflineBookRecord` resolution forwarded from `BookReaderClient` into session/exit hooks, un-gated telemetry enrichment, and zero-network local auto-heal fast-path (`ADR-070`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.89',
    date: '2026-11-27',
    title: 'Anti-Drift Legal Governance, Hardened Rule 9 AST Parity & Dynamic Pass 5 Verification',
    sections: {
      Added: [
        '**4-Layer Anti-Drift Governance, Hardened Rule 9 AST Parity & Dynamic `Pass 5` Legal Verification (`AGENTS.md`, `.agents/AGENTS.md`, `scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `scripts/verify-build.js`, `src/app/copyright/page.tsx`)**: Added a Legal, Privacy & Erasure Disclosure Parity row to Rule 1 and expanded Rule 9 to 4 layers across `AGENTS.md` and `.agents/AGENTS.md`; upgraded `validateRule9AuthStoreParityAst` (`Pass 0.75` Pillar 6) to verify fail-closed `delete_current_user()` response inspection, device cache cleanups (`clearAllOfflineBooks`, `clearCachedBookPassages`, `clearCachedQuotePool`), and device-local guest `clearGuestDeviceData()` delegation; exported `auditLegalDocumentationParity` in `Pass 5` enforcing live `public/sw.js` `CACHE_NAME`, `MAX_CACHED_COVERS`, `COVER_CACHE_TTL_MS` (correcting `/copyright` `cover_cache` TTL from `14-day` to `30-day`), CDN `s-maxage` values, cookies, sync script identifiers, `AccountDeleteModal` warnings, and retirement of legacy stale claims (`ADR-044`, `ADR-072`, `ADR-073`).',
      ],
      Changed: [
        '**Contract JSDoc & Generator Matrix Parity Sync (`src/stores/useAuthStore.ts`, `src/lib/redirect-sanitizer.ts`, `src/hooks/queries/useBooks.ts`, `scripts/generate-architecture-matrix.js`, `scripts/generate-quality-report.js`)**: Aligned protected `@scope`/`@invariant`/`@adr` contracts across `useAuthStore.ts` (4-layer Rule 9 parity across `8` user/preference Zustand stores), `redirect-sanitizer.ts` (`isConfirmDeletionRedirectPath`), and `useBooks.ts` (`clearCachedQuotePool`), and updated the Client Storage Matrix header, `hookRoles.useBooks`, and Pass 5 report summary (`ADR-072`, `ADR-073`).',
      ],
    },
  },
  {
    version: '2.9.88',
    date: '2026-11-27',
    title: 'Privacy & Data Architecture Alignment, Complete Cookie Inventory & Edge Telemetry Clarity',
    sections: {
      Changed: [
        '**Accurate `/privacy` Disclosure, Exact Cookie TTLs, Full Sync Inventory & Footer Consistency (`src/app/privacy/page.tsx`, `src/components/presentation/Footer.tsx`, `docs/DECISIONS.md`, `scripts/generate-architecture-matrix.js`)**: Realigned `/privacy` across all sections to disclose cookie-free Vercel Web Analytics & Speed Insights (`24h` ephemeral IP/UA hashes), GDPR Art. 6(1)(f) Vercel WAF/firewall IP protection & country header resolution, self-hosted `next/font/google` typography, optional Google OAuth, all first-party exempt cookies (`bookarium-geo-country` corrected to `7 days`, `bookarium-theme-preference`, `bookarium-auth-hint`, `bookarium-client-ip-sync`, and `sb-*-auth-token*`), automatic `300`-cover IndexedDB `cover_cache` + Service Worker storage, all 11 synced PostgreSQL user data categories (including ratings, annotations, habits, accolades, public profiles, and circles/symposiums), conditional `LEGAL_CONTACT_FORM` GDPR inquiry link, `November 2026` revision date, and `"zero ad tracking"` footer copy (`ADR-015`, `ADR-044`).',
        '**Fail-Closed Account Deletion, Cross-Device PKCE Deletion Notice & Guest `/account` Local Wipe (`src/stores/useAuthStore.ts`, `src/app/auth/callback/route.ts`, `src/lib/redirect-sanitizer.ts`, `src/app/providers.tsx`, `src/hooks/queries/useBooks.ts`, `src/components/account/AccountDeleteModal.tsx`, `src/app/account/page.tsx`, `src/app/privacy/page.tsx`)**: Hardened `deleteAccount()` and `requestAccountDeletion()` to inspect `{ error }` responses from `delete_current_user()` and all 11 fallback table deletes fail-closed, guard offline requests, wrap post-cascade global `signOut` best-effort, and also purge `bookarium-extracted-passages-v1` + `bookarium-quote-enriched-books-v1` (`clearCachedQuotePool`); routed cross-device PKCE deletion links via `isConfirmDeletionRedirectPath` to `/?auth_notice=deletion_cross_device`; added one-click `Clear All Local Data` (`clearGuestDeviceData`) on `/account` for online/offline guests; and itemized erased data categories across `AccountDeleteModal` and `/privacy` Section 5 (`ADR-044`, `ADR-072`).',
        '**Technical & Legal `/copyright` Parity Alignment (`src/app/copyright/page.tsx`, `src/app/copyright/page.test.tsx`, `docs/DECISIONS.md`, `scripts/generate-architecture-matrix.js`)**: Realigned `/copyright` across Sections 2–6 to include US territories (`PR, VI, GU, AS, MP`) and Côte d\'Ivoire (`CI`), replace hardcoded `2026` wording with the sliding `Life+100` anniversary formula, note conservative `Life+70` fallback, `ES` `Life+80`, and regional `70/80/100`-year translator terms, document multi-host `rsync` (`aleph.gutenberg.org` ↔ `rsync.ibiblio.org`), official HTTP mirrors, and CLI agents (`Bookarium-Catalog-Sync/1.0`, `Bookarium-R2-Sync/1.0`, `PUBLIC_USER_AGENT`), distinguish human-initiated `offline_books` downloads from automatic `300`-cover `cover_cache` & Service Worker storage (`86400s`/`2592000s` CDN TTLs), cover `/og/books/[file]` `HTTP 451` gating, clarify `bookarium-geo-country` (`Max-Age=7 days`) + `/privacy` Edge WAF logging, remove the unintegrated `Standard Ebooks` card (`78,000+` ebooks, Project Gutenberg & Wikidata), and update to `November 2026` (`ADR-044`).',
      ],
    },
  },
  {
    version: '2.9.87',
    date: '2026-11-27',
    title: 'Phase-1 Technical SEO Engine, Clean Crawler Asset Gateways & 5,000-Book Dynamic Sitemap',
    sections: {
      Added: [
        '**Crawler-Accessible `/covers/[file]` & `/og/books/[file]` Image Routes + Shared R2 Asset Module (`src/app/covers/[file]/route.ts`, `src/app/og/books/[file]/route.ts`, `src/app/api/books/content/asset-renders.ts`, `src/lib/r2-client.ts`, `src/config/routes.ts`, `public/sw.js`)**: Extracted R2 JPEG cover streaming and stateless `1200×630` `next/og` book card rendering into `asset-renders.ts` with `30d` CDN cover caching (`CONTENT_COVER_CACHE_CONTROL`, `Vercel-Cache-Tag: covers`), exported SigV4 `signR2HeadRequest` / `headR2CoverExists` probes, exposed `/covers/<id>.jpg` (`guardContentAssetRequest` hotlink isolation + `bookCoverRateLimiter`) and `/og/books/<id>.png` (`enforceBookAssetJurisdictionGate` + `bookCardRateLimiter`) outside `/api/*` for crawler indexing, excluded `/covers/` and `/og/` from `public/sw.js`, and added both prefixes to `src/app/robots.ts` (`ADR-016`, `ADR-082`).',
        '**Cross-Isolate `unstable_cache` Metadata/Sitemap Layer, 5,000-Book Dynamic Sitemap & Milestone 10 SEO Tracking (`src/lib/server-data-cache.ts`, `src/app/sitemap.ts`, `scripts/generate-roadmap.js`, `ROADMAP.md`)**: Added `createOptionalDataCache` (`unstable_cache` with fail-open Vitest/missing-`incrementalCache` fallback that never caches upstream errors), upgraded `src/app/sitemap.ts` (`revalidate = 86400`, `SITEMAP_TOP_BOOKS_LIMIT = 5000`) to paginate the top `5,000` `copyright = false` volumes (`download_count DESC`) behind a 24h Data Cache with deduplicated `priority: 0.9` featured classics and zero-DB fallback behavior, and tracked shipped Phase-1 (`v2.9.87`) alongside post-GSC Phase-2 `78k+` sharded sitemap scaling under active Milestone 10 (`v2.9.x`) (`ADR-016`, `ADR-080`).',
      ],
      Changed: [
        '**SSR `/read/[id]` Book Entry, True HTTP 404/Noindex Gating, Enriched Schema.org JSON-LD & SEO Diagram 16 (`src/app/read/[id]/page.tsx`, `src/components/reader/BookReaderClient.tsx`, `src/app/read/[id]/layout.tsx`, `src/app/read/[id]/reader-layout-utils.ts`, `src/app/layout.tsx`, `src/app/copyright/page.tsx`, `src/lib/book-metadata.ts`, `src/components/reader/ReaderLoadingView.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/hooks/reader/useReaderHabitTelemetry.ts`, `scripts/generate-architecture-matrix.js`)**: Split `/read/[id]/page.tsx` into an `async` Server Component calling `notFound()` on invalid/missing IDs and hydrating `<BookReaderClient />`, rendered SSR excerpts in `ReaderLoadingView` (`<h2>`), standardized tab titles via `formatReaderDocumentTitle`, added `158`-char SERP descriptions, US `noindex`, R2 `HEAD` cover gating, and `Schema.org Book` (`ReadAction`, `ImageObject`), removed dead `www.gutenberg.org` preconnect hints from `src/app/layout.tsx`, updated `copyright/page.tsx` `s-maxage=2592000` copy, and added SEO Diagram 16 + policy matrix (`ADR-016`, `ADR-080`, `ADR-082`).',
      ],
    },
  },
  {
    version: '2.9.86',
    date: '2026-11-27',
    title: 'Unified Same-Origin R2 Cover Routing, Pre-Query MIME Filter Guard & public.books.formats Retirement',
    sections: {
      Changed: [
        '**Unified R2 Cover & Format Derivation (`src/lib/utils.ts`, `src/hooks/useOfflineCoverImage.ts`, `src/lib/adapters/book.adapter.ts`, `src/app/read/[id]/layout.tsx`, `src/app/read/[id]/reader-layout-utils.ts`, `src/lib/book-metadata.ts`, `src/lib/catalog/curated-fallback.ts`, `src/lib/offline-storage.ts`, `src/hooks/reader/`, `src/lib/bookshelf-cloud-sync.ts`, `src/lib/reader-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `src/stores/useReaderStore.ts`, `docs/DECISIONS.md`)**: Extended `resolveBookCoverUrl()` (`utils.ts`) so empty, `null`, Gutenberg, and mirror cover inputs all map deterministically to `/api/books/content?id=<bookId>&type=cover` for `bookId > 0` (fixing post-`ADR-087` `cover_url: null` renders in `BookmarkCard`), exported `buildR2CoverUrl`, `buildR2TextUrl`, `buildR2BookFormats`, `sanitizeCatalogBookCover`, and `allowInternalContentPath`, removed all redundant runtime Project Gutenberg format/cover builders, healed legacy local Gutenberg cover snapshots across `onRehydrateStorage` and `enrichSavedBooks()`/`enrichReadingPositions()`, and kept `DownloadDrawer` `"Coming Soon"` UI slots unchanged (`ADR-082`, `ADR-087`).',
        '**`public.books.formats` Retirement & Pre-Query R2 MIME Short-Circuit (`supabase/schema.sql`, `src/types/database.types.ts`, `supabase/seed_books.sql`, `src/lib/catalog/supabase-provider.ts`, `scripts/sync-gutenberg-catalog.js`, `scripts/ingest-catalog.js`, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`)**: Retired the redundant `public.books.formats` column (`11 -> 10` columns in `CATALOG_METADATA_COLUMNS`, with idempotent `DROP COLUMN IF EXISTS formats` and legacy Gutenberg `cover_url = NULL` cleanup across user tables), stripped deprecated `buildStandardFormats`/`formatFormatsJson` ingestion code, derived uniform R2 formats in JavaScript via `buildR2BookFormats()`, and added `isSupportedR2MimeTypeFilter()` pre-query short-circuiting so unsupported `?mime_type=` requests return empty before querying Supabase (`ADR-080`, `ADR-087`).',
        '**Environment-Aware Vitest Concurrency & 96.0% Statement Coverage Hardening (`vitest.config.mts`, `src/lib/reader-annotator.test.ts`, `src/lib/reader-bookmark-geometry.test.ts`, `src/lib/offline-storage.test.ts`, `src/lib/scroll-utils.test.ts`, `src/lib/r2-client.test.ts`, `src/lib/gutenberg/passages.test.ts`, `src/components/ui/CursorTooltip.test.tsx`, `src/components/presentation/DownloadDrawer.test.tsx`, `src/components/presentation/CollectionSortDropdown.test.tsx`, `src/app/read/[id]/reader-layout-utils.test.ts`, `src/app/api/books/route.test.ts`)**: Replaced fixed `maxWorkers: 4` with `process.env.CI ? 4 : Math.min(8, Math.max(1, os.availableParallelism()))` so GitHub Actions stays bounded at 4 workers while local runs utilize up to 8 workers, and expanded authentic behavioral test coverage across 11 suites (`2,830` total tests), raising V8 coverage to `97.4%` lines, `96.0%` statements, `95.01%` functions, and `88.32%` branches (`ADR-080`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.85',
    date: '2026-11-26',
    title: 'Interactive Crop-Handle Highlight Selection Adjustment (+ Word/Row Snap & + Sentence/+ Paragraph)',
    sections: {
      Added: [
        '**Crop-Style Highlight Boundary Resizing, Single-Row Toolbar & Tooltip Layering (`src/components/reader/ReaderHighlightAdjustOverlay.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/components/ui/CursorTooltip.tsx`, `src/lib/reader-annotator.ts`, `src/lib/reader-bookmark-geometry.ts`, `src/hooks/reader/useReaderAnnotationActions.ts`, `src/stores/useAnnotationStore.ts`, `src/app/read/[id]/page.tsx`, `docs/DECISIONS.md`)**: Added **Adjust selection boundaries** (`Crop`) on editable personal highlights with draggable `role="slider"` Start/End handles (horizontal word-snapping, vertical row snapping via `resolveTextOffsetFromClientPoint`, keyboard navigation), `+ Sentence` & whitespace-tolerant `+ Paragraph` bounds clamped cleanly to `5,000` chars (`priorityAnnotationId` preview precedence preventing overlap drops), single-row `w-max` right-edge toolbar clamping + isolated status pills, uniform popover tooltips rendered via `CursorTooltip` at `z-[10020]`, and Save-gated `updateAnnotationSelection` sync (`ADR-019`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.84',
    date: '2026-11-26',
    title: 'Extended 7-Color Archival Highlight Palette (Sky, Lavender & Indigo)',
    sections: {
      Added: [
        '**7-Color Archival Highlight Palette (`src/lib/annotation-cloud-sync.ts`, `src/config/annotation-tokens.ts`, `src/app/globals.css`, `src/components/presentation/notebook/QuickColorSwatchPopover.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/config/accolades-config.ts`, `supabase/schema.sql`, `docs/DECISIONS.md`, auto-synced `docs/architecture/`)**: Extended `HighlightColor` and `ANNOTATION_COLOR_CONFIG` from `4` to `7` archival colors by adding `sky` (`Cerulean Sky`), `lavender` (`Soft Lavender`), and `indigo` (`Cobalt Indigo`) alongside `yellow`, `amber`, `mint`, and `rose`; derived `HIGHLIGHT_CARD_COLORS` dynamically from `ANNOTATION_COLOR_LIST`, added Light/Dark/Sepia `::selection` CSS rules, widened `TextHighlightPopover` fallback width (`340px`) with wrap safety, preserved `Palette Virtuoso` at `4` colors, and updated `public.user_annotations` with an idempotent `chk_user_annotations_color_valid` migration (`ADR-019`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.83',
    date: '2026-11-25',
    title: 'Deterministic MSW Query Polling in useBookPassageShuffle CI Suite',
    sections: {
      Fixed: [
        '**Deterministic Async Passage Polling in CI (`src/hooks/useBookPassageShuffle.test.ts`, `docs/DECISIONS.md`)**: Replaced the hardcoded `50ms` `setTimeout` wait in `useBookPassageShuffle.test.ts` with `@testing-library/react` `waitFor(...)` polling over the same dynamic-passage assertions (`passages.length > 0`, `openingLine`, non-placeholder `chapterLabel`), eliminating timing races under slower 2-vCPU GitHub Actions Ubuntu runners (`270` suites / `2,806` tests) without touching runtime hook code (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.82',
    date: '2026-11-25',
    title: 'Tier-2 Wave 2C: Vitest 5, jest-dom 8 & jsdom 31 Upgrade + npm 10 CI Lockfile Parity',
    sections: {
      Changed: [
        '**Tier-2 Wave 2C: Test Runner & DOM Engine Upgrade (`package.json`, `package-lock.json`, `vitest.config.mts`, `.gitignore`, `src/test/setup.ts`, `4` test suites, `scripts/`, `README.md`, `docs/DECISIONS.md`, auto-synced `docs/architecture/ast-topology-and-tooling.md`)**: Upgraded `vitest`, `@vitest/coverage-v8`, and `@vitest/ui` (`^4.1.12` → `^5.1.2`), `@testing-library/jest-dom` (`^7.0.1` → `^8.0.0`), and `jsdom` (`^25.0.1` → `^31.0.1`), raised `engines.node` (`>=22.12.0` → `>=22.22.2`), resolved `@vitest/mocker` ↔ `msw@^3.0.7` across both `npm 10` (Node 22 CI) and `npm 11`, pinned `coverage.reportsDirectory: \'./coverage\'`, added an `AnimationEvent` polyfill in `src/test/setup.ts`, aligned `Navbar.test.tsx`, `CursorTooltip.test.tsx`, `ReaderSurface.test.tsx`, and `useReadingTimer.test.ts` without touching app code, and verified all `270` suites (`2,806` tests) (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.81',
    date: '2026-11-25',
    title: 'README Stack Badges & Protected Contract Count Parity',
    sections: {
      Changed: [
        '**README Stack Badges & 9-Package Auto-Sync Parity (`README.md`, `scripts/generate-quality-report.js`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, auto-synced `docs/architecture/ast-topology-and-tooling.md`)**: Added **TanStack Query**, **Zustand**, **Framer Motion**, and **MSW** Shields.io stack badges to `README.md`, refactored `scripts/generate-quality-report.js` into a declarative `badgeSpecs` table synchronizing all `9` `package.json` dependency/engine badges (`Next.js`, `React`, `TypeScript`, `Tailwind CSS`, `TanStack Query`, `Zustand`, `Framer Motion`, `Node.js`, `MSW`), and extended Pass 5 `expectedBadgeTokens` in `scripts/verify-build.js` for zero-drift verification (`ADR-080`).',
        '**Protected Contract Count README Sync & Pass 5 Parity (`README.md`, `scripts/generate-quality-report.js`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Wired `PROTECTED_CONTRACTED_MODULES.length` (`85` Tier-1..Tier-4) auto-sync into `scripts/generate-quality-report.js` and Pass 5 reverse verification into `scripts/verify-build.js`, updating the stale `82` count in `README.md` (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.80',
    date: '2026-11-25',
    title: 'Tier-2 Wave 2B: MSW v3 Upgrade & Fail-Closed Unhandled Frame Interception',
    sections: {
      Changed: [
        '**Tier-2 Wave 2B: MSW v3 (`^3.0.7`) Upgrade & Node Engine Alignment (`package.json`, `package-lock.json`, `src/test/setup.ts`, `src/mocks/handlers.ts`, `src/mocks/handlers.test.ts`, `scripts/`, `docs/DECISIONS.md`, auto-synced `README.md` & `docs/architecture/ast-topology-and-tooling.md`)**: Upgraded `msw` (`^2.15.0` → `^3.0.7`) and raised `engines.node` (`>=22.0.0` → `>=22.12.0`); migrated `src/test/setup.ts` from `onUnhandledRequest` to `onUnhandledFrame: handleUnhandledMswFrame` and added `assertUnhandledMswFrameAllowed` / `handleUnhandledMswFrame` (`UnhandledFrameHandle`) in `src/mocks/handlers.ts` to inspect unmocked HTTP requests (`frame.data.request`) and WebSocket handshakes (`connection.client.url`) with fail-closed blocking, preserving `handleUnhandledMswRequest`, all `270` Vitest suites (`2,806` tests), and zero-CVE health (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.79',
    date: '2026-11-25',
    title: 'Tier-2 Wave 2A: Framer Motion v14 Upgrade & Motion Token Tuple Narrowing',
    sections: {
      Changed: [
        '**Tier-2 Wave 2A: Non-Breaking `framer-motion` `^14.14.0` Upgrade (`package.json`, `package-lock.json`, `src/components/motion/motion-config.ts`, `src/components/motion/motion-config.test.ts`, `docs/DECISIONS.md`, auto-synced `README.md` & `docs/architecture/ast-topology-and-tooling.md`)**: Upgraded `framer-motion` from `^11.18.2` to `^14.14.0` (`motion-dom@14.14.0` / `motion-utils@14.7.0`, `0` CVEs across `npm audit` and `npm audit --omit=dev --audit-level=high`), added `as const` to `motionTokens` in `src/components/motion/motion-config.ts` so `ease` Bezier curves satisfy `motion-dom@14` `BezierDefinition` (`readonly [number, number, number, number]`) without widening `fadeInVariants`, added compile-time `satisfies Variants` assertions in `motion-config.test.ts`, and verified `typecheck`, `eslint --max-warnings 0`, `knip`, all `17` motion Vitest suites (`183` tests), `npx next build --webpack`, and live production UI animations (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.78',
    date: '2026-11-25',
    title: 'Tier-1 Non-Breaking In-Range Dependency Updates',
    sections: {
      Changed: [
        '**Tier-1 Non-Breaking In-Range Dependency Updates (`package.json`, `package-lock.json`, `docs/DECISIONS.md`, auto-synced `README.md` & `docs/architecture/ast-topology-and-tooling.md`)**: Raised `15` semver-compatible `^` package bounds to latest patch/minor releases — runtime (`@supabase/supabase-js` `^2.119.2`, `@tanstack/react-query` `^5.108.4`, `lucide-react` `^1.80.0`, `next` `^16.4.6`, `tailwind-merge` `^3.7.1`) and dev/tooling (`@babel/parser` `^8.1.3`, `@babel/traverse` `^8.1.3`, `@testing-library/user-event` `^14.6.13`, `@types/node` `^22.20.7`, `@types/react` `^19.3.2`, `@vitejs/plugin-react` `^6.3.0`, `eslint` `^10.15.0`, `eslint-config-next` `^16.4.6`, `knip` `^6.48.0`, `postcss` `^8.5.33`) — keeping `0` CVEs across `npm audit` and `npm audit --omit=dev --audit-level=high`, while deferring Tier-2 breaking majors (`framer-motion` `14`, `vitest`/`@vitest/*` `5`, `@testing-library/jest-dom` `8`, `msw` `3`, `jsdom` `31`) and Tier-3 pinned toolchains (`typescript` `5.9.3`, `@types/node` `22.x`) (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.77',
    date: '2026-11-24',
    title: 'Canonical CatalogBook & CatalogResponse Type System Rename',
    sections: {
      Changed: [
        '**Non-Breaking `CatalogBook` & `CatalogResponse` DTO & Helper Refactor (`src/types/book.types.ts`, `src/types/catalog.types.ts`, `src/lib/adapters/book.adapter.ts`, `src/config/featured-books.ts`, `src/lib/catalog/supabase-provider.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/mocks/handlers.ts`, `40` production/mock modules, `25` test suites, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `docs/DECISIONS.md`)**: Renamed internal `GutendexBook` / `GutendexResponse` interfaces, helper exports (`toCatalogBook`, `toCatalogBookFromCloudRow`, `featuredHeroToCatalogBook`, `catalogBookToFeaturedHeroBook`, `mapDatabaseBookToCatalogBook`), local variables (`catalogBooks`, `isDirectCatalogBook`, `catalogBookPayload`), `@invariant` JSDoc contracts, and roadmap/architecture descriptions across `69` source/test/doc references while keeping HTTP wire payloads, IndexedDB/Supabase schemas, security AST URL bans (`checkStringForRetiredGutendexUrl`), and negative UI tests unchanged (`ADR-080`, `ADR-088`).',
      ],
    },
  },
  {
    version: '2.9.76',
    date: '2026-11-24',
    title: 'PostgreSQL Storage Quotas, NOT VALID Payload Ceilings, Duplicate Index Pruning & Cloud Cover URL Normalization',
    sections: {
      Changed: [
        '**PostgreSQL Duplicate Index Pruning, `NOT VALID` Payload Ceilings & Conflict-Aware Per-User Row Quotas (`supabase/schema.sql`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `README.md`, `.agents/AGENTS.md`)**: Dropped duplicate B-Tree indexes `idx_user_reading_habits_user` and `idx_user_accolades_user` (`22 -> 20` explicit indexes, covered by `UNIQUE(user_id)` and `unique_user_accolade`); added `6` non-breaking `NOT VALID` payload ceiling `CHECK` constraints across `profiles.preferences`, `user_accolades.metadata`, `bookshelf_items`, `user_favorites`, `reading_progress`, and `symposium_sessions`; and provisioned `public.enforce_user_row_quota()` (`BEFORE INSERT`, conflict-aware `.upsert()` bypass, `SECURITY DEFINER SET search_path = \'\'`, execute revoked from `PUBLIC, anon, authenticated`) enforcing row quotas across 6 user tables (`ADR-087`).',
        '**Redundant Cloud `cover_url` Normalization (`src/lib/adapters/book.adapter.ts`, `src/hooks/useOfflineCoverImage.ts`, `src/stores/useReaderStore.ts`, co-located tests)**: Exported shared `GUTENBERG_COVER_HOSTS` and `normalizeCloudCoverUrl()` to strip derivable Project Gutenberg mirror URLs, same-origin `/api/books/content` proxy paths, and transient `blob:`/`data:` URIs to `null` inside `toCloudBookInsert()` and `buildReadingProgressCloudRow()` while preserving custom third-party URLs and read-time `extractBookFormats()` / `useContinueReadingLedger` R2 derivation (`ADR-082`, `ADR-087`).',
      ],
    },
  },
  {
    version: '2.9.75',
    date: '2026-11-24',
    title: 'u/[username] Scholar Sanctuary Share Canvas, Shared Social Export Primitives & Stateless Profile OpenGraph Cards',
    sections: {
      Added: [
        '**Shared Card Primitives & Scholar Profile Canvas Engine (`src/lib/share-card-primitives.ts`, `src/lib/profile-card-export.ts`, `src/lib/reading-card-export.ts`, `src/components/share/SocialSharePanel.tsx`, `src/components/reader/ReaderShareModal.tsx`)**: Extracted shared `1200×630` archival `<canvas>` frame/ornament/footer helpers, color palettes, Web Intent builders, Base64URL helpers, salted FNV-1a signatures, and the 8-platform `SocialSharePanel` UI with 100% backwards-compatible `reading-card-export` re-exports and zero DOM drift in `ReaderShareModal`; implemented `renderProfileCardToCanvas` (monogram crest seal, Display Name, `@username`, Scholar Since date, motto + optional highlight volume attribution, privacy-gated stats pills, and canonical `SITE_CONFIG.SITE_HOST` footer) alongside visual-only handle-bound `?s=` tokens (`ADR-033`, `ADR-080`).',
        '**Lazy-Loaded `ProfileShareModal`, Stateless `GET /api/profiles/card` & `/u/[username]` OpenGraph Unfurling (`src/components/profile/ProfileShareModal.tsx`, `src/components/profile/PublicProfileView.tsx`, `src/app/api/profiles/card/route.ts`, `src/app/u/[username]/profile-layout-utils.ts`, `src/app/u/[username]/layout.tsx`, `src/lib/rate-limiter.ts`, `src/proxy.ts`, `src/config/routes.ts`, co-located tests)**: Upgraded `/u/[username]` `"Share Profile"` to open lazy-loaded `ProfileShareModal` (`Light`/`Sepia`/`Dark` palette switcher defaulting to active app theme, privacy-aware `"Include Public Stats"` toggle, PNG clipboard/download/Device Share, `"Copy Profile Link"`, and 8 social targets); provisioned `GET /api/profiles/card` (`ImageResponse`, `profileCardRateLimiter` `20/min`, `/api/profiles*` session/geo-cookie skip in `proxy.ts`, `CORP: cross-origin`, identical neutral Bookarium card for private/missing/unavailable handles) and `summary_large_image` OG/Twitter metadata (`ADR-033`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.74',
    date: '2026-11-24',
    title: 'Scholar Bio & Literary Motto Highlight Picker with Attributed Public Reader Links',
    sections: {
      Added: [
        '**Searchable Highlight Bio Picker & Self-Contained `public.profiles` Book Attribution (`supabase/schema.sql`, `src/types/database.types.ts`, `src/config/site-config.ts`, `src/components/account/HighlightBioPickerModal.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/stores/useAuthStore.ts`)**: Added nullable snapshot columns (`bio_book_id`, `bio_book_title`, `bio_book_author`) and idempotent payload `CHECK` constraints onto `public.profiles` without exposing owner-only `user_annotations`; raised UI motto capacity to `400` chars (`SCHOLAR_BIO_MAX_LENGTH`); added lazy-loaded `HighlightBioPickerModal` (`next/dynamic`) with NFD multi-token search across highlights (`formatHighlightForScholarBio` word-boundary truncation, non-placeholder title/author enrichment, private `note` exclusion, and offline support); and added automatic attribution clearing on manual bio editing or `"Remove book link"` (`ADR-033`).',
        '**Attributed `/u/[username]` Literary Motto `Read Book` CTA & Metadata (`src/components/profile/PublicProfileView.tsx`, `src/app/u/[username]/page.tsx`, `src/app/u/[username]/layout.tsx`, `src/app/u/[username]/profile-layout-utils.ts`, `scripts/verify-build.js`, co-located tests)**: Rendered volume attribution (`— Title, Author`) and an offline-aware `"Read Book"` CTA (`/read/<bio_book_id>` with `Unavailable Offline` parity when uncached offline) exclusively for highlight-attributed mottos while keeping custom prose bios button-free, projected attribution fields cleanly across `/u/[username]` SSR/client queries and OpenGraph/JSON-LD metadata, and registered `chk_profiles_bio_book_*` constraints in Pass 0.75 (`ADR-033`).',
      ],
    },
  },
  {
    version: '2.9.73',
    date: '2026-11-23',
    title: 'Modular Hub-and-Subdoc Architecture Topology Split (docs/ARCHITECTURE.md + 7 docs/architecture/*.md Slices)',
    sections: {
      Changed: [
        '**Modular Hub-and-Subdoc Architecture Output & Relative Link Compiler (`scripts/generate-architecture-matrix.js`, `scripts/lib/ast-parser.js`, `docs/ARCHITECTURE.md`, `docs/architecture/*.md`, `README.md`, `docs/DECISIONS.md`)**: Split the 2,247-line single-file `docs/ARCHITECTURE.md` compilation into a compact hub entrypoint (retaining `Diagram 1`, health banner, clickable Subsystem TOC, and 7-Gateway overview) paired with `7` domain-focused subsystem documents under `docs/architecture/*.md` housing Diagrams `2`–`15` and 100% of existing AST matrices with zero data removed, added fence-safe `relativizeArchitectureLinks()` rewriting (`../` in hub, `../../` in sub-docs), per-file CRLF/`Last Synchronized` idempotency with stale-file cleanup, `loadArchitectureCorpus()` in `ast-parser.js`, and direct sub-doc + `#anchor` links across Rows `1`–`15` of `README.md` (`ADR-079`, `ADR-081`).',
        '**Corpus-Aware Pass 5 Parity, TOC Integrity, Pre-Commit Staging & CI Drift Enforcement (`scripts/verify-build.js`, `scripts/lib/ast-parser.test.ts`, `.husky/pre-commit`, `.github/workflows/ci.yml`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`)**: Upgraded `Pass 5` in `scripts/verify-build.js` to validate bidirectional hub TOC parity, combined-corpus AST/SQL/SW/workflow/env/coverage coverage, ReDoS-safe `../` target normalization, per-file directory-relative links, and live Mermaid validation across all `8` architecture documents (`loadArchitectureCorpus` unit & live tests in `ast-parser.test.ts`), while adding `docs/architecture` to `.husky/pre-commit` and `docs/architecture/` to `.github/workflows/ci.yml` `git diff --exit-code` (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.72',
    date: '2026-11-23',
    title: 'Tactile & Desktop Selection Popover Visual-Viewport Elevation, Read Aloud Clearance & Stacking Hardening',
    sections: {
      Fixed: [
        '**Tactile & Desktop `TextHighlightPopover` Positioning, Keyboard Elevation & Stacking Layer (`src/components/reader/TextHighlightPopover.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/app/read/[id]/page.tsx`, `docs/DECISIONS.md`, co-located tests)**: Raised popover stacking to `zIndex: 10002` above `ReaderHeader` and `ReaderSpeechBar`, wired `useVisualViewportKeyboard()` + `isSpeechOpen` bottom clearance onto coarse-pointer docks, replaced `left: 50%` + `x: -50%` with layout centering and landscape height clamping, added `ResizeObserver` + desktop top/bottom viewport clamping, and refined multi-line `getClientRects()` + `<mark>` `bottom` rect coordinates (`ADR-019`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.71',
    date: '2026-11-23',
    title: 'Notes & Highlights Drawer Silk Bookmark Integration, Confirmation Modal & Leather-Brown Token',
    sections: {
      Added: [
        '**Notes & Highlights Drawer Silk Bookmark Integration, Clear Confirmation Modal & Leather-Brown Token (`src/config/annotation-tokens.ts`, `src/hooks/reader/useReaderSession.ts`, `src/components/reader/DeleteAnnotationModal.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/reader/ReaderHeader.tsx`, `src/components/reader/ReaderFooter.tsx`, `src/components/reader/ReaderFloatingToolsPod.tsx`, `src/app/read/[id]/page.tsx`, `docs/DECISIONS.md`, co-located tests)**: Exposed immutable `pinnedBookmark` coordinates from `useReaderSession`, aligned `BOOKMARK_DRAWER_TOKEN` with Bookarium\'s leather-brown `primary` ribbon palette separate from the 4 pastel highlight colors, surfaced a pinned Bookmark card with `Bookmark (1)` pill (hidden under `Fellows` and highlight tabs), gated bookmark clearing behind `DeleteAnnotationModal`, added `bookmarkJumpNonce` centering + `ring-primary/80` pulse in paginated/scroll modes, and added Header/Footer bookmark dots (`ADR-014`, `ADR-068`).',
      ],
    },
  },
  {
    version: '2.9.70',
    date: '2026-11-22',
    title: 'Non-Breaking Governance Parity Hardening, Scoped Link Validation & Cross-Script Discovery Rules',
    sections: {
      Changed: [
        '**AST `jurisdictionBaselines` Extraction, Pass 5 Doc Parity Gates & Static Pre-Commit Guard (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/verify-build.js`, `scripts/approval-gate.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Extracted `JURISDICTION_BASELINE_COUNTS` (`jurisdictionBaselines`) into `extractRuntimeSpecConstants` (+ synthetic/live tests); enforced `README.md` Diagram 1 vs. `docs/ARCHITECTURE.md` parity, SQL explicit index & EU/US baseline parity, extension-scoped relative Markdown link checks, and dynamic `collectScriptFiles` `scripts/` test co-location via `STANDALONE_RUNNER_SCRIPTS` in `Pass 5`; and added static `.husky/pre-commit` verification to `scripts/approval-gate.js` (`ADR-078`, `ADR-079`, `ADR-081`).',
        '**Cross-Script Search Protocols & `docs/INFRASTRUCTURE.md` Relative Link Repairs (`AGENTS.md`, `.agents/AGENTS.md`, `docs/INFRASTRUCTURE.md`)**: Repaired relative `../src/lib/rate-limiter.ts` and `../src/proxy.ts` links in `docs/INFRASTRUCTURE.md`, and codified **All-of-`scripts/` Semantic Search** + **Generator -> Verifier Reverse Impact** traceability directly inside `Rule 0` (`Stage 0`/`Stage 4`) and `Rule 1` (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.69',
    date: '2026-11-22',
    title: 'Non-Breaking 5-Layer Caching Efficiency, In-Flight Request Coalescing & Passive Auth Sync Deduplication',
    sections: {
      Changed: [
        '**L1/L2 Client Query Parity & Single-Transaction IndexedDB Cover Reuse (`src/hooks/queries/useBookContent.ts`, `src/hooks/queries/useBookTranslations.ts`, `src/hooks/queries/useBooks.ts`, `src/lib/offline-storage.ts`, co-located tests)**: Aligned `useBookContent` `gcTime` with `BOOK_CONTENT_CACHE_TTL_MS` (`60m`), partitioned `db-book-translations` and `ast-book-translations` query keys by `effectiveCountry` via `useJurisdictionStore`, reused `>= 3`-spread `bookarium-extracted-passages-v1` entries read-only inside `fetchFeaturedQuotesMap` without mutating dynamic passage storage, refactored `getOfflineBookCover` into a single `openDB()` dual-store `[offline_books, cover_cache]` readonly transaction, and added `{ cache: "force-cache" }` to `warmCoverCache` and `fetchAndPatchOfflineCover` (`ADR-004`, `ADR-082`, `ADR-086`).',
        '**L4 Jurisdictional Normalization, In-Flight Coalescing, Error-Safe Translations LRU & `globalThis` SSR Anchors (`src/lib/catalog/supabase-provider.ts`, `src/app/read/[id]/reader-layout-utils.ts`, `src/app/u/[username]/profile-layout-utils.ts`, co-located tests)**: Shared `fetchQuoteEnrichedPool` cache entries globally and normalized `searchBooks` + bounded `__bookariumTranslationCache` (`getBookTranslations`) keys by `jurisdictionRule` with caller `clientCountry` cloning and non-caching DB error guards, added per-key `inFlight` Promise coalescing with `hasInjectedClient` singleton tracking, and anchored `serverMetadataCache`, `confirmedNotFoundIds`, and `serverProfileCache` on `globalThis` (`ADR-086`).',
        '**Passive Bootstrap & Token-Refresh Auth Profile Sync Deduplication (`src/stores/useAuthStore.ts`, `src/lib/sync-utils.ts`, `src/app/providers.tsx`, `docs/DECISIONS.md`, co-located tests)**: Added `lastProfileSyncByUser` + opt-in `{ minSyncIntervalMs }` cooldown (bypassed cleanly on `pendingProfileUpdates` or unthrottled callers) to `useAuthStore.syncWithCloud`, exported `PASSIVE_SYNC_COOLDOWN_MS` (`15_000ms`) + `authMinSyncIntervalMs` forwarding in `syncAllStoresWithCloud`, and applied passive auth cooldown on `Providers` mount and `bookarium:auth-token-refreshed` while keeping `visibilitychange` and `online` unthrottled (`ADR-086`).',
        '**AST Runtime Cache Extraction, Architecture Parity & Documentation Refresh (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `README.md`, `.agents/AGENTS.md`)**: Extended `extractRuntimeSpecConstants` to extract `BOOK_CONTENT_CACHE_TTL_MS` (`60m`) and `PASSIVE_SYNC_COOLDOWN_MS` (`15,000ms`) with live/fixture assertions; updated `providers.tsx` and Failure Mode Matrix #9 (`lastProfileSyncByUser`, per-key `inFlight` coalescing) in generated architecture diagrams; added the Cloudflare R2 badge and refreshed intro/baseline counts (`55,754` EU / `78,086` US) in `README.md`; and fixed PostgreSQL index parity (`22 explicit`) in `.agents/AGENTS.md` (`ADR-086`).',
      ],
    },
  },
  {
    version: '2.9.68',
    date: '2026-11-22',
    title: 'Focus Reader Preference Cloud-Sync Parity & Account Theme Write Deduplication',
    sections: {
      Fixed: [
        '**Focus Reader Preference Cloud-Sync Parity, `/account` Theme Write Deduplication & Metadata Alignment (`src/app/read/[id]/page.tsx`, `src/app/read/[id]/page.test.tsx`, `src/app/account/page.tsx`, `src/app/account/page.test.tsx`, `docs/DECISIONS.md`, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`)**: Routed all 4 remaining local-only Focus Reader preference paths—pinch-to-zoom font scaling (`ReaderSurface`), Read-Aloud speed and narrator voice (`ReaderSpeechBar`/`useReaderSpeech`), `Exit Bookmark Prompt` toggles (`ReaderControls` & `ReaderExitBookmarkModal`), and Symposium `Spoiler Shield` (`ReaderAnnotationsDrawer`)—through `schedulePreferencesCloudSync()` via shared memoized handlers so Reader edits persist to `public.profiles.preferences`; removed `/account` `handleThemeChange`\'s redundant extra `updateProfile({ preferred_theme })` call; and aligned `ADR-073`, architecture, and roadmap metadata (`14` keys, `500ms` default / `0ms` immediate debounce) (`ADR-073`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.67',
    date: '2026-11-22',
    title: 'AST Runtime Spec & Env-Var Automation, docs:sync DAG Ordering & Living Documentation Drift Remediation',
    sections: {
      Changed: [
        '**DAG-Ordered `docs:sync` & Pass 4/Pass 6 Lint Deduplication (`package.json`, `scripts/verify-build.js`, `scripts/generate-quality-report.js`, `.agents/AGENTS.md`)**: Reordered `npm run docs:sync` and `pass4DocsSync()` (`quality-report` → `changelog` → `parser` → `contracts` → `roadmap` → `architecture`) so every telemetry, version, and leaf specification builds prior to `docs/ARCHITECTURE.md`, and paired `pass4DocsSync()` (`--fast`) with `pass6QualityAudit()` (`--pass6-verified`) so full `npm run verify` runs ESLint and Knip once cleanly instead of three times (`ADR-079`, `ADR-081`).',
        '**AST/YAML Workflow Runbook Compilation, Shared Governance Lists & Remaining Constant Automation (`docs/GITHUB_ACTIONS.md`, `scripts/lib/ast-parser.js`, `scripts/generate-parser-docs.js`, `scripts/generate-quality-report.js`, `scripts/generate-architecture-matrix.js`, `scripts/verify-build.js`)**: Shared `REQUIRED_GOVERNANCE_DOCS` and `GENERATOR_LOOKUP_MAP_COUNT` across generators and `Pass 5`; extended `extractRuntimeSpecConstants` (`package.json` `engines`, SSR/passage/offline-DB cache specs, `MAX_PINNED_ACCOLADES`, `14`-key `FACTORY_PREFERENCES`, `DEFAULT_TOOLTIP_DELAY_MS`); added `extractWorkflowSpecCatalog` + `syncWorkflowRunbookDocument()` to auto-compile `docs/GITHUB_ACTIONS.md` workflow/pin tables (`<!-- BEGIN:workflows-matrix -->`, `<!-- BEGIN:actions-pins -->`); parameterized parser docs & guide sync targets; and gated SHA pins/thresholds in `Pass 5` (`ADR-079`, `ADR-081`).',
      ],
      Fixed: [
        '**AST Environment-Variable Consumer Discovery & `sast-validators.js` CLI Catalog Inclusion (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`)**: Fixed `extractEnvironmentDependencyCatalog` to scan `scripts/**/*.js` via exported `collectScriptFiles`, handle Babel `AssignmentPattern` nodes (`binding.path.isAssignmentPattern()`), and trace local `loadEnv()` / `deps.env || loadEnv()` bindings—restoring `src/lib/r2-client.ts`, `scripts/lib/r2-sigv4.js`, and CLI `SUPABASE_SERVICE_ROLE_KEY` consumers in `docs/ARCHITECTURE.md` and `docs/SYSTEM_CONTRACTS.md` alongside hermetic & live unit tests; wired `collectScriptFiles` into `extractNodeScriptsCatalog` so `scripts/lib/sast-validators.js` appears in the CLI Scripts catalog (`ADR-079`, `ADR-081`).',
        '**AST Runtime Spec, Coverage Threshold, Workflow Branch & User-Scoped SQL Extraction (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `scripts/generate-quality-report.js`, `scripts/verify-build.js`, `docs/DECISIONS.md`)**: Added `extractRuntimeSpecConstants`, `extractWorkflowTriggerBranches`, and `userScopedTables` extraction to dynamically drive `vercel.json` compute settings, `vitest.config.mts` thresholds, `FEATURED_HERO_BOOKS` count, rate limits, query/cache/R2/parser/CLI constants, route headers, YAML workflow branch triggers, and `11` user-linked SQL tables across architecture, security, and quality docs while fixing drifted `usePerformanceTier.ts` hardware tier bounds (`>4 cores & >4GB RAM`) (`ADR-079`, `ADR-081`).',
        '**Living Generator Stale-Literal, Schema-Index & `--fast` Coverage Fixes (`scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `scripts/generate-contracts-docs.js`, `scripts/generate-quality-report.js`, `docs/DECISIONS.md`)**: Replaced stale `4,500+` (`public.book_translations` now reads `supabase/seed_translations.sql`), `78,461` (`78,000+`), nonexistent `idx_book_translations_cluster` (`book_translations_pkey`, `idx_book_translations_work_lang`), `Tier 1.5` (`Tier 2`), narrow `ci.yml` branch label, and `gutenberg-parser.ts` targets; fixed `generate-roadmap.js` stale `translations-sync.yml` cron and nonexistent `public.annotations` (`public.user_annotations`); updated `generate-contracts-docs.js` (`scripts/**/*.js`, `Tier-1..Tier-4`); and preserved `(covered/total)` coverage fractions on `--fast` syncs (`ADR-081`).',
        '**Contracts Engine Determinism, Root Security Boundaries & Strict `Pass 5` Parity (`scripts/generate-contracts-docs.js`, `scripts/lib/ast-parser.js`, `scripts/verify-build.js`, `next.config.ts`, `public/sw.js`)**: Replaced `.localeCompare()` sorts with `compareCodepoint`, fixed the blast-radius truncation condition (`> 4` runtime or `> 2` type-only callers), linked symbol `@adr` tags, surfaced CLI `Helpers` coupling, included root `next.config.ts` and `public/sw.js` in behavioral contract scanning, promoted `15` uncontracted security/API/SSR/governance modules into `TIER_1`–`TIER_4` (`67` -> `82` protected), and hardened `Pass 5` with bidirectional `docs/SYSTEM_CONTRACTS.md` active-heading and summary-count checks (`ADR-079`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.66',
    date: '2026-11-19',
    title: 'Multi-Host rsync Failover, Shared TTY/CI CLI Progress Telemetry & docs/GITHUB_ACTIONS.md Parity Closure',
    sections: {
      Changed: [
        '**Multi-Host `rsync` Failover & Selectable Mirror Order (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`, `.github/workflows/r2-sync.yml`, `.github/workflows/catalog-sync.yml`, `docs/DECISIONS.md`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`)**: Added automatic `aleph.gutenberg.org` ↔ `rsync.ibiblio.org` failover inside `runRsyncCommandWithRetry` (`resolveRsyncHostOrder` & `buildRsyncSourcesForOrder` rotating `remoteSources` across retry attempts with live failover notices and `rsync Host Order / Used` Markdown telemetry), exposed `--rsync-host=auto|aleph|ibiblio` + `r2-sync.yml` `rsync_host` choice (`auto`/`aleph` zero-lag primary; `ibiblio` first for bulk backfills), and pinned `--rsync-host=auto` in weekly `catalog-sync.yml` (`ADR-083`).',
        '**Shared Zero-Dependency TTY/CI Progress Telemetry & Live Exception Alerts (`scripts/lib/cli-progress.js`, `scripts/lib/cli-progress.test.ts`, `scripts/lib/r2-sigv4.js`, `scripts/scan-r2-content.js`, `scripts/sync-r2-assets.js`, `scripts/sync-gutenberg-catalog.js`, `scripts/sync-featured-quotes.js`)**: Extracted a zero-dep TTY/CI progress reporter (`createCliProgressReporter`) emitting padded `\\r` tickers in local terminals and throttled newline heartbeats (`10s` / `5%`–`10%`) in GitHub Actions without buffering stalls; wired `ListObjectsV2` `onPage` discovery, live `[pct% | done/total | rate/s | ETA]` scan progress, immediate `🚨 [MATCH]` alerts, and capped inline error logs into `scan-r2-content.js` (strictly muted under `--json`) and added matching telemetry across R2 inventory/`--source=https`, Gutenberg RDF/CSV/upsert/reconcile loops, and `> 100`-book quotes batches (`ADR-085`).',
      ],
      Fixed: [
        '**`docs/GITHUB_ACTIONS.md` Pre-Commit Staging, CI Drift Guard & `Pass 5` SemVer Parity (`.husky/pre-commit`, `.github/workflows/ci.yml`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `docs/PIPELINE_GUIDE.md`, `docs/GITHUB_ACTIONS.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Added `docs/GITHUB_ACTIONS.md` to `.husky/pre-commit` (`18` auto-staged files) so version updates applied by `syncReleaseVersionFiles()` during pre-commit `Pass 4` never stay unstaged in the working tree, expanded `.github/workflows/ci.yml` (`git diff --exit-code`) to `11` deterministic artifacts, added explicit `docs/GITHUB_ACTIONS.md` default-tag parity enforcement to `Pass 5` in `scripts/verify-build.js`, and synchronized `9`-file SemVer sync and `11`-artifact CI references across architecture and governance guides (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.65',
    date: '2026-11-19',
    title: 'Manual Cloudflare R2 Content Integrity Scanner & Shared Zero-Dependency SigV4 Transport',
    sections: {
      Added: [
        '**Manual R2 Content Integrity Workflow & CLI (`npm run r2:scan`, `scripts/scan-r2-content.js`, `.github/workflows/r2-content-scan.yml`, `scripts/scan-r2-content.test.ts`)**: Added an on-demand (`workflow_dispatch`, zero `npm ci`) read-only content audit scanning stored R2 `books/<id>.txt.gz` objects for configurable terms (`asiafilm` default) via linear `indexOf` matching (`CWE-1333` ReDoS-safe), bounded parallel streams (`32` default), `--dry-run` `ListObjectsV2`-only inventory counting (`0` Class B reads), `--ids` / `--limit` / `--max-minutes` controls, optional `--fail-on-match` gating, and sanitized `$GITHUB_STEP_SUMMARY` reports (`ADR-085`).',
      ],
      Changed: [
        '**Shared Zero-Dependency R2 SigV4 Transport (`scripts/lib/r2-sigv4.js`, `scripts/lib/r2-sigv4.test.ts`, `scripts/sync-r2-assets.js`)**: Extracted AWS Signature V4 signing, `assertValidR2ConfigIfPresent` secret checks, `isAllowedR2EndpointUrl` SSRF guards, single-pass `XML_ENTITY_MAP` XML decoding, paginated `listR2PrefixKeys`, and bounded `.txt.gz` reads from `sync-r2-assets.js` into a shared zero-dependency module (`ADR-085`).',
      ],
    },
  },
  {
    version: '2.9.64',
    date: '2026-11-19',
    title: 'PostgreSQL 57014 Filtered Catalog Timeout Elimination & Fail-Fast HTTP 504 Contract',
    sections: {
      Added: [
        '**Era Birth-Year B-Tree Index (`supabase/schema.sql`)**: Added idempotent `idx_books_author_birth_year` on `public.books(min_author_birth_year)` paired with `idx_books_author_death_year` so multi-predicate century/era queries stay indexed across 78,000+ rows (`ADR-043`).',
      ],
      Fixed: [
        '**Selective Planner Counts, Count-Free Backfill & Non-Retryable HTTP 504 Fail-Fast (`src/lib/catalog/supabase-provider.ts`, `src/app/api/books/route.ts`, `src/hooks/queries/useBooks.ts`)**: Switched filtered searches (`search`/`topic`/`languages`/`authorYearStart`/`authorYearEnd`) to `{ count: \'planned\' }` and omitted `{ count }` on `backfillQuery` chunks (`{ includeCount: false }`) to eliminate duplicate PostgREST `pgrst_source_count` (`LIMIT 1001`) scans; mapped `SQLSTATE 57014` statement timeouts (`isStatementTimeoutError`) to non-retried sanitized `HTTP 504` (`no-store`) responses and guarded `useBooks` with `shouldRetryCatalogQuery` (`CatalogRequestError`) so `504`, `15,000ms` aborts, `400`, and `429` fail fast without retry storms (`ADR-043`).',
      ],
    },
  },
  {
    version: '2.9.63',
    date: '2026-11-18',
    title: 'Non-Regex Mermaid Edge Chain Tokenization & CodeQL js/bad-tag-filter Remediation',
    sections: {
      Fixed: [
        '**Quote-Aware Linear Mermaid Arrow-Chain Tokenizer (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`)**: Replaced the two unanchored Mermaid flowchart arrow regexes in `inspectMermaidBlock` (`validateMermaidDiagramsInMarkdown`) with deterministic character-index scanning (`splitMermaidEdgeChainSegments` over `MERMAID_FLOW_ARROWS`), preventing false chain splits inside quoted node labels and eliminating CodeQL `js/bad-tag-filter` (`CWE-116`) alerts `#9` and `#10` without suppressions (`ADR-084`).',
      ],
    },
  },
  {
    version: '2.9.62',
    date: '2026-11-18',
    title: 'Browser Fetch Metadata Anti-Deeplink & Cross-Site Asset Isolation on Content Endpoints',
    sections: {
      Added: [
        '**Zero-Cache-Fragmentation Fetch Metadata Anti-Deeplink Guard (`src/lib/api-utils.ts`, `src/proxy.ts`, `src/app/api/books/content/route.ts`, `scripts/verify-build.js`)**: Added shared `isBlockedContentAssetRequest` and `guardContentAssetRequest` helpers enforced at both Edge Middleware (`src/proxy.ts`) and Route Handler entry (`GET /api/books/content`, ahead of rate-limiter and R2 calls) to reject direct browser navigations (`Sec-Fetch-Dest: document|iframe|frame|embed|object|fencedframe`, `Sec-Fetch-Mode: navigate`) and `cross-site` subresource hotlinks with `403 no-store` (`Cross-Origin-Resource-Policy: same-origin`, `nosniff`), while exempting `?type=card` OpenGraph PNGs and failing open when `Sec-Fetch-*` headers are absent so shared `Vary`/`s-maxage` CDN keys, R2 Class B budgets, first-party `<img>`/`fetch()`/`Blob` downloads, PWA `sw.js`, and SEO crawlers stay 100% intact (`Pass 7` adds live loopback HTTP `403` probes) (`ADR-082`).',
      ],
    },
  },
  {
    version: '2.9.61',
    date: '2026-11-18',
    title: 'Fault-Tolerant Pipeline Orchestration, Resumable R2 Checkpointing, Fail-Closed RDF Copyright & Content CDN Tagging',
    sections: {
      Added: [
        '**Content CDN Cache Tags & Manual Purge Inputs (`src/app/api/books/content/route.ts`, `.github/workflows/cache-purge.yml`, `.github/workflows/r2-sync.yml`, `src/app/api/books/content/route.test.ts`)**: Added `Vercel-Cache-Tag: covers` on `200` `type=cover` responses and `Vercel-Cache-Tag: book-content` on `200` plain-text responses (including warm LRU hits, while keeping `type=card` and `no-store` errors untagged); added unchecked `purge_covers` / `purge_book_content` inputs to `cache-purge.yml` plus `--catalog-source=auto|snapshot|supabase`, `--concurrency=N`, `--purge-tags-file`, and conditional post-R2 Edge cache invalidation in `r2-sync.yml` (`ADR-085`).',
      ],
      Changed: [
        '**Fault-Isolated Weekly Pipeline Chaining & Snapshot-First Publication (`.github/workflows/catalog-sync.yml`, `scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`)**: Reordered `Publish Updated Catalog Snapshot Cache` immediately after `sync-gutenberg-catalog.js` so transient downstream R2 errors never leave `catalog-cache` stale after Supabase writes, isolated R2/translation/quote steps with `continue-on-error: true` + final status propagation so `Purge Vercel Edge Cache` still executes, switched weekly quotes sync to multi-mirror `--mirrors=pglaf,aleph,readingroo` failover, and added `shouldFailFeaturedQuotesRun` (`ADR-085`).',
        '**Resumable R2 Delta Checkpointing, Bounded Put Concurrency & Partial-Config Fail-Fast (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`)**: Added `assertValidR2ConfigIfPresent` (preserving zero-secret fork `exit 0` skips while failing fast on partial/invalid `R2_*` vars), read-failure state preservation + union-merge (`mergeR2SyncStates`) + `try ... finally` checkpoint flushes, `isRsyncTransportError` + `runRsyncCommandWithRetry` + zero-transfer mass-batch protection, mid-batch `isOverBudget()` checks, `runWithConcurrency` (`DEFAULT_R2_PUT_CONCURRENCY = 8`), and `shouldFailR2SyncRun` (`ADR-085`).',
      ],
      Fixed: [
        '**Fail-Closed RDF Outage Copyright Protection (`scripts/sync-gutenberg-catalog.js`, `scripts/sync-gutenberg-catalog.test.ts`)**: Kept `cachedBooksById` loaded under `--update-existing` while still disabling diff skip so known `copyright: true` records survive RDF outages, added `reconcileBatchWithoutRdfRights` to verify uncached existing DB flags (`public.books`), and deferred brand-new unverified volumes whenever both RDF feeds fail unless `--limit` or `--no-rdf` is set (`ADR-085`).',
        '**Wikidata Socket Timeouts, Empty-DB FK Skips & Bisected Translation Retries (`scripts/ingest-translations.js`, `scripts/ingest-translations.test.ts`)**: Enforced `WIKIDATA_SPARQL_TIMEOUT_MS = 45_000` socket timeout aborts to trigger local snapshot fallback reliably, fixed the `validBookIds.size === 0` empty-catalog skip bug (`validBookIds instanceof Set`) with strict `throwOnError` retries from `main()`, added `upsertTranslationBatchesWithRetry` (exponential backoff + recursive bisection), and failed non-zero on persistent DB write failures (`ADR-085`).',
      ],
    },
  },
  {
    version: '2.9.60',
    date: '2026-11-18',
    title: 'Strict Cloudflare R2 Runtime Delivery, Zero-PG Runtime Policy, Mirror-Only CLI Feeds & Infrastructure Tiers Guide',
    sections: {
      Added: [
        '**Deployment Tiers, Provider Quotas, Communication Topology & Hard Platform Guardrails Guide (`docs/INFRASTRUCTURE.md`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `scripts/generate-quality-report.js`, `README.md`, `DEVELOPMENT.md`, `docs/PIPELINE_GUIDE.md`, `docs/GITHUB_ACTIONS.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`, `AGENTS.md`, `.agents/AGENTS.md`, `docs/DECISIONS.md`)**: Added `docs/INFRASTRUCTURE.md` documenting `Mode 0`–`Mode 2` deployment profiles, an End-to-End Infrastructure-to-User communication Mermaid diagram, approximate Free vs. Paid provider quotas (Cloudflare R2, Supabase, Vercel, GitHub Actions/Releases, Turnstile), and hard platform coding guardrails, integrated into Pass 5 governance (`18 -> 19` docs) & Mermaid diagram verification (`ADR-084`).',
      ],
      Changed: [
        '**Strict Cloudflare R2 Runtime Delivery & Runtime Project Gutenberg Fallback Removal (`src/app/api/books/content/route.ts`, `metadata-cache.ts`, `useBookContent.ts`, `r2-client.ts`, `src/mocks/handlers.ts`, `url-validator.ts` [retired])**: Eliminated all runtime Project Gutenberg / PG mirror fallback fetching and `?url=` upstream proxying from `/api/books/content`, returning fail-closed `503` (unconfigured R2), `404` (missing object), or `502` (upstream R2 fault) while retaining the 20-book lazy `bookContentLruCache`, optional Supabase `public.books.content`, and IndexedDB offline reading; removed unused `url-validator.ts` / `url-validator.test.ts` and external MSW PG mocks (`ADR-082`, `ADR-084`).',
        '**Mirror-Only Weekly CLI Feeds & `--with-content` Scraping Deprecation (`scripts/sync-gutenberg-catalog.js`, `.github/workflows/catalog-sync.yml`, `scripts/ingest-catalog.js`, `scripts/sync-featured-quotes.js`)**: Restricted `sync-gutenberg-catalog.js` and `.github/workflows/catalog-sync.yml` `feed_source` options exclusively to official PG mirrors (`gutenberg.pglaf.org` -> `aleph.gutenberg.org`), deprecated `ingest-catalog.js --with-content` PG HTTP text scraping in favor of Cloudflare R2 + `npm run r2:sync` (retaining `seed_books.sql` starter metadata generation and CLI tests), and aligned `quotes:sync` rationale contracts (`ADR-083`, `ADR-084`).',
        '**SEO Cover Normalization, Legal Notices & End-User vs. Developer Credential Documentation (`src/app/read/[id]/layout.tsx`, `src/app/copyright/page.tsx`, `src/app/privacy/page.tsx`, `src/app/layout.tsx`, `.env.example`, `.github/pull_request_template.md`, `README.md`, `DEVELOPMENT.md`, `CONTRIBUTING.md`, `docs/PIPELINE_GUIDE.md`, `docs/GITHUB_ACTIONS.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Normalized Gutenberg-hosted cover URLs in `/read/[id]` OpenGraph/JSON-LD metadata to same-origin `/api/books/content?id=<id>&type=cover`, updated copyright/privacy/UI copy, and separated end-user zero-key free reading from developer Supabase + Cloudflare R2 requirements (including R2’s `10 GB` free storage limit) (`ADR-084`).',
      ],
      Fixed: [
        '**Zero-PG-Runtime SAST/ESLint Guards, 64-Module Protected Contracts & Architecture Matrix / Mermaid Synchronization (`scripts/eslint-rules/bookarium-security.js`, `scripts/lib/sast-validators.js`, `scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `scripts/verify-build.js`, `docs/DECISIONS.md`)**: Enforced compile-time AST bans on runtime PG/mirror `fetch()` inside `src/` and `www.gutenberg.org`/`gutenberg.org` `fetch()` across `src/` and `scripts/`, pruned `url-validator.ts` (`64` protected modules / `261` suites), updated `SECURITY.md` safeguards, `ADR-084`, and the Decommissioned Ledger, resolved Mermaid edge-quoting, parent/compound subgraph cycles, `<id>`/`<account>`/`<dcterms:rights>`/`<>` HTML-tag stripping, orphan nodes, and stale labels across Diagrams `1`–`13`, and added `validateMermaidDiagramsInMarkdown` to Pass 5 (`ADR-084`).',
        '**SAST/ESLint Sanitizer Migration & Onboarding Runbook Alignment (`scripts/eslint-rules/bookarium-security.js`, `scripts/lib/sast-validators.js`, `src/app/api/books/content/route.test.ts`, `README.md`, `DEVELOPMENT.md`, `docs/PIPELINE_GUIDE.md`, `docs/DECISIONS.md`)**: Replaced retired `isSafeUpstreamUrl`/`sanitizeUpstreamUrl` guard references and hints with active sanitizers (`isAllowedR2EndpointUrl`, `isAllowedPglafMirrorUrl`, `isAllowedGutenbergAssetUrl`), fixed `Tier 1.5 Cloudflare R2` test naming, resolved `README.md` required/optional setup contradictions with step-by-step R2 dual-token provisioning and Windows `--source=wsl-rsync` guidance, added missing CLI script docs, and added inline supersession markers to historical PG fallback ADRs (`ADR-084`).',
      ],
    },
  },
  {
    version: '2.9.59',
    date: '2026-11-18',
    title: 'Selectable quotes-sync Text Source (auto/r2/mirrors), R2 Startup Telemetry & 10-Workflow Accuracy Sync',
    sections: {
      Added: [
        '**Selectable Quote Text-Source Mode & Non-Sentinel R2-Only Engine (`.github/workflows/quotes-sync.yml`, `scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`)**: Added `text_source` (`auto` R2-first -> fallback, `r2` Cloudflare R2 only at `0s` delay, `mirrors` PG HTTPS mirrors only) to `quotes-sync.yml` and `--source=auto|r2|mirrors`, `--mirrors=none`, and `--help` to `sync-featured-quotes.js`, printing active `Text Source` telemetry in `formatInitialPoolBanner` and `$GITHUB_STEP_SUMMARY`, failing fast when `r2` mode lacks `R2_*` credentials, and skipping uncached R2 books as non-sentinel `r2-miss` entries without false placeholders (`ADR-083`).',
      ],
      Changed: [
        '**10-Workflow Accuracy, Timeout Bounds & PR Cancellation Hardening (`.github/workflows/catalog-sync.yml`, `.github/workflows/quotes-sync.yml`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `scripts/verify-build.js`)**: Removed `quotes-sync.yml` legacy schedule branching and mirror fail-fast block on `r2` runs, updated `catalog-sync.yml` `limit` label (`~78,000+`) and explicit `--source=auto` invocation, bounded `ci.yml` (`timeout-minutes: 25` + PR-only `cancel-in-progress` concurrency) and `release.yml` (`timeout-minutes: 25`), and hardened `Pass 5` markdown-bold workflow-count parity across `DEVELOPMENT.md` (`ADR-083`).',
        '**GitHub Actions Operator Runbooks & Architecture Matrix Synchronization (`docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`, `DEVELOPMENT.md`, `README.md`, `docs/DECISIONS.md`, `scripts/generate-architecture-matrix.js`)**: Corrected `cancel-in-progress: false` documentation across `quotes-sync.yml`/`translations-sync.yml`/`cache-purge.yml`, added missing `codeql.yml`/`dependency-review.yml` concurrency details and `cache-purge.yml` exact error text, fixed stale `all **9** workflows` & `r2-sync.yml` omissions, updated `quotes-sync.yml` `R2_*` attribution, and aligned `generate-architecture-matrix.js` `Step 3`/`Step 4` pipeline contracts (`ADR-083`).',
      ],
      Fixed: [
        '**Single-Pass XML Entity Decoding & Local `CWE-116` Double-Escaping AST Rule (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`, `scripts/eslint-rules/bookarium-security.js`, `scripts/eslint-rules/bookarium-security.test.ts`)**: Replaced chained `.replace(/&amp;/g, ...)...` calls in `unescapeXmlEntities` with single-pass `XML_ENTITY_MAP` regex decoding to resolve CodeQL `js/double-escaping` (`CWE-116`) on doubly-encoded R2 XML keys and continuation tokens, and extended `bookarium-security/no-unsafe-dom-injection` (`npm run lint` & `Pass 0.75`) with local AST detection for chained entity escaping and unescaping cascades (`ADR-083`).',
      ],
    },
  },
  {
    version: '2.9.58',
    date: '2026-11-18',
    title: 'Automated Cloudflare R2 Delta Asset Sync, Standalone Backfill Workflow & R2-First Quote Pipeline',
    sections: {
      Added: [
        '**Cloudflare R2 Delta Sync CLI & Missing-Asset TTL Engine (`scripts/sync-r2-assets.js`, `scripts/sync-r2-assets.test.ts`, `package.json`, `scripts/lib/ast-parser.js`, `scripts/verify-build.js`)**: Implemented `npm run r2:sync` under `TIER_1_CONTRACTED_MODULES` (`65` total protected modules) using AWS SigV4 `ListObjectsV2`/`GetObject`/`PutObject`/`DeleteObject` to diff live R2 objects against `gutenberg-catalog-cache.json.gz` or PK-ordered Supabase `public.books`, persist `_meta/r2-sync-state.json.gz` (`90-day` cooldown cache), prioritize `PRIORITY_HERO_BOOK_IDS` + `download_count DESC`, transfer delta batches via shell-free `rsync --files-from` (`aleph.gutenberg.org::gutenberg-epub`/`::gutenberg`, plus WSL/`--source=https` fallback), ban `copyright === true` uploads, prune withdrawn/copyrighted objects, and write bounded `Changed Volumes` Markdown tables to `$GITHUB_STEP_SUMMARY` (`ADR-083`).',
        '**Manual R2 Backfill GitHub Actions Workflow & ESLint URL Sanitizers (`.github/workflows/r2-sync.yml`, `scripts/eslint-rules/bookarium-security.js`, `scripts/eslint-rules/bookarium-security.test.ts`, `.env.example`)**: Added the `workflow_dispatch`-only `R2 Asset Delta & Backfill Sync` workflow (`timeout-minutes: 90`, `10` total workflows, SHA-pinned actions & `env:`-bound inputs) for bulk seeding and ID repairs using bucket-scoped Read/Write GitHub Secrets while keeping Vercel Read-Only, and registered `isAllowedR2EndpointUrl` & `isAllowedGutenbergAssetUrl` inside `FETCH_SANITIZER_FUNCTIONS` (`ADR-083`).',
      ],
      Changed: [
        '**Crash-Safe Weekly R2 Sync Sequencing & R2-First Quote Extraction (`.github/workflows/catalog-sync.yml`, `.github/workflows/quotes-sync.yml`, `scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`)**: Inserted bounded Sunday R2 delta sync (`--max-minutes=25`, skipping cleanly when `R2_*` unset) after `sync-gutenberg-catalog.js` and before `Publish Updated Catalog Snapshot Cache` and `sync-featured-quotes.js`, passed optional `R2_*` credentials into `quotes-sync.yml`, and updated `runFeaturedQuotesSync` to read `books/<id>.txt.gz` from R2 ahead of `mirrorWorkQueue` while falling back transparently to PGLAF mirrors (`ADR-083`).',
        '**Pipeline Runbooks, Architecture Diagrams & Governance Telemetry Synchronization (`scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`, `DEVELOPMENT.md`, `README.md`, `docs/ARCHITECTURE.md`, `SECURITY.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Recorded `ADR-083`, synchronized `scriptMetaMap`/`scriptSuiteMetaMap`/`workflowResponsibilityMap`/`wfOrder` across Diagrams `1`, `8`, `10`, and `12` alongside the CI & External Integration matrices, updated `10`-workflow runbooks, and synced live `262`-suite test counts (`ADR-083`).',
      ],
    },
  },
  {
    version: '2.9.57',
    date: '2026-11-18',
    title: 'Private Cloudflare R2 Asset Serving, Zero-Dep AWS SigV4 Client & Zero-Hotlink Download Hub',
    sections: {
      Added: [
        '**Zero-Dependency Private R2 Client & Explicit R2 Secret/Boundary Guards (`src/lib/r2-client.ts`, `src/lib/r2-client.test.ts`, `scripts/verify-build.js`, `scripts/lib/sast-validators.js`, `scripts/eslint-rules/bookarium-security.js`, `scripts/lib/ast-parser.js`, `.env.example`, `DEVELOPMENT.md`)**: Implemented a built-in `node:crypto` AWS Signature V4 (`AWS4-HMAC-SHA256`) and bounded `node:zlib` `gunzip` (`MAX_R2_BOOK_BYTES`, `MAX_R2_COVER_BYTES`) client gated on 4 optional server-only variables (`R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) with `redirect: \'manual\'` and HTML rejection, promoted `src/lib/r2-client.ts` into `TIER_1_CONTRACTED_MODULES` (`64` total), and enforced R2/AWS S3 secret-literal, `NEXT_PUBLIC_R2_*`, and client-module `r2-client.ts`/`R2_*` boundary guards in `Pass 0.5`, `sast-validators`, and ESLint (`ADR-082`).',
      ],
      Changed: [
        '**Strict R2-Only Cover Proxy & Zero-PG Text Fallback When Configured (`src/app/api/books/content/route.ts`, `src/app/api/books/content/metadata-cache.ts`, `src/app/api/books/content/route.test.ts`)**: Switched `/api/books/content?type=cover` to serve `covers/<id>.jpg` strictly from private R2 (`s-maxage=604800`, `X-Bookarium-Source: r2`) returning `404 no-store` on missing/unconfigured lookups with zero PG mirror fallback, extended `bookContentLruCache` with `r2` attribution, and routed plain-text fetches through R2 (`books/<id>.txt.gz`, `404`/`502` on R2 miss/error) when `isR2Configured()`, preserving 4-mirror fallback strictly for unconfigured local clones (`ADR-082`).',
        '**Zero-Hotlinking Same-Origin Client Cover Resolution & `img-src` CSP Hardening (`src/hooks/useOfflineCoverImage.ts`, `next.config.ts`, `public/sw.js`, `src/hooks/useOfflineCoverImage.test.ts`, `BookCard.test.tsx`, `BookmarkCard.test.tsx`, `src/mocks/handlers.ts`)**: Retired `resolveGutenbergCoverCandidates` and removed all 5 Project Gutenberg hostnames from `next.config.ts` `images.remotePatterns` and CSP `img-src` (`\'self\' data: blob:`), routing PG cover URLs via `resolveBookCoverUrl` directly to `/api/books/content?id=<bookId>&type=cover` so missing covers cleanly render each card\'s dark typographic fallback on first error (`ADR-082`).',
        '**Zero-Hotlink Download Hub & Direct R2 Plain-Text Export (`src/components/presentation/DownloadDrawer.tsx`, `DownloadDrawer.test.tsx`, `BookCard.tsx`, `BookshelfSpine.tsx`, `copyright/page.tsx`, `privacy/page.tsx`, `layout.tsx`)**: Eliminated external Project Gutenberg format `<a href>` hotlinks from Download Hub, wired **Clean Plain Text (`.txt`)** (`Default`) exports to `/api/books/content?id=<bookId>` and cached `getOfflineBook` IndexedDB / TanStack Query text via sanitized UTF-8 `Blob` saves with inline `404`/`451` error alerts, grayed out unbuilt `EPUB`, `Kindle`, and `Web HTML` slots as disabled `Coming Soon` cards awaiting future in-house generators, and updated sibling tooltips and copy (`ADR-082`).',
        '**Self-Hosted Cloudflare R2 Documentation & Architecture Diagram Synchronization (`README.md`, `CONTRIBUTING.md`, `src/lib/offline-storage.ts`, `scripts/generate-architecture-matrix.js`, `docs/ARCHITECTURE.md`, `docs/SYSTEM_CONTRACTS.md`, `SECURITY.md`)**: Reconciled remaining pre-R2 mirror/EPUB copy in `README.md` (`What You Can Do` + Vercel `R2_*` env checklist + footer notice), `CONTRIBUTING.md`, `offline-storage.ts` `@rationale` contracts, Diagrams `6` and `13`, `Data Pulling & Caching Strategy`, `5-Layer Caching` matrices, and `SECURITY.md` rate-limiter descriptions so living architecture and setup docs accurately reflect self-hosted Cloudflare R2 cover/text serving (`ADR-082`).',
      ],
    },
  },
  {
    version: '2.9.56',
    date: '2026-11-17',
    title: 'Scholar Profile Account Reorganization, AccountBottomDock & catalog-tag-sync Run-Name Clarity',
    sections: {
      Added: [
        '**Context-Aware `/account` Bottom Capsule Dock (`src/components/account/AccountBottomDock.tsx`, `AccountBottomDock.test.tsx`, `src/app/account/page.tsx`)**: Replaced standalone `BackToTop` on `/account` with an ambient floating capsule dock built on `AmbientCapsuleDock` + `useAmbientDockScrollState`, exposing per-tab section anchors, an interactive upward Accolades category filter popover, a `Preferences` theme cycler, online active-session refresh, Guest Offline workspace toggles, and Scroll-to-Top muting (`ADR-080`).',
      ],
      Changed: [
        '**Explicit `run-name` Template for `Sync catalog-cache Tag` (`.github/workflows/catalog-tag-sync.yml`, `docs/GITHUB_ACTIONS.md`, `docs/ARCHITECTURE.md`)**: Added top-level `run-name: \'Refresh catalog-cache Source Archives (${{ github.event_name }} on ${{ github.ref_name }})\'` beneath `name: Sync catalog-cache Tag` (matching `codeql.yml` and `dependency-review.yml`) so each GitHub Actions run renders its exact tag/source-archive refresh action rather than inheriting the commit message (`ADR-073`, `ADR-080`).',
        '**Streamlined 4-Tab `Scholar Profile`-First `/account` Workspace & `PublicProfileView`-Styled Identity Header (`src/app/account/page.tsx`, `AccountIdentityCard.tsx`, `AccountPublicProfileSection.tsx`, `AccountSymposiumSection.tsx`, `AccountHabitsCard.tsx`, `AccountAccoladesCard.tsx`, `AccountPreferencesSection.tsx`, `AccountNarrationSubPanel.tsx`, `useAccountSecurityActions.ts`)**: Applied `PublicProfileView` hero styling to `AccountIdentityCard` (gradient 2-letter monogram, ambient glows, `Joined` date sub-row, streak & Sign Out actions without duplicate links), promoted View/Edit `Scholar Profile` (`Public View` header CTA, `Edit` ↔ `Cancel` + `Save`) + stacked Fellowships to Tab 1, unified `Habits` & `Accolades` to `rounded-3xl shadow-xs`, flattened sub-tabs, and pruned dead name state from `TIER_3` `useAccountSecurityActions` (`ADR-055`, `ADR-080`).',
      ],
      Fixed: [
        '**Zero-Shift Unified `EditorialUnderlineTabs` (`recessed-capsule`), Swipe Guard, Compact Mobile Labels, Legacy `?tab=symposiums` & Guest Offline Tabs (`src/components/ui/EditorialUnderlineTabs.tsx`, `src/components/ui/EditorialUnderlineTabs.test.tsx`, `src/app/account/page.tsx`, `src/app/account/page.test.tsx`)**: Unified `/account`\'s 4-tab `ACCOUNT_TABS` and 2-tab Guest Offline switcher under `EditorialUnderlineTabs` (`variant="recessed-capsule"`) with a recessed `bg-muted/55` track, GPU `translate3d` sliding `bg-card` capsule (`usePerformanceTier` + `ResizeObserver`), fixed equal-column slots (`grid-cols-4`/`grid-cols-2`), identical active/inactive button padding, compact stacked `< md` `mobileLabel`s (`Profile`, `Habits`, `Prefs`, `Security`), `data-no-swipe="true"`, and `?tab=symposiums` smooth scrolling (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.55',
    date: '2026-11-17',
    title: 'Zero-Checkout GH_REPO Tag Sync Resolution & SAST Workflow Guard',
    sections: {
      Fixed: [
        '**Zero-Checkout `gh release view` Repository Scoping & SAST Workflow Guard (`.github/workflows/catalog-tag-sync.yml`, `scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `docs/GITHUB_ACTIONS.md`, `docs/ARCHITECTURE.md`)**: Bound `GH_REPO` / `--repo "${GITHUB_REPOSITORY}"` and scoped release-absence skips strictly to `release not found` / `HTTP 404` stderr inside `.github/workflows/catalog-tag-sync.yml` (so missing `.git` workspaces no longer mask live `catalog-cache` releases), and extended `validateGitHubWorkflowSecurity` (`Pass 0.75` Pillar 1) with adversarial tests rejecting zero-checkout workflows that call context-dependent `gh` CLI commands without `GH_REPO:` or `--repo`/`-R` (`ADR-073`, `ADR-080`).',
        '**Concurrent IndexedDB Mock Isolation in Cover Cache Tests (`src/lib/offline-storage.test.ts`)**: Replaced singleton `mockOpenRequest` / `mockTransaction` objects in `beforeEach` with per-call request and transaction instances, deferred `put`/`delete`/`clear` store mutations inside async `setTimeout` callbacks to match IndexedDB commit timing, and awaited background TTL cleanup and `555` LRU eviction completion before starting `warmCoverCache(556)` so overlapping `openDB()` calls never drop callbacks (`ADR-073`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.54',
    date: '2026-11-17',
    title: 'Automated catalog-cache Tag Synchronization & 9-Workflow Parity',
    sections: {
      Added: [
        '**In-Place `catalog-cache` Release Tag Advancement (`.github/workflows/catalog-tag-sync.yml`, `.github/workflows/catalog-sync.yml`, `docs/GITHUB_ACTIONS.md`, `docs/ARCHITECTURE.md`)**: Added the lightweight zero-checkout `catalog-tag-sync.yml` workflow (`push` to `master` + `workflow_dispatch`, `permissions: contents: write`) and updated `catalog-sync.yml` live uploads to force-advance `refs/tags/catalog-cache` in place (`PATCH` API with `force: true` when the release exists), keeping `catalog-cache` `Source code (zip)`/`(tar.gz)` synced with `master` without mutating `gutenberg-catalog-cache.json.gz` or `.sha256` outside live catalog syncs (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.53',
    date: '2026-11-17',
    title: 'Non-Breaking Babel AST SAST Transposition, CLI/Archive Integrity, License SCA & Pass 7 Live HTTP Probes',
    sections: {
      Added: [
        '**CLI Script AST Hardening, Stream Truncation Fail-Closed Guards & Snapshot `.sha256` Integrity (`scripts/eslint-rules/bookarium-security.js`, `scripts/open-browser.js`, `scripts/sync-gutenberg-catalog.js`, `.github/workflows/catalog-sync.yml`, `scripts/eslint-rules/bookarium-security.test.ts`, `scripts/sync-gutenberg-catalog.test.ts`)**: Extended `bookarium-security` across `scripts/` (`https.get`/`http.get`, `{ shell: true }` ban, module-scope `CLI process.argv` taint, & array/conditional sanitizer intersection) and replaced `open-browser.js` `exec` with `sanitizeLocalDevUrl` + shell-free `spawn`; enforced `Content-Length`/non-zero `tar` stream checks + wire `SHA-256` summary logging on Gutenberg feeds and companion `.sha256` (`timingSafeEqual`) verification on `catalog-cache` (`ADR-040`, `ADR-073`).',
        '**Offline Transitive License SCA & Live Compiled HTTP Security Probes (`scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `scripts/verify-build.js`)**: Extended `validatePackageLockAndLifecycle` (`Pass 0.75` Pillar 1) with `BANNED_PACKAGE_LICENSES` offline `GPL`/`AGPL` copyleft detection across `package-lock.json` (`~0 ms`, matching `dependency-review.yml`), and added `validateLiveHttpSecurityResponse` plus a `Pass 7` loopback `next start` probe verifying runtime OWASP headers, `400` SSRF rejections, and port-locked `{127.0.0.1, localhost}` `/auth/callback` origin redirects (`ADR-073`, `ADR-081`).',
      ],
      Changed: [
        '**Babel AST Transposition Across `Pass 0.5` & `Pass 0.75` (`scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `scripts/verify-build.js`)**: Upgraded `validateServiceWorkerSecurity` and added `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst`, `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, and `validateRule9AuthStoreParityAst` while deduplicating Pillar 3 onto `bookarium-security` Rules 4 & 5—preserving 100% accuracy and 0 runtime `src/` changes while catching destructured/bracket/aliased env leaks, helper-wrapped SW handlers, parameter-agnostic copyright filters, and call-graph Rule 9 teardowns with zero comment false positives (`ADR-073`, `ADR-081`).',
        '**Circular `SECURITY.md` AST Compilation & Self-Enforcing Governance Parity (`scripts/generate-architecture-matrix.js`, `scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `scripts/verify-build.js`, `SECURITY.md`, `README.md`, `.github/pull_request_template.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Auto-compiled `<!-- BEGIN:security-architecture -->` in `SECURITY.md` from live ESLint rules, `sast-validators.js` exports, SQL RLS table counts (`14`), and `sync-gutenberg-catalog.js` `.sha256`/`Content-Length` safeguards during `npm run docs:sync`, enforced fail-closed symbol/doc parity via `auditSecurityDocumentationParity` in `Pass 5`, and synchronized `README.md`, PR/contributing checklists, runbooks, quality report rows, and `Rule 1`/`Rule 8` security interconnectivity (`ADR-073`, `ADR-081`).',
      ],
      Fixed: [
        '**Deterministic Background Cover-Warm Test Synchronization (`src/lib/offline-storage.test.ts`)**: Extended `vi.waitFor` budgets to `5000` ms across parallel `--coverage` IndexedDB mock hops, verified `429` `Retry-After` header consumption before enqueueing subsequent warms, and ensured `try ... finally` mock/state restoration via `resetCoverWarmState()` (`ADR-073`).',
      ],
    },
  },
  {
    version: '2.9.52',
    date: '2026-11-17',
    title: 'Tier-3 Cover Cache Contract Protection & Architecture Parity Polish',
    sections: {
      Fixed: [
        '**Tier-3 `useOfflineCoverImage` Contract & Living Documentation Parity (`src/hooks/useOfflineCoverImage.ts`, `scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `AGENTS.md`, `docs/DECISIONS.md`)**: Annotated `src/hooks/useOfflineCoverImage.ts` with `@scope`/`@invariant`/`@rationale`/`@adr` behavioral contracts and added it to `TIER_3_CONTRACTED_MODULES` (`63` guarded modules across `docs/SYSTEM_CONTRACTS.md`), updated Matrix `3` IndexedDB store names to `BookariumOfflineDB` (`v2`: `offline_books` + `cover_cache`), and added `sast-validators.test.ts` to Diagram `9`, `layerDefs`, and `AGENTS.md` (`ADR-070`, `ADR-073`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.51',
    date: '2026-11-17',
    title: 'Architecture Diagrams 14 & 15: Auth/Recovery Security & Fellowship/Symposium Guard Topology',
    sections: {
      Added: [
        '**Dedicated Auth, Recovery, Session Revocation & Fellowship Guard Architecture Diagrams (`scripts/generate-architecture-matrix.js`, `docs/ARCHITECTURE.md`, `README.md`)**: Added Diagram `14` mapping Edge proxy refresh exclusions (`src/proxy.ts`, `updateSession`), `/auth/callback` PKCE/OTP origin sanitization, fail-closed `isRecoverySessionAmrVerified` + single-use consumption (`src/lib/auth-recovery.ts`), IP/UA reconciliation, multi-tab session revocation (`BroadcastChannel`, `get_active_sessions`, `revoke_user_session`), and `PENDING_STORE_CLEANUP` teardowns, plus Diagram `15` mapping Reader Circles, Symposiums, Cross-Fellow Marginalia pruning, `/u/[username]` LRU anti-enumeration, and PostgreSQL row triggers (`lookup_scholar_by_username`, `handle_profile_identity_sync`, `enforce_fellowship_update_guard`), expanding `README.md` to `15` interactive diagrams (`ADR-072`, `ADR-073`, `ADR-081`).',
        '**Pass 5 `15`-Diagram Governance Gate (`scripts/verify-build.js`, `AGENTS.md`, `.agents/AGENTS.md`, `docs/DECISIONS.md`)**: Required both new architecture sections inside `requiredArchSections`, bumped `archMermaidCount` minimum to `15`, and synchronized `1`–`15` diagram range references across governance guides (`ADR-073`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.50',
    date: '2026-11-17',
    title: 'Critical Test Suite Hardening, SW VM Coverage & SAST Validator Extraction',
    sections: {
      Added: [
        '**Extracted Stateless SAST Validator Library & Adversarial Unit Suite (`scripts/lib/sast-validators.js`, `scripts/lib/sast-validators.test.ts`, `scripts/verify-build.js`)**: Decoupled `validateNextConfigSecurityHeadersAst`, `validateNextBuildHeaderManifest`, `validatePackageLockAndLifecycle`, `validateGitHubWorkflowSecurity`, and `validateServiceWorkerSecurity` into a Tier-4 contracted library backed by adversarial negative and live-repo clean fixture tests (`ADR-073`, `ADR-081`).',
        '**Sandboxed `public/sw.js` Runtime Execution Suite (`src/components/pwa/ServiceWorkerRegister.test.tsx`)**: Added sandboxed Node `vm` `ServiceWorkerGlobalScope` tests exercising `install` `/_next/static/` and Flight chunk extraction, `activate` stale cache eviction, `CACHE_URLS` origin/`100`-URL sanitization, `/api/` offline `503`, `/read/*` offline shell fallback, and `_rsc`/`RSC: 1` anti-HTML-poisoning guards without loosening `public/**` lint/Knip rules (`ADR-069`, `ADR-081`).',
        '**API, SSR Hook & Cloud Outbox Edge Hardening (`src/app/api/books/route.test.ts`, `src/app/api/books/content/url-validator.test.ts`, `src/app/api/books/content/route.test.ts`, `src/hooks/useNetworkStatus.test.ts`, `src/hooks/useBookshelfCapacity.test.ts`, `src/hooks/usePerformanceTier.test.ts`, `src/lib/annotation-cloud-sync.test.ts`, `src/lib/bookshelf-cloud-sync.test.ts`)**: Added `isHealthy()` rejection fallback (`200` cache / `503` `pool=quotes`), URL canonicalization and mirror `AbortError`/HTML/`15 MB` stream cascade tests, SSR/listener cleanup checks, and cloud session-expiry/sole-shelf deletion tests (`ADR-069`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.49',
    date: '2026-11-17',
    title: 'Mirror-Agnostic Local Cover Caching & Descriptive Security Workflow Naming',
    sections: {
      Fixed: [
        '**Mirror-Agnostic Local IndexedDB Cover Cache, Pre-Mirror Lookup & Global Edge `type=cover` `Vary` (`src/lib/offline-storage.ts`, `src/hooks/useOfflineCoverImage.ts`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/app/api/books/content/route.ts`)**: Upgraded `BookariumOfflineDB` to `DB_VERSION = 2` with a bounded `cover_cache` LRU store (`300` covers / `30d` TTL), synchronous in-memory `coverObjectUrlCache` reuse, eager pre-mirror IndexedDB lookup before starting the 4-host Gutenberg mirror fallback (`aleph` -> `pglaf` -> `readingroo.ms` -> `www.gutenberg.org`), `429`-resilient background warming on `onLoad`, multi-tab `onversionchange` safety, and `Vary: Accept-Encoding` on `type=cover` (`ADR-070`, `ADR-080`).',
      ],
      Changed: [
        '**Distinct Security Workflow Run Names (`.github/workflows/codeql.yml`, `.github/workflows/dependency-review.yml`, `docs/GITHUB_ACTIONS.md`)**: Added top-level `run-name:` templates (`CodeQL SAST (<event> on <branch>)` and `Dependency & License Review (PR #<number>)`) so GitHub Actions security runs stay visually distinct from `CI Pipeline` commit titles in workflow feeds (`ADR-073`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.48',
    date: '2026-11-17',
    title: 'Comprehensive Runtime, AST & Supply-Chain Security Hardening',
    sections: {
      Added: [
        '**Expanded 9-Rule AST SAST, Client Taint & Pillar 1/7 Verifier Gates (`scripts/eslint-rules/bookarium-security.js`, `scripts/eslint-rules/bookarium-security.test.ts`, `scripts/verify-build.js`, `SECURITY.md`)**: Extended Rule 3 (`@/lib/server-rsc-nav`, `node:http(s)`), Rule 4 (constant `new RegExp()` ReDoS), Rule 5 & Pillar 3 (concat/conditional/logical/template/TS-cast/folded JSX `href`/`src`, `data:text/html,`, imperative `setAttribute()`, & `window.open(..., \'_blank\')` `noopener`), Rule 6 (client `useSearchParams()`/`document.referrer` -> `router.push`/`replace` taint exempting static `/path` & `ROUTES.*`, `sanitizeBookFormatUrl`/`stripRecoveryFromRedirectPath` sinks, & `getNodeSanitizedSinks` fix), Rule 7 (arrow/function API handler `buildApiSecurityHeaders()` & `sameSite`/`secure` cookies), standalone `public/sw.js` + `next.config.ts` audits with explicit `ast-parse-error` diagnostics, Babel/manifest header audits, & Pillar 1 workflow gates (`ADR-067`, `ADR-073`, `ADR-080`).',
        '**SHA-Pinned GitHub Actions Workflows, CodeQL & Dependency Review (`.github/workflows/*.yml`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`)**: Pinned all workflow `uses:` steps across all `8` workflows to immutable 40-char commit SHAs and added scheduled/PR CodeQL (`javascript-typescript` + `actions` SARIF) and PR Dependency Review (`high` CVE + `GPL`/`AGPL` license block) workflows (`ADR-073`, `ADR-080`).',
      ],
      Fixed: [
        '**Anti-Clickjacking Header Alignment, CSP `object-src \'none\'` & Strict HTTPS Format URL Sanitization (`next.config.ts`, `src/lib/utils.ts`, `src/lib/utils.test.ts`)**: Aligned `X-Frame-Options` to `DENY` matching CSP `frame-ancestors \'none\'`, added explicit `object-src \'none\'` to CSP without blocking local HTTP `next start`, and exported `sanitizeBookFormatUrl` routing `extractBookFormats` through strict `https:` allowlisting with opt-in `allowBlob: true` for offline cover previews (`ADR-073`, `ADR-080`).',
        '**Service Worker `CACHE_URLS` Sanitization & Protocol-Aware `Secure` Cookies (`public/sw.js`, `src/lib/api-utils.ts`, `src/app/auth/callback/route.ts`, `src/lib/supabase/middleware.ts`, `src/proxy.ts`, `src/lib/api-utils.test.ts`, `src/app/auth/callback/route.test.ts`, `src/lib/supabase/middleware.test.ts`, `src/proxy.test.ts`)**: Added `sanitizePrecacheUrl` + `100`-URL cap restricting `CACHE_URLS` precaching to same-origin non-`/auth/`/non-`/api/` paths, and exported `isHttpsRequest` setting protocol-aware `secure` flags on `AUTH_HINT`, `CLIENT_IP_SYNC`, `GEO_COOKIE_NAME`, and `DEV_OVERRIDE_COOKIE_NAME` cookies (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.47',
    date: '2026-11-16',
    title: 'Public Copyright Governance Clarity & CLI Public-Domain Defense-in-Depth',
    sections: {
      Fixed: [
        '**`/copyright` & `README.md` Governance Clarity and Manual `--ids` / Translation `copyright !== true` Guards (`src/app/copyright/page.tsx`, `src/app/copyright/page.test.tsx`, `scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`, `scripts/ingest-translations.js`, `scripts/ingest-translations.test.ts`, `README.md`)**: Clarified `/copyright` Sections 1/3/4 and `README.md` Section 6 to distinguish internal per-entry RDF `<dcterms:rights>` indexing suppression (`rdf-files.tar.bz2`) from `copyright=false` display/delivery and global US + international `HTTP 451` enforcement, while adding `copyright !== true` checks to manual `--ids` `sync-featured-quotes.js` runs (`🚫 Copyrighted (skipped)`) and `ingest-translations.js` (`filterValidCatalogBookIds` + `WHERE b.copyright = false` SQL seeds) (`ADR-010`, `ADR-074`, `ADR-080`).',
        '**Local-Noon Fake-Timer Pinning Against Midnight Rollover Flakiness (`src/hooks/useReadingTimer.test.ts`, `src/stores/useHabitsStore.test.ts`)**: Pinned fake timers to local noon (`new Date(2026, 10, 16, 12, 0, 0)`) right after `vi.useFakeTimers()` so `305s` streak accumulation and daily immersion assertions stay within a single local calendar day regardless of when verification executes (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.46',
    date: '2026-11-16',
    title: 'RDF Copyright Rights Extraction, PGLAF-First Catalog Feeds & Unified HTTP 451 Enforcement',
    sections: {
      Fixed: [
        '**RDF `<dcterms:rights>` Copyright Tagging, Unified US `HTTP 451` Gatekeeping & Quote-Pool Exclusion (`scripts/sync-gutenberg-catalog.js`, `scripts/sync-gutenberg-catalog.test.ts`, `src/app/api/books/content/route.ts`, `src/app/api/books/content/route.test.ts`, `src/lib/catalog/supabase-provider.ts`, `src/hooks/queries/useBooks.ts`)**: Upgraded `sync-gutenberg-catalog.js` (`parseRdfCatalogSignalsStream`, `isRdfCopyrightedNotice`) to extract `<dcterms:rights>` alongside `<pgterms:downloads>` from `rdf-files.tar.bz2` (flagging copyrighted PG titles as `copyright: true` while preserving cached flags on `--no-rdf`/outages), enabled `copyright === true -> HTTP 451` checks for US + non-US `/api/books/content` text and `type=card` requests, and excluded `copyright === true` entries from `fetchQuoteEnrichedPool`, `readCachedQuoteEnrichedBooks`, `fetchFeaturedQuotesMap`, and `fetchQuoteEnrichedBooks` (`ADR-002`, `ADR-040`, `ADR-080`).',
      ],
      Changed: [
        '**PGLAF-First Catalog Feed Failover, HTML Outage Rejection & Manual `feed_source` Selector (`.github/workflows/catalog-sync.yml`, `scripts/sync-gutenberg-catalog.js`, `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`)**: Prioritized `gutenberg.pglaf.org` -> `aleph.gutenberg.org` -> `www.gutenberg.org` for `rdf-files.tar.bz2` and `pg_catalog.csv.gz` with fast `isHtmlContentType` rejection on outage pages, added `--feed-source` CLI host pinning (`resolveFeedMirrors`), and exposed a `workflow_dispatch` `feed_source` dropdown (`auto`, `gutenberg.pglaf.org`, `aleph.gutenberg.org`, `www.gutenberg.org`) in `catalog-sync.yml` (`ADR-040`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.45',
    date: '2026-11-16',
    title: 'Cross-OS Deterministic AST Doc-Sync & Mirror-First Online Cover Resilience',
    sections: {
      Fixed: [
        '**Cross-OS Deterministic AST Consumer Ordering & LF-Normalized File Sizing (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`)**: Added binary `compareCodepoint()` directory/caller sorting across `getAllSourceFiles` and `analyzeDependencyGraph` (`consumedBy`, `runtimeConsumedBy`, `typeOnlyConsumedBy`) and `getDeterministicTextOrBinaryBytes()` LF byte normalization for text seed/public assets so Windows and Ubuntu CI generate byte-for-byte identical `docs/ARCHITECTURE.md` and `docs/SYSTEM_CONTRACTS.md` outputs (`ADR-081`).',
        '**Mirror-First Online Cover Fallback, CSP `img-src` Allowlisting & HTML Outage Guard (`next.config.ts`, `src/hooks/useOfflineCoverImage.ts`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/app/api/books/content/route.ts`)**: Upgraded online book cards (`BookCard`, `BookmarkCard`, `BookPreviewModal`) to resolve Gutenberg cover artwork mirror-first (`aleph.gutenberg.org` -> `gutenberg.pglaf.org` -> `gutenberg.readingroo.ms` -> `www.gutenberg.org`) via `resolveGutenbergCoverCandidates` and expanded `next.config.ts` `img-src`/`remotePatterns`, while rejecting HTTP `200` `text/html` outage pages inside `/api/books/content` (`ADR-070`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.44',
    date: '2026-11-16',
    title: 'CI Live AST Timeout Fix, Coverage Hardening & Zero-Debt Doc-Sync Polish',
    sections: {
      Fixed: [
        '**CI Full-Repo AST Test Splitting & Pass 5 Cross-Boundary Reuse (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/verify-build.js`, `docs/DECISIONS.md`)**: Split live Tier-1..Tier-4 contract validation and 17-map `findOrphanedGeneratorLookupKeys` checks into independent tests with `45_000`ms per-test timeouts across all 4 live AST scans to prevent shared GitHub Actions `15_000`ms runner timeouts, and added `{ crossBoundaryCatalog }` reuse inside Pass 5 (`ADR-081`).',
      ],
      Added: [
        '**Collections Controller & Canonical Annotator Edge Coverage (`src/hooks/usePersonalCollectionsController.test.ts`, `src/lib/reader-annotator.test.ts`)**: Added behavioral tests for desktop toolbar direction promotion on `favorites`, drawer/clear preset reset edges, downloaded-favorites empty copy, page-overflow clamping, curly single-quote canonical matching, trimmed-needle fallback, and overlap containment guards (`ADR-019`, `ADR-080`).',
      ],
      Changed: [
        '**Zero-Debt Doc-Sync Regex Fix & Static Prose Deduplication (`scripts/generate-quality-report.js`, `scripts/generate-contracts-docs.js`, `README.md`, `docs/PIPELINE_GUIDE.md`, `docs/DECISIONS.md`, `AGENTS.md`, `.agents/AGENTS.md`)**: Fixed the backticked README ADR-count auto-sync regex in `scripts/generate-quality-report.js`, trimmed stale hardcoded tier/ADR prose in `README.md` and duplicate CLI parameter tables in `README.md` & `docs/PIPELINE_GUIDE.md` to canonical runbook links, and documented the symbol-anchored `@invariant` authoring rule (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.43',
    date: '2026-11-16',
    title: 'Tier-4 Behavioral Contracts for Gutenberg Parser/Worker, Reader Geometry & CLI/SAST Pipelines',
    sections: {
      Added: [
        '**Tier-4 Gutenberg Parser, Web Worker & Reader Geometry/Session Contracts (`src/lib/gutenberg-parser.ts`, `src/lib/gutenberg/segmentation.ts`, `src/lib/gutenberg/pagination.ts`, `src/lib/gutenberg/passages.ts`, `src/lib/gutenberg/reflow.ts`, `src/workers/gutenberg.worker.ts`, `src/lib/reader-annotator.ts`, `src/lib/reader-bookmark-geometry.ts`, `src/hooks/reader/useReaderSession.ts`, `src/hooks/reader/useContinueReadingLedger.ts`)**: Seeded pure `@module` JSDoc `@scope`/`@invariant`/`@rationale`/`@adr` contracts locking Gutenberg license retention, whole-word/sentence page boundaries, typographic dash/verse reflow rules, off-thread Web Worker safety (`100%` `Web Workers` coverage), canonical annotation indexing, and reflow-resilient bookmark row geometry (`ADR-017`, `ADR-081`).',
        '**Tier-4 CLI Ingestion, CDN Purge, SAST/AST Pipelines & Parser-Doc Filter (`scripts/ingest-catalog.js`, `scripts/ingest-translations.js`, `scripts/purge-vercel-cache.js`, `scripts/eslint-rules/bookarium-security.js`, `scripts/lib/ast-parser.js`, `scripts/generate-parser-docs.js`, `scripts/generate-contracts-docs.js`, `scripts/verify-build.js`)**: Exported `TIER_4_CONTRACTED_MODULES` (`15` modules), expanding `PROTECTED_CONTRACTED_MODULES` to `61` guarded modules across Pass 5, and added JSDoc contract-block filtering in `generate-parser-docs.js` so `docs/GUTENBERG_PARSER.md` API tables stay cleanly separated (`ADR-073`, `ADR-081`).',
      ],
      Fixed: [
        '**Pipeline Runbook & Architecture Script Registry Parity (`docs/PIPELINE_GUIDE.md`, `scripts/generate-architecture-matrix.js`)**: Updated `scriptMetaMap[\'scripts/ingest-catalog.js\']` (`fs`, `path`, `https`, `child_process`, curated SQL seed generation) and synchronized [`docs/PIPELINE_GUIDE.md`](docs/PIPELINE_GUIDE.md) (`npm run catalog:ingest` + the CI `git diff --exit-code` deterministic doc-sync step) with [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.42',
    date: '2026-11-16',
    title: 'Tier-3 Behavioral Contracts for Hooks, Queries, Supabase SSR/Middleware & API/Geo Guards',
    sections: {
      Added: [
        '**Tier-3 Cross-Boundary Hooks & React Query Contracts (`src/hooks/useOfflineBooks.ts`, `src/hooks/queries/useBooks.ts`, `src/hooks/queries/useBookContent.ts`, `src/hooks/queries/useBookTranslations.ts`, `src/hooks/useAccountSecurityActions.ts`, `src/hooks/useNetworkStatus.ts`, `src/hooks/useBookPassageShuffle.ts`, `src/hooks/useCollectionAutoHeal.ts`)**: Seeded pure `@module` JSDoc `@scope`/`@invariant`/`@rationale`/`@adr` contracts locking `networkMode: \'always\'`, IndexedDB placeholder healing, `CustomEvent`/`BroadcastChannel` session sync, SSR-safe connectivity snapshots, and `1500ms` quote-pool settle guards (`ADR-070`, `ADR-081`).',
        '**Tier-3 Supabase SSR/Middleware, Auth Callback, API & Geo/Metadata Contracts (`src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/middleware.ts`, `src/app/auth/callback/route.ts`, `src/app/api/books/translations/route.ts`, `src/app/api/books/content/metadata-cache.ts`, `src/lib/country-resolver.ts`, `src/lib/safe-storage.ts`, `src/lib/book-metadata.ts`, `scripts/lib/ast-parser.js`, `scripts/generate-contracts-docs.js`, `scripts/verify-build.js`)**: Exported `TIER_3_CONTRACTED_MODULES` (`17` modules), expanding `PROTECTED_CONTRACTED_MODULES` to `46` protected modules (`100%` Edge Proxy & API Routes coverage) enforced by Pass 5 (`ADR-073`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.41',
    date: '2026-11-16',
    title: 'Tier-2 Store & Sync Contracts, 17-Map Orphan Audit & CI Deterministic Doc-Sync Guard',
    sections: {
      Added: [
        '**Tier-2 Behavioral Contracts Across All `10` Zustand Stores & Cloud Sync / Security Guards (`src/stores/useBookshelfStore.ts`, `src/stores/useFellowshipStore.ts`, `src/stores/useAnnotationStore.ts`, `src/stores/useHabitsStore.ts`, `src/stores/useAccoladesStore.ts`, `src/stores/useJurisdictionStore.ts`, `src/stores/usePreferencesStore.ts`, `src/stores/useThemeStore.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/lib/annotation-cloud-sync.ts`, `src/lib/fellowship-cloud-sync.ts`, `src/lib/reader-cloud-sync.ts`, `src/lib/preferences-sync.ts`, `src/lib/auth-recovery.ts`, `src/lib/redirect-sanitizer.ts`, `src/lib/rate-limiter.ts`, `src/app/api/books/content/url-validator.ts`, `scripts/lib/ast-parser.js`, `scripts/generate-contracts-docs.js`, `scripts/verify-build.js`)**: Seeded pure JSDoc `@scope`/`@invariant`/`@rationale`/`@adr` contracts across `17` additional core modules, expanding `PROTECTED_CONTRACTED_MODULES` (`TIER_1_CONTRACTED_MODULES` + `TIER_2_CONTRACTED_MODULES`) to `29` protected modules (`10/10` Zustand store parity) compiled into `docs/SYSTEM_CONTRACTS.md` and guarded by Pass 5 (`ADR-072`, `ADR-081`).',
      ],
      Changed: [
        '**Content-Idempotent Doc Generators & CI Deterministic Doc-Sync Guard (`.github/workflows/ci.yml`, `scripts/generate-architecture-matrix.js`, `scripts/generate-parser-docs.js`, `scripts/generate-contracts-docs.js`, `scripts/generate-roadmap.js`, `scripts/generate-changelog.js`, `docs/GITHUB_ACTIONS.md`)**: Added `✔ [IDEMPOTENT]` skip-if-unchanged write guards (normalizing `Last Synchronized` date lines so UTC midnight rollovers cause zero spurious diffs), dynamic `workflowCount` interpolation in `generate-architecture-matrix.js`, and a `git diff --exit-code` CI gate verifying all `10` deterministic AST/SemVer/contract artifacts remain synchronized after `npm run verify:build` (`ADR-081`).',
      ],
      Fixed: [
        '**Full `17`-Map Generator Orphan Validation, Workflow Count Parity & `roleMap` Cleanup (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/verify-build.js`, `scripts/generate-quality-report.js`, `.agents/AGENTS.md`, `AGENTS.md`)**: Extended `findOrphanedGeneratorLookupKeys` to audit all `14` lookup maps in `scripts/generate-architecture-matrix.js` plus `varMetaMap`, `workerRoleMap`, and `roleMap` (`17` total), pruned `3` obsolete App Router icon entries surfaced by `roleMap` verification, enforced reverse `.github/workflows/*.yml` and `"all N workflows"` parity in Pass 5, and synchronized governance protocols (`ADR-080`, `ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.40',
    date: '2026-11-16',
    title: 'AST-Compiled Code Contracts, Behavioral Invariants & 18-Doc Governance Pipeline',
    sections: {
      Added: [
        '**AST Behavioral Contracts Engine & Living `docs/SYSTEM_CONTRACTS.md` (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-contracts-docs.js`, `package.json`, `docs/DECISIONS.md`)**: Exported `extractBehavioralContractsCatalog`, `parseJsDocContractTags`, `TIER_1_CONTRACTED_MODULES`, and `CONTRACT_LAYER_ORDER` to compile module-level and symbol-level `@scope`, repeatable `@invariant`, `@rationale`/`@why`, and `@adr` JSDoc tags across all `src/` and `scripts/*.js` modules into `docs/SYSTEM_CONTRACTS.md` (`npm run docs:contracts` & `docs:sync`), enriched with live caller blast radius, cross-boundary touchpoints, 1:1 test metrics, and an AST-ranked pending priority queue (`ADR-081`).',
        '**Tier-1 Cross-Boundary Invariant Rollout (`src/proxy.ts`, `src/app/api/books/**`, `src/lib/**`, `src/stores/**`, `scripts/sync-*.js`)**: Seeded non-breaking JSDoc `@scope`/`@invariant`/`@rationale`/`@adr` contracts across 12 foundational modules covering Edge SSR/CDN caching, fail-closed `503`/`451` routes, Berne copyright statutes, 78k-row PostgreSQL index constraints, IndexedDB placeholder healing, coalesced 7-store cloud sync, pre-null auth teardown, reader bookmark dirty tracking, and PGLAF mirror/catalog sync (`ADR-081`).',
      ],
      Changed: [
        '**18-Doc Pass 4/5 Contract Verification, Pre-Commit Auto-Staging & Rule Synchronization (`scripts/verify-build.js`, `.husky/pre-commit`, `scripts/generate-architecture-matrix.js`, `scripts/generate-quality-report.js`, `AGENTS.md`, `.agents/AGENTS.md`, `README.md`, `docs/PIPELINE_GUIDE.md`, `DEVELOPMENT.md`, `CONTRIBUTING.md`, `docs/GITHUB_ACTIONS.md`, `.github/pull_request_template.md`)**: Integrated `generate-contracts-docs.js` into Pass 4 and `.husky/pre-commit`, updated mandatory governance checks from 17 to 18 docs, enforced zero JSDoc contract parse/placeholder errors, valid `ADR-XXX` links, and Tier-1 preservation in Pass 5, and synchronized all developer, agent, and PR guides (`ADR-081`).',
        '**Circular Cross-Reference Hardening & Stale Comment Remediation (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/verify-build.js`, `scripts/sync-featured-quotes.js`, `src/types/book.types.ts`, `.agents/AGENTS.md`, `AGENTS.md`)**: Added `findOrphanedGeneratorLookupKeys` to detect stale keys across `generate-architecture-matrix.js` registries and `varMetaMap`, extended Pass 5 to verify live `src/`/`scripts/` file paths across all governance docs/runbooks plus Tier-1/contracted edit advisories, updated Inter-Reference Matrix deletion/renaming & 18-doc contract rules, and refreshed stale comments in `sync-featured-quotes.js` and `book.types.ts` (`ADR-081`).',
      ],
    },
  },
  {
    version: '2.9.39',
    date: '2026-11-16',
    title: 'Drawer-Orthogonal Bookshelf Favorites Filter & AST/Architecture Engine Hardening',
    sections: {
      Added: [
        '**Cross-Boundary AST Interconnectivity & CommonJS Script Dependency Graph (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `scripts/verify-build.js`)**: Added `extractCrossBoundaryCouplingCatalog` and `analyzeScriptsDependencyGraph` to extract Supabase `.from()`/`.rpc()` callers, internal `/api/*` & `/auth/callback` callers, `CustomEvent`/`BroadcastChannel` emitters & subscribers, shared `STORAGE_KEYS.*`/Cookie/IndexedDB bridges, runtime vs. `_(type)_` edges, and `scripts/*.js` `require()` graphs into `docs/ARCHITECTURE.md`—fixing Diagram 4 `bookarium:offline-updated` / `bookarium:offline-downloading` / `bookarium:book-link-copied` event drift with Pass 5 validation (`ADR-080`).',
      ],
      Changed: [
        '**Monochrome Orthogonal `Favorites` Switch in Bookshelf Filter Drawer (`src/lib/book-sorting.ts`, `src/hooks/usePersonalCollectionsController.ts`, `src/components/presentation/CollectionFilterDrawer.tsx`, `src/app/page.tsx`, `docs/DECISIONS.md`)**: Kept `\'favorites\'` inside the desktop `Sort bookshelf` dropdown (`BOOKSHELF_BASE_SORT_OPTIONS`) while exporting `BOOKSHELF_DRAWER_SORT_OPTIONS` so `CollectionFilterDrawer` omits `\'favorites\'` from `Sort By` and renders a dedicated monochrome, iconless `Filter` -> `Favorites (N)` `role="switch"` chip (`filter-favorites-only-btn`) composable with any Shelf, `Downloaded`, `Title`/`Author`/`Progress`/`Date Added` sort, and Asc/Desc direction—with synchronized top-bar preset promotion, deduplicated `bookshelfActiveFilterCount`, and matching test coverage (`ADR-066`, `ADR-071`, `ADR-080`).',
      ],
      Fixed: [
        '**AST Parser, Architecture Generator & Pass 5 Verification Hardening (`scripts/lib/ast-parser.js`, `scripts/lib/ast-parser.test.ts`, `scripts/generate-architecture-matrix.js`, `scripts/generate-quality-report.js`, `scripts/verify-build.js`)**: Fixed Pass 5\'s silent `circularHealth.hasCycles` check (`detectCircularDependencies` now returns `hasCycles: cycles.length > 0`), added Babel AST parse-error reporting (`getAstParseErrors`) and enforceable architectural layer boundaries (`detectLayerViolations` across `src/components/ui/**` and `src/lib/**`), upgraded props (`TSInterfaceDeclaration.extends` + `TSIntersectionType`), route HTTP methods (`PATCH`/`HEAD`/`OPTIONS`/`export const`), `persist` store keys, `workerRoleMap`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, shared `extractSqlSchemaEntities`, AST test extraction (`extractTestsFromSourceAst`), dynamic `scripts/*.js` / `scriptSuiteMetaMap` / `isWeeklySundayCron` scanning, explicit layer-boundary & Pass 5 doc parity (`CONTRIBUTING.md`, `PIPELINE_GUIDE.md`, `ARCHITECTURE.md`), and placeholder guards alongside 6 hermetic tests (`258` suites) (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.38',
    date: '2026-11-16',
    title: 'Bookshelf Favorites Filter, UI Decluttering & GitHub Issue Template Fixes',
    sections: {
      Fixed: [
        '**Bookshelf Filter Drawer Default-Shelf Leak (`src/hooks/usePersonalCollectionsController.ts`)**: Filtered `shelf.is_default` rows out of `bookshelfDrawerShelves` so raw database default-shelf labels (e.g. a legacy `"Favorites"` name on `is_default: true`) no longer duplicate `All Books` or snap back to `General` when tapped (`ADR-066`, `ADR-080`).',
        '**GitHub Issue Template YAML Quoting & Missing Cross-Platform Domains (`.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `.github/ISSUE_TEMPLATE/good_first_issue.yml`)**: Quoted `: ` device strings in `bug_report.yml` to prevent YAML map rendering (`{"PC / Laptop (Desktop Browser" => ...}`), added `All Devices / Platform-Agnostic`, `All Orientations / Not Layout-Specific`, and `Affected Area / View`, and expanded `feature_request.yml` (`Proposal Category`, Global UI, Account `/account`, Personal Collections, CI/Docs) and `good_first_issue.yml` (`ADR-080`).',
      ],
      Added: [
        '**Sort-Integrated Bookshelf `Favorites` Preset & Filter-Placement Policy (`src/lib/book-sorting.ts`, `src/hooks/usePersonalCollectionsController.ts`, `src/components/presentation/BookGrid.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/app/page.tsx`, `docs/DECISIONS.md`)**: Added `\'favorites\'` to `BOOKSHELF_SORT_OPTIONS` and `BOOKSHELF_BASE_SORT_OPTIONS` alongside `\'downloaded\'` (`isDirectionDisabled: true`), filtering the active shelf (`General`, `Downloaded`, or custom shelf) to favorited volumes (`Saved ∩ Favorited`) via both desktop `Sort bookshelf` and mobile `CollectionFilterDrawer` `Sort By` chips with zero extra toolbar chrome, contextual `"No favorited volumes on ..."` / `"Show All Shelf Books"` recovery, and a documented Filter Placement & Conflict-Notification Policy (`ADR-066`, `ADR-071`, `ADR-080`).',
      ],
      Removed: [
        '**Redundant Bookshelf `Guest Mode` Bar & `/account` Breadcrumb Row (`src/components/presentation/BookshelfRack.tsx`, `src/app/account/page.tsx`)**: Removed the inline shelf-bar `Guest Mode` + `Sign In` chip in `BookshelfRack` (retaining empty-shelf `"Sign In"` and global `Navbar` `Sign In`) and removed the redundant `Back to Library` link + `Bookarium Account` pill directly beneath `<Navbar activeView="account" />` on `/account` (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.37',
    date: '2026-11-16',
    title: 'Statement Coverage Margin Hardening & Living Telemetry Sync',
    sections: {
      Changed: [
        '**Global V8 Statement Coverage Margin Hardening (`95.04%` -> `95.98%`, `257` Suites / `2,629` Tests)**: Expanded 8 existing 1:1 co-located Vitest suites (`session-device-parser.test.ts`, `notebook-sorting.test.ts`, `ReaderShareModal.test.tsx`, `BookmarksView.test.tsx`, `NotebookView.test.tsx`, `useAuthStore.test.ts`, `supabase-provider.test.ts`, `useAccountSecurityActions.test.ts`) with zero runtime or threshold modifications, adding `+165` covered statements (`16,888 / 17,595` statements, `97.20%` lines, `95.12%` functions, `88.34%` branches) covering auth reload cleanup/token refresh, catalog LRU/TTL/backfill/translation error recovery, mobile dock/drawer controls, share/clipboard fallbacks, and cross-tab session BroadcastChannel guards (`ADR-071`, `ADR-073`, `ADR-080`).',
        '**Automated `docs/GITHUB_ACTIONS.md` Release Tag Sync & Live Quality Telemetry (`scripts/generate-changelog.js`, `scripts/generate-architecture-matrix.js`, `docs/PIPELINE_GUIDE.md`)**: Extended `syncReleaseVersionFiles()` in `scripts/generate-changelog.js` to keep the `docs/GITHUB_ACTIONS.md` `workflow_dispatch` default `tag` synchronized with `RELEASES[0].version`, updated `generate-architecture-matrix.js` fallback counts and `purposeMap`, and recompiled all living quality/coverage badges and reports via `npm run docs:sync` (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.36',
    date: '2026-11-15',
    title: 'Atomic Auth Session Teardown & Reload-Safe Store Cleanup',
    sections: {
      Fixed: [
        '**Atomic Pre-Null Session Teardown & Full Cookie-Clearance Reset (`src/stores/useAuthStore.ts`, `src/lib/sync-utils.test.ts`, `src/stores/useAuthStore.test.ts`)**: Updated `verifyActiveCloudSession` so dead sessions with cleared `sb-*-auth-token` cookies execute coalesced `resetClientAuthState(..., { wipeDeviceStorage: false })` instead of bare `setState({ user: null })`, and ordered non-wipe `resetClientAuthState` teardowns to clear all user collections (`Bookshelf`, `Favorites`, `Notes`, `Habits`, `Accolades`, `Fellowship`, and `Reader` bookmarks) before persisting `user: null` while preserving IndexedDB `offline_books` (`Downloaded` shelf) (`ADR-005`, `ADR-072`, `ADR-080`).',
        '**Durable Reload-Safe Store Cleanup Completion (`src/config/site-config.ts`, `src/config/site-config.test.ts`, `src/stores/useAuthStore.ts`)**: Added `STORAGE_KEYS.PENDING_STORE_CLEANUP` (`bookarium-pending-store-cleanup`) stamped synchronously across `resetClientAuthState` and `onAuthStateChange` transitions (`\'session\'` vs. `\'wipe\'`), coalescing overlapping `clearLocalUserStores` runs (including upgrade-to-`wipe`) and finishing interrupted reloads inside `initializeAuth()` (`checkInitialUser()`) without affecting anonymous guests or offline signed-in sessions (`ADR-005`, `ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.35',
    date: '2026-11-15',
    title: 'Zero-Drift Custom-Domain Origin Normalization, Email-Free Public UA & Portable CLI Origin Parity',
    sections: {
      Changed: [
        '**Normalized Custom-Domain & Vercel Primary-Domain Origin Resolution (`src/config/site-config.ts`, `src/config/site-config.test.ts`, `.env.example`, `.github/ISSUE_TEMPLATE/bug_report.yml`)**: Added `normalizeSiteOrigin`, `resolveSiteUrl`, `resolveSiteHost`, `SITE_CONFIG.SITE_HOST`, and email-free `SITE_CONFIG.PUBLIC_USER_AGENT` (`buildDescriptiveUserAgent(..., false)`), resolving `NEXT_PUBLIC_SITE_URL` -> `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL` -> SSR-only `VERCEL_PROJECT_PRODUCTION_URL` -> `https://bookarium.vercel.app` without hardcoding domains, clearing `.env.example` default `NEXT_PUBLIC_SITE_URL`, and updating `bug_report.yml` (`ADR-080`).',
        '**Canonical Share Links, OpenGraph Reading Card Host & CLI Origin Parity (`src/app/api/books/content/route.ts`, `src/lib/reading-card-export.ts`, `src/components/reader/ReaderShareModal.tsx`, `scripts/ingest-catalog.js`, `scripts/ingest-translations.js`, `scripts/sync-featured-quotes.js`, `scripts/sync-gutenberg-catalog.js`)**: Wired `SITE_CONFIG.SITE_HOST` into stateless `type=card` OpenGraph PNG cards, `renderReadingCardToCanvas` defaults, and `ReaderShareModal` via `resolveCanonicalShareOrigin` (eliminating `bookarium.vercel.app` fallbacks), and added shared `resolveSiteOriginFallback(env)` across all 4 CLI ingestion/sync engines with 1:1 Vitest coverage (`ADR-080`).',
        '**Living Architecture, Governance & Deployment Guides (`docs/DECISIONS.md`, `scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `DEVELOPMENT.md`, `README.md`)**: Synchronized custom-domain origin fallback contracts, injected `(env = process.env | loadEnv())` CLI env-var consumer extraction (`ast-parser.js`), `/copyright` & CLI origin matrix descriptions (`generate-architecture-matrix.js`), `SITE_CONFIG.SITE_HOST` reading-card footers, Supabase Auth callback redirect URL examples, and relative copyright policy links across `docs/DECISIONS.md` (`ADR-080`), `DEVELOPMENT.md`, and `README.md` (`ADR-080`).',
      ],
      Fixed: [
        '**Dynamic Email-Free Public User-Agent Disclosure on `/copyright` (`src/app/copyright/page.tsx`, `src/app/copyright/page.test.tsx`)**: Replaced the legacy static `Bookarium/2.8.1 (+https://github.com/calin-m/Bookarium)` User-Agent disclosure on `/copyright` with `{SITE_CONFIG.PUBLIC_USER_AGENT}`, preserving full domain portability while ensuring `GUTENBERG_CONTACT_EMAIL` is never emitted in public client HTML (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.34',
    date: '2026-11-15',
    title: 'Vercel Edge Cache Tag Purge Integration, Partial-Index Out-of-Window Quote Pruning & Option-A Pool Telemetry',
    sections: {
      Added: [
        '**Vercel Edge Cache Tag Headers (`Vercel-Cache-Tag`)**: Added opt-in Edge cache tags (`quotes`, `catalog`, or `catalog,quotes` on `GET /api/books`, and `translations` on `GET /api/books/translations`) strictly on cacheable `200` database responses while omitting tags on curated `cache` fallbacks and `no-store` errors (`src/app/api/books/route.ts`, `src/app/api/books/translations/route.ts`, `ADR-080`).',
        '**Edge Tag Purge CLI & Selective Manual Workflow (`scripts/purge-vercel-cache.js`, `.github/workflows/cache-purge.yml`)**: Implemented `purgeVercelEdgeCache` (`parsePurgeCliArgs`, `buildVercelCachePurgeUrl`, `appendPurgeStepSummary`) calling Vercel\'s `dangerously-delete-by-tags` endpoint with bounded `429`/`Retry-After`/`5xx` retries, `$GITHUB_STEP_SUMMARY` reporting, and clean `exit 0` skipping when `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` are unset; wired post-ingestion purges at the end of live `.github/workflows/catalog-sync.yml` (`catalog,quotes,translations`), `quotes-sync.yml` (`quotes`), and `translations-sync.yml` (`translations`) alongside a dedicated manual `workflow_dispatch`-only `.github/workflows/cache-purge.yml` (unchecked-by-default tag checkboxes with a fail-fast empty-selection guard, `target`, `dry_run`, zero `npm ci`) and 1:1 `scripts/purge-vercel-cache.test.ts` coverage (`ADR-080`).',
        '**Dedicated GitHub Actions Operator Runbook (`docs/GITHUB_ACTIONS.md`) & Pass 5 Workflow Parity Gate**: Authored a comprehensive runbook covering all 6 `.github/workflows/*.yml` workflows (`catalog-sync`, `quotes-sync`, `translations-sync`, `cache-purge`, `ci`, `release`) and `.github/dependabot.yml` with triggers, permissions, secrets, `catalog-cache` setup, `workflow_dispatch` inputs, and local CLI commands, cross-linked across core guides (`README.md`, `DEVELOPMENT.md`, `CONTRIBUTING.md`, `docs/PIPELINE_GUIDE.md`, `docs/ARCHITECTURE.md`) and enforced via `Pass 5` 1:1 workflow/cron parity and 17-doc governance checks (`scripts/verify-build.js`, `ADR-080`).',
      ],
      Changed: [
        '**Full Partial-Index Out-of-Window Quote Discovery (`scripts/sync-featured-quotes.js`)**: Added `fetchAllQuotedBookIds` (scanning partial index `idx_books_with_quotes_popular` across the entire table in 1,000-row ID pages) and `resolveBookMetadataByIds` so out-of-window quoted volumes beyond Top 500 Popular or Rolling 64 Recent are discovered deterministically regardless of `quote-diff.json` boundaries (`ADR-080`).',
        '**Option-A 1-for-1 Pool Pruning (`computeOutOfWindowPrunePlan`, `2,000` Default Cap) & Visibility**: Retained `popularDeficit` most-popular demoted books as 1-for-1 backfill while Top 500 fills, pruning least-popular surplus (`download_count ASC, id ASC`) and oldest Recent > 64 overflow (`id ASC`) up to `DEFAULT_MAX_PRUNE_PER_RUN = 2000` (`--max-prune=<N>`, `50ms` inter-chunk yield past `500` IDs), and exposed pruned counts/causes/titles across console (`[Prune i/N ...]`, `• Purge Status:`, `• Out-of-Window:`) and `$GITHUB_STEP_SUMMARY` (`Out-of-Window (Pruned)` & `🧹 Pruned`) (`ADR-080`).',
        '**Environment Guides, Architecture Diagrams & Stage-4 Governance Matrix Synchronization**: Documented `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, and optional `VERCEL_TEAM_ID` across `.env.example`, `DEVELOPMENT.md`, `docs/PIPELINE_GUIDE.md`, and `README.md`, registered `purge-vercel-cache.js` and `cache-purge.yml` in `scripts/verify-build.js`, `scripts/lib/ast-parser.js`, and `scripts/generate-architecture-matrix.js` (Diagrams `1/8/10/12/13`, contracts, and caching TTL/`Vary` specs), aligned `scripts/generate-roadmap.js` + `docs/DECISIONS.md` (`257` suites, `ADR-080`), and codified the explicit Stage-4 Plan Completeness Contract, `.github/workflows/*.yml` Impact Row, and separated `generate-architecture-matrix.js` / `ast-parser.js` map inventory in `AGENTS.md` and `.agents/AGENTS.md`.',
      ],
    },
  },
  {
    version: '2.9.33',
    date: '2026-11-14',
    title: 'Remote Session Revocation Enforcement, Browser IP/UA Reconciliation & Cross-Tab Security Sync',
    sections: {
      Security: [
        '**Automatic Remote Session Revocation Enforcement (`verifyActiveSessionValidity`)**: Added coalesced `10,000ms`-throttled session validation (`useAuthStore.ts`) wired into `Providers` (`src/app/providers.tsx`, `ADR-080`, `ADR-005`) on `online`, `visibilitychange` (`visible`), and a visible-only `60,000ms` interval so externally revoked or expired sessions (`400/401/403 session_not_found`) tear down signed-in state cleanly via `resetClientAuthState` across sibling tabs without logging users out on transient offline/`5xx` errors.',
        '**Strict Session RPC & Dead-Session Verification (`revokeSession`, `listActiveSessions`, `signOutOtherDevices`)**: Hardened `revokeSession` (`useAuthStore.ts`, `ADR-080`) to reject explicit `false` returns from `revoke_user_session` with an already-ended recovery notice that refreshes Security sessions while preserving the error banner, and updated `listActiveSessions` + `signOutOtherDevices` to invoke `verifyActiveSessionValidity({ force: true })` whenever `isCurrent` is missing or empty so revoked tabs never remain signed in on stale JWTs.',
      ],
      Fixed: [
        '**Immediate Vercel Browser IP & Sanitized `User-Agent` Reconciliation**: Exported Edge/client-safe `sanitizeForwardedUserAgent` from `src/lib/supabase/client.ts` (avoiding `next/headers` leaks into `src/proxy.ts` via `middleware.ts`), forwarded sanitized `User-Agent` headers in `src/lib/supabase/server.ts`, `/auth/callback`, and `updateSession` (`src/lib/supabase/middleware.ts`), and stamped ephemeral `bookarium-client-ip-sync` (`STORAGE_KEYS.CLIENT_IP_SYNC`) on non-recovery exchanges and rotated `sb-*-auth-token` SSR refreshes so `reconcileClientSessionOrigin()` updates AWS egress `18.x` IPs and `"Browser session"` UAs to the reader\'s real browser immediately on mount (skipping offline and recovery flows).',
      ],
      Changed: [
        '**Cross-Tab Security Sync, Browser Classification & Honest Modal Disclosures**: Added sender-filtered `BroadcastChannel(\'bookarium-sessions-sync\')` and `bookarium:auth-token-refreshed` live refresh listeners in `useAccountSecurityActions.ts` (`ADR-080`) without same-tab echo loops, expanded `parseSessionDevice` (`src/lib/session-device-parser.ts`) for `EdgA/`, `Vivaldi/`, and `DuckDuckGo/`, clarified remote logout timing in `AccountSecuritySection` confirmation modals, and displayed contextual duplicate-device hints when multiple sessions share a device label and masked IP.',
        '**Living Architecture Diagrams, Governance Metrics & Decision Ledger Restoration (`scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `README.md`, `.agents/AGENTS.md`)**: Synchronized C4/Event-Bus/Failure-Mode/Trust-Zone diagrams and `bookarium-consumed-recovery` storage erasure matrices across `v2.9.32` recovery and `v2.9.33` session workflows, aligned `README.md` (`7-Store`, `47` RLS policies) and `.agents/AGENTS.md` (`9` functions/triggers) metrics, and restored `docs/DECISIONS.md`\'s Decommissioned Decisions Ledger (`ADR-080`).',
      ],
    },
  },
  {
    version: '2.9.32',
    date: '2026-11-14',
    title: 'Fail-Closed Password Recovery Verification & Cross-Device PKCE Recovery Feedback',
    sections: {
      Security: [
        '**Fail-Closed Account Recovery Mode Verification (JWT AMR & Single-Use Consumption)**: Hardened `/account?recovery=true` handling so bare URL query strings never bypass `Current Password` re-authentication alone (`src/lib/auth-recovery.ts`, `src/stores/useAuthStore.ts`, `src/app/account/page.tsx`, `ADR-080`). Added `verifyPasswordRecoverySession` to validate Supabase signed JWT `amr` claims (`recovery` or post-`recovery_sent_at` `otp` within the `3600s` recovery TTL), refresh `recovery_sent_at` via `supabase.auth.getUser()` when absent, track consumed recovery timestamps per user in `sessionStorage`/memory, and strip spoofed or expired `?recovery=true` parameters.',
        '**Strict Recovery Query Scoping on Auth Callback**: Added `stripRecoveryFromRedirectPath` and `isRecoveryRedirectPath` (`src/lib/redirect-sanitizer.ts`) and updated `/auth/callback` (`src/app/auth/callback/route.ts`, `ADR-080`) so `?recovery=true` is forwarded solely when `verifyOtp` executes `type=recovery` or PKCE `exchangeCodeForSession` returns `data.redirectType === \'recovery\'`, stripping `recovery` from non-recovery logins and signups while preserving intentional `localhost` development redirects in `resolveCanonicalAuthOrigin`.',
      ],
      Fixed: [
        '**Cross-Device PKCE Password Recovery Guidance & Development Setup Notes**: Updated `/auth/callback` (`src/app/auth/callback/route.ts`) and root `Providers` (`src/app/providers.tsx`, `ADR-080`) so PKCE verifier mismatches originating from password resets (`isRecoveryRedirectPath(next)`) route to `/?auth_notice=recovery_cross_device` and open `AuthModal` directly in `forgot_password` mode with device-continuity instructions instead of a misleading `email_verified` banner, alongside optional `token_hash` template guidance in `DEVELOPMENT.md`.',
      ],
    },
  },
  {
    version: '2.9.31',
    date: '2026-11-14',
    title: 'Deterministic Catalog Pagination, Bookshelf Spine Isolation & Complete Gutendex Decommission',
    sections: {
      Fixed: [
        'Deterministic Catalog Sub-Pagination & Jurisdictional Cache Key Isolation (`src/lib/catalog/supabase-provider.ts`, `src/hooks/queries/useBooks.ts`, `src/hooks/useCatalogFilters.ts`, `src/app/page.tsx`, `ADR-080`): Added `effectiveCountry` to TanStack Query keys (`["books", params, effectiveCountry]`), preserved `?page=2` SSR-to-mobile hydration in `useCatalogFilters`, upgraded `SupabaseCatalogProvider` to exact `limit + 1` probing with bounded backfill (`MAX_BACKFILL_ITERATIONS = 5`), and clamped overshoot sub-pages deterministically via `batchStartPage + lastPopulatedOffset`.',
        'Personal `BookshelfRack` Filter Isolation in Catalog Spine Mode (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/BookGrid.tsx`, `ADR-080`): Scoped `effectiveIsViewingDownloaded` and active custom shelf item filters strictly on `showShelfControls` (`showShelfControls ?? (activeView === "bookshelf")`), preventing active `__downloaded__` or Bookshelf shelf selections from hiding online volumes when browsing the Catalog in 3D Spine mode.',
      ],
      Changed: [
        'Confirmation-Guarded Security Actions & Identity Ribbon Sign-Out (`src/components/account/AccountSecuritySection.tsx`, `src/components/account/AccountIdentityCard.tsx`, `src/components/account/AccountSecuritySection.test.tsx`, `src/components/account/AccountIdentityCard.test.tsx`, `src/app/account/page.test.tsx`, `ADR-080`): Unified `AccountSecuritySection` session and OAuth unlink actions behind a data-driven `ConfirmActionModal` covering Google login `Disconnect` (showing the linked email), per-device `Revoke` (showing target device label, masked IP, and last-active timestamp), `Sign Out This Browser` (`\'local\'`, offline-capable), `Sign Out Other Devices` (`\'others\'`), and `Sign Out All Devices` (`\'global\'`), and guarded the top `AccountIdentityCard` `Sign Out` ribbon pill (`identity-sign-out-button`) with confirmation while preserving single-click exit on the Navbar avatar hover menu.',
      ],
      Removed: [
        'Complete Non-Breaking Gutendex API Decommission & Curated Fallback (`src/lib/catalog/curated-fallback.ts`, `src/app/api/books/route.ts`, `src/app/api/books/content/metadata-cache.ts`, `src/app/read/[id]/reader-layout-utils.ts`, `src/components/presentation/CatalogTelemetryBadge.tsx`, `src/components/presentation/Footer.tsx`, `src/app/copyright/page.tsx`, `next.config.ts`, `src/proxy.ts`, `scripts/eslint-rules/bookarium-security.js`, `ADR-037`, `ADR-038`, `ADR-080`): Retired external Gutendex runtime, UI, CSP, and CLI dependencies cleanly with bundled zero-network `searchCuratedCatalogFallback` (`source: "cache"` when Supabase is unconfigured), `HTTP 503` error reporting on transient DB outages, omitted `x-middleware-override-headers` on unshared `/api/books/content*` requests, retained internal DTO interfaces and external `gutendex.com` runtime URL AST bans (`bookarium-security`), and a retired entry in `ROADMAP.md`.',
      ],
    },
  },
  {
    version: '2.9.30',
    date: '2026-11-14',
    title: 'Local Sign-Out Default & Active Device Session Manager',
    sections: {
      Added: [
        'Active Device Sessions Manager & Masked IP Formatting (`src/lib/session-device-parser.ts`, `src/hooks/useAccountSecurityActions.ts`, `src/components/account/AccountSecuritySection.tsx`, `src/app/account/page.tsx`, `ADR-080`): Replaced the ambiguous session logout control under Account Security with an active device list displaying parsed OS/browser icons (`parseSessionDevice`), `"This device"` current-session identification, dual SQL/TypeScript masked IPs (`203.0.113.x`, `2001:db8:85a3::x`, localhost labels), per-device `Revoke` controls, `Sign Out Other Devices` (`scope: \'others\'`), and `ConfirmActionModal`-guarded `Sign Out All Devices` (`scope: \'global\'`).',
      ],
      Changed: [
        'Local-Scoped Sign-Out Default & Multi-Origin Session Isolation (`src/stores/useAuthStore.ts`, `src/stores/useAuthStore.test.ts`, `ADR-005`, `ADR-072`): Changed `useAuthStore.signOut(scope = \'local\')` to default to Supabase local sign-out while preserving outbox flush and 10-store local teardown, eliminating spurious `403 GET /user — Session not found` warnings across separate origins or devices (`localhost` alongside production) while retaining explicit `{ scope: \'global\' }` revocation inside `deleteAccount()`.',
        'Privacy & Copyright Session Metadata Disclosures (`src/app/privacy/page.tsx`, `src/app/copyright/page.tsx`, `ADR-080`): Documented native Supabase Auth masked IP and user-agent retention inside Account Security under `/privacy` Section 4 and narrowed `/copyright` Section 4 copy specifically to regional copyright jurisdiction verification.',
      ],
      Security: [
        'Owner-Scoped Session Inspection & Revocation RPCs (`supabase/schema.sql`, `src/types/database.types.ts`, `ADR-080`): Added idempotent `SECURITY DEFINER` RPCs `public.get_active_sessions()` (returning `auth.sessions` metadata with SQL-level IPv4 `.x` / IPv6 `/48 ::x` masking and strict UUID `session_id` claim checks) and `public.revoke_user_session(UUID)` scoped strictly to `(select auth.uid())`, revoking execution from `PUBLIC` and `anon` with `SET search_path = \'\'` and graceful `PGRST202`/`42883` client fallbacks.',
      ],
    },
  },
  {
    version: '2.9.29',
    date: '2026-11-14',
    title: 'Zero-Visual-Shift Reusable UI Primitives, Overlay Focus-Trap & Turnstile Auth Recovery',
    sections: {
      Changed: [
        'Zero-Visual-Shift Reusable UI Primitives Extraction (`src/components/ui/Switch.tsx`, `src/components/ui/Textarea.tsx`, `src/components/ui/Select.tsx`, `src/components/ui/Alert.tsx`, `src/components/ui/SegmentedControl.tsx`, `ADR-080`): Consolidated duplicated toggle switches, multi-variant textareas (`default`, `subtle`, `reader`), bare/adorned select controls, status/alert banners, and segmented button/tab groups across 20 consumer components (`AccountPublicProfileSection`, `AccountNarrationSubPanel`, `AccountSecuritySection`, `AccountAccoladesCard`, `AccountTypographySubPanel`, `ReaderControls`, `ReaderAnnotationsDrawer`, `TextHighlightPopover`, `ReaderSpeechBar`, `ReaderShareModal`, `NotebookQuoteCard`, `BookshelfMobileModal`, `BookshelfSpine`, `BookmarkCard`, `CollectionSortDropdown`, `LanguageSelector`, `SymposiumInviteModal`, `AuthModal`, `StickyCatalogToolbar`, `BookGrid`) with strict DOM parity, zero wrapper regressions, and 1:1 co-located test coverage.',
        'Shared Dialog Focus-Trap, Escape & Focus-Restoration Hook (`src/hooks/useDialogFocusTrap.ts`, `src/hooks/useDialogFocusTrap.test.ts`, `src/components/ui/Modal.tsx`, `src/components/auth/AuthModal.tsx`, `src/components/ui/BottomSheetDrawerShell.tsx`, `src/components/accolades/AccoladeCelebrationModal.tsx`, `ADR-058`, `ADR-080`): Unified overlay `Tab`/`Shift+Tab` focus wrapping (`findTabbableElements`), global `Escape` dismissal, and `{ preventScroll: true }` trigger focus restoration behind `useDialogFocusTrap` (`autoFocus?: boolean`, preserving `autoFocus: false` on `BottomSheetDrawerShell` and `AccoladeCelebrationModal` while guarding against inline callback focus-stealing).',
        'Shared Turnstile Widget & Account Recovery / Resend CAPTCHA Parity (`src/components/auth/TurnstileWidget.tsx`, `src/components/auth/TurnstileWidget.test.tsx`, `src/components/auth/AuthModal.tsx`, `src/components/auth/EmailSentView.tsx`, `src/components/account/AccountSecuritySection.tsx`, `src/components/account/AccountIdentityCard.tsx`, `src/hooks/useAccountSecurityActions.ts`, `ADR-080`): Extracted shared `TurnstileWidget` (no-op when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is blank), wired reveal-on-click inline Turnstile verification into `/account` password reset and verification resend with zero idle layout shift, forwarded optional `captchaToken` strings in `useAccountSecurityActions`, and fixed `AuthModal` and `EmailSentView` resend token forwarding.',
        'Bounded Mobile Viewport Scrollability & Compact Vertical Rhythm in `AuthModal` (`src/components/auth/AuthModal.tsx`, `src/components/auth/AuthModal.test.tsx`, `ADR-080`): Constrained `AuthModal` height to `max-h-[calc(100dvh-2rem)] sm:max-h-[90dvh]` with a pinned `shrink-0` close header, an internal `overflow-y-auto overscroll-contain` body, and compact `< sm` vertical spacing (`h-9 sm:h-11` inputs, `h-9 sm:h-10` buttons, tighter field gaps) so `sign_up` never clips top/bottom on mobile viewports or open keyboards while preserving `>= 640px` desktop layout.',
      ],
    },
  },
  {
    version: '2.9.28',
    date: '2026-11-13',
    title: 'Public API Anti-Abuse Hardening, CORP Isolation, Mode-Scoped Rate Limiters & Unified Collection Empty States',
    sections: {
      Security: [
        'Strict API Query Allowlisting, CORP Resource Isolation & Pagination/Pool Bounding (`src/lib/api-utils.ts`, `src/lib/catalog/query-parser.ts`, `src/lib/catalog/supabase-provider.ts`, `src/hooks/queries/useBooks.ts`, `src/app/api/books/route.ts`, `src/app/api/books/content/route.ts`, `src/app/api/books/translations/route.ts`, `ADR-080`): Enforced strict per-route query parameter allowlists (`hasUnexpectedQueryParams`, rejecting unknown keys and production `?country=` with `400 no-store`), `nosniff`, and `Cross-Origin-Resource-Policy` (`cross-origin` on `type=card` OpenGraph PNGs; `same-origin` across `/api/books`, `/api/books/translations`, text streams, covers, and error responses), while hard-capping `DEFAULT_QUOTE_POOL_LIMIT = 48`, `MAX_CATALOG_PAGE = 5000`, `MAX_CATALOG_OFFSET = 160_000`, search/topic/ID/language/MIME/era bounds, and translation IDs (`1..10_000_000`).',
        'Mode-Scoped globalThis Rate Limiters & Companion Vercel Firewall Alignment (`src/lib/rate-limiter.ts`, `src/app/api/books/content/route.ts`, `SECURITY.md`, `scripts/generate-architecture-matrix.js`, `ADR-080`): Anchored `booksApiRateLimiter` (`60/min`), `bookContentRateLimiter` (`30/min`), `bookCardRateLimiter` (`20/min` for `type=card` `next/og`), and `bookCoverRateLimiter` (`60/min` for `type=cover` cover proxy) on `globalThis` so warm instances split expensive compute/image rendering from catalog browsing without starving text readers, aligned with manual Vercel Dashboard WAF rules and Attack Challenge Mode exclusion.',
      ],
      Changed: [
        'Unified Collection Empty States, Spacing Parity, Clean Guest Labels & Subtitle Counts (`src/components/presentation/CollectionEmptyState.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/BookGrid.tsx`, `src/app/page.tsx`, `ADR-080`): Extracted a shared `CollectionEmptyState` card matching Bookmarks geometry (`bg-card rounded-2xl border p-12 max-w-lg shadow-xs`), circular `w-16 h-16` section-tinted icon badges (`Library`, `Heart`, `Highlighter`, `Bookmark`), and `font-serif` copy; normalized `py-6 sm:py-12` collection section padding while preserving `pt-6 sm:pt-12 pb-8 sm:pb-12` on Catalog; unified empty CTAs to `"Explore Catalog"` (`<Compass />`, adding it to empty Favorites); simplified `BookshelfRack` guest controls to `"Guest Mode"` and iconless `"Sign In"`; and aligned `BookmarksView` and empty `NotebookView` header subtitles (`"You have N volume(s) in your reading ledger"`, `"You have 0 passages preserved in your notebook"`).',
      ],
    },
  },
  {
    version: '2.9.27',
    date: '2026-11-13',
    title: 'Authoritative Reader Bookmark Deletion Sync & Atomic Offline Shelf Hydration',
    sections: {
      Fixed: [
        'Authoritative Reader Bookmark Deletion Sync, Dirty Position Tracking & Upload-Verified Watermark (`src/stores/useReaderStore.ts`, `src/stores/useReaderStore.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Eliminated cross-tab and cross-device bookmark resurrection when a reading position is deleted in one session while another tab stays open or reconnects. Added persisted `lastReaderSyncAt` and `dirtyPositionBookIds` tracking with snapshot-verified clearing (`clearUploadedDirtyPositions`), `0%` Page-1 ghost dirty-flag scrubbing across save/debounce/sync paths, boolean upload confirmation (`upsertReadingProgressBatch`, `syncReadingPositionToCloud`), monotonic sync anchoring (`Math.max(syncSnapshotStartedAtMs, maxRemoteTimeMs)`), dirty cooldown bypass, standalone `Finished` preservation, and full `resetReaderSession()` teardown parity.',
        'Atomic IndexedDB Offline Hydration & Downloaded Pill Count Stabilization (`src/hooks/useOfflineBooks.ts`, `src/hooks/useOfflineBooks.test.ts`, `src/components/presentation/BookshelfRack.test.tsx`, `scripts/generate-architecture-matrix.js`, `ADR-080`): Replaced uncoordinated `getOfflineBookIds()` and `getAllOfflineBookMetas()` `.then()` chains in `useOfflineBooks` with shared `readOfflineIdsAndMetas()` (`Promise.allSettled`) + `applyOfflineSnapshot()` coordination gated by a monotonic `syncEpochRef` stale-read guard across mount, `OFFLINE_BOOKS_UPDATED_EVENT`, and `refreshOfflineIds` refreshes while keeping `getStorageQuota` non-blocking, eliminating transient `Downloaded` pill count flickers without breaking partial-rejection resilience.',
      ],
    },
  },
  {
    version: '2.9.26',
    date: '2026-11-13',
    title: 'Holistic Route Metadata, Reader JSON-LD, Public Scholar SEO & Living Architecture Sync',
    sections: {
      Added: [
        'Holistic Route Metadata Layouts, Filter-Safe Robots & Synchronous Sitemap Expansion (`src/app/copyright/layout.tsx`, `src/app/privacy/layout.tsx`, `src/app/auth/confirm-deletion/layout.tsx`, `src/app/robots.ts`, `src/app/sitemap.ts`, `docs/DECISIONS.md`, `ADR-016`): Added canonical OpenGraph/Twitter metadata layout for `/copyright`, explicit `noindex` layout for `/auth/confirm-deletion`, `SITE_CONFIG.SITE_URL` + Twitter card parity on `/privacy`, expanded synchronous `sitemap.ts` with `/copyright` and deduplicated `FEATURED_HERO_BOOKS` entries without DB egress, and updated `robots.ts` to allow `/copyright` and `/u/` while blocking catalog filter permutations and preserving `?s=` Reading Card share tokens.',
        'Dynamic Public Scholar Profile Metadata & Anti-Enumeration Layout (`src/app/u/[username]/layout.tsx`, `src/app/u/[username]/profile-layout-utils.ts`, `src/lib/server-rsc-nav.ts`, `ADR-033`): Extracted shared server-only `isClientSideNavigation` into `src/lib/server-rsc-nav.ts` and added a cached Zero-PII profile resolver (`500`-entry `5m` LRU cache, SQL `ILIKE` wildcard post-filter) emitting `profile` OpenGraph, Twitter cards, and `ProfilePage` JSON-LD for public handles while collapsing private and nonexistent handles to an identical neutral `noindex` fallback.',
      ],
      Changed: [
        'Reader Lifespan Schema, Formats, Opening Hooks, Breadcrumbs & Missing-ID Noindex (`src/app/read/[id]/reader-layout-utils.ts`, `src/app/read/[id]/layout.tsx`, `ADR-016`): Enriched `buildReaderSeoMetadataPayload` and `/read/[id]` JSON-LD with contributor `birthDate`/`deathDate`, `bookFormat`/`MediaObject` `encoding`, featured `openingLine` description excerpts, a companion `BreadcrumbList` JSON-LD script, and timeout-safe `noindex` only on invalid or confirmed-missing IDs alongside full co-located test coverage.',
        'Living Architecture AST Sync Order, C4 SSR/Crawler Topology, L4/L5 Parity & Test Harness Inventory (`package.json`, `scripts/verify-build.js`, `scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `ADR-079`): Reordered `docs:sync` and `pass4DocsSync()` so `generate-quality-report.js` refreshes suite/test telemetry before `generate-architecture-matrix.js`, enforced Pass 5 audit-summary and layer-sum parity checks, added the 9th test-harness distribution layer (`src/mocks/*.test.ts`), multi-test `.security.test.ts` linking, and AST test-harness rows, expanded C4 SSR/crawler nodes (`ProfileLayoutServer`, `StaticSeoRoutes`), `L4` `serverProfileCache`/`confirmedNotFoundIds` caches, `public.profiles` SSR consumers, sort-aware Catalog homepage metadata, `LICENSE`/`.github/` manifests, and unified `7-Store` anchors.',
      ],
    },
  },
  {
    version: '2.9.25',
    date: '2026-11-13',
    title: 'Sort-Aware Catalog Heading, Reader SEO Metadata & Live Commit Protocol',
    sections: {
      Added: [
        'Non-Visual Reader SEO Metadata & Schema.org JSON-LD Enrichment (`src/lib/book-metadata.ts`, `src/app/read/[id]/reader-layout-utils.ts`, `src/app/read/[id]/layout.tsx`, `src/hooks/reader/useReaderHabitTelemetry.test.ts`, `docs/DECISIONS.md`, `ADR-016`): Extended `ResolvedBookIdentity` with `subjects` and `bookshelves`, added `buildReaderSeoMetadataPayload` using `resolveBookTags` (`src/lib/book-tags.ts`), `formatAuthorName`, and `SITE_CONFIG.GUTENBERG_EBOOK` to enrich `/read/[id]` `generateMetadata` (`keywords`, `authors`, `openGraph.authors`, `openGraph.tags`, genre/translator snippet `description`) and native Schema.org `Book` JSON-LD (`identifier`, `sameAs`, multi-author `author`, optional `translator`, `genre`, `keywords`) with zero visible UI changes or extra database queries, and updated co-located layout/telemetry tests.',
      ],
      Changed: [
        'Sort-Aware Catalog Heading Strategy (`src/config/views.config.ts`, `src/config/views.config.test.ts`, `src/app/page.tsx`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Replaced the static unfiltered `Public Domain Books` catalog heading in `VIEW_CONTENT_CONFIG.catalog.getTitle` with `CATALOG_SORT_TITLES` resolving `Recent Books` (`descending`, empty, or default), `Popular Books` (`popular`), and `Oldest Books` (`ascending`), passed `sort` from `useCatalogFilters` into `viewConfig.getTitle({ search, topic, era, sort })` in `src/app/page.tsx` while keeping `Search Catalog` precedence whenever `search`, `topic`, or `era` is active, and expanded `views.config.test.ts` and `page.test.tsx` coverage.',
      ],
      Fixed: [
        'Live Working-Tree Git Commit Anti-Drift Protocol (`AGENTS.md`, `.agents/AGENTS.md`, `ADR-073`): Strengthened Rule 7 (`AGENTS.md`) and Rule 5 (`.agents/AGENTS.md`) to require inspecting `git status --short`, `git diff HEAD`, and all `??` untracked files directly at request time instead of relying on conversation history when formulating Conventional Commit commands.',
      ],
    },
  },
  {
    version: '2.9.24',
    date: '2026-11-13',
    title: 'Scripts ESLint Enforcement, Non-Circular Pipeline Tests, Pass 4 Generator Sync & Governance Alignment',
    sections: {
      Fixed: [
        'Script Workspace ESLint Coverage & Unused Binding Remediation (`eslint.config.mjs`, `scripts/eslint-rules/bookarium-security.js`, `scripts/generate-parser-docs.js`, `scripts/ingest-catalog.js`, `scripts/ingest-translations.js`, `scripts/ingest-catalog.test.ts`, `scripts/ingest-translations.test.ts`, `scripts/sync-gutenberg-catalog.test.ts`, `ADR-073`): Removed `scripts/**` from `globalIgnores` in `eslint.config.mjs`, scoped `@typescript-eslint/no-require-imports: "off"` to `scripts/**/*.js` with `caughtErrorsIgnorePattern: "^_"`, and resolved script lint warnings and single-line test `require()` disable placement with zero warnings.',
        'Non-Circular CLI Catalog Pipeline Testing & Vitest V8 Scope Isolation (`scripts/ingest-catalog.js`, `scripts/ingest-catalog.test.ts`, `scripts/verify-build.js`, `vitest.config.mts`, `ADR-073`): Guarded `scripts/ingest-catalog.js` CLI entrypoints behind `require.main === module`, exported pure SQL and URL helpers tested by co-located `scripts/ingest-catalog.test.ts` (9 tests), and enforced Pass 5 1:1 co-location across all `src/app/**` entrypoints and 5 testable CLI/security scripts (241 Vitest suites) while keeping standalone verify/doc/hook runners outside `src/` V8 coverage.',
        'Verification Engine Pass 4 Direct Generator Execution & Pass 0.5/Pass 5 Drift Fixes (`scripts/verify-build.js`, `scripts/generate-quality-report.js`, `.husky/pre-commit`, `ADR-073`): Updated `pass4DocsSync()` to invoke exported generators from `generate-changelog.js` and `generate-roadmap.js`, extended Pass 0.5 `.env.example` scanning across `scripts/` (excluding `scripts/eslint-rules/` and trailing-`_` tokens), added non-blocking Pass 5 `[ADVISORY]` architecture-sync drift logging, updated cold-start fallback coverage baselines in `generate-quality-report.js`, and aligned `.husky/pre-commit` staging across all generated outputs.',
        'Governance, Architecture Matrix & Hook Manifest Terminology Alignment (`AGENTS.md`, `.agents/AGENTS.md`, `docs/DECISIONS.md`, `docs/PIPELINE_GUIDE.md`, `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `scripts/generate-architecture-matrix.js`, `ADR-073`): Clarified `approval-gate.js` / `.agents/hooks.json` command-manifest binding validation, aligned CI workflow snippets (`npm ci` + `npm run verify:build`) and `241`-suite / `14`-table / `8`-store / `7`-store cloud sync / `limit=48` / RSC bypass descriptions, and registered `ingest-catalog.test.ts` across living architecture diagrams.',
      ],
    },
  },
  {
    version: '2.9.23',
    date: '2026-11-13',
    title: 'Supabase Auth, Cloud Sync Coalescing, 15s Store Cooldowns, GlobalThis Server Caches, Cover Cache Parity & Fail-Closed MSW Isolation',
    sections: {
      Fixed: [
        'Module-Scoped Auth Init Deduplication & Shared Per-User Cloud Sync Coalescing (`src/stores/useAuthStore.ts`, `src/lib/sync-utils.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `src/stores/useHabitsStore.ts`, `src/stores/useAccoladesStore.ts`, `src/stores/useAnnotationStore.ts`, `src/stores/useReaderStore.ts`, `src/stores/useFellowshipStore.ts`, `docs/DECISIONS.md`, `ADR-080`): Exported `coalesceInFlightByUser` so `syncAllStoresWithCloud`, `fetchProfile`, `executeFlushOutbox` / `executeBookshelfCloudSync`, and store syncs return active per-user Promises (`p1 === p2`) with dirty-rerun tracking (`dirtyOutboxFlushUsers`), deduplicated `inFlightInitialUserCheck` across Strict-Mode mounts, and gated `useFellowshipStore.fetchFellowshipData` on `verifyActiveCloudSession`.',
        'Render-Pure 15s Visibility/Online Sync Cooldown & Public RSC Edge Bypass (`src/app/providers.tsx`, `src/app/providers.test.tsx`, `src/proxy.ts`, `src/proxy.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Moved sync cooldown tracking into a render-pure `useRef<number>(0)` (`lastSyncTimeRef`) in `Providers` enforcing a `15,000ms` guard across duplicate mounts, `online`, and `visibilitychange` triggers while keeping `bookarium:auth-token-refreshed` unthrottled, skipped `updateSession` in `src/proxy.ts` on public client RSC requests (`rsc: 1`), and returned bare `NextResponse.next()` without share tokens to omit `x-middleware-override-headers`.',
        'Converged Habits Upsert Elimination & Select-Gated Reader Ghost Cleanup (`src/stores/useHabitsStore.ts`, `src/stores/useHabitsStore.test.ts`, `src/stores/useReaderStore.ts`, `src/stores/useReaderStore.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Added `isRemoteAlreadyConverged` in `useHabitsStore.syncWithCloud` (reusing narrowed `remoteDates`) to skip redundant `user_reading_habits` `.upsert()` writes when all required remote fields, sorted dates, goal year, and timestamps already match, and moved legacy orphan `reading_progress` `.delete()` in `useReaderStore.syncWithCloud` behind the `SELECT` query so deletes execute strictly when `isGhostCloudRow(row)` matches.',
        'Quote Pool Settlement Gate, `globalThis` Server Caches & 7-Day Cover Proxy Parity (`src/components/presentation/EditorialQuoteSection.tsx`, `src/components/presentation/LiteraryQuotes.tsx`, `src/lib/catalog/supabase-provider.ts`, `src/app/api/books/content/metadata-cache.ts`, `src/app/api/books/content/route.ts`, `docs/DECISIONS.md`, `ADR-080`): Gated fallback `useFeaturedQuotes` queries on `isPoolSettled`, anchored server LRUs (`bookMetadataCache`, `bookContentLruCache`) and a 5m/64-query catalog cache (`__bookariumCatalogQueryCache`, pre-warming `__bookariumMetadataCache`, cleared via `resetHealthCache`) on `globalThis`, skipped non-US `resolveBookMetadata` on `type=cover`, and aligned `type=cover` `max-age=604800, s-maxage=604800` + Tier 0 `max-age=86400`.',
        'Fail-Closed MSW Vitest Isolation & Expanded Supabase/API Interception (`src/mocks/handlers.ts`, `src/mocks/handlers.test.ts`, `src/test/setup.ts`, `docs/DECISIONS.md`, `ADR-080`): Expanded MSW catch-all handlers across `(rest|auth|storage|realtime|functions|graphql)/v1` on hosted `*.supabase.co` and local `:54321` loopback origins, replaced `onUnhandledRequest: \'bypass\'` in `src/test/setup.ts` with `handleUnhandledMswRequest` exported from `src/mocks/handlers.ts` to fail closed on any unmocked external, Supabase, OR same-origin `/api/*` (`localhost`/`127.0.0.1`) requests, and added 1:1 co-located `src/mocks/handlers.test.ts` (240 suites).',
        'Unified 15s Passive Store Sync Cooldowns & Mutation Invalidation (`src/lib/bookshelf-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `src/stores/useReaderStore.ts`, `src/stores/useHabitsStore.ts`, `src/stores/useAccoladesStore.ts`, `src/stores/useAnnotationStore.ts`, `src/stores/useFellowshipStore.ts`, `src/components/account/Account*.tsx`, `src/app/read/[id]/page.tsx`, `src/app/u/[username]/page.tsx`, `ADR-080`): Enforced opt-in `{ minSyncIntervalMs: 15_000 }` cooldowns (bypassed immediately on dirty outboxes/tombstones/timers and invalidated on store mutations) across all passive mount/drawer/profile callers including `fetchFellowAnnotationsForBook`, and removed `completedBooksCount` from `AccountHabitsCard` deps.',
      ],
    },
  },
  {
    version: '2.9.22',
    date: '2026-11-12',
    title: 'Asymmetric Catalog-to-Collection Transitions, Zero-Swap Hero Hydration Guard & Pre-Sync Session Verification',
    sections: {
      Fixed: [
        'Asymmetric Catalog-to-Collection Directional Transitions & Instant Return Policy (`src/app/page.tsx`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Implemented an asymmetric view navigation policy across Catalog and collections: (1) Added directional slide navigation on header tab taps in `src/app/page.tsx` (`NAVBAR_TRANSITION_ORDER`), calculating relative tab coordinates (`forward` -> `animate-view-slide-left`, `backward` -> `animate-view-slide-right`) with instant top-scroll alignment (`window.scrollTo({ top: 0, behavior: \'instant\' })`) when entering Bookshelf or navigating between personal collections (`bookshelf` <-> `favorites` <-> `notebook` <-> `bookmarks`); and (2) Enforced an Asymmetric Zero-Transition Return Policy when navigating back to the Catalog (from any collection view or offline catalog view -> `catalog`), setting `setSwipeDirection(null)` and `setIsTransitioning(false)` so the Catalog homepage loads immediately and crisply with zero animation delay for maximum page speed.',
        'Tablet Viewport Breakpoint Parity & Nested Motion Clashing Suppression (`src/app/globals.css`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved transition clashing on tablet viewports by replacing `@media (max-width: 767px)` with `@media (max-width: 1366px), (pointer: coarse)` in `globals.css`. Permanently suppresses nested descendant `.animate-page-turn` containers across iPads, Android tablets, Surface devices, and touch laptops so the outer view transition stage plays smoothly without double-animation artifacts or frame jitter.',
        'Zero-Swap Hero & Editorial Pool Boundary Guard Across Sliding 12-Hour Cache Windows (`src/config/featured-books.ts`, `src/config/featured-books.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Eliminated post-hydration Hero Featured Book and Classic of the Day book/quote swaps and cross-device mismatches when a valid 12-hour `localStorage` (`bookarium-quote-enriched-books-v1`) or Vercel Edge CDN (`s-maxage=43200`) quote-pool cache straddles a `00:00 UTC` or `12:00 UTC` rotating pool boundary. Added `FEATURED_HERO_ID_SET` and `toFallbackHeroWithRawBook(fallback)` so `selectHourlyHeroFromPool` and `selectDailyClassicFromPool` preserve the deterministic SSR `fallback` whenever `!ssrMatch` on a rotating pool slice, maintaining 100% of `v2.9.21`\'s 48-volume batch size, 12-hour cache TTLs, and zero extra Supabase egress.',
        'Pre-Sync Active Session Token Guard, Cookie-Clearance Guest Reconciliation & Batched `reading_progress` Cloud Upsert (`src/stores/useAuthStore.ts`, `src/lib/sync-utils.ts`, `src/lib/sync-utils.test.ts`, `src/stores/useReaderStore.ts`, `src/stores/useReaderStore.test.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useHabitsStore.ts`, `src/stores/useAccoladesStore.ts`, `src/stores/useAnnotationStore.ts`, `docs/DECISIONS.md`, `ADR-080`): Eliminated PostgreSQL `42501` RLS errors and false-empty `SELECT` responses (`data: []`) after browser cookie clearance by adding `verifyActiveCloudSession` (`hasSupabaseAuthCookie` & `shouldVerifyCloudSession`) across `syncAllStoresWithCloud` and all store sync entrypoints, preserving `v2.9.20` wake-up token refresh compatibility while reconciling cleared-cookie tabs to guest mode, and batching multi-book `reading_progress` upserts (`upsertReadingProgressBatch`) into 1 request instead of N parallel requests.',
        'Living Architecture Diagram 12 Cron Topology, Dual-Layer Tactile vs. Non-Tactile Transition Parity & ADR Conflict Decommissioning Ledger (`src/app/page.test.tsx`, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `docs/DECISIONS.md`, `AGENTS.md`, `.agents/AGENTS.md`, `ADR-080`): Updated Diagram 12 (`Edge Routing, Regional Compute Pinning & Autonomous Cron Topology`) and 7-store cloud outbox labels in `scripts/generate-architecture-matrix.js` to reflect the unified Sunday `catalog-sync.yml` pipeline, added co-located unit tests in `src/app/page.test.tsx` verifying both tactile (`<= 1366px`, `pointer: coarse`) repeatable `Catalog` <-> `Bookshelf` slide transitions and non-tactile desktop PC (`> 1366px`, `pointer: fine`) inner `.animate-page-turn` fade-up and swipe suppression, reconciled superseded statements across `docs/DECISIONS.md` and `scripts/generate-roadmap.js` with a `Decommissioned & Superseded Decisions Ledger`, and codified in-place ADR pruning in `AGENTS.md` and `.agents/AGENTS.md`.',
      ],
    },
  },
  {
    version: '2.9.21',
    date: '2026-11-12',
    title: 'Supabase Egress Optimization, 48-Volume 12h Rotating Quote Pool & Vercel Edge CDN Offloading',
    sections: {
      Fixed: [
        'Selective Catalog Projection, 11-Column Metadata Trimming & Native 2-Spread PostgREST Slicing (`src/lib/catalog/supabase-provider.ts`, `src/lib/catalog/supabase-provider.test.ts`, `src/hooks/queries/useBooks.ts`, `src/hooks/queries/useBooks.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Omitted `quotes` and 4 unmapped columns (`max_author_death_year, min_author_birth_year, created_at, updated_at`) from `CATALOG_METADATA_COLUMNS` (~15% leaner catalog rows), introduced `CATALOG_WITH_QUOTES_COLUMNS` for explicit `hasQuotes` queries, warmed the 60s healthcheck cache on successful queries, and projected 2 spreads via PostgREST `quote0:quotes->0, quote1:quotes->1`.',
        '48-Volume 12-Hour Rotating Quote Pool & Interaction-Gated Hero 3D Book Quotes (`src/lib/catalog/query-parser.ts`, `src/lib/catalog/query-parser.test.ts`, `src/lib/catalog/supabase-provider.ts`, `src/hooks/queries/useBooks.ts`, `src/components/presentation/HeroFeaturedBook3D.tsx`, `src/components/presentation/HeroFeaturedBook3D.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Right-sized `DEFAULT_QUOTE_POOL_LIMIT` from `600` (`~320 KB`) to `48` (`~22 KB`, ~93% smaller payload) with `selectRotatingQuotePoolCandidateIds` on a 12-hour cycle (`QUOTE_POOL_CACHE_TTL_MS = 12h`) so 14 weekly batches (`672` slots/week) cycle 100% of all `~564` weekly quote-enriched books at `~44 KB/day`, and gated `HeroFeaturedBook3D` `useFeaturedQuotes` on `isBookOpen || hasShuffled` when pool quotes exist.',
        'Multi-Tier Vercel Edge CDN Offloading, 5-Layer Caching Architecture Diagram & Automated Package Badge Sync (`src/app/api/books/route.ts`, `src/app/api/books/route.test.ts`, `src/app/api/books/translations/route.ts`, `src/app/api/books/translations/route.test.ts`, `src/app/api/books/content/route.ts`, `src/hooks/queries/useBooks.ts`, `scripts/generate-architecture-matrix.js`, `scripts/generate-quality-report.js`, `scripts/verify-build.js`, `docs/DECISIONS.md`, `ADR-080`): Routed `fetchFeaturedQuotesMap` (`useFeaturedQuotes`) through 7-day Edge-cached `/api/books?ids=...&has_quotes=true&include_restricted_metadata=true` (`s-maxage=604800, Vary: Accept-Encoding`), set `s-maxage=43200` on `?pool=quotes`, extended catalog Edge cache to 24h (`s-maxage=86400`), upgraded `/api/books/translations` to `s-maxage=604800`, added `max-age=86400` to `/api/books/content`, added Diagram 13 (`Multi-Tier Caching, Supabase Egress Shielding & Gutenberg Mirror Cover/Text Waterfall`) to `docs/ARCHITECTURE.md` & `README.md`, and automated `package.json` -> `README.md` dependency badge sync (`Next.js 16.4.5`, `Tailwind CSS 4.3.5`) with Pass 5 verification.',
        'PostgreSQL RLS `InitPlan` (`(select auth.uid())`), Single-Permissive-Policy Consolidation & Redundant Index Pruning (`supabase/schema.sql`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `SECURITY.md`, `docs/PIPELINE_GUIDE.md`, `docs/DECISIONS.md`, `ADR-073`): Resolved all 55 Supabase Database Linter Performance `WARN` advisories (`35` `0003_auth_rls_initplan` + `20` `0006_multiple_permissive_policies`) and both `0005_unused_index` `INFO` advisories by wrapping all `auth.uid()` calls in RLS policies as `(select auth.uid())` (`InitPlan`), consolidating `public.user_annotations` `SELECT` into `"Fellows can view annotations in active symposiums"` (`37` policies), dropping `idx_books_subjects` and `idx_book_translations_work_id` (`21` explicit indexes), and enforcing RLS invariants in `Pass 0.75` Pillar 6.',
        'Unified Sequential Sunday Ingestion Pipeline, Permanent `catalog-cache` Release Snapshot & `quote-diff.json` Handoff (`.github/workflows/catalog-sync.yml`, `.github/workflows/quotes-sync.yml`, `.github/workflows/translations-sync.yml`, `scripts/sync-gutenberg-catalog.js`, `scripts/sync-gutenberg-catalog.test.ts`, `scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `README.md`, `docs/PIPELINE_GUIDE.md`, `docs/DECISIONS.md`, `ADR-080`): Consolidated scheduled Sunday ingestion (`Catalog` -> `Translations` -> `Quotes`) into `catalog-sync.yml` and made `quotes-sync.yml` / `translations-sync.yml` manual-only (`workflow_dispatch`); added `--cache-file=gutenberg-catalog-cache.json.gz` (`>= 50,000` safety floor) to diff all 78k+ books and withdrawn IDs in RAM (streaming `rdf-files.tar.bz2` unless `--no-rdf`, zero DB egress on unchanged rows) and `--diff-output` / `--diff-file=quote-diff.json` for zero-scan `sync-featured-quotes.js` handoff.',
        'Centralized Dynamic Browser Tab Title Hierarchy (`src/config/site-config.ts`, `src/config/site-config.test.ts`, `src/app/layout.tsx`, `src/app/layout.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/hooks/reader/useReaderHabitTelemetry.ts`, `src/hooks/reader/useReaderHabitTelemetry.test.ts`, `src/app/read/[id]/layout.tsx`, `src/app/read/[id]/layout.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Simplified the default browser tab title on the Catalog homepage (`/`) strictly to `Bookarium` (`SITE_CONFIG.NAME`), added dynamic view title synchronization in `src/app/page.tsx` inheriting capitalized view labels from `NAVBAR_VIEW_CONFIG[activeView].label` (`Bookarium | Bookshelf`, `Bookarium | Favorites`, `Bookarium | Notebook`, `Bookarium | Bookmarks`), and exported `SITE_CONFIG.READER_NAME = \'Reader\'` to format server and client book reader titles as `Bookarium | Reader | <Title> — <Author>`.',
      ],
    },
  },
  {
    version: '2.9.20',
    date: '2026-11-11',
    title: 'Bookshelf Hover Card Stacking Context, Tactile Search Auto-Dismiss, Dual-State Marginalia & Filter De-Cluttering',
    sections: {
      Fixed: [
        'Bookshelf Spine Hover Card Stacking Context & Collection Toolbar Z-Index Elevation (`src/components/presentation/CollectionToolbar.tsx`, `src/components/presentation/CollectionToolbar.test.tsx`, `src/components/presentation/BookGrid.tsx`, `src/components/presentation/BookGrid.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved visual layering defect on the Bookshelf page where hovering over books on Shelf 0 horizontally aligned near the sort dropdown filtering and ascending/descending toggle button caused the interactive preview card (`spine-hover-card-${book.id}`) to render underneath those two controls. Encapsulated `CollectionToolbar` within `relative z-10` and relaxed desktop sort and extra control containers to `sm:z-auto`, preventing in-flow desktop controls from leaking an uncontained `z-20` into `#catalog-section`. Elevated `#book-grid-content` in `BookGrid.tsx` to `relative z-20`, ensuring the isolated stacking context created by `.animate-page-turn` sits at a higher stacking level (`z-20`) than the collection toolbar (`z-10`) so book hover cards float cleanly on top of all toolbar controls while preserving `StickyCatalogToolbar` (`z-30`) sticky precedence on `/catalog`.',
        'Universal Tactile Search Auto-Dismiss, Multi-Tier Keyboard Blur & Synchronous Focus Ergonomics (`src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved tactile search friction where software keyboards and floating search bars remained active after query execution, obscuring items and trapping touches in the full-screen backdrop. Added `autoCloseOnSubmit` (defaulting to `true`) to `CollectionFloatingSearch` to dismiss the search pill and backdrop upon submission across Catalog and collections, enabling instant first-tap interaction with search results while preserving scroll centering to `contentAnchorId`. Implemented multi-tier keyboard dismissal calling both `inputRef.current?.blur()` and `document.activeElement.blur()` on form submit and direct `<input>` `onKeyDown` (`key === "Enter"`), and replaced delayed `setTimeout(..., 50)` with synchronous mount focusing to eliminate iOS Safari WebKit user-activation token dropping so the software keyboard summons reliably upon opening.',
        'Dual-State Symposium Overlapping Quote Marginalia, Popover Persistence & "Edit" / "Save" Toggle Ergonomics (`src/components/reader/TextHighlightPopover.tsx`, `src/components/reader/TextHighlightPopover.test.tsx`, `src/hooks/reader/useReaderAnnotationActions.ts`, `src/hooks/reader/useReaderAnnotationActions.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Resolved reading friction in the reader selection popover where viewing personal notes on shared Symposium highlights rendered an active `<textarea autoFocus>`, triggering virtual keyboards on mobile screens. Initialized personal notes in Read Mode by default, rendering reflections as theme-aware serif quotation cards matching Fellow Scholar notes. Standardized on a dynamic button displaying strictly as `Edit` in Read Mode, transforming the card into `<textarea autoFocus>` upon click, and flipping strictly to `Save` in Edit Mode alongside `Cancel`. Hardened `useReaderAnnotationActions.ts` so saving a note updates `activeAnnotation.note` while keeping the popover open in Read Mode, and removed the redundant `Edit My Note` button from the Fellow Scholar tab when already saved.',
        'Filter Panel Active Chip De-Cluttering & Redundant Checkmark Icon Elimination (`src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/AdvancedFilterDrawer.test.tsx`, `src/components/presentation/CollectionFilterDrawer.tsx`, `src/components/presentation/CollectionFilterDrawer.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved visual clutter and horizontal text reflow in filter drawer panels activated from bottom capsule docks (`AdvancedFilterDrawer` and `CollectionFilterDrawer`). Removed redundant `<Check />` icons from active filter chips across Literary Eras, Sort Ordering, Bookshelf & Subjects, Languages, and E-Book Formats on Catalog, as well as View Modes, Shelves/Categories, and Sort Ordering on Collections. Because selected chips already feature distinct high-contrast styling (`bg-foreground text-background border-foreground shadow-xs`), removing checkmarks eliminates width jumping and text shifts when toggling options while preserving 100% accessible `role="checkbox"` / `role="radio"` and `aria-checked` semantics.',
      ],
    },
  },
  {
    version: '2.9.19',
    date: '2026-11-11',
    title: 'Privacy Architecture Expansion, Cross-Device Highlight/Bookmark Sync Hardening & Offline Cache Cohesion',
    sections: {
      Added: [
        'Privacy & Data Architecture Expansion, 3-Tier Zero-Retention Deletion Protocol & Turnstile Partner Integration (`src/app/privacy/page.tsx`, `src/app/privacy/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Expanded the Privacy & Data Architecture page (`/privacy`) with full statutory disclosures across GDPR Articles 15–20 and CCPA § 1798.105. Codified Bookarium\'s Email-Verified 3-Tier Zero-Retention Erasure Protocol: detailing two-step email link verification protecting registered accounts from unauthorized deletion or session tampering, Tier 1 database purge (atomic 11-table deletion + `delete_current_user()` RPC), Tier 2 hardware teardown (`clearLocalUserStores({ wipeDeviceStorage: true })`), and Tier 3 immediate zero soft deletes with zero 30-day holding bins. Documented guest reader digital sovereignty (zero cloud accounts, reading data exclusively on-device), on-device Web Speech API narration privacy (100% client-synthesized audio via OS voices without voice recording or external speech APIs), Cloudflare Turnstile non-tracking bot protection in Infrastructure Partners, and updated self-service erasure links directly to `ROUTES.ACCOUNT + \'?tab=security\'`.',
      ],
      Fixed: [
        'Local Preference Teardown Hardening & Complete Reset-All Parity (`src/stores/useAuthStore.ts`, `src/stores/useAuthStore.test.ts`, `src/stores/usePreferencesStore.ts`, `docs/DECISIONS.md`, `ADR-080`): Hardened `clearLocalUserStores({ wipeDeviceStorage: true })` in `src/stores/useAuthStore.ts` to call `usePreferencesStore.getState().resetAllPreferencesStore()` rather than resetting individual preference slices. Guarantees that `exitBookmarkReminderEnabled` (alongside `stickyScrollEnabled`, `speechRate`, `speechVoiceURI`, `customDefaults`, and timestamps) is 100% reset to factory defaults upon account deletion or device storage sanitization.',
        'Cross-Device Highlight Sync, Token-Refresh Re-Sync, Tombstone Pruning & Page-Boundary Span Matching (`src/stores/useAuthStore.ts`, `src/app/providers.tsx`, `src/stores/useAnnotationStore.ts`, `src/lib/reader-annotator.ts`, `src/components/reader/ReaderSurface.tsx`, `src/components/presentation/NotebookView.tsx`, `src/app/read/[id]/page.tsx`, `docs/DECISIONS.md`, `ADR-080`): Dispatched `bookarium:auth-token-refreshed` on Supabase `TOKEN_REFRESHED` so `Providers.tsx` immediately re-runs `syncAllStoresWithCloud` after idle tablet wake-ups. Pruned flushed `tombstones` and tracked `lastAnnotationSyncAt` in `useAnnotationStore.syncWithCloud` so stale local tombstones no longer block remote highlights while preventing deleted highlights from resurrecting. Enabled `{ allowBoundaryPartial: true }` in `reader-annotator.ts` and removed redundant single-page pre-filtering in `ReaderSurface.tsx` so multi-sentence highlights split across page breaks render on both pages, triggered `syncWithCloud` on mount in `NotebookView.tsx` and `/read/[id]`, and unified `ReaderFooter` `annotationsCount` with `ReaderHeader`.',
        'Bookmark Mount-Reflow Race Elimination & Exit Modal Scroll Resolution (`src/components/reader/ReaderSurface.tsx`, `src/hooks/reader/useReaderSession.ts`, `src/stores/useReaderStore.ts`, `src/hooks/reader/useReaderExitBookmark.ts`, `docs/DECISIONS.md`, `ADR-080`): Passed `{ isLayoutSync: true }` from `ReaderSurface` mount reflow into `useReaderSession.setBookmarkRow` alongside `hasUserModifiedSessionRef`, and canceled pending `progressDebounceTimers` in `useReaderStore` when adopting newer cloud positions, preventing initial layout clamping from overwriting remote bookmarks. Updated `handleConfirmBookmarkAndExit` (`useReaderExitBookmark.ts`) to strip duplicate Page 1 chapter headings (`stripDuplicateLeadingChapterHeading`), resolve the active visible scroll row from `main[role="main"]` when `scrollTop > 20`, and flush immediately to Supabase (`{ immediateCloudSync: true }`).',
        'Offline-to-Shelf Cover Blob Overlay, ObjectURL Lifecycle & Cache Cohesion (`src/lib/book-sorting.ts`, `src/lib/offline-storage.ts`, `src/stores/useBookshelfStore.ts`, `src/hooks/useOfflineBooks.ts`, `src/hooks/useCollectionAutoHeal.ts`, `docs/DECISIONS.md`, `ADR-080`): Overlaid local IndexedDB `blob:` cover URLs onto `savedBooks` in `mergeDownloadedShelfBooks` (`src/lib/book-sorting.ts`) while retaining rich shelf metadata. Cached `coverBlob` object URLs in `coverObjectUrlCache` (`src/lib/offline-storage.ts`) with revocation on `removeOfflineBook` and `clearAllOfflineBooks`. Scoped `removeOfflineBook` in `useBookshelfStore.ts` so removing a book from a shelf retains its IndexedDB offline copy if it remains on another shelf, in `favoriteBookIds`, or has active reading progress, shared downloaded text with React Query (`[\'book-content\', undefined, book.id]`) in `useOfflineBooks.ts`, and patched IndexedDB authors via `patchOfflineBookAuthors` in `useCollectionAutoHeal.ts`.',
      ],
    },
  },
  {
    version: '2.9.18',
    date: '2026-11-11',
    title: 'Motion Librarization, 3-Page Bookmark Activation Threshold, Left-Side Ribbon Discovery & Sync Hardening',
    sections: {
      Added: [
        '3-Page Reading Activation Threshold, Decoupled Pinned Ribbon, Controller Hook Extraction & Transparent Exit Modal (`src/hooks/reader/useReaderSession.ts`, `src/hooks/reader/useReaderExitBookmark.ts`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderRowBookmark.tsx`, `src/components/reader/ReaderExitBookmarkModal.tsx`, `src/app/read/[id]/page.tsx`, `docs/DECISIONS.md`, `ADR-080`): Replaced instant status writing with a 3-page reading activation threshold before auto-enrolling books in `user_book_curation` and `useContinueReadingLedger`. Decoupled `pinnedBookmark` (`PinnedBookmarkCoordinate`) from passive page turns so flipping pages preserves stored bookmarks and restores active rows when returning to the pinned page. Extracted exit logic into `useReaderExitBookmark.ts` (239 suites) with cross-device `findCanonicalTextSpan` reflow resolution (`hasBookmarkAhead`), `shouldInterceptExit`, and `Escape`/drawer-first dismissal. Built `ReaderExitBookmarkModal.tsx` with a transparent backdrop, floating surface, inline `🔖 Ribbon` badge, and symmetrical 3-button grid (`Keep Reading`, `Leave`, `Bookmark`).',
      ],
      Changed: [
        'Motion System Librarization & Universal ContentCrossfade Primitive (`src/components/motion/ContentCrossfade.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/reader/ReaderTocDrawer.tsx`, `src/components/reader/ReaderSearchDrawer.tsx`, `src/components/auth/AuthModal.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/reader/ReaderDrawerShell.tsx`, `docs/DECISIONS.md`, `ADR-080`): Created the canonical `ContentCrossfade` motion primitive with CSS keyframe animation (`.animate-page-turn`, 180ms `cubic-bezier(0.16, 1, 0.3, 1)`), scroll-anchoring protection (`[overflow-anchor:none]`), and accessibility support (`motion-reduce:animate-none`), expanding co-located test suites from 236 to 237. Replaced abrupt DOM replacements with fluid tactile crossfades across 6 major user journeys: cycling color tags in Reader Notes, switching status filters/pages in Bookmarks, switching Symposium sub-tabs, searching TOC chapters, searching in-book text, and toggling Auth Modal views. Added `transition-[max-height] duration-200 ease-out` to `ReaderDrawerShell.tsx` for smooth drawer height adaptation.',
        'Reader & Scholar Account Exit Bookmark Reminder Controls (`src/stores/usePreferencesStore.ts`, `src/components/reader/ReaderControls.tsx`, `src/components/account/AccountTypographySubPanel.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/app/account/page.tsx`, `src/lib/preferences-sync.ts`, `docs/DECISIONS.md`, `ADR-080`): Added a persistent user preference (`exitBookmarkReminderEnabled`, default: `true`) allowing readers to suppress exit bookmark prompts. Readers can check "Don\'t ask me again when closing" directly in the exit modal, toggle the setting within Focus Reader controls (`ReaderControls.tsx`), or configure it in Scholar Account Preferences (`AccountTypographySubPanel.tsx` & `AccountPreferencesSection.tsx`). Fully synchronized across `usePreferencesStore`, `ScholarPreferencesSnapshot`, factory reset fallbacks, and cloud profile preference payloads.',
      ],
      Fixed: [
        'RFC 4122 Compliant LAN UUID Fallback & Multi-Device Annotation Cloud Sync Hardening (`src/lib/annotation-cloud-sync.ts`, `src/stores/useAnnotationStore.ts`, `src/app/read/[id]/page.tsx`, `docs/DECISIONS.md`, `ADR-080`): Implemented `generateValidAnnotationUuid()` in `src/lib/annotation-cloud-sync.ts` providing RFC 4122 v4 compliant bit-masked UUID generation using `crypto.getRandomValues()` / PRNG for non-secure HTTP LAN contexts (e.g. tablets browsing local dev servers), resolving PostgreSQL `22P02` syntax rejections that previously stranded mobile notes in local storage. Hardened `useAnnotationStore.syncWithCloud()` to automatically queue failed guest upserts into `outbox` for retry. Added bidirectional `syncWithCloud()` invocation on reader drawer open in `src/app/read/[id]/page.tsx` so companion devices immediately pull remote notes, update active annotations, and render text highlights on `ReaderSurface.tsx` with zero latency.',
      ],
    },
  },
  {
    version: '2.9.17',
    date: '2026-11-11',
    title: 'Dynamic AST/SQL Architecture Extraction, Service Worker Version Sync, Quote Pool Topology & 4-Tier DRY Subcomponentization',
    sections: {
      Changed: [
        '4-Tier DRY Consolidation, Shared UI Primitives, Controller Hooks & Purpose-Driven Subcomponentization (`src/lib/notebook-sorting.ts`, `src/hooks/useAmbientDockScrollState.ts`, `src/hooks/useMobileViewportCardFocus.ts`, `src/hooks/useOfflineCoverImage.ts`, `src/hooks/usePersonalCollectionsController.ts`, `src/hooks/reader/useReaderAnnotationActions.ts`, `src/components/ui/AmbientCapsuleDock.tsx`, `src/components/ui/BottomSheetDrawerShell.tsx`, `src/components/presentation/*`, `src/components/reader/*`, `src/components/account/symposium/*SubTab.tsx`, `docs/DECISIONS.md`, `ADR-080`): Extracted 19 reusable hooks, domain utilities, UI primitives, and subcomponents across 15 parent views (expanding co-located test suites from 217 to 236) to unify dock scroll state, viewport card focus, offline cover Blobs, bottom-sheet drawers, 3D book left spreads, reader floating pods, and symposium sub-tabs.',
      ],
      Fixed: [
        'Dynamic Service Worker Metadata & SQL Function/Trigger Extraction (`scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `scripts/verify-build.js`, `docs/DECISIONS.md`, `ADR-079`): Added `extractServiceWorkerMetadata(rootDir)` in `scripts/lib/ast-parser.js` to dynamically parse `CACHE_NAME` (`bookarium-app-shell-v7`) and its version tag (`v7`) directly from `public/sw.js`, replacing 9 hardcoded `v4`/`v6` references across C4 diagrams, sequence diagrams, worker catalogs, and `README.md` sync blocks. Upgraded `extractDatabaseCatalog()` in `scripts/generate-architecture-matrix.js` to programmatically parse `CREATE OR REPLACE FUNCTION public.<name>`, `CREATE TRIGGER`, `CREATE POLICY`, and `ADD CONSTRAINT chk_*` definitions from `supabase/schema.sql`, dynamically rendering stored procedures/triggers and exact policy, constraint, and CLI script counts.',
        'Quote Pool Gateway, Client Storage/Cookie Matrix & Stage 4 Co-Evolution Governance (`scripts/generate-architecture-matrix.js`, `scripts/verify-build.js`, `AGENTS.md`, `.agents/AGENTS.md`, `docs/DECISIONS.md`, `ADR-079`, `ADR-080`): Expanded the API Route Matrix (`/api/books` dual search + `?pool=quotes&limit=600` 2-spread gateway with `503 no-store` DB-down anti-poisoning guard), Query-to-Index Execution Plan (`fetchQuoteEnrichedPool` & `< 3` spread deep backfill), Client Storage & SSR Cookie Matrix (`bookarium-quote-enriched-books-v1`, `bookarium-extracted-passages-v1`, `bookarium-theme-preference`, `bookarium-auth-hint`), and Failure Mode Matrix (Scenario 11: Edge Quote Pool 4-tier fallback cascade). Extended `Pass 5` in `scripts/verify-build.js` to enforce live `public/sw.js` cache version parity and 1:1 `supabase/schema.sql` stored function coverage, and strengthened Rule 1 (Stage 4) in `AGENTS.md` and `.agents/AGENTS.md` to require updating architecture generator scripts on behavioral changes to existing modules.',
      ],
    },
  },
  {
    version: '2.9.16',
    date: '2026-11-10',
    title: 'PostgreSQL Trigger RPC Isolation, Handle-Lookup Input Bounds & Automated Pillar 6 REVOKE Verification',
    sections: {
      Security: [
        'PostgreSQL Trigger RPC Isolation, Handle-Lookup Bounds Guard & Pillar 6 REVOKE Gate (`supabase/schema.sql`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `SECURITY.md`, `docs/DECISIONS.md`, `ADR-073`): Resolved Supabase Security Advisor `0028_anon_security_definer_function_executable` and `0029_authenticated_security_definer_function_executable` warnings on `public.handle_profile_identity_sync()` by explicitly revoking `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` so internal profile-sync table triggers cannot be invoked via PostgREST `/rest/v1/rpc/handle_profile_identity_sync`. Added a `1..64` trimmed-character bounds guard inside `public.lookup_scholar_by_username(TEXT)` to short-circuit empty or oversized handle inputs prior to index lookup, and upgraded `Pass 0.75` Pillar 6 in `scripts/verify-build.js` to statically enforce `REVOKE EXECUTE` across all `RETURNS TRIGGER` (`PUBLIC`, `anon`, `authenticated`) and `SECURITY DEFINER` (`PUBLIC`, `anon`) functions.',
      ],
    },
  },
  {
    version: '2.9.15',
    date: '2026-11-10',
    title: 'Edge-Cached Quote Pool Gateway, 2-Spread Quota Optimization, Single-Volume Deep Spreads & CDN Error Guard',
    sections: {
      Fixed: [
        'Edge-Cached Quote Pool Gateway, 99.8% Supabase Egress Reduction & CDN Error Guard (`src/types/catalog.types.ts`, `src/lib/catalog/query-parser.ts`, `src/lib/catalog/supabase-provider.ts`, `src/app/api/books/route.ts`, `src/app/api/books/route.test.ts`, `src/hooks/queries/useBooks.ts`, `src/mocks/handlers.ts`, `docs/DECISIONS.md`, `ADR-080`): Routed the 564-volume quote pool through an Edge-cached API endpoint (`GET /api/books?pool=quotes&limit=600`) with HTTP cache headers (`Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`), reducing Supabase PostgREST round-trips from 3 direct client queries per cold visitor to 1 Edge revalidation request per hour worldwide (~99.8% database egress reduction). Fortified `/api/books/route.ts` to return HTTP 503 with `Cache-Control: no-store, max-age=0` if Supabase is unavailable, preventing Edge CDN from caching empty responses, while `fetchQuoteEnrichedBooks` falls back gracefully to client Supabase and cached storage.',
        '2-Spread Browser Quota Optimization, 0ms Instant Hydration & Deep Spread Upgrades (`src/hooks/queries/useBooks.ts`, `src/hooks/queries/useBooks.test.ts`, `src/lib/catalog/supabase-provider.ts`, `src/lib/catalog/supabase-provider.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Compressed the uncompressed JSON pool payload by 79% (from 8.74 MB down to 1.80 MB, or ~340 KB gzipped) by trimming the pool to the first 2 spreads per book (Spread I: Opening Incipit, Spread II: Second Movement). Slicing the pool eliminated the browser 5 MB `QuotaExceededError` in `writeCachedQuoteEnrichedBooks`, enabling 100% successful `localStorage` persistence and 0ms instantaneous hydration on all subsequent visits. Updated `fetchFeaturedQuotesMap` in `useBooks.ts` to query Supabase when cached spread count is `< 3`, ensuring the 2 cached pool spreads act as an instant-paint fallback while online requests retrieve all 16 spreads.',
        'Hero Book Incipit Preservation & 3D Preview Modal Parity (`src/components/presentation/HeroFeaturedBook3D.tsx`, `src/components/presentation/HeroFeaturedBook3D.test.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/BookPreviewModal.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Updated `HeroFeaturedBook3D.tsx` to check `rawPoolQuotes.length >= 3` (differentiating raw pool books from the static incipit prepended on classic hero books) so Spreads I & II render with 0ms delay on initial paint while `useFeaturedQuotes([featuredBook.id])` lazily backfills all 16 spreads on demand for the active Hero book in the background. Updated `BookPreviewModal.tsx` (`hasInlineBookQuotes = quotes.length >= 3`) so opening any volume renders the 2 cached spreads instantly on paint and seamlessly upgrades to 16 spreads upon query resolution without loading flickers.',
      ],
    },
  },
  {
    version: '2.9.14',
    date: '2026-11-10',
    title: 'Universal Tactile Search Ergonomics, Software Keyboard Dismissal & Content Anchor Encapsulation',
    sections: {
      Fixed: [
        'Universal Tactile Search Ergonomics, Keyboard Dismissal & Unified Submit (`src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `src/app/page.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved tactile search friction on mobile and tablet screens where virtual software keyboards remained permanently open after query execution, obscuring filtered items. Standardized on `inputRef.current?.blur()` on all form submissions across both Catalog and personal collections (Bookshelf, Favorites, Bookmarks, Notebook), immediately dismissing the on-screen keyboard upon search submission. Uncoupled live keystroke typing from per-letter scroll jumping in personal collection views to eliminate typing jitter while strictly preserving instant client-side filtering. Standardized on `enterKeyHint="search"` and rendered an in-pill submit button (`ArrowRight`) whenever text is present across all views, giving tactile users both physical on-screen and keyboard-driven submit actions.',
        'Content Anchor Centering & Collection Anchor Resolution (`src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `src/app/page.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `docs/DECISIONS.md`, `ADR-080`): Encapsulated `contentAnchorId` directly into `CollectionFloatingSearch`, invoking `smartScrollToContent(contentAnchorId, { offsetTop: 80 })` upon search submission to smoothly center the top of filtered collection content into view without viewport overshooting. Wired persistent content anchors across Catalog (`catalog-section`), Bookshelf & Favorites (`catalog-section`), Bookmarks (`bookmarks-grid-content`), and Notebook (`notebook-content-anchor`), resolving the stale non-existent `book-grid-content` fallback in `src/app/page.tsx` and eliminating boilerplate scroll handlers across parent views.',
      ],
    },
  },
  {
    version: '2.9.13',
    date: '2026-11-10',
    title: 'Universal SSR-Safe Storage Adapter, Inset Modal Inputs & Zero-Crash Persisted Stores',
    sections: {
      Fixed: [
        'Universal SSR-Safe Storage Adapter for Persisted Zustand Stores (`src/lib/safe-storage.ts`, `src/lib/safe-storage.test.ts`, `src/stores/use*Store.ts`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `ADR-080`): Resolved Vercel Node 22+ runtime warnings (`(node) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided`) and server-side render exceptions (`TypeError: Cannot read properties of undefined (reading \'setItem\')` when pre-mount initializers like `initializeTheme` dispatch store updates during SSR). Introduced `safeLocalStorage` implementing Zustand\'s `StateStorage` contract: on SSR (`typeof window === \'undefined\'`), `getItem` returns `null` and `setItem`/`removeItem` are safe no-ops, allowing server state to update in-memory without crashing. In browsers, operations delegate to `window.localStorage` with graceful try/catch error boundaries. Standardized all 9 persisted stores on `createJSONStorage(() => safeLocalStorage)`.',
        'Modal Input Inset Focus Ring, "X" Clear Button & Smart 2-Step Escape (`src/components/ui/Input.tsx`, `src/components/ui/Input.test.tsx`, `src/components/presentation/bookshelf/BookshelfManageModals.tsx`, `src/components/presentation/bookshelf/BookshelfManageModals.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Eliminated 2px active focus ring side-clipping in modals with `overflow-hidden` containers by adding `focus-visible:ring-inset` to `<Input />`, drawing the active ring inward against the element boundary. Added an interactive "X" clear button to Create and Rename Bookshelf inputs, paired with a hierarchical 2-step Escape key handler (first Escape resets non-empty text without closing the modal; second Escape closes the modal).',
        'Catalog Submit-on-Enter Floating Search & Smooth View Content Centering (`src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `src/app/page.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `docs/DECISIONS.md`, `ADR-080`): Differentiated Catalog search from personal collections: on Catalog, floating search holds local input state with `enterKeyHint="search"` and triggers queries strictly upon hitting Enter or tapping the in-pill submit button with the 2-character minimum guardrail (preventing premature API spam on every keystroke), while Bookshelf, Favorites, Bookmarks, and Notebook retain instant live-as-you-type client filtering. Whenever search queries are submitted or updated, smooth animated scrolling (`smartScrollToContent` / `scrollToCatalogSection`) brings the top of the relevant view\'s content into view without viewport jumping.',
        'Touch-Scroll Unblocking & Outside Pointer Dismissal (`src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved touch scroll blocking on mobile and tablet screens while floating search is open by removing `touch-none` and full-screen blocking backdrops in favor of `touch-pan-y` and document-level outside-pointer listeners. Allows touch users to freely swipe and scroll through filtered volumes behind the floating search bar while preserving outside tap-to-dismiss functionality.',
        'Database Joint-Authorship Lifespan Alignment & Resilient Dynamic Catalog Backfill (`scripts/sync-gutenberg-catalog.js`, `scripts/sync-gutenberg-catalog.test.ts`, `scripts/ingest-catalog.js`, `src/lib/catalog/supabase-provider.ts`, `src/lib/catalog/supabase-provider.test.ts`, `supabase/schema.sql`, `docs/DECISIONS.md`, `ADR-080`): Resolved missing catalog books on Page 2 (14 books instead of 16) under international jurisdictions (Life+70). Aligned multi-author lifespan calculation with Berne Convention Article 7bis by setting `max_author_death_year` to null when any co-author or translator has unlisted dates, allowing PostgreSQL B-Tree index scans (`WHERE max_author_death_year <= cutoffYear`) to filter unverified works at the database level. Hardened `SupabaseCatalogProvider.searchBooks` with bounded dynamic backfill (`MAX_BACKFILL_ITERATIONS = 2`) topping up runtime-withheld rows from subsequent database records so pages are guaranteed 100% full.',
      ],
    },
  },
  {
    version: '2.9.12',
    date: '2026-11-10',
    title: 'Dynamic 2-Shelf Capacity, Universal Ambient Docks, Animated Ambient Light & Zero-CLS Drawers',
    sections: {
      Added: [
        'Dynamic 2-Shelf Capacity Coupling & Left-to-Right Sequential Fill (`src/hooks/useBookshelfCapacity.ts`, `src/hooks/useBookshelfCapacity.test.ts`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/BookshelfRack.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `ADR-080`): Introduced `useBookshelfCapacity` with `useSyncExternalStore` and `calculateShelfCapacity(viewportWidth)` to couple Bookshelf page sizes to physical capacity (`bookshelfPageSize = shelfCapacity * 2`: 12 on mobile, 20 on tablet, 28 on laptop, 36 on desktop) while keeping Favorites Cover Grid at 12/24 for 2/3/4-column card alignment. Removed `Math.min(shelfCapacity, 12)` in `BookshelfRack.tsx` to pack Shelf 1 completely up to physical capacity ($C$) from left to right, then Shelf 2 up to $C$ from left to right, paginating to Page 2 only when both shelves are 100% full.',
        'Universal Bottom Sliding Catalog Filter Drawer (`src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/AdvancedFilterDrawer.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Standardized Catalog filters onto a unified, responsive bottom sliding panel (`y: \'100%\'` → `0`, `max-h-[88dvh]`, `max-w-4xl mx-auto rounded-t-2xl`) across all viewports, retiring the desktop `xl:` left sidebar (`xl:w-96`) to provide seamless spatial continuity when triggered from the bottom floating dock and giving facet chips ample horizontal breathing room.',
        'Universal Ambient Bottom Dock & Animated Ambient Light Illumination (`src/components/presentation/CollectionBottomDock.tsx`, `src/components/presentation/CollectionBottomDock.test.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/StickyCatalogToolbar.test.tsx`, `src/app/globals.css`, `docs/DECISIONS.md`, `ADR-080`): Standardized on a Universal Ambient Dock across all collection views and Catalog, keeping the navigation pill permanently docked at `translate-y-0`. At the top of the page (`scrollY < 60`), on non-scrollable pages, or when idle, the dock rests in an unobtrusive dimmed state (`opacity-30 hover:opacity-100 focus-within:opacity-100`), smoothly waking to `opacity-100` on active scrolling, hover, or focus. Muted the Scroll-to-Top (`ArrowUp`) button (`opacity-25 pointer-events-none`) when `scrollY < 60` with `aria-disabled="true"` and `title="Already at top"`. Replaced flat black shadows with rich multi-stop ambient shadows in Dark and Sepia modes, and added an isolated GPU-composited ambient breathing aura (`animate-ambient-breathe`) that softly pulses like library candlelight casting light onto the content behind the pill.',
      ],
      Fixed: [
        'Zero-CLS Scrollbar Elimination & Background Gesture Interception (`src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/AdvancedFilterDrawer.test.tsx`, `src/components/presentation/CollectionFilterDrawer.tsx`, `src/components/presentation/CollectionFilterDrawer.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Completely eliminated all mutations of `document.body.style.overflow` and `document.documentElement.style.overflow` across all viewports, preserving the invariant root scroller and vertical scrollbar to achieve mathematical 0.000 CLS and prevent horizontal content shifts. Intercepted background scrolling and gestures at the backdrop via `pointer-events-auto touch-none`, `onTouchMove={(e) => e.preventDefault()}`, and `onWheel={(e) => e.preventDefault()}` alongside `overscroll-contain` within the drawer body.',
        'Hardware-Accelerated 60fps/120fps GPU Compositor Pipeline (`src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/AdvancedFilterDrawer.test.tsx`, `src/components/presentation/CollectionFilterDrawer.tsx`, `src/components/presentation/CollectionFilterDrawer.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Accelerated filter drawer animation performance to a 60fps/120fps GPU pipeline by replacing per-frame Gaussian blur shaders (`backdrop-blur-2xs`) with a 0-raster `bg-black/60` dark scrim (`willChange: opacity`), replacing moving footer blur with solid `bg-card border-t border-border`, and isolating the sliding sheet to its own GPU compositing layer via `willChange: transform`, `backfaceVisibility: hidden`, and `[contain:strict]`.',
      ],
    },
  },
  {
    version: '2.9.11',
    date: '2026-11-10',
    title: 'Universal Bottom Capsule Docks, Catalog Mid-Scroll Search, 60fps Filter Drawers & Zero-Conflict Controls',
    sections: {
      Added: [
        'Universal Bottom Capsule Docks on All Resolutions, Floating Search & Catalog Mid-Scroll Search (`src/components/presentation/CollectionBottomDock.tsx`, `src/components/presentation/CollectionBottomDock.test.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/StickyCatalogToolbar.test.tsx`, `src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Extended the floating bottom capsule dock across all collection views (`CollectionBottomDock`) and the Catalog (`StickyCatalogToolbar`) to all devices and resolutions by removing `lg:hidden`, giving phone, tablet, and desktop users unified mid-scroll quick access to Search, Filters, View/Sort toggles, and Scroll to Top with automatic idle dimming (`opacity-30 hover:opacity-100`). Added mid-scroll Search to the Catalog dock connecting to `CollectionFloatingSearch`, and unblocked floating search across screen widths by removing `sm:hidden` so the search bar renders smoothly on tablet and desktop viewports.',
        'Square Icon-Only By Book / Chronological Notebook Toggle & Responsive Mobile Toolbar Streamlining (`src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `src/components/presentation/CollectionToolbar.tsx`, `src/components/presentation/CollectionToolbar.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Streamlined the Notebook view mode toggle in `NotebookView.tsx` into an exact square 32px × 32px (`h-8 w-8`) icon-only button displaying animated `Layers` (By Book) and `Clock` (Chronological) icons with full `aria-label` and `title` tooltips matching the adjacent sort direction button. Added `hiddenOnMobile` (`hidden sm:flex`) to `CollectionToolbar.tsx`, hiding the redundant parent toolbar on mobile phone screens (< 640px) while strictly preserving full top toolbar visibility on tablet and desktop screens.',
      ],
      Fixed: [
        'Zero-Shift Shelf Niches & Invariant Height Budget (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/BookshelfRack.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Eliminated vertical layout shifts (up to 45px) on Bookshelf when toggling sort directions by establishing an invariant minimum compartment height (`min-h-[320px]`) on the shelf niche row in `BookshelfRack.tsx`. Matches the maximum possible spine height (280px + 40px padding-top) so shelf compartment geometry never shrinks or expands as spines redistribute across shelves.',
        'Invariant Floating Dock Pill Dimensions & Zero-CLS Absolute Filters Badge (`src/components/presentation/CollectionBottomDock.tsx`, `src/components/presentation/CollectionBottomDock.test.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/StickyCatalogToolbar.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Locked the Filters button to an invariant 32px × 32px circular geometry (`w-8 h-8 rounded-full`) and anchored active filter counts to an absolute corner badge (`-top-1 -right-1`) across both collection docks (`CollectionBottomDock.tsx`) and the Catalog dock (`StickyCatalogToolbar.tsx`), stripping asymmetrical text labels and preventing Cumulative Layout Shift (CLS) and horizontal jumping inside the capsule dock.',
        'Card Grid Title Budget Normalization (`src/components/presentation/BookCard.tsx`, `src/components/presentation/BookCard.test.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarkCard.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Applied invariant 2-line title height budgets across `BookCard.tsx` (`min-h-[2.1rem] sm:min-h-[2.75rem]`) and `BookmarkCard.tsx` (`min-h-[2.75rem]`), eliminating grid row height collapse and vertical content shifts on Favorites and Bookmarks as cards reorder upon sort toggles.',
        '60fps GPU-Accelerated Filter Drawer Animation, Zero-Conflict Sort Hover & Standalone BackToTop Removal (`src/components/presentation/CollectionFilterDrawer.tsx`, `src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/CollectionSortDropdown.tsx`, `src/components/presentation/CollectionBottomDock.tsx`, `src/app/page.tsx`, `docs/DECISIONS.md`, `ADR-080`): Resolved filter drawer opening framing choppiness across `CollectionFilterDrawer` and `AdvancedFilterDrawer` by replacing main-thread JS spring physics with hardware-accelerated cubic-bezier curves (`duration: 0.28, ease: [0.16, 1, 0.3, 1]`), GPU layer promotion (`will-change-transform [transform:translateZ(0)]`), and `backdrop-blur-2xs`. Replaced moving-hit-target Framer `whileHover` with stationary GPU CSS `group-hover` transitions, and removed standalone `BackToTop` from `page.tsx` in favor of the capsule dock\'s integrated `ArrowUp` trigger.',
      ],
    },
  },
  {
    version: '2.9.10',
    date: '2026-11-10',
    title: 'Unified Mobile Collection Capsule Dock, Visual Viewport Floating Search & Catalog Dock Harmony',
    sections: {
      Added: [
        'Unified Mobile Collection Capsule Dock & Adaptive Dual-Arrow Sort Affordance (`src/components/presentation/CollectionBottomDock.tsx`, `src/components/presentation/CollectionBottomDock.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Introduced a compact, floating 4-button mobile bottom capsule dock (`CollectionBottomDock`, ~172px width, <50% mobile viewport) across Bookshelf, Favorites, Notebook, and Bookmarks. Features 1-tap Floating Search, Filter & Sort drawer trigger with active badge count, 2-state view mode or 180° rotating `ArrowUpDown` dual-arrow direction toggle, and smooth Scroll-to-Top with idle dimming (`opacity-30 hover:opacity-100`).',
        'Visual Viewport Dynamic Keyboard Elevation Floating Search & Ambient Glow (`src/components/presentation/CollectionFloatingSearch.tsx`, `src/components/presentation/CollectionFloatingSearch.test.tsx`, `src/hooks/useVisualViewportKeyboard.ts`, `src/hooks/useVisualViewportKeyboard.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Built a mobile floating search component connecting to the Visual Viewport API (`window.visualViewport`) via `useVisualViewportKeyboard` that smoothly elevates directly above on-screen virtual keyboards on tactile touchscreens, unblurs background content beneath it with a crisp drop shadow in light mode and amber ambient luminescence in dark mode, and animates entrance/exit via `<AnimatePresence>` with an instant X query clear button.',
        'Adaptive Bottom Sheet Filter & Sort Drawer (`src/components/presentation/CollectionFilterDrawer.tsx`, `src/components/presentation/CollectionFilterDrawer.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Implemented a mobile-first bottom sheet drawer matching Catalog\'s `AdvancedFilterDrawer` aesthetics with grab handle, tactile touch chips, `<AnimatePresence>` spring slide-up animations, and sticky footer actions (Reset All & Apply) dynamically adapting to Bookshelf shelves, Favorites sorting, Notebook marginalia sources & view modes, and Bookmarks reading statuses.',
      ],
      Fixed: [
        'Universal Bidirectional Collection Sorting & Neutral Dimension Taxonomy (`src/lib/book-sorting.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/CollectionFilterDrawer.tsx`, `src/components/presentation/CollectionSortDropdown.tsx`, `src/app/page.tsx`, `docs/DECISIONS.md`, `ADR-080`): Renamed fixed directional sort criteria across Bookshelf, Favorites, Bookmarks, and Notebook into neutral dimensions (`Date Added`, `Date Read`, `Date Annotated`, `Quote Count`, `Popularity`), enabling universal Ascending (↑) and Descending (↓) toggling across all temporal and numeric metrics. Upgraded `AdvancedFilterDrawer` with Framer Motion slide-overs, eliminated `xl:pl-96` shift, and added collapsible `<AnimatePresence>` spring transitions to `CollectionFilterDrawer`\'s direction section to eliminate layout jumps.',
        'Catalog Capsule Dock Harmony, 2-State Sort Toggle & Mobile FAB Deduplication (`src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/StickyCatalogToolbar.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Aligned the Catalog floating mobile capsule dock with collection bottom docks by updating idle scroll dimming to `opacity-30 hover:opacity-100`, consolidated view mode buttons into a single 2-state toggle button (`mobile-dock-view-mode-btn`), added an animated 2-state Most Recent (`Clock`) vs Most Popular (`Flame`) sort toggle button (`mobile-dock-sort-toggle-btn`) with Framer Motion rotation and crossfade, and centrally configured `<BackToTop className="hidden sm:block" />` across all views in `page.tsx` to eliminate duplicate floating action buttons on mobile screens.',
        'Zero-Drift Viewport Scroll Stabilization on In-Place Sort Toggles (`src/lib/scroll-utils.ts`, `src/lib/scroll-utils.test.ts`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/components/presentation/BookGrid.tsx`, `src/components/presentation/BookGrid.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `src/components/presentation/CollectionFilterDrawer.tsx`, `docs/DECISIONS.md`, `ADR-080`): Eliminated erratic, unpredictable viewport jumps during in-place sort/direction toggles by applying native CSS `overflow-anchor: none` across all content anchors (`#catalog-section`, `#book-grid-content`, `#bookmarks-grid-content`, `#notebook-content-anchor`), preventing browsers from artificially adjusting `window.scrollY`. Added `runPreservingScrollPosition` and an async query scroll-lock in `page.tsx` for 0px drift while preserving intentional view mode navigation and dedicated Back-to-Top buttons.',
      ],
    },
  },
  {
    version: '2.9.9',
    date: '2026-11-10',
    title: 'Single-Row Mobile Collection Toolbars, Inward Custom Sort Popover & Animated View Mode Toggle',
    sections: {
      Added: [
        'Single-Row Mobile Collection Toolbars & Inward Custom Sort Popover (`src/components/presentation/CollectionSortDropdown.tsx`, `src/components/presentation/CollectionSortDropdown.test.tsx`, `src/components/presentation/CollectionToolbar.tsx`, `src/components/presentation/CollectionToolbar.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Added `singleRowOnMobile` to `CollectionToolbar.tsx` and an inward-opening custom animated popover (`compact-sort-popover`, `absolute right-0 top-full mt-1.5 origin-top-right`) with `AnimatePresence` to `CollectionSortDropdown.tsx`. Guarantees 0px screen-edge clipping across all viewports and eliminates invisible overlay touch overlap by isolating the sort trigger to an exact 32px (`w-8 h-8`) hitbox with tactile click scaling (`active:scale-90`), active ring, and 180° icon rotation.',
        'Kinetic Drag-and-Scroll Bookshelf Shelves Strip & Compact Top Padding (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/BookshelfRack.test.tsx`, `src/app/page.tsx`, `docs/DECISIONS.md`, `ADR-080`): Transformed the Bookshelf shelf switcher into a single-row horizontal kinetic strip (`bookshelf-shelves-strip`) powered by `attachHorizontalDragAndWheelScroll` with touch-pan and mouse drag/wheel scrolling and non-wrapping shelf buttons (`shrink-0 whitespace-nowrap`), while tightening top spacing (`pt-1 sm:pt-2 pb-6`, `space-y-6 sm:space-y-8`, and toolbar `mb-4 sm:mb-6`) to match the compact vertical rhythm of Catalog and Favorites.',
      ],
      Fixed: [
        'Tactile Notebook Mode Toggle & Smooth Crossfade Transitions (`src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Consolidated the Notebook segmented scrubber into a single state-toggle button (`notebook-view-mode-toggle`) with tactile press feedback (`active:scale-95`) and Framer Motion crossfade/rotation (`-15° → 0° → 15°`) between Grouped by Book (`Layers`) and Chronological Stream (`Clock`), with responsive label collapsing (`hidden sm:inline`) and independent hitbox boundaries.',
      ],
    },
  },
  {
    version: '2.9.8',
    date: '2026-11-09',
    title: 'Unified Bookmarks Reading Ledger Toolbar, Direction-Aware Sort Affordance & Streamlined Collection Navigation',
    sections: {
      Added: [
        'Unified Bookmarks Reading Ledger Toolbar & Integrated Status Dropdown (`src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `src/components/presentation/CollectionToolbar.tsx`, `src/components/presentation/CollectionToolbar.test.tsx`, `src/types/book.types.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/hooks/reader/useContinueReadingLedger.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Eliminated redundant horizontal underline tabs (`EditorialUnderlineTabs`) in the Bookmarks Reading Ledger (`BookmarksView.tsx`), integrating a compact, accessible Status Filter dropdown (`filterOptions`: `All Volumes`, `In Progress`, `Completed`, `On Hold`, `Downloaded`) with live volume counts directly into the shared `CollectionToolbar.tsx`.',
        'Direction-Aware Sort Affordance & Base Field Simplification (`src/components/presentation/CollectionSortDropdown.tsx`, `src/components/presentation/CollectionSortDropdown.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Simplified bookmarks sorting into 4 base fields (`Recently Read`, `Title`, `Author`, `Progress`) and added an external, clickable Sort Direction button (`collection-sort-direction-btn`) adjacent to the select in `CollectionSortDropdown.tsx` that smoothly toggles Ascending (↑) and Descending (↓) for multi-directional fields while disabling (`opacity-40 cursor-not-allowed`) for fixed single-direction criteria like Recently Read.',
      ],
      Fixed: [
        'Two-Handed Tactile Collection Toolbar & Adaptive Single-Row Ergonomics (`src/components/presentation/CollectionToolbar.tsx`, `src/components/presentation/CollectionToolbar.test.tsx`, `src/components/presentation/CollectionSortDropdown.tsx`, `src/components/presentation/CollectionSortDropdown.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Streamlined `CollectionToolbar.tsx` with two-handed tactile edge anchoring on narrow viewports (`justify-between md:justify-end`: Status Filter flush left and Sort + Mode flush right in Bookmarks; Sort flush left and View Mode scrubber flush right in Notebook), adaptive single-row layout (`sm:flex-row`) for single-control views (Bookshelf and Favorites) on screens >= 640px, and non-truncating dropdown widths.',
        'Single-Column Notebook Tactile Scroll Focus & 1:1 Desktop Hover Parity (`src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/presentation/NotebookQuoteCard.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Introduced an active viewport scroll focus zone in `NotebookView.tsx` for single-column displays (< 1024px) with a central 46% focus band, top/bottom boundary guards, and outside-tap dismissal, matching exact desktop hover styling parity (`border-primary/40` and `shadow-booksaw-hover` without perimeter halo rings or conflicting left-spine colors) on `NotebookQuoteCard.tsx`.',
        'Bookmarks Compact Status Pill Default & 2-Column Notebook Grid Parity (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarkCard.test.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Adopted the compact text-only reading status pill (`text-[10px] px-2 py-0.5 rounded-full`) in `BookmarkCard.tsx` by default, eliminating leading icons, truncation measuring logic, and hover popover flicker. Aligned `BookmarksView.tsx` to `grid-cols-1 lg:grid-cols-2 gap-4` matching Notebook card widths (~580px) and expanded the tactile scroll focus threshold to `< 1024px`.',
      ],
    },
  },
  {
    version: '2.9.7',
    date: '2026-11-09',
    title: 'Google OAuth PKCE Authentication, Connected Accounts Linking/Unlinking & Anti-Lockout Password Provisioning',
    sections: {
      Added: [
        'Google OAuth PKCE Sign-In/Sign-Up, Active-Route Preservation, Callback Error Differentiation & Search Console Verification (`src/components/auth/AuthModal.tsx`, `src/components/auth/AuthModal.test.tsx`, `src/stores/useAuthStore.ts`, `src/stores/useAuthStore.test.ts`, `src/app/auth/callback/route.ts`, `src/app/auth/callback/route.test.ts`, `src/app/providers.tsx`, `src/app/providers.test.tsx`, `src/config/site-config.ts`, `src/config/site-config.test.ts`, `src/app/layout.tsx`, `src/app/layout.test.tsx`, `.env.example`, `DEVELOPMENT.md`, `README.md`, `docs/DECISIONS.md`, `ADR-005`, `ADR-080`): Added the **Continue with Google** OAuth 2.0 / PKCE action button (`google-oauth-button`) to `sign_in` and `sign_up` views in `AuthModal.tsx` with independent `isOAuthSubmitting` state, preserved non-root paths (`?next=`) across OAuth redirects in `useAuthStore.signInWithOAuth`, differentiated OAuth cancellations (`/?auth_error=oauth_failed`) from expired OTP links (`/?auth_error=verification_failed`), and wired optional `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` into `resolveGoogleSiteVerification()` and `metadata.verification`.',
        'Connected Accounts Linking/Unlinking, Adaptive First-Password Provisioning & Anti-Lockout Guard (`src/stores/useAuthStore.ts`, `src/stores/useAuthStore.test.ts`, `src/hooks/useAccountSecurityActions.ts`, `src/hooks/useAccountSecurityActions.test.ts`, `src/components/account/AccountSecuritySection.tsx`, `src/components/account/AccountSecuritySection.test.tsx`, `src/app/account/page.tsx`, `docs/DECISIONS.md`, `ADR-005`, `ADR-080`): Implemented `linkOAuthIdentity` (`supabase.auth.linkIdentity`) and `unlinkOAuthIdentity` (`supabase.auth.unlinkIdentity`) in `useAuthStore.ts` alongside the **Connected Accounts** card (`connected-accounts-card`) in `AccountSecuritySection.tsx`; adapted the password form into **Set Account Password** mode (`oauth-set-password-banner`) without requiring a current password for Google-only users (`!hasPasswordIdentity`) while enforcing an anti-lockout guard (`google-unlink-lockout-hint`) that prevents unlinking a user\'s sole login identity.',
        'Desktop & Tactile Account Menu, Docked Shadow/Border Handoff, Mobile Single Quote & `BrandLogo` (`src/components/ui/BrandLogo.tsx`, `src/components/presentation/Navbar.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/LiteraryQuotes.tsx`, `src/hooks/useScrollDirection.ts`, `src/app/page.tsx`, `src/components/presentation/Footer.tsx`, `src/app/loading.tsx`, `src/components/account/AccountIdentityCard.tsx`, `docs/DECISIONS.md`, `ADR-080`): Added tactile tap-to-toggle and outside-tap dismissal with name-only header typography to `navbar-account-hover-menu` (`z-40`) in `Navbar.tsx`, **Sign Out** pill in `AccountIdentityCard.tsx`, `isDocked` shadow/border handoff (`hasShadow` `sm:shadow-none` + `border-b`) under `Navbar`, single quote card mobile display (`hidden sm:flex`) with `shrink-0 whitespace-nowrap` Discover More alignment in `LiteraryQuotes.tsx`, and centralized soaring book emblem into `BrandLogo.tsx` (`30 38 456 456`).',
        'PWA Desktop Shortcut Parity, Icon Query Bumps (`?v=4`) & Service Worker v7 Cache Upgrade (`src/app/manifest.ts`, `src/app/manifest.test.ts`, `src/app/layout.tsx`, `src/app/layout.test.tsx`, `public/sw.js`, `scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `ADR-080`): Shortened the PWA manifest `name` to "Bookarium" for clean OS desktop shortcuts, bumped icon and OpenGraph preview cache-busting query strings to `?v=4` across `manifest.ts` and `layout.tsx`, and upgraded the Service Worker cache name to `bookarium-app-shell-v7` (`public/sw.js`) with `x-bookarium-sw-precache: 1` header tagging on `install` and `CACHE_URLS` requests to purge stale cached assets and prevent background worker warming from triggering server-side auth token refreshes.',
      ],
      Fixed: [
        'Post-Logout Google OAuth Hydration Mismatch, Chunked-Cookie Session Refresh Isolation & Transient Reload Resilience (`src/app/auth/callback/route.ts`, `src/app/auth/callback/route.test.ts`, `src/app/layout.tsx`, `src/app/layout.test.tsx`, `src/lib/supabase/middleware.ts`, `src/lib/supabase/middleware.test.ts`, `src/proxy.ts`, `src/proxy.test.ts`, `public/sw.js`, `src/stores/useAuthStore.ts`, `src/stores/useAuthStore.test.ts`, `src/components/presentation/Navbar.tsx`, `docs/DECISIONS.md`, `ADR-005`, `ADR-080`): Stamped `bookarium-auth-hint=authenticated` on `/auth/callback` redirects, matched chunked OAuth cookies (`/^sb-.*-auth-token(\\.\\d+)?$/`) in `layout.tsx` and `middleware.ts`, guarded `middleware.ts` `setAll` against empty `Max-Age=0` cookie deletions from losing parallel server refreshes, skipped `updateSession` in `src/proxy.ts` (`shouldSkipSessionRefresh`) for `/auth/*`, `/sw.js`, `<Link>` prefetches, and `x-bookarium-sw-precache: 1` Service Worker warm requests, and preserved `sessionData.session.user` across transient reload errors in `useAuthStore.initializeAuth`.',
        'Verified-Session Cloud Sync Gate, Cross-Account Store Isolation & Zero-Drift Verification Deduplication (`src/app/providers.tsx`, `src/app/providers.test.tsx`, `src/stores/useAuthStore.ts`, `src/stores/useAuthStore.test.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/lib/bookshelf-cloud-sync.test.ts`, `scripts/verify-build.js`, `SECURITY.md`, `AGENTS.md`, `.agents/AGENTS.md`, `docs/DECISIONS.md`, `ADR-005`, `ADR-080`): Gated `syncAllStoresWithCloud` on `!isLoading && user?.id` in `src/app/providers.tsx`, serialized `clearLocalUserStores({ wipeDeviceStorage: false })` in `useAuthStore.initializeAuth` when a cached session transitions to `null` or a different `user.id`, discarded cross-account stale `user_id` outbox items in `executeFlushOutbox`, decoupled `Pass 5` governance/documentation failure banners and non-security AST/performance entries from security vulnerability reporting in `scripts/verify-build.js` and `SECURITY.md`, and deduplicated `Stage 3` vs. `Stage 5` verification with an explicit `Stage 3 -> Stage 4 -> Stage 5` rollback loop in `AGENTS.md` and `.agents/AGENTS.md`.',
      ],
    },
  },
  {
    version: '2.9.6',
    date: '2026-11-07',
    title: 'Zero-Key Social Share Modal, Signed Share Tokens & Stateless OpenGraph Reading Card Thumbnails',
    sections: {
      Added: [
        'Client-Side HTML5 Canvas Reading Card Engine & Tamper-Proof Signed Share Tokens (`src/lib/reading-card-export.ts`, `src/lib/reading-card-export.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Built a zero-key 2D `<canvas>` reading card generator (`renderReadingCardToCanvas`, `exportReadingCardBlob`, `wrapCanvasText`, `CARD_PALETTES`) rendering `1200 × 630` archival bookplate cards in `< 15ms` across `Light`, `Sepia`, and `Dark` palettes with ornamental borders, `GUTENBERG #<bookId>` badge, serif title/author wrapping, and optional live reading progress (`<progress>% COMPLETED • SECTION <X> OF <Y>`), plus a book-bound FNV-1a signed Base64URL token codec (`encodeReadingCardShareToken`, `decodeReadingCardShareToken`, `buildReadingCardShareUrl`) and 8-platform social Web Intent URL builder (`buildReadingShareText`, `buildSocialShareUrls`).',
        'Zero-Scroll Share Modal, Unified Tablet/Mobile Reader Toolbar (`< 1024px`) & Balanced Bottom-Bar Sizing (`src/components/reader/ReaderShareModal.tsx`, `src/components/reader/ReaderShareModal.test.tsx`, `src/components/reader/ReaderHeader.tsx`, `src/components/reader/ReaderHeader.test.tsx`, `src/components/reader/ReaderFooter.tsx`, `src/components/reader/ReaderFooter.test.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderSurface.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Wired `ReaderShareModal` (`z-[10005]`) to desktop (`reader-share-button`) and mobile/tablet (`mobile-reader-share-btn`) share triggers in `ReaderHeader.tsx`, syncing the card theme to the active reader theme and fitting all viewports with zero internal scroll via a `2 × 4` `grid-cols-4` social grid (`X`, `Reddit`, `WhatsApp`, etc.); unified the `< 1024px` (`lg:hidden`) reader bar by keeping only `Share` in the top header and extending the bottom bar (`min-h-[34px]` TOC button, `p-2` `Search`/`Settings`, `min-h-[36px]` `Prev`/`Next`) and floating tools pod (`footer-floating-tools-bar`) to tablets.',
        'Stateless On-the-Fly OpenGraph Social Card Unfurling (`src/proxy.ts`, `src/proxy.test.ts`, `src/app/read/[id]/layout.tsx`, `src/app/read/[id]/layout.test.tsx`, `src/app/api/books/content/route.ts`, `src/app/api/books/content/route.test.ts`, `docs/DECISIONS.md`, `ADR-080`): Forwarded valid `?s=<token>` share tokens via `x-bookarium-share-token` in `src/proxy.ts` to `generateMetadata` in `src/app/read/[id]/layout.tsx` and rendered `1200 × 630` PNG reading cards on the fly in `GET /api/books/content?id=<bookId>&type=card&s=<token>` using `ImageResponse` (`next/og`, `s-maxage=86400`), so WhatsApp, Reddit, X, Facebook, LinkedIn, Telegram, Discord, and Bluesky unfurl the exact themed reading card thumbnail with zero Vercel or Supabase storage.',
      ],
      Fixed: [
        'Damped Pinch-to-Zoom (`14px` Deadzone + `24px`/Step) & Device-Adaptive Default Font Size (`15px`/`17px`/`18px`) (`src/config/reader-config.ts`, `src/config/reader-config.test.ts`, `src/hooks/reader/useReaderGestures.ts`, `src/hooks/reader/useReaderGestures.test.ts`, `src/stores/useReaderStore.ts`, `src/stores/useReaderStore.test.ts`, `src/stores/useAuthStore.ts`, `src/lib/preferences-sync.ts`, `src/lib/preferences-sync.test.ts`, `src/components/reader/ReaderControls.test.tsx`, `src/components/account/AccountTypographySubPanel.test.tsx`, `src/app/read/[id]/page.tsx`, `src/app/read/[id]/page.test.tsx`, `src/app/account/page.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/app/globals.css`, `src/stores/useAccoladesStore.ts`, `src/stores/useAccoladesStore.test.ts`, `src/app/account/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Calibrated 2-finger pinch-to-zoom with a `14px` deadzone and `24px`-per-`1px` step damping, and added device-adaptive default font size resolution (`15px` phone `< 640px`, `17px` tablet `640px–1023px`, `18px` desktop `>= 1024px`, `[15, 18, 22]` presets).',
        'Unified Full-Catalog RDF Download-Count Ingestion, Search-Vector Trigger Guard, Sticky Write Pacing & De-Duplicated Quotes Sync Telemetry (`supabase/schema.sql`, `scripts/sync-gutenberg-catalog.js`, `scripts/sync-gutenberg-catalog.test.ts`, `scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`, `.github/workflows/quotes-sync.yml`, `docs/PIPELINE_GUIDE.md`, `docs/DECISIONS.md`, `ADR-080`): Added `streamGutenbergRdfDownloadCounts` (`rdf-files.tar.bz2`) and `GUTENBERG_CSV_FEED_MIRRORS` with live `MB/s` download telemetry to attach 30-day `download_count` values across all 78,461 volumes in `normalizeCsvRow` and `filterChangedOrNewBooks`; guarded `public.books_search_vector_trigger()` with `IS DISTINCT FROM` so `download_count`-only upserts never dirty `idx_books_search_vector`, added sticky dynamic write pacing (`[25, 100]`), and updated `quotes-sync.yml` (`cron: 37 */2 * * *` without `--schedule-gate`) and `sync-featured-quotes.js` (`formatConsoleSummary` + single-line per-book progress logs with inline wait time).',
        'Zero-Vulnerability Audit, Scoped Minimatch Overrides & Non-Breaking Dependency Upgrades (`package.json`, `package-lock.json`, `scripts/generate-architecture-matrix.js`, `docs/DECISIONS.md`, `ADR-080`): Upgraded 15 dependencies across runtime and tooling (`next` to `^16.4.5`, `eslint-config-next` to `^16.4.5`, `@supabase/supabase-js` to `^2.119.0`, `@tanstack/react-query` to `^5.107.1`, `zustand` to `^5.1.0`, `lucide-react` to `^1.70.0`, `@vercel/speed-insights` to `^2.1.0`, `tailwindcss` to `^4.3.5`, `@tailwindcss/postcss` to `^4.3.5`, `@babel/parser` & `@babel/traverse` to `^8.1.0`, `eslint` to `^10.14.0`, `knip` to `^6.44.2`, `@vitejs/plugin-react` to `^6.2.1`, `concurrently` to `^10.0.7`), and added scoped `minimatch: "^11.0.1"` overrides for `eslint` and `@eslint/config-array` in `package.json` to resolve GHSA-g3hv-75wg-m249 and bring `npm audit` to 0 vulnerabilities across all dependencies.',
      ],
    },
  },
  {
    version: '2.9.5',
    date: '2026-11-07',
    title: 'Symmetrical Mobile Reader Layout, Translucent Line Guide, Inertial Floating Tools Pod & Bottom Sheet Pull-to-Dismiss',
    sections: {
      Added: [
        'Symmetrical Mobile Reader Layout, Page-Turn Animation Restoration & Translucent In-Page Line Guide (`src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderRowBookmark.tsx`, `src/app/globals.css`, `src/components/reader/ReaderSurface.test.tsx`, `src/components/reader/ReaderRowBookmark.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Balanced mobile reader article padding (`px-5 sm:px-14 md:px-16`) to center title, author, and body text, and scoped mobile nested animation suppression in `globals.css` to `.animate-view-slide-*` containers to restore the `180ms` `.animate-page-turn` transition on phones. Streamlined the line bookmark into an icon-only handle (`mr-0.5 sm:mr-2`) with translucent resting states (`opacity-35` active, `opacity-25 sm:opacity-0` at Row 0 for touch discoverability) that elevates to `opacity-100` on touch, hover, or drag.',
        'Contoured Mobile TOC Button, Inertial Floating Tools Pod & Bottom Sheet Pull-Down-to-Dismiss (`src/components/reader/ReaderFooter.tsx`, `src/components/reader/ReaderDrawerShell.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/app/read/[id]/page.tsx`, `src/components/reader/ReaderFooter.test.tsx`, `src/components/reader/ReaderDrawerShell.test.tsx`, `src/components/reader/TextHighlightPopover.test.tsx`, `src/app/account/page.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Styled the mobile chapter trigger as a contoured button, arranged `[Search] [Settings]` on the right, and rendered the vertical toolbar via `createPortal` at `z-[10002]` with live Expanded (`252px`) / Minimized (`152px`) Read Aloud clearance, a ref-based `3.0s` idle opacity timer (`opacity-35`), whole-pod `6px` drag discrimination, velocity-based inertial flick projection, swipe-right dismissal, `isSelectionPopoverOpen` auto-suspend, and pull-down-to-dismiss (`> 70px`) across all 5 Reader Bottom Sheets in `ReaderDrawerShell.tsx`.',
      ],
    },
  },
  {
    version: '2.9.4',
    date: '2026-11-07',
    title: 'GitHub Collaboration Template Modernization, Automated Version Placeholder Sync & Pass 5 Anti-Drift Gate',
    sections: {
      Added: [
        'GitHub Collaboration Template Modernization (`.github/ISSUE_TEMPLATE/config.yml`, `.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `.github/ISSUE_TEMPLATE/good_first_issue.yml`, `.github/pull_request_template.md`, `CONTRIBUTING.md`, `ADR-080`): Streamlined the GitHub issue chooser by removing redundant `contact_links` from `config.yml`, and modernized `bug_report.yml` (severity dropdown, PC/Tablet/Mobile device categories, screen aspect ratio, theme mode, network/cache mode, and visual attachments), `feature_request.yml` (all v2 architectural layers, target device form factor, and mockups), `good_first_issue.yml` (technology area, estimated effort, and 95% V8 coverage floor), and `pull_request_template.md` (`Closes #` issue linking).',
        '8-File Version Sync, Zero-Bloat Script Pruning & Pass 5 Anti-Drift Gate (`scripts/generate-changelog.js`, `scripts/verify-build.js`, `scripts/generate-architecture-matrix.js`, `AGENTS.md`, `.agents/AGENTS.md`, `ADR-080`): Pruned the redundant 0-byte `scripts/new-adr.js` stub, extended `syncReleaseVersionFiles()` in `scripts/generate-changelog.js` to automatically propagate `RELEASES[0].version` to `bug_report.yml`, and expanded `Pass 5` in `scripts/verify-build.js` to enforce non-empty `scripts/*.js` files, valid `npm run` commands, `src/` file path existence on disk, version placeholder parity, and the 95% coverage floor across all `.github` collaboration templates.',
        'Sink-Scoped Request Taint Analysis & Categorized Sanitizer Sets (`scripts/eslint-rules/bookarium-security.js`, `scripts/eslint-rules/bookarium-security.test.ts`, `SECURITY.md`, `ADR-080`): Upgraded `bookarium-security.js` with categorized sanitizer sets (`UNIVERSAL_SANITIZER_FUNCTIONS`, `FETCH_SANITIZER_FUNCTIONS`, `REDIRECT_SANITIZER_FUNCTIONS`, `DB_AND_QUERY_SANITIZER_FUNCTIONS`) and sink-scoped taint tracking to catch cross-sink misuse (e.g. routing query parsers to fetch or redirects) while preserving recursive `new URL(...)` redirect propagation across mirror hops with full 1:1 test coverage.',
        'Fellowship Participant Column Guard, Ceiling Constraints & CI Deduplication (`supabase/schema.sql`, `scripts/verify-build.js`, `.github/workflows/ci.yml`, `docs/PIPELINE_GUIDE.md`, `ADR-080`): Appended trigger `public.enforce_fellowship_update_guard()` on `public.reader_circles` and `public.symposium_sessions` locking sensitive columns against non-leader edits, and created ceiling `CHECK` constraints on user inputs (`chk_profiles_bio_length`, `chk_user_annotations_note_length`, `chk_user_annotations_selected_text_length`, `chk_user_reading_habits_active_dates_bound`). Fortified `scripts/verify-build.js` (`Pass 0.75` Pillar 6) with automated trigger, constraint, and Rule 9 local store teardown checks, and deduplicated `.github/workflows/ci.yml` by running `npm run verify:build` directly.',
      ],
    },
  },
  {
    version: '2.9.3',
    date: '2026-11-06',
    title: 'Instant Frame-0 Quote Hydration, Zero-Flash Header Cookie Synchronization & Nav Transition Parity',
    sections: {
      Fixed: [
        'Instant Frame-0 Featured Book Quote Rendering (`src/components/presentation/HeroFeaturedBook3D.tsx`, `src/components/presentation/HeroSearch.tsx`, `src/config/featured-books.ts`, `ADR-080`): Eliminated the artificial delay on the 3D Featured Book quote by locking Spread 1 (cover quote + first 2-page spread) to immutable curated text across all 27 featured classics, with background database quotes queued as Spreads 2–16 for user-initiated shuffling. HeroSearch passes `isQuoteDataReady={true}`, allowing the book title, author, and quote to paint simultaneously on Frame 0 at full opacity without blank boxes or timeouts.',
        'Zero-Flash Header Cookie Synchronization for Theme Switcher & Account Button (`src/components/presentation/Navbar.tsx`, `src/stores/useThemeStore.ts`, `src/stores/useAuthStore.ts`, `src/app/layout.tsx`, `src/app/providers.tsx`, `ADR-080`): Eliminated post-refresh header repaints across the Theme Switcher and Account button by synchronizing preferences to lightweight HTTP cookies: `applyThemeToDocument` stamps `bookarium-theme-preference` (`max-age=1y; SameSite=Lax`) while `syncAuthCookieHint` stamps `bookarium-auth-hint` (`authenticated` vs. `guest`, `max-age=30d`), enabling `layout.tsx` to read preferences during server rendering, apply the exact theme class (`dark` / `sepia`) to `<html>`, and pass `initialTheme` and `initialIsAuthenticated` into `Providers` (`AuthHintContext`); `Navbar.tsx` references store `theme` directly without forcing `hasMounted ? theme : "light"` (eliminating Sun -> Moon/Coffee icon swaps) and evaluates `isAuth` from session state and auth cookie hints on Frame 0, rendering the interactive `Account` link immediately without flashing `Sign In`.',
        'Synchronized 200ms Nav Tab Color Transitions & Pre-Paint Layout Measurement (`src/components/presentation/Navbar.tsx`, `src/app/page.tsx`, `docs/DECISIONS.md`, `ADR-061`): Synchronized top navigation button text color and icon transition durations (`duration-200`) and cubic-bezier easing (`ease-[cubic-bezier(0.22,1,0.36,1)]`) with the tier-adaptive gliding underline indicator cradle. Integrated `useIsomorphicLayoutEffect` for pre-paint tab dimension measurement and React 19 `startTransition` during view switching in `page.tsx`, eliminating main-thread layout freezing, dropped color transition frames, and visual pop-in when switching between Catalog, Bookshelf, Favorites, Notebook, and Bookmarks.',
        'V8 Statement Coverage Expansion for CI Resilience (`src/config/literary-quotes.ts`, `src/config/config.test.ts`, `src/hooks/useCatalogFilters.test.ts`, `src/hooks/queries/useBooks.test.ts`, `src/hooks/useAccountSecurityActions.test.ts`, `src/hooks/reader/useGutenbergParserWorker.test.ts`, `ADR-080`): Streamlined `selectHourlyLiteraryQuotes` by removing unreachable duplicate loops and expanded unit test assertions across browser `popstate` filter synchronization, `usePrefetchNextPage` query parameter forwarding, deterministic quote-enriched book cache ordering, security cooldown timers, and Web Worker instantiation/teardown paths.',
        '20-Page Gutendex Popularity Hydration & Cooled-Off Popularity Demotion (`scripts/sync-gutenberg-catalog.js`, `scripts/sync-gutenberg-catalog.test.ts`, `ADR-080`): Scaled `syncPopularDownloadCounts` from 16 to 20 Gutendex pages (640 books) to hydrate all 500 English Popular volumes in `Featured Quotes Sync` with weekly download counts, and implemented cooled-off popularity demotion (`minEntriesForDemote = 500`) to step down stale volumes in the Top 1,000 absent from newly fetched pages to `minFetchedCount - 1` while safeguarding hero classics.',
        'Pure SPA Brand Logo Navigation & Page-Refresh Theme Sync (`src/components/presentation/Navbar.tsx`, `src/lib/preferences-sync.ts`, `src/app/read/[id]/page.tsx`, `src/app/account/page.tsx`, `src/stores/useThemeStore.ts`, `src/app/providers.tsx`, `ADR-080`): Aligned `handleBrandClick` in `Navbar.tsx` with SPA tab navigation (`onBrandReset()` + `onViewChange("catalog")` or `router.push(ROUTES.HOME)` without `window.location.reload()`), guarded `initializeTheme` in `Providers.tsx` and `useThemeStore.ts` (`getClientPersistedTheme()` and `getInitialState().theme` SSR snapshot synchronization), and wired `Navbar`, `ReaderHeader`, `ReaderFooter`, and `AccountPage` theme toggles to update `useReaderStore.setTheme` and `schedulePreferencesCloudSync(0)` with LWW self-healing in `reconcileCloudPreferencesWithLocal` so Dark and Sepia themes persist without SSR hydration errors across brand clicks and page refreshes.',
      ],
    },
  },
  {
    version: '2.9.2',
    date: '2026-11-04',
    title: 'Decoupled Editorial Hero Spotlight, Autonomous Catalog Filtering & Multi-Lingual Discovery Resilience',
    sections: {
      Added: [
        'Decoupled Editorial Hero Spotlight & Autonomous Multilingual Catalog Filtering (`src/components/presentation/HeroSearch.tsx`, `src/components/presentation/HeroSearch.test.tsx`, `docs/DECISIONS.md`, `ADR-080`): Decoupled the 3D Featured Book selection key strictly to `${hourlyIndex}|${country}` by removing topic and language parameters from `selectHourlyHeroFromPool`, establishing a clear separation of concerns where the 3D Featured Book functions as a stable editorial showcase rotating predictably by jurisdiction with authentic literary quotes, while `LanguageSelector` and `Explore Topics` exclusively filter the 78,000+ Gutenberg volumes in the Catalog Grid below, eliminating quote-scarcity fallback swaps on non-English catalog browsing with full 1:1 co-located test coverage.',
        '50-Book Two-Tier Quotes Sync Expansion, Zero-Query Run Report & Live Dual-Progress Telemetry (`scripts/sync-featured-quotes.js`, `scripts/sync-featured-quotes.test.ts`, `.github/workflows/quotes-sync.yml`, `docs/PIPELINE_GUIDE.md`, `README.md`, `ADR-080`): Scaled default `Featured Quotes Sync` batch capacity from 25 to 50 books per run (`40 Popular + 10 Recent`, backfilling all 50 slots to Top Popular when Recent is 100% ingested) with default `limit: 50` across CLI and GitHub Actions workflow, paired with an initial Two-Tier Pool Status banner before mirror downloads, real-time dual-progress tags (`[Top 1/50 · Pool: 126/500 (25.2%)]` / `[Recent 1/10 · Pool: 60/64 (93.8%)]`), and a comprehensive Markdown Run Report appended to the console and GitHub Actions job summary with tier progress, ETA, and a per-book ledger at zero extra Supabase queries.',
        'Book-Language Read-Aloud Voice Filtering, Mobile Neural Voice Detection, Account Preview Auto-Selection & 15-Suite Test Fortification (`src/lib/speech-utils.ts`, `src/lib/speech-utils.test.ts`, `src/hooks/reader/useReaderSpeech.ts`, `src/components/account/AccountNarrationSubPanel.tsx`, `src/components/account/AccountNarrationSubPanel.test.tsx`, `ADR-018`, `ADR-080`): Filtered Reader TTS voices to match the book language (`isVoiceLanguageCompatible` with fallback), normalized Android `en_US` -> `en-US` locales (`normalizeSpeechLang`), expanded `isNaturalVoice` across `voiceURI` (`network`/`wavenet`) and `localService === false`, unified `getVoiceQualityScore`, `sortVoicesByQuality`, and `resolveBestVoice` in `speech-utils.ts`, sorted Account Narration natural and standard dropdowns descending by quality, and bound Auto-Select (`speechVoiceURI === null`) to the highest-scoring voice so "Test Voice" previews authentic neural voices rather than unassigned OS mechanical fallbacks.',
        'Strict Cross-Origin Pass-Through in Service Worker, Same-Origin Cover Proxy & Offline Cover Blob Caching (`public/sw.js`, `src/app/api/books/content/route.ts`, `src/lib/offline-storage.ts`, `src/hooks/useOfflineBooks.ts`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/test/setup.ts`, `ADR-080`): Fixed disappearing book covers on refresh by removing cross-origin image interception (`isGutenbergCover`) from `public/sw.js`, enabling native browser `img-src` and HTTP disk caching. Extended same-origin `GET /api/books/content?id=<id>&type=cover` to stream cover JPEGs server-side across Gutenberg mirrors (`aleph`, `pglaf`, `readingroo.ms`, `www.gutenberg.org` with 2MB caps and `s-maxage=604800` Edge CDN caching), allowing `useOfflineBooks` and `offline-storage.ts` to fetch `/api/books/content?id=<id>&type=cover` and persist `coverBlob` in IndexedDB so downloaded volumes display covers offline without CORS/CSP blocks, and unified `globalThis.Blob` with `node:buffer` `Blob` in `src/test/setup.ts` for Node 22 CI & Node 24 parity.',
        'Zero-CLS Unified Telemetry Radar Pill, Hourly Quote Treasury Rotation & Dynamic Line-Budget Spread Layout (`src/components/presentation/StickyCatalogToolbar.tsx`, `src/config/literary-quotes.ts`, `src/components/presentation/LiteraryQuotes.tsx`, `src/lib/gutenberg/passages.ts`, `scripts/sync-featured-quotes.js`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/NotablePassagesSpread.tsx`, `src/components/presentation/HeroFeaturedBook3D.tsx`, `ADR-080`): Eliminated Cumulative Layout Shift (0.00 CLS) in the catalog bar with a fixed-geometry status radar and collision-aware popover diagnostics across Bookarium DB and Gutendex API, added deterministic hourly rotation to *Words That Shaped Humanity* via `selectHourlyLiteraryQuotes`, upgraded quote extractors (`safeCleanQuote` and `wrapCleanQuote`) with sentence-end and whole-word boundary truncation, and added `resolveSpreadQuoteLayout` and `formatCleanQuote` to dynamically pack Left-Page, Right-Page, and Cover quotes within vertical line budgets with smart tertiary promotion and cross-page deduplication.',
      ],
      Fixed: [
        'Adaptive Repository Auto-Discovery, NEXT_PUBLIC_GITHUB_REPO & Platform Secrets Matrix (`src/config/site-config.ts`, `src/config/site-config.test.ts`, `next.config.ts`, `scripts/ingest-translations.js`, `scripts/sync-featured-quotes.js`, `scripts/sync-gutenberg-catalog.js`, `scripts/ingest-catalog.js`, `.env.example`, `DEVELOPMENT.md`, `README.md`, `ADR-080`): Purged the synthetic `contact@bookarium.app` email from Wikidata SPARQL requests, added zero-hardcoding repository auto-discovery (`resolveRepositoryUrl` discovering `NEXT_PUBLIC_GITHUB_REPO`, `BOOKARIUM_REPO_URL`, CI `GITHUB_REPOSITORY`, Vercel `VERCEL_GIT_REPO_*`, local Git remote discovery via `git config --get remote.origin.url`, or `NEXT_PUBLIC_SITE_URL`), dynamic `SITE_CONFIG.GITHUB_REPO` wiring, build-time injection in `next.config.ts`, and integrated optional `GUTENBERG_CONTACT_EMAIL` environment variable support across all CLI engines while establishing a comprehensive Platform-by-Platform Placement Matrix (Vercel vs. GitHub Actions vs. Local `.env.local` vs. Supabase Dashboard) in documentation.',
      ],
    },
  },
  {
    version: '2.9.1',
    date: '2026-11-04',
    title: 'Cloudflare Turnstile CAPTCHA & Bot Protection, Multi-Hop Anti-SSRF, LRU Caching, Mobile Ergonomics, Hero Fold Docking & Jurisdictional Monochrome Grayscale',
    sections: {
      Added: [
        'Cloudflare Turnstile CAPTCHA Integration & Off-Screen Honeypot Bot Guard (`src/components/auth/AuthModal.tsx`, `src/stores/useAuthStore.ts`, `next.config.ts`, `.env.example`, `ADR-080`): Integrated optional Cloudflare Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) with CSP `script-src`/`frame-src` allowlisting (`https://challenges.cloudflare.com`), lazy `render=explicit` widget lifecycle, and `captchaToken` forwarding across all 5 Supabase GoTrue auth flows alongside an off-screen `website_url` Honeypot bot guard (`data-testid="auth-honeypot-input"`).',
        'Multi-Hop Anti-SSRF Redirect Loop Protection & Bounded In-Memory LRU Metadata Caching (`src/app/api/books/content/route.ts`, `src/app/api/books/content/metadata-cache.ts`, `ADR-080`): Implemented a 3-hop redirect validation loop (`301`, `302`, `303`, `307`, `308`) with per-hop `isSafeUpstreamUrl` checks on Project Gutenberg mirrors, and enforced bounded LRU eviction on client (`1,000` entries) and server (`500` entries) metadata caches alongside a `20`-volume (`<= 1.8M` chars, `24h` TTL) content LRU cache and in-flight mirror request coalescing.',
        'Precision 100dvh Catalog Hero Fold Docking & 70,000+ Books Search Modernization (`src/components/presentation/HeroSearch.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/app/page.test.tsx`, `ADR-080`): Calibrated `HeroSearch` root viewport height to `sm:min-h-[calc(100dvh-7.6875rem)]` ($123\\text{px}$ clearance for Navbar + Toolbar) so `StickyCatalogToolbar` docks 100% flush with the bottom viewport fold on tablet and desktop screens without arbitrary pixel caps, while suppressing the desktop sub-header on `< 640px` in favor of the floating mobile dock and modernizing the search placeholder.',
        'Authentic 100% Monochrome Grayscale Desaturation for Copyright-Protected Book Cards (`src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/NotablePassagesSpread.tsx`, `ADR-080`): Upgraded copyright-restricted cover images (`isRestricted === true`) to true monochrome grayscale (`grayscale opacity-80 contrast-[1.05]`) while reserving `opacity-65 grayscale-[35%]` for offline-unavailable volumes (`isUnavailableOffline`), preserving procedural 3D hardcover spines in `BookshelfSpine.tsx`, gating `useBookPassageShuffle` against HTTP 451 fetches, and rendering dedicated amber Jurisdictional Protection Notice cards.',
        'Multi-Tier Responsive Hero Feature Architecture & Equalized Section Geometry (`src/components/presentation/HeroSearch.tsx`, `src/components/presentation/HeroSearch.test.tsx`, `src/components/presentation/LiteraryQuotes.tsx`, `src/components/account/AccountIdentityCard.tsx`, `ADR-080`): Upgraded hero feature pillars to a 3-tier progressive presentation with 4 static cards on `>= 1280px` (`xl:`), a paired 2-column typewriter grid on `640px–1279px` (`sm:` to `xl:`) eliminating 2-row text wrapping, and single-card ticker on `< 640px` (0.00 CLS via invariant `h-[72px] sm:h-[76px]` bounding box and `useSyncExternalStore` reduced-motion support), paired with mouse drag/wheel topic carousel scrolling (`attachHorizontalDragAndWheelScroll`), expanded hero search and description to `w-full` across all viewports, equalized `LiteraryQuotes` top padding (`pt-6 sm:pt-8`), compacted Scholar Sanctuary Ledger metrics with 1:1 vertical padding symmetry (`pb-2 sm:pb-2.5`), and fortified test suites with 66 authentic user journeys.',
      ],
      Fixed: [
        'Mobile Reading Ledger 1:1 Ribbon Alignment, Tactile Pinch-Zoom Isolation, CodeQL CWE-116 Sanitization & Ko-fi Sponsorship (`src/components/presentation/BookmarkCard.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/hooks/reader/useReaderGestures.ts`, `src/app/u/[username]/page.tsx`, `scripts/eslint-rules/bookarium-security.js`, `.github/FUNDING.yml`, `ADR-080`): Aligned mobile bookmark ribbons (`right-[22px] sm:right-7`) and action rows (`pr-[34px] sm:pr-10`) 1:1 with footer controls on `360px` phones, decoupled reader pinch-to-scale typography from browser viewport zoom via `touch-pan-y` and `gesturestart` cancellation, resolved CodeQL `CWE-116` incomplete sanitization in public scholar profile handle lookups with AST rule enforcement, and added Ko-fi sponsorship metadata.',
      ],
    },
  },
  {
    version: '2.9.0',
    date: '2026-11-02',
    title: 'Dedicated Literary Quote Treasury (Two-Tier 500 Popular + 64 Recent Pool), Fluid 3D Hero Kinematics, 360-Degree Living Architecture & SemVer Release Governance',
    sections: {
      Added: [
        'Fluid Multi-Resolution 3D Hero Kinematics, Touch-Safe Dismissal & Catalog-Unified Multi-Quote Spreads (`src/components/presentation/HeroFeaturedBook3D.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/app/globals.css`, `ADR-080`): Implemented real-time `--hero-open-scale` and `--hero-open-tx` column-width kinematics ($S = \\min(0.84, \\max(0.60, (W_{col}/2 + 12)/320))$ and $T = \\text{round}(160 \\times S \\times 0.75)$) with 5-tier pre-hydration CSS fallbacks ($1024\\text{px}$–$1536\\text{px}$), outside-tap `pointerdown`/`touchstart` dismissal, `useTouchDevice` hover guards, and unified multi-quote Left/Right spreads with `0ms` zero-pull homepage Gutenberg shielding.',
        'Dedicated Supabase `public.books.quotes` Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent`) & Blended `20 + 5` Ingestion (`supabase/schema.sql`, `scripts/sync-featured-quotes.js`, `.github/workflows/quotes-sync.yml`, `ADR-080`): Added idempotent `quotes JSONB` and partial index `idx_books_with_quotes_popular` to `public.books`, built `scripts/sync-featured-quotes.js` (`npm run quotes:sync`) with a `1.0h–2.0h` float schedule gate (`evaluateScheduleGate`), Priority Hero Book ID pinning, Primary-Key-Scoped quote discovery via `books_pkey`, blended `20 Popular + 5 Recent` batches (`blendTwoTierCandidates`), PGLAF mirror SSRF/`15 MB` guards, and weekly burst-safe `1-for-1` sliding window auto-pruning (`<= 564` volumes).',
        'Database-First Zero-Swap Hero/Classic Selectors, Exact-Diff Catalog Sync & Withdrawn-Book Reconciliation (`src/hooks/queries/useBooks.ts`, `src/components/presentation/EditorialQuoteSection.tsx`, `src/components/presentation/LiteraryQuotes.tsx`, `scripts/sync-gutenberg-catalog.js`, `ADR-080`): Wired `useQuoteEnrichedBooks` (`600`-volume scan with 1-hour `localStorage` freshness gating and deterministic tie-breaking) and database-first selectors (`selectHourlyHeroFromPool`, `selectDailyClassicFromPool`) for zero-swap refresh parity, alongside `syncPopularDownloadCounts`, field-by-field exact-diff catalog sync (`filterChangedOrNewBooks` preserving `quotes`), and keyset-paginated withdrawn-book reconciliation.',
        'Edge CDN `s-maxage` Unblocking, Anonymous Auth Short-Circuiting, Client RTT Telemetry & SemVer Governance Gates (`src/proxy.ts`, `src/lib/supabase/middleware.ts`, `src/hooks/queries/useBooks.ts`, `src/components/presentation/StickyCatalogToolbar.tsx`, `scripts/verify-build.js`, `ADR-080`): Skipped `updateSession` and `Set-Cookie` on `/api/books*` to unblock Vercel Edge CDN caching, short-circuited anonymous `supabase.auth.getUser()` calls via `hasAuthCookie` (`sb-*`), measured client-side round-trip catalog latency (`performance.now()`) with source-aware provider tooltips, and enforced dynamic `.github/workflows/*.yml` parity, 7-file version sync, and SemVer box-capacity governance in `Pass 5`.',
        '360-Degree Living Architecture Topology, Event/State-Flow Bus, Temporal Sequence Workflows & AST Env Dependency Map (`scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `docs/ARCHITECTURE.md`, `README.md`, `SECURITY.md`, `ADR-079`): Added `extractEnvironmentDependencyCatalog` to map `process.env.<VAR>` consumers via Babel AST, expanded `docs/ARCHITECTURE.md` with 6 new living sections and 7 Mermaid diagrams (Event Bus & Cross-Store Reactivity, Client Storage & Account Erasure Parity, Temporal Sequence Workflows, External Integration Contracts, Failure/Retry Topology, and 5-Layer Edge Caching), migrated the 13-row Defense-in-Depth matrix to `SECURITY.md`, and streamlined `README.md` with an 11-diagram interactive directory.',
      ],
    },
  },
  {
    version: '2.8.1',
    date: '2026-10-28',
    title: 'Offline-First PWA Resilience, Adaptive Offline Catalog, Bookshelf Cloud-Sync & Selector Hardening, Gutenberg Compliance & In-Page Row Bookmark',
    sections: {
      Added: [
        'Touch Spine Physics, 3D Preview Centering Parity, Scholar Sanctuary Ledger & Babel 8 / ESLint 10 Dependency Upgrades (`src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/app/globals.css`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/account/AccountIdentityCard.tsx`, `package.json`, `scripts/lib/ast-parser.js`, `scripts/generate-parser-docs.js`, `scripts/eslint-rules/bookarium-security.js`, `ADR-075`, `ADR-076`, `ADR-077`, `ADR-078`): Added controlled `isActive` touch spine selection with 1:1 cursor hover physical parity (`translate-y-0 scale-105 shadow-[0_16px_32px_-6px_rgba(0,0,0,0.65)] origin-bottom z-30`), a `120ms` tap anticipation delay, and synchronized dismiss-to-return shelf animation (`ADR-075`); corrected open 3D book preview translation to true `0.5 * W` midpoint alignment across landscape tablet and desktop viewports with symmetric `-left-28 -right-28` floor shadow geometry (`ADR-076`); promoted the Account reading streak pill into the header identity row (`identity-streak-badge`) and redesigned the collection stat strip into a 5-column stacked Scholar Sanctuary Ledger (`ADR-077`); and upgraded `@babel/parser` and `@babel/traverse` in lockstep to `^8.0.8` (with ESTree `ImportExpression` AST visitor parity), `eslint` to `^10.13.0`, `@tanstack/react-query` to `^5.105.0`, `zustand` to `^5.0.16`, and `postcss` to `^8.5.32` (`ADR-078`).',
        'Dynamic Spread-1 Passage Extraction, ASCII Border & Colophon Filtering, Gutenberg Boilerplate Filtering & Truthful Bibliographic Placeholders (`src/config/featured-books.ts`, `src/config/featured-books.test.ts`, `src/config/config.test.ts`, `src/lib/gutenberg/types.ts`, `src/lib/gutenberg/passages.ts`, `src/lib/gutenberg/passages.test.ts`, `src/hooks/useBookPassageShuffle.ts`, `src/hooks/useBookPassageShuffle.test.ts`, `src/components/presentation/NotablePassagesSpread.tsx`, `src/components/presentation/NotablePassagesSpread.test.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `ADR-074`): Purged all generic cross-author quotes from `featured-books.ts`; replaced non-featured fallback spreads with a single truthful bibliographic edition spread derived strictly from the volume\'s own title, author, and Gutenberg ID; updated `useBookPassageShuffle` to immediately replace Spread 1 and all shuffle spreads with `dynamicPassages` as soon as `useBookContent` resolves; filtered Distributed Proofreading, Transcriber Notes, Illustration boilerplate, ASCII divider rules (`/[-_=*~]{4,}/`), framed copyright colophons (`Copyright 1927`), and underscore blank lines (`/_{3,}/`) in `passages.ts`; enforced a 25-letter threshold, 50% alphabetic density guard, and 15-letter quote floor in `findQuotesInParagraphs`; eliminated duplicate paragraph fallback repetitions across short chapters; and added live `Extracting Passages…` badge signaling and a dedicated extraction stage card (`notable-passage-loading`) in `NotablePassagesSpread` with a spinning `<Loader2 />`, uppercase `Extracting Volume Passages…` title, chapter-scanning explanation with `<Sparkles />`, and 3-line animated ink-scan pulse bars while text streams.',
        '4-Wave Non-Breaking Componentization, Subcomponentization, Hook Encapsulation, Store Cloud-Sync Separation, Canonical `bookmarkText` Resume Alignment, Unified 13-Key Scholar Preferences (`public.profiles.preferences` JSONB), Two-Tier Custom Default Presets + Factory Reset, Rule 9 Account Deletion Parity, Non-Breaking Gutenberg Parser & Canonical Span Matcher Upgrade, Equal-Width Full-Fit vs. Distance-Graded Accordion Tab Expansion, Persistent Outward Border-Triangle Scrub Arrows, Fit-First Sub-Tab Label Visibility, High-DPI `1024×1024` Analytical SDF `BookOpen` PWA Icon Suite, Footer Sources & Credits Wikidata Alignment, Hermetic MSW Supabase/Gutendex Test Hardening, Transitive `minimatch` Supply-Chain Override & `M0`–`M10` Living Roadmap Alignment (`supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/preferences-sync.ts`, `src/components/account/AccountTypographySubPanel.tsx`, `src/lib/gutenberg/pagination.ts`, `src/lib/gutenberg/reflow.ts`, `src/lib/gutenberg/segmentation.ts`, `src/lib/reader-annotator.ts`, `src/lib/reader-bookmark-geometry.ts`, `src/lib/in-book-search.ts`, `src/hooks/reader/useReaderSpeech.ts`, `src/app/globals.css`, `src/lib/scroll-utils.ts`, `src/lib/scroll-utils.test.ts`, `src/components/ui/EditorialUnderlineTabs.tsx`, `src/components/ui/EditorialUnderlineTabs.test.tsx`, `src/components/presentation/Footer.tsx`, `src/components/presentation/Footer.test.tsx`, `src/config/site-config.ts`, `src/components/ui/ConfirmActionModal.tsx`, `src/hooks/useCopyFeedback.ts`, `src/hooks/useNotebookMetadataResolver.ts`, `src/components/presentation/notebook/NotebookFilterStrip.tsx`, `src/components/presentation/notebook/NotebookFilterStrip.test.tsx`, `src/components/presentation/notebook/NotebookVolumeGroup.tsx`, `src/components/reader/ReaderRowBookmark.tsx`, `src/hooks/reader/useReaderHabitTelemetry.ts`, `src/hooks/reader/useReaderSession.ts`, `src/hooks/useAccountSecurityActions.ts`, `useOfflineCatalogFallback.ts`, `src/lib/annotation-cloud-sync.ts`, `src/lib/fellowship-cloud-sync.ts`, `src/lib/reader-cloud-sync.ts`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookView.test.tsx`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderHeader.tsx`, `src/components/reader/ReaderSubHeaderRibbon.tsx`, `src/components/reader/ReaderControls.tsx`, `src/app/read/[id]/page.tsx`, `src/app/account/page.tsx`, `src/app/account/page.test.tsx`, `src/app/manifest.ts`, `src/app/manifest.test.ts`, `src/app/layout.tsx`, `src/app/layout.test.tsx`, `src/app/page.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `src/components/account/AccountAccoladesCard.test.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountPublicProfileSection.test.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/account/AccountPreferencesSection.test.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountSymposiumSection.test.tsx`, `src/components/account/AccountNarrationSubPanel.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `src/stores/useAnnotationStore.ts`, `src/stores/useFellowshipStore.ts`, `src/stores/useReaderStore.ts`, `src/stores/usePreferencesStore.ts`, `src/stores/useAuthStore.ts`, `src/mocks/handlers.ts`, `vitest.config.mts`, `package.json`, `package-lock.json`, `public/icon.svg`, `public/sw.js`, `scripts/generate-pwa-icons.js`, `scripts/lib/ast-parser.js`, `scripts/verify-build.js`, `scripts/generate-parser-docs.js`, `scripts/generate-architecture-matrix.js`, `scripts/generate-roadmap.js`, `ADR-073`): Extracted shared DRY UI primitives (`EditorialUnderlineTabs`, `ConfirmActionModal`) and clipboard hook (`useCopyFeedback`), decomposed `NotebookView.tsx` (`1,160` -> `658` lines) into `useNotebookMetadataResolver`, `NotebookFilterStrip`, and `NotebookVolumeGroup`, decomposed `ReaderSurface.tsx` and `read/[id]/page.tsx` into `reader-bookmark-geometry.ts`, `ReaderRowBookmark.tsx`, and `useReaderHabitTelemetry.ts`, gated `ReaderSurface.tsx` bookmark resume scrolling on `bookmarkText` DOM range layout resolution (`isBookmarkLayoutReady` with `bookmarkRow` duplicate-line disambiguation in `resolveTextRowSpanInElement`) and cross-device cloud timestamp reconciliation in `useReaderSession.ts`, encapsulated Account security workflows in `useAccountSecurityActions.ts` and offline catalog filtering/sorting in `useOfflineCatalogFallback.ts`, separated pure cloud-sync mappers and identity resolvers from Zustand state stores into `annotation-cloud-sync.ts`, `fellowship-cloud-sync.ts`, and `reader-cloud-sync.ts`, added idempotent `preferences JSONB` to `public.profiles` (`preferences-sync.ts`, `AccountTypographySubPanel.tsx`, persistent `readingMode` & `columnWidth`, `Save as My Default`, `Revert to My Default`, and `Factory Reset` across `AccountPreferencesSection.tsx` and `ReaderControls.tsx`), codified the automated Rule 9 Account Deletion & Data Wipe Parity gate in `Pass 0.75` (`scripts/verify-build.js`), upgraded the Gutenberg parser and Reader span matcher (`pagination.ts` UTF-8 curly-quote sentence snapping, `reflow.ts` continuation-indent verse preservation and `formatGutenbergTypography` `--` -> `—` / `_italic_` normalization with Victorian blank & ASCII table guards, `segmentation.ts` Strategy 1B fallback for spelled-out/Stave/Letter divisions and `stripDuplicateLeadingChapterHeading`, and `findCanonicalTextSpan` / `findAllCanonicalTextSpans` in `reader-annotator.ts`, `reader-bookmark-geometry.ts`, `in-book-search.ts`, `ReaderSurface.tsx`, and `useReaderSession.ts`), upgraded `createTabScrubberHandlers`, `getAccordionTabLabelClass`, and `getAccordionTabFlexClass` (`src/lib/scroll-utils.ts`) with instant `holdDelayMs = 0` touch slide activation, full-width (`w-full justify-between`) distance-graded accordion tab label and flex expansion (`d = |tabIndex - activeIndex|`: `d=0` `220px`, `d=1` `88px`, `d=2` `44px`, `d>=3` `0px` with smooth CSS transition and right-edge fade mask) transitioning automatically to equal-width (`flex-1 max-w-none opacity-100`) full-fit mode when all labels fit, Tablet Wide Accordion on `AccountPage` (`sm:max-w-[130px]`, `sm:max-w-[76px]`, `sm:max-w-[40px]`), single border-locked filled outward high-angle triangle arrows (`ActiveTabBorderArrows`, `data-scrub-chevron="left|right"`, retiring the duplicate `document.body` `#bookarium-tab-scrub-indicator` overlay and scoping `[data-tab-id] > span:not([data-scrub-chevron])` in `src/app/globals.css`), anti-flash `transition-colors` + mid-scrub `history.replaceState` suppression (`src/app/account/page.tsx`, `EditorialUnderlineTabs.tsx`), and shrink-wrapped `w-fit max-w-full` width without idle `cursor-grab` on `NotebookFilterStrip.tsx`, integrated Wikidata SPARQL Knowledge Graph into `SITE_CONFIG.WIKIDATA` and `Footer.tsx` Sources & Credits (5 clean links balancing Column 3) while enriching Column 1 with Project Gutenberg 70,000+ volume streaming coverage, upgraded `scripts/generate-pwa-icons.js`, `public/icon.svg`, `src/app/manifest.ts`, and `src/app/layout.tsx` to an analytical SDF Lucide `BookOpen` emblem on the `#c05621` editorial orange squircle (`16×16`–`1024×1024` + `512×512` `apple-touch-icon.png` + `?v=2` cache-busting), added catch-all MSW v2 Supabase/Gutendex handlers (`src/mocks/handlers.ts`), `cancelPendingPreferencesCloudSync` teardown and selector optimization (`src/app/account/page.test.tsx`), `15s` CI test timeouts (`vitest.config.mts`), and scoped `minimatch: ^11.0.1` supply-chain override (`package.json`, `package-lock.json`), and synchronized `scripts/generate-roadmap.js` across Milestones `0`–`10` (`40/44` verified features) with 100% 1:1 co-located test coverage (`210` suites).',
        'Custom ESLint AST Security Plugin, Intra-Procedural Request Taint Analysis, GitHub Actions & Node 22+ Runtime Hardening, Atomic Account Deletion, Symposium Cache Reconciliation, Responsive Account Tab Bar, Live Tab Scrubbing, Full Project Gutenberg 32-Bookshelf & 20-Language Taxonomy, Pre-Commit Hook Gate & 6-Stage Zero-Drift Governance (`scripts/eslint-rules/bookarium-security.js`, `scripts/eslint-rules/bookarium-security.test.ts`, `eslint.config.mjs`, `package.json`, `supabase/schema.sql`, `src/config/catalog-filters.ts`, `src/components/presentation/AdvancedFilterDrawer.tsx`, `src/lib/catalog/supabase-provider.ts`, `src/lib/catalog/gutendex-provider.ts`, `src/stores/useAnnotationStore.ts`, `src/stores/useFellowshipStore.ts`, `src/stores/useBookshelfStore.ts`, `src/stores/useAuthStore.ts`, `src/lib/scroll-utils.ts`, `src/app/account/page.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/presentation/NotebookView.tsx`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/catalog-sync.yml`, `.github/workflows/translations-sync.yml`, `scripts/approval-gate.js`, `.agents/hooks.json`, `.husky/pre-commit`, `scripts/verify-build.js`, `.agents/AGENTS.md`, `AGENTS.md`, `ADR-073`): Created an in-repo ESLint & Babel AST security plugin (`bookarium-security`) enforcing 9 rules across VS Code, `npm run lint`, CI, and `Pass 0.75`/`Pass 6` (`no-unsafe-fetch`, `no-unvalidated-redirect`, `no-client-server-boundary-violation`, `no-dangerous-execution`, `no-unsafe-dom-injection`, `no-tainted-request-sink` tracking request params/searchParams/headers/cookies/body to fetch/redirect/DB writes/shell/fs/external URLs/Prototype Pollution computed keys, `no-secret-env-or-public-route-leak`, `no-focused-or-tautological-tests`, and `enforce-gutenberg-and-copyright-policy`), hardened GitHub Actions `workflow_dispatch` inputs against shell injection and upgraded `package.json` `engines.node` (`>=22.0.0`) and `ci.yml`/`release.yml` (`node-version: 22`) to Node.js 22+, hardened `public.delete_current_user()` in `supabase/schema.sql` with atomic 11-table + `storage.objects` server-side deletion alongside cross-user Symposium/Circle marginalia cache reconciliation (`reconcileFellowAnnotationsWithSymposiums`, `pruneFellowAnnotationsByFellow`, `pruneFellowAnnotationsForSymposium`), shared `symposium_sessions` deletion on `removeFellow`, `cloudBookshelfItems`/`outbox` reset in `clearBookshelf`, full device store reset on `deleteAccount`, `<1024px` (`hidden lg:inline`) icon-only inactive tab collapsing on `src/app/account/page.tsx`, and live touch-swipe / mouse click-and-drag tab scrubbing (`createTabScrubberHandlers`, `resolveScrubbedTabId` in `src/lib/scroll-utils.ts`) + smooth panel transitions across all 8 segmented/underline tab bars in Account, Bookmarks, and Notebook, expanded `src/config/catalog-filters.ts` and `src/components/presentation/AdvancedFilterDrawer.tsx` to all 32 Project Gutenberg Bookshelf & Subject categories and 20 top languages with progressive `+ Show all 32 Bookshelves` / `+ Show all 20 Languages` disclosure, `bookshelves` GIN `search_vector` indexing (`public.books_search_vector_trigger()`), and MIME/topic provider parity (`supabase-provider.ts`, `gutendex-provider.ts`), implemented `scripts/approval-gate.js` (`npm run gate:approve` wired into `.agents/hooks.json` and `.husky/pre-commit`), codified the 6-Stage Logical Execution Order (Zero-Drift Sequence), Inter-Reference Impact Matrix, and Two-Tier Test Execution Protocol across `.agents/AGENTS.md` and `AGENTS.md`, and added `Pass 0.5`, `Pass 0.75`, and `Pass 5` parity gates.',
        'Cross-Display Reflow-Resilient Reader Bookmark (`bookmark_text`), Conditional Bookmark Reset on `Finished`, Page Brightness (`30%`–`100%`), Tactile Single-Tap Immersive Mode & Unified 9-Surface Title/Author Link Copy (`supabase/schema.sql`, `src/types/database.types.ts`, `src/stores/useReaderStore.ts`, `src/hooks/reader/useReaderSession.ts`, `src/components/reader/ReaderSurface.tsx`, `src/stores/useBookshelfStore.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/components/presentation/BookmarksView.tsx`, `src/components/bookshelf/ReadingStatusSelector.tsx`, `src/config/reader-config.ts`, `src/components/reader/ReaderControls.tsx`, `src/hooks/reader/useReaderGestures.ts`, `src/components/reader/ReaderHeader.tsx`, `src/components/reader/ReaderFooter.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/lib/redirect-sanitizer.ts`, `src/mocks/handlers.ts`, `scripts/generate-architecture-matrix.js`, `ADR-072`): Added `bookmark_text TEXT` to `public.reading_progress`, DOM `Range` text extraction and multi-row (`startRow` -> `endRow`) highlight spans in `ReaderSurface.tsx`, and cross-page `bookmarkText` self-healing on font-size re-pagination in `useReaderSession.ts`; updated `useBookshelfStore.setReadingStatus` and `useContinueReadingLedger.ts` to reset `bookmarkRow` and `bookmarkText` when marking a volume `Finished`, with conditional bookmark-reset confirmation notices in `BookmarksView.tsx` and `ReadingStatusSelector.tsx`; added `brightness` (`30%`–`100%`, `50% / 75% / 100%` presets) in `ReaderControls.tsx` and `ReaderSurface.tsx`, plus tactile single-finger tap (`onTapSurface`) fixed-overlay immersive sliding on `ReaderHeader.tsx` (`fixed top-0 inset-x-0`), `ReaderFooter.tsx` (`fixed bottom-0 inset-x-0`), and full-viewport `ReaderSurface.tsx` (`h-full w-full`) with `touch-pan-y` + `holdDelayMs` (`160ms`) overflowing tab-scrub vs. horizontal-scroll disambiguation in `src/lib/scroll-utils.ts` and single-row phone/tablet tab compaction in `AccountAccoladesCard.tsx` and `BookmarksView.tsx`; unified `<1024px` tablet modal + `>=1024px` direct spine click and `300ms` tooltip + `Copied!` link/author copying across 9 book surfaces; and added MSW v2 handler parity (`src/mocks/handlers.ts`) and 4-diagram auto-sync into `README.md`.',
        'Unified 300ms Global Stylized Tooltip Engine, Destructive Action Confirmation Modals, Tablet Open-Book Preview Spread & PWA Vector Icons (`src/hooks/useCursorTooltip.ts`, `src/components/ui/CursorTooltip.tsx`, `src/app/providers.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/reader/ReaderSubHeaderRibbon.tsx`, `src/components/account/AccountNarrationSubPanel.tsx`, `src/components/account/AccountSecuritySection.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/Navbar.tsx`, `scripts/generate-pwa-icons.js`, `src/app/loading.tsx`, `src/lib/book-metadata.ts`, `src/lib/book-sorting.ts`, `src/lib/reader-annotator.ts`, `ADR-072`): Standardized `DEFAULT_TOOLTIP_DELAY_MS = 300` in `useCursorTooltip.ts` with viewport boundary clamping and multi-line wrapping, mounted `GlobalTitleTooltip` in `src/app/providers.tsx` to convert native `[title]` attributes app-wide into stylized cursor-anchored tooltips while preserving `0ms` instant feedback on Favorite/Bookshelf action buttons, and applied hybrid text clamping + hover tooltips across 14 components; added confirmation modals (`Modal.tsx`) for Reader Circle fellow removal, incoming/outgoing circle & symposium invitation cancellation/declining, active Symposium ending (`AccountSymposiumSection.tsx` & `ReaderSubHeaderRibbon.tsx`), and Read-Aloud Studio voice preference reset (`AccountNarrationSubPanel.tsx`); hardened `AccountSecuritySection.tsx` with OWASP `Current Password` re-authentication and inline email recovery mode; expanded the 2-page 3D Open-Book Preview spread in `BookPreviewModal.tsx` to tablet viewports (`md:flex`) with a docked bottom curation bar; simplified `Navbar.tsx` to a single-phase gliding active underline; added analytical vector SDF PWA icons (`scripts/generate-pwa-icons.js`) and `src/app/loading.tsx`; and consolidated shared DRY domain primitives (`resolvePrimaryAuthorName`, `hasVerifiedLifespans`, `enrichAuthorMap`, `filterBooksByOfflineState`, `areAnnotationsOverlapping`).',
        'BookmarkCard 3-Column Curation Controls, Unified Collection Removal Confirmation Modals & Collection View Hardening (`src/components/ui/RemoveCollectionBookModal.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/app/page.tsx`, `src/lib/adapters/book.adapter.ts`, `ADR-072`): Added compact `h-6 w-6` Favorite (`Heart`) and Bookshelf (`Library`) toggle buttons (`w-3 h-3` icons, expanded touch hit area) to `BookmarkCard`, vertically aligned with the bottom `Offline Read` (`HardDriveDownload`), `Symposium` (`Handshake`), and `Remove from Ledger` (`Trash2`) buttons alongside the `right-7` silk bookmark ribbon; added an idempotent `toGutendexBook` adapter in `book.adapter.ts` preserving author lifespans (`authorDetails`), cover art (`formats[\'image/jpeg\']`), and Gutenberg format URLs; created a reusable `RemoveCollectionBookModal` (`Remove from Favorites` & `Remove from Bookshelf`) wired across `BookmarkCard`, `BookCard`, `BookshelfSpine`, and `BookshelfMobileModal` so adding is 1-click instant and removing always requires confirmation; and hardened `useContinueReadingLedger`, `BookmarksView`, `NotebookView`, `BookshelfRack`, and `src/app/page.tsx` with single-shot missing metadata resolution (`attemptedIds` / `resolvedMissingBooks` / `resolvedRemoteBooks`), safe pagination clamping (`safeCurrentPage`), referentially stable `EMPTY_OFFLINE_BOOKS` defaults, volume-header `useReaderStore` priming, and mobile modal swipe locks (`bookToRemoveOffline`).',
        'Bookshelf Cloud-Sync Metadata Preservation, Per-User Sync Coalescing, Atomic Store Selectors & Cross-Layer Habit Telemetry (`src/lib/bookshelf-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `src/components/presentation/Navbar.tsx`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/app/page.tsx`, `supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/reading-analytics.ts`, `src/stores/useHabitsStore.ts`, `src/lib/accolades-engine.ts`, `ADR-071`): Added `mergeCloudBookWithLocal` to preserve local `subjects`, `bookshelves`, `translators`, `languages`, `download_count`, and `formats` during cloud sync; added per-user in-flight mutex coalescing (`inFlightOutboxFlushes`, `inFlightCloudSyncs`), parallel `Promise.all` table fetching (`safeSelectByUser`), multi-shelf `book_id` deduplication, and single-commit `set(nextState)` in `bookshelf-cloud-sync.ts`; removed the redundant mount-time `syncWithCloud` effect from `useHydratedBookshelf()`; exported atomic selector hooks `useIsBookFavorite` and `useHydratedBookshelfCounts` for `Navbar`, `BookCard`, and `BookPreviewModal`; stabilized the `BookshelfRack` General shelf key and scoped `useBooks` / `usePrefetchNextPage` in `src/app/page.tsx`; and added idempotent `completed_books_count` persistence to `public.user_reading_habits` along with `calculateCompletedBooksCount`, `resolvePublicReadingHabits`, and `computeAccoladesSummary`.',
        'Offline-First PWA Resilience, Red Offline Account Indicator, Adaptive Offline Catalog & Undownloaded Volume Restriction Parity (`src/hooks/useNetworkStatus.ts`, `src/components/presentation/Navbar.tsx`, `src/components/presentation/CatalogOfflineView.tsx`, `src/app/page.tsx`, `src/components/ui/Modal.tsx`, `src/components/presentation/DownloadDrawer.tsx`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/NotablePassagesSpread.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/hooks/reader/useContinueReadingLedger.ts`, `ADR-069`): Created `useNetworkStatus` reactive hook (`useSyncExternalStore`); styled the `Navbar` Account link and Guest Sign-In button in red (`destructive`) with a red status dot (`data-testid="navbar-offline-dot"`) when offline and routed offline guests to `/account`; configured the Catalog to automatically serve the user\'s downloaded books from IndexedDB (powering the 3D Hero spotlight, search, topic/language/era filters, sorting, and `<BookGrid />` with an offline banner) when cached books exist, or `<CatalogOfflineView />` when 0 books are downloaded; renamed the download modal to `"Download Hub"`, enforced viewport height safety (`max-h-[calc(100dvh-2rem)] sm:max-h-[90dvh]`) in `Modal.tsx`, compacted `DownloadDrawer` with a responsive `sm:grid-cols-2` 2×2 format grid, and added an Offline Mode Notice Banner with format link disabling; unified undownloaded offline books (`isUnavailableOffline`) with copyright-restricted books (`isRestricted`) across all viewports with cover/spine dimming (`opacity-65 grayscale-[35%]`), `Not Downloaded` status badges (deduplicated to the Volume Header in `NotebookView`), `Unavailable Offline` notice banners, and disabled `"Read"` / `"Resume"`, `"Save Offline"`, `"Get"` / `<Download />` format drawer triggers, and Notebook `"Read Passage"` buttons; and gated residual background queries while enriching local metadata resolution with `offlineBooks`.',
        'Secondary Offline Restriction Parity & Profile Resiliency (`src/components/account/AccountSymposiumSection.tsx`, `src/components/reader/ReaderLanguageDrawer.tsx`, `src/components/profile/PublicProfileView.tsx`, `src/app/u/[username]/page.tsx`, `src/app/page.tsx`, `ADR-069`): Extended offline parity to Reader Circles, Symposiums, international editions drawer, and scholar profile pages by dimming uncached symposium cards with `Not Downloaded` badges and replacing reader launch links with disabled `Unavailable Offline` buttons; disabled fellow invitations, live symposium launches, and invitation responses when offline; disabled uncached editions in `ReaderLanguageDrawer` while allowing cached editions with `Downloaded` badges; enforced offline fallback on `/u/[username]` and public bookshelves for authenticated scholars with disabled live invitations and disabled uncached shelf links; and enriched favorite books with `offlineBooks` so offline favorites preserve full metadata.',
        'Offline-First Account Hub & Bi-Directional Supabase Outbox Sync (`src/stores/useAuthStore.ts`, `src/stores/useReaderStore.ts`, `src/stores/useAccoladesStore.ts`, `src/stores/useBookshelfStore.ts`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useFellowshipStore.ts`, `src/lib/sync-utils.ts`, `src/app/account/page.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountSecuritySection.tsx`, `ADR-069`): Persisted `user`, `profile`, and `pendingProfileUpdates` in `useAuthStore` (`bookarium-auth-profile`) so offline launches preserve auth state and optimistic profile edits flush on reconnect; added `deletedPositionBookIds` tombstones and local-to-cloud `reading_progress` upsert in `useReaderStore.syncWithCloud`; added `pendingPinUpdates` outbox queue in `useAccoladesStore`; added `MOVE_BOOK` and `UPDATE_SHELF` outbox actions in `bookshelf-cloud-sync.ts` and preserved `activeBookshelfId` on `__downloaded__` and custom shelves; added `pendingSymposiumProgress` outbox in `useFellowshipStore`; and enabled `/account` offline for both authenticated scholars and guests (defaulting to the `Preferences` tab and positioning the offline preferences/habits workspace above the sign-in card for guests) while disabling live-only handle, password, deletion, and fellow invite actions.',
        'Project Gutenberg Policy Compliance, Mirror Prioritization & Single-Section Colophon Preservation (`src/components/presentation/BookshelfRack.tsx`, `src/hooks/useOfflineBooks.ts`, `src/config/site-config.ts`, `src/app/api/books/content/route.ts`, `src/app/api/books/content/url-validator.ts`, `src/app/api/books/content/metadata-cache.ts`, `src/lib/catalog/gutendex-provider.ts`, `src/lib/gutenberg/segmentation.ts`, `scripts/ingest-catalog.js`, `ADR-069`): Removed batch `"Download Shelf Offline"` (`downloadAll`) to enforce individual-only volume downloads in compliance with Project Gutenberg anti-scraping policy; prioritized Gutenberg mirrors (`aleph.gutenberg.org`, `gutenberg.pglaf.org`, `gutenberg.readingroo.ms`) ahead of `www.gutenberg.org` in `/api/books/content/route.ts` and `scripts/ingest-catalog.js`; added `gutenberg.pglaf.org` and relative `Location` redirect resolution to `url-validator.ts`; standardized `SITE_CONFIG.USER_AGENT` across outbound server requests; and appended `Colophon & License` at `index: 1` on single-section books with explicit `*** END OF THE PROJECT GUTENBERG EBOOK ... ***` markers.',
        'Global Symposium Marginalia Cloud Synchronization & Rich Shared Notebook Display (`src/stores/useAnnotationStore.ts`, `src/lib/sync-utils.ts`, `src/app/read/[id]/page.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `ADR-068`): Implemented `fetchAllFellowAnnotations` in `useAnnotationStore.ts` to automatically fetch Fellow Scholars\' highlights and notes across all active and completed Symposiums directly on global cloud sync, Notebook mount, and reader drawer open without requiring readers to open individual books; rendered fallback italic attribution callouts on overlapping quotes saved without a fellow note; preserved paired fellow annotations in "My Marginalia"; enabled paired color matching and fellow scholar search; and sorted chronological quotes by the latest activity timestamp.',
        'Interactive In-Page Row-Snapping Bookmark & Tablet Single-Column Notebook Layout (`src/components/reader/ReaderSurface.tsx`, `src/hooks/reader/useReaderSession.ts`, `src/stores/useReaderStore.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/components/presentation/BookmarkCard.tsx`, `src/components/reader/ReaderSubHeaderRibbon.tsx`, `src/components/reader/ReaderHeader.tsx`, `src/app/read/[id]/page.tsx`, `src/components/presentation/NotebookView.tsx`, `ADR-068`): Added a permanently visible, draggable row-snapping silk bookmark tab along the left margin of the reading page (`data-testid="reader-page-bookmark"`, `role="slider"`, `data-prevent-swipe`) with a subtle horizontal row guide line, discrete line-height snapping (`fontSize * lineHeight`), click-to-snap rail (`data-testid="reader-bookmark-rail"`), keyboard navigation (`ArrowDown`, `ArrowUp`, `Home`), double-click reset to Line 1 (`bookmarkRow = 0`), automatic top-of-page reset on page/chapter transitions, smooth scroll-to-row on session resume, `• Line X` badges in `BookmarkCard` and `ReaderSubHeaderRibbon`, and zero-migration Supabase cloud synchronization via fractional `scroll_offset` encoding (`chapterPage + bookmarkRow / 1000`); and adjusted the Literary Notebook quote card grids in `NotebookView.tsx` from `md:grid-cols-2` to `lg:grid-cols-2` so tablet viewports (`768px–1023px`) display an uncramped single-column layout.',
        '7-Pillar SAST & OWASP Security Suite Extension & Zero-Warning ESLint Gate (`scripts/verify-build.js`, `scripts/generate-quality-report.js`, `package.json`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/BookPreviewModal.test.tsx`, `src/hooks/useOfflineBooks.test.ts`, `src/app/page.test.tsx`, `ADR-067`): Extended Pass 0.5 secret scanning with fine-grained GitHub PAT, Supabase token, EC/OpenSSH key, webhook, and client-bundle SUPABASE_SERVICE_ROLE_KEY leak guards; expanded Pass 0.75 into a 7-Pillar SAST & OWASP Security Suite verifying production CVEs, API route RateLimiter.check() and redirect-hop SSRF guards, DOM XSS sinks (.innerHTML, document.write, string timers), dynamic callback redirect sanitization, MIT/public-domain integrity, PostgreSQL Row-Level Security (RLS) across all 13 public tables and SET search_path = \'\' on all SECURITY DEFINER functions in supabase/schema.sql, and all 7 OWASP HTTP security headers in next.config.ts; resolved all 6 ESLint unused-variable warnings; and enforced --max-warnings 0 in package.json and generate-quality-report.js.',
        'Dedicated Favorites Cover Grid, Tablet Notebook Toolbar Collision Elimination & Unified Active-Shelf Clear Action (`src/app/page.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/CollectionToolbar.tsx`, `src/stores/useBookshelfStore.ts`, `src/components/presentation/BookshelfRack.tsx`, `ADR-066`): Disconnected Catalog viewMode from Favorites to guarantee Favorites consistently renders its visual Cover Grid with star ratings, favorite hearts, and 3D preview cards without cross-tab display leaks; fixed tablet Notebook toolbar flex collision by hiding By Book / Chronological text labels on viewports <1024px (hidden lg:inline, displaying clean icon pills) and adding md:shrink-0 to the controls row in CollectionToolbar; removed redundant lower Clear Offline buttons from BookshelfRack in favor of the dedicated Downloaded smart shelf pill; and upgraded the SectionHeader clear button and confirmation modal to dynamically adapt to the active shelf (clearing all saved books on General, clearing only the active custom shelf\'s books via clearCustomShelfBooks, or clearing offline downloads on Downloaded).',
        'Tablet Bookshelf Spine Modal, Dedicated Bookmark Resume CTA & Hermetic CI Navigation Physics (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/Navbar.test.tsx`, `ADR-065`): Expanded Bookshelf spine touch modal activation threshold from mobile-only (<640px) to touch tablet devices (<1024px) in BookshelfRack and shifted spine hover popover disclosure to lg:group-hover:flex so tablet users can seamlessly rate, shelve, download, and manage books without accidental reader navigation; removed accidental reader navigation from the book cover thumbnail and title on BookmarkCard so that reading ledger cards cleanly activate and focus while reserving reader launches exclusively to the dedicated "Resume" / "Read Again" button; and eliminated CI host-runner hardware concurrency divergence in Navbar.test.tsx by hermetically mocking performance tier physics across directional glide assertions.',
        'Catalog Pagination Smooth-Scroll Stabilization, Header Brand Page-1 Reset, Unified API Telemetry Pill & Responsive Spacing Stabilization (`src/components/presentation/BookGrid.tsx`, `src/components/presentation/Navbar.tsx`, `src/app/page.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/LiteraryQuotes.tsx`, `src/components/presentation/EditorialQuoteSection.tsx`, `src/components/presentation/Footer.tsx`, `ADR-064`): Preserved grid height and bottom pagination bar during async API batch fetches by passing pageSize to BookGrid and rendering pageSize skeletons (matching 8/16/32 card count) with disabled pagination controls; added scroll-mt-16 to #catalog-section and post-fetch alignment so smooth scrolling never snaps or aborts mid-flight; connected Navbar Bookarium brand logo and active navigation tab clicks to onBrandReset, immediately resetting the catalog to Page 1, clearing active filters, and scrolling to top; merged the separate live status and latency badges into a single compact telemetry pill in StickyCatalogToolbar with dynamic pulsing dot (green online / red offline) and high-precision latency formatting (ms under 1000ms, up to 3-decimal seconds for 1000ms+); and stabilized vertical rhythm across mobile and desktop by scaling LiteraryQuotes (py-10 sm:py-16) with balanced header divider spacing (pb-6 sm:pb-8), eliminating the 96px mobile catalog section bottom gap (pb-8 sm:pb-12), scaling EditorialQuoteSection (py-10 sm:py-16, p-6 sm:p-12), and relocating mobile floating dock clearance to Footer (pb-24 md:pb-8).',
        'Zero-CLS Bookshelf Stabilization & Codebase-Wide Typography Invariance (`src/app/page.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/components/ui/Pagination.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `src/app/account/page.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/presentation/HeroSearch.tsx`, `ADR-063`): Eliminated the ~134px layout jump when switching to empty custom shelves by gating SectionHeader actions and CollectionToolbar on total library count (`totalCollectionCount > 0`); enforced invariant 1px borders and transition-colors across shelf switcher pills, pagination buttons, and the StickyCatalogToolbar active filter capsule; standardized invariant font-weights across filter drawer facet chips, underline navigation tabs, annotation color filters, and hero search chips; and keyed BookshelfRack strictly by active shelf ID to prevent unneeded container remounts.',
        'BookmarkCard Desktop Cursor Exit Focus Release (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookmarkCard.test.tsx`, `src/components/presentation/BookmarksView.test.tsx`, `ADR-063`): Added `onDeactivate` callback with `onMouseLeave` (viewports >= 768px) and `onBlur` listeners to BookmarkCard so that reading ledger cards release their active border ring and title highlight immediately when the mouse leaves the card or focus changes, while preserving mobile scroll-focus.',
        'Mobile Compact Star Rating & Anti-Overlap Badge Layout (`src/components/ui/StarRating.tsx`, `src/components/presentation/BookCard.tsx`, `src/components/ui/StarRating.test.tsx`, `src/components/presentation/BookCard.test.tsx`, `ADR-063`): Added `compactOnMobile` prop to StarRating to render a single compact gold star + label (~34px) on mobile viewports (< 640px) while preserving all 5 stars on sm+, and applied `gap-1.5 min-w-0` and `shrink-0 whitespace-nowrap` to right-hand status/license badges on BookCard, completely preventing text cramming and horizontal overflow on rated books in 2-column mobile grids.',
        'Default Catalog Sort to Recently Added to Gutenberg (`src/config/catalog-filters.ts`, `src/hooks/useCatalogFilters.ts`, `src/components/presentation/AdvancedFilterDrawer.tsx`, `src/config/catalog-filters.test.ts`, `src/hooks/useCatalogFilters.test.ts`, `src/components/presentation/AdvancedFilterDrawer.test.tsx`, `ADR-063`): Optimized default catalog sorting from \'popular\' to \'descending\' (Recently Added to Gutenberg) across initial state, URL sync, filter drawer reset, and SORT_OPTIONS ordering; verified zero extra API load and zero blocking risk due to Supabase primary key B-Tree index scanning and edge caching.',
        'Unified Personal Collection "Downloaded" Filtering, Smart Bookshelf & Spine Hover Refinements (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/app/page.tsx`, `src/lib/book-sorting.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/BookmarkCard.tsx`, `ADR-062`): Introduced an emerald "Downloaded (N)" smart shelf pill in BookshelfRack directly adjacent to General that dynamically appears when downloaded books exist with automatic fallback to General if emptied; retired the redundant status pill next to Clear Offline Shelf; enforced a uniform 12-book per-shelf row limit across General, Downloaded, and custom shelves on the Bookshelf page; removed redundant top Downloaded pills from BookmarkCard and BookshelfSpine while consolidating offline management into the invariant square 4-state bottom action button with a 24px bottom cursor leeway cushion on spine hover cards; and added unified "Downloaded" filter options to CollectionSortDropdown across Bookshelf, Favorites, Notebook, and Bookmarks.',
        'Tier-Adaptive Gliding Active Underline Cradle (`src/components/presentation/Navbar.tsx`, `src/config/library-tokens.ts`, `src/config/library-tokens.test.ts`, `src/components/presentation/Navbar.test.tsx`, `ADR-061`): Architected a shared GPU-accelerated active underline cradle in `Navbar.tsx` that replicates the exact original `h-8 rounded border-b-2` shape at rest (tapered upward corner tips, zero glow) and executes a two-phase Directional Elastic Bridge + Corner-Tip Curl animation on `high` performance tier devices (leading edge reaches with `rounded-b-lg` corner curl; trailing edge snaps into place with `rounded` settlement at 110ms), a smooth single-step glide on `medium` tier, graceful out-of-tab exit (`opacity-0 scale-x-50`) on Account, and zero-CLS native `border-b-2` fallback for `low` tier or `prefers-reduced-motion`.',
        'Authentic Notched Silk Bookmark Ribbon Marker (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarkCard.test.tsx`, `ADR-061`, `ADR-062`): Upgraded the top-right bookmark accent on Reading Ledger cards from a flat rounded rectangle (`w-3 h-6 rounded-b-sm`) to an authentic vector silk ribbon marker (`w-4 h-7`) featuring a classic V-notch / chevron cutout (`M0 0 H16 V28 L8 22 L0 28 Z`), top-fold depth shadow, reading status-reactive coloring (`text-primary` for in progress, `text-emerald-500` for completed, `text-amber-500` for on hold), and top-pinned card-hover extension (`origin-top transition-transform duration-300 group-hover:scale-y-110`).',
        'Account Page Editorial Sub-Tab Unification, Top-Level Placement & Mobile Active-Only Label Expansion (`src/app/account/page.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `ADR-060`): Standardized all Tier-2 sub-tabs across Habits & Accolades, Public Scholar, Symposiums & Circle, Preferences, and the Accolade Compendium categories into a centered editorial underline strip positioned outside and directly above the section cards for a consistent 3-tier visual hierarchy, with theme-solid active indicator, single-row horizontal flex containment, and responsive active-only label expansion on viewports < 768px to eliminate layout snapping and text truncation on phones.',
        'Layered Dual-Band Overlapping Highlights (Option A) (`src/lib/reader-annotator.ts`, `src/components/reader/ReaderSurface.tsx`, `ADR-059`): Implemented elementary non-overlapping interval partitioning to split intersecting highlight boundaries with `isFellowEnd` tag, and rendered an outer taller amber Fellow highlight frame (`py-[3.5px] px-0.5 border-dashed border-amber-600/85`) enclosing an inner, tighter personal highlight (`py-[0.5px] px-0.5 ring-1 ring-inset`) with single trailing companion badge.',
        'Privacy-Preserving Fellow Scholar Display Name Attribution (`src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderSubHeaderRibbon.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `ADR-059`): Replaced `@username` with `displayName` (with `@username` fallback) across in-book highlight badges, milestone dispatch banners, companion progress micro-pills, popover empty-note fallbacks, notebook reflection cards, and account symposium progress bars, while strictly preserving `is_public = false` RLS boundary protections for uninvited public profile visitors.',
        'Unified Overlapping Marginalia Cards & Inline Shared Span Highlighting (`src/lib/reader-annotator.ts`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `ADR-060`): Implemented `areAnnotationsOverlapping`, `computeSharedQuoteSegments`, and `pairOverlappingAnnotations` so that when `sourceFilter === \'all\'` is active, overlapping personal and Fellow highlights coalesce into a single unified card displaying the union quote, a highlighted inner span (`data-testid="shared-quote-overlap-span"`), dual attribution badges (`You + @username`), and stacked reflection callouts.',
        '1-Click Fellow Passage Saving (`src/components/reader/TextHighlightPopover.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `ADR-060`): Added 1-click `+ Save to My Notes` / `+ Add My Note` actions across the in-book fellow attribution popover, the in-reader Annotations Drawer, and the Commonplace Notebook.',
        'Smart Fellow Marginalia Save Status, Deduplicated All Marginalia Counter & Inline Reflection Editing (`src/lib/reader-annotator.ts`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `ADR-060`): Implemented `findMatchingOwnAnnotation` to cross-reference personal and fellow notes on overlapping quotes; replaced redundant `Save to My Notes` with an `In My Notes` badge on fellow cards when already saved; enabled inline `+ Add My Note` / `Edit My Note` personal reflection editing on fellow marginalia across the Notebook, Reader Drawer, and in-text Popover; and aligned the Notebook `All Marginalia` pill counter to reflect the deduplicated card count.',
        'Horizontal Click-and-Drag & Wheel Filter Pill Scrolling (`src/lib/scroll-utils.ts`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/presentation/NotebookView.tsx`, `ADR-060`): Added `attachHorizontalDragAndWheelScroll` with a 5px movement deadzone, capture-phase click suppression after drag, and vertical-wheel-to-horizontal translation on the note color filter pill bars.',
        'Universal Cross-Device Offline Reading Controls, Interactive "Downloaded" Badge, Removal Confirmation Modal & Orphaned Cache Cleanup (`src/components/ui/RemoveOfflineBookModal.tsx`, `src/lib/offline-storage.ts`, `src/hooks/useOfflineBooks.ts`, `src/stores/useBookshelfStore.ts`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/DownloadDrawer.tsx`, `src/components/presentation/BookCard.tsx`, `ADR-060`, `ADR-062`): Added cross-instance `bookarium:offline-updated` and `bookarium:offline-downloading` event synchronization across all mounted `useOfflineBooks` hooks, enabled partial-shelf offline clearing (`Clear Offline (N)`) in `BookshelfRack`, added `isDownloadingOffline` loading spinners (`Loader2`) on single-book downloads, brought offline toggle parity to Desktop\'s 3D `BookPreviewModal`, added an in-app browser offline cache card to `DownloadDrawer`, renamed offline status indicators to `Downloaded` across all surfaces, made `Downloaded` badge interactive on `BookCard` with `RemoveOfflineBookModal` confirmation dialog across all removal points (while `BookmarkCard` centralizes offline controls in its 4-state action button per ADR-062), and automated IndexedDB cache cleanup when unshelving or clearing books in `useBookshelfStore`.',
        'Fellow Scholar Identity Resolution & Sync Across Private Sanctuaries (`supabase/schema.sql`, `src/stores/useFellowshipStore.ts`, `src/stores/useAnnotationStore.ts`, `src/stores/useAuthStore.ts`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/components/reader/ReaderSubHeaderRibbon.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/symposium/SymposiumInviteModal.tsx`, `ADR-060`): Added companion profile RLS policy on `public.profiles` allowing fellows in shared Reader Circles or Symposiums to resolve `@username` and `display_name` even when profiles are set to Private Sanctuary (`is_public = false`), added `handle_profile_identity_sync()` PostgreSQL trigger, implemented `formatFellowScholarLabel` and `isPlaceholderUsername` with automatic stale placeholder healing, and synchronized profile updates across fellowship and annotation stores.',
        'Multi-Layer Offline Reader Resilience & Route Warmup (`src/hooks/useCatalogFilters.ts`, `src/app/page.tsx`, `src/app/read/[id]/page.tsx`, `public/sw.js`, `src/hooks/useOfflineBooks.ts`, `src/hooks/queries/useBookContent.ts`, `ADR-060`): Implemented App Shell fallback reader mounting from `src/app/page.tsx`, path-based book ID extraction (`extractReaderBookIdFromPath`), client-side Reader chunk preloading, Service Worker `/read/*` RSC query handling (`bookarium-app-shell-v2`), and offline copyright parity checks.',
        'BookCard Card-Level Hover "Remove" Transition, Mobile Tactile Tap Modal & Clean 3D Spread (`src/components/presentation/BookCard.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/app/page.tsx`, `ADR-060`): Upgraded top-left Downloaded badge on BookCard to reveal Remove on card hover, unified mobile (<1024px) Catalog cover taps to open BookshelfMobileModal with card outline rings and offline removal confirmation modals, and removed technical offline badges from inside the opened 3D book preview spread.',
        'Bookmarks 4-State Offline Button & Tactile Active Zone (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `ADR-033`, `ADR-062`): Standardized square offline button across Bookmarks, Bookshelf Spine, and Mobile Modal to preserve `<HardDriveDownload />` neutral -> emerald hover when not downloaded, emerald idle -> destructive red `<Trash2 />` hover when downloaded; and implemented mobile single-column scroll focus zone (<768px) and multi-column tap-to-activate with outside-click dismissal in BookmarksView.',
        'Navbar Tabs Sleek Uniform Typography (`src/components/presentation/Navbar.tsx`, `src/components/presentation/Navbar.test.tsx`, `ADR-061`): Replaced active font-bold on top navigation tabs (Catalog, Bookshelf, Favorites, Notebook, Bookmarks) with uniform font-medium and transition-colors, eliminating text-width micro-jumps while relying on the colored underline, text color, and icon fill for active identification.',
      ],
      Fixed: [
        'Reading Ledger Offline Author Preservation, Merge Guardrails & IndexedDB Self-Healing (`src/hooks/reader/useContinueReadingLedger.ts`, `src/lib/offline-storage.ts`, `src/hooks/useOfflineBooks.ts`, `src/stores/useReaderStore.ts`, `src/stores/useBookshelfStore.ts`, `ADR-070`): Resolved the issue where books saved for offline reading reverted to "Anonymous" on page refresh on `/bookmarks` by verifying authentic non-placeholder authors in `missingIds` to trigger background metadata fetching, preventing candidate books with placeholder authors from overwriting authentic domain authors in `setOrMergeBook`, healing placeholder authors in `bookDictionary` using `readingPositions`, resolving authentic authors from local shelf and reader stores before defaulting to "Anonymous" in `getAllOfflineBookMetas()` with asynchronous IndexedDB back-fill (`patchOfflineBookAuthors`), and updating `useReaderStore.enrichReadingPositions`, `saveReadingPosition`, and `useBookshelfStore.enrichSavedBooks` to heal placeholder authors when incoming fresh books provide authentic names without numeric lifespans.',
        'Mobile/Tablet PWA & Reader Offline Launch Reliability (`src/components/pwa/ServiceWorkerRegister.tsx`, `public/sw.js`, `src/app/page.tsx`, `src/hooks/useOfflineBooks.ts`, `src/hooks/queries/useBookContent.ts`, `src/app/read/[id]/page.tsx`, `src/hooks/useCollectionAutoHeal.ts`, `src/hooks/queries/useBookTranslations.ts`, `ADR-069`): Fixed Service Worker registration when `document.readyState === \'complete\'`, warmed active `/_next/static/` JS/CSS bundles and lazy Reader/Account/Modal chunks (`React.lazy` shared loader), configured `public/sw.js` (`bookarium-app-shell-v4`) to precache `/`, `/account`, and `/read/1342` while extracting and caching all `/_next/static/` JS/CSS/font bundles referenced inside cached HTML documents, prevented cached HTML documents from being returned for Next.js `_rsc` Flight requests, prioritized browser URL pathname (`pathnameBookId`) over cached shell route params in `src/app/read/[id]/page.tsx`, set `networkMode: \'always\'` in `useBookContent.ts` so TanStack Query v5 always reads from IndexedDB when `navigator.onLine === false`, and gated background network requests in `read/[id]/page.tsx` and `useCollectionAutoHeal.ts` while offline.',
        'Non-Overlapping In-Page Bookmark Geometry & Margin Gutter Isolation (`src/components/reader/ReaderSurface.tsx`, `src/components/reader/ReaderSurface.test.tsx`, `ADR-068`): Repositioned the interactive row bookmark tab to `right-full mr-1.5 sm:mr-2.5 origin-right` and expanded `<article>` left padding (`pl-12` mobile to `md:px-16` desktop) so the bookmark ribbon tab and snapping guide line reside strictly within the dedicated left margin gutter, completely eliminating text overlap across all viewports (`320px` to `4K`), typography settings, and line offsets.',
        'Global Symposium Fellow Marginalia Synchronization & Notebook Paired Overlap Display (`src/stores/useAnnotationStore.ts`, `src/lib/sync-utils.ts`, `src/app/read/[id]/page.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `ADR-068`): Resolved missing fellow annotations on the Literary Notebook by adding `fetchAllFellowAnnotations` and wiring it into global cloud sync, Notebook mount, and reader drawer open events; fixed missing fellow callouts on overlapping quotes saved without a reflection note by rendering a dedicated attribution line (`Also saved and highlighted in this Literary Symposium.`); preserved paired fellow context in \'My Marginalia\'; and enabled paired color filtering, deep companion search, and latest-activity recency sorting.',
        'Offline Mobile PWA Reader Redirection & App Shell Fallback (`src/hooks/useCatalogFilters.ts`, `src/app/page.tsx`, `src/app/read/[id]/page.tsx`, `ADR-060`): Prevented `useCatalogFilters` from overwriting `/read/[id]` routes with `/` when offline, fixed missing book ID hydration on App Shell fallback, and guarded reader store initialization to eliminate re-render loops.',
        'Color-Nuanced Overlap Highlight Rings (`src/config/annotation-tokens.ts`, `src/components/reader/ReaderSurface.tsx`, `ADR-060`): Replaced the unthemed black/white border (`ring-1 ring-foreground/20`) on overlapping personal + fellow highlights with palette-harmonized `overlapRingClass` tokens (`ring-yellow-500/45`, `ring-amber-500/45`, `ring-emerald-500/45`, `ring-rose-500/45`) across Light, Sepia, and Dark themes.',
        'Zero-CLS Reader Theme Cycling (`src/components/reader/ReaderHeader.tsx`, `src/components/reader/ReaderControls.tsx`, `src/config/reader-themes.ts`, `src/app/globals.css`, `ADR-060`): Eliminated layout shifts when cycling Light/Sepia/Dark reading modes by enforcing consistent `1px` borders on the header translation count badge and `READER_THEMES` `activePill` tokens, narrowing `transition-all` to `transition-colors` on theme buttons, and refactoring `.reader-surface-light/.sepia/.dark` scrollbar rules to use shared CSS custom properties (`--reader-sb-*`).',
        'Symposium Continuous Progress Infinite Re-Render Loop Resolution (`src/stores/useFellowshipStore.ts`, `src/app/read/[id]/page.tsx`, `ADR-059`): Resolved Next.js `Maximum update depth exceeded` in `syncSymposiumProgress` by adding coordinate equality diff checks before calling store `set(...)`, and narrowed `read/[id]/page.tsx` effect dependencies from mutable `activeSymposium` to scalar primitives.',
        '7-Layer Author Lifespan Preservation, Cloud Self-Healing & False HTTP 451 Elimination (`src/lib/adapters/book.adapter.ts`, `src/stores/useReaderStore.ts`, `src/lib/book-metadata.ts`, `src/hooks/useCollectionAutoHeal.ts`, `src/hooks/queries/useBookContent.ts`, `src/hooks/useOfflineBooks.ts`, `src/app/read/[id]/page.tsx`, `src/stores/useAnnotationStore.ts`, `src/components/presentation/NotebookView.tsx`, `src/app/api/books/content/metadata-cache.ts`, `ADR-060`): Prevented un-enriched cloud `reading_progress` rows, partial `currentBook` payloads, and `fellowAnnotations` from stripping verified author lifespans, added bidirectional Supabase `reading_progress` lifespan self-healing, expanded `useCollectionAutoHeal` and `NotebookView` metadata enrichment across `annotations`, `fellowAnnotations`, and `symposiums`, deferred client-side IndexedDB copyright gatekeeping to `/api/books/content` when local author records lack birth/death years while online, and added a Tier 3 `FEATURED_HERO_BOOKS` fallback to `metadata-cache.ts`.',
      ],
      Updated: [
        'Client-Side Library Portability Retirement & Zero-Trust Cloud Persistence Consolidation (`src/components/account/AccountPreferencesSection.tsx`, `src/app/account/page.tsx`, `src/app/privacy/page.tsx`, `src/lib/utils.ts`, `ADR-072`): Retired the client-side JSON/CSV library backup and restore subsystem (`library-backup.ts`, `backup-validator.ts`, `AccountPortabilitySubPanel.tsx`, `AccountRestoreModal.tsx`, `triggerBlobDownload`) to eliminate untrusted file-import ingestion vectors, Last-Write-Wins timestamp poisoning, semantic metadata spoofing on public profiles, and offline restore ambiguity, consolidating persistence on real-time Supabase PostgreSQL RLS synchronization and native IndexedDB offline book storage.',
        'Next.js 16.4.3 Supply-Chain Upgrade (`package.json`, `package-lock.json`, `README.md`, `docs/DECISIONS.md`, `ADR-059`): Upgraded `next` and `eslint-config-next` to `16.4.3`, verifying Turbopack and Webpack production build stability and updating project documentation badges.',
        '4-Tier Vitest Suite Hardening, Branch Coverage Elevation & >= 85% Coverage Enforcement (`vitest.config.mts`, `src/config/featured-books.test.ts`, `src/config/literary-quotes.test.ts`, `src/config/catalog-filters.test.ts`, `src/workers/gutenberg.worker.test.ts`, `src/components/ui/RemoveOfflineBookModal.test.tsx`, `src/components/pwa/ServiceWorkerRegister.test.tsx`, `src/hooks/useOfflineBooks.ts`, `ADR-060`, `ADR-069`): Added co-located unit suites (185 suites / 2,020 tests total), deduplicated store/hook/sync helpers, expanded branch and error-recovery tests across pages, UI components, Zustand stores, cloud sync, and IndexedDB storage, resolved CodeQL `js/functionality-from-untrusted-source` in `ServiceWorkerRegister.test.tsx` by using root-relative `/_next/static/...` asset paths, eliminated React 19 `act(...)` warnings, excluded pure TypeScript type definitions and re-export barrels from V8 coverage noise, and raised enforced coverage thresholds from `80%` to `85%` across `lines` (`96.68%`), `statements` (`95.45%`), `functions` (`93.87%`), and `branches` (`88.67%`).',
        'Full-Repository Living Architecture Map, README Quality Matrix Elevation & Agent Governance Synchronization (`scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`, `docs/ARCHITECTURE.md`, `README.md`, `AGENTS.md`, `.agents/AGENTS.md`, `ADR-070`): Expanded `ast-parser.js` and `generate-architecture-matrix.js` to capture 100% of the repository topology in `docs/ARCHITECTURE.md` (including `src/app/providers.tsx`, `src/app/globals.css`, `supabase_migrations.schema_migrations`, all 6 PostgreSQL triggers/RPCs, all 22 SQL indexes, offline SQL seeds & Wikidata cache artifacts, `public/sw.js` & multi-resolution PWA assets, workspace/CI/governance configuration, MSW v2 test harness & coverage architecture, and the full 18-directory / 12-living-doc repository map), synchronized System Context & Reader State diagrams in `README.md` 1:1 with `docs/ARCHITECTURE.md`, elevated `📚 Living Documentation & Quality Assurance Matrix` and `🛡️ The 7-Gateway Quality Engine` directly below `🎨 Design Inspiration & Aesthetic Philosophy` in `README.md`, and updated `AGENTS.md` and `.agents/AGENTS.md` with the canonical 10 Zustand stores, v2.8.1 architectural/security invariants, and a 6-layer System Topology quick-reference.',
      ],
    },
  },
  {
    version: '2.8.0',
    date: '2026-10-23',
    title: 'WCAG 2.2 AA Focus Trapping & Dynamic ARIA, Zero-Any Strict TypeScript, Overlay Code-Splitting, Monolith Decomposition & Hardened Production CSP',
    sections: {
      Added: [
        'WCAG 2.2 AA Modal Focus Trapping & Focus Restoration (`src/components/ui/Modal.tsx`, `src/components/reader/ReaderDrawerShell.tsx`, `src/components/auth/AuthModal.tsx`, `ADR-058`): Added keyboard `Tab` / `Shift+Tab` boundary trapping within all modals and reader drawers using a stable callback ref pattern that preserves input focus across parent re-renders, automatic focus restoration to the previously active element on close with `{ preventScroll: true }`, Escape key dismissal for `AuthModal`, and dynamic `useId()` ARIA labelled-by association.',
        'Zero-Any TypeScript Strictness & Compiler Governance (`eslint.config.mjs`, `src/test/setup.ts`, `src/lib/library-backup.ts`, `src/stores/useBookshelfStore.ts`, `src/stores/useReaderStore.ts`, `src/app/account/page.tsx`, `ADR-058`): Eradicated all explicit `any` usages across production stores, adapters, page routes, and `src/test/setup.ts`, replacing them with typed interfaces (`GutendexBook`, `UserBookCurationRow`, `RawBackupCandidate`, `Record<string, unknown>`), and activated `"@typescript-eslint/no-explicit-any": "error"` in ESLint.',
        'React Server Component Conversion for Informational Routes (`src/app/copyright/page.tsx`, `src/app/privacy/page.tsx`, `ADR-058`): Converted static informational pages to React Server Components (RSC), eliminating client bundle weight and hydration overhead.',
        'Dynamic Code-Splitting for Closed-by-Default Overlays (`src/app/providers.tsx`, `src/app/page.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/profile/PublicProfileView.tsx`, `scripts/lib/ast-parser.js`, `ADR-058`): Converted `AuthModal`, `AdvancedFilterDrawer`, `DownloadDrawer`, `BookPreviewModal`, `AccoladeCelebrationModal`, and `SymposiumInviteModal` to lazy `next/dynamic(..., { ssr: false })` loading, and extended AST matrix parser for dynamic `import()` expressions.',
      ],
      Fixed: [
        'Symposium Fellow Marginalia Attribution & Self-Healing (`src/stores/useAnnotationStore.ts`, `src/app/read/[id]/page.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `ADR-058`): Added `buildFellowScholarsMap` and `enrichFellowAnnotations` in `useAnnotationStore.ts` (cross-referencing `useFellowshipStore` `symposiums` and `circles` with a `profiles` fallback lookup) and coordinated Reader load order so Fellow Scholar quotes and marginalia display the scholar\'s display name and `@username` instead of `@fellow_scholar`.',
        'Canonical Auth Redirect Origin, Cross-Device Email Verification & Complete 11-Table Account Erasure (`src/lib/redirect-sanitizer.ts`, `src/app/auth/callback/route.ts`, `src/app/auth/callback/route.test.ts`, `src/stores/useAuthStore.ts`, `src/app/providers.tsx`, `src/components/auth/AuthModal.tsx`, `src/app/auth/confirm-deletion/page.tsx`, `src/components/account/AccountSecuritySection.tsx`, `src/components/account/AccountDeleteModal.tsx`, `ADR-058`): Normalized non-local authentication redirect origins to `SITE_CONFIG.SITE_URL` (`https://bookarium.vercel.app`) so protected Vercel preview URLs never leak into outgoing confirmation emails, routed `signInWithOtp` and `signInWithOAuth` through `/auth/callback`, added `token_hash` + `type` (`verifyOtp`) and cross-device PKCE verifier fallback (`/?auth_notice=email_verified`) to `/auth/callback`, added client-side confirmation/expiration banners in `AuthModal` with automatic URL parameter cleanup, and expanded `deleteAccount()` to purge all 11 user-linked Supabase tables (`symposium_sessions`, `reader_circles`, `user_accolades`, etc.) and reset all 6 local Zustand/IndexedDB stores.',
        'React `act(...)` Warning Elimination & Deep Branch Test Coverage (`src/hooks/useOfflineBooks.ts`, `src/components/presentation/BookshelfRack.test.tsx`, `src/app/account/page.test.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.test.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.test.tsx`, `src/lib/offline-storage.test.ts`, `src/hooks/queries/useBookContent.test.ts`, `src/components/account/AccountSymposiumSection.test.tsx`, `src/app/u/[username]/page.test.tsx`, `src/components/reader/ReaderSpeechBar.test.tsx`, `ADR-058`): Added no-op functional state guards in `useOfflineBooks.ts` and wrapped asynchronous state mutations in `act(...)` and `waitFor`, completely eliminating React testing environment stderr warnings while raising branch coverage across storage, speech synthesis, and public profile views.',
        'Hardened Production Content Security Policy (`next.config.ts`, `ADR-058`): Removed \'unsafe-eval\' from script-src in production builds, restricting evaluation exceptions strictly to `process.env.NODE_ENV !== \'production\'`.',
        'Top-Level Navigation Fallback (`src/components/presentation/Navbar.tsx`, `src/components/presentation/Navbar.test.tsx`): Added router fallback navigation (`router.push(ROUTES.VIEW(item.id))`) to `Navbar.tsx` when `onViewChange` callback is omitted.',
      ],
      Refactored: [
        'Phase 5 Monolith Decomposition (`src/lib/backup-validator.ts`, `src/lib/library-backup.ts`, `src/components/account/AccountNarrationSubPanel.tsx`, `src/components/account/AccountPortabilitySubPanel.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/lib/bookshelf-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`, `ADR-058`): Extracted schema validation (`backup-validator.ts`), account preference sub-panels (`AccountNarrationSubPanel.tsx`, `AccountPortabilitySubPanel.tsx`), and bidirectional cloud bookshelf reconciliation (`bookshelf-cloud-sync.ts`) into dedicated single-responsibility modules with co-located unit tests and 100% backward-compatible re-exports.',
      ],
    },
  },
  {
    version: '2.7.1',
    date: '2026-10-16',
    title: 'Mobile Viewport Ergonomics, Horizontal Overflow Clipping, 3×2 Account Bento Grid & Non-Breaking Tailwind CSS v4 Supply-Chain Upgrade',
    sections: {
      Added: [
        'Non-Breaking Tailwind CSS v4 Oxide Migration & Zero-Vulnerability Supply Chain (`package.json`, `postcss.config.mjs`, `src/app/globals.css`, `src/lib/utils.ts`, `src/components/presentation/BookCard.tsx`, `ADR-056`): Upgraded to `tailwindcss@4.3.3` and `@tailwindcss/postcss@4.3.3` using the `@config "../../tailwind.config.ts"` compatibility bridge, `@custom-variant dark`, Preflight v3 border/cursor parity rules, `extendTailwindMerge` custom shadow group registration, and pre-v4 editorial `BookCard` border/badge parity, and aliased `"fast-glob": "npm:tinyglobby@^0.2.17"` in `package.json` `"overrides"` to eliminate all 7 transitive `braces`/`micromatch` audit warnings (`0 vulnerabilities`).',
        'Multi-Resolution Transparent Favicon Pipeline (`public/icon.svg`, `public/favicon.ico`, `scripts/generate-pwa-icons.js`, `src/app/layout.tsx`, `ADR-057`): Generated standards-compliant 32-bit RGBA binary multi-resolution `.ico` (16x16, 32x32, 48x48) and vector `icon.svg` with squircle edge anti-aliasing (`alpha = 0` outside rounded rect) and transparent exterior corners, eliminating squared white corners in browser tabs, and applied squircle corner masks to non-maskable PWA icons (`icon-192.png`, `icon-512.png`).',
        'Next.js App Router Route Handler Type Isolation (`src/lib/redirect-sanitizer.ts`, `src/lib/redirect-sanitizer.test.ts`, `src/app/auth/callback/route.ts`, `ADR-057`): Extracted `sanitizeRedirectPath` into a dedicated utility module with co-located unit tests to satisfy Next.js 16 Route Handler type constraints (TS2344) forbidding non-HTTP exports from `route.ts`.',
      ],
      Fixed: [
        'Bookshelf Icon Semantics Unification (`Library` vs. `Bookmark`) (`src/components/presentation/BookCard.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/config/views.config.ts`, `src/components/presentation/HeroSearch.tsx`, `src/app/not-found.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `ADR-057`): Replaced the `Bookmark` ribbon icon with `Library` across all "Save to Bookshelf" action buttons, cursor hover tooltips, empty-shelf descriptions, and profile privacy toggles, reserving `Bookmark` strictly for the Bookmarks ledger (`/bookmarks`).',
        'Account Tier-2 Sub-Tab Mobile Overflow Containment (`src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/app/account/page.tsx`, `ADR-057`): Enforced `w-full max-w-full min-w-0 overflow-hidden` on all Tier-2 sub-tab bars, added `min-w-0` to sub-tab buttons, scaled font sizes (`text-[11px] sm:text-xs`), hid decorative icons on viewports `< 420px`, and applied `truncate` to mobile text spans, preventing horizontal overflow on mobile screens down to 320px.',
        'Defensive Upstream Mirror Header Parsing & Webpack Build Stability (`src/app/api/books/content/route.ts`, `scripts/verify-build.js`, `ADR-057`): Added optional chaining to `response.headers?.get(...)` in the content route handler to prevent uncaught TypeError on mock/unconventional mirror responses, and aligned Pass 7 in `verify-build.js` to execute `next build --webpack` to resolve Windows Turbopack IPC worker process disconnection crashes.',
        'Mobile Swipe & Favorites Horizontal Overflow Prevention (`src/app/globals.css`, `src/app/page.tsx`, `src/app/account/page.tsx`, `src/components/presentation/BookCard.tsx`): Enforced `overflow-x: clip` on `html, body` and `overflow-x-clip` on root layout and `<main>` containers so `translateX(±20px)` swipe animations never expand scrollWidth or offset the sticky Navbar, and added `min-w-0` to `BookCard` and its inner metadata column preventing 2-column mobile cards from blowing out their 1fr track.',
        'Notebook Toolbar & Pagination Mobile Fit (`src/components/presentation/NotebookView.tsx`, `src/components/presentation/CollectionToolbar.tsx`, `src/components/presentation/CollectionSortDropdown.tsx`): Collapsed `By Book` and `Chronological` segmented toggle labels to icon-only on mobile (`hidden sm:inline` on text spans with preserved accessible names) and allowed the sort dropdown container to flex cleanly (`flex-1 min-w-[105px] max-w-[155px] sm:flex-none sm:min-w-[145px] sm:max-w-[195px]`), guaranteeing top pagination (`< 1 / N >`) never overflows on narrow 320px–430px viewports.',
        'Account Canonical Milestone Ladder Mobile Stacking (`src/components/account/AccountHabitsCard.tsx`): Updated Milestone Ladder grid to `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`, stacking the 4 canonical accolade milestones in a single column on mobile (< 640px) for balanced horizontal breathing room.',
        'Account Identity 3×2 Non-Scrolling Bento Grid & Zero Hydration CLS (`src/components/account/AccountIdentityCard.tsx`): Replaced the scrolling stat strip with a compact 3×2 non-scrolling bento grid (`grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap`) and permanently rendered the 6th `🔥 Nd Streak` pill (neutral `0d Streak` when idle, amber when active) so all 6 cells stay locked with zero hydration pop-in or horizontal scrollbars.',
        'Account Multi-Screen Visual Polish, Zero-CLS Sub-Tabs & Duplicate Library Breakdown Retirement (`src/app/account/page.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountSecuritySection.tsx`, `src/components/account/AccountHabitsCard.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `src/components/accolades/ExLibrisBookplate.tsx`): Standardized outer section padding (`p-4 sm:p-6 lg:p-7`), upgraded section header + sub-tab switcher rows to stack cleanly until `lg:flex-row` (`1024px+`), added `whitespace-nowrap`, concise mobile labels (`< 640px`), and `border-transparent` inactive borders across all Tier-1 and Tier-2 tabs, permanently mounted the Preferred System Narrator Voice `<select>` to prevent async `onvoiceschanged` layout jumps, removed `scale3d(1.02)` and `scale-[1.02]` hover/active shifts, and retired the duplicate `Library Breakdown` sub-tab (`AccountLibraryStats.tsx`).',
        'Cross-Theme (`Light`, `Sepia`, `Dark`) & Cross-Page Border Harmonization (`src/components/presentation/BookCard.tsx`, `src/app/account/page.tsx`, `src/components/account/AccountIdentityCard.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/symposium/SymposiumInviteModal.tsx`, `src/components/profile/PublicProfileView.tsx`, `src/components/profile/PinnedAccoladesShelf.tsx`, `src/components/profile/PrivateProfileNotice.tsx`, `src/app/privacy/page.tsx`): Restored `bg-muted dark:bg-secondary/30` on the `BookCard` cover pedestal, added solid `border-border` to top-right floating action buttons for Sepia/Dark contrast and to `+N` popover topic tags on hover, eliminated all vanishing fractional `border-border/60..80` classes across Sepia/Dark modes, and standardized header icon boxes, status pills, and Tier-2 sub-tabs to solid `border-border`.',
        'Mobile Spacing & Collection Ergonomics Decluttering (`src/components/ui/SectionHeader.tsx`, `src/components/presentation/BookGrid.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/BookmarksView.tsx`): Spaced 7-day sparkline circles evenly (`justify-between sm:justify-start gap-1 sm:gap-2.5`), made `SectionHeader` / `SectionTitle` responsive (`text-2xl sm:text-4xl`, flank lines `w-6 sm:w-12 shrink`, `mb-5 sm:mb-10`), tightened collection vertical padding (`py-6 sm:py-12` / `pt-6 sm:pt-12`), and tightened mobile 2-column grid gap (`gap-2.5 sm:gap-6`).',
        'WCAG `[hidden]` Account Tabpanel Semantics & Vitest Suite Speed/Isolation Optimization (`src/app/account/page.tsx`, `src/app/account/page.test.tsx`, `src/app/api/books/content/route.test.ts`, `src/app/api/books/content/route.security.test.ts`, `src/app/api/books/content/metadata-cache.test.ts`, `src/components/presentation/NotebookView.test.tsx`, `src/app/page.test.tsx`): Added native HTML `hidden` attributes alongside `.hidden` classes on inactive `<section role="tabpanel">` and Tier-2 sub-panel containers, isolated `NEXT_PUBLIC_SUPABASE_URL` in Tier 2 Gutenberg content route tests (`~75x` faster offline execution), and scoped pagination/landmark queries with `within(...)` (`~8–12x` speedup).',
      ],
    },
  },
  {
    version: '2.7.0',
    date: '2026-10-15',
    title: 'Reader Circles & Literary Symposiums (Dual Reading), Shared Marginalia, Spoiler Shield & Two-Tier Account Workspace Architecture',
    sections: {
      Added: [
        'Two-Tier Account Workspace Architecture (`src/app/account/page.tsx`, `ADR-055`): Redesigned `/account` with a top-level mode switch between **Reading Studio** (Habits & Streaks, Ex-Libris Accolades, Public Profile, Reader Circles & Symposiums) and **Account & System** (Preferences, Security, Data Portability & Danger Zone), plus URL `?tab=` deep-linking and scroll-aware compact sub-tab transitions on mobile (`< 768px`).',
        'Reader Circles & Literary Symposiums Schema (`supabase/schema.sql`, `src/types/database.types.ts`, `src/stores/useFellowshipStore.ts`): Provisioned idempotent `public.reader_circles` and `public.symposium_sessions` tables with strict RLS participant isolation, `lookup_scholar_by_username` RPC, and scoped `user_annotations` RLS policy allowing Literary Fellows in active symposiums to view shared marginalia.',
        'Symposium Invitations & Fellowship Hub (`src/components/account/AccountSymposiumSection.tsx`, `src/components/symposium/SymposiumInviteModal.tsx`, `src/components/profile/PublicProfileView.tsx`, `src/components/presentation/BookmarkCard.tsx`): Added Literary Fellowship invitations by `@username` or direct `/u/[username]` profile CTA, active symposium progress cards, and 1-click "Read with a Fellow" symposium invitations.',
        'Shared Symposium Marginalia, Overlap Switcher & Spoiler Shield (`src/lib/reader-annotator.ts`, `src/components/reader/ReaderSurface.tsx`, `src/components/reader/TextHighlightPopover.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`): Rendered fellow highlights with dashed archival underlines (`border-dashed`), multi-highlight overlap switcher tabs (`You` | `🤝 @fellow`), source filter pills (`All | Mine | Fellows`), and a client-side Spoiler Shield that conceals fellow notes beyond the reader\'s current section and page.',
        'Companion Progress Micro-Pill, Milestone Dispatches & Symposium Accolade (`src/components/reader/ReaderSubHeaderRibbon.tsx`, `src/config/accolades-config.ts`): Added responsive companion progress micro-pill (`🤝 X%` on mobile, `🤝 @username: Sec. Y (X%)` on desktop), single-banner priority milestone dispatch notices, and the Gold-tier *Symposium Companion* (*"Societas Litterarum"*) Ex-Libris bookplate.',
      ],
      Fixed: [
        'Bookmark & Collection Copyright Lifespan Persistence & Auto-Healing (`src/stores/useReaderStore.ts`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/hooks/useCollectionAutoHeal.ts`, `src/stores/useBookshelfStore.ts`, `src/lib/adapters/book.adapter.ts`, `src/lib/copyright-engine.ts`): Embedded author birth/death years in `readingPositions.bookAuthors` and cloud `reading_progress` payloads via `formatAuthorWithLifespan`, prevented partial book records from overwriting verified `authorDetails` lifespans in `useContinueReadingLedger`, extended `useCollectionAutoHeal` to heal incomplete `favoriteBooks` and `readingPositions`, and generalized `parseLifespansFromName` for BCE and 1–4 digit year ranges.',
      ],
      Refactored: [
        'Dedicated Public Profile Tab Extraction (`src/components/account/AccountIdentityCard.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`): Extracted Public Scholar Profile controls into a dedicated studio sub-tab and relocated Territorial Copyright Jurisdiction settings into Account Preferences.',
      ],
    },
  },
  {
    version: '2.5.4',
    date: '2026-09-18',
    title: 'Mobile Catalog Dock Inactivity Auto-Fade (1.4s), Biomechanical Touch-Swipe Ergonomics (Zero False Negatives) & Directional View Slide Transitions',
    sections: {
      Added: [
        'Hardware-Accelerated Mobile Dock Auto-Fade (`src/components/presentation/StickyCatalogToolbar.tsx`): Integrated scroll inactivity auto-fade transitioning the floating mobile catalog capsule dock to `opacity-0 pointer-events-none` after 1,400ms of inactivity, waking instantly (<180ms) upon scrolling, touching, or hovering.',
        'Directional View Slide Transitions (`src/app/globals.css`, `src/app/page.tsx`): Built 220ms hardware-accelerated slide-in transitions (`animate-view-slide-left` from right on forward swipe, `animate-view-slide-right` from left on backward swipe), with clean fallback to grounded Booksaw vertical fade (`animate-page-turn`) on manual tab taps and full `@media (prefers-reduced-motion: reduce)` accessibility support.',
        'Biomechanical Touch-Swipe Ergonomics (`src/hooks/useMobileViewSwipe.ts`): Relaxed `dominanceRatio` from 1.8 to 1.25 to natively support natural human thumb arcs (up to 38.6°), extended `maxDurationMs` from 500ms to 650ms for deliberate swipes, lowered `minDistancePx` from 50px to 40px for responsive flicks, and added `lastSwipeDirection` state with `onSwipeDirection` callbacks.',
        'Mobile Browser Touch Protection (`src/app/page.tsx`): Declared `touch-pan-y` on the root `<main>` container and wired `handleTouchCancel` to prevent mobile Safari and Chrome from swallowing or aborting horizontal touch sequences.',
        'Architecture Decision Record (`ADR-050`): Formally ratified mobile dock inactivity auto-fade, biomechanical touch ergonomics, and directional view transitions in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Collection Sort Dropdown Icon Overlap (`src/components/presentation/CollectionSortDropdown.tsx`): Replaced arbitrary Tailwind classes with standard spacing (`pl-8 sm:pl-9 pr-7 sm:pr-8`) and bounded width (`min-w-[125px] sm:min-w-[145px] max-w-[165px] sm:max-w-[195px]`), guaranteeing a clean 10px clear gutter from the ArrowUpDown icon.',
        'Touch-Swipe False Negatives & Dropped Gestures: Eliminated dropped swipes caused by overly strict Cartesian angle thresholds, timeout cutoffs, and edge bezel touch rejections.',
        'Portaled Modal Viewport Centering & Ancestor Transform Isolation (`src/components/ui/Modal.tsx`, `src/app/globals.css`): Portaled `Modal.tsx` directly into `document.body` via `createPortal(..., document.body)` with `data-no-swipe`, and normalized `100% { transform: none }` keyframes with `will-change: auto !important` in mobile/reduced-motion media queries so confirmation dialogs never get trapped inside tall ancestor scroll containers.',
        'Listen Mode Minimize/Expand Corner Distortion (`src/components/reader/ReaderSpeechBar.tsx`): Isolated the Expanded (`key="speech-expanded"`, `rounded-2xl`) and Minimized (`key="speech-minimized"`, `rounded-full`) narration surfaces onto distinct keyed `<motion.div>` elements inside `<AnimatePresence initial={false}>` and scoped CSS transitions to `transition-[background-color,border-color,box-shadow]`, eliminating the `9999px -> 16px` border-radius snap and padding squish across desktop, tablet, and mobile.',
      ],
      Refactored: [
        'Unified View-Transition Wrapper (`src/app/page.tsx`): Consolidated view presentation containers across Catalog, Bookshelf, Favorites, Bookmarks, and Notebook into a unified dynamic transition wrapper with automatic direction cleanup on animation end.',
        'Streamlined Bookmarks Header & Unified Transparent Collection Modals (`src/components/presentation/BookmarksView.tsx`, `src/config/views.config.ts`, `src/components/presentation/NotebookView.tsx`, `src/components/reader/DeleteAnnotationModal.tsx`, `src/app/page.tsx`): Simplified Bookmarks heading from `"Continue Reading & Bookmarks"` to `"Bookmarks"`, and standardized `backdropClassName="bg-transparent backdrop-blur-none"` across all collection confirmation modals.',
      ],
    },
  },
  {
    version: '2.5.3',
    date: '2026-09-17',
    title: 'Unified Collection Workbench, Strict 2-Row Mobile Ergonomics, Multi-Shelf Pagination & Viewport-Aware Scroll Architecture',
    sections: {
      Added: [
        'Unified Collection Toolbar (`src/components/presentation/CollectionToolbar.tsx`): Built a single reusable workbench card adopting the Notebook container aesthetic (`bg-card border border-border rounded-xl shadow-booksaw`), encapsulating search input, clear shortcut (`Esc`), match counter badge (`X / Y`), sort dropdown, top pagination (`CollectionTopPagination`), volume count badge, and `extraControls`.',
        'Strict 2-Row Mobile Architecture: Guaranteed that controls across Bookshelf, Favorites, Bookmarks, and Notebook never wrap across 3 rows on mobile viewports (<640px) — Row 1 is a 100% full-width search bar; Row 2 is a single balanced utility flex row.',
        'Compact Collection Sort Dropdown (`src/components/presentation/CollectionSortDropdown.tsx`): Reduced mobile width from 150px to 125px with py-1.5 padding and preserved 16px font sizing on mobile inputs to eliminate iOS Safari auto-zoom while maintaining tight proportions.',
        'Responsive Multi-Shelf Pagination (`src/app/page.tsx`): Configured Bookshelf pagination to display 2 bookshelves per page on desktop/tablet (>=640px) and 1 bookshelf per page on mobile (<640px). Configured Favorites pagination to 24 books per page with both top and bottom pagination controls.',
        'Viewport-Aware Smart Smooth Scroll Engine (`src/lib/scroll-utils.ts`): Created `smartScrollToContent(elementId, { offsetTop, behavior })`, measuring element viewport coordinates to gracefully skip scrolling if already comfortably visible or smoothly glide to content with fixed header clearance.',
        'Deterministic Multi-Attribute Book Sorting Engine (`src/lib/book-sorting.ts`): Implemented pure computational utility sorting books across Recently Added, Title (A-Z/Z-A), Author (A-Z/Z-A), Release Year, and Downloads.',
        'Mobile Bottom Capsule Dock & Adaptive Bottom Sheet Filters (`ADR-046`): Built floating thumb-friendly bottom dock on mobile catalog view and converted filter drawer into a native mobile bottom sheet with 2-column catalog grid density.',
        'Atomic Filter Staging & Multi-Select Touch Chips (`ADR-047`): Buffered catalog filter selections into local draft state with multi-select touch chips across Eras, Topics, Languages, and Formats, slashing database query volume by >75%.',
        'Filter Bar Top-Margin Scroll Docking & Segmented Quick Clear (`ADR-048`): Restored seamless top-margin docking at top-16/top-0 and introduced a segmented split-capsule filter clear button `[ ⚡ Filters (N) | ✕ ]`.',
        'Architecture Decision Records (`ADR-046` to `ADR-049`): Formally ratified mobile bottom dock, atomic filter staging, scroll docking quick clear, and unified collection toolbar architecture in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Mobile Multi-Row Control Wrap: Eliminated 3-row layout overflow on narrow mobile screens (320px–390px) by compacting sort dropdowns and shortening toggle labels (`Book` and `Chrono` on <420px).',
        'Clear Button ARIA Collisions: Disambiguated clear search accessible labels (`clearAriaLabel`) across Bookmarks, Bookshelf, and Favorites to eliminate collisions with empty-state action buttons.',
        'Jarring Blind Scroll Resets: Replaced jarring `window.scrollTo(0, 0)` on collection page changes with non-disorienting `smartScrollToContent`.',
      ],
      Refactored: [
        'Collection Presentation Unification: Migrated Bookshelf, Favorites, Bookmarks, and Notebook views to the unified `CollectionToolbar` component.',
      ],
    },
  },
  {
    version: '2.5.2',
    date: '2026-09-13',
    title: 'Literary Notebook Dynamic Reflow Deep Linking, Transparent Dialogs & Smart Reading Milestones',
    sections: {
      Added: [
        'Literary Notebook "Read Passage" Deep Linking (`src/components/presentation/NotebookView.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/app/read/[id]/page.tsx`): Integrated URL query parameter propagation (`&annotationId=${ann.id}`), bidirectional reader session override (`initialPosition`), and targeted mark scrolling with a temporary 2.5s focus pulse ring (`ring-2 ring-primary ring-offset-2 animate-pulse`).',
        'Dynamic Font-Reflow Healing Algorithm (`src/app/read/[id]/page.tsx`): Added runtime AST page text substring scanning (`chapter.pages.findIndex(p => p.includes(ann.selectedText))`) that dynamically corrects target page coordinates whenever the user changes font size or column width between reading sessions.',
        'Smart Bookmark Completion Confirmation Modal (`src/components/presentation/BookmarksView.tsx`): Implemented status-change confirmation dialog when selecting "Finished" on any volume below 100% progress, warning the user that their reading ledger will advance to 100%, while bypassing confirmation for already-completed volumes.',
        'Single-Bookmark Deletion Confirmation Modal (`src/components/presentation/BookmarksView.tsx`): Added safety confirmation dialog protecting users against accidental bookmark deletions with volume title highlights.',
        'Transparent Modal Backdrop Architecture (`src/components/presentation/bookshelf/BookshelfManageModals.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/reader/DeleteAnnotationModal.tsx`, `src/app/page.tsx`): Standardized collection confirmation and management modals on transparent non-dimming surfaces (`bg-transparent backdrop-blur-none`).',
        'Architecture Decision Record (`ADR-045`): Formally ratified literary notebook dynamic font-reflow deep linking, transparent dialog surfaces, and smart reading milestones in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Bookshelf Refresh Horizontal Layout & Order Shift (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/stores/useBookshelfStore.ts`, `src/hooks/useCollectionAutoHeal.ts`): Eliminated initial render capacity jumps (29 → 18 books) on desktop by aligning initial `shelfCapacity` state calculations with `max-w-7xl` (1280px) container bounds (`calculateShelfCapacity`), decoupled outer spine flex transitions, added defensive secondary `.order(\'book_id\', { ascending: true })` tie-breakers across PostgreSQL cloud synchronization queries, and persisted auto-healing attempts in `sessionStorage`.',
        'Viewport Scroll Conflict on Note Navigation (`src/components/reader/ReaderSurface.tsx`): Guarded standard page-turn scroll-to-top with `!targetAnnotationId`, preventing automatic top scrolling from overriding smooth scroll centering on notes located below the fold.',
        'Content Route Metadata Cache Duplicate Prefix Bug (`src/app/api/books/content/metadata-cache.ts`): Fixed URL template concatenation that previously generated redundant `/books/books/` path segments during plain-text stream resolution.',
      ],
      Refactored: [
        'Client Route Suspense Boundary (`src/app/read/[id]/page.tsx`): Wrapped reader default export in `<React.Suspense fallback={<ReaderLoadingView />}>` for Next.js 16 client search params hydration compliance.',
        'In-Reader Annotation Drawer Jump Architecture (`src/components/reader/ReaderAnnotationsDrawer.tsx`): Extended `onJumpToAnnotation` signature to forward annotation IDs, closing the drawer, healing reflowed page targets, and highlighting targeted excerpts.',
      ],
    },
  },
  {
    version: '2.5.1',
    date: '2026-09-12',
    title: 'Seamless Dynamic SSR Pre-Hydration, Curated Anthology Expansion & Declarative Copyright Encapsulation',
    sections: {
      Added: [
        'Synchronized Dynamic SSR & Jurisdictional Edge Cookie Seeding (`src/app/layout.tsx`, `src/stores/useJurisdictionStore.ts`): Declared `export const dynamic = \'force-dynamic\'`, extracted edge cookie `bookarium-geo-country` via Next.js `cookies()`, and passed `initialCountry` into `<Providers>`, eliminating Frankenstein (Book #0) and Pride & Prejudice (Book #1342) pre-hydration flash-on-mount swaps.',
        '27-Masterwork & 36-Quote Curated Anthology Expansion (`src/config/featured-books.ts`, `src/config/literary-quotes.ts`, `src/components/presentation/LiteraryQuotes.tsx`): Expanded `FEATURED_HERO_BOOKS` from 10 to 27 classic masterworks and `LITERARY_QUOTES` from 12 to 36 iconic passages with verified author birth/death lifespans and territorial copyright filtering.',
        'Declarative Copyright Subsystem Encapsulation & Unified Presentation Notice (`src/hooks/useBookCopyright.ts`, `src/components/presentation/CopyrightNoticeBanner.tsx`): Introduced declarative facade hook `useBookCopyright` and unified `CopyrightNoticeBanner` component, refactoring 8 presentation components and separating legal calculations from UI layouts.',
        '100% AST-Driven Architecture Engine Upgrade (`scripts/lib/ast-parser.js`, `scripts/generate-architecture-matrix.js`): Added dynamic AST extraction for all 13 config modules, 4 type modules, Web Workers, and proxy routes with 0% drift.',
        'Dedicated Copyright & Public Domain Governance Route (`src/app/copyright/page.tsx`): Built comprehensive public domain educational portal detailing US 1930 rule, Berne Convention (Life+70), Mexico (Life+100), Colombia/Spain (Life+80), Joint Authorship (Berne Art. 7bis), and Translator Rights (Berne Art. 2(3)), with Project Gutenberg upstream compliance and DMCA Notice & Takedown channel.',
        'Statutory Functional Cookie Classification & Privacy Transparency (`src/app/privacy/page.tsx`): Codified `bookarium-geo-country` under EU ePrivacy Directive Art. 5(3) as an exempt functional cookie, and formalized 13+ digital consent thresholds under US COPPA & EU GDPR Art. 8 alongside anonymous guest reading.',
        'Digital Age Consent Self-Declaration (`src/components/auth/AuthModal.tsx`): Integrated accessible 13+ age consent self-declaration checkbox linking directly to `/privacy` and `/copyright` for account registration.',
        'Autonomous Content Advisory Subsystem (`src/lib/content-advisory.ts`, `src/components/presentation/ContentAdvisoryBanner.tsx`): Implemented domain lexical scanner evaluating Library of Congress subjects and bookshelves for mature themes and erotic literature, rendering non-blocking editorial banners across preview modals, download drawers, and reader volume info.',
        'Safe-by-Design Catalog Discovery Facets (`src/config/catalog-filters.ts`): Added dedicated "Children\'s & Juvenile Literature" filters to genre facets and hero popular topics.',
        'Architecture Decision Records (`ADR-041` to `ADR-044`): Formally ratified declarative copyright facade, synchronized dynamic SSR pre-hydration, estimated planner statistics optimization, and multi-jurisdiction copyright governance & content safety architecture in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Pre-Hydration Book Flash & Swap (`src/components/presentation/HeroSearch.tsx`, `src/components/presentation/EditorialQuoteSection.tsx`): Aligned server snapshots with current hourly rotation index and removed static fallback logic, delivering 0.00 Cumulative Layout Shift and zero hydration mismatch warnings.',
        'Supabase PostgreSQL Statement Timeout on Large Catalogs (`src/lib/catalog/supabase-provider.ts`): Switched count mode from `exact` to `estimated` to leverage PostgreSQL planner statistics, eliminating 57014 statement timeouts and cutting search latency from >3,000ms down to ~275ms.',
        'Mobile Numeric Pagination Typing & Erase Behavior (`src/components/presentation/StickyCatalogToolbar.tsx`): Decoupled input state from current page fallback, added auto-select on focus/tap, `inputMode="numeric"`, and `aria-pressed` accessibility attributes.',
      ],
      Refactored: [
        'Presentation Layer Copyright Separation: Delegated territorial copyright checks across `BookCard`, `BookPreviewModal`, `BookmarkCard`, `BookshelfRack`, `DownloadDrawer`, `BookshelfMobileModal`, and `BookshelfSpine` to `useBookCopyright`.',
        'Smooth Scrolling on Catalog Page Size Toggle (`src/app/page.tsx`): Smoothly scrolls `#catalog-section` into view when toggling between 8 and 16 books per page.',
      ],
    },
  },
  {
    version: '2.5.0',
    date: '2026-09-11',
    title: 'Autonomous Gutenberg Catalog Ingestion, PostgreSQL GIN Search & Dual-Provider Resilience',
    sections: {
      Added: [
        'Autonomous Full-Catalog Gutenberg Ingestion (`scripts/sync-gutenberg-catalog.js`): Streamed and batch-upserted 78,086 Project Gutenberg titles into Supabase PostgreSQL (`public.books`) via a zero-dependency RFC 4180 gunzip pipeline with recursive timeout splitting.',
        'Dedicated PostgreSQL Catalog & GIN Search (`src/lib/catalog/supabase-provider.ts`): Implemented native database full-text search (`search_vector` tsvector) and author lifespan bounds for sub-50ms single-book lookups and ~1–2s catalog page queries.',
        'Dual-Provider Catalog Seam & Failover (`src/app/api/books/route.ts`): Unified catalog querying behind `ICatalogProvider` with primary Supabase execution, automatically degrading to Gutendex when unseeded or offline.',
        'Multi-Tier Content Streaming & Plain-Text Caching (`src/app/api/books/content/route.ts`): Sub-30ms instant book text streaming from dedicated Supabase with multi-mirror Gutenberg fallback (`aleph.gutenberg.org`, `gutenberg.readingroo.ms`).',
        'Automated Scheduled Weekly Ingestion (`.github/workflows/catalog-sync.yml`): Sunday 02:00 UTC GitHub Actions workflow to stream new catalog additions and keep Supabase active.',
        'Architecture Decision Records (`ADR-037` to `ADR-040`): Formally ratified dedicated catalog schema, Strangler Fig provider seam, content streaming pipeline, and autonomous periodic synchronization in `docs/DECISIONS.md`.',
        'Zero-CLS Floating Overlay Sync Badge (`src/components/presentation/BookshelfRack.tsx`): Decoupled the cloud syncing indicator from the document layout flow into an absolutely positioned floating pill (`top-0 right-2 sm:right-4 z-20 pointer-events-none`) with `AnimatePresence` and subtle fade transitions, guaranteeing 0.00 Cumulative Layout Shift during cloud synchronization.',
        'Authoritative Cloud Synchronization Anchor (`src/stores/useBookshelfStore.ts`): Introduced `lastBookshelfSyncAt` sync anchor, making Supabase the authoritative source of truth on subsequent syncs to eliminate multi-device ghost resurrections while pre-sync outbox draining (`flushOutbox`) safeguards offline additions.',
        'Architecture Decision Record (`ADR-035`): Formally ratified authoritative cloud state reconciliation, Next.js 16 edge proxy migration, and zero-CLS floating sync badge architecture in `docs/DECISIONS.md`.',
        'Authentic Bibliographic Metadata Resolution for Protected Volumes (`catalog.types.ts`, `query-parser.ts`, `supabase-provider.ts`, `gutendex-provider.ts`, `useBooks.ts`): Introduced `includeRestrictedMetadata` parameter returning factual citation data (title, author, subjects) by explicit book ID while strictly keeping full-text streaming blocked under HTTP 451.',
        'Protected Book Visual Indicators in Personal Views (`NotebookView.tsx`, `NotebookQuoteCard.tsx`, `BookmarkCard.tsx`, `ReaderErrorView.tsx`): Rendered authentic titles and authors alongside discrete `Protected (${country})` pill badges on personal notes, bookmarks, and reader error screens, completely eliminating generic "Volume #... by Classic Literature" fallbacks.',
        'Unified Multi-Collection Auto-Healing Pipeline (`useCollectionAutoHeal.ts`): Extracted decoupled hook that scans Favorites and Bookshelf collections for missing lifespans and performs a single deduplicated batch query to rehydrate author birth and death years.',
      ],
      Fixed: [
        'Non-Literary Contributor Parsing Bug (`scripts/sync-gutenberg-catalog.js`, `src/lib/copyright-engine.ts`): Excluded secondary auxiliary contributors (`[Illustrator]`, `[Photographer]`, `[Engraver]`, `[Artist]`, etc.) from the primary `authors` array so that unlisted illustrator lifespans no longer falsely trigger fail-closed copyright restrictions on public domain books (e.g. Louis Tracy\'s *The Silent Barrier* #31635).',
        'Lifespan Preservation in Bookshelf & Cloud Storage (`book.adapter.ts`, `useBookshelfStore.ts`): Losslessly encoded author lifespans in stored author strings (`"Austen, Jane, 1775-1817"`), preventing public domain works from losing author dates when saved to user collections.',
        'Upstream Content Metadata Cache Double URL Bug (`metadata-cache.ts`): Fixed URL template concatenation that previously generated redundant `/books/books/` path segments resulting in HTTP 404/503 errors on plain text streams.',
        'Catalog Latency Sequential Probing (`src/lib/catalog/supabase-provider.ts`): Added a 60-second in-memory health cache (`HEALTH_CACHE_TTL_MS = 60_000`) on `isHealthy()`, eliminating redundant `SELECT count(id)` round-trips before searches.',
        'Bookshelf Mount Layout Jitter (`src/components/presentation/BookshelfRack.tsx`, `BookshelfRack.test.tsx`): Eliminated ~58px vertical layout jump caused by conditional in-flow element insertion inside Tailwind `space-y-8` container, preserving static shelf rail coordinates throughout the sync lifecycle.',
        'Next.js 16 Edge Proxy Routing Resilience (`src/proxy.ts`, `src/lib/supabase/middleware.ts`): Wrapped session token refresh in defensive non-blocking fallback (`try...catch`), preventing `TypeError: fetch failed` route transition crashes during offline browsing or network timeouts.',
      ],
      Refactored: [
        'Supabase-First Reader SEO & Layout Resolution (`src/app/read/[id]/reader-layout-utils.ts`): Fast-path in-memory and Supabase metadata resolution for `/read/[id]`, generating rich OpenGraph and Schema.org tags in <15ms without third-party rate limits.',
        'Authoritative Cloud Synchronization & Next.js 16 Edge Proxy (`src/stores/useBookshelfStore.ts`, `src/proxy.ts`): Decommissioned legacy `src/middleware.ts` in favor of Next.js 16 native `src/proxy.ts` with 100% co-located unit test coverage.',
        'Sanitized Sign-Out & Outbox Drain (`src/stores/useAuthStore.ts`): Enhanced `signOut()` to drain pending offline mutations before logout and wipe in-memory state via `clearBookshelf()`, preventing cross-account contamination while preserving downloaded offline books in IndexedDB.',
        'Offline Download Bookshelf Linking (`src/hooks/useOfflineBooks.ts`): Linked `downloadBook()` to automatically save offline volumes to the user\'s bookshelf if not already saved.',
      ],
    },
  },
  {
    version: '2.4.0',
    date: '2026-09-09',
    title: 'Next.js 16 Route Handler Modularization, SSRF Validation & Test Architecture Optimization',
    sections: {
      Added: [
        'SSRF & Upstream URL Validation Engine (`src/app/api/books/content/url-validator.ts`): Extracted pure upstream URL validation and sanitization out of the Content API route into a modular, single-responsibility module with co-located unit test coverage (`url-validator.test.ts`).',
        'Architecture Decision Record (`ADR-034`): Formally ratified Next.js 16 App Router route handler strict typing, SSRF validation separation, and Vitest performance architecture in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Next.js 16 Route Handler Typing Conformance (`src/app/api/books/content/route.ts`): Cleaned route exports to strictly export standard HTTP `GET`, satisfying Next.js 16 App Router route type generation (`tsc --noEmit`).',
        'Next.js 16 Native SWC Windows Binary Fallback (`package.json`, `scripts/open-browser.js`): Added `--webpack` fallback flag across dev scripts and implemented active HTTP socket healthcheck polling before browser launch, resolving `ERR_CONNECTION_REFUSED` and Windows Smart App Control native DLL blocks.',
      ],
      Refactored: [
        'Vitest Test Suite Performance Architecture (`AccountPage.test.tsx`, `HeroSearch.test.tsx`): Consolidated redundant composite page and 3D hero remount cycles into authentic user journeys, cutting `AccountPage.test.tsx` execution by 69% (11.22s to 3.46s) and `HeroSearch.test.tsx` by 81% (18.38s to 3.49s) with 100% authentic assertions and zero synthetic mocks.',
        'Zero-Latency Node Environment for Pure Algorithm Suites (`src/lib/gutenberg/*`, `password.test.ts`): Configured `// @vitest-environment node` docblock directives on pure algorithm and server test files, reducing environment bootstrap time from ~350ms to 0ms.',
      ],
    },
  },
  {
    version: '2.3.0',
    date: '2026-09-07',
    title: 'Canonical 4-Tier Reading Challenge Ladder, Anti-Tamper Progression & Accolade Visual Stabilization',
    sections: {
      Added: [
        'Canonical 4-Tier Milestone Accolades Ladder (`accolades-config.ts`, `accolades.types.ts`): Expanded the single curation accolade into a four-tier progressive compendium ladder evaluated deterministically against `completedBooksCount`: Bibliophile Novice (6 volumes, Bronze), Canonical Scholar (12 volumes, Silver), Master of the Canon (24 volumes, Gold), and The Laureate\'s Crown (52 volumes, Masterwork).',
        'Dynamic Milestone Ladder Presentation (`AccountHabitsCard.tsx`): Added an interactive 4-card milestone track to the Reading Challenge dashboard strip displaying tier badges, Latin mottos, pace indicators, and real-time status badges (Attained with checkmark, In Sight, or locked with volume targets).',
        'Architecture Decision Record (`ADR-032`): Formally ratified the canonical 4-tier challenge ladder, anti-tamper progression, and vector stroke stabilization in `docs/DECISIONS.md`.',
      ],
      Security: [
        'Supabase Function Search Path & RPC Privileges Hardening (`supabase/schema.sql`, `README.md`): Enforced immutable `SET search_path = \'\'` on `handle_new_user()` and `delete_current_user()` to eliminate search-path injection vulnerabilities. Revoked `EXECUTE` on `handle_new_user()` across all public and authenticated roles, and restricted `delete_current_user()` to authenticated sessions with active `auth.uid()` null guards.',
      ],
      Refactored: [
        'Anti-Tamper Challenge Tracking (`AccountHabitsCard.tsx`): Retired the arbitrary goal edit modal, input stepper, and "Edit Goal" button to prevent gamification exploits (e.g. setting goal = 1 to trivially trigger Masterwork accolades), calibrating progress bars directly to the active milestone target.',
        'Accolade Symbol Vector Stroke Stabilization (`ExLibrisBookplate.tsx`): Eliminated stroke thickness throbbing on earned bookplate hover by removing conflicting `group-hover:scale-105` transforms, promoting SVG icons to dedicated GPU compositor layers via `[transform:translateZ(0)]`, `[backface-visibility:hidden]`, and `[shape-rendering:geometricPrecision]`, and isolating specular sheen gradients to `z-0` behind foreground content `relative z-10`.',
      ],
    },
  },
  {
    version: '2.2.0',
    date: '2026-09-07',
    title: 'Global Encapsulation, Polymorphic Strategy Dispatching & Subsystem Architecture',
    sections: {
      Added: [
        'Single-Responsibility Notebook Quote Presenter (`NotebookQuoteCard.tsx`): Extracted full quote card presentation, inline color popover, citation copy feedback, and draft reflection editing with render-time state adjustment out of `NotebookView.tsx`, reducing file length by 302 lines with co-located unit test coverage (`NotebookQuoteCard.test.tsx`).',
        'Unified Delete Annotation Modal (`DeleteAnnotationModal.tsx`): Replaced triplicated delete confirmation modals across `ReaderAnnotationsDrawer`, `NotebookView`, and `read/[id]/page.tsx` with a shared dialog composing `@/components/ui/Modal` and `QuoteDeletePreview`.',
        'Notable Passages Book Spread Component (`NotablePassagesSpread.tsx`): Extracted dual-face quote spread out of `BookPreviewModal.tsx`, reducing modal length by 104 lines while ensuring 100% layout and quote stack parity across stationary base and 3D flipping leaf.',
        'Computational Reader Annotation Partitioning Engine (`reader-annotator.ts`): Extracted pure computational string search and collision-free interval partition algorithm out of `ReaderSurface.tsx` into `computeAnnotationSpans()`, fully covered by unit tests (`reader-annotator.test.ts`).',
        'Architecture Decision Record (`ADR-031`): Formally ratified global encapsulation, polymorphic strategy dispatching, and layout DRY refactoring in `docs/DECISIONS.md`.',
      ],
      Refactored: [
        'Polymorphic Outbox Dispatcher in Annotation Store (`useAnnotationStore.ts`): Replaced procedural switch ladder in `flushOutbox` with declarative `ANNOTATION_OUTBOX_DISPATCHERS` strategy map matching the pattern in `useBookshelfStore.ts`.',
        'Declarative Reader Theme Cycling & Tokens (`reader-themes.ts`): Implemented `NEXT_READER_THEME` transition cycle map and added `speechHighlight` token to `ReaderThemeConfig`, eliminating repeated ternary cascades across desktop/mobile headers and `ReaderSurface.tsx`.',
        'Unified Action Matrices in Reader Header (`ReaderHeader.tsx`): Consolidated desktop and mobile navigation buttons into declarative `ReaderHeaderToolAction[]` configuration, eliminating ~150 lines of duplicate JSX while preserving all accessibility roles and test attributes.',
        'Facade Prop in Reader Speech Bar (`ReaderSpeechBar.tsx`): Added `speech?: UseReaderSpeechReturn` facade prop, reducing 16 individual prop bindings down to a single prop in `read/[id]/page.tsx` with backward-compatible unit test support.',
        'Navigation & Hydration Encapsulation (`useReaderSession.ts`): Integrated `jumpTo(chapterIndex, page)` and internalized hydration detection with `useHasMounted()`, simplifying search jump handlers in reader view.',
        'Polymorphic Dialog Composition (`Modal.tsx`, `GutenbergInfoModal.tsx`, `BookshelfManageModals.tsx`): Standardized `GutenbergInfoModal` and all 4 bookshelf management dialogs to compose UI primitive `@/components/ui/Modal`.',
        'Account Page Spatial Rhythm & Contrast Harmonization (`AccountSecuritySection.tsx`, `page.tsx`): Enhanced vertical separation between Security & Password, Account Session, and Danger Zone cards with comfortable gap spacing and high-contrast solid borders across Sepia and Dark modes.',
      ],
    },
  },
  {
    version: '2.1.0',
    date: '2026-09-07',
    title: 'Deterministic Literary Accolades & Tactile Ex-Libris Bookplates (Milestone 4, Point 1)',
    sections: {
      Added: [
        'Deterministic Literary Accolades Engine (`accolades-engine.ts`, `accolades-config.ts`): Pure evaluation algorithms calculating literary honors across 5 categories (Streaks, Immersion, Exploration, Scholarship, Curation) and 4 tiers (Parchment Bronze, Specular Silver, Gilded Gold, Obsidian Masterwork) with authentic Latin mottos.',
        'Historical Era Detection & Classical Antiquity Exploration (`accolades-engine.ts`): Mathematical mapper evaluating author birth/death years and Gutenberg subjects to classify works into Antiquity, Middle Ages, Renaissance, Enlightenment, Victorian, and Early 20th Century eras.',
        'Local-First Accolades Store with Cloud Sync (`useAccoladesStore.ts`): Zustand persistent store managing unlocked accolades, celebration queues, personal showcase pinning (max 3 bookplates), and bi-directional Supabase synchronization merging records idempotently into `public.user_accolades`.',
        'Tactile Ex-Libris Bookplate Cards (`ExLibrisBookplate.tsx`): Classical woodcut-bordered bookplates with desktop 3D perspective tilt and specular sheen gradient tracking mouse position, and mobile spring physics tap interactions.',
        'Wax-Seal Accolade Celebration Modal (`AccoladeCelebrationModal.tsx`): Accessible celebratory modal dialog displaying bestowed bookplates with animated wax-seal stamps, classical typography, escape key dismissal, and mobile haptic vibration feedback (`navigator.vibrate`).',
        'Account Accolades Compendium & Showcase Card (`AccountAccoladesCard.tsx`): Interactive Account dashboard card featuring a 3-plate personal showcase, category filter tabs, live unlocked counter, and compendium grid.',
        'Idempotent Database Schema & RLS Co-Evolution (`supabase/schema.sql`, `database.types.ts`): Provisioned `public.user_accolades` table with unique constraint on `(user_id, accolade_id)` and granular authenticated user isolation policies (`auth.uid() = user_id`).',
        'Architecture Decision Record (`ADR-030`): Formally ratified deterministic literary accolades, tactile ex-libris bookplates, and showcase architecture in `docs/DECISIONS.md`.',
      ],
    },
  },
  {
    version: '2.0.0',
    date: '2026-09-07',
    title: 'Reading Habit Telemetry, Annual Challenges & Reading Analytics (Milestone 3 Completion)',
    sections: {
      Added: [
        'Reading Streaks & Habit Telemetry Engine (`reading-analytics.ts`, `useHabitsStore.ts`): Pure mathematical consecutive streak calculations with 1-day grace period, longest streak tracking, 7-day visual week activity indicators, and total literary immersion duration tracking.',
        'Dual Immersion Telemetry & Background Audio Narration (`useReadingTimer.ts`, `useHabitsStore.ts`): Disentangled literary immersion into reading time (`totalReadingSeconds`) and listening time (`totalListeningSeconds`). Added background tab and idle bypass exception for active Text-to-Speech narration (`isPlayingTTS`), preserving immersion seconds when listening with the browser in the background.',
        '5-Minute Active Streak Threshold Standard (`useHabitsStore.ts`, `AccountHabitsCard.tsx`): Elevated daily streak qualification from 1 second to 5 minutes (`300s`) of combined active immersion, eliminating false streaks from accidental page opens and providing dynamic progress prompts (`Xm / 5m logged today`).',
        'Annual Reading Challenge & Progress Tracking (`AccountHabitsCard.tsx`, `reading-analytics.ts`): Interactive annual volume challenge with customizable goal targets, real-time pace indicators (on pace, ahead, behind), and smooth progress bar updates.',
        'Idle-Aware Reading Session Telemetry (`useReadingTimer.ts`): Unobtrusive reading session timer in `/read/[id]` with a 2-minute inactivity guard, pausing on reader idle and flushing on page visibility transitions (`visibilitychange`).',
        'Multi-Device Cloud Habit Sync & LWW Reconciliation (`sync-utils.ts`, `providers.tsx`): Synchronizes habit state with Supabase `public.user_reading_habits` using Last-Write-Wins (LWW) conflict resolution via `goalUpdatedAt` timestamps and a 15-second debounced visibilitychange sync trigger.',
        'Idempotent Reading Habits Database Schema (`supabase/schema.sql`, `database.types.ts`): Added `public.user_reading_habits` table with `total_listening_seconds` column, strict Row Level Security (RLS) policies, and automatic trigger execution for new users.',
        'Architecture Decision Record (`ADR-027`): Formally ratified reading habit telemetry, annual goals, and extensible accolade architecture in `docs/DECISIONS.md`.',
        'Architecture Decision Record (`ADR-028`): Formally ratified analytical table of contents deduplication and cross-reference protection invariants in `docs/DECISIONS.md`.',
        'Architecture Decision Record (`ADR-029`): Formally ratified dual immersion telemetry (reading vs. listening) and 5-minute active streak threshold in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Reading Telemetry Background Audio Retention (`useReadingTimer.ts`): Resolved issue where switching tabs during Text-to-Speech playback paused telemetry, ensuring uninterrupted listening time accumulation.',
        'Analytical Table of Contents Deduplication (`segmentation.ts`, `types.ts`): Resolved double-chapter parsing on 19th-century descriptive TOCs (e.g. Austin Bidwell\'s `read/24739`) by recognizing multi-line chapter synopses within the front-matter TOC window (`TOC_SEARCH_WINDOW_BYTES: 45000`) and suppressing them when full-length narrative chapters exist later, while preserving strict immunity for in-body chapter cross-references.',
        'Border Harmonization across Themes (`AccountHabitsCard.tsx`, `AdvancedFilterDrawer.tsx`): Harmonized all fractional border tokens (`border-border/60`, `border-border/50`, `border-primary/20`) to standard `border-border` and canonical surfaces, resolving vanishing border lines in Sepia and Dark Obsidian modes.',
        'Catalog View Mode Toggle Scroll Coordinate (`src/app/page.tsx`): Implemented smooth scroll into view on `#catalog-section` when switching between Cards (`grid`) and Bookshelves (`shelf`) display modes, matching the behavior of catalog pagination.',
        'React Hooks Purity & ESLint 9 Hygiene (`useReadingTimer.ts`, `AccountHabitsCard.tsx`, `useHabitsStore.ts`): Resolved render-time impurity in `useReadingTimer` by initializing interaction refs to 0 and stabilizing effect cleanup, escaped JSX HTML entities in `AccountHabitsCard`, and pruned unused type imports across `views.config.ts` and `ReaderSurface.tsx`.',
      ],
    },
  },
  {
    version: '1.9.9',
    date: '2026-09-06',
    title: 'Enterprise Polymorphism, Encapsulation & Code Redundancy Elimination',
    sections: {
      Added: [
        'Domain Cloud Row Adapters & Normalized Inserts (`book.adapter.ts`): Bidirectional transformation between Supabase PostgreSQL schema rows and GutendexBook domain models (`toGutendexBookFromCloudRow`), with type overloads ensuring compatibility with `RejectExcessProperties` in Supabase inserts (`toCloudBookInsert`).',
        'Declarative View Configuration & Main View Strategy (`views.config.ts`): Unified application views (`NAV_ITEMS`, `NAVBAR_VIEW_CONFIG`) and content metadata (`VIEW_CONTENT_CONFIG`), eliminating 12+ nested ternaries across view headers, search placeholders, and collection empty states.',
        'Canonical Annotation Token Registry (`annotation-tokens.ts`): Centralized single source of truth for annotation colors (`yellow`, `amber`, `mint`, `rose`), surface highlight classes, dot/border styling, and filter badges across Reader Surface, Drawers, Popovers, and Notebooks.',
        'Polymorphic Email Confirmation Presenter (`EmailSentView.tsx`): Extracted repeated authentication email confirmation cards (sign-up, magic link, password reset) into a unified presenter component with full cooldown and resend action bindings.',
        'Cloud Sync Orchestration Engine (`sync-utils.ts`): Isolated parallel store synchronization (`syncAllStoresWithCloud`) coordinating Bookshelf, Annotation, and Reader stores via `Promise.allSettled` on auth transitions and network reconnection.',
        'Shared API Route Utilities & Standalone Domain LRU Cache (`api-utils.ts`, `cache.ts`): Deduplicated client IP resolution (`getClientIp`) and HTTP 429 rate limit responses (`createRateLimitErrorResponse`), and extracted generic `SimpleLRUCache<K, V>` into a standalone module with backward-compatible re-exports.',
        'Reader SSR Hydration & Active Reading Count Hooks (`useReaderStore.ts`): Introduced `useHydratedReader()` to encapsulate reader store SSR hydration, and canonicalized `getActiveReadingCount(state)` as the unified selector across Navbar and Account statistics.',
        'Architecture Decision Record (`ADR-026`): Formally ratified enterprise polymorphism, encapsulation, and code redundancy elimination in `docs/DECISIONS.md`.',
      ],
      Refactored: [
        'Polymorphic Outbox Command Dispatcher (`useBookshelfStore.ts`): Replaced 40-line `if-else` ladder in `flushOutbox` with a polymorphic command dispatcher dictionary `OUTBOX_DISPATCHERS`.',
        'Data-Driven Navigation Architecture (`Navbar.tsx`): Migrated hardcoded static `<button>` elements to declarative `NAV_ITEMS.map(...)` iteration with dynamic active styling, responsive badges, and canonical reading count.',
        'Main View Nested Ternary Elimination (`src/app/page.tsx`): Streamlined `SectionHeader`, `CollectionSearchBar`, and `BookGrid` empty states by querying `VIEW_CONTENT_CONFIG` strategy mappings.',
        'Annotation Palette Deduplication (`ReaderSurface.tsx`, `ReaderAnnotationsDrawer.tsx`, `TextHighlightPopover.tsx`, `NotebookView.tsx`): Replaced 6 duplicate local color dictionaries with derived tokens from `ANNOTATION_COLOR_CONFIG`.',
        'Auth Modal Header & Action Label Declarative Mapping (`AuthModal.tsx`): Replaced view switching ternaries with `AUTH_VIEW_CONFIG` and unified confirmation markup with `<EmailSentView />`.',
        'DOM Blob Download Encapsulation (`utils.ts`, `library-backup.ts`): Deduplicated imperative anchor creation and object URL lifecycle management across JSON and CSV exports via `triggerBlobDownload(blob, filename)`.',
        'API Proxy Rate Limiter Deduplication (`api/books/route.ts`, `api/books/content/route.ts`): Replaced duplicated proxy IP parsing and HTTP 429 response formatting with `api-utils.ts`.',
        'Reading Count Unification (`Navbar.tsx`, `account/page.tsx`): Replaced duplicate manual set aggregations and loops with canonical `useReaderStore(getActiveReadingCount)`.',
      ],
      Fixed: [
        'Reader SSR Hydration Parity (`src/app/read/[id]/page.tsx`): Guarded all 10 reader settings against SSR hydration mismatches through unified `useHydratedReader()` hook.',
      ],
    },
  },
  {
    version: '1.9.8',
    date: '2026-09-06',
    title: 'Completed Reading State Latch, Native Inset Search Architecture & Library Navigation Streamlining',
    sections: {
      Added: [
        'Completed Reading Progress Latch & "Read Again" Flow (`useReaderSession.ts`, `BookmarkCard.tsx`): Guarded 100% completed status and progress coordinates when resuming finished books from bookmarks or the catalog. Added a dedicated "Read Again" button on completed volumes allowing readers to restart from Page 1 without prematurely destroying their ledger completion status.',
        'Classic of the Day Editorial Showcase (`EditorialQuoteSection.tsx`): Dedicated curated literary quote section under the Catalog search bar, featuring deterministic hourly rotation with anti-collision filtering to ensure candidate books never duplicate the active Hero volume.',
        'Native `<input>` Architecture for Catalog Hero Search (`HeroSearch.tsx`): Refactored the Catalog search bar to a native `<input>`-centric structure with inset floating submit and clear buttons, matching `CollectionSearchBar.tsx` and unlocking authentic 150ms outward focus ring bloom and `hover:border-primary/40` state.',
        'Architecture Decision Record (`ADR-025`): Formally ratified the completed reading state latch, "Read Again" flow, native inset search architecture, and library navigation streamlining in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Reading Status Latch in Bookmarks Ledger (`useContinueReadingLedger.ts`): Resolved issue where resuming a completed volume erroneously reset the reading status badge to "In Progress" in the Bookmarks ledger.',
        'Notes & Highlights Modal Content Overflow: Fixed height constraints and scrolling containers to prevent notes and annotation highlights from overflowing modal boundaries on mobile and desktop viewports.',
        'Search Box Focus Harmonization across All Views (`CollectionSearchBar.tsx`, `ReaderSearchDrawer.tsx`, `HeroSearch.tsx`): Harmonized all search boxes across Bookshelf, Favorites, Bookmarks, Reader Search Drawer, and Catalog Hero to use unified `focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary` and `hover:border-primary/40` styling.',
        'Reading Surface Typography Harmonization (`ReaderSurface.tsx`): Removed hardcoded `font-serif` overrides on frontispiece title `<h1>`, author `<p>`, chapter headings `<h2>`, and bilingual comparison lines, allowing the entire reading canvas to dynamically adapt to the reader\'s chosen font family (Serif, Sans, or Mono).',
        'Literary Quote Card Divider Harmonization (`LiteraryQuotes.tsx`): Harmonized the divider line above "Read Full Volume" to use the standard theme-aware `border-border` token, resolving broken styling and ensuring visual consistency with the author divider across Light, Dark, and Sepia modes.',
        'Archival Editions Language Badge Styling (`ReaderLanguageDrawer.tsx`): Replaced unsupported bare `primary/40` and `primary/20` classes with supported numbered tokens (`primary-500/30`, `primary-500/15`), restoring the intended soft translucent badge and subtle border across Light, Dark, and Sepia modes.',
        'Reading Status Selector Button Borders (`ReadingStatusSelector.tsx`): Harmonized the active "Currently Reading" button to `border-primary-500/40` and `bg-primary-500/15` matching its sibling status pills, and reset inactive buttons and clear controls to standard theme-aware `border-border`.',
        'Design Token Opacity Hygiene (`HeroFeaturedBook3D.tsx`, `NotebookView.tsx`, `Navbar.tsx`, `AccountRestoreModal.tsx`): Normalized unsupported bare variable slash-modifiers (`border-border/80`, `border-border/60`, `border-border/50`, `border-border/40`) to canonical `border-border`, eliminating silent CSS drop-outs and ensuring consistent border rendering across themes.',
        'Badge Component Color Palette Alignment (`Badge.tsx`): Updated `primary` and `success` badge variants to use concrete numbered palette tokens (`primary-500/15`, `primary-500/30`, `emerald-500/10`, `emerald-500/30`), restoring soft translucent backgrounds and tinted borders.',
        'Quote Delete Preview Deduplication (`QuoteDeletePreview.tsx`, `ReaderAnnotationsDrawer.tsx`, `src/app/read/[id]/page.tsx`): Extracted identical quote deletion confirmation markup into a reusable, co-located presenter component with full test coverage.',
        'Vitest Test Suite Granularization (`page.test.tsx`, `AccountPreferencesSection.test.tsx`, `useBookshelfStore.test.ts`, `ReaderHeader.test.tsx`, `ReaderSurface.test.tsx`, `ReaderSpeechBar.test.tsx`, `AccountIdentityCard.test.tsx`): Decomposed 7 compound and monolithic test cases into 21 focused, single-responsibility tests, eliminating artificial rerender flips and providing isolated regression tracking across reader navigation, audio synthesis, text selection, and cloud shelf state.',
      ],
      Removed: [
        'Redundant Header Link (`AccountLibraryStats.tsx`): Pruned "Open Bookshelf →" text link from the Library stats card header, consolidating library navigation strictly into the tactile card buttons below.',
      ],
    },
  },
  {
    version: '1.9.7',
    date: '2026-09-05',
    title: 'Gutenberg Heading Semantic Normalization, Phantom Chapter Elimination & Reading Coordinate Harmonization',
    sections: {
      Added: [
        'Semantic Gutenberg Heading Normalization (`segmentation.ts`): Replaced brittle fixed-length string slicing with canonical keyword and numeral extraction (`normalizeHeadingId`), matching single-digit and multi-digit chapter identifiers consistently across front-matter TOCs and body text.',
        'Multi-Pattern TOC Subtitle & Body Subtitle Harvesting (`segmentation.ts`): Added Roman/Arabic numeral TOC extraction (`I. THE HIRED CAR 1`) and standalone body subtitle heuristics for books without front-matter TOCs or completing wrapped entries (`read/31472`), formatting Roman numerals strictly uppercase in reader navigation.',
        'AST-Driven Gutenberg Parser Living Reference (`docs/GUTENBERG_PARSER.md`): Implemented `scripts/generate-parser-docs.js` using Babel AST traversal to compile parser configurations, API contracts, and regex heuristics directly from TypeScript AST, wired into `npm run docs:sync` and Pass 4 of `npm run verify`.',
        'Server-Side Fetch Deduplication & Timeout Hardening (`src/app/read/[id]/layout.tsx`): Wrapped reader layout metadata fetching with React `cache()` and an `AbortSignal.timeout(2500)` guard, collapsing redundant server requests into a single call and preventing slow upstream API queries from blocking page transitions.',
        'Dynamic AST-Driven Architecture Engine (Governance Rule 2): Implemented `scripts/lib/ast-parser.js` using Babel AST traversal, mathematical DFS cycle detection, and automated discovery of all 57 components, 6 stores, and 17 hooks, eliminating static table hardcoding in `docs/ARCHITECTURE.md`.',
        'Architecture Decision Records (`ADR-017` through `ADR-023`): Formally ratified Gutenberg heading normalization, Web Speech narration, Commonplace Notebook, IndexedDB offline engine, Clean Path edge rewrites, API proxy security, and library backup engine in `docs/DECISIONS.md`.',
      ],
      Fixed: [
        'Gutenberg Phantom Chapter Leakage (`segmentation.ts`): Resolved bug where single-digit chapters in front-matter TOC clusters (Chapters 1–9) failed duplicate detection due to trailing space mismatches in naive `slice(0, 10)`, eliminating 9 empty ghost chapters on Jules Verne\'s *A Journey to the Centre of the Earth* (`read/18857`) and similar books.',
        'Reading Coordinates Off-by-One Discrepancy (`BookmarkCard.tsx`): Aligned reading coordinates to display the global book page number (`globalPage`) instead of chapter-local page (`chapterPage`), and eliminated false `chapterIndex + 1` addition so bookmarks and reader footer (`ReaderFooter.tsx`) display identical coordinates.',
        'Session Resume Notice Coordinate Sync (`useReaderSession.ts`): Updated reader resume notice ribbon to display `savedGlobalPage` and correct chapter number upon session restoration, eliminating coordinate divergence between bookmarks, notification ribbons, and reader footers.',
      ],
    },
  },
  {
    version: '1.9.6',
    date: '2026-09-05',
    title: 'Technical SEO Architecture, Dynamic OpenGraph Previews, Windowed Sub-Pagination & Upstream Rate-Shielding',
    sections: {
      Added: [
        'Technical SEO & Crawl Protection (`src/app/robots.ts`): Native Next.js 16 crawl directives disallowing search query parameters (`/*?*search=*`, `/*?*topic=*`, `/*?*languages=*`) and private routes, protecting Project Gutenberg and Gutendex upstream servers from bot query exhaustion.',
        'Curated Masterworks Canonical Sitemap (`src/app/sitemap.ts`): High-performance static XML sitemap indexing core routes and 10 iconic public domain masterworks with zero build-time API timeouts.',
        'Dynamic Social OpenGraph & Twitter Cards (`src/app/read/[id]/layout.tsx`): Server Component layout dynamically resolving book identity and cover artwork with 24-hour Next.js ISR edge caching (`revalidate: 86400`).',
        'Safe Structured Data (JSON-LD): Injected `schema.org/WebSite` (with Sitelinks SearchAction), universal `schema.org/WebApplication` (`isAccessibleForFree: true`), and `schema.org/Book` using native React 19 text nodes with zero `dangerouslySetInnerHTML`.',
        'Windowed Chunk Sub-Pagination & Predictive Prefetching: Viewport-optimized sub-pagination (8 books/page mobile, 16 desktop) with predictive background prefetching triggered on Sub-page 3 for instant 0ms transitions.',
        'Privacy-First Web Telemetry: Integrated `@vercel/analytics` and `@vercel/speed-insights` for anonymous aggregate performance telemetry with zero tracking cookies or personal data collection.',
        'Open Design & AI Co-Engineering Attributions: Added compliant footer credits for Booksaw Bookstore UI template (CC BY 4.0) and Google Antigravity.',
        'Architecture Decision Records (`ADR-015`, `ADR-016`): Formally ratified privacy telemetry and technical SEO rate-shielding in `docs/DECISIONS.md`.',
        'Co-Located Test Suite Hardening: Added co-located unit and integration tests for all layouts, sitemaps, and robots (`robots.test.ts`, `sitemap.test.ts`, `read/[id]/layout.test.tsx`, `privacy/layout.test.tsx`, `account/layout.test.tsx`, `layout.test.tsx`), reaching 125 suites and 957 verified tests.',
      ],
      Fixed: [
        'Keystroke Query Flooding: Replaced 300ms keystroke debouncing on catalog search with explicit form submission and a 2-character minimum guardrail, eliminating redundant API load.',
        'Mobile Prefetch Timing Gaps: Widened prefetch buffer on mobile to initiate on Sub-page 3, providing 15-25s lead time before batch boundaries.',
      ],
    },
  },
  {
    version: '1.9.5',
    date: '2026-09-04',
    title: 'Multi-Device Deletion Tombstones, Cloud Reading Progress Synchronization & Persistent Worker Architecture',
    sections: {
      Added: [
        'Multi-Device Deletion Tombstones (`useBookshelfStore.ts`): Integrated `deletedBookIds` tombstone tracking to prevent deleted bookshelf volumes from being resurrected as ghost items during cross-device Supabase cloud reconciliation.',
        'Cross-Device Cloud Reading Progress Sync (`useReaderStore.ts`, `useReaderSession.ts`): 2000ms debounced upsert to Supabase `public.reading_progress` table with automatic reading coordinate restoration when resuming sessions on new devices, strictly gated for authenticated accounts with 0ms/zero-network guest mode.',
        'Persistent Gutenberg Parser Worker (`useGutenbergParserWorker.ts`): Maintained a single long-lived Web Worker instance across typography, font scaling, and line spacing adjustments, eliminating worker churn and UI thread freezes with non-blocking async fallback.',
        'Selection-Safe Touch Gestures (`useReaderGestures.ts`): Suppressed horizontal swipe navigation when active DOM text selection exists or touch starts inside an active modal/popover, preventing accidental page turns during passage highlighting.',
        'Content Fetch Timeout & Failover (`useBookContent.ts`): Added an 8000ms client-side `AbortSignal.timeout` to gracefully trigger Gutenberg mirror failover during slow or stalled upstream connections.',
        'Architecture Decision Record (`ADR-014`): Formally ratified Deletion Tombstones, Cloud Reading Progress Synchronization & Persistent Worker Architecture in `docs/DECISIONS.md`.',
        'Co-Located Test Suite Hardening: Expanded unit and integration test coverage across all 120 test suites and 906 tests, maintaining 100% pass rate and 92.14% line coverage.',
      ],
      Fixed: [
        'Ghost Volume Resurrection: Resolved issue where deleting a book on one client could be overwritten and resurrected upon syncing with cloud storage.',
        'Swipe Gesture Collisions with Text Selection: Resolved conflicts where attempting to drag selection handles on mobile readers triggered page flips.',
        'Knip Dead Code Hygiene: Cleaned up unused exports across presentation and mock layers, ensuring full Pass 6 compliance with zero errors.',
      ],
    },
  },
  {
    version: '1.9.4',
    date: '2026-09-04',
    title: 'Bookmarks & Continue Reading Ledger, Unified SectionHeader Component & Hardened Pre-Commit Hook',
    sections: {
      Added: [
        'Bookmarks & Continue Reading Ledger (`/?view=bookmarks`): Dedicated reading ledger with tactile bookmark cards, bookmark ribbon accents, live progress percentages, last-read coordinates, status filter tabs (All, In Progress, Completed, On Hold), real-time search (`CollectionSearchBar`), "Clear Bookmarks" accessible confirmation modal, and 1-click chapter resume.',
        'Authentic Reading Telemetry & Unopened Volume Exclusion: Refined `useContinueReadingLedger` to strictly enroll books with active reading coordinates (`readingPositions`) or progress (`readingProgress > 0`), eliminating contradictory "Never opened" cards on bookmarks and decoupling ledger resets from user curation.',
        'Two-Way Metadata Synchronization & Warm Reader Handoff: Active query hydration in `useContinueReadingLedger` resolves missing book metadata via TanStack Query without displaying generic Gutenberg fallbacks; `/read/[id]` immediately persists resolved book identity to `recentBooks` on load and primes reader state upon resume.',
        'DRY Parser & Adapter Normalization: Unified author reversed-name parsing, lifespan stripping (`formatAuthorNames`), title prefix cleaning (`cleanBookTitle`), and relative time calculation (`formatRelativeTime`) into canonical `@/lib/utils` and `book.adapter.ts`.',
        'Unified SectionHeader & Editorial Typography Harmonization (`SectionHeader.tsx`): Reusable `<SectionHeader>` and `<SectionTitle>` component standardizing subtle decorative flank border lines (`h-[1px] w-12 bg-border`), refined typography scale (`text-3xl sm:text-4xl`), and action slots across Catalog, Bookshelf, Favorites, Bookmarks, and Literary Notebook views.',
        'Tactile Booksaw Page-Turn Transitions: Integrated hardware-accelerated `animate-page-turn` transitions on view transitions and filter tab switching in the Bookmarks ledger.',
        'Canonical Domain Book Entity & Adapter (`toCanonicalBook`): Provider-agnostic Book and ActiveReadingVolume domain entities in `src/types/book.types.ts` and `src/lib/adapters/book.adapter.ts` for clean architectural decoupling.',
        'Headless Reading Ledger Hook (`useContinueReadingLedger.ts`): Aggregates reading progress, bookmarks, and statuses across stores with client-side multi-field search filtering, status filtering, and recency sorting.',
        'Navigation & Route Integration: Added Bookmarks tab to Navbar with BookMarked icon, active styling in `library-tokens.ts`, and BOOKMARKS route target in `routes.ts`.',
        'Co-Located Test Suite Expansion: Added new test suites (120 suites / 896 tests total) with 100% pass rate and >= 92% coverage.',
      ],
      Fixed: [
        'Pre-Commit Hook Hardening (`.husky/pre-commit`): Eliminated child git process lock collisions on Windows NTFS by running the 7-Gateway Quality Engine via pure Node.js.',
        'Generic Gutenberg Fallbacks (e.g. Volume #55179): Resolved placeholder title and author display by dynamically querying Gutendex and persisting metadata across client reading sessions.',
        'Un-Opened Books Appearing on Bookmarks: Fixed ledger volume calculation so unread bookshelf books never pollute the continue reading flow with "Never opened" tags.',
      ],
    },
  },
  {
    version: '1.9.3',
    date: '2026-09-04',
    title: 'Personal Curation (Ratings & Statuses), Mobile Action Sheet & Live Static Analysis Telemetry',
    sections: {
      Added: [
        'Personal 1-5 Star Book Ratings (`StarRating.tsx`): Tactile star rating widget with hover preview, clear toggle, and zero layout shift.',
        'Reading Status Management (`ReadingStatusSelector.tsx`): 3-tier reading status selector (Want to Read, Currently Reading, Finished) with active visual states.',
        'Viewport-Level Mobile Modal (`BookshelfMobileModal.tsx`): Touch-optimized action sheet for mobile and vertical displays (< 1024px) enabling full rating and shelf curation on Favorites and Bookshelf.',
        'Live Static Analysis Telemetry (`scripts/generate-quality-report.js`): Automated execution and telemetry recording of ESLint 9 and Knip dead code audits directly in `QUALITY_AUDIT_REPORT.md` and `quality-audit-results.json`.',
        'Co-Located Test Suite Expansion: Expanded unit test coverage across 112 suites and 819 tests, achieving 92.05% line coverage.',
      ],
      Fixed: [
        'Knip Duplicate Export Resolution (`BookshelfMobileModal.tsx`): Removed redundant alias exports (`BookMobileModal`), ensuring clean Pass 6 audit compliance with 0 errors.',
        'Outside-Click Dismissal & Event Isolation (`BookPreviewModal.tsx`): Enabled whitespace dismissal while strictly isolating interactive curation controls.',
      ],
    },
  },
  {
    version: '1.9.2',
    date: '2026-09-04',
    title: 'Library Portability Engine, JSON Backup/Restore, CSV Catalog Export & Pre-Commit Sync',
    sections: {
      Added: [
        'Pure Domain Library Portability Engine (`src/lib/library-backup.ts`): Single-click portable JSON backup and RFC 4180 compliant CSV spreadsheet catalog export capturing volumes, shelves, bookmarks, and literary annotations.',
        'Defensive Backup Schema Validation (`validateLibraryBackup`): Strict JSON structure, application name, and array integrity checks preventing corrupted or malformed payload injection.',
        'Dual-Strategy Library Restore (`restoreLibraryBackup`): Non-destructive "Merge with Existing Library" preserving current collections and "Replace Entire Library" for clean snapshot restores, with automatic cloud sync for authenticated readers.',
        'Account Portability & Backup Interface (`AccountPreferencesSection.tsx`, `AccountRestoreModal.tsx`): Dedicated dashboard controls for JSON/CSV exports and accessible restore modal with live preview badges and destructive action safeguards.',
        'Co-Located Test Suite Expansion: Added unit test coverage across `library-backup.test.ts` and `AccountRestoreModal.test.tsx`, reaching 110 suites and 784 verified tests.',
      ],
      Fixed: [
        'Pre-Commit Auto-Staging (`.husky/pre-commit`): Included `README.md` and `ROADMAP.md` in automated staging list, guaranteeing 0% unstaged drift after quality engine passes.',
      ],
    },
  },
  {
    version: '1.9.1',
    date: '2026-09-04',
    title: 'Centralized Library Design Tokens, Reader Dynamic Language Indicators & Account Border Polish',
    sections: {
      Added: [
        'Centralized Library Design Tokens (`src/config/library-tokens.ts`): Single source of truth for library category colorways (`LIBRARY_THEMES`), synchronizing active borders, focus rings, and filled SVG icons across navbar tabs and account metric cards.',
        'Reader Language Editions & Translation Indicators (`src/components/reader/ReaderHeader.tsx`, `read/[id]/page.tsx`): Header translation trigger displays active book language code and available historical editions badge.',
        'Co-Located Test Suite Expansion: Added unit tests for library tokens and expanded test coverage across `AccountLibraryStats.test.tsx` and `ReaderHeader.test.tsx`, achieving 108 suites and 760 passing tests.',
      ],
      Fixed: [
        'Account Library Statistics Hover Border Contrast (`src/components/account/AccountLibraryStats.tsx`): Resolved Tailwind v3 CSS variable opacity stripping on custom properties (`hover:border-primary/50` -> `hover:border-primary`, `hover:border-destructive`), guaranteeing distinct, visible 1px card borders on hover and keyboard focus across Light, Dark, and Sepia themes.',
      ],
    },
  },
  {
    version: '1.9.0',
    date: '2026-09-03',
    title: 'Literary Notebook, Text Highlighting & Annotations Engine, and PWA Standalone Mode',
    sections: {
      Added: [
        'Progressive Web App (PWA) Standalone Mode (`src/app/manifest.ts`, `src/app/layout.tsx`, `public/icons/`): Configured Next.js 16 web app manifest, mobile viewport, apple-touch-icon, and a suite of maskable/standard icons for home screen installation.',
        'Native Service Worker Offline App Shell (`public/sw.js`, `ServiceWorkerRegister.tsx`): Built App Shell caching and offline navigation fallback enabling unabridged reading of saved IndexedDB books in airplane mode.',
        'Text Highlighting & Annotations Engine (`public.user_annotations`, `src/stores/useAnnotationStore.ts`): Built local-first persistence with Supabase PostgreSQL cloud sync, Row-Level Security, offline mutation outbox, and automatic guest-to-cloud merge upon login.',
        'Cloud Sync Deletion Tombstones & Quota Safety (`useAnnotationStore.ts`): Implemented persistent deletion tombstones eliminating cross-device zombie note resurrection, and store-level character clamping protecting localStorage quotas.',
        'Contextual Text Highlight Popover (`src/components/reader/TextHighlightPopover.tsx`, `ReaderSurface.tsx`): Real-time text selection popover supporting 4 pastel highlight colors (Yellow, Amber, Mint, Rose), coarse-pointer context menu clearance, touchstart dismissal, and inline reflection editor.',
        'Single Note/Quote Deletion Confirmation Modals (`NotebookView.tsx`, `ReaderAnnotationsDrawer.tsx`, `read/[id]/page.tsx`): Guarded against accidental loss of quotes and marginalia reflections with accessible confirmation modals featuring formatted quote excerpt previews.',
        'Highlight-Specific Selection Styling (`globals.css`, `ReaderSurface.tsx`): Color-matched `::selection` styling for Canary Yellow, Vintage Amber, Calm Mint, and Soft Rose across Light, Dark, and Sepia themes, eliminating default browser/theme selection background clashing.',
        'Bilingual Mode Annotation Integration (`ReaderSurface.tsx`): Enabled full highlight rendering and marginalia interaction inside Bilingual Parallel reading mode segments.',
        'Slide-Out Annotations Drawer (`src/components/reader/ReaderAnnotationsDrawer.tsx`): Focus reader drawer with full-text search across quotes and personal notes, 5 color filter tabs, chronological section/page coordinates, and direct 1-click chapter jumps.',
        'Literary Notebook Commonplace View (`src/components/presentation/NotebookView.tsx`, `Navbar.tsx`): Dedicated 4th navigation tab (`/?view=notebook`) displaying preserved passages, searchable across text, notes, and authors, with By-Book vs Chronological grouping, academic citation generation, and deep-linking to reader.',
        'Account Page Reading Journal Metric (`AccountLibraryStats.tsx`, `account/page.tsx`): Added a 4th metric card for "Notes & Quotes" in a responsive 2x2 grid with live reflection counts and direct deep-linking to the Commonplace Notebook.',
        'Horizontal Mouse Wheel Scroll Translation (`ReaderAnnotationsDrawer.tsx`, `NotebookView.tsx`): Translates standard vertical mouse wheel scroll (`deltaY`) into horizontal displacement across color filter tags without jumping the background drawer or page.',
        'Refined Clear & Delete Confirmation Modals (`NotebookView.tsx`, `app/page.tsx`, `ReaderAnnotationsDrawer.tsx`): Consistent `maxWidth="md"`, `p-6 space-y-5` padding, and warning iconography across all collection wipe and item deletion dialogs.',
      ],
      Changed: [
        'Web Worker Async Unblocking & Stale-Data Hash Guard (`useGutenbergParserWorker.ts`): Eliminated main-thread CPU freeze by calculating synchronously only in fallback environments, and attached content hashes to isolate book switches and prevent stale TOC cross-talk.',
        'Chapter-Scoped Annotation Anchoring (`app/read/[id]/page.tsx`): Scoped annotations to the active chapter to prevent duplicate text from falsely highlighting across different chapters.',
        'Booksaw Editorial Header Alignment (`src/components/presentation/NotebookView.tsx`): Aligned section eyebrow typography (`text-[11px] font-mono tracking-widest uppercase font-semibold`) and tactile page-turn animation to match Bookshelf and Favorites.',
        'Minimalist Navbar Notebook Tab (`src/components/presentation/Navbar.tsx`): Streamlined notebook navbar button by removing numeric counter badge and using dynamic amber fill state matching Bookshelf and Favorites icons.',
        'Co-Located Test Suite Expansion: Expanded unit and integration test coverage across all 106 test suites and 720 tests with 91.92% line coverage.',
      ],
    },
  },
  {
    version: '1.8.0',
    date: '2026-09-03',
    title: 'Architectural Decoupling, Headless Hooks, Bidirectional Cloud Sync & Storage Engine',
    sections: {
      Added: [
        'Cryptographic Password Domain Engine (`src/lib/password.ts`, `PasswordStrengthMeter.tsx`): Extracted pure domain password generation (`generateStrongPassword`) and 3-tier entropy scoring (`evaluatePasswordStrength`) paired with a reusable 3-segment progress indicator across Sign Up and Account Security.',
        'Web Worker Main-Thread Offloading (`src/workers/gutenberg.worker.ts`, `src/hooks/reader/useGutenbergParserWorker.ts`): Offloaded CPU-heavy chapter segmentation regex splitting and pagination spread calculations to a background Web Worker with automatic synchronous fallback.',
        'Storage Quotas & LRU Emergency Eviction (`src/lib/offline-storage.ts`, `src/hooks/useOfflineBooks.ts`): Integrated `navigator.storage.estimate()` monitoring, automatic oldest-volume LRU eviction, and `QuotaExceededError` write recovery in IndexedDB.',
        'Offline Mutation Outbox & Auto-Reconnection (`src/stores/useBookshelfStore.ts`, `src/app/providers.tsx`): Built persistent offline outbox queue ensuring offline shelf deletions and favorite toggles are retained and atomically dispatched upon online network restoration.',
        'Hardware Tiering & 2D Reduced-Motion Hero Presentation (`src/components/presentation/HeroFeaturedBook3D.tsx`): Automatic detection of low-tier hardware and user reduced-motion preferences via `usePerformanceTier` to present an accessible, static 2D hero card.',
        'Headless Cursor Tooltip Hook & Zero-Clipping Portal Primitive (`src/hooks/useCursorTooltip.ts`, `src/components/ui/CursorTooltip.tsx`): Encapsulated mouse coordinate tracking and hover timers into a headless hook with a body-portaled tooltip, removing duplicate handlers from `BookCard` and `BookshelfSpine`.',
        'Decoupled 3D Open-Book Kinematics & Presentation Rig (`src/hooks/useBookPassageShuffle.ts`, `src/components/presentation/HeroFeaturedBook3D.tsx`): Decoupled the standing 3D book rig, turning leaf physics, and passage shuffle engine from search state, reducing `HeroSearch.tsx` by 240+ lines and simplifying `BookPreviewModal.tsx`.',
        'Modular Reader Header & Archival Info Modal (`src/components/reader/GutenbergInfoModal.tsx`, `src/components/reader/ReaderSubHeaderRibbon.tsx`): Decomposed the monolithic reader header by extracting the Project Gutenberg archival metadata modal and the dual-state sub-header ribbon from `ReaderHeader.tsx`.',
        'Headless Reader Session Hook (`src/hooks/reader/useReaderSession.ts`): Decoupled reader pagination, chapter transitions, exact page bookmarking auto-resume, progress persistence, and bidirectional page turning from `src/app/read/[id]/page.tsx`.',
        'Bidirectional Bookshelf & Favorites Cloud Synchronization (`src/stores/useBookshelfStore.ts`, `src/components/auth/AuthModal.tsx`): Upgraded `syncWithCloud` to perform automatic two-way synchronization: on login or app launch, any volumes saved locally in browser storage that are missing from Supabase are automatically upserted to `bookshelf_items` and `user_favorites`, ensuring 100% library parity across mobile and desktop devices.',
        'Cross-Device Favorites Cloud Sync (`src/stores/useBookshelfStore.ts`, `user_favorites` table): Implemented cloud synchronization of user-liked books and favorites via Supabase PostgreSQL with RLS, merging local guest favorites upon login, and auto-purging on account deletion.',
        'Native IndexedDB Offline Book Storage Engine (`src/lib/offline-storage.ts`, `src/hooks/useOfflineBooks.ts`, `src/hooks/queries/useBookContent.ts`): Zero-dependency browser IndexedDB storage engine (`BookariumOfflineDB`) bypassing the 5MB `localStorage` limit to store full classic texts offline with instant cache-hit reading.',
        'Interactive Shelf Offline Lifecycle & Confirmation Modal (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfManageModals.tsx`): "Download Shelf Offline" with live `Saving X/Y` progress indicator, 1.5s completion flash, seamless transition to "Clear Offline Shelf", and accessible confirmation modal dialog.',
        'Canonical Project Gutenberg Format Fallback Engine (`src/lib/utils.ts`, `src/components/presentation/DownloadDrawer.tsx`): Automatic generation of official Project Gutenberg permanent URLs for EPUB, Kindle, Clean Plain Text, and Web HTML, guaranteeing active download buttons across all books on the Bookshelf, in Favorites, and in the Catalog.',
        'Bookshelf Cursor-Following Portal Tooltips (`src/components/presentation/bookshelf/BookshelfSpine.tsx`): Zero-clipping cursor-tracking tooltips portaled to `document.body` across all 5 spine hover preview actions matching `BookCard`.',
        'Bookshelf Deduplication & Database Unique Constraints Guardrails (`supabase/schema.sql`, `src/stores/useBookshelfStore.ts`): Enforced `unique_user_default_bookshelf` and `unique_user_shelf_name` unique constraints in PostgreSQL, `ON CONFLICT DO NOTHING` on auto-provisioning triggers, and client-side deduplication.',
        'Responsive Header Ergonomics & GitHub Repository Integration (`src/components/presentation/Navbar.tsx`, `src/components/presentation/Footer.tsx`): Direct repository links across header and footer, brand anti-truncation protection (`shrink-0`, `whitespace-nowrap`), space-aware responsive GitHub button disclosure (`min-[440px]:inline-flex`), synchronized tablet/desktop text expansion at `md:`, anti-jitter `border-b-2 border-transparent` tabs, and desktop hover tooltips.',
        'SPDX Standard MIT License Provisioning (`LICENSE`, `package.json`): Installed official MIT License text with copyright attribution and package manifest metadata for automated GitHub `licensee` badge detection.',
        'Archival Language Editions & Translation Hub (`src/components/reader/ReaderLanguageDrawer.tsx`, `src/hooks/queries/useBookTranslations.ts`): Language Editions hub supporting authentic Project Gutenberg international translations, FRBR work mapping, and native browser translation guidance.',
        'Co-Located Test Suite Expansion: Expanded unit and integration test coverage across all 100 test suites and 646 tests with 91.7% line coverage.',
      ],
      Changed: [
        'Bookshelf "All Saved for Offline" Status Notice (`src/components/presentation/BookshelfRack.tsx`): Converted from an interactive button to an accessible, non-clickable status notice (`role="status"`, `select-none`, `cursor-default`) positioned cleanly alongside the actionable "Clear Offline Shelf" button.',
        'Single Responsibility Refactor: Decomposed `ReaderHeader.tsx`, `HeroSearch.tsx`, `BookshelfRack.tsx`, and `app/read/[id]/page.tsx` into focused presentation components and headless custom hooks.',
        'Auth Return Contract: `signInWithPassword` in `useAuthStore.ts` returns the authenticated user object directly to eliminate React component closure lag during authentication.',
      ],
      Fixed: [
        'Fixed cross-device bookshelf count disparity by auto-upserting unsynced local volumes into Supabase upon cloud synchronization.',
        'Fixed stale auth user closure in `AuthModal.tsx` on sign-in and sign-up.',
        'Eliminated clipping and z-index overlap in book card and spine hover action tooltips via React DOM portal.',
      ],
    },
  },
  {
    version: '1.7.0',
    date: '2026-09-02',
    title: 'Enterprise Security Hardening, Next.js 16 Proxy Migration & Performance Optimization',
    sections: {
      Added: [
        'Zero-Dependency Sliding-Window Rate Limiter (`src/lib/rate-limiter.ts`): In-memory sliding window rate limiter protecting upstream Project Gutenberg APIs (60 req/min for search, 30 req/min for full-text) with standard `X-RateLimit-*` and `Retry-After` headers and automatic 30s garbage collection.',
        'Next.js 16 Edge Proxy Migration (`src/proxy.ts`, `src/proxy.test.ts`): Upgraded from deprecated `middleware.ts` to native Next.js 16 Edge `proxy.ts` convention with 100% co-located unit tests.',
        'Enterprise HTTP Security Headers (`next.config.ts`): Enforces HSTS (`max-age=63072000; includeSubDomains; preload`), Clickjacking protection (`X-Frame-Options: SAMEORIGIN`), MIME-sniffing defense (`X-Content-Type-Options: nosniff`), Referrer-Policy, and Permissions-Policy.',
        'SSRF & Path Traversal Immunity (`/api/books/content`): Upstream URL whitelisting (`isSafeUpstreamUrl`) restricting fetches strictly to official Project Gutenberg domains, strict numeric ID regex verification (`^\\d{1,8}$`), and manual redirect handling.',
        'Open Redirect Sanitization (`/auth/callback`): Added `sanitizeRedirectPath` to secure OAuth and magic-link redirect paths against off-site phishing vectors.',
        'ReDoS Defense & LRU Pagination Cache (`src/lib/gutenberg-parser.ts`): Non-backtracking regular expressions (`[^\\n]{0,80}`), bounded 120,000-character sampling windows, and a 500-entry LRU pagination cache for instant virtual page turns.',
        'Datacenter Proximity & Payload Compression (`vercel.json`): Pinned serverless execution to `iad1` (Washington D.C. / US-East) adjacent to Gutenberg/Gutendex nodes with `gzip, deflate, br` payload compression and HTTP Keep-Alive.',
        'Single-Source Route Registry (`src/config/routes.ts`): Type-safe centralized registry providing static paths (`ROUTES.HOME`, `ROUTES.ACCOUNT`, `ROUTES.CONFIRM_DELETION`, `ROUTES.BOOKSHELF`, `ROUTES.LIKES`) and dynamic builders (`ROUTES.READ(id)`, `ROUTES.VIEW(view)`).',
        'Site Branding & Storage Registry (`src/config/site-config.ts`): Consolidated canonical project links (`SITE_CONFIG`), upstream Gutenberg mirrors, and persistent storage keys (`STORAGE_KEYS`).',
        'Bookshelf Component Decomposition: Modularized `BookshelfRack.tsx` into single-responsibility sub-components (`BookshelfSpine.tsx`, `BookshelfMobileModal.tsx`, `BookshelfManageModals.tsx`) with 100% co-located tests.',
        'Account Settings Modularization & Route Migration: Migrated `/profile` to `/account` with modular sub-components in `src/components/account/` with 100% co-located tests.',
        'Order-Independent Dynamic Smart Search (`/lib/smart-search.ts`, `CollectionSearchBar.tsx`): Real-time, zero-network-latency client search engine for Bookshelf and Favorites supporting order-independent multi-token matching, diacritic insensitivity, instant clear button, and live counter badges.',
        'Unconstrained Viewport Cursor Tooltips (`BookCard.tsx`): Direct DOM body portaling (`createPortal`) of cursor-following tooltips tracking mouse coordinates at `+12px, +14px` across card edges without boundary clipping, dynamically swapping actions.',
        'Dynamic 3D Preview Modal Typography & Overflow Safeguard (`BookPreviewModal.tsx`): Directly composed shared `<BookCard />` on 3D flipper cover with responsive fluid typography, adaptive line-clamping, and scroll containment for long book titles without text truncation.',
        'Dynamic Active Icon Fills & Zero-Shift Header Hydration: Clean dynamic SVG fills for Bookshelf (`fill-primary`) and Favorites (`fill-destructive`) when containing saved items, eliminating text clutter and delivering 100% stable layouts (CLS = 0).',
        'Test Suite Expansion & 100% Quality Gateway: Expanded test suite to 66 suites and 428 focused, single-responsibility tests with 92.15% line coverage.',
      ],
      Changed: [
        'Codebase Orchestration: Reduced `BookshelfRack.tsx` from 861 to 389 lines (-55%) and `src/app/account/page.tsx` from 787 to 328 lines (-58%).',
        'Link & Storage Adoption: Replaced all scattered hardcoded routes and storage key strings across Navbar, Footer, BookCard, Bookshelf, Account, Reader, and Zustand stores with centralized configuration singletons.',
        'Audit Telemetry: Enhanced Pass 6 audit reporting in `scripts/verify-build.js` with detailed ESLint and Knip metrics and added `npm run audit:detailed`.',
      ],
      Fixed: [
        'Eliminated Next.js 16 middleware deprecation warning by migrating to proxy convention.',
        'Eliminated potential ReDoS vulnerabilities and event loop freezing during large text parsing.',
        'Fixed header layout shift and text reflow during client-side hydration.',
      ],
    },
  },
  {
    version: '1.6.0',
    date: '2026-09-01',
    title: 'Dynamic Shelf Capacity, Mobile In-Shelf Modals, Reader Share & Dynamic Viewport Ergonomics',
    sections: {
      Added: [
        'Dynamic Bookshelf Capacity Engine: `ResizeObserver`-driven physical book packing automatically scaling from 6-8 books on mobile up to 18-24 books on wide displays, eliminating empty side gaps.',
        'Mobile Tap-to-Activate In-Shelf Modal: Smooth interactive floating modal rendered directly within the active shelf niche on mobile without premature navigation.',
        'Reader Share Button: Integrated header share action copying volume direct links to clipboard via `navigator.clipboard` with tactile 2-second visual checkmark feedback.',
        'Mobile Dynamic Viewport Engine: Upgraded reader architecture to `h-[100dvh]` and `pb-[env(safe-area-inset-bottom)]`, preventing footers and pagination from being clipped by collapsing mobile browser address bars.',
        'Natural Author Name Formatting: Integrated `formatAuthorNames` for all desktop hover and mobile quick-action modal cards, transforming raw catalog strings into natural reading order.',
        'Profile Library Section Modernization: Renamed statistics to "Shelved Volumes", "Favorite Titles", and "Custom Shelves" with direct interactive routing to bookshelf and favorites views.',
      ],
      Changed: [
        'Bookshelf Alignment: Balanced center alignment across both mobile and desktop viewports (`justify-center px-4 sm:px-8`).',
        'Reader Modal Geometry: Centered Table of Contents (`ReaderTocDrawer`) and Reading Controls (`ReaderControls`) horizontally on mobile screens.',
        'Text Selection Ergonomics: Unlocked natural cursor highlighting and touch selection (`select-text`) for titles, authors, and book content across desktop and mobile.',
      ],
      Fixed: [
        'Fixed empty side gaps on wide screens caused by the legacy hardcoded 8-book shelf capacity limit.',
        'Fixed accidental instant reader navigation on mobile bookshelf spine taps by introducing the quick-action modal.',
        'Eliminated mobile address bar content overlap in paginated reading mode via dynamic viewport units (`dvh`).',
      ],
    },
  },
  {
    version: '1.5.0',
    date: '2026-09-01',
    title: 'Account Security Lifecycle, In-App Password Generator & Email-Verified Deletion',
    sections: {
      Added: [
        'Forgot Password Flow: Direct password reset email request interface within the authentication modal delivering secure one-time reset links via Supabase Auth.',
        'In-App Password Generator: Cryptographic high-entropy 16-character password generator button (`KeyRound`) with dual auto-fill and instant clipboard copy feedback.',
        'Live Password Strength Meter: Color-coded real-time complexity bar (Weak / Moderate / Strong) calculating entropy score across both Sign Up and Profile dashboard.',
        'Dual-Password Confirmation: Dedicated Confirm Password fields in Sign Up registration and Profile password changes with real-time mismatch validation.',
        'Email-Verified Account Deletion: Two-step deletion verification protocol with upfront guidance modal, one-time verification link, and final authorization at the `/auth/confirm-deletion` portal.',
        'Dedicated Deletion Portal (`/auth/confirm-deletion`): Standalone client portal verifying user identity, displaying destructive warnings, and purging cloud bookshelves, profiles, and active sessions.',
        'Accidental Clear Confirmation Modals: Tactile confirmation dialogs preventing accidental clearing of personal bookshelves or liked favorites.',
        'Literary Tagline Refresh: Updated footer literary attribution to "Crafted with care for book lovers everywhere".',
      ],
      Changed: [
        '`useAuthStore` Architecture: Added `resetPasswordForEmail`, `updatePassword`, `requestAccountDeletion`, and `deleteAccount` state handlers with deterministic session termination.',
      ],
      Fixed: [
        'Prevented password mismatch errors during registration and credential updates via simultaneous dual-input auto-fill.',
      ],
    },
  },
  {
    version: '1.4.0',
    date: '2026-09-01',
    title: 'Classic Library Aesthetics, Tactile Hardwood Bookshelves & Cross-Theme Harmonization',
    sections: {
      Added: [
        'Unified Bookcase Architecture: Integrated shelf back-wall alcove and solid hardwood timber rail into a single structural module, guaranteeing zero vertical air gap on desktop and smooth flush touch-scrolling on mobile.',
        'Convex 3D Spine Physics: Created `.book-spine-convex` multi-stop cylindrical specular lighting overlay simulating authentic curved hardcover spines and hinge creases.',
        'Hot-Foil Typography & Seals: Designed `.spine-emboss-gold` and `.spine-emboss-silver` text treatments with gilded headcap rules and embossed author volume stamps.',
        'Curated Library Palettes: Implemented 8 authentic bookbinding colorways (Oxblood Burgundy, Imperial Navy, Emerald Leather, Amber Saddle, Royal Plum, Aged Charcoal, Dark Teal, Espresso).',
        'Theme-Tailored Wood Railings: Added dedicated `.sepia .shelf-wood-ledge` (dark mahogany) and `.dark .shelf-wood-ledge` (charcoal walnut) with top specular bevel lines (`inset 0 1px 0`).',
        'Ambient Alcove Lighting: Added `.shelf-ambient-niche` soft radial spotlight vignette behind books across Light, Sepia, and Dark themes.',
        'Semantic Border Parity: Bound shelf container borders to 100% opacity theme tokens (`--border: #462e22` for Sepia, `#292524` for Dark) matching Profile page cards.',
      ],
      Changed: [
        'Hover Physics: Upgraded spine interaction to grounded pull-forward expansion (`origin-bottom scale-105`) with ambient drop shadow while preserving baseline alignment.',
        'Toolbar Ergonomics: Relocated shelf Rename and Delete action buttons to the right-aligned toolbar beside cloud sync status, preserving uniform shelf switcher tab sizing.',
      ],
      Fixed: [
        'Eliminated mobile horizontal scroll overflow where book spines previously extended beyond the bottom rail ledge.',
        'Fixed floating preview card reading percentage to accurately display 0% on page 1 of freshly opened books.',
      ],
    },
  },
  {
    version: '1.3.0',
    date: '2026-09-01',
    title: 'Cloud Bookshelves, Multi-Category Indexing & Supabase Synchronization',
    sections: {
      Added: [
        'Supabase PostgreSQL Cloud Sync: Bi-directional synchronization for custom named bookshelves and bookshelf items with Row Level Security (RLS) isolation.',
        'Master "General" Shelf: Aggregated view displaying all saved volumes across all custom collections with real-time volume counters.',
        'Floating "Move to Shelf" Dropdown: Instant shelf reassignment selector on spine hover cards with optimistic UI updates and background cloud persistence.',
        'Safe Shelf Deletion Workflow: Modal confirmation flow that automatically reassigns orphaned volumes back to the master "General" shelf before deleting the category.',
        'Custom Shelf Modals: Non-intrusive modal dialogs for creating, renaming, and deleting custom shelves with auto-focus inputs and validation.',
        'Guest-to-Cloud Migration: Automatic one-click sync that safely uploads local Zustand `localStorage` collections into Supabase upon user sign-in.',
      ],
      Changed: [
        '`useBookshelfStore` Architecture: Multi-shelf indexing with dynamic filtering, optimistic updates, and fallback handling for unassigned items.',
      ],
      Fixed: [
        'Fixed "Browse Catalog" button on empty shelf states to smoothly transition active view back to catalog browsing.',
        'Resolved shelf item mapping fallbacks for books saved prior to custom category creation.',
      ],
    },
  },
  {
    version: '1.2.0',
    date: '2026-08-31',
    title: 'Multi-Volume Gutenberg Parser, Table of Contents & Reader Navigation',
    sections: {
      Added: [
        'Multi-Volume Segmentation Engine: Intelligent detection and segmentation for multi-volume works (e.g. Volumes I-III, Books 1-12, Cantos, Acts, Tomes).',
        'Volume Selector Drawer: Quick drawer interface allowing readers to switch between individual volumes of multi-part works.',
        'Smart Chapter Heading Detector: Automatic Roman numeral, numbered, and titled chapter hierarchy parser.',
        'Table of Contents Drawer (`ReaderTocDrawer`): Accessible slide-out navigation with direct chapter jumps and active section tracking.',
        'Typography Preferences: Reader controls for font size scaling (12px-36px), line height adjustments (1.2-2.6), and serif/sans/monospace font families.',
        'Reader Drop-Cap Styling: Classic editorial initial-letter styling for opening chapter paragraphs.',
        'Verified Reader Profile (`/profile`): User account dashboard with reading statistics (saved volumes, liked titles, custom shelves) and atmosphere settings.',
      ],
      Changed: [
        'Progress Precision: Recalibrated reading progress tracking to strictly report 0% on page 1 with rounded integer percentages.',
        'Theme Engine: Full support for Light, Sepia (antique parchment), and Dark (midnight) modes with zero-CLS scrollbar stability (`scrollbar-gutter: stable`).',
      ],
      Fixed: [
        'Prevented premature reading completion flags when completing intermediate sub-volumes of multi-volume anthologies.',
        'Tiered Metadata Fallbacks: Implemented 4-tier resolution engine (static fixtures -> Zustand store -> REST API -> raw text headers) eliminating placeholder titles and authors.',
      ],
    },
  },
  {
    version: '1.1.0',
    date: '2026-08-31',
    title: '3D Interactive Catalog, Zero-Copyright Download Hub & Instant Discovery',
    sections: {
      Added: [
        '3D Interactive Book Rig: Realistic 3D perspective book cards (`.book-3d-rig`, `.book-3d-flipper`) with interactive hover opening physics.',
        'Zero-Copyright Download Hub: Client-side download drawer supporting EPUB, Plain Text (UTF-8), and Kindle (MOBI) formats directly from public domain mirrors.',
        'Instant & Remote Search: Dual-tier search combining debounced Gutendex API querying with instant local fuzzy filtering over featured library books.',
        'Topic & Language Drawers: Filtering drawers across genres (Fiction, Philosophy, Poetry, Science, History) and languages (English, French, German, Spanish, Italian, Latin, Ancient Greek).',
        'Literary Quote Banner: Dynamic rotator carousel featuring curated public domain passages and quotes.',
        'Back-to-Top Navigation: Floating action button with smooth window scroll restoration.',
      ],
      Changed: [
        'TanStack React Query Cache: Implemented 5-minute stale-time caching strategy with preloaded static fixtures for instant hero catalog rendering.',
      ],
    },
  },
  {
    version: '1.0.0',
    date: '2026-08-30',
    title: 'Initial Scaffold, Public Domain Discovery & 7-Gateway Governance Engine',
    sections: {
      Added: [
        'Core Next.js Architecture: Next.js App Router, React 19, and Tailwind CSS.',
        'Public Domain Integrity Layer: API route proxy (`/api/books`, `/api/books/content`) strictly enforcing `copyright=false` queries.',
        'Offline Focus Reader: In-browser focus reading surface with local storage progress persistence via Zustand.',
        'Testing Suite: Complete test suite with Vitest, MSW v2 network interception, and Testing Library (>= 80% coverage co-located with every component, hook, and store).',
        '7-Gateway Quality Engine (`scripts/verify-build.js`): Automated pre-commit verification pipeline enforcing secret prevention, type checking, unit tests, coverage floor, living docs sync, ADR schema validation, ESLint/Knip audits, and Next.js production builds.',
        'Living Documentation: AST-driven architecture matrix parser (`scripts/generate-architecture-matrix.js`) and ADR decision ledger (`docs/DECISIONS.md`).',
      ],
    },
  },
];

function generateChangelog() {
  let content = `# Changelog

All notable changes to Bookarium are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---
`;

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

  // 4. .github/workflows/release.yml
  const releaseWfPath = path.join(rootDir, '.github', 'workflows', 'release.yml');
  if (fs.existsSync(releaseWfPath)) {
    const rawWf = fs.readFileSync(releaseWfPath, 'utf-8');
    const updatedWf = rawWf
      .replace(
        /description:\s*'Release version tag \(e\.g\. v[^']+\)'/,
        `description: 'Release version tag (e.g. v${ver})'`
      )
      .replace(/default:\s*'v[^']+'/, `default: 'v${ver}'`);
    if (updatedWf !== rawWf) {
      fs.writeFileSync(releaseWfPath, updatedWf, 'utf-8');
    }
  }

  // 5. .github/ISSUE_TEMPLATE/bug_report.yml
  const bugReportTplPath = path.join(rootDir, '.github', 'ISSUE_TEMPLATE', 'bug_report.yml');
  if (fs.existsSync(bugReportTplPath)) {
    const rawBugTpl = fs.readFileSync(bugReportTplPath, 'utf-8');
    const updatedBugTpl = rawBugTpl.replace(
      /placeholder:\s*"e\.g\.\s*v[^,\s"]+,/,
      `placeholder: "e.g. v${ver},`
    );
    if (updatedBugTpl !== rawBugTpl) {
      fs.writeFileSync(bugReportTplPath, updatedBugTpl, 'utf-8');
    }
  }

  // 6. docs/GITHUB_ACTIONS.md
  const ghaDocPath = path.join(rootDir, 'docs', 'GITHUB_ACTIONS.md');
  if (fs.existsSync(ghaDocPath)) {
    const rawGhaDoc = fs.readFileSync(ghaDocPath, 'utf-8');
    const updatedGhaDoc = rawGhaDoc.replace(
      /(`workflow_dispatch` with required `tag` string \(default `'v)[^']+('`,)/,
      `$1${ver}$2`
    );
    if (updatedGhaDoc !== rawGhaDoc) {
      fs.writeFileSync(ghaDocPath, updatedGhaDoc, 'utf-8');
    }
  }
}

if (require.main === module) {
  syncReleaseVersionFiles();
  generateChangelog();
  syncReadmeLatestRelease();
}

module.exports = {
  RELEASES,
  syncReleaseVersionFiles,
  generateChangelog,
  syncReadmeLatestRelease,
};
