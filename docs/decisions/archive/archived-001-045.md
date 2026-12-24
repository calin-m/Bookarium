# Archived ADRs 001–045 (Superseded / Retired / Historical)

[← Back to ADR Hub Index](../../DECISIONS.md)

> **Archived Historical Record**: These ADRs are preserved verbatim for historical context (*how the project used to work*). **Do not cite archived ADRs in code `@adr` tags** — Pass 5 enforces active-only `@adr` links pointing to canonical owners in `docs/decisions/`.

---

## ADR-002: Public Domain & Multi-Jurisdictional Copyright Enforcement
- **Status**: Superseded by ADR-036 (Consolidated into canonical owner; original retained for history)
- **Context**: The application must only serve books that are legally in the public domain under applicable law (`copyright=false` US baseline and regional Berne terms — distinct from author `CC0 1.0` waivers reserved strictly for Wikidata bibliographic metadata).
- **Decision**: All catalog API queries unconditionally include `copyright=false`. The API route handler and database providers filter out any content flagged with restrictive copyrights (subsequently unified under the multi-jurisdictional Berne engine across Supabase PostgreSQL and bundled curated fallback after Gutendex retirement in `ADR-080`, with upfront UI per-country filtering and local-law notices aligned in `v2.9.130`).
- **Consequences**: Safe legal compliance, free open access without copyright friction.

## ADR-006: Recessed Wall-Alcove Bookshelves & Fine-Press Cloth Book Spines
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**: Flat card grids for saved books feel generic and lack the physical, tactile atmosphere of an authentic personal library.
- **Decision**: Architect a built-in architectural bookshelf bay featuring inset recessed plaster/study wall alcoves (`.shelf-wall-recess` inside `.shelf-ambient-niche`), theme-matched uninterrupted timber sills with horizontal wood grain and heel contact shadows (`.shelf-wood-ledge`, `.shelf-contact-shadow`: matte honey-oak in Light, smoked dark walnut in Dark, rich oiled walnut in Sepia — without metal brackets or shelf-name plaques), flush-packed (`1px` seam) fine-press bindings computed by `resolveSpineGenreFamily` and `resolveShelfRowLayout` across 8 theme-adaptive CSS-variable cloth swatches (`.spine-swatch-*`), 5 genre-paired pure-CSS materials (`.spine-texture-vellum`, `.spine-texture-laid-paper`, `.spine-texture-buckram`, `.spine-texture-canvas`, `.spine-texture-leather`) with per-book pattern offsets, adjacent swatch & material de-duplication, and subtle print-run tone variance across 4 finishes (`fine-press`, `debossed-groove`, `classic-rule` w/ `.spine-woven-headband`, `quarter-bound` w/ `.spine-quarter-band`), width-proportional top-to-bottom `[writing-mode:vertical-rl]` typography without volume numerals or plain-text `TXT` clutter, `3.5px` cover-board/page depth slivers (`.spine-board-edge`, `.spine-board-edge-left`) and neighbor shadows, multi-directional end/loose-pocket leans plus `±0.5°` standing micro-settling isolated inside `.spine-lean-body` (drawing forward cleanly `-translate-y-1 scale-[1.07]` along the resting angle on hover via stationary `::before` wedge hit-buffers to prevent cursor-escape oscillation while straight-drawing on `isActive`), `.spine-pull-transition` (`cubic-bezier(0.22, 1, 0.36, 1)`), and `ResizeObserver`-driven responsive capacity packing (`6..18` books).
- **Consequences**: Cohesive built-in editorial library aesthetic harmonious with `BookCard` and `BookmarkCard` across Light, Dark, and Sepia rooms, zero horizontal overflow clipping on mobile, zero resting cover egress, jitter-free plumb `0°` desktop hover previews, and smooth touch action-sheet ergonomics.

## ADR-011: Zero-CLS Header Hydration & Dynamic Active Icon Fill Architecture
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**: Hydrating localStorage counts and auth status during SSR $\to$ client transition caused visible Cumulative Layout Shift (CLS) and horizontal element repositioning.
- **Decision**: Lock responsive bounding boxes 1:1 between skeleton placeholders and client buttons, and replace variable-width text number badges with dynamic SVG icon fills (`fill-primary` on Bookmark, `fill-destructive` on Heart) when items exist.
- **Consequences**: Mathematical Zero Cumulative Layout Shift (CLS = 0), clean minimalist editorial aesthetic, zero text/icon overlap.

## ADR-023: Library Data Sovereignty & Cloud-Synchronized Persistence (Retired Client-Side Backup Engine)
- **Status**: Retired & Superseded by ADR-072 (Decision Item 3)
- **Context**: Originally, Bookarium included a client-side JSON/CSV file backup and import utility to move library data across browsers before full multi-store cloud outbox synchronization was completed.
- **Decision**: Retired the client-side JSON/CSV file import/export subsystem (`src/lib/library-backup.ts`, `src/lib/backup-validator.ts`, `AccountPortabilitySubPanel.tsx`, and `AccountRestoreModal.tsx`) in `ADR-072` (Decision Item 3; see the **Decommissioned & Superseded Decisions Ledger** at the end of this document) in favor of zero-trust, bi-directional Supabase PostgreSQL RLS cloud synchronization (`7`-store cloud sync via `src/lib/sync-utils.ts`, `src/lib/preferences-sync.ts`) and local `IndexedDB` (`BookariumOfflineDB` v2: `offline_books` + `cover_cache`) / `localStorage` persistence.
- **Consequences**: Eliminates untrusted client-side JSON payload ingestion, Last-Write-Wins (`updatedAt`) future-timestamp poisoning against cloud outboxes, and forged book metadata spoofing on public scholar profiles while maintaining 100% offline-first reading and seamless multi-device cloud synchronization.

