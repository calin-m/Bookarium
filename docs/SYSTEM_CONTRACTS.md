# Bookarium System Contracts & Behavioral Invariants (AST-Compiled)

> **Auto-Generated Living Specification (Hub + `6` Modular Slices)**: This hub and its `docs/contracts/*.md` layer slices are 100% compiled by [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js) using [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js). Never edit these files directly — author `@scope`, `@invariant`, `@rationale` (`@why`), and `@adr` JSDoc tags in source files and run `npm run docs:contracts` (or `npm run docs:sync`).

While [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) (and its modular subsystem slices under `docs/architecture/`) maps structural topology and [`docs/DECISIONS.md`](DECISIONS.md) records historical architectural decisions, **`SYSTEM_CONTRACTS.md`** documents **code-level intent**: what each module owns, which invariants must never be broken, why non-obvious constraints exist, its live caller blast radius, and its co-located test contract.

---

## 📐 Writing Contract JSDoc Annotations

Annotate a module header (above imports or tagged `@module`) or an exported function/class/type directly in `src/` or `scripts/**/*.js`:

```ts
/**
 * @scope Intended ownership boundary and responsibilities for this module or symbol.
 * @invariant Hard rule, ordering constraint, or security guarantee that must never regress.
 * @invariant Additional repeatable @invariant tags become separate enforceable bullets.
 * @rationale Why the code is shaped this exact way (database index behavior, SSR races, browser quirks).
 * @adr ADR-070, ADR-080
 */
```

> **Zero-Debt Authoring Rule**: Prefer citing exported constant or symbol identifiers (e.g., `MAX_ANNOTATION_TEXT_LENGTH`, `PASSIVE_SYNC_COOLDOWN_MS`, `QUOTE_POOL_SETTLE_TIMEOUT_MS`) inside `@invariant` tags instead of duplicating mutable numeric literals, and update existing tags incrementally when modifying those modules.

---

## 📊 Contract Coverage Telemetry (Across All Executable Modules)

- **Total Scanned Executable Modules**: `472` (`src/**`, `scripts/**/*.js`, `next.config.ts`, `public/sw.js`)
- **Annotated Contract Modules**: `299` (**63.3%** coverage; `32` Tier-1 + `50` Tier-2 + `84` Tier-3 + `97` Tier-4 = `263` Protected)
- **Extracted Module Invariants**: `367`
- **Symbol-Level Contracts**: `1`
- **Pending Annotation Queue**: `173` *(auto-ranked below by AST blast radius & external boundary exposure)*

| Architectural Layer | Total Modules | Contracted | Pending | Coverage | Contract Slice |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Edge Proxy & API Routes** | `14` | `14` | `0` | 100.0% | [`contracts/edge-and-api.md`](contracts/edge-and-api.md) |
| **Domain Engines & Adapters** | `83` | `82` | `1` | 98.8% | [`contracts/domain-engines.md`](contracts/domain-engines.md) |
| **State Stores (Zustand)** | `10` | `10` | `0` | 100.0% | [`contracts/stores-and-workers.md`](contracts/stores-and-workers.md) |
| **React Hooks & Queries** | `59` | `38` | `21` | 64.4% | [`contracts/hooks-and-queries.md`](contracts/hooks-and-queries.md) |
| **Web Workers** | `2` | `2` | `0` | 100.0% | [`contracts/stores-and-workers.md`](contracts/stores-and-workers.md) |
| **App Router Pages & Layouts** | `47` | `33` | `14` | 70.2% | [`contracts/edge-and-api.md`](contracts/edge-and-api.md) |
| **UI & Feature Components** | `179` | `57` | `122` | 31.8% | [`contracts/ui-components.md`](contracts/ui-components.md) |
| **Config & Type Contracts** | `19` | `12` | `7` | 63.2% | [`contracts/stores-and-workers.md`](contracts/stores-and-workers.md) |
| **CLI Pipelines & Governance** | `59` | `51` | `8` | 86.4% | [`contracts/cli-and-governance.md`](contracts/cli-and-governance.md) |

---

## 🛡️ Active Behavioral Contracts & Invariants

Full per-module behavioral contracts (`299` contracted modules) are sharded across **6 focused layer slices** under `docs/contracts/*.md` for fast targeted reading:

