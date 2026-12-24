# Archived ADRs 046–088 (Superseded / Retired / Historical)

[← Back to ADR Hub Index](../../DECISIONS.md)

> **Archived Historical Record**: These ADRs are preserved verbatim for historical context (*how the project used to work*). **Do not cite archived ADRs in code `@adr` tags** — Pass 5 enforces active-only `@adr` links pointing to canonical owners in `docs/decisions/`.

---

## ADR-046: Mobile Floating Bottom Capsule Dock, Adaptive Bottom Sheet Filters & 2-Column Catalog Density
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Mobile Vertical Thumb Zone & Reachability Friction**:
     - Squeezing catalog filter triggers, view mode switchers, and pagination into a sticky top toolbar (`StickyCatalogToolbar`) on mobile viewports (< 640px) forced repetitive, awkward thumb reaches into the upper screen zone and consumed valuable reading estate immediately below the fixed navigation bar.
  2. **Filter Drawer Usability on Small Screens**:
     - The desktop left-sliding filter sidebar (`AdvancedFilterDrawer`) felt clunky on mobile devices, displaying long vertically stacked rows that required extensive scrolling to reach filter actions.
  3. **Low Mobile Catalog Density**:
     - Single-column card layouts rendered ~702px-tall cards, permitting only ~0.8 books to be visible simultaneously on standard mobile viewports (e.g. 390×844), severely impeding catalog discovery.
  4. **Corner Button Tap Collisions**:
     - 26px touch targets for Favorite and Bookmark buttons in `BookCard` caused accidental clicks on the underlying book cover, inadvertently opening the full reader subsystem.
- **Decision**:
  1. **Floating Bottom Capsule Dock (`src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/CatalogMobileBottomDock.tsx`)**:
     - Segregated top sticky sub-header and floating bottom capsule dock presentation layers.
     - Preserved full-width sticky top sub-header with API status, roundtrip latency telemetry, and sticky pagination for desktop/tablet ($\ge$ 640px).
     - Introduced an ergonomic floating capsule dock centered at `fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] inset-x-0 mx-auto w-fit z-40` (subsequently extended across all screen resolutions with permanent `translate-y-0` ambient resting in `ADR-080` Items 32 & 35, retiring the standalone `BackToTop` FAB on `src/app/page.tsx`):
       - Search trigger (`mobile-dock-search-btn`), Filters trigger (`w-8 h-8 rounded-full`) with active count corner badge, View mode toggle (`Grid` / `Shelf`), Sort toggle (`descending` / `popular`), and built-in `[ ↑ Top ]` button with smooth scrolling.
  2. **Centered Bottom-Sheet Filter Drawer (`src/components/presentation/AdvancedFilterDrawer.tsx`)**:
     - Implemented as a bottom-sliding sheet (`BottomSheetDrawerShell`, standardized across all viewports as a centered `max-w-4xl max-h-[88dvh] rounded-t-2xl` bottom panel in `ADR-080` Item 34, retiring the legacy desktop `xl:` left sidebar) with sticky footer action buttons (`Reset All` & `Show Results`).
     - Compacted Eras and Subjects into multi-select chip clouds (`flex flex-wrap gap-1.5`), reducing drawer scroll height by >70%.
  3. **2-Column Responsive Mobile Catalog Grid (`src/components/presentation/BookGrid.tsx` & `BookCard.tsx`)**:
     - Configured 2-column mobile grid (`grid-cols-2 gap-3.5 sm:gap-6`), tripling mobile catalog density from 0.8 books to 4 visible books per screen.
     - Expanded corner button hitboxes to $\ge$44×44px via CSS pseudo-elements and added `e.stopPropagation()` to prevent cover click bubbling.
- **Consequences**:
  - Natural thumb-zone ergonomics for mobile catalog filtering and navigation.
  - Zero accidental reader launches during book curation.
  - Significantly enhanced catalog browse velocity and visual immersion.
  - 100% non-breaking desktop preservation.

## ADR-047: Atomic Filter Staging, Multi-Dimensional Touch-Chip Multi-Selection & Immediate Fetch Feedback Architecture
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Immediate Execution Database Thrash**:
     - Previously, every chip tap or selection inside `AdvancedFilterDrawer` triggered an immediate state setter, firing a separate network request to `/api/books` and the database for each filter change. Readers selecting an era, topic, format, and language generated 4 sequential database calls before even viewing results.
  2. **Single-Select Restriction on Multi-Dimensional Filters**:
     - Historical Literary Eras, Subjects/Categories, Languages, and Formats were restricted to single-selection radio choices or comboboxes. Readers could not cross-reference multiple eras (e.g. Victorian + Early 20th Century), multiple subjects (e.g. Philosophy + Science), or multiple formats (e.g. EPUB + Kindle MOBI).
  3. **Combobox Popup Window & Safari Zoom Blowout**:
     - Standard `<select>` dropdowns on mobile devices caused OS popup windows to protrude outside narrow screens or trigger involuntary 16px digital zoom blowouts on iOS Safari.
  4. **Perceived Show Results Latency**:
     - Due to React Query's `keepPreviousData` configuration, `isLoading` remained `false` while `isFetching` became `true` during filter updates. Because `src/app/page.tsx` only evaluated `isLoading`, the grid displayed the previous 16 books unchanged for ~980ms with zero visual feedback, causing readers to wonder whether their click on "Show Results" registered.
- **Decision**:
  1. **Staged (Draft) Execution Architecture (`src/components/presentation/AdvancedFilterDrawer.tsx`)**:
     - Buffer all filter selections locally within `draftEra`, `draftSort`, `draftTopic`, `draftLanguage`, and `draftFormat`.
     - Clicking chips or options mutates local draft state only, emitting 0 network requests.
     - Dynamic action button computes `stagedFilterCount` in real time, rendering `Show Results (N)`.
     - Clicking "Show Results" executes `onApplyFilters` atomically in a single render pass with `setPage(1)`, triggering exactly 1 database query.
     - Closing via backdrop click, `X`, or `Escape` safely discards uncommitted draft selections.
  2. **Responsive Multi-Select Touch Chips Across 4 Categories**:
     - Historical Literary Eras, Subjects & Categories, Languages, and Formats converted to accessible touch chips (`role="checkbox"`, `aria-checked`, with high-contrast inverted active styling `bg-foreground text-background border-foreground` without layout-shifting checkmark icons per `ADR-080` Item 50).
     - Each category features an "All" reset chip and live header count badges (`N selected`).
     - Sort Ordering preserved as single-select (`role="radio"` in `role="radiogroup"`), as sort directions are mutually exclusive by definition.
  3. **Spanning Author Year Bounds & Multi-Item Active Chips (`src/hooks/useCatalogFilters.ts`)**:
     - Multi-era selections compute bounding years: `authorYearStart = Math.min(...starts)` and `authorYearEnd = Math.max(...ends)` (e.g. Victorian [1800–1900] + Early 20th [1900–1928] spans [1800–1928]).
     - Active toolbar chips format intelligently: `"N Historical Eras"`, `"N Subjects"`, `"N Formats"`, `"N Languages"`.
  4. **PostgreSQL OR Union Search & Multi-Format Matching (`src/lib/catalog/supabase-provider.ts`)**:
     - Multi-subject queries transform into an OR union string (`philosophy or science`) using PostgreSQL `websearch` against the GIN-indexed `search_vector`.
     - Multi-format queries initially matched `formatsList.some(...)` *(subsequently replaced in `ADR-087` Item 5 with uniform pre-query `isSupportedR2MimeTypeFilter()` gating once `public.books.formats` was retired)*.
  5. **Immediate Visual Loading Feedback (`src/app/page.tsx`)**:
     - Updated `isDisplayLoading = isLoading || isFetching`. The instant the reader taps "Show Results", the catalog grid immediately transitions to the loading skeleton state, confirming query execution without delay.
- **Consequences**:
  - Reduced database query volume by >75% during filter customization.
  - Multi-dimensional catalog exploration across eras, genres, formats, and languages.
  - Instant tactile feedback when executing catalog queries.
  - Zero combobox clipping or iOS Safari zoom blowout across mobile and desktop viewports.
  - 100% co-located test coverage co-evolved across all affected components, hooks, and catalog providers.

## ADR-048: Catalog Filter Bar Top-Margin Scroll Docking, Segmented Split-Button Quick Clear & Show Results Smooth Navigation
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. **Premature Scroll Stop (`scroll-mt-32`)**:
     - Adding `scroll-mt-32` (`scroll-margin-top: 8rem` / 128px) to `#catalog-section` in commit `df63527` inadvertently caused `scrollIntoView({ block: 'start' })` to halt scrolling 128px before the catalog section reached the top of the viewport. This left the sticky filter bar floating ~76px below the top (leaving an awkward ~12px gap under the 64px fixed Navbar with the bottom of HeroSearch exposed), preventing the filter bar from docking cleanly at the top margin.
  2. **Multi-Tap Filter Reset Friction**:
     - When filters were active, clearing them required either opening the filter sidebar, tapping "Reset All", and tapping "Show Results" (3 taps across full-screen modals), or hunting for a small text link at the end of the chip row on desktop. Mobile users had no quick way to reset filters without opening the full bottom sheet modal.
  3. **Show Results Viewport Disconnect**:
     - When users opened the filter drawer from the top of the page, clicking "Show Results" closed the drawer but left the user staring at the Hero search banner, forcing them to manually scroll down to see the filtered books.
- **Decision**:
  1. **Top-Margin Scroll Docking Restoration (`src/app/page.tsx`)**:
     - Remove `scroll-mt-32` from `#catalog-section` while preserving `pt-12 pb-24 sm:pb-12` bottom clearance for the mobile capsule dock.
     - Smooth scrolling brings `#catalog-section` to the top of the viewport, pushing the filter bar past its trigger threshold and cleanly docking it flush at `top-16` (under Navbar) or `top-0` (when Navbar auto-hides).
  2. **Segmented Split-Button Quick Clear (`src/components/presentation/StickyCatalogToolbar.tsx`)**:
     - When `activeFilterCount > 0`, transform the filter button into a segmented split-capsule `[ ⚡ Filters (N) | ✕ ]` on the top sticky toolbar (while the bottom capsule dock uses a compact `32px × 32px` circular icon trigger with an active count badge per `ADR-080` Item 33).
     - The `✕` button resets all active filters via `onClearAllFilters()` in 1 tap with `e.stopPropagation()` and distinct touch hitboxes.
     - When `activeFilterCount === 0`, automatically revert to the standard single button `[ ⚡ Filters ]`.
  3. **Unified Smooth Scroll on "Show Results" & "Clear All" (`src/app/page.tsx`)**:
     - Wrap `onApplyFilters` and `onResetAll` in `page.tsx` with `scrollToCatalogSection()`, ensuring the page smoothly glides to `#catalog-section` whenever filters are applied or cleared, immediately presenting the Page 1 results to the user.
- **Consequences**:
  - Consistent, polished scroll mechanics across all catalog actions (pagination, view mode, page size, filter application, and filter reset).
  - 1-tap instant filter clearing on desktop and mobile without opening modals.
  - Zero dead space or manual scrolling required after applying filters.
  - 100% test coverage with zero regressions across all 169 test suites.

## ADR-049: Unified Collection Toolbar, Strict 2-Row Mobile Ergonomics, Multi-Shelf Pagination & Viewport-Aware Scroll Architecture
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Inconsistent Collection Controls & Visual Fragmentation**:
     - User personal collections (Bookshelf, Favorites *(consolidated as a virtual shelf inside Bookshelf in `ADR-080` Item 130)*, Bookmarks, and Notebook) each used divergent control primitives. Bookshelf and Favorites used a detached standalone `CollectionSearchBar` floating above separate rows; Bookmarks used an unstyled sub-bar; and Notebook featured an integrated card container (`bg-card border border-border rounded-xl shadow-booksaw`).
  2. **Mobile Multi-Row Control Wrap (3+ Rows)**:
     - On vertical mobile screens (<640px and narrow 320px–390px viewports), sorting dropdowns, top pagination indicators, mode toggles, and search badges routinely wrapped across 3 lines. This pushed book racks and cards far down the viewport and created cluttered thumb-zone ergonomics.
  3. **Bookshelf Vertical Bloat & Desktop Shelf Density**:
     - On desktop monitors, rendering all user bookshelves in a single long scroll created unbounded vertical height when users created many custom shelves. Displaying 2 shelves per page on desktop while maintaining 1 shelf per page on mobile creates an optimal balance between density and visual breathing room.
  4. **Jarring Blind Scroll Resets on Pagination**:
     - Changing pages on collections previously either did not scroll at all (leaving users stranded at the bottom of the page) or executed blind `window.scrollTo({ top: 0 })` resets that threw users all the way to the top of the browser window, requiring them to repeatedly scroll back down to interact with the next shelf or page.
- **Decision**:
  1. **Unified `CollectionToolbar` Component (`src/components/presentation/CollectionToolbar.tsx`)**:
     - Standardized all 4 collection views on the Notebook workbench card aesthetic (`bg-card border border-border rounded-xl shadow-booksaw`).
     - Encapsulates search input, clear button with `Esc` shortcut, match counter badge (`X / Y`), sort dropdown, and arbitrary `extraControls` (with top pagination and redundant volume count labels subsequently retired in `ADR-080` Item 26 in favor of bottom `<Pagination />` controls, and `hiddenOnMobile` `hidden sm:flex` enabled on `< 640px` where `CollectionBottomDock` serves mobile controls per `ADR-080` Item 31).
     - On desktop ($\ge$md), smoothly collapses into a single horizontal toolbar.
  2. **Compact `CollectionSortDropdown` & Responsive Controls (`src/components/presentation/CollectionSortDropdown.tsx`)**:
     - Reduced mobile minimum width from `150px` to `125px` with `py-1.5` padding.
     - Preserved `text-base sm:text-xs` font sizing on mobile inputs to eliminate iOS Safari automatic zoom blowouts while maintaining tight visual proportions.
     - In `NotebookView`, the view-mode switcher was subsequently refined into a compact `32px × 32px` icon-only animated toggle (`Layers` / `Clock`) in `ADR-080` Item 32.
  3. **Responsive Multi-Shelf Pagination & Page-Size Strategy (`src/app/page.tsx`)**:
     - Configured responsive page sizing: 2 physical bookshelves per page dynamically coupled to viewport spine capacity via `useBookshelfCapacity` (`bookshelfPageSize = shelfCapacity * 2`: 12 on mobile, 20 on tablet, 28 on laptop, 36 on desktop per `ADR-080` Item 34).
     - Bookshelf pagination configured dynamically (`shelfCapacity * 2` in Shelf mode vs. `12` mobile / `24` desktop books per page in Book Cards grid mode after Favorites consolidation in `ADR-080` Item 130). *(Previously split across Bookshelf and standalone 12/24 Favorites tab pagination.)*
  4. **Viewport-Aware Smart Smooth Scroll Engine (`src/lib/scroll-utils.ts`)**:
     - Created `smartScrollToContent(elementId, { offsetTop, behavior })`:
       - Measures element top relative to the viewport via `getBoundingClientRect()`.
       - If the content top is already comfortably visible within the top quarter of the viewport, scrolling is gracefully skipped to avoid disorientation.
       - If the content is out of view (e.g., scrolled past or below the fold), smoothly scrolls the target element into view with configurable header clearance (`offsetTop: 80`).
  5. **Deterministic Multi-Attribute Book Sorting (`src/lib/book-sorting.ts`)**:
     - Pure computational utility sorting books across neutral bidirectional dimensions (`Date Added`, `Date Read`, `Date Annotated`, `Title`, `Author`, `Progress`, `Popularity`, `Quote Count`, and `Downloaded` offline filter).
- **Consequences**:
  - Seamless, unified visual identity across all personal collection hubs.
  - Complete elimination of 3-row layout wrapping on all mobile form factors down to 320px.
  - Ergonomic page transitions that maintain user context without disruptive full-page jumps.
  - 100% authentic co-located test coverage across 175 test suites with zero regressions.