## ADR-024: Zero-Latency Client Navigation Fast-Path & Decoupled Crawler Metadata
- **Status**: Superseded by ADR-016 (Consolidated into canonical owner; original retained for history)
- **Context**: Originally, in commit `b73cd94`, `/read/[id]/layout.tsx` served OpenGraph/Twitter cards and Schema.org JSON-LD via an outbound external API request that suffered multi-second latency spikes on client transitions (subsequently replaced cleanly with dedicated Supabase `public.books` and bundled `FEATURED_HERO_BOOKS` fixtures when Gutendex was retired in `ADR-080`). Even against Supabase, internal client navigation (`router.push('/read/[id]')`) previously incurred unnecessary server metadata work even though the client reader already possessed the book in memory.
- **Decision**: Architect a bifurcated metadata resolution and rendering strategy in `src/app/read/[id]/layout.tsx`:
  1. **Client-Side Navigation Detection (Fast-Path)**: Inspect incoming request headers via `headers()` for Next.js internal transition flags (`rsc === '1'`, `next-router-state-tree`, `accept: text/x-component`). When detected, immediately bypass outbound network calls and generate instant fallback metadata in 0ms using multi-tier static fixtures (`FEATURED_HERO_BOOKS`) and synthetic volume identifiers.
  2. **Cross-Isolate Data Cache & In-Memory Server Process Cache**: Layer Next.js `24h` `unstable_cache` (`createOptionalDataCache` in `src/lib/server-data-cache.ts`, caching cold Supabase catalog lookups and `headR2CoverExists` cover checks without caching upstream errors) atop the in-memory process cache (`__bookariumServerMetadataCache`) to eliminate cold-start DB/R2 repetition across serverless isolates.
  3. **Client Title Synchronization**: Guarantee that `rsc === '1'` client readers transition in 0ms to `BookReaderClient`, while the client page mounts immediately and synchronizes `document.title` via `formatReaderDocumentTitle` (`<Title> by <Author> — Read Free | Bookarium`).
  4. **Strict Crawler Preservation & Authentic SSR 404/Noindex Gating**: Direct browser entries, Googlebot, and social crawlers (`rsc !== '1'`) run SSR `resolveReaderRequestBook` / `resolveReaderLayoutContext` (`src/app/read/[id]/reader-layout-utils.ts`, `React.cache`-deduplicated between `layout.tsx` and `page.tsx`), trigger true `notFound()` HTTP 404s on invalid/confirmed-missing IDs, hydrate SEO opening hooks in `ReaderLoadingView`, and emit OpenGraph, `/og/books/<id>.png` / `/covers/<id>.jpg`, and `Schema.org` JSON-LD with strict US copyright and `content_format = 'none'` `noindex` safeguards.
- **Consequences**: Restores authentic 0ms instant transitions when opening books from Bookmarks, Favorites, Bookshelf, and Catalog; eliminates Next.js server stalls on `/read/[id]`; preserves 100% SEO, social sharing cards, and Schema.org compliance for external search crawlers.

## ADR-025: Completed Reading State Latch, Native Inset Search Architecture & Library Navigation Streamlining
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. Readers who completed a volume (100% progress) and resumed it from Bookmarks or Catalog previously encountered state regressions where reading progress and status could revert to "in-progress" or calculate inaccurate progress offsets.
  2. The Catalog hero search bar relied on a compound flex container simulating `:focus-within` around both the text input and the submit button, creating visual inconsistency and an unnatural focus glow compared to the native `<input>`-centric search bars across Bookshelf, Favorites, Bookmarks, and Notebooks.
  3. The Account page Library stats card included a redundant "Open Bookshelf →" text link in the header directly adjacent to the "Shelved Volumes" navigation card.
- **Decision**:
  1. **Completed Reading State Latch (`useReaderSession.ts`, `BookmarkCard.tsx`)**: Implement an explicit 100% completion guard in `useReaderSession` that preserves 100% progress and "Completed" status upon resumption. Introduce a dedicated "Read Again" action on completed bookmark cards that allows readers to re-read from Page 1 without destroying historical reading milestones.
  2. **Native Inset Search Input Architecture (`HeroSearch.tsx`)**: Refactor `HeroSearch` from a compound `:focus-within` container to a native `<input>` element with inset floating submit and clear buttons. Harmonize focus states across all search bars to use unified `focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary`, `hover:border-primary/40`, and 150ms outward ring pulse bloom.
  3. **Editorial Classic of the Day Section (`EditorialQuoteSection.tsx`)**: Introduce a dedicated daily rotating classic showcase beneath the Catalog search bar with anti-collision filtering to guarantee candidate books never duplicate the active Hero volume.
  4. **Library Navigation Streamlining (`AccountLibraryStats.tsx` *(card later retired in `ADR-080` Item 89)*)**: Prune the redundant "Open Bookshelf →" header link in favor of the interactive library cards below.
  5. **Reading Surface Typography Harmonization (`ReaderSurface.tsx`)**: Remove hardcoded `font-serif` overrides from frontispiece title `<h1>`, author `<p>`, chapter headings `<h2>`, and bilingual comparison lines, allowing the reading canvas to dynamically adapt to the reader's chosen font family (Serif, Sans, or Mono).
  6. **Literary Quote Card Divider Harmonization (`LiteraryQuotes.tsx`)**: Align the divider line above "Read Full Volume" with the standard theme-aware `border-border` token, eliminating broken fallback colors and ensuring full visual harmony across Light, Dark, and Sepia modes.
  7. **Archival Language Badge & Reading Status Selector Token Harmonization (`ReaderLanguageDrawer.tsx`, `ReadingStatusSelector.tsx`)**: Replace unsupported bare `primary/40` and `border/60` classes with supported numbered palette tokens (`primary-500/30`, `primary-500/40`) and standard `border-border`, restoring soft translucent pill backgrounds, balanced border weights, and authentic theme-adaptive styling across Light, Dark, and Sepia modes.
  8. **Design Token Hygiene & Reader Quote Delete Preview Deduplication (`Badge.tsx`, `QuoteDeletePreview.tsx`, `AccountRestoreModal.tsx` *(subsequently retired under `ADR-072` Item 3)*, `HeroFeaturedBook3D.tsx`, `NotebookView.tsx`, `Navbar.tsx`, `ReaderAnnotationsDrawer.tsx`, `src/app/read/[id]/page.tsx`)**: Normalize unsupported bare variable slash-modifiers (`border-border/80`, `border-border/60`, `border-border/50`, `border-border/40`) to canonical `border-border`, elevate `Badge` variants to concrete numbered palette tokens (`primary-500/15`, `primary-500/30`, `emerald-500/10`, `emerald-500/30`), and extract duplicated quote deletion preview markup into a co-located `QuoteDeletePreview` presenter component.
  9. **Test Suite Granularity & Fault Isolation Governance (`page.test.tsx`, `AccountPreferencesSection.test.tsx`, `useBookshelfStore.test.ts`, `ReaderHeader.test.tsx`, `ReaderSurface.test.tsx`, `ReaderSpeechBar.test.tsx`, `AccountIdentityCard.test.tsx`)**: Decompose compound and monolithic multi-step test cases into isolated, single-responsibility unit tests across 7 test suites, eliminating artificial `rerender` state switching and improving fault isolation while strictly preserving all existing assertions and zero production code changes.
- **Consequences**:
  - Full protection for completed book records and milestones.
  - Seamless re-reading UX from Page 1 without destructive state loss.
  - 100% design and interactive pulse harmony across all search interfaces on every view.
  - Rich literary curation on the Catalog landing page with zero layout shift or duplicate selections.
  - Clean, focused Account page library navigation.
  - Cohesive typographical cascading across the entire reading surface in Serif, Sans, and Mono modes.
  - Consistent, theme-aware card divider lines in LiteraryQuotes across Light, Dark, and Sepia modes with zero fallback color bleeding.
  - Authentic, soft translucent badge and button borders in the Reader Language Drawer and Reading Status Selector across Light, Dark, and Sepia modes without harsh solid-border fallback bleeding.
  - Complete elimination of silent Tailwind CSS drop-outs on opacity-modified CSS variables across modals, skeletons, and cards.
  - Zero code duplication for quote deletion preview modals between Reader drawer and full-page reader with 100% visual invariance and full test coverage.
  - Maximum fault isolation and granular regression prevention with test suites expanded to > 1,000 unit and integration tests across 127 suites, strictly maintaining >= 80% coverage on all metrics (Rule 3) *(subsequently scaled to `287` suites and `95/95/92/85` V8 floors)*.