| Slice Document | Architectural Layers | Contracted Modules | Scope Summary |
| :--- | :--- | :---: | :--- |
| [`contracts/edge-and-api.md`](contracts/edge-and-api.md) | Edge Proxy & API Routes, App Router Pages & Layouts | `47` | Edge middleware (`src/proxy.ts`), Next.js API & asset route handlers, `next.config.ts`, `public/sw.js`, and App Router layouts/pages. |
| [`contracts/domain-engines.md`](contracts/domain-engines.md) | Domain Engines & Adapters | `82` | Pure copyright, catalog, Gutenberg/EPUB, R2 client, CSP, offline IndexedDB, and cloud sync engines. |
| [`contracts/stores-and-workers.md`](contracts/stores-and-workers.md) | State Stores (Zustand), Web Workers, Config & Type Contracts | `24` | Client Zustand state stores, off-thread Gutenberg Web Worker, design/routing configs, and canonical TypeScript models. |
| [`contracts/hooks-and-queries.md`](contracts/hooks-and-queries.md) | React Hooks & Queries | `38` | TanStack Query hooks, Focus Reader controllers, offline/network hooks, and collection orchestration hooks. |
| [`contracts/ui-components.md`](contracts/ui-components.md) | UI & Feature Components | `57` | Contracted Focus Reader, Compendium, Account, Auth, Fellowship, and Catalog UI components. |
| [`contracts/cli-and-governance.md`](contracts/cli-and-governance.md) | CLI Pipelines & Governance | `51` | Gutenberg/R2/Wikidata/Quote CLI scripts, custom ESLint security rules, stateless SAST validators, and AST parsers. |

---

## 📋 AST-Prioritized Pending Contract Queue (173 Modules)

Unannotated modules ranked automatically by AST **fan-in blast radius** and **cross-boundary exposure** (`Supabase DB`, `RPC`, `/api/*`, `CustomEvent`/`BroadcastChannel`, `localStorage`/Cookies, `process.env.*`):

### High-Coupling Priority Candidates (49 Modules, Score >= 8)