## ADR-050: Mobile Catalog Dock Inactivity Auto-Fade (1.4s), Biomechanical Touch-Swipe Ergonomics (Zero False Negatives) & Directional View Slide Transitions
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Mobile Floating Bottom Capsule Dock Visual Obstruction**:
     - On mobile screens, when users scrolled past 300px on the Catalog view, the floating bottom capsule dock (`[data-testid="mobile-catalog-dock"]`) was permanently rendered at full opacity. While convenient for quick navigation, keeping the dock continuously visible blocked reading content and book cards during prolonged browsing.
  2. **High Touch-Swipe False Negative Rate on Mobile**:
     - Swiping horizontally across top-level views (Catalog $\leftrightarrow$ Bookshelf $\leftrightarrow$ Notebook $\leftrightarrow$ Bookmarks $\leftrightarrow$ Account; *previously included standalone `Favorites` before `ADR-080` Item 130*) previously suffered from frequent dropped gestures ("swipes not registering").
     - The previous `dominanceRatio` of 1.8 required swipe angles $< 29^\circ$. Natural one-handed thumb gestures pivot around the base joint (carpometacarpal joint) and trace an arc between $30^\circ$ and $38^\circ$, causing natural thumb swipes to be silently discarded.
     - Deliberate, casual swipes taking slightly over 500ms were cut off by `maxDurationMs: 500`, and short agile flicks under 50px were rejected by `minDistancePx: 50`.
     - Mobile browsers (iOS Safari and Android Chrome) could intercept or cancel horizontal drag gestures mid-flight without explicit CSS `touch-action: pan-y`.
  3. **Visual Disconnect on View Transitions**:
     - When swiping between views, the view switched instantly with a generic static micro-fade (`translateY(4px)`), lacking visual feedback aligned with the user's physical horizontal swipe direction.
- **Decision**:
  1. **Hardware-Accelerated Inactivity Auto-Dimming (`src/components/presentation/StickyCatalogToolbar.tsx`, `src/hooks/useAmbientDockScrollState.ts`)**:
     - Added `mobileDockIdleTimeoutMs?: number` (default `1400`ms on `StickyCatalogToolbar`, while shared `useAmbientDockScrollState` defaults to `1600`ms for non-catalog collection docks; extracted in `ADR-080` Item 41).
     - Integrated passive scroll listener tracking with `isIdle` state. Scrolling immediately restores `opacity-100` (`duration-150 ease-in`). After `1,400ms` (Catalog) or `1,600ms` (Collections/Account) of scroll inactivity (or at the top of the page per `ADR-080` Item 35), the ambient dock (`AmbientCapsuleDock.tsx`) smoothly dims to `opacity-30 hover:opacity-100 focus-within:opacity-100` (`duration-400 ease-out`).
     - Added safety guards preventing dimming while the filter drawer is open (`!isFiltersOpen`), while hovered (`isHovered`), or while focused (`focus-within:opacity-100`).
     - Transitioning strictly on `opacity` avoids layout reflows and reduces compositor work to zero when idle.
  2. **Biomechanical Gesture Ergonomics & Zero-Dropped Swipes (`src/hooks/useMobileViewSwipe.ts`, `src/hooks/useTouchDevice.ts`)**:
     - Relaxed `dominanceRatio` from `1.8` to `1.25` ($\arctan(1/1.25) \approx 38.6^\circ$), natively accommodating ergonomic thumb arcs while reliably separating horizontal swipes from vertical scrolling ($|\Delta X| \ge 1.25 \times |\Delta Y|$).
     - Extended `maxDurationMs` from `500ms` to `650ms` for relaxed, deliberate swipes.
     - Lowered `minDistancePx` from `50px` to `40px` for immediate, light flick registration.
     - Kept `edgeDeadZonePx` at `20px` to prevent bezel-adjacent swipe rejection while protecting against native iOS Safari back/forward history navigation.
     - Gated swipe activation strictly on mobile and tactile devices (`isSwipeEnabled = (isMobile || isTouchDevice) && !isAnyModalActive`, where `useTouchDevice` checks `(pointer: coarse)` or `maxTouchPoints > 0` within `<= 1366px`), keeping touch swipes disabled on non-tactile desktop PCs (`> 1366px`, `pointer: fine`).
     - Added `handleTouchCancel` to reset gesture state upon system interruptions.
     - Added `onSwipeDirection?: (direction: 'forward' | 'backward') => void` and `lastSwipeDirection: 'forward' | 'backward' | null`.
  3. **Mobile Browser Touch Protection (`src/app/page.tsx`)**:
     - Added `touch-pan-y` to the root container, declaring native vertical scroll intent and preventing mobile browser engines from canceling horizontal touch events.
     - Wired `onTouchCancel={handleTouchCancel}` into the root container.
  4. **Smooth Directional Animated Slide Transitions Across Tactile Swipes & Header Tab Selections (`src/app/globals.css`, `src/app/page.tsx`)**:
     - Defined `@keyframes viewSlideInFromRight` and `@keyframes viewSlideInFromLeft` (`360ms cubic-bezier(0.22, 1, 0.36, 1)` inside `@media (max-width: 1366px), (pointer: coarse)` and `0ms` instant switch on `> 1366px` non-tactile desktop PCs).
     - Added utility classes `.animate-view-slide-left` (slides in from right on forward transition) and `.animate-view-slide-right` (slides in from left on backward transition).
     - Wrapped active views in `page.tsx` with `[data-view-transition-stage="true"]`: both horizontal touch swipes (on tactile viewports) and `Navbar` tab clicks/taps (via `NAVBAR_TRANSITION_ORDER` per `ADR-080` Item 54) apply `.animate-view-slide-left` / `.animate-view-slide-right` when entering or switching between collections (`Catalog` $\to$ `Bookshelf` $\leftrightarrow$ `Notebook` $\leftrightarrow$ `Bookmarks`, *previously also including standalone `Favorites` before `ADR-080` Item 130*), settle to a clean resting container (`''`) on `onAnimationEnd`, and execute an asymmetric `0ms` zero-animation switch (`swipeDirection = null`, `isTransitioning = false`) when returning to `Catalog` so subsequent `Catalog` $\to$ `Bookshelf` transitions replay reliably.
     - Included full compliance with `@media (prefers-reduced-motion: reduce)`.
  5. **Co-Located Behavioral Tests & Verification**:
     - Expanded `src/hooks/useMobileViewSwipe.test.ts` to 15 unit tests covering thumb arcs, deliberate duration, light flicks, dead-zone thresholds, `onSwipeDirection`, and `handleTouchCancel`.
     - Updated `src/app/page.test.tsx` asserting application of directional slide animation classes across mobile (`375px`), tactile tablet (`1142px`, `pointer: coarse`), and non-tactile desktop PC (`1920px`, `pointer: fine`) viewports, plus repeatable `Catalog` $\leftrightarrow$ `Bookshelf` cycles.
     - Confirmed live behavior on mobile viewport (390×844) using Chrome DevTools MCP.
- **Consequences**:
  - Unobstructed, distraction-free reading on mobile catalog views with instant control wake-up.
  - Effortless, forgiving touch navigation with zero dropped swipes from natural curved thumb movements.
  - Smooth, tactile visual continuity across all top-level view switches.
  - 100% test pass rate maintained across all 175 test suites with zero regressions.

## ADR-051: Continuous Circular Carousel Navigation, Scoped Tactile Media Queries & Cross-Route Directional Slide Handoff
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Post-Swipe Delayed Repaint Artifact ("Draws Back In")**:
     - During horizontal swipe navigation on mobile and tactile tablets, child elements carrying `className="animate-page-turn"` (`#book-grid-content`, `[data-testid="shelf-content-container"]`, `#notebook-content-anchor`, `bookmarks-filter`) had their animation overridden with `animation: none !important` via a parent transition selector.
     - When the parent slide finished, removing the parent transition class unsuppressed the child. Under the W3C CSS Animations Level 1 specification, changing `animation-name` from `none` back to `pageTurnFade` caused the browser to immediately launch the child animation (`opacity: 0 -> 1` and `translateY(4px) -> 0`), making content directly under the static/slid search and filter toolbars abruptly flash transparent and lift back up into view.
  2. **Boundary Clamping & Asymmetrical Navigation**:
     - `useMobileViewSwipe.ts` strictly clamped the active view index between `0` and `length - 1`, dead-ending at Catalog on the left and Account on the right without circular wrap-around.
  3. **Cross-Route Animation Gap**:
     - Transitioning between the main library page (`/`) and Account (`/account`) performed full Next.js page route changes (`router.push`), losing touch swipe direction state and mounting the destination page statically without horizontal slide transitions.
- **Decision**:
  1. **Scoped Tactile & Tablet Media Query (`@media (max-width: 1366px), (pointer: coarse)`) for Zero-Repaint View Transitions & Clean Containing Blocks (`src/app/globals.css`)**:
     - Removed the fragile descendant suppression rule (`.animate-view-slide-left .animate-page-turn`).
     - Scoped `[data-view-transition-stage="true"] .animate-page-turn { animation: none !important; transform: none !important; opacity: 1 !important; will-change: auto !important; }` inside `@media (max-width: 1366px), (pointer: coarse)` (expanded from `767px` in `ADR-080` Item 54 to encompass phones, iPads, Android tablets, Surface devices, and touchscreen laptops, plus `@media (prefers-reduced-motion: reduce)`), and normalized `100%` keyframes in `pageTurnFade`, `viewSlideInFromRight`, and `viewSlideInFromLeft` to `transform: none;`.
     - On mobile and tactile screens (`<= 1366px` or `pointer: coarse`), the `360ms` horizontal slide is the single motion driver on `[data-view-transition-stage="true"]`. View content renders at 100% opacity from frame 0 and moves as one solid unit with zero post-slide redraws, zero lingering GPU containing blocks, and zero upward jumps, while the Book Reader (`/read/[id]`, which does not sit inside `[data-view-transition-stage="true"]`) preserves its `180ms` `.animate-page-turn` page flip across all devices.
     - Non-tactile desktop PCs (`> 1366px` with `pointer: fine`) execute `0ms` outer view switches (`animation: none` on `.animate-view-slide-left` / `.animate-view-slide-right` outside the media query) and preserve smooth `180ms` inner `pageTurnFade` (`.animate-page-turn`) for collection entry, pagination, filter changes, and `ContentCrossfade` transitions.
  2. **Continuous Circular Carousel Navigation (`src/hooks/useMobileViewSwipe.ts`)**:
     - Added `wrapAround: true` by default to `MobileViewSwipeConfig`.
     - Swiping left on Account (index 5) wraps forward to Catalog (index 0).
     - Swiping right on Catalog (index 0) wraps backward to Account (index 5).
  3. **Cross-Route Directional Slide Handoff (`src/app/page.tsx`, `src/app/account/page.tsx`)**:
     - Synchronized gesture navigation between `/` and `/account` by passing `?dir=forward` or `?dir=backward`.
     - Mounted pages read `dir` from `searchParams` on mount to trigger `animate-view-slide-left` or `animate-view-slide-right`.
     - When the slide finishes (`onAnimationEnd`), `isTransitioning` settles to `false` and the `?dir` query parameter is cleanly stripped from the URL via `window.history.replaceState`.
  4. **Strict Co-Located Test Coverage**:
     - Updated `useMobileViewSwipe.test.ts`, `page.test.tsx`, and `account/page.test.tsx` asserting wrap-around gestures, URL parameter handoff, animation class application, and clean `animationEnd` settling.
- **Consequences**:
  - Completely frictionless, 60fps circular navigation across all 6 mobile views.
  - Zero post-slide repaint, redraw, or upward jumping artifacts under toolbars/filters.
  - Consistent visual slide continuity across route boundaries without layout jumps.
  - 100% test pass rate maintained across all 175 test suites.

## ADR-052: Full-Surface Tactile Mobile Swiping, Unbiased Button/Link Gesture Tracking & Synthetic Click Cancellation
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Overzealous Touch Suppression**:
     - `useMobileViewSwipe.ts` previously aborted any touch beginning on `button` or `a` elements (`touchStartRef.current = null`).
     - On mobile screens where book cards, action buttons ("Read", "Get", Favorite, Bookmark), and toolbars occupy a majority of viewport surface, initiating horizontal swipe gestures frequently failed because user thumbs landed on or near interactive buttons.
  2. **Mechanical Tap vs. Swipe Differentiation**:
     - Stationary taps ($\Delta X \approx 0$, duration $< 200\text{ms}$) are mechanically distinct from deliberate horizontal swipes ($|\Delta X| \ge 40\text{px}$, dominance ratio $\ge 1.25$). Suppressing swipes at `touchstart` before displacement could be evaluated was unnecessarily restrictive.
  3. **Viewport Scope Restriction**:
     - Touch handlers in `src/app/page.tsx` and `src/app/account/page.tsx` were bound to `<main>` instead of the outer full-viewport wrapper `div`, preventing swipe initiation from the top navigation bar or whitespace margins.
- **Decision**:
  1. **Unbiased Touch Initiation (`src/hooks/useMobileViewSwipe.ts`)**:
     - Removed `button` and `a` from the `touchstart` target suppression check, allowing swipe displacement tracking to initiate anywhere across book cards, toolbars, and action surfaces.
     - Preserved mandatory suppression on text form fields (`input`, `textarea`, `select`), active modals (`[role="dialog"]`), and horizontal carousels (`[data-no-swipe]`).
  2. **Synthetic Click Cancellation on Valid Swipes**:
     - On `touchend`, when a valid swipe is detected, `if (e.cancelable) e.preventDefault()` is invoked, ensuring mobile browsers do not fire synthesized `click` events on release after a swipe across buttons.
     - Stationary taps ($|\Delta X| < 40\text{px}$) do not trigger swipe transitions, allowing native button and link clicks to proceed with zero lag.
  3. **Full-Viewport Root Touch Binding (`src/app/page.tsx`, `src/app/account/page.tsx`)**:
     - Relocated `onTouchStart`, `onTouchEnd`, and `onTouchCancel` along with `touch-pan-y` to the root `div` wrappers, allowing natural swipes to start anywhere on the screen including the top navigation bar.
  4. **Horizontal Carousel Protection (`BookmarksView.tsx`, `NotebookView.tsx`)**:
     - Added `data-no-swipe` to horizontally scrolling chip and filter rows to ensure internal scrolling remains fully isolated from view transitions.
- **Consequences**:
  - Full-surface, responsive mobile swiping across all views without "dead zones".
  - 100% preservation of button and link click functionality for stationary taps.
  - Zero accidental button activations when swiping across book cards.
  - Zero test regressions across all test suites.

## ADR-054: Root Body Modal Portaling, Clean Transform Keyframes, Transparent Collection Modals & Dual-Surface Speech Bar Isolation
- **Status**: Superseded by ADR-018 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Containing Block Clipping on `position: fixed` Modals**:
     - Under the W3C CSS Transforms specification, any ancestor element with a non-`none` `transform` or `will-change: transform` establishes a local containing block for `position: fixed` descendants, clipping modals to the scrolled section rather than the browser viewport.
  2. **Modal Backdrop & Bookmarks Heading Consistency**:
     - Collection confirmation dialogs across Bookshelf, Favorites, Bookmarks, and Notebook required a unified non-dimmed backdrop (`backdropClassName="bg-transparent backdrop-blur-none"`), and the Bookmarks section header needed to be streamlined to `"Bookmarks"`.
  3. **Read-Aloud Speech Bar Corner Morphing Artifact**:
     - `ReaderSpeechBar.tsx` rendered both the Expanded Toolbar (`rounded-2xl`) and Minimized Pill (`rounded-full`) on the same DOM container with `transition-all duration-300`, causing the browser to interpolate border radii alongside flexbox layout collapses during minimize/maximize transitions.
- **Decision**:
  1. **Root Body Modal Portaling & Swipe Guard (`src/components/ui/Modal.tsx`)**:
     - Portaled `Modal` directly to `document.body` via `createPortal(..., document.body)` with `data-no-swipe`, guaranteeing true viewport centering immune to parent transforms and preventing accidental mobile view swipes while a dialog is open.
  2. **Clean Transform Keyframes (`src/app/globals.css`)**:
     - Normalized `100%` keyframes across `pageTurnFade`, `viewSlideInFromRight`, and `viewSlideInFromLeft` to `transform: none;` and added `will-change: auto !important;` in mobile and reduced-motion scopes.
  3. **Unified Transparent Collection Modals & Bookmarks Header (`BookmarksView.tsx`, `NotebookView.tsx`, `DeleteAnnotationModal.tsx`, `page.tsx`, `views.config.ts`)**:
     - Standardized `backdropClassName="bg-transparent backdrop-blur-none"` across collection modals *(standalone reader modal callers in `BookReaderClient.tsx` subsequently apply `bg-black/40 backdrop-blur-xs` per `ADR-080` Item 120)* and simplified the Bookmarks view title to `"Bookmarks"`.
  4. **Dual-Surface Speech Bar Isolation (`src/components/reader/ReaderSpeechBar.tsx`)**:
     - Separated the Expanded (`key="speech-expanded"`, `rounded-2xl`) and Minimized (`key="speech-minimized"`, `rounded-full`) states into distinct `<motion.div>` surfaces inside `<AnimatePresence mode="wait" initial={false}>` with a crisp 150ms scale/opacity transition (`scale: 0.94 -> 1`) and scoped color-only CSS transitions (`transition-[background-color,border-color,box-shadow]`).