## ADR-026: Enterprise Polymorphism, Encapsulation & Code Redundancy Elimination
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**: An enterprise audit of code polymorphism, encapsulation, and code redundancy revealed duplicated code and missing domain abstractions across multiple subsystems:
  1. Data Layer: Repetitive Gutenberg format dictionary parsing and Supabase cloud row conversion were scattered across `useBookshelfStore.ts`, and offline sync command processing relied on a 40-line `if-else` ladder.
  2. Presentation Layer & Navigation: `Navbar.tsx` manually repeated 5 copy-pasted `<button>` blocks with identical active class logic, while `src/app/page.tsx` contained over 12 nested ternaries to switch section headers, search placeholders, and empty states.
  3. Annotation Subsystem: 6 duplicate color dictionaries for annotation pastel palettes (`yellow`, `amber`, `mint`, `rose`) existed across `ReaderSurface.tsx`, `ReaderAnnotationsDrawer.tsx`, `TextHighlightPopover.tsx`, and `NotebookView.tsx`.
  4. Reader Hydration: `src/app/read/[id]/page.tsx` manually queried 10 individual store properties with raw ternaries guarding SSR hydration rather than using an encapsulated hook pattern like `useHydratedBookshelf` and `useHydratedAnnotations`.
  5. Auth Modal: Three nearly identical email verification and confirmation screens were duplicated for sign-up, magic link, and password reset flows, accompanied by redundant view header ternaries.
  6. API Proxy Handlers: Client IP extraction (`x-forwarded-for`, `x-real-ip`) and HTTP 429 response construction were duplicated across `/api/books` and `/api/books/content`.
  7. Active Reading Counter: Active reader volume calculation was computed via different manual object extractions and `useMemo` loops in `Navbar.tsx` and `account/page.tsx`.
- **Decision**:
  1. **Data Layer Adapters & Polymorphic Dispatcher (`book.adapter.ts`, `useBookshelfStore.ts`)**: Encapsulate cloud row conversion into `toGutendexBookFromCloudRow` and normalized insert payload generation into `toCloudBookInsert` *(subsequently evolved to `toCatalogBookFromCloudRow` in `ADR-088` and lean `fetchCatalogBooksByIds` hydration under `ADR-087` Item 8)*. Replace the `flushOutbox` `if-else` ladder with a polymorphic command dispatcher dictionary `OUTBOX_DISPATCHERS` *(subsequently modularized into `src/lib/bookshelf-cloud-sync.ts` in `ADR-058` Item 5)*.
  2. **View Strategy & Declarative Navigation (`views.config.ts`, `Navbar.tsx`, `src/app/page.tsx`)**: Establish `NAV_ITEMS`, `NAVBAR_VIEW_CONFIG`, and `VIEW_CONTENT_CONFIG` strategy registries. Refactor `Navbar` to data-driven `NAV_ITEMS.map(...)` iteration, and resolve view headers, search placeholders, and empty states polymorphically from `viewConfig`.
  3. **Canonical Annotation Tokens (`annotation-tokens.ts`)**: Consolidate highlight surfaces, dot/border styling, human-readable labels, and filter badges into `ANNOTATION_COLOR_CONFIG` and `ANNOTATION_COLOR_LIST`.
  4. **Reader Hydration & Reading Count Selectors (`useReaderStore.ts`, `read/[id]/page.tsx`)**: Introduce `useHydratedReader()` to encapsulate reader store SSR hydration, and standardize `getActiveReadingCount(state)` as the canonical selector across `Navbar.tsx` and `account/page.tsx`.
  5. **Auth Modal Presenter Component (`EmailSentView.tsx`, `AuthModal.tsx`)**: Extract repeated confirmation cards into `<EmailSentView />`, and define declarative `AUTH_VIEW_CONFIG` mapping modal views to titles, descriptions, and submit labels.
  6. **API Route Utilities & Domain Cache (`api-utils.ts`, `cache.ts`)**: Extract `getClientIp(request)` and `createRateLimitErrorResponse(rateLimit, message?, extraBody?)`. Move generic `SimpleLRUCache<K, V>` into a standalone domain module with re-exports for zero breaking changes.
- **Consequences**:
  - Complete elimination of duplicate boilerplate and parallel dictionaries across all layers.
  - Polymorphic extensibility: new views, offline sync commands, and modal states can be added through declarative configuration without modifying JSX control flows or growing `if-else` ladders.
  - Strict non-breaking parity: zero database schema changes, zero store API breaks, and 100% contract compliance across all API responses.
  - Test suite expanded to 1,051 tests across 133 suites with 100% pass rate and zero TypeScript compiler errors.

## ADR-028: Analytical Table of Contents Deduplication & Cross-Reference Protection Invariants
- **Status**: Superseded by ADR-017 (Consolidated into canonical owner; original retained for history)
- **Context**: 19th-century Victorian literature on Project Gutenberg (e.g. Austin Bidwell's *Bidwell's Travels, from Wall Street to London Prison*, `read/24739`) often features extensive "Analytical" or "Descriptive" Tables of Contents where each chapter entry contains a detailed 200–600 character narrative synopsis ending with a printed original book page number. Because these synopses exceed standard heading lengths (`TOC_MAX_HEADING_LENGTH: 180`), and because 50+ chapter analytical TOCs span up to 25,000–30,000 bytes (exceeding previous `TOC_SEARCH_WINDOW_BYTES: 9000`), the parser previously treated each TOC entry as an independent 1-page chapter, resulting in double-chapter parsing (50 synopsis chapters + 50 real chapters = 100 chapters). Furthermore, any fix in the chapter segmentation engine had to guarantee 100% non-breaking safety for all existing books and strictly protect against false-positive suppression from in-body chapter cross-references.
- **Decision**:
  1. **Expanded TOC Search Window**: Expand `TOC_SEARCH_WINDOW_BYTES` in `GUTENBERG_PARSER_CONFIG` from `9000` to `45000` bytes to fully encompass large analytical tables of contents across Victorian and multi-volume masterworks.
  2. **Analytical Synopsis Threshold (`TOC_ANALYTICAL_MAX_LENGTH: 2000`)**: Define a safe upper-bound character limit distinguishing analytical chapter synopses from genuine story chapters.
  3. **Multi-Constraint Deduplication Guard**: In Step 3 of `parseGutenbergChapters`, identify an analytical TOC entry strictly when:
     - The item falls within the detected front-matter TOC window (`item.index >= tocMatch.index && item.index < tocMatch.index + TOC_SEARCH_WINDOW_BYTES`).
     - The item's body length is small (`item.bodyLength < TOC_ANALYTICAL_MAX_LENGTH`).
     - A subsequent duplicate chapter with an identical normalized identifier exists later in the book (`rawMatches.some(...)`).
     - The subsequent candidate is a full-length chapter: `other.bodyLength > item.bodyLength * 2` and `other.bodyLength >= 2000`.
  4. **Suppression Immunity Invariant**: Any chapter whose body length is $\ge 2,000$ characters is mathematically immune to suppression. In-body cross-references (e.g. an author citing "as seen in Chapter 1" on page 85) can never suppress or drop the authentic narrative chapter.