| Priority Score | Module | Layer | Callers (Runtime / Type) | Cross-Boundary Touchpoints |
| :---: | :--- | :--- | :---: | :--- |
| `31` | [`src/config/catalog-filters.ts`](../src/config/catalog-filters.ts) | Config & Type Contracts | `15` / `1` | Pure / internal |
| `22` | [`src/components/presentation/Footer.tsx`](../src/components/presentation/Footer.tsx) | UI & Feature Components | `10` / `0` | Pure / internal |
| `22` | [`src/types/catalog.types.ts`](../src/types/catalog.types.ts) | Config & Type Contracts | `4` / `14` | Pure / internal |
| `16` | [`src/components/profile/ScholarIdentityLink.tsx`](../src/components/profile/ScholarIdentityLink.tsx) | UI & Feature Components | `8` / `0` | Pure / internal |
| `14` | [`src/components/profile/PublicProfileView.tsx`](../src/components/profile/PublicProfileView.tsx) | UI & Feature Components | `1` / `6` | Pure / internal |
| `14` | [`src/config/accolades-config.ts`](../src/config/accolades-config.ts) | Config & Type Contracts | `7` / `0` | Pure / internal |
| `13` | [`src/hooks/useTouchDevice.ts`](../src/hooks/useTouchDevice.ts) | React Hooks & Queries | `5` / `0` | Pure / internal |
| `12` | [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx) | UI & Feature Components | `2` / `0` | Pure / internal |
| `12` | [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx) | UI & Feature Components | `2` / `0` | Pure / internal |
| `12` | [`src/components/presentation/BookshelfRack.tsx`](../src/components/presentation/BookshelfRack.tsx) | UI & Feature Components | `2` / `0` | Pure / internal |
| `12` | [`src/components/presentation/bookshelf/BookshelfMobileModal.tsx`](../src/components/presentation/bookshelf/BookshelfMobileModal.tsx) | UI & Feature Components | `2` / `0` | Pure / internal |
| `12` | [`src/components/symposium/SymposiumInviteModal.tsx`](../src/components/symposium/SymposiumInviteModal.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `12` | [`src/components/ui/Alert.tsx`](../src/components/ui/Alert.tsx) | UI & Feature Components | `6` / `0` | Pure / internal |
| `11` | [`src/hooks/useAmbientDockScrollState.ts`](../src/hooks/useAmbientDockScrollState.ts) | React Hooks & Queries | `4` / `0` | Pure / internal |
| `11` | [`src/hooks/useNotebookMetadataResolver.ts`](../src/hooks/useNotebookMetadataResolver.ts) | React Hooks & Queries | `1` / `0` | Pure / internal |
| `10` | [`src/components/motion/ContentCrossfade.tsx`](../src/components/motion/ContentCrossfade.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx) | UI & Feature Components | `2` / `0` | Pure / internal |
| `10` | [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `10` | [`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `10` | [`src/components/presentation/NotebookView.tsx`](../src/components/presentation/NotebookView.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `10` | [`src/components/presentation/OfflineUnavailableNotice.tsx`](../src/components/presentation/OfflineUnavailableNotice.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/reader/ReaderShareModal.tsx`](../src/components/reader/ReaderShareModal.tsx) | UI & Feature Components | `2` / `0` | Pure / internal |
| `10` | [`src/components/ui/BrandLogo.tsx`](../src/components/ui/BrandLogo.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/ui/EditorialUnderlineTabs.tsx`](../src/components/ui/EditorialUnderlineTabs.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/ui/RemoveOfflineBookModal.tsx`](../src/components/ui/RemoveOfflineBookModal.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/ui/StarRating.tsx`](../src/components/ui/StarRating.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/hooks/useCatalogFilters.ts`](../src/hooks/useCatalogFilters.ts) | React Hooks & Queries | `1` / `3` | Pure / internal |
| `9` | [`scripts/generate-roadmap.js`](../scripts/generate-roadmap.js) | CLI Pipelines & Governance | `3` / `0` | Pure / internal |
| `9` | [`src/components/presentation/CollectionSortDropdown.tsx`](../src/components/presentation/CollectionSortDropdown.tsx) | UI & Feature Components | `3` / `3` | Pure / internal |
| `9` | [`src/components/reader/ReaderAnnotationsDrawer.tsx`](../src/components/reader/ReaderAnnotationsDrawer.tsx) | UI & Feature Components | `1` / `3` | Pure / internal |
| `9` | [`src/components/ui/RemoveCollectionBookModal.tsx`](../src/components/ui/RemoveCollectionBookModal.tsx) | UI & Feature Components | `4` / `1` | Pure / internal |
| `9` | [`src/hooks/useCursorTooltip.ts`](../src/hooks/useCursorTooltip.ts) | React Hooks & Queries | `3` / `0` | Pure / internal |
| `9` | [`src/hooks/useMobileViewSwipe.ts`](../src/hooks/useMobileViewSwipe.ts) | React Hooks & Queries | `3` / `0` | Pure / internal |
| `9` | [`src/hooks/usePersonalCollectionsController.ts`](../src/hooks/usePersonalCollectionsController.ts) | React Hooks & Queries | `1` / `0` | Pure / internal |
| `9` | [`src/hooks/useScrollDirection.ts`](../src/hooks/useScrollDirection.ts) | React Hooks & Queries | `3` / `0` | Pure / internal |
| `9` | [`src/hooks/useViewSwipeTransition.ts`](../src/hooks/useViewSwipeTransition.ts) | React Hooks & Queries | `3` / `0` | Pure / internal |
| `8` | [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `8` | [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `8` | [`src/components/presentation/CollectionEmptyState.tsx`](../src/components/presentation/CollectionEmptyState.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/presentation/HeroSearch.tsx`](../src/components/presentation/HeroSearch.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `8` | [`src/components/presentation/NotebookQuoteCard.tsx`](../src/components/presentation/NotebookQuoteCard.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `8` | [`src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx`](../src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx) | UI & Feature Components | `1` / `0` | Pure / internal |
| `8` | [`src/components/reader/DeleteAnnotationModal.tsx`](../src/components/reader/DeleteAnnotationModal.tsx) | UI & Feature Components | `3` / `0` | Pure / internal |
| `8` | [`src/components/ui/AmbientCapsuleDock.tsx`](../src/components/ui/AmbientCapsuleDock.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/BackToTop.tsx`](../src/components/ui/BackToTop.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/OfflineToggleIconButton.tsx`](../src/components/ui/OfflineToggleIconButton.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/SectionHeader.tsx`](../src/components/ui/SectionHeader.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/Textarea.tsx`](../src/components/ui/Textarea.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/TypewriterPlaceholder.tsx`](../src/components/ui/TypewriterPlaceholder.tsx) | UI & Feature Components | `3` / `2` | Pure / internal |

<details><summary>Standard & Leaf Modules Pending Optional Annotation (124 Modules)</summary>

| Priority Score | Module | Layer | Callers (Runtime / Type) | Cross-Boundary Touchpoints |
| :---: | :--- | :--- | :---: | :--- |
| `7` | [`scripts/generate-changelog.js`](../scripts/generate-changelog.js) | CLI Pipelines & Governance | `2` / `0` | Helpers: `scripts/lib/ast-parser.js` |
| `7` | [`src/hooks/reader/useReaderExitBookmark.ts`](../src/hooks/reader/useReaderExitBookmark.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `7` | [`src/hooks/reader/useReaderSpeech.ts`](../src/hooks/reader/useReaderSpeech.ts) | React Hooks & Queries | `1` / `2` | Leaf / pure |
| `7` | [`src/hooks/useCooldownTimer.ts`](../src/hooks/useCooldownTimer.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useMobileViewportCardFocus.ts`](../src/hooks/useMobileViewportCardFocus.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useVisualViewportKeyboard.ts`](../src/hooks/useVisualViewportKeyboard.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `6` | [`src/app/(app)/compendium/layout.tsx`](<../src/app/(app)/compendium/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/app/(app)/copyright/layout.tsx`](<../src/app/(app)/copyright/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/app/(app)/privacy/layout.tsx`](<../src/app/(app)/privacy/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/app/(app)/terms/layout.tsx`](<../src/app/(app)/terms/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/components/accolades/ExLibrisBookplate.tsx`](../src/components/accolades/ExLibrisBookplate.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `6` | [`src/components/account/AccountPublicProfileSection.tsx`](../src/components/account/AccountPublicProfileSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/account/AccountSymposiumSection.tsx`](../src/components/account/AccountSymposiumSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/BookGrid.tsx`](../src/components/presentation/BookGrid.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionBottomDock.tsx`](../src/components/presentation/CollectionBottomDock.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionFilterDrawer.tsx`](../src/components/presentation/CollectionFilterDrawer.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionFloatingSearch.tsx`](../src/components/presentation/CollectionFloatingSearch.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionToolbar.tsx`](../src/components/presentation/CollectionToolbar.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/ContentAdvisoryBanner.tsx`](../src/components/presentation/ContentAdvisoryBanner.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CopyrightNoticeBanner.tsx`](../src/components/presentation/CopyrightNoticeBanner.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/EditorialQuoteSection.tsx`](../src/components/presentation/EditorialQuoteSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/HeroFeaturedBook3D.tsx`](../src/components/presentation/HeroFeaturedBook3D.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/HomeOverlays.tsx`](../src/components/presentation/HomeOverlays.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/LiteraryQuotes.tsx`](../src/components/presentation/LiteraryQuotes.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/OpenBookLeftPageSpread.tsx`](../src/components/presentation/OpenBookLeftPageSpread.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/bookshelf/BookshelfSpine.tsx`](../src/components/presentation/bookshelf/BookshelfSpine.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/profile/ProfileShareModal.tsx`](../src/components/profile/ProfileShareModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/reader/ReaderHeader.tsx`](../src/components/reader/ReaderHeader.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/reader/TextHighlightPopover.tsx`](../src/components/reader/TextHighlightPopover.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `6` | [`src/components/ui/BottomSheetDrawerShell.tsx`](../src/components/ui/BottomSheetDrawerShell.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/ui/Pagination.tsx`](../src/components/ui/Pagination.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/config/literary-quotes.ts`](../src/config/literary-quotes.ts) | Config & Type Contracts | `3` / `0` | Leaf / pure |
| `6` | [`src/config/spine-styles.ts`](../src/config/spine-styles.ts) | Config & Type Contracts | `3` / `0` | Leaf / pure |
| `6` | [`src/hooks/reader/useReaderDrawers.ts`](../src/hooks/reader/useReaderDrawers.ts) | React Hooks & Queries | `1` / `1` | Leaf / pure |
| `6` | [`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts) | Domain Engines & Adapters | `1` / `0` | Leaf / pure |
| `5` | [`scripts/generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/generate-roadmap.js`, `scripts/lib/architecture/diagrams.js`, `scripts/lib/architecture/doc-syncers.js`, `scripts/lib/architecture/slice-builders.js`, `scripts/lib/ast-parser.js` |
| `5` | [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/lib/ast-parser.js` |
| `5` | [`scripts/generate-parser-docs.js`](../scripts/generate-parser-docs.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/lib/ast-parser.js` |
| `5` | [`src/components/reader/ReaderSubHeaderRibbon.tsx`](../src/components/reader/ReaderSubHeaderRibbon.tsx) | UI & Feature Components | `1` / `1` | Leaf / pure |
| `5` | [`src/hooks/reader/useHighlightAdjustSession.ts`](../src/hooks/reader/useHighlightAdjustSession.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderAnnotationActions.ts`](../src/hooks/reader/useReaderAnnotationActions.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderKeyboardShortcuts.ts`](../src/hooks/reader/useReaderKeyboardShortcuts.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderSurfaceAnnotations.ts`](../src/hooks/reader/useReaderSurfaceAnnotations.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useRowBookmarkController.ts`](../src/hooks/reader/useRowBookmarkController.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/useBookshelfCapacity.ts`](../src/hooks/useBookshelfCapacity.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `4` | [`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `4` | [`src/components/accolades/AccoladeCelebrationModal.tsx`](../src/components/accolades/AccoladeCelebrationModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/accolades/accolade-icons.ts`](../src/components/accolades/accolade-icons.ts) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountHabitsCard.tsx`](../src/components/account/AccountHabitsCard.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountIdentityCard.tsx`](../src/components/account/AccountIdentityCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/account/symposium/FellowshipInvitationsSubTab.tsx`](../src/components/account/symposium/FellowshipInvitationsSubTab.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/account/symposium/ReaderCircleSubTab.tsx`](../src/components/account/symposium/ReaderCircleSubTab.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/account/symposium/SymposiumPactsSubTab.tsx`](../src/components/account/symposium/SymposiumPactsSubTab.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/auth/GoogleBrandIcon.tsx`](../src/components/auth/GoogleBrandIcon.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/bookshelf/ReadingStatusSelector.tsx`](../src/components/bookshelf/ReadingStatusSelector.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../src/components/presentation/HeroFeaturedBook2DCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/StickyCatalogToolbar.tsx`](../src/components/presentation/StickyCatalogToolbar.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/bookshelf/BookshelfManageModals.tsx`](../src/components/presentation/bookshelf/BookshelfManageModals.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/bookshelf/BookshelfShelfControls.tsx`](../src/components/presentation/bookshelf/BookshelfShelfControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/profile/PrivateProfileNotice.tsx`](../src/components/profile/PrivateProfileNotice.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/profile/PublicProfileBookshelvesSection.tsx`](../src/components/profile/PublicProfileBookshelvesSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/GutenbergInfoModal.tsx`](../src/components/reader/GutenbergInfoModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderAnnotationCard.tsx`](../src/components/reader/ReaderAnnotationCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderControls.tsx`](../src/components/reader/ReaderControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderFloatingToolsPod.tsx`](../src/components/reader/ReaderFloatingToolsPod.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderLanguageDrawer.tsx`](../src/components/reader/ReaderLanguageDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderLoadingView.tsx`](../src/components/reader/ReaderLoadingView.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderSearchDrawer.tsx`](../src/components/reader/ReaderSearchDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderSpeechBar.tsx`](../src/components/reader/ReaderSpeechBar.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderTocDrawer.tsx`](../src/components/reader/ReaderTocDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/SpeechVoiceAndSpeedControls.tsx`](../src/components/reader/SpeechVoiceAndSpeedControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/reader/VolumeCompletionModal.tsx`](../src/components/reader/VolumeCompletionModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `4` | [`src/components/share/SocialSharePanel.tsx`](../src/components/share/SocialSharePanel.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/ui/Badge.tsx`](../src/components/ui/Badge.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/ui/PasswordStrengthMeter.tsx`](../src/components/ui/PasswordStrengthMeter.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/ui/Switch.tsx`](../src/components/ui/Switch.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/config/library-tokens.ts`](../src/config/library-tokens.ts) | Config & Type Contracts | `2` / `0` | Leaf / pure |
| `3` | [`scripts/generate-pwa-icons.js`](../scripts/generate-pwa-icons.js) | CLI Pipelines & Governance | `0` / `0` | Leaf / pure |
| `3` | [`scripts/generate-quality-report.js`](../scripts/generate-quality-report.js) | CLI Pipelines & Governance | `0` / `0` | Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/lib/ast-parser.js` |
| `3` | [`scripts/open-browser.js`](../scripts/open-browser.js) | CLI Pipelines & Governance | `0` / `0` | Leaf / pure |
| `3` | [`src/components/profile/PinnedAccoladesShelf.tsx`](../src/components/profile/PinnedAccoladesShelf.tsx) | UI & Feature Components | `1` / `1` | Leaf / pure |
| `3` | [`src/components/reader/ReaderHighlightAdjustOverlay.tsx`](../src/components/reader/ReaderHighlightAdjustOverlay.tsx) | UI & Feature Components | `1` / `1` | Leaf / pure |
| `2` | [`src/app/(app)/account/layout.tsx`](<../src/app/(app)/account/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/auth/confirm-deletion/layout.tsx`](<../src/app/(app)/auth/confirm-deletion/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/auth/verify/layout.tsx`](<../src/app/(app)/auth/verify/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/error.tsx`](<../src/app/(app)/error.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/not-found.tsx`](<../src/app/(app)/not-found.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(public)/error.tsx`](<../src/app/(public)/error.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(public)/not-found.tsx`](<../src/app/(public)/not-found.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/global-error.tsx`](../src/app/global-error.tsx) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/manifest.ts`](../src/app/manifest.ts) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountNarrationSubPanel.tsx`](../src/components/account/AccountNarrationSubPanel.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountSanctuaryVisibilityPanel.tsx`](../src/components/account/AccountSanctuaryVisibilityPanel.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountScholarBioField.tsx`](../src/components/account/AccountScholarBioField.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/auth/EmailSentView.tsx`](../src/components/auth/EmailSentView.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/motion/MotionReveal.tsx`](../src/components/motion/MotionReveal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/motion/StaggerGroup.tsx`](../src/components/motion/StaggerGroup.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/AdvancedFilterDrawer.tsx`](../src/components/presentation/AdvancedFilterDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CatalogMobileBottomDock.tsx`](../src/components/presentation/CatalogMobileBottomDock.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CatalogOfflineView.tsx`](../src/components/presentation/CatalogOfflineView.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CatalogTelemetryBadge.tsx`](../src/components/presentation/CatalogTelemetryBadge.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CollectionClearConfirmModal.tsx`](../src/components/presentation/CollectionClearConfirmModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CollectionTopPagination.tsx`](../src/components/presentation/CollectionTopPagination.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/LanguageSelector.tsx`](../src/components/presentation/LanguageSelector.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/NotablePassagesSpread.tsx`](../src/components/presentation/NotablePassagesSpread.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/bookshelf/BookshelfHeaderBar.tsx`](../src/components/presentation/bookshelf/BookshelfHeaderBar.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/notebook/NotebookFilterStrip.tsx`](../src/components/presentation/notebook/NotebookFilterStrip.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/notebook/NotebookVolumeGroup.tsx`](../src/components/presentation/notebook/NotebookVolumeGroup.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/notebook/QuickColorSwatchPopover.tsx`](../src/components/presentation/notebook/QuickColorSwatchPopover.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/profile/PublicProfileSymposiumsSection.tsx`](../src/components/profile/PublicProfileSymposiumsSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/profile/PublicProfileTelemetrySection.tsx`](../src/components/profile/PublicProfileTelemetrySection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/QuoteDeletePreview.tsx`](../src/components/reader/QuoteDeletePreview.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderDrawerBookmarkCard.tsx`](../src/components/reader/ReaderDrawerBookmarkCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderExitBookmarkModal.tsx`](../src/components/reader/ReaderExitBookmarkModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderFooter.tsx`](../src/components/reader/ReaderFooter.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderRowBookmark.tsx`](../src/components/reader/ReaderRowBookmark.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderSliderWithPresets.tsx`](../src/components/reader/ReaderSliderWithPresets.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/SpeechTransportControls.tsx`](../src/components/reader/SpeechTransportControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/ui/Card.tsx`](../src/components/ui/Card.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/config/translation-languages.ts`](../src/config/translation-languages.ts) | Config & Type Contracts | `1` / `0` | Leaf / pure |

</details>

---

## 🔒 Verification & Compliance

This living contract reference (`docs/SYSTEM_CONTRACTS.md` + `docs/contracts/*.md`) is compiled in **Pass 4** and validated bidirectionally in **Pass 5 of the 7-Gateway Quality Engine** (`npm run verify`, `npm run security:audit`) alongside Tier-1..Tier-4 protected module preservation and `ADR-XXX` cross-reference checks (`ADR-081`).