- **Consequences**:
  - Viewport-centered modals across all scrolled states and view transitions with zero clipping.
  - Crisp, artifact-free 150ms Read-Aloud minimize/restore transitions on mobile, tablet, and desktop.
  - Consistent transparent modal presentation across all personal collection views.

## ADR-056: Non-Breaking Tailwind CSS v4 Oxide Migration & Zero-Vulnerability Supply-Chain Overrides (`tinyglobby`)
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. **Dormant Transitive Glob Dependencies (`GHSA-vfj7-8cjw-p6xm`)**:
     - Legacy file-globbing libraries (`braces@3.0.3`, `micromatch@4.0.8`, `fast-glob@3.3.3`, and `chokidar@3.6.0`) triggered 7 high-severity `npm audit` warnings due to stack-exhaustion regular expression patterns in `braces`.
     - These packages entered the dependency graph strictly via two `devDependencies`: `tailwindcss@3.4.19` and `@next/eslint-plugin-next@16.4.3`.
  2. **Zero-Regression Styling Requirement**:
     - Bookarium relies on an extensive custom editorial theme in `tailwind.config.ts` (`booksaw`, `paper` [unused palette subsequently pruned alongside `accordion-*` keyframes in `ADR-080` Item 120], `shelf` palettes, custom `shadow-booksaw` / `shadow-spine` elevations, class-based `.dark` and `.sepia` themes) and 177 co-located test suites. Upgrading to Tailwind CSS v4 must preserve 100% visual and behavioral parity without rewriting component class names.
- **Decision**:
  1. **Tailwind CSS v4 Oxide Engine with `@config` Bridge, Cross-Theme Border Harmonization & `tailwind-merge` Parity (`src/app/globals.css`, `postcss.config.mjs`, `src/lib/utils.ts`, `src/components/presentation/BookCard.tsx`)**:
     - Upgraded `tailwindcss` to `^4.3.3` with `@tailwindcss/postcss@^4.3.3` (removing legacy `autoprefixer`, as LightningCSS handles vendor prefixing natively).
     - Linked the existing `tailwind.config.ts` via `@import "tailwindcss"; @config "../../tailwind.config.ts";` and declared `@custom-variant dark (&:where(.dark, .dark *));` in `src/app/globals.css`.
     - Added Preflight v3 parity rules inside `@layer base` (`border-color: var(--border, currentColor)` on universal selectors and `cursor: pointer` on enabled buttons) and replaced `@apply` custom token usages with explicit CSS rules.
     - Configured `extendTailwindMerge` in `src/lib/utils.ts` with Tailwind v4 (`xs`, `2xs`) and custom design-token shadow classes (`booksaw`, `booksaw-hover`, `book`, `book-hover`, `modern-sm`, `modern-md`, `modern-hover`, `spine`, `shelf-ledge`) so `cn()` properly strips base `shadow-xs` overrides.
     - Standardized borders across `Light`, `Sepia`, and `Dark` themes (`BookCard.tsx`, `/account`, `SymposiumInviteModal.tsx`, `/u/[username]`, `/privacy`) to solid `border-border`, restored `bg-muted dark:bg-secondary/30` on the `BookCard` cover pedestal, added `border-border` to top-right floating action buttons, and eliminated all vanishing fractional `border-border/60..80` and dormant `border-primary/20..30` modifiers.
  2. **Supply-Chain `tinyglobby` Override (`package.json`)**:
     - Added `"fast-glob": "npm:tinyglobby@^0.2.17"` to `package.json` `"overrides"`, routing `@next/eslint-plugin-next`'s `globSync(rootDir, { onlyDirectories: true })` call to `tinyglobby` (`fdir` + `picomatch`) and completely removing `braces`, `micromatch`, and `chokidar@3` from `node_modules`.
- **Consequences**:
  - `npm audit` reports **0 vulnerabilities** across both production and development dependency trees, reducing `node_modules` by 46 legacy packages.
  - Faster CSS compilation via Tailwind v4's Rust Oxide engine with 100% visual and test parity across all 177 test suites and all three reading atmospheres (`Light`, `Sepia`, `Dark`).