- **Consequences**:
  - Clean, accurate chapter segmentation for `read/24739` (from 101 split sections down to 50 real narrative chapters + Title/Preamble + Colophon = 52 total).
  - 100% backward compatibility and test parity across all existing books and styles (*Moby Dick*, *The Great Gatsby*, *Four Arthurian Romances*, *Twenty-Five Ghost Stories*, *Journey to the Centre of the Earth*, *The Secret Agent*).
  - Guaranteed mathematical immunity protecting authentic narrative chapters from suppression when referenced in subsequent body text, footnotes, or appendices.

## ADR-029: Dual Immersion Telemetry (Reading vs. Listening) & 5-Minute Active Streak Threshold
- **Status**: Superseded by ADR-027 (Consolidated into canonical owner; original retained for history)
- **Context**: In ADR-027, reading session telemetry was established with a 2-minute idle detection guard and visibility change flush. However, two behavioral and qualitative gaps were identified:
  1. Background Tab Reading vs. Narration: When a user left the reader tab to work or browse in another tab, the browser tab became hidden (`document.visibilityState === 'hidden'`), immediately pausing reading time tracking. While this is correct for visual reading (preventing phantom reading time accumulation), it disrupted the user journey for Text-to-Speech (TTS) narration (`useReaderSpeech`). Users listening to audio narration naturally switch tabs or keep the reader in the background while listening, causing their listening immersion time to be completely discarded.
  2. Streak Qualification Standard: Previously, any positive reading activity (even 1 second) instantly qualified the daily streak. Opening a book for a split second accidentally granted a daily streak badge without any genuine literary immersion, diluting habit formation and streak integrity.
- **Decision**:
  1. **Dual Immersion Metric Telemetry (`totalReadingSeconds` vs `totalListeningSeconds`)**: Disentangle reader telemetry into two distinct persistent counters in `useHabitsStore`: visual reading time (`totalReadingSeconds`) and audio narration listening time (`totalListeningSeconds`).
  2. **Background TTS Audio Exception (`useReadingTimer.ts`)**: In the reader telemetry ticker, evaluate `isPlayingTTS`. When audio speech is active (`isPlayingTTS === true`), timer accumulation continues regardless of document visibility (`document.visibilityState === 'hidden'`) or keyboard/mouse idle state, correctly recording audio immersion into `totalListeningSeconds`. When audio narration is inactive, timer accumulation strictly requires the tab to be visible and active, recording visual immersion into `totalReadingSeconds` with the 2-minute idle protection guard intact.
  3. **5-Minute Active Immersion Streak Qualification Standard (`MIN_STREAK_DURATION_SECONDS = 300`)**: Elevate the daily streak threshold from 1 second to 5 minutes (300 seconds) of combined immersion (reading + listening). Track daily accumulated seconds in `dailyActivitySeconds[dateStr]`. Only append `today` to `activeDates` once `dailyActivitySeconds[todayStr] >= 300`.
  4. **Dynamic Streak Progress Feedback (`AccountHabitsCard.tsx`, `useHabitsStore.ts`)**: In the Account dashboard, render granular feedback showing `Today's 5-minute reading logged` when completed, or progress prompts: `Xm / 5m logged today (Ym left to keep streak!)` or `(Ym to start streak)` when partially completed. Present dual immersion badges (originally `📖 X reading • 🎧 Y listening`, refined to Lucide `<BookOpen />` and `<Headphones />` icons in `ADR-080` Item 120) with combined reading/listening hours and pace calculations.
  5. **Idempotent Database Schema Co-Evolution (Rule 9)**: Co-evolve Supabase schema (`supabase/schema.sql`) and TypeScript types (`src/types/database.types.ts`) with `total_listening_seconds BIGINT NOT NULL DEFAULT 0` and update `syncWithCloud` to merge and upsert both metrics idempotently via Last-Write-Wins and local/remote maximum resolution.
- **Consequences**:
  - Readers can listen to audiobooks and TTS narration in background tabs without losing a single second of immersion time.
  - Reading habit streak integrity is dramatically strengthened with a meaningful 5-minute immersion threshold, eliminating false streaks from accidental page opens.
  - Complete transparency and granularity in reading habits with distinct visual reading vs. audio listening metrics and badges.
  - 100% backward-compatible, offline-first, and zero-error test suite co-evolution across stores, hooks, cards, and types.

## ADR-031: Global Encapsulation, Polymorphic Strategy Dispatching & Layout DRY Refactoring
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**: As Bookarium expanded with interactive annotations, multiple reading themes, 3D preview physics, and complex account analytics, several subsystems exhibited code bloat and tight coupling:
  1. `NotebookView.tsx` exceeded 970 lines, mixing catalog filtering, pagination, citation clipboard writing, color swatch popovers, reflection draft editing, and deletion modals in a monolithic component.
  2. The delete annotation confirmation dialog was duplicated with identical logic across `ReaderAnnotationsDrawer.tsx`, `NotebookView.tsx`, and `read/[id]/page.tsx`.
  3. `useAnnotationStore.ts` dispatched outbox synchronization via an imperative `switch(item.type)` statement, diverging from the polymorphic strategy pattern established in `useBookshelfStore.ts`.
  4. Reader theme cycling and speech highlight styling relied on ternary cascades across `ReaderHeader.tsx` and `ReaderSurface.tsx`.
  5. `BookPreviewModal.tsx` duplicated dual-face notable passage layouts between the stationary right base and the 3D flipping leaf.
  6. `ReaderHeader.tsx` repeated nearly ~150 lines of button JSX between desktop and mobile headers.
  7. In the Account dashboard, the Security & Password, Account Session, and Danger Zone cards were visually crammed vertically without distinct separation on Sepia and Dark modes.
- **Decision**:
  1. **Single-Responsibility Component Extraction (`NotebookQuoteCard.tsx`, `DeleteAnnotationModal.tsx`, `NotablePassagesSpread.tsx`)**:
     - Extract `NotebookQuoteCard` with isolated local state, citation copying, quick color swatches, and render-time draft reflection state adjustments, pruning 302 lines from `NotebookView`.
     - Extract `DeleteAnnotationModal` wrapping `@/components/ui/Modal` and `QuoteDeletePreview` to unify annotation deletion across Reader and Notebook.
     - Extract `NotablePassagesSpread` to eliminate duplicated quote stacks in `BookPreviewModal`.
  2. **Polymorphic Strategy Dispatching (`useAnnotationStore.ts`, `reader-themes.ts`)**:
     - Introduce `ANNOTATION_OUTBOX_DISPATCHERS: Record<AnnotationOutboxAction['type'], AnnotationOutboxDispatcher>` matching the architecture in `useBookshelfStore.ts`.
     - Introduce `NEXT_READER_THEME: Record<ReaderTheme, ReaderTheme>` transition cycle map and `speechHighlight` token in `ReaderThemeConfig`.
  3. **Action Matrix Unification (`ReaderHeader.tsx`)**:
     - Consolidate desktop and mobile header button trees into a single declarative `toolActions: ReaderHeaderToolAction[]` array.
  4. **Reader Subsystem Architecture & Computational Partitioning (`useReaderSession.ts`, `ReaderSpeechBar.tsx`, `reader-annotator.ts`)**:
     - Implement `jumpTo(chapterIndex, page)` and internalized `useHasMounted()` in `useReaderSession`.
     - Add `speech?: UseReaderSpeechReturn` facade prop to `ReaderSpeechBar`.
     - Extract pure computational interval partitioning and collision-free text search into `computeAnnotationSpans()` in `reader-annotator.ts`.
  5. **Dialog Modal Standardization & Account Visual Rhythm**:
     - Re-skin `GutenbergInfoModal` and all 4 bookshelf management modals to compose `@/components/ui/Modal`.
     - Harmonize vertical rhythm (`space-y-6`) and high-contrast solid borders across Security & Password, Account Session, and Danger Zone cards on the Account page.
- **Consequences**:
  - Dramatic reduction in monolithic file sizes: `NotebookView.tsx` (-302 lines), `BookPreviewModal.tsx` (-104 lines), `ReaderHeader.tsx` (-107 lines), `BookshelfManageModals.tsx` (-59 lines).
  - High degree of polymorphism, maintainability, and clean single-responsibility boundaries.
  - 100% backward-compatible, non-breaking changes across all existing components, stores, and route handlers.
  - Zero test regressions; test suite expanded to 147 test suites, 1,176 tests, maintaining >92% test coverage.