## ADR-057: App Router Route Handler Type Isolation, Upstream Mirror Header Defensiveness, and Webpack Build Stability
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. **Next.js 16 App Router Route Handler Type Isolation (`TS2344`)**:
     - Next.js strictly requires that App Router `route.ts` modules only export valid HTTP request handlers (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`, `HEAD`, `OPTIONS`) and route segment options.
     - Exporting utility functions like `sanitizeRedirectPath` directly from `src/app/auth/callback/route.ts` caused Next.js's internal route type generator (`.next/types/app/auth/callback/route.ts`) to throw `error TS2344: Type 'OmitWithTag<...>' does not satisfy the constraint '{ [x: string]: never; }'`.
  2. **Defensive Header Parsing on Upstream Streaming Mirrors**:
     - In `src/app/api/books/content/route.ts`, accessing `response.headers.get('content-length')` without optional chaining caused uncaught `TypeError` when consuming mock/synthetic responses in test harnesses or unconventional CDN mirror responses.
  3. **Windows Turbopack IPC Process Exit & Webpack Build Stability**:
     - Turbopack in Next.js 16 intermittently crashes when invoked from within Node child processes on Windows due to an IPC worker disconnection (`node process exited before we could connect to it with exit code: 0` during PostCSS / `globals.css` compilation).
     - Next.js `package.json` already specified `--webpack` for `dev` (`next dev --webpack`); aligning Pass 7 in `scripts/verify-build.js` to execute `next build --webpack` ensures deterministic, crash-free production verification across all platforms.
  4. **Bookshelf Icon Semantics & Mobile Sub-Tab Containment**:
     - Unified `Library` icon usage across all bookshelf surfaces to eliminate semantic overlap with `Bookmark`, and added strict flex containment (`max-w-full min-w-0 overflow-hidden`) across all Account Tier-2 sub-tabs.
  5. **Favicon Transparency & Asset Modernization**:
     - Replaced raw XML `<svg>` masquerading as `.ico` with true 32-bit RGBA binary multi-resolution `.ico` (16, 32, 48px) and standalone vector `icon.svg` with squircle edge anti-aliasing to eliminate squared white corners.
- **Decision**:
  1. **Modularized Redirect Sanitization (`src/lib/redirect-sanitizer.ts`, `src/app/auth/callback/route.ts`)**:
     - Extracted `sanitizeRedirectPath` into dedicated `src/lib/redirect-sanitizer.ts` with co-located unit test suite `src/lib/redirect-sanitizer.test.ts`.
     - Restricted `src/app/auth/callback/route.ts` strictly to the `GET` route handler.
  2. **Defensive Streaming Headers (`src/app/api/books/content/route.ts`)**:
     - Added optional chaining to `response.headers?.get(...)` in `src/app/api/books/content/route.ts` to defend against non-standard or mock fetch responses.
  3. **Production Build Stability via Webpack (`scripts/verify-build.js`)**:
     - Configured Pass 7 in `scripts/verify-build.js` to invoke `next build --webpack`, mirroring `next dev --webpack` and guaranteeing reliable production builds on Windows.
  4. **Bookshelf Semantic Icon Alignment & Mobile Sub-Tab Containment**:
     - Substituted `Bookmark` with `Library` across all "Save to Bookshelf" touchpoints and aligned Account privacy toggles.
     - Added `w-full max-w-full min-w-0 overflow-hidden` to Account Tier-2 sub-tab bars with responsive text and mobile icon concealment.
  5. **Multi-Resolution Transparent Favicon Pipeline (`scripts/generate-pwa-icons.js`, `public/icon.svg`, `public/favicon.ico`)**:
     - Generated standards-compliant binary `.ico` and vector `.svg` favicons with transparent corners (`alpha = 0`), and added squircle masks for non-maskable PWA icons.
- **Consequences**:
  - Next.js production builds typecheck with zero errors.
  - Verification runs deterministically on Windows without Turbopack IPC worker panics.
  - Browser tabs render clean rounded icons with zero white border artifacts.

## ADR-059: Layered Dual-Band Overlapping Highlights, Privacy-Preserving Fellow Scholar Attribution, and Next.js 16.4.3 Compatibility
- **Status**: Superseded by ADR-055 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Overlapping Marginalia Visual Disambiguation**:
     - When a reader and a Fellow Scholar in a Literary Symposium highlighted intersecting text ranges, the previous flat rendering combined them into a single continuous dashed underline, rendering sub-phrase boundaries invisible and repeating trailing fellow attribution badges across each fragmented segment.
     - Readers required distinct visual layering where both notes remain individually legible (Option A: nested dual-band highlight with translucent opacity and inset ring).
  2. **Fellow Scholar Friendly Identity vs. Public Privacy Boundaries**:
     - Across Reader headers, companion progress micro-pills, milestone banners, quote cards, and popovers, Fellow Scholars were previously identified by `@username` rather than their human-readable `displayName`.
     - In alignment with Bookarium's privacy boundary model, private profiles (`is_public = false`) must remain strictly inaccessible to uninvited public visitors, while mutual companions connected via accepted Reader Circles and Symposiums legitimately exchange display names.
  3. **Symposium Progress Synchronization Infinite Update Loop**:
     - In `src/stores/useFellowshipStore.ts`, `syncSymposiumProgress` invoked `set(...)` on every scroll or page advance without an equality guard, causing Next.js to trigger `Maximum update depth exceeded` in `src/app/read/[id]/page.tsx`.
  4. **Next.js & ESLint Supply-Chain Bump**:
     - Next.js 16.4.3 was released with critical Turbopack and SSR improvements.
- **Decision**:
  1. **Elementary Non-Overlapping Interval Partitioning (`src/lib/reader-annotator.ts`)**:
     - Implemented discrete coordinate boundary extraction across personal and fellow annotations.
     - Tagged `isFellowEnd: true` exclusively on the terminal segment of each Fellow Annotation's range.
  2. **Option A: Nested Dual-Band Highlight Rendering (`src/components/reader/ReaderSurface.tsx`)**:
     - Rendered outer `<mark>` with a taller Fellow amber frame (`py-[3.5px] px-0.5 bg-amber-500/20 border-b-2 border-dashed border-amber-600/85`) enclosing an inner, tighter personal highlight (`py-[0.5px] px-0.5 rounded-xs ring-1 ring-inset ${colorConfig.surfaceHighlightClass}`) with translucent opacity.
     - Positioned the fellow attribution badge strictly on the final segment of the fellow's passage (`span.fellowAnnotation && span.isFellowEnd !== false`).
  3. **Privacy-Preserving Display Name Attribution (`ReaderSurface.tsx`, `ReaderSubHeaderRibbon.tsx`, `TextHighlightPopover.tsx`, `NotebookQuoteCard.tsx`, `AccountSymposiumSection.tsx`)**:
     - Replaced `@username` with `fellowDisplayName || '@' + fellowUsername` across inline highlight badges, milestone dispatch banners, companion progress pills and tooltips, popover empty-note fallbacks, notebook reflection boxes, and account symposium progress bars.
  4. **Strict Equality Guard & Dependency Stabilization (`useFellowshipStore.ts`, `read/[id]/page.tsx`)**:
     - Added coordinate diff checks (`currentProgress !== clampedProgress || currentChapter !== chapterIndex`) before calling `set(...)` in `syncSymposiumProgress`.
     - Narrowed `read/[id]/page.tsx` effect dependencies from the mutable `activeSymposium` object to scalar primitives (`activeSymposium?.id`, `activeSymposium?.status`).
  5. **Next.js 16.4.3 Upgrade (`package.json`, `package-lock.json`, `README.md`, `docs/DECISIONS.md`)**:
     - Upgraded `next` and `eslint-config-next` to `16.4.3`.
- **Consequences**:
  - Overlapping reader and companion highlights display clear visual depth, allowing distinct perception of both notes even with asymmetrical boundary intersections.
  - Fellow companions are addressed by their friendly display names throughout all reading and fellowship workflows while preserving private profile boundaries.
  - Zero infinite re-render loops during continuous reading and pagination.
  - Full compatibility with Next.js 16.4.3 across all 7 verification quality gateways.

## ADR-060: Color-Nuanced Overlap Rings, Unified Symposium Marginalia Cards, 1-Click Fellow Saving, and Zero-CLS Reader Theme Cycling
- **Status**: Superseded by ADR-055 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Overlapping Highlight Border Nuance**:
     - In `ReaderSurface.tsx`, the inner highlight of overlapping personal and fellow annotations used a generic `ring-1 ring-inset` class that defaulted to black in day/sepia modes and white in dark mode. Readers requested a nuanced border that harmonizes with the highlight's individual color palette (yellow, amber, mint, rose).
  2. **Notebook & Drawer Overlapping Note Deduplication in `All` Mode**:
     - When both user and Fellow Scholar highlighted overlapping text passages, viewing notes with filter `All` produced duplicate distinct cards for the exact same passage, cluttering both the Notebook (`/notebook`) and Reader `Notes & Highlights` drawer.
  3. **1-Click Save Fellow Passage to Personal Notes**:
     - When inspecting interesting highlights shared by Fellow Scholars (in reader popover, notes drawer, or notebook), readers lacked a direct, frictionless action to save the passage into their own personal notebook.
  4. **Reader Theme Cycling Layout Shift (CLS)**:
     - Rapidly cycling reading themes (Light $\to$ Sepia $\to$ Dark) exhibited micro layout shifts caused by asymmetric 1px borders on header translation badges and scrollbar class recomputation on the reader surface container.
  5. **Horizontal Filter Pill Carousel Click-and-Drag**:
     - In both the Reader Notes & Highlights drawer (`ReaderAnnotationsDrawer.tsx`) and the Notebook view (`NotebookView.tsx`), the horizontal filter pill carousels hide native scrollbars (`scrollbar-none`, later replaced by working `.no-scrollbar` utility classes in `ADR-080` Item 118). Desktop mouse users could previously only use vertical mouse wheel scrolling (`deltaY` translation), but lacked tactile pointer click-and-drag (grab-to-scroll) interaction.
  6. **4-Tier Vitest Suite Hardening & >= 85% Coverage Enforcement**:
     - While overall line and statement coverage exceeded 92%, branch coverage stood at `80.98%`, 4 modules (`featured-books.ts`, `literary-quotes.ts`, `catalog-filters.ts`, `gutenberg.worker.ts`) lacked dedicated co-located unit suites, pure TypeScript interface files (`src/types/**`) and re-export barrels (`src/lib/gutenberg-parser.ts`, `src/lib/gutenberg/index.ts`) appeared as phantom `0%` rows in V8 reports, and React 19 logged `act(...)` warnings when `useOfflineBooks` resolved initial mount microtasks.
  7. **Offline Mobile PWA Reader Redirection & App Shell Hijack**:
     - When offline on mobile (or reopening the PWA from a homescreen icon or browser history), clicking or navigating to certain downloaded books at `/read/[id]` resulted in an unexpected redirect to the Catalog view (`/`) rather than opening the book in the Reader, while other books opened normally.
     - Four cascading root causes were identified:
       a. `useCatalogFilters.ts` URL sync effect: When `HomeContent` mounted or hydrated at `/read/[id]` while offline, `useCatalogFilters` assumed the URL belonged to the catalog and invoked `history.replaceState(null, '', '/')`, wiping the `/read/[id]` route and forcing the app to navigate to the catalog.
       b. Next.js App Shell routing when offline: When offline, Next.js page transitions or service worker fallbacks serve the root App Shell (`/`). If the client router fails to load `src/app/read/[id]/page.js` chunks (e.g. if uncached or query string mismatches in RSC requests), Next.js falls back to rendering `src/app/page.tsx` while `window.location.pathname` is `/read/[id]`.
       c. Service Worker Cache & RSC Match: `public/sw.js` had `bookarium-app-shell-v1` and didn't match `/read/*` with `ignoreSearch: true` for React Server Component (`?_rsc=...`) navigation payloads, causing network fetch failure when navigating to `/read/[id]` offline.
       d. Offline Copyright Parity: `useBookContent.ts` offline catch block needed 3-tier jurisdiction check to maintain Berne Convention copyright compliance even offline, while allowing books in the public domain or with unverified lifespans to be read from IndexedDB.
  8. **BookCard Hover Transitions, Mobile Tactile Tap Ergonomics & Clean Open 3D Book Pages**:
     - On Desktop, the top-left `Downloaded` badge on `BookCard` only revealed its `Remove` action when the cursor was placed precisely over the small pill, rather than on card hover.
     - On Mobile/tactile screens (`< 1024px`), tapping a book cover in the Catalog immediately navigated to the Reader, unlike in Favorites and Bookshelf where tapping opened `BookshelfMobileModal` with an active card outline (`ring-2 ring-primary/60`) and full curation/offline actions.
     - Inside the desktop 3D open book preview spread (`BookPreviewModal.tsx`), the 3D flipping cover's front face retained the `Downloaded` badge (which could bleed through `backface-visibility: hidden` due to `backdrop-filter` in Blink), and the inside right page footer rendered an offline toggle button, cluttering the literary book spread.
- **Decision**:
  1. **Color-Nuanced Inset Ring Tokens (`src/config/annotation-tokens.ts`, `ReaderSurface.tsx`)**:
     - Added `overlapRingClass` to `ANNOTATION_COLOR_CONFIG` (`ring-amber-400/65`, `ring-orange-400/65`, `ring-emerald-400/65`, `ring-rose-400/65` with dark mode counterparts) replacing unthemed black/white borders.
  2. **Unified Marginalia Card Pairing (`src/lib/reader-annotator.ts`, `NotebookQuoteCard.tsx`, `NotebookView.tsx`, `ReaderAnnotationsDrawer.tsx`)**:
     - Introduced `areAnnotationsOverlapping`, `computeSharedQuoteSegments`, and `pairOverlappingAnnotations` to consolidate intersecting own and fellow notes into unified composite cards when `effectiveSourceFilter === 'all'`.
     - Cards render dual attribution badges, `<mark data-testid="shared-quote-overlap-span">` for partially shared excerpts, and stacked reflections (own editable note + fellow companion thought bubble).
  3. **1-Click Fellow Saving (`TextHighlightPopover.tsx`, `ReaderAnnotationsDrawer.tsx`, `NotebookQuoteCard.tsx`)**:
     - Added "Save to My Notes" (`notebook-save-fellow-btn`, `drawer-save-fellow-note-btn`) and popover quick-save (`fellow-popover-save-highlight-btn`) across all fellow note entry points.
  4. **Zero-CLS Theme Invariance (`ReaderHeader.tsx`, `reader-themes.ts`, `ReaderControls.tsx`, `globals.css`)**:
     - Enforced invariant 1px borders across all themes on `lang-dropdown-button` and `activePill`.
     - Swapped CSS scrollbar styling in `globals.css` from per-class pseudo-elements to CSS custom properties (`--reader-sb-track`, `--reader-sb-thumb`, `--reader-sb-hover`), guaranteeing zero layout shift upon theme toggles.
  5. **Shared Click-and-Drag & Wheel Scroll Utility with Accidental Click Suppression (`src/lib/scroll-utils.ts`, `ReaderAnnotationsDrawer.tsx`, `NotebookView.tsx`)**:
     - Implemented `attachHorizontalDragAndWheelScroll` featuring a 5px drag deadzone threshold and capture-phase click guard (`onClickCapture`). Normal clicks ($\le 5\text{px}$) fire button filters immediately, while drags ($> 5\text{px}$) pan `scrollLeft` smoothly with `cursor-grab` / `cursor-grabbing` and suppress accidental filter switches on mouse release.
  6. **4-Tier Vitest Suite Hardening (`vitest.config.mts`, `src/hooks/useOfflineBooks.ts`, 186 Test Suites / 1,825 Tests)**:
     - Created co-located unit suites for `featured-books.test.ts`, `literary-quotes.test.ts`, `catalog-filters.test.ts`, and `gutenberg.worker.test.ts`.
     - Expanded behavioral and error-recovery branch coverage across UI components, pages, Zustand stores, cloud sync, IndexedDB offline storage, and React Query hooks.
     - Guarded initial mount `useOfflineBooks` microtask state setters (`ids.length > 0`, `quota !== null`) to eliminate React 19 `act(...)` warnings.
     - Configured `vitest.config.mts` with `maxWorkers: 4` *(subsequently evolved in `v2.9.86` to environment-aware `process.env.CI ? 4 : Math.min(8, Math.max(1, os.availableParallelism()))` so CI keeps `4` workers while local development scales safely up to `8`)*, excluded pure type definitions and re-export barrels from V8 instrumentation, and raised enforced coverage thresholds from `80%` to `85%` across `lines`, `functions`, `branches`, and `statements`.
  7. **7-Layer Author Lifespan Preservation, Cloud Self-Healing & False HTTP 451 Elimination (`src/lib/adapters/book.adapter.ts`, `src/stores/useReaderStore.ts`, `src/lib/book-metadata.ts`, `src/hooks/useCollectionAutoHeal.ts`, `src/hooks/queries/useBookContent.ts`, `src/hooks/useOfflineBooks.ts`, `src/app/read/[id]/page.tsx`, `src/stores/useAnnotationStore.ts`, `src/components/presentation/NotebookView.tsx`, `src/app/api/books/content/metadata-cache.ts`)**:
     - Upgraded `toCanonicalBook` and `resolveBookMetadata` to extract and preserve verified `authorDetails` lifespans from embedded name strings (`parseLifespansFromName`) and canonical `Book` objects.
     - Hardened `useReaderStore` (`openReader`, `saveReadingPosition`, `enrichReadingPositions`, `syncWithCloud`, `restoreReadingPositionFromCloud`) so partial book metadata or un-enriched cloud `reading_progress` rows never overwrite verified author lifespans, while automatically healing remote Supabase `reading_progress` rows in the background.
     - Expanded `useCollectionAutoHeal` and `NotebookView` to scan `annotations`, `fellowAnnotations`, and active `symposiums` for volumes missing verified lifespans, and updated `useAnnotationStore.updateBookMetadata` to enrich both personal and fellow marginalia.
     - Updated `useBookContent` with `resolveAuthoritativeLocalAuthors` (scanning all local stores and `FEATURED_HERO_BOOKS`) and deferred to `/api/books/content` when online if cached IndexedDB records lack author birth/death years instead of throwing a premature client-side `LegalRestrictionError` (HTTP 451).
     - Added `normalizeOfflineAuthors` in `useOfflineBooks`, a fallback pollution guard and one-shot auto-retry (`autoRetriedBookIdRef`) in `src/app/read/[id]/page.tsx`, and a Tier 3 `FEATURED_HERO_BOOKS` lifespan fallback in server-side `metadata-cache.ts`.
  8. **Cross-Device Offline Reading Synchronization, Partial-Shelf Removal, Orphaned Cache Cleanup & Universal Access (`src/lib/offline-storage.ts`, `src/hooks/useOfflineBooks.ts`, `src/stores/useBookshelfStore.ts`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/DownloadDrawer.tsx`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`)**:
     - Added window event broadcasting (`OFFLINE_BOOKS_UPDATED_EVENT` and `OFFLINE_DOWNLOADING_EVENT`) across `offline-storage.ts` and `useOfflineBooks.ts` so all mounted hook instances stay synchronized in real time.
     - Enabled partial-shelf offline clearing in `BookshelfRack.tsx` whenever at least one book on the shelf is cached (`offlineShelfBooks.length > 0`, subsequently unified into the top `SectionHeader` clear button in `ADR-066`, with batch shelf downloading retired in `ADR-069` Decision Item 5).
     - Added `isDownloadingOffline` loading spinners (`Loader2`) and disabled states to `BookshelfSpine`, `BookshelfMobileModal`, `BookPreviewModal`, `DownloadDrawer`, and `BookmarkCard`.
     - Added Desktop 3D preview parity (`BookPreviewModal.tsx`), an in-app browser offline cache card at the top of `DownloadDrawer.tsx`, a read-only `Offline` badge *(renamed `'Downloaded'` in Item 9 below)* on `BookCard.tsx`, an interactive offline toggle on `BookmarkCard.tsx`, and automatic orphaned IndexedDB cache cleanup when removing a book from `useBookshelfStore` or clearing the bookshelf.
  9. **Interactive 'Downloaded' Indicator, Removal Confirmation Modal & Fellow Scholar Identity Resolution Across Private Sanctuaries (`src/components/ui/RemoveOfflineBookModal.tsx`, `supabase/schema.sql`, `src/stores/useFellowshipStore.ts`, `src/stores/useAnnotationStore.ts`, `src/stores/useAuthStore.ts`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/DownloadDrawer.tsx`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/presentation/NotebookView.tsx`)**:
     - Renamed status labels and badges from `Offline` / `Saved Offline` to `Downloaded` across all cards, spines, modals, and drawers so readers immediately understand the book is stored locally for reading rather than unavailable.
     - Upgraded the `Downloaded` indicator on `BookCard` and `BookmarkCard` into an interactive removal button and wired all single-volume offline removal actions across `BookCard`, `BookmarkCard`, `BookmarksView`, `BookshelfRack`, `BookshelfSpine`, `BookshelfMobileModal`, `BookPreviewModal`, and `DownloadDrawer` to open a tactile `RemoveOfflineBookModal` ("Remove Downloaded Copy?") before clearing the IndexedDB cache.
     - Updated `public.profiles` Row-Level Security in `supabase/schema.sql` to permit authenticated users to read profile records of scholars with whom they share an active or pending `reader_circles` or `symposium_sessions` pact, ensuring companion `@username` handles and display names resolve seamlessly even when personal profiles are set to Private Sanctuary (`is_public = false`), while public URLs (`/u/[username]`) continue strictly enforcing `<PrivateProfileNotice />`.
     - Introduced `formatFellowScholarLabel` and cached placeholder handle healing in `useFellowshipStore` and `useAnnotationStore` to cleanly render scholar handles without leaking `(@scholar)` placeholder artifacts across Notebook, Reader Annotations Drawer, Text Highlight Popover, Sub-Header Ribbon, and Account Fellowship cards *(the interim `handle_profile_identity_sync()` trigger and duplicated `*_username`/`*_display_name` columns were subsequently retired in `ADR-087` Item 7 in favor of live authoritative `public.profiles` hydration)*.
   10. **Smart Fellow Marginalia Save Status, Deduplicated All Marginalia Counter & Inline Reflection Editing (`src/lib/reader-annotator.ts`, `src/components/presentation/NotebookQuoteCard.tsx`, `src/components/presentation/NotebookView.tsx`, `src/components/reader/ReaderAnnotationsDrawer.tsx`, `src/components/reader/TextHighlightPopover.tsx`)**:
      - Added `findMatchingOwnAnnotation(ownAnnotations, fellow)` in `reader-annotator.ts` to detect when a passage in a literary symposium has already been highlighted or saved as a personal annotation.
      - Replaced redundant `Save to My Notes` buttons with an elegant, non-interactive `In My Notes` badge across `NotebookQuoteCard`, `ReaderAnnotationsDrawer`, and `TextHighlightPopover` when `matchingOwnAnnotation` exists.
      - Added smart `+ Add My Note` / `Edit My Note` inline reflection actions across `NotebookQuoteCard`, `ReaderAnnotationsDrawer`, and `TextHighlightPopover`, allowing readers to attach or refine their personal reflection on fellow scholar discoveries without duplicating cards or re-saving highlights.
      - Aligned `NotebookView.tsx`'s `All Marginalia` filter tab counter to reflect the deduplicated count (`pairedAllAnnotations.length`) rather than the raw sum, ensuring count parity with the actual card list rendered.
   11. **Multi-Layer Offline Reader Resilience & Route Warmup (`src/hooks/useCatalogFilters.ts`, `src/app/page.tsx`, `src/app/read/[id]/page.tsx`, `public/sw.js`, `src/hooks/useOfflineBooks.ts`, `src/hooks/queries/useBookContent.ts`)**:
      - Added `extractReaderBookIdFromPath` to `src/hooks/useCatalogFilters.ts` and guarded URL sync and popstate handlers so that `/read/*` paths are never overwritten with `/`.
      - In `src/app/page.tsx`, added dynamic `BookReaderPage` rendering when `offlineReaderBookId` is detected from `window.location.pathname`, serving the authentic reader interface even when Next.js serves the root App Shell during offline navigation.
      - In `src/app/read/[id]/page.tsx`, added `pathnameBookId` fallback when route params are unhydrated, and guarded book store initialization with `initializedBookIdRef` to prevent re-render loops.
      - Bumped Service Worker cache in `public/sw.js` (subsequently advanced to `bookarium-app-shell-v7` in `ADR-080` Decision Item 25), added `/read/*` route matching in navigation rules, and added `ignoreSearch: true` matching for RSC requests.
      - In `src/hooks/useOfflineBooks.ts`, added route pre-warming (`fetch('/read/' + book.id)`) and dynamic Reader chunk preloading (`import('@/app/read/[id]/page')`) during offline book downloads.
      - In `src/hooks/queries/useBookContent.ts`, integrated `isBookPublicDomainInJurisdiction` into the offline fallback network error handler, ensuring strict copyright enforcement (throwing `LegalRestrictionError` if restricted) while reliably loading cached text for permitted public domain titles.
   12. **BookCard Offline Hover Badge, Tactile Catalog Tap Modal & Clean 3D Spread (`src/components/presentation/BookCard.tsx`, `src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/app/page.tsx`)**:
      - Configured `BookCard`'s top-left `Downloaded` pill (`book-card-offline-badge-*`) to transition cleanly from `✓ Downloaded` to `🗑️ Remove` across outer card hover (`<Card className="group">` `group-hover:hidden` / `hidden group-hover:inline`, briefly narrowed to `group/offline-badge` in `v2.9.143` `ADR-080` Item 120 and restored intentionally in `v2.9.144` `ADR-080` Item 121 alongside Phase 1/3 `sepia:text-emerald-400`, `active:scale-95`, and `focus-visible:ring-2` tokens), while `BookmarkCard` centralizes offline controls into its dedicated 4-state bottom action button (`ADR-062`).
      - Unified `handleCoverClick` in `BookCard.tsx` so tapping a book cover on mobile (`< 1024px`) in Catalog (matching Favorites and Bookshelf) opens `BookshelfMobileModal` and activates the card outline ring (`ring-2 ring-primary/60`), navigating to the Reader only when explicitly tapping "Read Volume" (or the card footer's Read button).
      - Connected offline book removal inside `BookshelfMobileModal` to `RemoveOfflineBookModal` in `src/app/page.tsx`, guaranteeing safe deletion confirmation before clearing downloaded volumes.
      - Cleaned the inside pages of `BookPreviewModal.tsx` by removing the offline toggle button from the right-page footer and setting `isOffline={false}` on the 3D flipper front cover, completely eliminating 3D bleed-through onto open book pages.
      - Extended `BookCard.tsx` in `v2.9.144` (`ADR-080` Item 123) via shared `useCoverPalette.ts` with a centered cover-stage halo (`.book-card-cover-halo`) and subtle downward metadata spill (`.book-card-meta-spill`) backed by `cover-palette.ts`'s `200`-entry LRU cache and suppressed cleanly on monochrome, error, restricted, and offline-unavailable cards.
   13. **Bookmarks 4-State Offline Action Button, Card Hover Transitions & Tactile Active Zone (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/bookshelf/BookshelfMobileModal.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`)**:
       - Architected a unified 4-state visual machine for the square offline action button:
         1. *Not Downloaded (Default)*: Renders `<HardDriveDownload />` in neutral/muted style.
         2. *Not Downloaded (Hover)*: Keeps `<HardDriveDownload />` and transitions border/background/text to emerald green (`hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400`).
         3. *Downloaded (Default)*: Keeps the exact same `<HardDriveDownload />` icon (without checkmark swap) rendered in emerald green (`border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400`).
         4. *Downloaded (Hover)*: Swaps icon to the remove basket `<Trash2 />` and transitions to destructive red (`hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive`).
       - Standardized this 4-state offline action button across `BookmarkCard`, `BookshelfMobileModal`, and `BookshelfSpine` (with matching tooltip content).
       - Upgraded `BookmarkCard` with `isActive` and `onActivate` props: on desktop hover or tactile active state, the card displays an active border/ring (`border-primary/50 ring-2 ring-primary/50 shadow-booksaw-hover`), and the title highlights in `text-primary`.
       - Added an automatic vertical scroll focus zone in `BookmarksView` for single-column mobile layouts (`< 768px`) that calculates card midpoints against the viewport's central focus band with top/bottom page boundary anchors, alongside direct card tap activation and outside-click dismissal for multi-column tactile screens.
       - Extended `BookmarkCard` in `v2.9.144` (`ADR-080` Item 122) with a client-side cover-biased extracted-color radial aura + `135deg` diagonal opacity taper (`src/lib/cover-palette.ts` + `.bookmark-card-cover-aura` in `src/app/globals.css`) while preserving full text contrast and suppressing tints on monochrome, error, restricted, and offline-unavailable cards.
   14. **[Superseded for `/account` in v2.9.56 per ADR-080 Item 89] Account Page Editorial Sub-Tab Unification, Top-Level Placement & Mobile Active-Only Label Expansion (`src/app/account/page.tsx`, `src/components/account/AccountPublicProfileSection.tsx`, `src/components/account/AccountSymposiumSection.tsx`, `src/components/account/AccountPreferencesSection.tsx`, `src/components/account/AccountAccoladesCard.tsx`)**:
       - Originally replaced divergent, right-aligned, and multi-row sub-tabs across all Account sections (`Habits & Accolades`, `Public Scholar`, `Symposiums & Circle`, `Preferences`, and `Accolade Compendium` categories) with a centered editorial underline sub-tab strip (`flex items-center justify-center border-b border-border`), responsive active-only label expansion (`hidden md:inline`), and single-row iconified `Accolade Compendium` categories.
       - **Evolution (`v2.9.56`, `ADR-080` Item 89)**: Flattened `/account` into 4 un-nested primary tabs rendered via `EditorialUnderlineTabs` (`variant="recessed-capsule"`), consolidating section panels directly inside their cards and moving `Accolade Compendium` category filtering into `AccountBottomDock`'s upward popover.
   15. **Navbar Navigation Tabs Sleek Uniform `font-medium` Typography (`src/components/presentation/Navbar.tsx`, `src/components/presentation/Navbar.test.tsx`)**:
        - Removed active `font-bold` from top navigation tabs (`Catalog`, `Bookshelf`, `Favorites`, `Notebook`, `Bookmarks`) in favor of uniform `font-medium` across both active and inactive states.
        - Optimized transition to `transition-colors`, eliminating horizontal text-width micro-jumps and visual heaviness while relying on the colored active indicator (unified into the Tier-Adaptive Gliding Active Underline Cradle in ADR-061), theme text color, and icon fill to crisply communicate the active tab.
- **Consequences**:
  - Overlapping highlights render with pleasant, color-harmonized borders across all reading themes.
  - The Notebook and Reader Notes drawer present a clean, collaborative view without duplicate cards for co-highlighted passages.
  - Readers can save companion discoveries into their own notebooks with 1 click.
  - Redundant save actions on fellow cards transform into an informative `In My Notes` status badge when already present.
  - Readers can directly add and edit personal reflections on fellow scholars' highlights without creating duplicate cards.
  - The Commonplace Notebook's `All Marginalia` filter tab counter accurately matches the deduplicated count of cards displayed.
  - Zero cumulative layout shift (CLS = 0) achieved across all theme cycling transitions.
  - Filter pill strips in both Notes & Highlights and Notebook support seamless, tactile click-and-drag mouse scrolling without accidental filter activations.
  - Complete elimination of false client-side/server-side `HTTP 451: Unavailable For Legal Reasons` errors across Bookmarks, Shared Fellow Notes, Literary Symposiums, Offline IndexedDB caches, and direct `/read/[id]` links in non-US Berne Convention jurisdictions.
  - Seamless, synchronized offline reading download and removal across all views (Catalog, Bookshelf, Favorites, Bookmarks, 3D Preview, and Download Hub) and all devices (Desktop, Tablet, Mobile) with zero orphaned IndexedDB entries.
  - Unambiguous `Downloaded` terminology and safe, reassuring offline removal confirmation modals across all cards, spines, modals, and drawers.
  - Full companion handle and identity transparency across Reader Circles, Literary Symposiums, and Notebook marginalia without compromising Private Sanctuary public profile boundaries.
  - Offline books open consistently and reliably across all devices and mobile PWA states without being hijacked or redirected to the catalog.
  - Service worker and route pre-warming ensure Reader assets are cached alongside book content in IndexedDB.
  - Copyright protection remains rock-solid and Berne Convention compliant whether online or offline.
  - Hovering or tactually focusing a downloaded card reveals an immediate `✓ Downloaded` → `🗑️ Remove` affordance via card-level `group-hover:` (`v2.9.144`, `ADR-080` Item 121), paired with click-to-confirm removal guardrails (`RemoveOfflineBookModal`) to avoid accidental deletions.
  - Mobile and tactile screen users enjoy consistent, accidental-navigation-free browsing across Catalog, Favorites, and Bookshelf with instant access to offline downloads, shelves, and reading.
  - The desktop 3D book preview spread presents a pure, uncluttered literary layout without technical offline indicators; when opening or browsing Catalog/Favorites/Bookshelf cards, `BookCard` inherits a calm cover-centered stage halo and restrained metadata spill matching the `BookmarkCard` luminance calibration without cluttering multi-column grids.
  - *(Historical sub-tab layout subsequently streamlined into un-nested 4-tab `/account` panels, unified `EditorialUnderlineTabs` `recessed-capsule` navigation, and `AccountBottomDock` filtering in `v2.9.56` per `ADR-080` Item 89, eliminating text clipping and active-tab layout shift on mobile devices.)*
  - Top navigation bar provides an elegant, editorial aesthetic with zero text-width jumps when switching views.
  - All test suites pass with zero `act(...)` warnings and `>= 85%` coverage across every metric.

## ADR-061: Tier-Adaptive Gliding Active Underline Bar in Navbar
- **Status**: Superseded by ADR-072 (Consolidated into canonical owner; original retained for history)
- **Context**: Top navigation tabs (`Catalog`, `Bookshelf`, `Favorites`, `Notebook`, `Bookmarks`) historically applied isolated CSS `border-b-2` bottom borders on active buttons. While functional, tab switching produced abrupt visual pop-in/pop-out transitions without spatial continuity. Replacing this with a blunt flat `h-0.5` bar or artificial glow degraded the sophisticated upward-tapered corner arcs inherent in the original `h-8 rounded border-b-2` button geometry.
- **Decision**: Architect a Tier-Adaptive Gliding Active Underline Cradle in `src/components/presentation/Navbar.tsx` leveraging `usePerformanceTier` and canonical theme border tokens:
  1. **Exact Original Resting Shape (`h-8 rounded border-b-2`, Zero Glow)**: The shared indicator renders as an `inset-y-0 left-0 h-8 pointer-events-none border-b-2 rounded ${activeTheme.navActiveBorder}` box. At rest, the browser miters the 2px bottom border along the 4px corner arcs, producing an upward-tapered cradle that is 100% pixel-identical to the original button underline, with zero drop-shadow/glow noise.
  2. **Unified Single-Phase Gliding Cradle Across Capable Tiers (`high` & `medium`, consolidated in `ADR-072` Decision Item 4)**: When moving between tabs on capable (`medium` and `high`) performance tiers, `Navbar.tsx` tracks `indicatorRect: { left, width }` via `useIsomorphicLayoutEffect` and smoothly glides the `rounded border-b-2` cradle directly to the target tab (`transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), width 200ms cubic-bezier(0.22, 1, 0.36, 1)`), superseding the initial two-phase `110ms` timeout bridge.
  3. **Account & Edge View Fading**: When navigating to the Account page, the indicator smoothly scales down horizontally and fades out (`opacity-0 scale-x-50 pointer-events-none`).
  4. **Anti-Flicker & Zero-CLS SSR Hydration**: On initial server render, low-tier devices, or when `prefers-reduced-motion` is active, active tabs display their native `border-b-2` border; once client dimensions are verified on capable devices, the active button border switches to `border-transparent` and the gliding cradle seamlessly takes over with zero cumulative layout shift (CLS = 0).
  5. **BookmarkCard Authentic Notched Silk Bookmark Ribbon Marker (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarkCard.test.tsx`)**: Upgraded the top-right bookmark accent on Reading Ledger cards from a flat rounded rectangle (`w-3 h-6 rounded-b-sm`) to an authentic vector silk ribbon marker (`w-4 h-7`) featuring a classic V-notch / chevron cutout (`M0 0 H16 V28 L8 22 L0 28 Z`), top-fold depth shadow, reading status-reactive coloring (`text-primary` for in progress, `text-emerald-500` for completed, `text-amber-500` for on hold), and top-anchored hover stretch (`origin-top transition-transform duration-300 group-hover:scale-y-110`, superseding initial translate micro-drop per ADR-062).
  6. **Synchronized 200ms Cubic-Bezier Transition Parity & React 19 View Switching (`src/components/presentation/Navbar.tsx`, `src/app/page.tsx`)**: Synchronized nav tab text color and icon transition duration (`duration-200`) and easing curve (`cubic-bezier(0.22, 1, 0.36, 1)`) with the gliding active indicator cradle, paired with `useIsomorphicLayoutEffect` for pre-paint tab dimension calculation.
- **Consequences**:
  - Elevated editorial polish with fluid, tactile spatial transitions that preserve the exact cradled corner aesthetic at rest.
  - Button text and icon color crossfading seamlessly in exact 200ms synchrony with the gliding underline cradle without dropped frames or sudden visual snaps.
  - Zero cumulative layout shift (CLS = 0) and zero hydration mismatch warnings.
  - Reading ledger cards display an authentic physical bookmark ribbon marker with a distinctive V-notch cutout matching the Bookmarks page iconography.
  - Strict accessibility conformance with automatic degradation on `prefers-reduced-motion`.
  - Full test co-location with 32 unit tests covering fallback, gliding, directional bridging, resizing, and tier transitions, plus verified ribbon marker tests on BookmarkCard.

## ADR-062: Unified Personal Collection 'Downloaded' Filtering, Smart Bookshelf & BookmarkCard/Spine De-Duplication
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. *BookmarkCard Ribbon Top Detachment*: The notched silk bookmark ribbon marker on `BookmarkCard` historically applied `group-hover:translate-y-0.5`. On card hover, this translated the entire SVG downwards by 2px from `top: 0`, detaching the top border of the ribbon from the card border and leaving an awkward gap.
  2. *Redundant Downloaded Badge on BookmarkCard & BookshelfSpine Hover Modal*: Both `BookmarkCard` and the desktop hover modal on `BookshelfSpine` featured an interactive `Downloaded / Remove` pill in their top meta rows in addition to the dedicated 4-state offline toggle button in their bottom action bars, creating visual clutter and duplicate interaction targets. In addition, the bottom offline button in `BookshelfSpine` used `group-hover/offline-btn:inline` without flex centering, causing the button to elongate vertically on hover, and the spine hover modal lacked bottom cursor leeway across its `mb-3` gap.
  3. *Bookshelf Status Notice Redundancy, Smart Shelf Demand & Per-Shelf Row Capacity*: Users requested a dedicated `Downloaded` smart shelf directly adjacent to `General` that dynamically appears when downloaded books exist, replacing the redundant static `All Available Saved` / `All Available Downloaded` pill next to `Clear Offline Shelf`. Furthermore, because `BookshelfRack` calculated `shelfCapacity` up to 18 books while `page.tsx` paginated at 24 (`2 × 12`), `General` with 24 books split into 2 rows of 12 while `Downloaded` or custom shelves with 13–18 books crammed all 13–18 onto 1 row.
  4. *Collection Search Bar Filter Parity*: Personal collection search toolbars across Bookshelf, Favorites, Notebook, and Bookmarks lacked an immediate way to filter displayed volumes exclusively to offline/downloaded items directly within the search bar dropdown.
- **Decision**:
  1. **BookmarkCard Silk Ribbon Top Pinning (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarkCard.test.tsx`)**:
     - Replaced `group-hover:translate-y-0.5` with `origin-top transition-transform duration-300 group-hover:scale-y-110`. The ribbon's top edge remains permanently pinned to `y = 0` at the top card border, while the notched silk tail smoothly stretches downward by ~3px on hover.
  2. **BookmarkCard & BookshelfSpine Offline Control De-Duplication, Button Geometry & Hover Leeway (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`, `src/components/presentation/BookmarkCard.test.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.test.tsx`)**:
     - Removed the redundant top `Downloaded / Remove` pill badge from both `BookmarkCard` and `BookshelfSpine`'s hover modal, consolidating all offline reading actions into the dedicated 4-state square action button in the footer.
     - Fixed vertical hover elongation on `BookshelfSpine`'s bottom offline action button by adding `flex items-center justify-center` to all icon action buttons and switching `<Trash2 />` from `group-hover/offline-btn:inline` to `group-hover/offline-btn:block`.
     - Added a `24px` invisible bottom cursor leeway cushion (`after:content-[''] after:absolute after:inset-x-0 after:top-full after:h-6`) to the `BookshelfSpine` hover card to bridge the `12px` (`mb-3`) gap above the spine and prevent premature modal dismissal when interacting with the bottom action buttons.
  3. **Bookshelf "Downloaded" Smart Shelf Pill, Status Notice Retirement & Uniform 12-Book Row Limit (`src/components/presentation/BookshelfRack.tsx`, `src/app/page.tsx`, `src/components/presentation/BookshelfRack.test.tsx`, `src/app/page.test.tsx`)**:
     - Introduced `DOWNLOADED_SHELF_ID = '__downloaded__'` and rendered a dynamic `Downloaded (N)` smart shelf pill directly adjacent to `General` whenever `downloadedSavedBooks.length > 0` for both authenticated users and guests, with automatic fallback to `General` if emptied.
     - Inherited the exact shape, typography, and size of `General` and custom shelves (`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium transition-all cursor-pointer select-none`), while preserving the emerald color identity (`bg-emerald-600 text-white shadow-sm` when active; `bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30` when inactive).
     - Retired the redundant static `all-saved-offline-notice` pill (`Downloaded` / `All Available Downloaded`) to the left of `Clear Offline Shelf`.
     - Enforced a consistent books-per-shelf row limit filled sequentially across `General`, `Downloaded`, and all custom shelves when `showShelfControls` is `true` (subsequently coupled dynamically to `useBookshelfCapacity` `shelfCapacity * 2` in `ADR-080` Decision Item 34), while preserving predetermined Catalog batch capacity when `showShelfControls` is `false`.
  4. **Personal Collection Search Dropdown Unified `'downloaded'` Filter (`src/lib/book-sorting.ts`, `src/app/page.tsx`, `src/hooks/reader/useContinueReadingLedger.ts`, `src/components/presentation/BookmarksView.tsx`, `src/components/presentation/NotebookView.tsx`)**:
     - Extended sorting schemas with `'downloaded'` across all personal collection views (excluding Catalog):
       - **Bookshelf**: `BOOKSHELF_SORT_OPTIONS` (`src/lib/book-sorting.ts` & `src/app/page.tsx`).
       - **Favorites** *(consolidated onto unified `BOOKSHELF_SORT_OPTIONS` via `FAVORITES_SHELF_ID` in `ADR-080` Item 130 / `v2.9.158`; legacy `FAVORITES_SORT_OPTIONS` retired)*: unified Bookshelf sort options (`src/lib/book-sorting.ts`).
       - **Notebook**: `VOLUME_SORT_OPTIONS` & `CHRONO_SORT_OPTIONS` (`src/components/presentation/NotebookView.tsx`).
       - **Bookmarks**: `BOOKMARK_SORT_OPTIONS` (`src/components/presentation/BookmarksView.tsx` & `src/hooks/reader/useContinueReadingLedger.ts`).
     - When `'downloaded'` is selected, collections filter items exclusively to those cached in IndexedDB via `isBookOffline()`, preserving recent or natural alphabetical order within the filtered subset and providing informative empty states with one-click filter resets.
- **Consequences**:
  - The bookmark ribbon marker stretches realistically downward without detaching from the top card border.
  - Reading Ledger cards and Bookshelf Spine hover cards have a cleaner, de-duplicated visual hierarchy with invariant square action buttons and a 24px bottom hover leeway cushion.
  - Readers can access downloaded books with 1 click via the emerald smart shelf pill or from the search bar sort dropdown, without redundant status pills next to `Clear Offline Shelf`.
  - Every shelf on the Bookshelf page (`General`, `Downloaded`, and custom shelves) shares a consistent 12-book per-row limit on desktop (6 on mobile).
  - Feature parity for offline filtering achieved across Bookshelf, Favorites, Notebook, and Bookmarks.
  - Zero performance overhead: offline state checks leverage in-memory arrays already hydrated by `useOfflineBooks()`.
  - Comprehensive co-located test coverage across 8 test suites with 100% passing tests and strict type safety.

## ADR-063: Zero-CLS Layout Stabilization, Bookmarks Card Hover/Focus Release, Mobile Rating Anti-Overlap & Default Catalog Sort Optimization
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. *Bookshelf Shelf-Switching CLS*: Switching to an empty custom shelf previously unmounted `SectionHeader` controls and `CollectionToolbar` (due to being gated on `collectionCount > 0`), causing a `~134px` layout snap. Shelf buttons also toggled borders and font-weights, causing 2px box-model jitter, and keying `shelf-content-container` on book count triggered unnecessary remounts.
  2. *Codebase-Wide CLS Reflows*: Pagination numbered pills toggled `1px` border only when active, creating reflows. StickyCatalogToolbar filter capsule shifted height by 2px between active and inactive states. Filter drawer facet chips, underline tabs (`BookmarksView`, `AccountAccoladesCard`, `src/app/account/page.tsx`, `AccountPreferencesSection`, `AccountSymposiumSection`), annotation color pills, and hero topic chips toggled between `font-semibold` / `font-bold`, causing horizontal text reflow on state transitions.
  3. *Bookmarks Card Hover/Focus Release*: Reading ledger cards retained their active ring and highlight indefinitely on desktop after clicking because `BookmarkCard` lacked `onMouseLeave` and `onBlur` deactivation handlers.
  4. *Mobile BookCard Rating & Status Badge Overlap*: On mobile viewports (< 640px) with 2-column grids (~139px card width), rendering all 5 rating stars + `5/5` label (108px) alongside reading status or copyright protection badges (up to 92px) caused overlapping text or overflow.
  5. *Default Catalog Sort Optimization*: Inquiries were raised regarding whether defaulting the Catalog sort to "Recently Added to Gutenberg" (`sort=descending`) instead of "Most Popular" (`sort=popular`) would strain the Gutenberg API or risk rate limiting / IP blocking.
- **Decision**:
  1. **Bookshelf Zero-CLS Architecture (`src/app/page.tsx`, `src/components/presentation/BookshelfRack.tsx`)**:
     - Anchored `SectionHeader` controls and `CollectionToolbar` on `totalCollectionCount > 0` (`savedBooks.length > 0` for Bookshelf) rather than `currentShelfBooks.length > 0`, preserving toolbar mount state across empty custom shelves and eliminating the `~134px` layout jump.
     - Enforced invariant `1px` `border` and `transition-colors` on all shelf switcher pills, fixed shelf switcher header container height to `min-h-[32px]`, matched custom shelf `Rename`/`Delete` icon buttons to 26px (`h-[26px] w-[26px] flex items-center justify-center`), and keyed `shelf-content-container` strictly on `currentActiveShelfId || 'general'`.
  2. **Codebase-Wide Typography & Layout Shift Elimination**:
     - Pagination numbered buttons now maintain an invariant `1px` border (`border-primary` active, `border-border` inactive) and `transition-colors`.
     - StickyCatalogToolbar active filter capsule locked to `h-9` (`36px` outer border-box) with `h-full` inner buttons.
     - Invariant `font-medium` or `font-bold` typography with `transition-colors` applied across `AdvancedFilterDrawer` facet chips, underline navigation tabs, annotation color filters, and hero search topic chips.
  3. **Bookmarks Card Hover/Focus Release (`src/components/presentation/BookmarkCard.tsx`, `src/components/presentation/BookmarksView.tsx`)**:
     - Added `onDeactivate` prop to `BookmarkCard`. Attached `onMouseLeave` (when desktop viewport `>= 768px`) and `onBlur` (when focus leaves card boundaries) to clear `activeBookId` in `BookmarksView`.
  4. **Mobile Compact Star Rating & Badge Anti-Overlap (`src/components/ui/StarRating.tsx`, `src/components/presentation/BookCard.tsx`)**:
     - Added `compactOnMobile?: boolean` to `StarRating`. On mobile (< 640px) in `readOnly` mode, stars 2–5 are hidden via `hidden sm:block`, rendering a single filled gold star + compact `{value}/5` label (`~34px` instead of `108px`).
     - Sized `BookCard` bottom row with `gap-1.5 min-w-0` and added `shrink-0 whitespace-nowrap` to right-hand status/license badges (`Protected`, `📖 Reading`, `✓ Finished`, `🔖 Want to Read`, `CC0 / Free`) *(default reading-status and `CC0 / Free` labels later superseded in `ADR-008` / `v2.9.99` by compact click-to-copy `#<id>` pills via `useCopyFeedback`, while retaining `Protected` / `Not Downloaded` safety overrides)*.
  5. **Default Catalog Sort to `Recently Added to Gutenberg` (`src/config/catalog-filters.ts`, `src/hooks/useCatalogFilters.ts`, `src/components/presentation/AdvancedFilterDrawer.tsx`)**:
     - Architectural assessment: In `SupabaseCatalogProvider`, `sort=descending` scans the primary key index (`ORDER BY id DESC`), executing the fastest possible query path with 0 extra API calls (the historical Gutendex edge cache note was later superseded when Gutendex was retired in `ADR-080` Item 67).
     - Changed default catalog sort from `'popular'` to `'descending'` across URL parsing, filter state, drawer reset, and `SORT_OPTIONS` configuration.
- **Consequences**:
  - Perfect Zero Cumulative Layout Shift (CLS = 0) achieved across shelf switching, filter drawers, pagination, and navigation tabs.
  - Desktop cursor exit releases Bookmark card active rings cleanly.
  - 100% elimination of mobile text crowding or badge overlap on rated books across Catalog and Favorites.
  - Catalog immediately highlights new public domain acquisitions with zero additional database or API load.
  - Complete test coverage co-evolved across all affected modules with 222 passing tests.

## ADR-064: Catalog Pagination Smooth-Scroll Stabilization, Header Brand Page-1 Reset & Unified API Telemetry Pill
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. *Catalog Pagination Scroll Snapping & Aborted Smooth Scroll*: When paginating across a 32-book API batch boundary (e.g. Page 2 to Page 3 at 16 books/page) *(subsequently refined to 24-book batches / 6-12-24 pagination in `v2.9.167`)* where `isFetching` became true, `BookGrid` unmounted all 16 (or 32) book cards and the bottom pagination bar, replacing them with a fixed 8 skeleton cards. Shrinking the grid height by ~1,200px while the user was at the bottom of the page caused browser scroll-clamping and aborted ongoing smooth `scrollIntoView` animations.
  2. *Header Brand Logo & Active Tab Stuck on Deep Pages*: When a user navigated to a deep page (e.g. Page 5) and clicked the Bookarium brand logo in `Navbar`, the catalog remained on Page 5 because `useCatalogFilters` maintained `page` in local React state (bypassed by native `window.history.replaceState`), which immediately re-stamped `/?page=5` into the URL. Furthermore, clicking the already-active navigation tab button in `Navbar` did not reset pagination back to Page 1.
  3. *Redundant 2-Pill Toolbar Telemetry*: In `StickyCatalogToolbar`, the live status ("Live" with green pulsing dot or "Offline") and the response time ("85ms" with Zap icon) were displayed as two separate adjacent badges, occupying unnecessary horizontal space on tablet and desktop viewports.
- **Decision**:
  1. **Skeleton Footprint & Bottom Pagination Preservation (`src/components/presentation/BookGrid.tsx`)**:
     - Added `pageSize?: number` prop to `BookGridProps` (defaulting to 16).
     - Loading state now renders `Array.from({ length: pageSize })` skeletons with realistic `min-h-[360px] sm:min-h-[420px]` card dimensions, preventing document height collapse during async batch fetching.
     - Preserved bottom pagination bar (`Previous` / `Page {page}` / `Next`) with disabled buttons during `isLoading` so the bottom scroll anchor remains fixed.
  2. **Scroll Offset & Post-Fetch Alignment (`src/app/page.tsx`)**:
     - Added `scroll-mt-16 sm:scroll-mt-20` to `#catalog-section` to cleanly leave space for the sticky navbar and catalog toolbar.
     - Added post-fetch alignment via `pendingPageScrollRef`: when an async batch fetch completes (`isDisplayLoading: true -> false`), the viewport is smoothly re-aligned to `#catalog-section` if the browser clamped scroll during loading.
  3. **Header Brand Reset & Same-Tab Page-1 Reset (`src/components/presentation/Navbar.tsx`, `src/app/page.tsx`)**:
     - Added `onBrandReset?: () => void` to `NavbarProps`.
     - Clicking the Bookarium brand logo invokes `onBrandReset` to call `handleResetAllFilters()` (which clears search, topic, era, language, and format filters, resets sort to `'descending'`, and sets `page` to 1), clears `collectionSearchQuery`, resets `shelfPage` to 1 *(standalone `favoritesPage` retired in `ADR-080` Item 130)*, and instantly scrolls to top.
     - Clicking the already-active navigation tab in `Navbar` (Catalog or Bookshelf) resets pagination back to Page 1 and smoothly scrolls to top.
  4. **Unified API Telemetry Badge & Precision Formatting (`src/components/presentation/StickyCatalogToolbar.tsx`)**:
     - Merged the live status pill and response time pill into a single, compact status badge preserving the emerald/destructive styling and pulsing dot.
     - Implemented `formatApiLatency(ms)`: latencies under $1000\text{ms}$ format in milliseconds (`85ms`), while latencies at or above $1000\text{ms}$ dynamically format in seconds with up to 3 decimals trimming trailing zeroes (`1000ms` $\to$ `1s`, `1212ms` $\to$ `1.212s`, `2500ms` $\to$ `2.5s`).
     - Online state renders a green pulsing dot (`bg-success animate-pulse`) next to the formatted response time; offline state switches to a red pulsing dot (`bg-destructive animate-pulse`) next to `"Offline"`.
  5. **Responsive Catalog & Cross-Device Spacing Stabilization (`LiteraryQuotes.tsx`, `page.tsx`, `BookGrid.tsx`, `EditorialQuoteSection.tsx`, `Footer.tsx`)**:
     - *LiteraryQuotes Header Rhythm*: Scaled outer `<section>` from static `py-20` (`80px`) to responsive `py-10 sm:py-16` (`40px` mobile, `64px` desktop). Balanced the header cluster ("Words That Shaped Humanity", subtitle, and "Discover More" button) between the top `border-t` and bottom `border-b` divider lines by increasing inner container bottom padding from `pb-2` (`8px`) to `pb-6 sm:pb-8` (`24px` mobile, `32px` desktop) and tightening content stack from `space-y-12` to `space-y-8 sm:space-y-10`.
     - *Catalog Section Bottom Gap Elimination*: Updated `#catalog-section` bottom padding from `pb-24 sm:pb-12` (`96px` mobile) to `pb-8 sm:pb-12` (`32px` mobile, `48px` desktop), and tightened `BookGrid` container and pagination top padding to `space-y-6 sm:space-y-8` and `pt-5 sm:pt-6 border-t border-border`, creating clean symmetrical breathing room around the `Previous / Page X / Next` bar.
     - *Editorial Quote Section Mobile Refinement*: Scaled outer section from `py-16` to `py-10 sm:py-16` and inner card padding from `p-8 sm:p-12 gap-8` to `p-6 sm:p-12 gap-6 sm:gap-8`.
     - *Footer Clearance for Mobile Floating Dock*: Relocated mobile floating dock scroll clearance (`fixed bottom-6`) from mid-page `#catalog-section` to the true document terminus in `Footer` (`pt-10 sm:pt-14 pb-24 md:pb-8` and `gap-8 md:gap-10`).
- **Consequences**:
  - Catalog pagination transitions smoothly across batch boundaries without abrupt scroll snapping or height collapse.
  - Clicking the Bookarium brand logo reliably resets the catalog home view to Page 1 with a clean URL and default filters.
  - Clicking an active navigation tab acts as a reliable "back to page 1 & top" shortcut for users.
  - Toolbar layout is more compact and cleaner across tablet and desktop viewports with a single high-precision telemetry badge.
  - Vertical rhythm across the entire Catalog page is visually balanced and proportional across mobile, tablet, and desktop breakpoints without empty voids.
  - Strict type safety and 100% test coverage maintained across `BookGrid.test.tsx`, `Navbar.test.tsx`, `StickyCatalogToolbar.test.tsx`, `LiteraryQuotes.test.tsx`, `EditorialQuoteSection.test.tsx`, `Footer.test.tsx`, and `page.test.tsx`.

## ADR-065: Tablet Bookshelf Spine Modal, Dedicated Bookmark Resume CTA & Hermetic CI Navigation Physics
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. *Tablet Bookshelf Spine Tap Navigation*: On tablet viewports ($640\text{px} \le \text{width} < 1024\text{px}$, such as iPads), tapping a 3D book spine on the Bookshelf rack previously bypassed curation controls and directly launched the Reader (`/read/[id]`) because the modal breakpoint was locked to mobile (`< 640px`), and CSS `:hover` states do not persist on touch screens. Tablet readers had no way to rate, move shelves, download offline, or remove books from the spine rack.
  2. *BookmarkCard Accidental Reader Launches*: In the Reading Ledger (`BookmarkCard.tsx`), clicking either the book cover thumbnail or the book title text directly launched the Reader via `handleResume()`. This conflicted with user expectations for card activation/focus and precluded future expansion of cover/title interactions (e.g., expanding detailed volume metadata or opening inspection modals).
  3. *CI Host Runner Hardware Concurrency Mismatch*: In GitHub Actions CI (Ubuntu 2-vCPU runner), `Navbar.test.tsx` failed because `usePerformanceTier` fell back to `medium` or `low` tier (`navigator.hardwareConcurrency <= 4`), preventing the high-tier active underline cradle from executing as expected on local multi-core workstations (`cores > 4`).
- **Decision**:
  1. **Tablet Bookshelf Touch Parity (`src/components/presentation/BookshelfRack.tsx`, `src/components/presentation/bookshelf/BookshelfSpine.tsx`)**:
     - Updated `handleSpineClick` in `BookshelfRack.tsx` to open `BookshelfMobileModal` when `window.innerWidth < 1024` (aligning with `BookCard` and `page.tsx` touch-first tablet conventions).
     - Adjusted hover card popover visibility in `BookshelfSpine.tsx` from `hidden sm:group-hover:flex` to `hidden lg:group-hover:flex` to prevent touch-device hover phantom cards on tablets.
  2. **Dedicated Resume CTA on Reading Ledger (`src/components/presentation/BookmarkCard.tsx`)**:
     - Removed `Link` import and wrapper around the book title, converting it to an accessible `<span>` inside the `<h3>` heading.
     - Removed `onClick={handleResume}` from the book cover thumbnail (`data-testid="bookmark-card-cover"`), so taps and clicks now cleanly bubble to card activation (`onActivate`) without prematurely launching the Reader.
     - Preserved Reader launching exclusively on the dedicated, accessible **"Resume"** / **"Read Again"** primary button.
  3. **Hermetic CI Performance Tier Mocking (`src/components/presentation/Navbar.test.tsx`)**:
     - Explicitly mocked `usePerformanceTier` to return `{ tier: 'high', isLowTier: false, isMediumTier: false, isHighTier: true }` within high-tier gliding active underline cradle test cases (with the cradle subsequently unified across `medium` and `high` tiers in `ADR-072` Decision Item 4).
     - Guaranteed 100% deterministic test execution across any CI runner architecture, regardless of CPU core count.
- **Consequences**:
  - Tablet users enjoy complete parity with mobile for spine curation (star ratings, shelf reorganization, offline downloads, deletion) without accidental navigation.
  - Reading Ledger cards can be selected, activated, and inspected without unwanted page jumps, paving the way for future volume detail drawer interactions.
  - Zero false-positive or false-negative test failures across all local and remote CI runner environments.
  - 100% test coverage maintained across `BookshelfRack.test.tsx`, `BookshelfSpine.test.tsx`, `BookmarkCard.test.tsx`, and `Navbar.test.tsx`.

## ADR-066: Dedicated Favorites Cover Grid, Tablet Notebook Toolbar Collision Elimination & Unified Active-Shelf Clear Action
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. *Catalog ViewMode Leaking into Favorites*: When switching Catalog from Cover Grid to 3D Bookshelf Spine view (`viewMode = 'shelf'`), `BookGrid` in `page.tsx` evaluated `viewMode={activeView === 'bookshelf' ? 'shelf' : viewMode}`, unintentionally forcing `Favorites` into the 3D wooden spine rack without a toggle in `Favorites` to switch back. This also bypassed the custom Favorites empty state (`activeViewMode !== 'shelf' && books.length === 0`), showing a generic catalog empty rack.
  2. *Tablet Notebook Search/Controls Row Flex Collision*: In `CollectionToolbar.tsx`, the layout switched from stacked (`flex-col`) to a single row at `md:flex-row` ($768\text{px}$). In `NotebookView.tsx`, the `By Book` and `Chronological` mode buttons revealed text labels at `sm:inline` ($640\text{px}$), requiring $\sim 215\text{px}$. On tablet viewports ($768\text{px}$), the combined width of Search Input ($\text{min-w } 220\text{px}$) and controls cluster ($\text{Sort} \sim 230\text{px} + \text{Toggle} \sim 215\text{px} + \text{Pagination} \sim 95\text{px} = 560\text{px}$) exceeded container width ($696\text{px}$). Because the controls container was `sm:justify-end min-w-0` while all children were `flex-shrink: 0`, the controls cluster overflowed leftward directly on top of the Search input box.
  3. *Bookshelf Clear Action Redundancy & Shelf Isolation*: On the Bookshelf page, a redundant red `Clear Offline Shelf` / `Clear Offline (N)` button (shortened to `Clear (N)` on mobile) was located on the shelf switcher bar (and batch `Download Shelf Offline` was subsequently retired in `ADR-069` Decision Item 5). Meanwhile, the top `SectionHeader` button (`Clear Bookshelf`) blindly wiped `savedBooks` across the entire library, ignoring whether the user was viewing `General`, a specific custom shelf, or the `Downloaded` smart shelf.
- **Decision**:
  1. **Dedicated Favorites Cover Grid *(Superseded `v2.9.158` by `ADR-080` Item 130)* (`src/app/page.tsx`)**:
     - Originally pinned standalone `activeView === 'favorites'` to `'grid'` to stop Catalog viewMode leaks; subsequently replaced in `v2.9.158` when standalone Favorites consolidated into Bookshelf's always-visible `Favorites` virtual shelf with its own persistent `[Grid | Shelf]` layout toggle (`bookshelfViewMode`, default `'shelf'`).
  2. **Tablet Notebook Toolbar Layout & Icon-Only Toggle (`src/components/presentation/NotebookView.tsx`, `src/components/presentation/CollectionToolbar.tsx`)**:
     - Updated the `By Book` and `Chronological` label spans in `NotebookView.tsx` from `hidden sm:inline` to `hidden lg:inline`, displaying icon-only `<Layers />` and `<Clock />` pills on viewports $< 1024\text{px}$ (saving $\sim 150\text{px}$ of horizontal width).
     - Added `md:shrink-0` to the controls container in `CollectionToolbar.tsx` to prevent leftward flex overflow over the search input at all tablet viewports.
  3. **Unified Active-Shelf-Aware Top Clear Button & Lower Button Deprecation (`src/stores/useBookshelfStore.ts`, `src/app/page.tsx`, `src/components/presentation/BookshelfRack.tsx`)**:
     - Removed the redundant lower `Clear Offline Shelf` / `Clear Offline (N)` button from the `BookshelfRack` shelf pill bar.
     - Implemented `clearCustomShelfBooks(shelfId)` in `useBookshelfStore.ts` to delete only books assigned to a specific custom shelf without altering books on `General` or other shelves.
     - Made the top `SectionHeader` clear button dynamic:
       - **On `General`**: `Clear Bookshelf` $\to$ clears all saved books (`clearSavedBooks()`).
       - **On `Favorites` Virtual Shelf** *(added in `ADR-080` Item 130 / `v2.9.158`)*: `Clear Favorites` $\to$ clears all favorited books (`clearFavoriteBooks()`) after confirmation modal.
       - **On a Custom Shelf**: `Clear "{activeShelf.name}" Shelf` (disabled when shelf has 0 books to maintain zero CLS) $\to$ clears only books on that custom shelf (`clearCustomShelfBooks(shelfId)`).
       - **On `Downloaded` Smart Shelf**: `Clear Downloaded Shelf` $\to$ removes offline cached text copies (`removeAll(currentShelfBooks)`), freeing device storage while preserving saved books on the shelf.
- **Consequences**:
  - Catalog, Bookshelf, and Favorites each have clear, predictable view modes with zero cross-tab display leaks.
  - Search input and sort/mode controls on tablet Notebook view never collide or overlap.
  - Redundant lower trash buttons are eliminated; a single, elegant top-level clear button acts with complete active-shelf context and clear confirmation prompts.
  - 100% test coverage maintained across `page.test.tsx`, `useBookshelfStore.test.ts`, `BookshelfRack.test.tsx`, `NotebookView.test.tsx`, and `CollectionToolbar.test.tsx`.

---

## ADR-067: 7-Pillar SAST & OWASP Security Suite Extension & Zero-Warning ESLint Gate Enforcement

- **Date**: 2026-10-25
- **Status**: Superseded by ADR-073 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **ESLint Zero-Warning Gate**: Previously, `"lint": "eslint ."` in `package.json` executed without `--max-warnings 0`, allowing `@typescript-eslint/no-unused-vars` warnings in `BookPreviewModal.tsx`, `BookPreviewModal.test.tsx`, `useOfflineBooks.test.ts`, and `page.test.tsx` to exit with code `0` locally while surfacing warning annotations in GitHub Actions CI.
  2. **SAST & OWASP Security Suite Accuracy**: `Pass 0.5` and `Pass 0.75` in `scripts/verify-build.js` checked 5 token patterns and 5 basic pillars (`npm audit`, literal `fetch` regex, `dangerouslySetInnerHTML`/`eval`, literal `redirect('http...')`, and `MIT` + `b.copyright !== true`), and `Pass 0.75` was omitted from `scripts/generate-quality-report.js` telemetry. Extending the suite to statically verify Bookarium's full OWASP security surface (client-bundle privilege isolation, API route rate limiting, redirect-hop SSRF validation, DOM XSS sinks, dynamic auth redirect sanitization, PostgreSQL Row-Level Security & `SECURITY DEFINER` `search_path` isolation in `supabase/schema.sql`, and OWASP HTTP headers in `next.config.ts`) increases security assurance in a 100% deterministic, non-breaking way.
- **Decision**:
  1. **Zero-Warning ESLint Gate (`package.json`, `scripts/generate-quality-report.js`)**:
     - Resolved all 6 unused-variable warnings across `BookPreviewModal.tsx`, `BookPreviewModal.test.tsx`, `useOfflineBooks.test.ts`, and `page.test.tsx`.
     - Upgraded `"lint"` in `package.json` to `"eslint . --max-warnings 0"` and updated `scripts/generate-quality-report.js` to require `eslintWarnings === 0` for `PASSED` status.
  2. **Pass 0.5 Secret & Privilege Boundary Scanner (`scripts/verify-build.js`)**:
     - Added detection for fine-grained GitHub PATs (`github_pat_...`), Supabase Personal Access Tokens (`sbp_...`), EC/OpenSSH private keys, Slack/Discord webhooks, and `service_role_key` literals.
     - Added a Client-Bundle Privilege Guard ensuring `SUPABASE_SERVICE_ROLE_KEY` is never referenced inside `src/components/`, `src/hooks/`, `src/stores/`, or any `'use client'` module.
  3. **Pass 0.75 7-Pillar SAST & OWASP Security Suite (`scripts/verify-build.js`, `scripts/generate-quality-report.js`)**:
     - **Pillar 1**: Production runtime CVE audit (`npm audit --omit=dev --audit-level=high`).
     - **Pillar 2**: API route SSRF taint analysis (including template-literal interpolation), mandatory `RateLimiter.check()` enforcement across all `src/app/api/**/route.ts` handlers, and `redirect: 'manual'` + `isSafeUpstreamUrl()` verification on `api/books/content/route.ts` *(tier-2 PG mirror streaming and `url-validator.ts` were subsequently retired under `ADR-084`, replaced by `isAllowedR2EndpointUrl()` for private Cloudflare R2 fetches)*.
     - **Pillar 3**: Extended DOM XSS sink detection covering `dangerouslySetInnerHTML`, `eval()`, `new Function()`, `javascript:` URIs, `.innerHTML`/`.outerHTML` assignments, `document.write()`, and string-evaluated `setTimeout`/`setInterval`.
     - **Pillar 4**: Open redirect guard verifying no hardcoded external HTTP redirects and enforcing `sanitizeRedirectPath` + `resolveCanonicalAuthOrigin` on dynamic `NextResponse.redirect` routes using `searchParams`.
     - **Pillar 5**: Permissive license policy (`validatePackageLockAndLifecycle` banning `GPL`/`AGPL` copyleft packages) and `b.copyright !== true` public domain enforcement.
     - **Pillar 6**: Static PostgreSQL schema audit verifying every `CREATE TABLE [IF NOT EXISTS] public.<table_name>` in `supabase/schema.sql` has a matching `ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;` (`14` historical / `15` live RLS-enabled tables including `supabase_migrations.schema_migrations`, evolved via `ADR-073` Item 15 & `ADR-087` Item 12) and every `SECURITY DEFINER` function explicitly sets `SET search_path = ''`.
     - **Pillar 7**: Static `next.config.ts` audit verifying all 7 mandatory OWASP HTTP security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, alongside `X-DNS-Prefetch-Control`), `frame-ancestors 'none'`, and `isDev`-gated `'unsafe-eval'`.
     - Synchronized `pass075_sast_owasp` into `docs/quality-audit-results.json` and `docs/QUALITY_AUDIT_REPORT.md`.
- **Consequences**:
  - Unused variables or imports can never slip into GitHub Actions annotations unnoticed.
  - Database schema additions, API routes, and Next.js configuration changes are automatically audited against OWASP Top 10 and PostgreSQL RLS invariants prior to every commit with zero false positives.

---

## ADR-071: Bookshelf Cloud-Sync Metadata Preservation, Atomic Store Selectors, Cross-Layer Habit Telemetry & Viewport Ergonomics

- **Date**: 2026-10-28
- **Status**: Superseded by ADR-087 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Bookshelf Cloud-Sync Metadata Loss, Mount-Time Sync Storm & Re-Render Cascade**:
     - `fromCloudItemToBook` in `src/lib/adapters/book.adapter.ts` reconstructs a slim `GutendexBook` from Supabase's 6-column `bookshelf_items` / `user_favorites` tables (`subjects: []`, `bookshelves: []`, `translators: []`, `download_count: 0`, and cover-only `formats`, with `birth_year: null` / `death_year: null` if `book_authors` lacked parenthetical dates) *(historical context prior to `ADR-088` `CatalogBook` rename and `ADR-087` Item 8 snapshot-column retirement)*. During `executeBookshelfCloudSync` (`src/lib/bookshelf-cloud-sync.ts`), overwriting `savedBooks` and `favoriteBooks` directly with `reconstructedBooks` wiped rich local metadata cached in `localStorage` until `useCollectionAutoHeal` re-fetched `/api/books?ids=...`.
     - `useHydratedBookshelf()` in `src/stores/useBookshelfStore.ts` contained a `useEffect` calling `syncWithCloud(user.id)` on mount, and subscribed to all 19 state slices and actions of `useBookshelfStore`. Because `Navbar`, `BookCard`, `BookPreviewModal`, `src/app/page.tsx`, and `src/app/account/page.tsx` all invoked `useHydratedBookshelf()`, mounting a single page with 16 `BookCard` instances fired up to 18 concurrent `syncWithCloud` cascades (~72 duplicate Supabase REST requests) and forced every `BookCard`, `Navbar`, and `BookPreviewModal` to re-render on any bookshelf mutation.
     - `executeBookshelfCloudSync` called `set(...)` 6 separate times across sequential `await` points (causing intermediate UI renders), did not deduplicate `reconstructedBooks` when a volume belonged to multiple shelves, and caused `BookshelfRack.tsx` (`key="shelf-content-..."`) to unmount/remount the General shelf DOM when `cloudBookshelves` first populated from Supabase.
     - `src/app/page.tsx` kept `useBooks` (`enabled: !isOffline`) and `usePrefetchNextPage` active even when the user navigated directly to `/bookshelf`, `/notebook`, or `/bookmarks`.
  2. **Cross-Layer Habit Telemetry, Accolades Deduplication & Dynamic Viewport Ergonomics**:
     - `calculateCompletedBooksCount` (`src/lib/reading-analytics.ts`) was duplicated inline across `AccountHabitsCard.tsx` and `src/app/u/[username]/page.tsx`, and public scholar profiles (`/u/[username]`) could not display accurate completed book counts when `show_saved_books = false` because `public.user_reading_habits` lacked a `completed_books_count` column.
     - `AccountAccoladesCard.tsx` and `src/app/account/page.tsx` duplicated accolade unlock/near-unlock summary calculations instead of sharing a pure domain primitive in `src/lib/accolades-engine.ts`.
     - `StickyCatalogToolbar.tsx`, `AdvancedFilterDrawer.tsx`, `BackToTop.tsx`, `confirm-deletion/page.tsx`, `privacy/page.tsx`, `copyright/page.tsx`, and `global-error.tsx` used legacy `100vh` or lacked iOS/Android `env(safe-area-inset-bottom)` clearance.
- **Decision**:
  1. **Non-Regressive Cloud-to-Local Metadata Merge, In-Flight Mutex & Single-Commit Sync (`src/lib/bookshelf-cloud-sync.ts`, `src/stores/useBookshelfStore.ts`)**:
     - Added `mergeCloudBookWithLocal(cloudBook, localBook)` in `src/lib/bookshelf-cloud-sync.ts` to preserve rich local `subjects`, `bookshelves`, `translators`, `languages`, `copyright`, and `download_count` alongside non-regressive author lifespan merging and sanitized covers when reconciling cloud rows.
     - Added per-user in-flight mutex Maps (`inFlightOutboxFlushes` and `inFlightCloudSyncs`) to coalesce concurrent `executeFlushOutbox` and `executeBookshelfCloudSync` calls, parallelized `bookshelves`, `bookshelf_items`, `user_favorites`, and `user_book_curation` `SELECT` queries via `Promise.all` (`safeSelectByUser`), parallelized tombstone deletions via `Promise.allSettled`, deduplicated `reconstructedBooks` by `book_id`, and consolidated state updates into a single atomic `set(nextState)` in `finally` *(hardened `v2.9.149` to delete overlapping `defaultShelf` `book_id`s and check `{ error }` ahead of `ON DELETE CASCADE` in `executeDeleteCloudBookshelf`, add `.select('book_id')` 0-row upsert/outbox fallbacks in `executeMoveBookToShelf`, gate `lastFavoritesSyncAt`, `lastBookshelfSyncAt`, `lastAnnotationSyncAt`, `accoladesSyncController.markSynced`, and `bookshelfSyncController.markSynced` on upload success, and isolate background `evaluateAndUnlock` `.upsert()` rejections)*.
     - Removed the redundant mount-time `useEffect` in `useHydratedBookshelf()` (centralized auth-lifecycle and `online` sync remains in `src/app/providers.tsx`), and updated `enrichSavedBooks` to restore `subjects`, `bookshelves`, `languages`, and `download_count` *(originally also restricting `bookshelf_items` `.update()` calls to rows whose `book_authors` or `cover_url` changed — cloud `.update()` writes were subsequently retired in `ADR-087` Item 8 alongside those snapshot columns; `useBooks.ts` also hosts `usePrefetchNextPage`)* .
  2. **Granular Zustand Selectors, General Shelf Key Stability & View-Scoped Queries (`src/stores/useBookshelfStore.ts`, `src/components/presentation/Navbar.tsx`, `src/components/presentation/BookCard.tsx`, `src/components/presentation/BookPreviewModal.tsx`, `src/components/presentation/BookshelfRack.tsx`, `src/app/page.tsx`)**:
     - Exported atomic selector hooks `useIsBookFavorite(bookId)` and `useHydratedBookshelfCounts()` from `useBookshelfStore.ts`, and refactored `Navbar.tsx`, `BookCard.tsx`, and `BookPreviewModal.tsx` to subscribe only to their required primitive slices.
     - Stabilized `BookshelfRack.tsx` (`key={\`shelf-content-\${isViewingGeneral ? 'general' : (currentActiveShelfId || 'general')}\`}`) and `effectiveShelfKeyId` in `src/app/page.tsx` so initial cloud shelf resolution never remounts the General shelf DOM or resets `shelfPage`.
     - Scoped `useBooks` in `src/app/page.tsx` to `enabled: !isOffline && activeView === 'catalog'` *(previously also enabled for standalone `'favorites'` prior to `ADR-080` Item 130 / `v2.9.158`)* and `usePrefetchNextPage` to `activeView === 'catalog'`.
  3. **Idempotent `completed_books_count` Schema Evolution, Shared Analytics/Accolades Primitives & Viewport Ergonomics (`supabase/schema.sql`, `src/types/database.types.ts`, `src/lib/reading-analytics.ts`, `src/stores/useHabitsStore.ts`, `src/lib/accolades-engine.ts`, `src/components/account/AccountHabitsCard.tsx`, `src/components/account/AccountAccoladesCard.tsx`, `src/app/u/[username]/page.tsx`, `src/app/account/page.tsx`, `src/components/presentation/StickyCatalogToolbar.tsx`, `src/components/presentation/AdvancedFilterDrawer.tsx`, `src/components/ui/BackToTop.tsx`, `src/app/auth/confirm-deletion/page.tsx`, `src/app/privacy/page.tsx`, `src/app/copyright/page.tsx`, `src/app/global-error.tsx`)**:
     - Added `completed_books_count INTEGER NOT NULL DEFAULT 0` idempotently to `public.user_reading_habits` in `supabase/schema.sql` and `src/types/database.types.ts`, synchronized it in `useHabitsStore.syncWithCloud` using `Math.max(localCompletedCount, data.completed_books_count ?? 0)`, and centralized `calculateCompletedBooksCount` and `resolvePublicReadingHabits` in `src/lib/reading-analytics.ts`.
     - Extracted `computeAccoladesSummary(progressMap)` in `src/lib/accolades-engine.ts` for shared use across `AccountAccoladesCard.tsx` and `src/app/account/page.tsx`.
     - Upgraded viewport heights to `min-h-dvh` / `100dvh` and added `env(safe-area-inset-bottom)` clearance to mobile floating docks and drawers.
- **Consequences**:
  - Eliminated duplicate cloud-sync storms on page mount (~72 redundant requests reduced to 1 coalesced sync), preserved rich local book metadata across cloud syncs, and prevented whole-grid `BookCard` re-renders on isolated shelf mutations.
  - Public scholar sanctuaries (`/u/[username]`) accurately report completed volume counts regardless of bookshelf visibility settings.
  - Enforced tiered V8 coverage thresholds (`lines: 95%`, `statements: 95%`, `functions: 92%`, `branches: 85%`) in `vitest.config.mts` with 100% test pass rate across all 185 suites (subsequently hardened to `95.98%` statements across `257` suites / `2,629` tests under `ADR-080` Item 74).

## ADR-075: Tactile Bookshelf Spine Physics & Touch Selection Choreography

- **Date**: 2026-11-01
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Missing Tactile Feedback on Touch Devices**: On desktop, hovering a mouse cursor over a book spine on the bookshelf applies CSS `:hover` transforms (`group-hover:scale-105 group-hover:shadow-[0_16px_32px_-6px_rgba(0,0,0,0.65)] origin-bottom transition-all duration-300 ease-out`), creating the physical sensation of stepping forward and drawing the volume out from the bookcase.
  2. **Abrupt Modal Overlays on Touch & Tablets**: Touch screens (smartphones, iPads, tablets, and touchscreen laptops) do not have persistent cursor hover. When tapping a spine, `BookshelfRack` immediately opened `BookshelfMobileModal` without any active state on the spine element itself. As a result, the volume on the shelf underneath never physically elevated or drew forward, and when the user dismissed the modal, the volume never animated back into the shelf slot.
- **Decision**:
  1. **Controlled Active Spine State (`isActive` with 1:1 Cursor Hover Parity)**: Added `isActive?: boolean` to `BookshelfSpineProps` in `src/components/presentation/bookshelf/BookshelfSpine.tsx`. When `isActive` is true, the spine's outer container is promoted to `z-30` (`data-active-spine="true"`), and the hardcover spine element applies the exact same grounded physical transform as cursor hover (`translate-y-0 scale-105 shadow-[0_16px_32px_-6px_rgba(0,0,0,0.65)] origin-bottom z-30`) — eliminating artificial colored rings/outlines, vertical floating lift, and brightness distortions, keeping the volume firmly seated on the wooden bookcase shelf.
  2. **Two-Phase Anticipation Choreography (`BookshelfRack.tsx`)**: In `BookshelfRack`, introduced `activeSpineBookId` state and `openModalTimerRef`. On touch or compact viewports, tapping a book spine immediately elevates the spine and applies a subtle `120ms` micro-lead delay before mounting `BookshelfMobileModal`. This allows the user's eye to clearly witness the volume stepping forward from the wooden shelf rail before the action modal blooms into view.
  3. **Visual Inspection Anchor & Synchronized Return**: While the modal is open, the volume remains visibly drawn out behind the transparent backdrop (`bg-transparent`), maintaining spatial orientation. When the modal is dismissed (via `closeMobileSheet`), `activeSpineBookId` resets to `null`, smoothly gliding the spine back down (`translate-y-0 scale-100` over `300ms ease-out`) into its exact shelf slot as the modal fades out.
  4. **Accessibility & Reduced Motion**: Preserved `motion-reduce:transition-none` on the spine element for users with vestibular sensitivities.
- **Consequences**:
  - Immersive physical bookcase tactile feedback is now unified across Desktop (cursor hover) and Mobile/Tablet (tap-to-draw-out and dismiss-to-return).
  - Zero layout shift: uses GPU-accelerated CSS transforms (`translate-y`, `scale`, `box-shadow`) so neighboring books and horizontal shelf scrolling remain completely undisturbed.
  - 100% 1:1 co-located test coverage across `BookshelfSpine.test.tsx` and `BookshelfRack.test.tsx`.

## ADR-076: Mathematical Horizontal Alignment & Symmetric Shadow Physics for 3D Book Preview Spread

- **Date**: 2026-11-01
- **Status**: Retired & Superseded by ADR-080 (Original decision reverted/retired; retained in archive for history)
- **Context**:
  1. **Landscape Tablet Off-Center Shift**: In `BookPreviewModal.tsx`, when viewed on horizontal/landscape tablets (viewports 1024px to 1279px or height $\le 860\text{px}$), the open 3D book spread appeared shifted approximately 42px too far to the left, despite being perfectly centered when closed.
  2. **Mathematical Scale-Multiplication Root Cause**: In `src/app/globals.css`, `translateX` for the open book rig was set to `calc(var(--preview-card-width, 285px) * 0.37)` on tablets and `0.42` on desktop under the erroneous assumption that the translation offset needed to be multiplied by the child scale factor ($0.5 \times 0.74 = 0.37$). Because CSS `translateX` operates in the parent coordinate space rather than local scaled space, shifting by only 37% instead of 50% left the spine 42px to the left of the screen center.
  3. **Asymmetric Ambient Shadow Bleed**: To mask the original leftward offset, the perspective drop-shadow beneath the book stage had been given an asymmetric bounding box (`-left-72 -right-12` = 288px left vs. 48px right).
- **Decision**:
  1. **True $0.5 \times W$ Midpoint Translation (`src/app/globals.css`)**: Corrected `translateX` to `calc(var(--preview-card-width, 285px) * 0.5)` across both landscape tablet and desktop media queries (`.modal-preview-3d-stage.book-open .book-3d-rig`). *(Superseded in part by `ADR-080` Item `110`: under `transform-origin: center center`, scaling `.book-3d-rig` by `s` requires multiplying the `0.5 × W` spine shift by `s` — `0.42` for `scale(0.84)` and `0.37` for `scale(0.74)` — so the open spread spine aligns directly over the centered `personal-curation-toolbar`.)*
  2. **Symmetric Floor Shadow Physics (`src/components/presentation/BookPreviewModal.tsx`)**: Replaced `-left-72 -right-12` with balanced `-left-28 -right-28` (`preview-standing-shadow`), ensuring the floor shadow sits evenly beneath both the left and right open pages.
- **Consequences**:
  - Pixel-perfect horizontal centering parity across closed and open 3D preview states on all screen sizes, tablets, and desktop orientations.
  - The open book spread, center gutter, and personal curation toolbar now share a single coherent vertical axis.
  - 100% test coverage with zero regressions across `BookPreviewModal.test.tsx`, `BookshelfSpine.test.tsx`, and `BookshelfRack.test.tsx`.

---

## ADR-077: Scholar Sanctuary Ledger & Header Streak Badge in Account Identity Card

- **Date**: 2026-11-01
- **Status**: Superseded by ADR-080 (Consolidated into canonical owner; original retained for history)
- **Context**:
  1. **Cramped Statistics Strip on Compact Screens**: In `AccountIdentityCard.tsx`, library counters (`Shelved`, `Favorites`, `Notes`, `Shelves`, `Bookmarks`) and the reading streak pill (`🔥 0d Streak`) were rendered inside an overcrowded pill grid / horizontal strip (`identity-ribbon-stat-strip`). On mobile viewports (<400px), labels like `Bookmarks` and `Favorites` suffered from awkward word-wrapping or truncation.
  2. **Mixed Conceptual Categorization**: The reading streak represents a temporal habit and gamification achievement, yet was mixed horizontally into the same grid row as persistent library collection counts.
- **Decision**:
  1. **Promoted Header Streak Badge (`identity-streak-badge`)**: Elevated the reading streak pill into the top identity header row alongside the `Verified Reader` / `Email Unverified` status pill. Clicking it opens the Habits $\to$ Streaks & Accolades view.
  2. **[Superseded in v2.9.56 per ADR-080 Item 89] Scholar Sanctuary Ledger (`identity-ribbon-stat-strip`)**: Originally transformed the lower stat strip into a balanced 5-column stacked ledger (`SHELVED`, `FAVORITES`, `NOTES`, `SHELVES`, `BOOKMARKS`). Retired in `v2.9.56` (`ADR-080` Item 89) to declutter `AccountIdentityCard.tsx` and eliminate navigation links already duplicated in `<Navbar>`, removing `AccountRibbonStats` and unused counter selectors from `src/app/account/page.tsx` while keeping Decision Item 1 (`identity-streak-badge`, passed directly via `readingStreak`).
  3. **Touch-Target & Truncation Elimination**: The vertical stacked architecture provides ~48px touch targets without horizontal text clipping on mobile screens down to 320px width.
- **Consequences**:
  - Dramatically improves mobile readability, hierarchy, and aesthetic polish in the Account Hub.
  - Establishes a clean separation between collection counts and habit streaks.
  - 100% 1:1 co-located test coverage across `AccountIdentityCard.test.tsx` and `src/app/account/page.test.tsx` with zero ESLint warnings.

---

## ADR-078: Babel 8 AST Engine, ESLint 10 Flat Config & Core Dependency Upgrades

- **Date**: 2026-11-01
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  1. **Babel 8 Major Release & `ImportExpression` AST Shift**: `@babel/parser` v8 (`8.0.8`) and `@babel/traverse` v8 (`8.0.8`) transitioned to native ES modules (loaded via Node 22/24 `require(esm)`), bundled first-party TypeScript definitions (obsoleting `@types/babel__traverse`), and aligned dynamic `import('...')` nodes with the ESTree `ImportExpression` specification (`node.source.value`) instead of Babel 7's `CallExpression(callee: Import)`.
  2. **ESLint 10 Major Release & Core Ecosystem Bumps**: ESLint v10 (`10.13.0`) finalized flat-config-only execution (`eslint.config.mjs`) and property-based `RuleContext` APIs (`context.filename`, `context.sourceCode`), alongside new releases of `@tanstack/react-query` (`5.105.0`), `zustand` (`5.0.16`), and `postcss` (`8.5.32`).
- **Decision**:
  1. **Lockstep Babel 8 Upgrade & Dual-Compatible `ImportExpression` Visitors (`package.json`, `scripts/lib/ast-parser.js`, `scripts/generate-parser-docs.js`, `scripts/eslint-rules/bookarium-security.js`)**:
     - Upgraded `@babel/parser` and `@babel/traverse` in lockstep to `^8.0.8` and removed `@types/babel__traverse`.
     - Normalized `@babel/traverse` module loading (`traverseModule.default || traverseModule`) and added `ImportExpression` AST visitors alongside `CallExpression` in `scripts/lib/ast-parser.js` and `scripts/eslint-rules/bookarium-security.js` (`no-client-server-boundary-violation`).
  2. **ESLint 10 & Runtime Dependency Synchronization (`package.json`, `scripts/verify-build.js`, `scripts/generate-quality-report.js`)**:
     - Upgraded `eslint` to `^10.13.0` *(subsequently updated within v10 to `^10.16.0`)*, `@tanstack/react-query` to `^5.105.0` *(`^5.108.4`)*, `zustand` to `^5.0.16` *(`^5.1.0`)*, and `postcss` to `^8.5.32` *(`^8.5.33`)*.
- **Consequences**:
  - All 5 open Dependabot pull requests (`#15` through `#19`) are resolved in a single zero-drift, non-breaking upgrade.
  - Dynamic `next/dynamic` imports and client/server boundary checks operate identically across Babel 8 AST and ESLint 10 ESTree parsers.
  - Zero ESLint warnings/errors, zero Knip dead dependencies, and 100% pass rate across all 7 quality gateways.

---

## ADR-088: Canonical `CatalogBook` & `CatalogResponse` Type System Rename (Completing `ADR-080`)

- **Date**: 2026-11-24
- **Status**: Historical (Archived one-time migration/refactor; retained for history)
- **Context**:
  - `ADR-080` retired all external `gutendex.com` API endpoints, client failovers, CSP entries, and runtime UI mentions, intentionally deferring renaming of internal TypeScript DTO interfaces (`GutendexBook`, `GutendexResponse`) and mapper helpers (`toGutendexBook`, `toGutendexBookFromCloudRow`, `featuredHeroToGutendexBook`, `gutendexBookToFeaturedHeroBook`, `mapDatabaseBookToGutendexBook`) across `src/` so the initial decommission stayed low-churn.
  - Leaving `Gutendex*` identifiers inside active UI components, stores, hooks, and domain adapters suggested lingering runtime coupling to external Gutendex even though Bookarium already served `Catalog*` types (`CatalogQueryResult`, `isClassicCatalogBook`, `toCuratedCatalogBook`).
- **Decision**:
  1. **Canonical `CatalogBook` / `CatalogResponse` Type System (`src/types/book.types.ts`, `src/types/catalog.types.ts`)**: Renamed `GutendexBook` $\rightarrow$ `CatalogBook` and `GutendexResponse` $\rightarrow$ `CatalogResponse` cleanly (removing legacy TypeScript aliases cleanly since `package.json` is `"private": true` and `tsc` / `knip` enforce 100% internal caller parity).
  2. **Adapter, Provider, Config & Internal Variable Alignment (`src/` across `40` production/mock files + `25` test suites)**: Renamed `toGutendexBook` $\rightarrow$ `toCatalogBook`, `toGutendexBookFromCloudRow` $\rightarrow$ `toCatalogBookFromCloudRow`, `featuredHeroToGutendexBook` $\rightarrow$ `featuredHeroToCatalogBook`, `gutendexBookToFeaturedHeroBook` $\rightarrow$ `catalogBookToFeaturedHeroBook`, `mapDatabaseBookToGutendexBook` $\rightarrow$ `mapDatabaseBookToCatalogBook`, `gutendexBooks` $\rightarrow$ `catalogBooks`, `isDirectGutendexBook` $\rightarrow$ `isDirectCatalogBook`, and `gutendexPayload` $\rightarrow$ `catalogBookPayload`, updating JSDoc contracts (`@invariant` in `bookshelf-cloud-sync.ts`) and test suites cleanly.
  3. **Preserved Regression & Security Guardrails**: Kept `checkStringForRetiredGutendexUrl` (`scripts/eslint-rules/bookarium-security.js`), retired CLI notice (`scripts/ingest-catalog.js`), negative UI regression assertions (`copyright/page.test.tsx`, `Footer.test.tsx`), and all HTTP JSON field names, IndexedDB stores, `localStorage` keys, and PostgreSQL columns unchanged.
- **Consequences**:
  - Eliminates all active `Gutendex*` symbols across TypeScript source, tests, system contracts, and AST architecture catalogs with 100% backwards-compatible runtime API/storage parity.

---