## ADR-032: Canonical 4-Tier Reading Challenge Ladder, Anti-Tamper Progression & Accolade Visual Stabilization
- **Status**: Superseded by ADR-027 (Consolidated into canonical owner; original retained for history)
- **Context**: 
  1. The previous Annual Reading Challenge in `AccountHabitsCard.tsx` allowed arbitrary user editing of the annual target (e.g. setting goal = 1), enabling readers to trivially trigger the highest Masterwork accolade (*The Laureate's Crown*) without genuine literary reading effort.
  2. The Ex-Libris Accolades compendium lacked intermediate curation honors between starting the library and the pinnacle 52-volume Masterwork award.
  3. Earned Ex-Libris bookplates exhibited vector stroke thickness throbbing on hover due to compound scaling transforms (`scale3d(1.02, 1.02, 1.02)` on the card container combined with `group-hover:scale-105` on the inner medallion), aggressive 3D perspective mouse tilt ($\pm 12^\circ$), and unisolated specular sheen alpha-blending across SVG stroke boundaries.
  4. Supabase database linter detected missing immutable search paths and overly permissive default PostgREST RPC execution on `handle_new_user()` and `delete_current_user()`.
- **Decision**:
  1. **Canonical 4-Tier Curation Ladder (`src/config/accolades-config.ts`, `src/types/accolades.types.ts`)**:
     Expand the curation accolades into an objective, non-editable 4-tier milestone hierarchy evaluated deterministically against authentic completed books (`completedBooksCount`):
     - **Bronze (6 volumes)**: `bibliophile-novice` (*Bibliophile Novice*, &ldquo;Ad Initium&rdquo;, `BookOpen`, bi-monthly pace)
     - **Silver (12 volumes)**: `canonical-scholar` (*Canonical Scholar*, &ldquo;Annus Mirabilis&rdquo;, `Library`, 1 volume/month)
     - **Gold (24 volumes)**: `master-of-the-canon` (*Master of the Canon*, &ldquo;Litterarum Magister&rdquo;, `Award`, 2 volumes/month)
     - **Masterwork (52 volumes)**: `the-laureates-crown` (*The Laureate's Crown*, &ldquo;Coronam Accipere&rdquo;, `Crown`, 1 volume/week)
  2. **Anti-Tamper Challenge Tracking (`AccountHabitsCard.tsx`)**:
     Retire the edit goal modal, input stepper, and "Edit Goal" button. Display dynamic next-tier milestone progress (`completed / currentTarget Volumes`), remaining volume countdown, and an interactive 4-card milestone track indicating attained status (with checkmarks), in-sight active goals, and upcoming tiers with Latin mottos.
  3. **Vector Stroke Stabilization & GPU Hardware Layer Promotion (`ExLibrisBookplate.tsx`, `AccoladeCelebrationModal.tsx`)**:
     - Remove `group-hover:scale-105` on the inner medallion, replacing it with elevation shadow (`transition-all duration-200 group-hover:shadow-md`) while preserving native 1:1 physical pixel stroke rasterization.
     - Promote SVG icons to dedicated GPU compositor layers via `[transform:translateZ(0)]`, `[backface-visibility:hidden]`, and `[shape-rendering:geometricPrecision]`.
     - Soften desktop 3D perspective tilt to $\pm 4^\circ$, and isolate dynamic specular sheen gradients to `z-0 pointer-events-none` behind `relative z-10` content.
     - Register `Library` icon from `lucide-react` into `ICON_MAP` across bookplates and celebration modals.
  4. **Database Security Hardening (`supabase/schema.sql`, `README.md`)**:
     - Enforce `SET search_path = ''` on `handle_new_user()` and `delete_current_user()`.
     - Revoke `EXECUTE` on `handle_new_user()` across `PUBLIC`, `anon`, and `authenticated` roles.
     - Guard `delete_current_user()` with null session check (`IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;`) and restrict execution to authenticated users.
- **Consequences**:
  - Eliminates gamification exploits and guarantees 100% integrity for literary accolades.
  - Provides readers with structured, achievable milestones (6, 12, 24, 52 volumes) with classical Latin identities.
  - 100% resolution of database security linter warnings.
  - All 147 test suites (1,179 tests) passing with >92% test coverage.

## ADR-034: Next.js 16 Route Handler Strict Typing, SSRF Validation Separation & Test Performance Architecture
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. Next.js 16 App Router strictly validates route exports in `src/app/**/route.ts` against HTTP handler signatures (`GET`, `POST`, etc.), disallowing ancillary utility exports such as `isSafeUpstreamUrl` and `sanitizeUpstreamUrl`.
  2. JSDOM simulation overhead across 154 parallel test suites caused thread thrashing, high worker latency, and test suite bloat (taking ~32s+).
  3. `HeroSearch.test.tsx` and `AccountPage.test.tsx` mounted heavy composite component trees redundantly across multiple micro-interaction tests, multiplying JSDOM DOM tree construction costs.
- **Decision**:
  1. **Next.js 16 Route Handler Separation & Co-location**:
     - Extracted `isSafeUpstreamUrl` and `sanitizeUpstreamUrl` out of `src/app/api/books/content/route.ts` into a dedicated sibling module `src/app/api/books/content/url-validator.ts` *(module subsequently retired under `ADR-084` when runtime PG proxying was eliminated)*.
     - Added comprehensive co-located unit tests `src/app/api/books/content/url-validator.test.ts` (9 tests covering SSRF loopbacks, IPv4/IPv6 private ranges, cloud metadata IPs, and URI component decoding).
     - Cleaned `route.ts` to export strictly HTTP `GET`, satisfying Next.js 16 compiler route type generation (`tsc --noEmit`).
  2. **Vitest Architecture & Environment Strategy**:
     - Added official `// @vitest-environment node` docblock directives to pure algorithmic suites (`src/lib/gutenberg/*`, `src/lib/gutenberg-parser.test.ts`, `src/lib/password.test.ts`), eliminating JSDOM environment bootstrap latency (0ms).
     - Guarded window and localStorage globals in `src/test/setup.ts` with `typeof window !== 'undefined'`.
     - Hardened `tsconfig.json` to include `vitest.config.mts`, guaranteeing static typing across config files.
     - **Track 3 Dual-Project Partition & Zero-Actual Motion Stub (`v2.9.151`, `vitest.config.mts`, `src/test/setup-node.ts`, `src/test/setup.ts`, `src/components/presentation/DownloadDrawer.test.tsx`)**: Split Vitest 5 execution into two disjoint `test.projects` sharing one Vite server (`node` project with `src/test/setup-node.ts` for `95` pure-domain/API/CLI suites via explicit `PURE_NODE_CONFIG_SUITES`/`PURE_NODE_CATALOG_SUITES`/`PURE_NODE_LIB_SUITES` + `jsdom` 31 project with `src/test/setup.ts` for `248` DOM/React suites, retaining `typeof window` suites in `jsdom` with zero root `setupFiles` array concatenation); replaced `await vi.importActual('framer-motion')` in `src/test/setup.ts` with a pure synchronous zero-`any` stub preserving `motionValue`/`useMotionValue`/`useTransform`/`animate`/`MotionConfig`/`AnimatePresence`/`useReducedMotion`; drained `pendingDynamicImports` across `beforeAll`/`afterEach`/`afterAll`; and mocked `BookReaderClient` `preloadReaderDrawers` in `DownloadDrawer.test.tsx` to eliminate `EnvironmentTeardownError` (`343/343` suites, `3,348` tests, `141.83s` full coverage runtime).
  3. **Composite Mount Cycle Consolidation**:
     - Consolidated redundant 11-card dashboard remounts in `src/app/account/page.test.tsx` into unified authentic user journeys, reducing file execution from 11.22s to 3.46s (-69%).
     - Consolidated redundant 3D hero search remounts in `src/components/presentation/HeroSearch.test.tsx` into unified search input and featured volume journeys, reducing execution from 18.38s to 3.49s (-81%).
- **Consequences**:
  - Full conformance with Next.js 16 App Router route handler specifications (`tsc --noEmit` exits with 0 errors).
  - 100% authentic integration testing preserved with zero fake mocks and zero loosened assertions.
  - Overall test suite speedup of ~25% across all 154 suites (1,245 tests) while maintaining >92% test coverage.

## ADR-037: Dedicated Supabase PostgreSQL Catalog via Strangler Fig Pattern (Phase 1: Provider Seam Refactoring)
- **Status**: Superseded by ADR-038 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. Bookarium originally relied on the public Gutendex REST API for catalog metadata queries, author lifespans, and book discovery, which posed external availability risks and lacked custom database indexes.
  2. Introducing `ICatalogProvider` and `query-parser.ts` via the Strangler Fig pattern paved the way for a dedicated Supabase PostgreSQL catalog (`public.books`) — culminating in full Gutendex retirement and zero-network bundled curated fallback (`src/lib/catalog/curated-fallback.ts`) under `ADR-080` (Decision Item 67).
  3. Mutating database schemas or writing bulk ingestion scripts before decoupling the API route handler introduces regression risks and risks breaking client-side data contracts.
- **Decision**:
  1. **Canonical Catalog Types (`src/types/catalog.types.ts`)**:
     - Define `CatalogQueryOptions`, `CatalogQueryResult`, `CatalogProviderError`, and the swappable `ICatalogProvider` contract (`searchBooks`, `isHealthy`).
  2. **Query Parsing & Normalization Seam (`src/lib/catalog/query-parser.ts`)**:
     - Decouple parameter extraction, input sanitization (< 2 char query defense, whitespace collapse, numeric constraints), and edge geo-country fallback cascades (`x-vercel-ip-country` $\to$ cookie $\to$ dev query override) from the route handler into an isolated, unit-tested module.
  3. **Legacy Gutendex Seam Provider (`gutendex-provider.ts` — Retired & Superseded in `ADR-080`)**:
     - Originally encapsulated upstream REST communication behind `ICatalogProvider` as Phase 1 of the Strangler Fig migration; subsequently retired completely in `ADR-080` (Decision Item 67) and replaced with zero-network `searchCuratedCatalogFallback` (`src/lib/catalog/curated-fallback.ts`).
  4. **Route Handler Modernization (`src/app/api/books/route.ts`)**:
     - Refactored the route into a lean controller managing sliding-window rate limiting, delegating queries to `parseCatalogQuery` and catalog providers (`supabaseCatalogProvider` / `searchCuratedCatalogFallback`), and returning standardized cached JSON responses with regional `Vary` headers.
  5. **100% Contract & Backward Compatibility Parity**:
     - Retain exact JSON response shapes, error contracts, status codes, and HTTP cache headers (`Vary: x-vercel-ip-country, Accept-Encoding`, originally `Cache-Control: public, s-maxage=120, stale-while-revalidate=600` — subsequently tuned to `max-age=300, s-maxage=86400, stale-while-revalidate=604800` for standard catalog pages, 7-day `s-maxage=604800` ID/restricted lookups, and 12h `s-maxage=43200` `pool=quotes` tiers in `ADR-080` Item 51) across all 157 test suites.
- **Consequences**:
  - Full architectural decoupling of catalog query parsing, upstream transport, error translation, and HTTP delivery.

## ADR-039: Autonomous Public Domain Book Content Pipeline, Supabase Plain-Text Caching & Mirror Resiliency Architecture
- **Status**: Superseded by ADR-084 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. In production serverless deployments (Vercel Edge/Serverless `iad1`), streaming plain text from Project Gutenberg (`www.gutenberg.org`) via `/api/books/content` was subject to datacenter IP throttling and firewall drops ("Unable to Load Masterwork Text").
  2. For international readers outside the US, the regional copyright gatekeeper (`metadata-cache.ts`) originally fetched `gutendex.com/books/${id}` in real time, causing 301 redirects or 6s timeouts when unavailable (a dependency later retired completely in `ADR-080` so metadata resolution runs 100% inside Supabase + bundled featured fixtures).
  3. Project Gutenberg's official robot and mirroring policy explicitly requests that web applications and digital readers cache and host texts on their own infrastructure rather than proxying every read to Gutenberg's volunteer servers.
- **Decision**:
  1. **Database Schema Co-Evolution & Unabridged Plain-Text Storage (`supabase/schema.sql`, `src/types/database.types.ts`, `README.md`)**:
     - Added an optional `content TEXT` column to `public.books` using idempotent DDL (`ALTER TABLE public.books ADD COLUMN IF NOT EXISTS content TEXT;`) *(subsequently retired in `ADR-087` Item 6 once plain text moved strictly to private Cloudflare R2)*.
     - Synchronized TypeScript types (`Row`, `Insert`, `Update`) and documented in `README.md`.
  2. **Bandwidth-Shielded Catalog Queries (`src/lib/catalog/supabase-provider.ts`)**:
     - Defined `CATALOG_METADATA_COLUMNS` explicitly omitting `content` from catalog queries, guaranteeing that 32-book catalog searches transfer zero plain-text bytes over the wire *(subsequently refined to 24-book batches in `v2.9.167`)*.
  3. **Multi-Tier Regional Copyright Gatekeeper (`src/app/api/books/content/metadata-cache.ts`)**:
     - Upgraded `resolveBookMetadata` to check dedicated Supabase `public.books` first (verifying author lifespans in <15ms without external requests), with bundled `FEATURED_HERO_BOOKS` fallback and `HTTP 451` enforcement (originally also fixing the trailing slash on the legacy Gutendex fallback before its complete retirement in `ADR-080`).
  4. **Multi-Tier Content Streaming & Safe Mirror Redundancy (`src/app/api/books/content/route.ts`, `url-validator.ts` *(retired)*)**:
     - Tier 1: Check Supabase `public.books.content`. If non-empty, stream immediately with sub-30ms response times and zero external dependencies (`X-Bookarium-Source: supabase`) *(subsequently retired in `ADR-087` Item 6 — runtime reads now resolve directly from `bookContentLruCache` to private Cloudflare R2)*.
     - Tier 2: Multi-mirror upstream fallback (`www.gutenberg.org`, `aleph.gutenberg.org`, `gutenberg.readingroo.ms`) with `isSafeUpstreamUrl` anti-SSRF validation and redirect following for trusted mirrors *(retired under `ADR-084` in favor of strict private Cloudflare R2 streaming)*.
  5. **Enhanced Ingestion Pipeline (`scripts/ingest-catalog.js`)**:
     - Added `--with-content` flag (enabled by default for `--curated`) to fetch unabridged text from mirrors and generate both `supabase/seed_books.sql` and `supabase/seed_books_content.sql` *(retired)* with collision-free dollar-quoted literals (`$bookarium_txt_${id}$`) *(HTTP content scraping `--with-content` subsequently deprecated in favor of `npm run r2:sync` under `ADR-084`)*.
- **Consequences**:
  - Original plain-text PostgreSQL storage and external mirror fallback mechanisms (`Decision` items 1, 4, and 5) were later superseded and cleanly retired under `ADR-084` and `ADR-087` in favor of strict private Cloudflare R2 asset streaming (`txt.gz`, `.epub`, `.html.zip`).
  - Active `CATALOG_METADATA_COLUMNS` projection isolation and Supabase-backed regional `HTTP 451` gatekeeping (`Decision` items 2 and 3) continue protecting catalog queries and non-US reader routes with sub-15ms metadata verification and zero catalog text bloat.

## ADR-041: Declarative Copyright Subsystem Encapsulation & Unified Presentation Isolation
- **Status**: Superseded by ADR-036 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. Previously, copyright status calculations were scattered across 8 separate presentation components (`BookCard`, `BookPreviewModal`, `BookmarkCard`, `BookshelfRack`, `DownloadDrawer`, `BookshelfMobileModal`, `BookshelfSpine`, `NotebookView`). Each component manually subscribed to `useJurisdictionStore`, extracted author lifespans, executed `isBookPublicDomainInJurisdiction`, and formatted ad-hoc warning badges.
  2. This violated the Single Responsibility and DRY principles, creating maintenance friction whenever jurisdictional rules or badge styling changed.
  3. Territorial legal restriction notices lacked visual uniformity across components, and components like `DownloadDrawer` required complex inline logic to withhold download links under European Court of Justice (*GS Media*) and UK hyperlink communication case law.
- **Decision**:
  1. **Declarative Facade Hook (`src/hooks/useBookCopyright.ts`)**:
     - Introduced `useBookCopyright(book)` encapsulating jurisdiction subscription, public domain evaluation, restriction status (`isRestricted`, `isPublicDomain`), author lifespan extraction, and formatted reason strings into a clean declarative contract.
  2. **Unified Presentation Banner (`src/components/presentation/CopyrightNoticeBanner.tsx`)**:
     - Created a single, reusable component for rendering territorial copyright notices, public domain verification details, and statutory badges across card previews, download drawers, and modal views with accessible ARIA landmarks.
  3. **Refactored Presentation Layer**:
     - Refactored all 8 presentation components to delegate copyright logic strictly to `useBookCopyright` and visual notices to `CopyrightNoticeBanner`.
  4. **Domain Engine Extension (`src/lib/copyright-engine.ts`)**:
     - Added `partitionBooksByJurisdiction(books, countryCode)` to cleanly separate public domain volumes from restricted volumes in collection views.
  5. **Comprehensive Co-Located Testing**:
     - Added `src/hooks/useBookCopyright.test.ts` (100% branch/statement coverage) and `src/components/presentation/CopyrightNoticeBanner.test.tsx`.
- **Consequences**:
  - Encapsulation of legal logic in a single hook; zero duplicated copyright evaluation logic in presentation components.
  - Consistent visual language and accessibility for territorial notices across the application.
  - 100% adherence to international public domain copyright boundaries.

## ADR-043: Supabase PostgreSQL Query Statement Timeout Resolution via Estimated Planner Statistics
- **Status**: Superseded by ADR-038 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. In `src/lib/catalog/supabase-provider.ts`, catalog searches executed against Supabase PostgreSQL `public.books` (78,086 rows) were intermittently timing out with PostgreSQL error `57014 (canceling statement due to statement timeout)` during peak load.
  2. Investigation revealed that the queries requested `{ count: 'exact' }`, forcing PostgreSQL to perform expensive sequential scans across tens of thousands of rows on every search query to calculate an exact total count.
  3. Because Gutenberg catalog count queries only require pagination bounds rather than atomic precision for tens of thousands of books, exact row-counting wasted significant database CPU and risked statement-timeout catalog degradation.
- **Decision**:
  1. Switched `{ count: 'exact' }` to `{ count: 'estimated' }` on unfiltered and `hasQuotes` (`idx_books_with_quotes_popular`) browse queries in `supabase-provider.ts`.
  2. Switched selective multi-predicate filtered initial searches (`search`, `topic`, `languages`, `authorYearStart`, `authorYearEnd`) to `{ count: 'planned' }`, and omitted `{ count }` entirely on internal `backfillQuery` chunks (`{ includeCount: false }`) so PostgREST never runs duplicate `pgrst_source_count` (`LIMIT 1001`) scans on selective filters or fills.
  3. Added a B-Tree index on `min_author_birth_year` (`idx_books_author_birth_year` in `supabase/schema.sql`) alongside `idx_books_author_death_year` for server-side era bounds filtering *(subsequently upgraded to partial B-Tree indexes `WHERE ... IS NOT NULL` in `ADR-087` Item 6)*.
  4. Added `isStatementTimeoutError` (`SQLSTATE 57014` / `statement timeout`) fail-fast handling without retrying `executeInitialProbe`, propagated sanitized `HTTP 504` responses from `/api/books/route.ts`, and added `shouldRetryCatalogQuery` (`CatalogRequestError`) in `useBooks.ts` to block React Query retries on `504`, `AbortError` (`15,000ms`), `400`, and `429`.
- **Consequences**:
  - Catalog query latency dropped from `>3,000ms` (statement timeout) down to **`~275ms`** for unfiltered scans while eliminating duplicate PostgREST count scans on selective multi-filter `ORDER BY id DESC` queries.
  - True `8s` `57014` timeouts fail fast cleanly (`HTTP 504 no-store`) in a single request instead of compounding into 2x server probes + client retries.
  - Rock-solid primary Supabase catalog performance without degrading to upstream mirrors.

## ADR-045: Literary Notebook Dynamic Font-Reflow Deep Linking, Transparent Dialogs & Smart Reading Milestones
- **Status**: Superseded by ADR-019 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Literary Notebook Deep Linking Desynchronization**:
     - When scholars clicked "Read Passage" from the Literary Commonplace Notebook (`/notebook`) or selected an annotation inside the Reader Annotations Drawer, the reader route (`/read/[id]`) routinely failed to land on the correct passage or section.
     - Root causes:
       - The reader page (`src/app/read/[id]/page.tsx`) never inspected `useSearchParams()`. Navigating to `/read/[id]?chapter=X&page=Y` was completely ignored, causing the session to resume from the reader's last persisted reading position in `useReaderStore`.
       - Annotations stored a static `chapterPage` captured at note-creation time. When users subsequently modified font size or column width, text reflowed across page boundaries, shifting the highlighted quote to earlier or later pages.
       - The reading surface executed an unconditional `scrollTo({ top: 0 })` on page load, preventing targeted excerpts located below the fold from coming into view.
  2. **Modal Backdrops Visual Heaviness & Ancestor Transform Containment**:
     - Collection confirmation modals across Bookshelf Management, Bookmarks, Favorites, and Literary Notebook applied standard darkened scrim overlays that dimmed the background, creating unnecessary visual occlusion.
     - Additionally, `Modal.tsx` rendered inline within the view component tree rather than portaling to `document.body`, allowing ancestor CSS `transform` or `will-change: opacity, transform` declarations to establish a layout containing block that trapped `position: fixed inset-0` inside the full document scroll height instead of the screen viewport.
  3. **Unprotected Reading Ledger State Mutations**:
     - Deleting bookmarks in `BookmarksView` lacked confirmation, risking accidental loss of reading ledger entries.
     - Changing bookmark status to "Finished" on a volume read only partially (e.g. 45%) immediately and silently altered recorded progress to 100% without user confirmation.
- **Decision**:
  1. **Dynamic Font-Reflow Healing Engine (`src/app/read/[id]/page.tsx`)**:
     - Propagated `&annotationId=${ann.id}` through all notebook and drawer jump triggers.
     - In `BookReaderContent`, computed dynamic `initialPosition` by inspecting the Web Worker's parsed `chaptersWithPagination`:
       ```ts
       const foundIdx = chapter.pages.findIndex(p => p.includes(ann.selectedText));
       if (foundIdx !== -1) targetPage = foundIdx + 1;
       ```
     - Prioritized explicit URL navigation in `useReaderSession` via `initialPosition` option.
     - Wrapped client component export in `<React.Suspense fallback={<ReaderLoadingView />}>` for Next.js 16 client search params compliance.
  2. **Spotlight Centering & Focus Ring Pulse (`src/components/reader/ReaderSurface.tsx`)**:
     - Guarded page-turn `scrollTo({ top: 0 })` with `!targetAnnotationId`.
     - Automatically scrolled the targeted highlight into the vertical center of the viewport via `scrollIntoView({ behavior: 'smooth', block: 'center' })` and applied a temporary 2.5s focus pulse ring (`ring-2 ring-primary ring-offset-2 animate-pulse`) *(updated in `ADR-080` Items 119–120 to respect `resolveAccessibleScrollBehavior('smooth')` and `motion-reduce:animate-none`)*.
  3. **Portaled Viewport Isolation & Unified Transparent Non-Dimming Modal Surfaces (`src/components/ui/Modal.tsx`)**:
     - Portaled `Modal.tsx` directly into `document.body` via `createPortal(..., document.body)` with `data-no-swipe`, matching `BookshelfMobileModal.tsx` and `ReaderDrawerShell.tsx` so modal dialogs always center mathematically inside the active screen viewport (`100vw × 100vh`) regardless of scroll depth or ancestor animations.
     - Standardized `backdropClassName="bg-transparent backdrop-blur-none"` across all collection and confirmation modals (`BookshelfManageModals.tsx`, `BookmarksView.tsx`, `NotebookView.tsx`, `DeleteAnnotationModal.tsx`, and Clear Shelf / Clear Favorites in `src/app/page.tsx`) *(with standalone reader modal invocations in `BookReaderClient.tsx` subsequently applying `backdropClassName="bg-black/40 backdrop-blur-xs"` per `ADR-080` Item 120)*.
  4. **Smart Reading Milestones, Streamlined Header & Deletion Guardrails (`src/components/presentation/BookmarksView.tsx`, `src/config/views.config.ts`)**:
     - Streamlined the Bookmarks view header title to `"Bookmarks"` while retaining a single-line header subtitle (initially `"Pick up right where you left off across all your volumes."`, subsequently evolved in `ADR-080` Item 62 to the live volume counter `"You have ${counts.all} volume(s) in your reading ledger"`).
     - Implemented single-bookmark deletion confirmation modal.
     - Implemented smart "Mark as Finished" modal that intercepts status transitions when current progress is `< 100%`, informing the user that their reading ledger will advance to 100%, while bypassing confirmation for already-completed volumes.
- **Consequences**:
  - 100% accurate note navigation regardless of user font size, line height, column width, or viewport dimensions.
  - Zero jarring scroll resets when jumping directly to marginalia notes.
  - Guaranteed viewport-centered modal dialogs across mobile, tablet, and desktop at any scroll position, with non-intrusive transparent surfaces maintaining visual connection with underlying collections.
  - Protection against accidental data loss and accidental reading progress overwrite.
