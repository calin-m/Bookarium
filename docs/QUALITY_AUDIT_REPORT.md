# Quality Audit & Test Suite Catalog Report

**Last Generated**: Sat, 02 Jan 2027 04:10:32 GMT  
**Overall Status**: 🟢 PASSED  
**Total Test Suites**: 494 passed  
**Total Verified Tests**: 4211 passed  

> _Note: Suite inventory, V8 coverage thresholds, and Pass 6 ESLint/Knip metrics are computed live (or via `--pass6-verified` inside `verify:build`); sibling gateway rows reflect the full 7-Gateway `verify:build` specification._

---

## 🛡️ 7-Gateway Quality Summary

| Gateway | Check | Status | Details |
|---|---|---|---|
| **Pass 0.5** | Secret, File/Path, Env & Graph Scanner | ✅ Passed | 0 exposed tokens/JWTs, forbidden files, Trojan Source / zero-width chars across `.mts`/`.cts`/`.jsx` & committed `.husky/` hooks, undocumented `process.env.*` vars across `src/`, `scripts/`, `public/sw.js`, & root JS/TS configs, or transitive client->server leaks |
| **Pass 0.75** | SAST, Lockfile, License & AST Taint Suite | ✅ Passed | 7-Pillar OWASP + Single-Pass Full-Tree `npm audit --json` + Lockfile SRI + Offline `GPL`/`AGPL` License SCA + GitHub Actions Workflow Guard + Comment-Stripped SQL RLS Parsing (`validateSqlSchemaSecurity`) + `.husky/pre-commit` (plus optional `.husky/pre-push`) Static Verification + `sast-validators.js` AST Suite + 9-Rule AST & Request-Taint verification across `src/`, `scripts/**/*.{js,cjs}`, `public/sw.js`, & root JS/TS configs |
| **Pass 1** | TypeScript Compiler | ✅ Passed | Strict type checking (`next typegen && tsc --noEmit`) 0 errors |
| **Pass 2** | MSW Server & Queries | ✅ Passed | Zero-spawn verification from Pass 3 `coverage/test-results.json` across `src/hooks/queries`, `src/app/api`, `src/app/auth/callback`, `src/app/covers`, & `src/app/og` (with on-disk suite-count parity) |
| **Pass 3** | Vitest Test Suite & V8 Coverage Threshold | ✅ Passed | **494/494 test suites passed** (4211 tests); V8 floors: Lines $\ge$ 96%, Statements $\ge$ 96%, Functions $\ge$ 93%, Branches $\ge$ 86% |
| **Pass 4** | Living Docs AST Sync | ✅ Passed | Content-idempotent `docs/ARCHITECTURE.md`, `docs/architecture/*.md`, `docs/CODEBASE_MAP.md`, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `docs/GUTENBERG_PARSER.md`, `docs/SYSTEM_CONTRACTS.md`, `docs/contracts/*.md`, `CHANGELOG.md`, `ROADMAP.md`, & `docs/QUALITY_AUDIT_REPORT.md` synced |
| **Pass 5** | ADR, Schema Parity, Graph & Co-Location Gate | ✅ Passed | 97 sequential ADRs, 19 governance docs, circular `SECURITY.md` & dynamic legal/erasure parity (`auditLegalDocumentationParity`), 0 broken Mermaid diagrams, 320 Tier-1..Tier-4 `@scope`/`@invariant` contracts + bidirectional `SYSTEM_CONTRACTS.md` parity, 0 stale doc/workflow paths or orphan lookup keys (14 maps), 1:1 SQL<->TS schema parity, 0 circular/parse-error/layer-violation/orphan modules & 100% co-located test suites validated |
| **Pass 6** | ESLint (9-Rule AST Security) & Knip | ✅ Passed | 0 lint errors, 0 lint warnings, 0 unused exports / dead files |
| **Pass 7** | Next.js Production Build & Live HTTP Probe | ✅ Passed | Production bundle compiled within budget with `.next/routes-manifest.json` security header audit & live `127.0.0.1` loopback HTTP/redirect smoke verification |

---

## 📊 Code Coverage Metrics

- **Lines**: **97.32%** (30897/31745) — *Target: $\ge$ 96%*
- **Statements**: **96.05%** (33052/34410) — *Target: $\ge$ 96%*
- **Functions**: **95.95%** (6089/6346) — *Target: $\ge$ 93%*
- **Branches**: **88.2%** (31239/35416) — *Target: $\ge$ 86%*

---

## 🧪 Comprehensive Test Suite Catalog (494 Suites / 4211 Tests)

### 🚀 App Routes & Pages (69 Suites · 398 Tests)

<details>
<summary><b><code>src/app/(app)/account/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes accurate account metadata and blocks search engine indexing`
- ✔ `renders children transparently without modifying DOM tree`

</details>

<details>
<summary><b><code>src/app/(app)/account/page.test.tsx</code></b> (30 tests)</summary>

- ✔ `renders guest prompt when unauthenticated and handles scroll to top via AccountBottomDock`
- ✔ `renders Scholar Profile by default with serene identity ribbon, streak badge jump, and un-tabbed Habits & Accolades`
- ✔ `renders 4 segmented tabs led by Scholar Profile with swipe guard, tablet md:inline labels, and tab switching`
- ✔ `glides GPU active tab capsule smoothly via translate3d when tab layout geometry is measurable`
- ✔ `supports keyboard navigation across 4 tabs with ArrowRight and ArrowLeft`
- ✔ `initializes active tab from URL search parameters (?tab=preferences), maps ?tab=symposiums to Scholar Profile, and deletes tab param on profile return`
- ✔ `falls back to Scholar Profile tab when search param has invalid value`
- ✔ `handles user preferences: atmosphere themes and catalog sticky scroll navigation`
- ✔ `handles password security lifecycle: current password validation, mismatch validation, strong password generation, forgot-password reset link, and password update`
- ✔ `supports verified email recovery mode (?tab=security&recovery=true) without requiring current password`
- ✔ `handles account deletion modal lifecycle: opening, cancellation, submission, and confirmation dismissal`
- ✔ `handles resending email verification on unverified account`
- ✔ `navigates back to bookmarks when swiping right on mobile`
- ✔ `renders Scholar Profile section on default tab and handles saving public preferences`
- ✔ `applies animate-view-slide-left when ?dir=forward is present and settles on animationEnd`
- ✔ `applies animate-view-slide-right when ?dir=backward is present and settles on animationEnd`
- ✔ `swipes left on Account to wrap forward to Catalog with ?dir=forward`
- ✔ `swipes right on Account to return backward to Bookmarks with ?dir=backward`
- ✔ `enforces overflow-x-clip on root and main layout containers and solid border-primary on active Tier-1 tab`
- ✔ `covers guest modal trigger, Navbar navigation, and preview mode (?preview=true)`
- ✔ `covers sign out, completedBooksCount, and error/catch recovery across profile, password, and deletion actions`
- ✔ `manages Active Device Sessions revocation, Sign Out Other Devices, and confirmed Sign Out All Devices on Security tab`
- ✔ `renders offline banner and guest local workspace when offline as a guest, and authenticated offline banner when signed in`
- ✔ `automatically defaults to security tab in recovery mode when session verifies and tabParam is omitted (?recovery=true)`
- ✔ `strips spoofed or unverified ?recovery=true from URL and keeps Current Password required`
- ✔ `suppresses history.replaceState when tab scrubbing is active in DOM ([data-scrubbing="true"])`
- ✔ `handles generic collection view swipe navigation fallback from Account view`
- ✔ `renders Clear All Local Data controls for online and offline guests and invokes clearGuestDeviceData on confirm`
- ✔ `renders layout-matched workspace skeleton while auth session is hydrating`
- ✔ `CQ-3: navigates home on identity sign-out rejection and redirects to partial warning on global sign-out failure`

</details>

<details>
<summary><b><code>src/app/(app)/auth/confirm-deletion/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes account deletion title and blocks search engine indexing`
- ✔ `renders children transparently without altering DOM tree`

</details>

<details>
<summary><b><code>src/app/(app)/auth/confirm-deletion/page.test.tsx</code></b> (9 tests)</summary>

- ✔ `renders loading state when isLoading is true`
- ✔ `renders expired/invalid link state when unauthenticated`
- ✔ `blocks ambient signed-in sessions missing fresh email OTP re-auth and allows resending a fresh link`
- ✔ `renders authenticated confirmation portal and handles successful deletion`
- ✔ `renders error message if deleteAccount fails`
- ✔ `falls back to re-verification required when verifyDeletionSession rejects and surfaces resend errors`
- ✔ `gates fresh verification resend behind Turnstile when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured`
- ✔ `Batch C (SEC-12): calls cancel_account_deletion_challenge() on Cancel & Keep Account and still navigates if RPC fails`
- ✔ `CQ-8: disables Delete while Cancel is in-flight and skips cancel RPC when offline`

</details>

<details>
<summary><b><code>src/app/(app)/auth/verify/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `enforces noindex, nofollow robots metadata for email verification interstitials`
- ✔ `renders children transparently`

</details>

<details>
<summary><b><code>src/app/(app)/auth/verify/page.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders a POST form to /auth/callback with hidden token_hash, type, and sanitized next inputs`
- ✔ `renders contextual copy for account deletion, password recovery, email change, and magic links`
- ✔ `renders invalid link fallback when token_hash or type is missing, unsupported, or oversized`
- ✔ `Batch B (SEC-14) / Batch C (SEC-L1): shows active-session warning for magiclink/email/signup/invite/recovery even when ?next=/auth/confirm-deletion`

</details>

<details>
<summary><b><code>src/app/(app)/compendium/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `defines canonical metadata pointing to /compendium`
- ✔ `renders children directly`

</details>

<details>
<summary><b><code>src/app/(app)/compendium/page.test.tsx</code></b> (4 tests)</summary>

- ✔ `hydrates 24h-cached taxonomies on cold SSR document loads`
- ✔ `skips SSR taxonomy fetches on client RSC transitions`
- ✔ `skips SSR taxonomy fetches on Service Worker precache requests`
- ✔ `degrades gracefully when SSR taxonomy fetch throws`

</details>

<details>
<summary><b><code>src/app/(app)/error.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders heading, description, and action buttons`
- ✔ `renders error digest when provided`
- ✔ `calls reset handler when Try Again button is clicked`
- ✔ `detects ChunkLoadError and performs a one-time online reload with offline/repeat fallback copy`

</details>

<details>
<summary><b><code>src/app/(app)/layout.test.tsx</code></b> (7 tests)</summary>

- ✔ `should expose valid metadata with OpenGraph, Twitter, and canonical alternates`
- ✔ `should render children within html structure alongside analytics and performance telemetry`
- ✔ `should render Schema.org @graph JSON-LD script declaring WebSite and universal WebApplication entities`
- ✔ `should gracefully handle cookie exception and fallback to US`
- ✔ `should prefer trusted x-vercel-ip-country header over client-writable geo cookie`
- ✔ `should render children cleanly when x-nonce header is present without serializing it to Providers`
- ✔ `should detect chunked Supabase OAuth session cookies (sb-*-auth-token.0) for SSR auth hint`

</details>

<details>
<summary><b><code>src/app/(app)/loading.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders an accessible loading screen with Bookarium branding and status announcement`

</details>

<details>
<summary><b><code>src/app/(app)/not-found.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders heading, literary quote, and navigation links`

</details>

<details>
<summary><b><code>src/app/(app)/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `skips DB catalog prefetch on RSC client transitions`
- ✔ `hydrates resolved jurisdiction catalog data into HomeClient on direct SSR requests`

</details>

<details>
<summary><b><code>src/app/(app)/read/[id]/layout.test.tsx</code></b> (13 tests)</summary>

- ✔ `generates rich metadata for a curated hero classic (Frankenstein #84)`
- ✔ `attaches verified ?s= share token to OpenGraph and Twitter card image URLs when x-bookarium-share-token is valid`
- ✔ `provides safe noindex fallback metadata for invalid book ID`
- ✔ `bypasses outbound network calls on client-side router navigation (rsc: 1 fast-path)`
- ✔ `detects client-side navigation correctly from various Next.js headers`
- ✔ `serves repeated requests from in-memory server cache without repeated database queries`
- ✔ `renders children, upgraded Schema.org Book JSON-LD (ReadAction & fallback image), and BreadcrumbList script`
- ✔ `includes /covers/<id>.jpg in OpenGraph and JSON-LD Book.image when R2 verifies cover existence`
- ✔ `enriches OpenGraph tags, meta keywords, translators, lifespan dates, formats, and JSON-LD genre array from catalog metadata`
- ✔ `marks explicitly confirmed-missing numeric book IDs as noindex while preserving fallback UI`
- ✔ `emits robots noindex for US copyright-restricted works`
- ✔ `falls back gracefully without noindex when catalog query times out or fails`
- ✔ `skips R2 HEAD cover verification completely when bookData is null on missing IDs`

</details>

<details>
<summary><b><code>src/app/(app)/read/[id]/page.test.tsx</code></b> (5 tests)</summary>

- ✔ `calls notFound() immediately for invalid, trailing-junk, INT4-overflow, or non-positive book IDs`
- ✔ `resolves curated book metadata on SSR and passes initialBook to BookReaderClient`
- ✔ `bypasses DB fetch on rsc: 1 client transitions unless book is already cached`
- ✔ `calls notFound() only when configured Supabase cleanly confirms book ID does not exist`
- ✔ `degrades gracefully without notFound() when Supabase lookup fails or is unconfigured`

</details>

<details>
<summary><b><code>src/app/(app)/read/[id]/reader-layout-utils.test.ts</code></b> (30 tests)</summary>

- ✔ `clears all cached items from serverMetadataCache and enforces LRU eviction at MAX_SERVER_METADATA_CACHE_ENTRIES`
- ✔ `returns true when rsc header is 1`
- ✔ `returns true when next-router-state-tree is present`
- ✔ `returns true when next-router-prefetch is present`
- ✔ `returns true when accept header includes text/x-component`
- ✔ `returns false for standard SSR page loads`
- ✔ `returns false when headers() throws`
- ✔ `returns null for non-numeric or falsy book IDs`
- ✔ `returns cached book immediately if present in serverMetadataCache`
- ✔ `resolves bundled featured book and populates serverMetadataCache without HTTP requests when Supabase is unconfigured`
- ✔ `resolves book directly from Supabase catalog when configured`
- ✔ `degrades gracefully to bundled FEATURED_HERO_BOOKS when Supabase query times out or fails`
- ✔ `records confirmed missing IDs only when configured Supabase cleanly returns not-found (not on timeouts or unconfigured env)`
- ✔ `normalizes tags, lifespan contributors, formats, featured opening hooks, and Gutenberg URL without duplicates`
- ✔ `extracts DB quote0 opening excerpts, handles non-English languages, epub fallbacks, and flags US copyright restriction`
- ✔ `falls back safely when subjects, bookshelves, formats, and authentic authors are absent`
- ✔ `anchors serverMetadataCache and confirmedNotFoundIds on globalThis`
- ✔ `returns false when R2 is unconfigured and maps HEAD probe statuses safely`
- ✔ `accepts strictly positive integer IDs up to MAX_READER_BOOK_ID and rejects malformed inputs`
- ✔ `resolves request book and layout metadata bundle with cached metadata on full document loads`
- ✔ `filters sentinel quote0 entries via filterValidBookPassages inside fetchBookData`
- ✔ `expires cached server metadata entries after SERVER_METADATA_TTL_MS and isolates per-request isConfirmedMissing`
- ✔ `bounds serverMetadataCache on overflow and prevents expired isolate entries from triggering Supabase fetches during client transitions`
- ✔ `deduplicates BCP-47 hreflang entries, sets x-default, and suppresses single-language or noindex books`
- ✔ `matches book bookshelves strictly against verified collection taxonomies`
- ✔ `warms shared content metadata cache inside setServerMetadataCache and keeps translation queries flat at top level`
- ✔ `filters copyright/none/restricted FRBR editions, sorts surviving translations deterministically, and prunes expiry cache entries`
- ✔ `falls back x-default to englishUrl, primaryLang, or selfUrl when no original edition exists`
- ✔ `memoizes verified author and collection taxonomy lookups and clears them via clearReaderTaxonomyLookupCache`
- ✔ `hits exact 0-hit quote0 mapping, headR2CoverExists probe, translation downloadCount sorting, and empty/error translation queries`

</details>

<details>
<summary><b><code>src/app/(app)/u/[username]/layout.test.tsx</code></b> (5 tests)</summary>

- ✔ `generates rich profile metadata, canonical URL, Twitter card, and ProfilePage JSON-LD for public scholars`
- ✔ `emits identical anti-enumeration noindex metadata and omits JSON-LD for private or nonexistent handles`
- ✔ `bypasses database lookup on uncached client-side RSC navigations without locking noindex`
- ✔ `includes book attribution in OpenGraph and Schema.org descriptions when bio originates from a highlight`
- ✔ `forwards verified x-bookarium-share-token onto profile OpenGraph image URL and drops tampered tokens`

</details>

<details>
<summary><b><code>src/app/(app)/u/[username]/page.test.tsx</code></b> (13 tests)</summary>

- ✔ `renders public scholar profile with habits, accolades, and bookshelves`
- ✔ `renders PrivateProfileNotice when profile does not exist in Supabase`
- ✔ `renders PrivateProfileNotice when profile has is_public = false`
- ✔ `resolves authenticated user profile from local store fallback when viewing own public profile`
- ✔ `filters out private bookshelves and respects show_saved_books and show_custom_shelves toggles`
- ✔ `handles empty username parameter and Navbar view navigation cleanly`
- ✔ `resolves array username parameter, computes streak fallbacks from active_dates, and uses local store shelf fallbacks when viewing own profile`
- ✔ `falls back to savedBooks General shelf when viewing own profile with no cloud shelves and handles Supabase query exceptions cleanly`
- ✔ `falls back to local auth, accolades, habits, and bookshelf stores when offline query throws or errors`
- ✔ `rejects wildcard handles (%) without querying Supabase and enforces exact case-insensitive handle equality against SQL _ wildcard matches`
- ✔ `hydrates normalized bookshelf_items from public.books in one batch and falls back cleanly for withdrawn IDs`
- ✔ `falls back to direct public.books hydration when Edge /api/books fails and uses local books for own profile`
- ✔ `renders full-width layout-matched sanctuary skeleton while profile query is pending`

</details>

<details>
<summary><b><code>src/app/(app)/u/[username]/profile-layout-utils.test.ts</code></b> (14 tests)</summary>

- ✔ `normalizes URL-encoded scholar handles safely`
- ✔ `collapses malformed handles directly to private_or_missing without querying Supabase`
- ✔ `returns unavailable when Supabase is not configured`
- ✔ `resolves public scholar profiles, caches hits, and evicts expired/LRU entries cleanly`
- ✔ `neutralizes SQL ILIKE underscore wildcard matches and caches hidden accounts uniformly`
- ✔ `returns unavailable without caching when query errors or throws`
- ✔ `anchors serverProfileCache on globalThis for warm serverless reuse`
- ✔ `preserves attributed highlight metadata on public scholar profile summaries`
- ✔ `prefers indexed get_public_profile_by_username RPC when available and falls back cleanly on PGRST202`
- ✔ `collapses malformed handles to private_or_missing and returns unavailable when Supabase is disabled`
- ✔ `resolves server-verified identity, attribution, and privacy-gated summary counts for public scholars`
- ✔ `returns unavailable instead of rendering partial zeroed counts when accolades or shelves fail`
- ✔ `returns private_or_missing cleanly via sentinel without throwing`
- ✔ `coalesces concurrent cold fetchPublicScholarProfileSummary calls and never caches unavailable errors`

</details>

<details>
<summary><b><code>src/app/(public)/about/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes accurate about metadata, canonical url, and Twitter summary card`
- ✔ `renders children transparently without modifying DOM tree`

</details>

<details>
<summary><b><code>src/app/(public)/about/page.test.tsx</code></b> (1 tests)</summary>

- ✔ `compiles statically with revalidate = false and renders reader-oriented overview`

</details>

<details>
<summary><b><code>src/app/(public)/authors/page.test.tsx</code></b> (1 tests)</summary>

- ✔ `exposes canonical metadata, formatted author cards with lifespans, and Schema.org JSON-LD`

</details>

<details>
<summary><b><code>src/app/(public)/authors/[slug]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `generates canonical metadata for verified authors and noindex fallback for unknown contributors`
- ✔ `calls notFound() for unknown authors ahead of book search and renders author bibliography + breadcrumbs`

</details>

<details>
<summary><b><code>src/app/(public)/collections/page.test.tsx</code></b> (1 tests)</summary>

- ✔ `exposes canonical metadata, JSON-LD, reading lists, categories, and cross-directory links`

</details>

<details>
<summary><b><code>src/app/(public)/collections/[slug]/page/[page]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `emits self-canonical metadata for valid page >= 2 and noindex for out-of-range pages`
- ✔ `permanently redirects /page/1, calls notFound() for invalid/empty slices, and renders page 2 pagination`

</details>

<details>
<summary><b><code>src/app/(public)/collections/[slug]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `generates canonical metadata for verified slugs and noindex for unknown slugs`
- ✔ `calls notFound() ahead of book queries for missing slugs and renders books + JSON-LD for verified slugs`

</details>

<details>
<summary><b><code>src/app/(public)/contact/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes accurate contact metadata, canonical url, and Twitter summary card`
- ✔ `renders children transparently without modifying DOM tree`

</details>

<details>
<summary><b><code>src/app/(public)/contact/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `compiles statically with revalidate = false and renders GitHub channels when intake form is unset`
- ✔ `renders the confidential intake portal button when LEGAL_CONTACT_FORM is configured`

</details>

<details>
<summary><b><code>src/app/(public)/copyright/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes accurate copyright governance metadata and canonical url`
- ✔ `renders children transparently without altering DOM tree`

</details>

<details>
<summary><b><code>src/app/(public)/copyright/page.test.tsx</code></b> (12 tests)</summary>

- ✔ `renders page header, badge, and back link to catalog`
- ✔ `renders Section 1: 100% Public Domain Manifesto`
- ✔ `renders Section 2: Multi-Jurisdiction Legal Matrix with Berne Convention rules`
- ✔ `renders Section 3: Project Gutenberg Compliance and policy links`
- ✔ `displays the email-free PUBLIC_USER_AGENT dynamically derived from SITE_CONFIG without stale legacy strings`
- ✔ `renders Section 4: HTTP 451, geolocation, and fail-closed heuristics`
- ✔ `renders Section 5: Notice & Takedown Protocol with GitHub tracker fallback when form is unconfigured`
- ✔ `renders Section 5: Notice & Takedown Protocol with confidential intake portal when configured`
- ✔ `renders Section 6: Upstream Open Cultural Archives and footer`
- ✔ `handles navigation actions from Navbar`
- ✔ `renders BackToTop button upon scrolling past threshold and triggers smooth scroll to top`
- ✔ `renders jump-to-section navigation pills and constrains narrative prose with max-w-prose`

</details>

<details>
<summary><b><code>src/app/(public)/eras/page.test.tsx</code></b> (1 tests)</summary>

- ✔ `exposes canonical metadata, links to all historical eras, and Schema.org structured data`

</details>

<details>
<summary><b><code>src/app/(public)/eras/[slug]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `generates canonical metadata for valid era slugs and noindex for invalid slugs`
- ✔ `calls notFound() ahead of queries for invalid eras and renders era works + breadcrumbs`

</details>

<details>
<summary><b><code>src/app/(public)/error.test.tsx</code></b> (1 tests)</summary>

- ✔ `displays error message, optional digest, and triggers reset on retry`

</details>

<details>
<summary><b><code>src/app/(public)/genres/page.test.tsx</code></b> (1 tests)</summary>

- ✔ `exposes canonical metadata, CollectionPage/BreadcrumbList JSON-LD, and links to all 32 genres and 20 languages`

</details>

<details>
<summary><b><code>src/app/(public)/genres/[slug]/page/[page]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `emits self-canonical metadata for valid page 2 and noindex for /page/1 or invalid page`
- ✔ `redirects /page/1, enforces MAX_HUB_PAGE bounds, rejects empty pages, and renders page 2`

</details>

<details>
<summary><b><code>src/app/(public)/genres/[slug]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `generates canonical metadata and noindex fallback for invalid slugs`
- ✔ `calls notFound() for unknown genre slugs and renders CollectionPage JSON-LD + books for valid slugs`

</details>

<details>
<summary><b><code>src/app/(public)/languages/[code]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `generates localized OpenGraph metadata and noindex fallback for invalid language codes`
- ✔ `calls notFound() for unknown language codes and renders CollectionPage JSON-LD + books for valid codes`

</details>

<details>
<summary><b><code>src/app/(public)/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes static ISR-safe metadata and viewport matching site defaults`
- ✔ `renders children, JSON-LD @graph, and PublicShellClient synchronously without dynamic headers or cookies`

</details>

<details>
<summary><b><code>src/app/(public)/not-found.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders accessible 404 recovery links for genres and catalog`

</details>

<details>
<summary><b><code>src/app/(public)/popular/page/[page]/page.test.tsx</code></b> (2 tests)</summary>

- ✔ `generates canonical metadata for valid page 2 and noindex for out-of-range page`
- ✔ `redirects /popular/page/1, enforces page bounds & empty page 404, and renders page 2`

</details>

<details>
<summary><b><code>src/app/(public)/popular/page.test.tsx</code></b> (1 tests)</summary>

- ✔ `exposes canonical metadata, ranked works, verified author link, and page 2 pagination`

</details>

<details>
<summary><b><code>src/app/(public)/privacy/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes accurate privacy metadata, canonical url, and Twitter summary card`
- ✔ `renders children transparently without modifying DOM tree`

</details>

<details>
<summary><b><code>src/app/(public)/privacy/page.test.tsx</code></b> (7 tests)</summary>

- ✔ `renders page header, data controller contact, and architectural manifesto with solid border-border`
- ✔ `renders all core GDPR and ePrivacy disclosure sections accurately`
- ✔ `provides working navigation links to catalog, account settings, and legal contact channels`
- ✔ `surfaces configured external legal contact form links when NEXT_PUBLIC_LEGAL_CONTACT_FORM is active`
- ✔ `handles Navbar view change callback by navigating via router`
- ✔ `renders BackToTop button upon scrolling past threshold and triggers smooth scroll to top`
- ✔ `renders jump-to-section navigation pills and constrains narrative blocks to editorial max-w-prose`

</details>

<details>
<summary><b><code>src/app/(public)/terms/layout.test.tsx</code></b> (2 tests)</summary>

- ✔ `exposes accurate terms metadata, canonical url, and Twitter summary card`
- ✔ `renders children transparently without modifying DOM tree`

</details>

<details>
<summary><b><code>src/app/(public)/terms/page.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders header, version badge, all 7 section headings, and solid border-border styling`
- ✔ `cross-links privacy, copyright, account security, and jump-to-section anchors`
- ✔ `surfaces configured external legal contact form when NEXT_PUBLIC_LEGAL_CONTACT_FORM is active`
- ✔ `navigates via Navbar and supports BackToTop scroll behavior`

</details>

<details>
<summary><b><code>src/app/api/books/content/asset-renders.test.ts</code></b> (3 tests)</summary>

- ✔ `exports 24h card CDN cache directives`
- ✔ `enforces HTTP 451 and non-US 503 fail-closed jurisdiction gates cleanly`
- ✔ `renders 1200x630 PNG cards with CORP cross-origin`

</details>

<details>
<summary><b><code>src/app/api/books/content/cover-asset.test.ts</code></b> (2 tests)</summary>

- ✔ `exports 30d CDN cover cache directives and same-origin headers`
- ✔ `streams verified R2 cover bytes, caches confirmed not_found at Edge and in isolate LRU, coalesces concurrent requests, and keeps unconfigured/errors uncached`

</details>

<details>
<summary><b><code>src/app/api/books/content/jurisdiction-gate.test.ts</code></b> (6 tests)</summary>

- ✔ `collapses Vary to Accept-Encoding for globally cleared Life+100 classics`
- ✔ `preserves country Vary header when metadata is null, borderline modern, or copyright: true even with old authors`
- ✔ `fails closed with 503 on unavailable metadata status (including concurrent US callers)`
- ✔ `returns 404 on confirmed missing metadata (including concurrent US callers)`
- ✔ `returns 503 for non-US caller when metadata is unconfigured/null`
- ✔ `returns 451 when restricted in caller jurisdiction and allows when cleared`

</details>

<details>
<summary><b><code>src/app/api/books/content/metadata-cache.test.ts</code></b> (12 tests)</summary>

- ✔ `stores and retrieves cached metadata correctly`
- ✔ `returns cached metadata if not expired without network fetch`
- ✔ `resolves bundled FEATURED_HERO_BOOKS metadata without HTTP fetch when unconfigured, and returns null for unknown IDs`
- ✔ `resolves metadata directly from Supabase when configured and present`
- ✔ `fails closed with unavailable status (no hero fallback caching) when Supabase query times out`
- ✔ `fails closed with negative-cached not_found when Supabase record is missing (including featured IDs)`
- ✔ `preserves featured translators in unconfigured Mode-0 fallback and keeps country-scoped Vary`
- ✔ `enriches missing lifespans on Supabase records from FEATURED_HERO_BOOKS`
- ✔ `caps bookMetadataCache at MAX_METADATA_CACHE_ENTRIES and evicts expired entries on lookup`
- ✔ `anchors metadata LRU cache on globalThis to survive Next.js HMR reloads`
- ✔ `sanitizes malformed or null elements in Supabase authors and translators arrays cleanly`
- ✔ `distinguishes confirmed not_found (negative-cached) from transient unavailable Supabase failures via resolveBookMetadataStatus`

</details>

<details>
<summary><b><code>src/app/api/books/content/route.security.test.ts</code></b> (9 tests)</summary>

- ✔ `rejects all ?url= query parameters including cloud metadata, loopback, spoofed domains, path traversal, and dangerous URI schemes without calling fetch`
- ✔ `blocks directory traversal and non-numeric ?id= payloads at parameter boundary`
- ✔ `fails closed with 503 when R2 is unconfigured and never contacts Project Gutenberg mirrors`
- ✔ `strictly confines outgoing text requests to private Cloudflare R2 S3 endpoints with redirect: manual`
- ✔ `protects backend from request flooding by enforcing 429 response`
- ✔ `rejects legacy type=card and arbitrary query param injection with 400 no-store`
- ✔ `enforces redirect: manual and rejects any 301/302 R2 upstream redirects`
- ✔ `strips all upstream server headers and sets explicit sanitized response headers`
- ✔ `rejects oversized R2 payloads and gzip bombs exceeding 15MB threshold`

</details>

<details>
<summary><b><code>src/app/api/books/content/route.test.ts</code></b> (36 tests)</summary>

- ✔ `should return 429 when client exceeds rate limits`
- ✔ `should return 400 if neither url nor id is provided`
- ✔ `should reject unknown query params, unsupported types, stray share tokens, and production ?country= overrides`
- ✔ `rejects legacy type=card with 400 no-store and routes type=cover through bookCoverRateLimiter`
- ✔ `should reject ?url= proxy attempts and non-numeric book IDs cleanly with 400 no-store`
- ✔ `should return HTTP 451 Unavailable For Legal Reasons when book is protected in UK`
- ✔ `should return HTTP 451 in local development via ?country=GB query parameter without headers`
- ✔ `should return HTTP 451 when book is protected in Mexico (Life + 100)`
- ✔ `should return HTTP 451 for US requests when catalog metadata flags copyright: true`
- ✔ `should return HTTP 503 fail-closed when metadata cannot be retrieved for international user`
- ✔ `should return HTTP 503 without external Gutenberg fallback when R2 is unconfigured`
- ✔ `should fetch and return book text from private R2 for valid public domain id in US`
- ✔ `should stream public domain book from R2 to GB user when metadata confirms death year <= 1955`
- ✔ `should return 502 if R2 storage requests fail or time out`
- ✔ `routes cold text reads directly to private R2 without querying retired public.books.content`
- ✔ `coalesces concurrent in-flight requests for the same bookId into a single R2 fetch`
- ✔ `Batch B (SEC-8): isolates coalesced R2 text fetch from leader disconnect and aborts upstream only when all waiters disconnect`
- ✔ `streams fresh plain text from private R2 on every miss without buffering warm text in isolate RAM`
- ✔ `streams directly from private Cloudflare R2 without querying books.content or contacting Project Gutenberg`
- ✔ `rejects R2 HTML outage pages and oversized gzip payloads fail-closed with 502`
- ✔ `streams cover image strictly from private R2 with Content-Type: image/jpeg and 30d cache headers`
- ✔ `returns 404 without falling back to Project Gutenberg when cover is missing in R2 or R2 is unconfigured`
- ✔ `returns 502 without Gutenberg fallback when R2 storage errors, redirects, exceeds 2MB, or serves HTML`
- ✔ `skips copyright metadata lookup for type=cover in non-US jurisdictions and streams R2 cover with browser caching`
- ✔ `fetches and gunzips books/<id>.txt.gz from private R2 directly on each CDN miss without buffering in a Tier 0 isolate LRU`
- ✔ `returns 404 on R2 NoSuchKey and 502 on R2 error without falling back to Project Gutenberg mirrors`
- ✔ `serves streamed R2 book text with 1h browser max-age and 7d Vercel-CDN-Cache-Control`
- ✔ `rejects type=card and share token ?s= with 400 no-store`
- ✔ `rejects browser document navigations and cross-site subresources with 403 no-store without burning rate limits or contacting R2`
- ✔ `keeps same-origin reader/cover fetches and cross-site type=card OG previews functional`
- ✔ `blocks explicit raw-text scrapers with 403, isolates contextless probes to bookContentUnverifiedRateLimiter (8/min), and collapses IPv6 /64 rotations`
- ✔ `returns 503 when R2 is unconfigured and streams validated .epub / .html.zip archives with sandboxed headers`
- ✔ `enriches plain-text 404 responses with availableFormat when a fallback archive exists in R2`
- ✔ `forwards caller request.signal to archive fetches and fails closed with 503 no-store on unexpected GET exceptions`
- ✔ `short-circuits wasted R2 HEAD probes on 404 when DB metadata already projects content_format`
- ✔ `handles pre-aborted caller signals and coalesced stream failures cleanly`

</details>

<details>
<summary><b><code>src/app/api/books/route.test.ts</code></b> (13 tests)</summary>

- ✔ `should reject disallowed scraper bots with 403 private, no-store ahead of rate limiting and DB work`
- ✔ `should reject unsupported query params and production ?country= overrides with 400 no-store and same-origin CORP`
- ✔ `should return 429 when client exceeds max request rate limit`
- ✔ `serves deterministic curated archive cache with no-store when Supabase is unconfigured`
- ✔ `forwards Life+70 and Life+100 jurisdiction headers and dev ?country= overrides cleanly`
- ✔ `passes topic, language, page, era, sort, mime_type, and normalized search parameters to catalog provider`
- ✔ `should query Supabase directly when configured and return source supabase without falling back on error`
- ✔ `should return 503 with no-store when pool=quotes and Supabase is unavailable`
- ✔ `should apply 12h global Edge cache for pool=quotes and 7d global Edge cache for jurisdiction-independent quote/ID lookups`
- ✔ `gracefully handles supabaseCatalogProvider.isHealthy() rejections for both curated fallback and pool=quotes`
- ✔ `returns 503 with no-store when searchBooks rejects with an unexpected non-CatalogProviderError`
- ✔ `forwards ?bookshelf= to searchBooks and serves separate Edge responses per bookshelf query`
- ✔ `forwards include_quotes=true only when ids is present and tags responses catalog,quotes`

</details>

<details>
<summary><b><code>src/app/api/books/taxonomies/route.test.ts</code></b> (10 tests)</summary>

- ✔ `rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting`
- ✔ `rejects unexpected query params and invalid taxonomy kinds with 400 no-store`
- ✔ `enforces catalogTaxonomiesRateLimiter with 429 fail-closed headers`
- ✔ `returns curated Mode-0 fallback taxonomies with no-store headers when Supabase is unconfigured`
- ✔ `serves live Supabase rows with 24h Edge cache headers, falls back to no-store when empty, and returns 503 no-store on errors`
- ✔ `serves repeated live requests from L4 cache and coalesces concurrent cold misses into one query`
- ✔ `serves on-demand single-row ?author_slug= full-corpus stats with strict validation and dedicated L4 cache`
- ✔ `serves on-demand single-row ?collection_kind=&collection_slug= full-corpus stats with strict validation and L4 cache`
- ✔ `serves global archive observatory stats via ?corpus_stats=1 with validation and 1-entry L4 cache`
- ✔ `Batch D (SEC-M9): isolates nonexistent author_slug and collection_slug lookups in 60s negative-hit caches without evicting positive LRU entries`

</details>

<details>
<summary><b><code>src/app/api/books/translations/route.test.ts</code></b> (6 tests)</summary>

- ✔ `rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting`
- ✔ `returns 400 with no-store cache when id is missing or invalid`
- ✔ `returns 200 with edge caching when translations are retrieved successfully`
- ✔ `returns 429 when rate limited`
- ✔ `rejects whitespace-padded book IDs with 400 no-store`
- ✔ `returns 503 with no-store cache on generic provider outage and 504 on timeout`

</details>

<details>
<summary><b><code>src/app/api/client-errors/route.test.ts</code></b> (5 tests)</summary>

- ✔ `rejects bots (403), cross-origin requests (403), invalid content-types (415), and oversized bodies (413)`
- ✔ `enforces isolated 10 req/min rate limiter`
- ✔ `drops /auth/* paths and malformed payloads silently with 204`
- ✔ `forwards valid sanitized beacons to reportServerError and returns 204 no-store`
- ✔ `handles content-length > limit, fallback request.text() bodies, empty/array/non-slash/blank-message beacons, and stream errors safely`

</details>

<details>
<summary><b><code>src/app/api/dictionary/route.test.ts</code></b> (4 tests)</summary>

- ✔ `rejects disallowed scraper bots (403), unexpected query params (400), and invalid prefixes (400)`
- ✔ `returns 429 when dictionaryRateLimiter ceiling is exceeded`
- ✔ `serves R2 shards with 30d Edge CDN cache headers, Vercel-Cache-Tag: dictionary, and 5m isolate LRU reuse`
- ✔ `caches confirmed not_found as 404 (s-maxage=86400) and fails closed 503 no-store on unconfigured/error`

</details>

<details>
<summary><b><code>src/app/api/profiles/card/profile-card-render.test.ts</code></b> (3 tests)</summary>

- ✔ `caches neutral Sanctuary card PNG across repeated invocations and exposes deterministic reset`
- ✔ `renders truncated long bio/displayName/attribution and applies validated share-token themes`
- ✔ `caches public scholar cards per card payload and share token and clears on clearPublicScholarCardCache()`

</details>

<details>
<summary><b><code>src/app/api/profiles/card/route.test.ts</code></b> (5 tests)</summary>

- ✔ `rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting`
- ✔ `enforces profileCardRateLimiter (20/min) and rejects unexpected query parameters with 400 no-store`
- ✔ `collapses missing, private, malformed, and unavailable handles uniformly into a neutral PNG card (ADR-033)`
- ✔ `renders a themed 1200x630 PNG scholar card honoring handle-signed ?s= visual flags and ignoring tampered tokens`
- ✔ `fails closed with 503 no-store if scholar card resolution throws unexpectedly`

</details>

<details>
<summary><b><code>src/app/api/profiles/directory/route.test.ts</code></b> (6 tests)</summary>

- ✔ `blocks disallowed scraper bots with 403 private, no-store`
- ✔ `rejects unexpected search params and out-of-range page numbers with 400 no-store`
- ✔ `returns 429 when profileDirectoryRateLimiter is exhausted`
- ✔ `returns Edge-cached non-bio scholar cards and serves warm isolate cache hits`
- ✔ `returns empty 200 no-store in Mode 0 when Supabase is unconfigured`
- ✔ `fails closed with 503 no-store and reports server error on RPC failure`

</details>

<details>
<summary><b><code>src/app/api/profiles/revalidate/route.test.ts</code></b> (8 tests)</summary>

- ✔ `rejects unexpected query params with 400 and enforces rate limiting with 429`
- ✔ `blocks cross-site Sec-Fetch-Site, same-site, mismatched Origin, headerless requests with 403, and non-JSON with 415`
- ✔ `returns 503 when Supabase is unconfigured and 401 when unauthenticated`
- ✔ `surgically evicts and revalidates caller handle and vacated previousUsername only (blocks live-owner IDOR)`
- ✔ `ignores malformed previousUsername payloads while still revalidating live handle`
- ✔ `CQ-10: allows canonical SITE_CONFIG.SITE_URL origin behind self-hosted reverse proxies without TRUSTED_PROXY_HOPS`
- ✔ `Batch D (SEC-L11): returns 413 on oversized Content-Length or streamed > 2048B bodies, blocks missing-profile callers from purging previousUsername, and enforces per-user rate limit`
- ✔ `handles invalid JSON, non-object JSON, ownership RPC throw, request.text fallback, and unhandled 503 catch`

</details>

<details>
<summary><b><code>src/app/auth/callback/route.test.ts</code></b> (17 tests)</summary>

- ✔ `exchanges PKCE code for session and redirects to sanitized next path on localhost`
- ✔ `normalizes Vercel preview deployment origins to the canonical production domain`
- ✔ `redirects to /?auth_notice=email_verified when PKCE code exchange fails due to cross-device missing code_verifier`
- ✔ `redirects to /?auth_notice=email_verified when PKCE code exchange fails with flow_state_not_found`
- ✔ `redirects bare GET token_hash links to /auth/verify (307 no-store) without auto-consuming OTP and verifies via same-origin POST`
- ✔ `redirects to /?auth_error=verification_failed when upstream error query param is present`
- ✔ `redirects to /?auth_error=verification_failed when POST verifyOtp fails or GET parameters are missing`
- ✔ `redirects to /?auth_error=verification_failed when exchangeCodeForSession fails with a generic error`
- ✔ `redirects to /?auth_error=oauth_failed when OAuth callback contains access_denied without OTP parameters`
- ✔ `redirects cross-device PKCE password recovery failures to /?auth_notice=recovery_cross_device`
- ✔ `redirects cross-device PKCE account deletion failures to /?auth_notice=deletion_cross_device`
- ✔ `preserves ?recovery=true only for verified recovery OTP or recovery PKCE exchanges and strips it otherwise`
- ✔ `forwards sanitized User-Agent and stamps bookarium-client-ip-sync on non-recovery, non-deletion exchanges only`
- ✔ `rejects control-character open redirects (/%09/evil.com), oversized tokens, and rate-limited bursts`
- ✔ `fails closed with safe verification_failed redirects when createClient rejects in GET or POST`
- ✔ `rejects malformed Origin headers, allows missing-Origin same-origin Sec-Fetch-Site fallback, rate-limits POST, and redirects on formData exceptions`
- ✔ `exempts stateless GET ?token_hash= 307 redirects and upstream error redirects from authCallbackRateLimiter quota`

</details>

<details>
<summary><b><code>src/app/covers/[file]/route.test.ts</code></b> (4 tests)</summary>

- ✔ `rejects browser document navigations and cross-site subresource hotlinks with 403 no-store while allowing headerless crawlers`
- ✔ `enforces valid .jpg numeric pattern, disallowed query params, and rate limiting`
- ✔ `returns 404 no-store when R2 is unconfigured and caches confirmed not_found cover misses for 24h at the Edge`
- ✔ `fails closed with 503 no-store if an unexpected exception occurs during cover resolution`

</details>

<details>
<summary><b><code>src/app/global-error.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders critical error message and reset button`
- ✔ `displays error digest when available`
- ✔ `includes inline fallback styles and handles ChunkLoadError copy`

</details>

<details>
<summary><b><code>src/app/global-not-found.test.tsx</code></b> (1 tests)</summary>

- ✔ `sets noindex metadata, injects pre-paint theme script in head, and renders 404 recovery anchors`

</details>

<details>
<summary><b><code>src/app/manifest.test.ts</code></b> (2 tests)</summary>

- ✔ `returns valid metadata complying with PWA standards`
- ✔ `includes required icon sizes and purposes for desktop and mobile installation`

</details>

<details>
<summary><b><code>src/app/og/books/[file]/route.test.ts</code></b> (4 tests)</summary>

- ✔ `rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting and Satori rendering`
- ✔ `renders 1200x630 PNG social card cleanly for valid .png IDs and verified ?s= share tokens`
- ✔ `rejects invalid extensions, disallowed query parameters, restricted works (451), and rate-limit excess`
- ✔ `fails closed with 503 no-store if an unexpected exception occurs during card resolution`

</details>

<details>
<summary><b><code>src/app/providers.test.tsx</code></b> (23 tests)</summary>

- ✔ `should render children within QueryClientProvider`
- ✔ `should call syncAllStoresWithCloud only after auth initialization finishes (!isLoading)`
- ✔ `should sequence verifyActiveSessionValidity ahead of syncAllStoresWithCloud on window online event and abort when revoked`
- ✔ `should trigger syncAllStoresWithCloud on document visibilitychange when user is logged in and cooldown passed`
- ✔ `opens AuthModal with confirmation statusMessage when ?auth_notice=email_verified is present on mount`
- ✔ `opens AuthModal in forgot_password view when ?auth_notice=recovery_cross_device is present on mount`
- ✔ `opens AuthModal with deletion guidance when ?auth_notice=deletion_cross_device is present on mount`
- ✔ `opens AuthModal with expired link error when ?auth_error=verification_failed is present on mount`
- ✔ `opens AuthModal with OAuth failure notice when ?auth_error=oauth_failed is present on mount`
- ✔ `provides initialIsAuthenticated through useAuthHint context`
- ✔ `initializes theme in store when initialTheme is provided and never reverts client theme changes on rerender`
- ✔ `suppresses duplicate visibilitychange and auth-token-refreshed syncs within 5m cooldown or hidden tabs, and syncs again past 5m`
- ✔ `reconciles server-side session origin on mount and validates active session on online, visibilitychange, and visible 10m polling`
- ✔ `latches AuthModal mount on open, keeps exit-safe mount on close, and wraps children inside MotionConfig`
- ✔ `does not auto-open foreign sign-in AuthModal over an already signed-in user session on ?auth_notice=`
- ✔ `displays and dismisses account-deleted confirmation banner for ?account_deleted=true and clears registered QueryClient on auth teardown`
- ✔ `filters automated navigator.webdriver analytics events via @vercel/analytics/next beforeSend`
- ✔ `Batch A (SEC-1): sanitizeVercelTelemetryEvent drops /auth/* routes and strips sensitive auth params and hashes`
- ✔ `defers syncAllStoresWithCloud while local store cleanup is active and handles bookarium:auth-token-refreshed`
- ✔ `Batch B (F-06): renders and dismisses accessible alert banner on bookarium:storage-quota-exceeded`
- ✔ `Batch C (F-13): short-circuits heavy runtime effects on /auth/verify`
- ✔ `Batch C (F-13): opens AuthModal for ?auth=sign_in when signed out and cleans URL`
- ✔ `CQ-3: displays and dismisses global-signout-partial-notice banner when redirected with ?auth_error=global_signout_partial`

</details>

<details>
<summary><b><code>src/app/robots.test.ts</code></b> (3 tests)</summary>

- ✔ `returns valid crawler rules and sitemap location`
- ✔ `allows public canonical pages while strictly disallowing query parameter search crawling and private routes`
- ✔ `allows social preview unfurlers on /og/books/, disallows /covers/ for Amzn-SearchBot, and disallows bulk AI training and SEO bots`

</details>

<details>
<summary><b><code>src/app/sitemap.test.ts</code></b> (2 tests)</summary>

- ✔ `configures 24h ISR revalidation and exposes synchronous curated classics when Supabase is unconfigured`
- ✔ `queries up to Top 1,000 public-domain Supabase books without duplicates and falls back safely on errors`

</details>

### 🎨 Catalog & Presentation (71 Suites · 776 Tests)

<details>
<summary><b><code>src/components/compendium/CompendiumAcademicCitations.test.tsx</code></b> (1 tests)</summary>

- ✔ `switches between MLA/APA/Chicago/BibTeX styles and copies citation with confirmation`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumArchiveObservatory.test.tsx</code></b> (2 tests)</summary>

- ✔ `switches across all 4 observatory views and fires book/author callbacks`
- ✔ `renders directory-index fallback notice when fullStats is absent`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumArchivePanels.test.tsx</code></b> (5 tests)</summary>

- ✔ `supports default pagination (Prev/Jump/Next/pageSize) and Load More switching in footer`
- ✔ `renders chronological Timeline buckets, Century Jump Bar, and author drill-down`
- ✔ `renders Authors, shared Taxonomy, and Hub Directory grids cleanly`
- ✔ `handles Prev, focus/blur/invalid jump clamping, BCE/single-date lifespans, and empty timeline buckets`
- ✔ `renders shared empty states with Reset filters callback and aligned card elevation/grid classes across directory panels`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumAuthorBibliographyView.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders metadata, contemporaries, Works & Related grids, and handles drill-down actions`
- ✔ `shows loading/error states and resets Statistics sub-tab when author changes`
- ✔ `unblocks Statistics tab immediately when cached fullStats are already available`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumAuthorStats.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders KPI strip, sample notice, and switches cleanly across all 4 chart views with click-through`
- ✔ `renders full-catalog stats notice, Cleared/Restricted/Total stacked bars, and cold onSelectBookId click-through`
- ✔ `handles empty read counts, missing subjects, and undated authors gracefully`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumBookDossier.test.tsx</code></b> (6 tests)</summary>

- ✔ `returns null when bookId is null`
- ✔ `renders book metadata, formats, contributors, subjects, copyright passport, and copies citations`
- ✔ `closes via the Back button and ignores Escape while Share modal is open`
- ✔ `exercises translator links, multilingual editions, citation tabs, favorites/bookshelf, offline toggle, formats drawer, and cold fetch`
- ✔ `applies Sepia contrast token to offline uncached edition warning`
- ✔ `requests includeQuotes: true on cold dossier fetch and skips useFeaturedQuotes when quotes array is present`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumBottomDock.test.tsx</code></b> (7 tests)</summary>

- ✔ `hides cleanly when Book Dossier dialog is open`
- ✔ `guards the floating dock container with data-no-swipe="true"`
- ✔ `toggles floating Search popover, syncs query, clears, and dismisses with Escape`
- ✔ `opens slide-in filter drawer with active badge count and supports Quick Sort toggle`
- ✔ `switches to Back to Directory button in Author view`
- ✔ `mutes Scroll to top at top of page and scrolls smoothly when scrolled down`
- ✔ `hides the empty dock at scroll top on Historical Eras when no primary actions exist, and reveals once scrolled`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumChartPrimitives.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders KPI card and scope notice`
- ✔ `handles ranked popularity bar clicks and empty state`
- ✔ `renders interactive and static horizontal metric bars`
- ✔ `renders semantic donut card and clearance meters with accessible labels`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumClient.test.tsx</code></b> (20 tests)</summary>

- ✔ `renders Directory Explorer with activeView="compendium", filters authors client-side, and navigates via history.pushState (0 RSC pushes)`
- ✔ `synchronizes active tab, author, and book dossier on browser popstate navigation`
- ✔ `defaults to 24-item Pagination, supports Next/page-jump, Load More toggle, type-in minBooks, and slide-in drawer`
- ✔ `shows loading state while useBooks serves placeholder data on author switch`
- ✔ `switches directory tabs and renders reading lists cleanly`
- ✔ `renders author bibliography view with contemporaries and offline notice when offline`
- ✔ `switches to Timeline tab via history.pushState with 0 RSC pushes`
- ✔ `exercises all directory tabs, inline Escape/clear controls, Era/Sort dropdowns, A-Z jump bar, and Quick Sort dock toggles`
- ✔ `exercises author bibliography book tiles, related works, sort dropdown, contemporary switch, dock quick sort, and back-to-directory`
- ✔ `shows error notice when author bibliography query fails`
- ✔ `defaults author view to Bibliography, opens Statistics tab lazily, and resets sub-tab on author switch`
- ✔ `navigates to Bookshelf on swipe left, Catalog on swipe right, applies ?dir slide class, and respects guards`
- ✔ `suppresses swipes on non-tactile desktop viewports and resets to directory root on same-tab Compendium click`
- ✔ `renders compact Directory chrome without Back to Catalog, clears query across tab switches, shows empty-state reset, and styles offline banner for Sepia`
- ✔ `opens Reading Lists inline via ?collection=<slug> with 0 RSC pushes, Dossier backLabel, and same-tab reset`
- ✔ `cross-navigates from Collection Statistics Top Authors directly to inline ?author= view`
- ✔ `sorts Genres/Languages by weekly bookCount and falls back to verified author counts on Eras pre-sync`
- ✔ `opens the lazy Archive Observatory tab via ?tab=observatory with 0 RSC pushes`
- ✔ `handles dossier close/reset, touch cancel, and author back-to-directory flows cleanly`
- ✔ `hits exact 0-hit callbacks: dossier onSelectBook/onClose, navbar onViewChange, era counts, and name_desc sorting`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumCollectionStats.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders 4 KPIs, switches across all 4 views, and triggers book/author callbacks`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumCollectionView.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders metadata, public page link, sibling pills, sort dropdown, capped-48 notice, and opens book dossiers`
- ✔ `renders unknown collection, loading skeleton, error, and offline/empty states`
- ✔ `switches to lazy Statistics sub-tab, unblocks on cached fullStats, and resets on collection switch`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumDirectoryFilterBar.test.tsx</code></b> (3 tests)</summary>

- ✔ `stages draft input and commits atomically on submit, supporting Escape and clear controls`
- ✔ `toggles active letter off and hides form on eras tab`
- ✔ `shows taxonomy sort dropdown on genres and languages tabs`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumDossierActionRail.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders cover fallback, format labels, and fires action callbacks when public domain`
- ✔ `disables reading and hides Formats/Offline actions when restricted`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumFilterDrawer.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders nothing when closed`
- ✔ `stages numeric minBooks, era, sort, letter, browsing mode, and page size before applying`
- ✔ `adapts sections for Timeline, Reading Lists, and Author Bibliography views`
- ✔ `exercises Era radio, clear minBooks, Reading Lists sort, Timeline period, and Bibliography sort draft controls`
- ✔ `supports Arrow, Home, and End roving keyboard navigation across all radiogroups`

</details>

<details>
<summary><b><code>src/components/compendium/CompendiumPublicDomainPassport.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders 4-rule grid, anchor year, user region pill, and expands/resets country breakdown`

</details>

<details>
<summary><b><code>src/components/layout/PublicShellClient.test.tsx</code></b> (1 tests)</summary>

- ✔ `initializes saved theme on mount and filters webdriver analytics events`

</details>

<details>
<summary><b><code>src/components/presentation/AdvancedFilterDrawer.test.tsx</code></b> (25 tests)</summary>

- ✔ `should render drawer with all filter sections when open`
- ✔ `should stage era selection and commit on Show Results click`
- ✔ `should support multi-era selection and reset via All Historical Eras chip`
- ✔ `should stage sort order change and commit on Show Results click`
- ✔ `should stage genre facet selection and commit on Show Results click`
- ✔ `should support multi-topic selection and reset via All Subjects chip`
- ✔ `should stage format selection change and commit on Show Results click`
- ✔ `should support multi-format selection and reset via All Formats chip`
- ✔ `should support multi-language selection via touch chips and commit on Show Results`
- ✔ `should reset languages to empty string when clicking All Languages chip`
- ✔ `should discard uncommitted draft changes when closing drawer without applying`
- ✔ `should reset all filters on reset button click`
- ✔ `should apply filters and close drawer on apply button click`
- ✔ `should not render anything when isOpen is false`
- ✔ `should close when pressing the Escape key`
- ✔ `renders header icon container with theme-aware solid border-border without fractional opacity`
- ✔ `toggles full 32 Project Gutenberg Bookshelves and 20 Languages lists while keeping selected chips visible when collapsed`
- ✔ `never locks body or documentElement overflow across mobile, tablet, and desktop viewports for zero CLS`
- ✔ `renders with overflow-hidden and contain:strict on outer wrapper for GPU compositor isolation`
- ✔ `renders backdrop with touch-none and prevents default on touchmove and wheel to eliminate scroll bleed`
- ✔ `renders scrollable filter options container with overscroll-contain`
- ✔ `synchronizes external props on drawer open rerender, toggles chip deselection / All resets, and invokes individual fallback callbacks on Apply`
- ✔ `renders active filter chips without checkmark icons while maintaining aria-checked and active styles`
- ✔ `renders dynamic Curated Reading Lists and Genres & Categories sections and commits bookshelf selection`
- ✔ `supports Arrow, Home, and End roving keyboard navigation across Sort Ordering radiogroup`

</details>

<details>
<summary><b><code>src/components/presentation/AppShellChromeProvider.test.tsx</code></b> (7 tests)</summary>

- ✔ `classifies primary shell paths and resolves active views and slide directions accurately`
- ✔ `renders no Navbar on non-shell routes (safe when usePathname returns null)`
- ✔ `keeps Navbar mounted on primary paths, pre-warms taxonomies on hover/focus, and handles Compendium same-tab reset`
- ✔ `hides the persistent Navbar when a page registers hidden: true (offline reader fallback)`
- ✔ `applies optimistic active view immediately on Compendium click from Catalog and clears it after pathname navigation back to /`
- ✔ `consumes pending navigation direction once, ignores non-query catalog URLs, delegates home-shell callbacks, and handles account navigation`
- ✔ `triggers account navigation optimistic slide direction and handles /account click idempotently`

</details>

<details>
<summary><b><code>src/components/presentation/BookCard.test.tsx</code></b> (33 tests)</summary>

- ✔ `should render book title, author, and formats with invariant title budget`
- ✔ `should render multiple separate subject tag pills in the card body`
- ✔ `should open unabridged topics popover when clicking +N button`
- ✔ `should render link to /read/[id] when clicking Read button`
- ✔ `should toggle favorite and bookmark state on button clicks`
- ✔ `should call onDownloadClick when clicking Formats button`
- ✔ `should call onPreviewClick when clicking book cover visual on desktop`
- ✔ `should call onPreviewClick on mobile when clicking book cover visual in catalog view`
- ✔ `should navigate to /read/[id] on mobile when onPreviewClick is omitted`
- ✔ `should call onPreviewClick on mobile when activeView is favorites`
- ✔ `applies responsive active styling (desktop hide, mobile highlight) when isPreviewActive is true`
- ✔ `should render cursor tooltip on hover when onPreviewClick is provided`
- ✔ `routes Gutenberg cover URLs through /api/books/content and renders dark typographic fallback immediately on cover error`
- ✔ `falls back to offline IndexedDB cover blob when image error occurs while offline`
- ✔ `triggers background local cover warming when online mirror image loads`
- ✔ `triggers preview on Enter or Space key press on cover`
- ✔ `updates cursor tooltip to Add to Favorites and Add to Bookshelf when hovering action buttons`
- ✔ `opens confirmation modal when removing from favorites and removes only when confirmed`
- ✔ `cancels favorite removal when Cancel is clicked in confirmation modal`
- ✔ `opens confirmation modal when removing from bookshelf and supports cancel or confirm`
- ✔ `renders Protected (GB) badge and disabled Restricted button when book is protected in UK`
- ✔ `isolates tooltips and disables rating click when a book is restricted on favorites/bookshelf views`
- ✔ `applies opacity and grayscale to cover image when book is restricted`
- ✔ `opens unconstrained popover when clicking +N tag and invokes onTopicClick`
- ✔ `enforces min-w-0 on card root and inner metadata flex column to prevent mobile grid blowout`
- ✔ `preserves neutral editorial card border, shadow-booksaw elevation, and clean topic badges without orange hover borders`
- ✔ `renders interactive #ID pill instead of reading status badges, handles direct tag clicks, restricted cover clicks, and favorite/bookshelf tooltips`
- ✔ `renders interactive Downloaded badge on cover when isOffline is true and handles click`
- ✔ `dims cover, shows Not Downloaded status, and disables Read and Get buttons when network is offline and book is not cached, while keeping them active when cached`
- ✔ `separates clickable Title (/compendium?book=:id), clickable Author (/compendium?author=...), and standalone Copy Link button`
- ✔ `copies #ID pill on click across catalog and favorites without opening preview, and reverts feedback after 1800ms`
- ✔ `extracts stage halo and metadata top-spill CSS variables on image load and suppresses them when blocked or failed`
- ✔ `keeps overlay actions outside the cover button, renders keyboard topic buttons, and closes tag popover on Escape`

</details>

<details>
<summary><b><code>src/components/presentation/BookCardTopicPills.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders primary topic pills, opens popover with ARIA, handles click/Escape/outside dismiss`

</details>

<details>
<summary><b><code>src/components/presentation/BookGrid.test.tsx</code></b> (15 tests)</summary>

- ✔ `should render loading skeletons when isLoading is true and match pageSize`
- ✔ `should render error state with retry button`
- ✔ `should render empty state when no books exist`
- ✔ `should render unified editorial empty state with Explore Catalog CTA for empty favorites shelf`
- ✔ `should render Clear Search without Explore Catalog on catalog empty search results`
- ✔ `should render book cards and trigger pagination and hover/focus prefetch`
- ✔ `should switch between editorial grid and bookshelf rack views with tactile page-turn transition`
- ✔ `should forward onPreviewClick to BookCard`
- ✔ `applies responsive active preview classes when activePreviewBookId matches`
- ✔ `omits personal shelf management buttons in shelf view when in catalog mode`
- ✔ `renders bookshelf rack without duplicate header controls when activeView is bookshelf`
- ✔ `forwards isViewingFavorites to BookshelfRack for empty Favorites shelf Heart prompt`
- ✔ `applies tightened 2-column mobile grid gap classes to prevent grid blowout`
- ✔ `applies responsive container and pagination bar spacing classes`
- ✔ `keeps pagination controls accessible on empty pages beyond page 1 so users can navigate back`

</details>

<details>
<summary><b><code>src/components/presentation/BookIdCopyChip.test.tsx</code></b> (1 tests)</summary>

- ✔ `copies #<bookId>, toggles confirmation state, and stops propagation on click/key`

</details>

<details>
<summary><b><code>src/components/presentation/BookmarkCard.test.tsx</code></b> (30 tests)</summary>

- ✔ `renders book metadata, formatted author names, unified copy tooltip, progress bar, and reading coordinates`
- ✔ `triggers onResume callback and warms reader store when Resume button is clicked`
- ✔ `links Title to Compendium while keeping Resume button for reading and cover clicks reserved for card activation`
- ✔ `falls back to router.push when onResume is not provided`
- ✔ `does not render redundant top offline badge and keeps top meta row focused on reading status`
- ✔ `applies active styling, highlights title, and triggers onActivate on card click`
- ✔ `handles status changes from harmonized select dropdown`
- ✔ `triggers onClear when delete action is clicked`
- ✔ `renders fallback state when cover image triggers onError`
- ✔ `falls back to offline IndexedDB cover blob when image errors while offline`
- ✔ `triggers background local cover warming when online cover image loads`
- ✔ `applies solid border and canonical booksaw shadow styling`
- ✔ `rounds floating-point progress to the nearest integer and applies rounded-full pill styling`
- ✔ `displays relative time formatted via canonical formatRelativeTime`
- ✔ `renders Start and global page coordinate when chapterIndex is 0`
- ✔ `renders "Read Again" button with RotateCcw icon and accessible label when status is completed`
- ✔ `renders Protected badge and disabled Restricted button when book is restricted under jurisdiction`
- ✔ `opens SymposiumInviteModal pre-populated with the volume when Invite Fellow to Symposium button is clicked`
- ✔ `highlights the Symposium button when an active or pending symposium exists for the book`
- ✔ `renders interactive offline toggle button and handles save, remove, and downloading states`
- ✔ `renders authentic notched bookmark ribbon marker matching reading status and hover interaction`
- ✔ `triggers onActivate on click, and onDeactivate on mouseLeave on desktop and on blur`
- ✔ `displays exact bookmarked line coordinate when bookmarkRow is greater than 0`
- ✔ `disables Resume, Save for offline reading, and Symposium Invite when network is offline and book is not cached, but enables Resume and Remove when cached`
- ✔ `toggles Favorite and Bookshelf state via header action buttons with full metadata preservation and without triggering card activation`
- ✔ `applies status-tinted border and focus ring to the status selector while keeping neutral text and 1080p compact footer sizing`
- ✔ `renders the compact text-only status pill without icons or truncation popovers`
- ✔ `routes Gutenberg coverUrl through same-origin /api/books/content and falls back cleanly on image error`
- ✔ `resolves same-origin R2 cover route when persisted bookmark coverUrl is null`
- ✔ `extracts cover-biased aura CSS variables on image load and suppresses them on error, monochrome, restriction, and offline states`

</details>

<details>
<summary><b><code>src/components/presentation/BookmarksView.test.tsx</code></b> (30 tests)</summary>

- ✔ `renders empty state when no volumes are in the ledger`
- ✔ `renders active volumes and updates status filter dropdown`
- ✔ `filters active volumes using the search bar and supports clearing search`
- ✔ `opens confirmation modal on Clear Bookmarks, cancels, and clears ledger when confirmed`
- ✔ `opens confirmation modal on removing single bookmark, cancels, and clears volume when confirmed`
- ✔ `resumes volume by pre-populating useReaderStore and navigating to reader route`
- ✔ `passes offline status to BookmarkCard when book is saved in offline storage`
- ✔ `allows user to change status of completed volume to reading directly via dropdown`
- ✔ `prompts confirmation when selecting Finished on a volume under 100% progress, handles cancel and confirm`
- ✔ `updates status to Finished immediately without modal when volume is already at 100% progress`
- ✔ `hydrates missing book metadata (e.g. Volume #55179) and displays real title and author`
- ✔ `provides status filter dropdown with live volume counts and handles downloaded filter`
- ✔ `supports base sort field changes and direction toggle button across all fields including Date Read`
- ✔ `preserves scroll position with overflow-anchor:none during sort direction toggles`
- ✔ `renders completed volume with 100% progress and Read Again action`
- ✔ `renders sort dropdown and allows changing sort order`
- ✔ `renders pagination when volumes exceed 12 items and navigates between pages`
- ✔ `applies tightened vertical padding on bookmarks-ledger-section`
- ✔ `activates bookmark card on click and clears active state when clicking outside`
- ✔ `handles mobile single-column scroll focus zone on scroll and resize`
- ✔ `filters active volumes to only offline books when Downloaded filter option is selected`
- ✔ `renders No downloaded volumes empty state and resets to recent when clicking View All Volumes`
- ✔ `activates card on click and deactivates on mouseLeave on desktop viewports`
- ✔ `renders authentic author name for offline-saved volume on page refresh without reverting to Anonymous`
- ✔ `handles offline download toggle, removal confirmation modal, and resume navigation`
- ✔ `paginates volumes when count exceeds page size of 12 and handles mobile scroll focus`
- ✔ `activates closest card in mobile viewport central focus band and bottom boundary on RAF scroll`
- ✔ `renders empty search feedback and empty filter state with Clear Search / View All actions`
- ✔ `supports mobile bottom dock floating search, filter drawer direction sorting, and reset all`
- ✔ `opens DownloadDrawer when clicking the Download formats button on a bookmark card`

</details>

<details>
<summary><b><code>src/components/presentation/BookPreviewModal.test.tsx</code></b> (26 tests)</summary>

- ✔ `renders nothing when isOpen is false or book is null`
- ✔ `renders book preview modal and triggers cover open animation`
- ✔ `handles shuffle click and cycles through passages`
- ✔ `calls onClose when close button or backdrop is clicked or Escape is pressed`
- ✔ `calls onReadBook on action button click and closes modal`
- ✔ `applies FLIP transform when originRect is provided`
- ✔ `invokes onWillClose during the landing flight prior to full onClose`
- ✔ `renders long book titles and authors in full without truncation`
- ✔ `does not render curation controls for unsaved books in catalog view`
- ✔ `renders curation controls when activeView is bookshelf or favorites`
- ✔ `does not render curation controls in catalog view even if book is saved or has ratings in store`
- ✔ `renders curation toolbar with solid bg-card, docked negative top margin on lg/xl, and stage curatable CSS variables`
- ✔ `closes modal when clicking empty space in the viewport container outside the book`
- ✔ `does not close modal when clicking inside the curation bar`
- ✔ `renders Protected (GB) badge and disabled Restricted button when book is restricted`
- ✔ `renders content advisory banner when previewed book contains mature subjects`
- ✔ `renders clean literary spread without cluttering tag clouds on the inside pages`
- ✔ `does not render offline toggle button or downloaded tag inside the open book spread`
- ✔ `disables Read button in spread footer when network is offline and book is not cached`
- ✔ `normalizes pre-quoted passages without double quotation marks and gates leftPageQuote2 on concise quote lengths`
- ✔ `renders quotes immediately for books with 2 pool spreads and allows deep spread upgrade`
- ✔ `defers full-text passage download while useFeaturedQuotes is loading to prevent premature R2 fetches`
- ✔ `sets 0ms FLIP glide transition when prefers-reduced-motion: reduce is active`
- ✔ `closes modal when clicking the explicit close button on the open spread`
- ✔ `resets state on !isOpen, sets inert/aria-hidden on inactive faces, and permits touch scroll in scrollable descendants`
- ✔ `closes on backdrop click, supports ArrowRight shortcut, and guards duplicate handleClose calls`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfHeaderBar.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders guest General pill, Downloaded pill, and all-restricted status badge`
- ✔ `renders authenticated custom shelves, private indicator, New Shelf button, and rename/delete controls`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfManageModals.test.tsx</code></b> (6 tests)</summary>

- ✔ `renders create modal and submits new shelf`
- ✔ `renders rename and delete modals`
- ✔ `renders clear offline shelf confirmation modal and handles cancel and confirm`
- ✔ `toggles shelf privacy in create and rename modals`
- ✔ `supports clear button and smart 2-step Escape key hierarchy on shelf name inputs`
- ✔ `supports clear button and 2-step Escape key hierarchy on rename shelf input`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfMobileModal.test.tsx</code></b> (13 tests)</summary>

- ✔ `returns null when selectedMobileBook is null`
- ✔ `renders modal with formatted author names and triggers actions`
- ✔ `renders offline indicator and fires onToggleOffline`
- ✔ `renders rating and reading status controls and handles interactions`
- ✔ `calls onClose when clicking the backdrop or pressing Escape`
- ✔ `hides personal curation section when activeView is catalog`
- ✔ `shows personal curation section when activeView is bookshelf`
- ✔ `renders regional copyright notice banner and disables read and offline actions for restricted books`
- ✔ `disables offline toggle and shows loading state when isDownloadingOffline is true`
- ✔ `disables Read Volume and Save for offline reading when network is offline and book is not cached, but keeps them enabled when cached`
- ✔ `opens confirmation modals when removing from bookshelf or favorites and supports cancel and confirm`
- ✔ `clears pending removal when switching to a different selected book ID`
- ✔ `renders ShelfBookCoverPreview, format badge, and amber Symposium invite trigger`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfRecommendationsStrip.test.tsx</code></b> (2 tests)</summary>

- ✔ `lazy-gates single-facet topic= + sort=popular fetch, excludes saved books, and toggles secondary genre`
- ✔ `collapses cleanly to null when offline or when no unseen recommendations remain`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfShelfControls.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders guest General count, always-visible Favorites pill, conditional Downloaded pill in exact order, and omits Guest Mode`
- ✔ `omits Downloaded pill when downloadedCount is 0 while keeping Favorites pill visible`
- ✔ `renders signed-in custom shelves, private badge, Favorites pill without edit/delete controls, and handles CRUD modals`
- ✔ `displays All Restricted status badge when every book on shelf is copyright-protected in visitor country`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfSpine.test.tsx</code></b> (13 tests)</summary>

- ✔ `renders spine title, author, and handles keyboard interaction`
- ✔ `triggers quick actions from desktop hover card`
- ✔ `renders offline indicator and fires onToggleOffline, onToggleSave, and onToggleFavorite when not saved/favorited`
- ✔ `renders cursor-following portal tooltip on hover card button hover`
- ✔ `renders muted spine, restriction badge, banner, and disabled buttons for copyright-protected books`
- ✔ `renders embossed 5-star spine stamp, multi-shelf Move to Shelf selector, full tooltip matrix, and router fallback`
- ✔ `renders loading spinner and disables offline toggle when isDownloadingOffline is true`
- ✔ `disables Read and Save for offline reading on hover card when network is offline and book is not cached`
- ✔ `copies book share link when clicking unified Title + Author block without triggering spine or book navigation, and supports interactive star rating`
- ✔ `applies physical drawn-out classes when isActive is true, and resting classes when false`
- ✔ `renders fine-press binding archetype, top-to-bottom typography, board bevel, debossed groove, silk ribbon, progress bar, micro-dots, lazy cover, and Symposium trigger`
- ✔ `renders 3D board depth slivers, genre textures, angle-preserving hover lift, directional leans, and omits TXT badge`
- ✔ `supports ArrowRight, ArrowLeft, Enter, Space, and Escape keyboard navigation across sibling spines`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/BookshelfSpineHoverCard.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders public-domain badges, cover placeholder vs preview, quick actions, and shelf switcher`
- ✔ `triggers hover enter/leave tooltip states on quick actions and offline download toggle`
- ✔ `opens downward on the first shelf row and triggers onEscapeDismiss on Escape`

</details>

<details>
<summary><b><code>src/components/presentation/bookshelf/ShelfBookCoverPreview.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders same-origin cover artwork, restriction filters, and forwards cover palette aura`
- ✔ `renders loading skeleton while checking local cache and typographic fallback when image fails`

</details>

<details>
<summary><b><code>src/components/presentation/BookshelfRack.test.tsx</code></b> (46 tests)</summary>

- ✔ `renders shelf with books and invariant minimum shelf height to prevent layout shifts`
- ✔ `renders empty message when no books are provided`
- ✔ `triggers onBookClick or openReader when book spine is clicked on desktop`
- ✔ `supports keyboard navigation via Enter and Space keys`
- ✔ `opens reader route using default handler if onBookClick is omitted`
- ✔ `opens mobile/tablet modal when book spine is clicked on mobile, portrait tablet (<1024px), or landscape tablet (touch >=1024px)`
- ✔ `opens modal on desktop when a copyright-restricted book spine is clicked without navigating to reader`
- ✔ `handles quick action download and bookmark clicks`
- ✔ `displays rounded integer percentage for reading progress`
- ✔ `displays 0% read for opened books on page 1`
- ✔ `renders unified empty shelf state without bottom rack padding and allows exploring catalog`
- ✔ `calls onBrowseCatalog and opens AuthModal via iconless Sign In button in guest empty state`
- ✔ `short-circuits custom shelf filtering for Favorites virtual shelf and renders Heart empty copy when empty`
- ✔ `allows moving a book between shelves when user has multiple shelves`
- ✔ `triggers onBookClick when Read button is clicked on hover card`
- ✔ `triggers onDownloadClick when Download button is clicked on hover card`
- ✔ `toggles saved bookmark state when Save button is clicked on hover card and confirmed`
- ✔ `toggles favorite state when Favorite button is clicked on hover card and confirmed`
- ✔ `opens quick-action bottom sheet on mobile spine tap without immediate navigation`
- ✔ `triggers onBookClick and closes sheet when clicking Read in mobile action sheet`
- ✔ `dismisses mobile action sheet when clicking backdrop`
- ✔ `handles mobile action sheet close button and dismiss`
- ✔ `triggers download callback from mobile action sheet`
- ✔ `toggles bookmark and favorite status from mobile action sheet`
- ✔ `handles moving a book to another shelf and default read routing from mobile action sheet`
- ✔ `omits batch Download Shelf Offline button in compliance with Project Gutenberg anti-scraping rules`
- ✔ `renders individual offline download button on book spine and triggers toggle`
- ✔ `does not render duplicate lower Clear Offline button when all books are offline, preserving single top header clear pattern`
- ✔ `skips restricted books when clicking Download Shelf Offline and renders Clear Offline Shelf when all available are cached`
- ✔ `operates silently without rendering an intrusive visual syncing badge`
- ✔ `omits personal shelf management controls when showShelfControls is false`
- ✔ `does not render syncing indicator when showShelfControls is false even if isSyncing is true`
- ✔ `displays catalog-appropriate empty state when showShelfControls is false and books array is empty`
- ✔ `distributes books evenly across 2 shelves when books exceed shelf capacity`
- ✔ `fills shelves sequentially up to physical capacity on Bookshelf page without artificial row clamping`
- ✔ `preserves predetermined capacity and balanced distribution in Catalog mode (showShelfControls = false)`
- ✔ `renders shelf content with tactile animate-page-turn container and updates on shelf change`
- ✔ `calculates deterministic shelf capacity capped to max-w-7xl (1280px) on wide viewports`
- ✔ `calculates proportional capacity on tablet and mobile viewports`
- ✔ `does not display batch Download Shelf Offline or duplicate lower Clear Offline button when shelf is partially cached offline`
- ✔ `filters effective shelf books to offline books and shows Downloaded empty state in standalone Downloaded mode`
- ✔ `opens and confirms RemoveOfflineBookModal when toggling offline for a downloaded book`
- ✔ `downloads book when toggling offline on a non-downloaded book`
- ✔ `renders rack container with compact top padding without duplicating header strips`
- ✔ `isolates Catalog shelf view (showShelfControls=false) from activeDownloaded shelf and custom shelf state`
- ✔ `renders built-in recessed wall alcoves, clean timber sills without plaques, flush tracks, directional leaning, and lazy SymposiumInviteModal`

</details>

<details>
<summary><b><code>src/components/presentation/BookStatusBadge.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders restricted, offline, and public-domain pills with unified sepia contrast classes`
- ✔ `supports topline, dark-surface, custom label, xs sizing, and iconStyle overrides`

</details>

<details>
<summary><b><code>src/components/presentation/CatalogMobileBottomDock.test.tsx</code></b> (1 tests)</summary>

- ✔ `triggers search toggle, filter drawer, view mode switch, and sort toggle`

</details>

<details>
<summary><b><code>src/components/presentation/CatalogOfflineView.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders offline notice and collection counts accurately`
- ✔ `invokes onNavigateView and onOpenFavorites when clicking personal collection cards`

</details>

<details>
<summary><b><code>src/components/presentation/CatalogTelemetryBadge.test.tsx</code></b> (2 tests)</summary>

- ✔ `formats API latency across millisecond and second thresholds`
- ✔ `displays pending, fetching, numeric latency, cache, and offline states cleanly inside the compact popover`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionBottomDock.test.tsx</code></b> (7 tests)</summary>

- ✔ `renders Search, Filters, Direction, Layout Mode (5th), and Top buttons in mobile bottom dock order`
- ✔ `displays active filter count badge with invariant button geometry when activeFilterCount > 0`
- ✔ `renders view mode toggle when modeType is view_mode`
- ✔ `disables direction toggle when isDirectionDisabled is true`
- ✔ `scrolls to top when scroll-to-top button is clicked while scrolled, and mutes button when at top`
- ✔ `renders hardware-accelerated ambient light aura and multi-stop dark/sepia shadows`
- ✔ `handles idle dimming timeout and wake-up on pointer interactions`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionClearConfirmModal.test.tsx</code></b> (1 tests)</summary>

- ✔ `displays clear confirmation copy and executes cancel and confirm callbacks`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionEmptyState.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders unified card geometry, icon emblem, and editorial typography`
- ✔ `supports semantic h2 heading level and triggers primary Explore Catalog CTA`
- ✔ `renders secondary and custom actions alongside Explore Catalog`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionFilterDrawer.test.tsx</code></b> (17 tests)</summary>

- ✔ `renders nothing when isOpen is false`
- ✔ `renders title, badge count, and all filter sections when isOpen is true`
- ✔ `handles shelf selection when an option is clicked`
- ✔ `handles sort selection when a sort chip is clicked`
- ✔ `handles direction toggling`
- ✔ `handles view mode selection when viewMode is provided`
- ✔ `triggers onResetAll when Reset All button is clicked`
- ✔ `triggers onApply and closes drawer when Apply button is clicked`
- ✔ `dismisses when backdrop or close button is clicked`
- ✔ `dismisses when Escape key is pressed`
- ✔ `renders strictly agnostic Ascending and Descending direction labels`
- ✔ `never locks body overflow across mobile, tablet, and desktop viewports for zero CLS`
- ✔ `intercepts touchmove and wheel on backdrop with preventDefault to eliminate background scroll bleed`
- ✔ `renders outer drawer wrapper with overflow-hidden and contain:strict for GPU isolation`
- ✔ `hides sort direction when isDirectionDisabled is true and renders when enabled`
- ✔ `renders active shelf, sort, viewmode, and direction chips without checkmark icons while maintaining aria-checked`
- ✔ `supports Arrow, Home, and End roving keyboard navigation inside drawer radiogroups`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionFloatingSearch.test.tsx</code></b> (14 tests)</summary>

- ✔ `renders nothing when isOpen is false`
- ✔ `renders input, focuses on mount, and handles typing when isOpen is true`
- ✔ `clears query and re-focuses input when clear button is clicked`
- ✔ `dismisses when backdrop is clicked`
- ✔ `dismisses when pointer down occurs outside the container`
- ✔ `dismisses when Escape key is pressed`
- ✔ `elevates container above software keyboard when keyboardHeight > 0`
- ✔ `renders with deep elevation drop shadow and dark ambient light glow`
- ✔ `supports submitOnEnter for Catalog: holds local state and triggers search only on Enter / submit button with 2-char guardrail`
- ✔ `blurs input and dismisses keyboard on submit, auto-closes, and invokes smartScrollToContent when contentAnchorId is provided`
- ✔ `submits on form submit for live collections, blurring input, auto-closing and triggering anchor scroll`
- ✔ `preserves open state on submit when autoCloseOnSubmit is explicitly false`
- ✔ `proactively blurs virtual keyboard on Enter keydown in the input`
- ✔ `displays an inline role="alert" validation message when submitting a 1-character catalog query`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionSortDropdown.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders all options with currently selected value`
- ✔ `calls onChange with new value when an option is chosen`
- ✔ `uses default ariaLabel when not explicitly provided`
- ✔ `applies responsive mobile flex classes to prevent toolbar overflow`
- ✔ `renders sort direction button and handles toggle clicks when onDirectionToggle is provided`
- ✔ `disables direction button and sets aria-label when isDirectionDisabled is true`
- ✔ `supports custom test-ids and leading icon override`
- ✔ `renders compact mobile trigger, opens inward popover menu, selects option, and dismisses on Escape or outside click`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionToolbar.test.tsx</code></b> (17 tests)</summary>

- ✔ `renders search input with placeholder and accessible label`
- ✔ `calls onSearchChange when user types in search input`
- ✔ `renders clear button and counter badge when filtering`
- ✔ `supports custom clearAriaLabel`
- ✔ `clears search when pressing Escape key`
- ✔ `renders sort dropdown and handles value changes`
- ✔ `renders top pagination when totalPages > 1 and handles page clicks`
- ✔ `does not render top pagination when totalPages <= 1`
- ✔ `renders item count label and extra controls when provided`
- ✔ `renders status filter dropdown and handles value changes when filterOptions provided`
- ✔ `passes sort direction props down to sort dropdown`
- ✔ `applies adaptive single-row layout (sm:flex-row) when only one control is present (Bookshelf/Favorites Option A)`
- ✔ `applies two-handed tactile layout (justify-between md:justify-end) and md:flex-row when multiple controls are present (Bookmarks/Notebook)`
- ✔ `enforces single-row mobile layout and propagates compactOnMobile to sort dropdown when singleRowOnMobile is true`
- ✔ `applies hidden sm:flex to root toolbar when hiddenOnMobile is true`
- ✔ `keeps toolbar flex visible across all breakpoints when hiddenOnMobile is omitted`
- ✔ `enforces stacking context boundaries with relative z-10 on root and responsive sm:z-auto on sort and extra controls`

</details>

<details>
<summary><b><code>src/components/presentation/CollectionTopPagination.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders null when totalPages is 1 or less`
- ✔ `renders pagination controls and indicator when totalPages > 1`
- ✔ `disables previous button on first page and enables next button`
- ✔ `disables next button on last page and enables previous button`

</details>

<details>
<summary><b><code>src/components/presentation/ContentAdvisoryBanner.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders default advisory with standard message`
- ✔ `renders customized matched subject`
- ✔ `renders custom explicit message and custom title`
- ✔ `renders in compact mode without footer note`

</details>

<details>
<summary><b><code>src/components/presentation/CopyrightNoticeBanner.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders standard download withholding banner`
- ✔ `renders compact mobile notice banner with custom testId`
- ✔ `renders dense spine hover-card banner with custom description class`

</details>

<details>
<summary><b><code>src/components/presentation/DiscoveryDirectoryShell.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders dual JSON-LD scripts, landmarks, children, and excludes currentRoute from the 4 directory pills`

</details>

<details>
<summary><b><code>src/components/presentation/DiscoveryHubView.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders breadcrumbs, h1, Compendium nav, archival spine bookplates with zero cover images, and Dossier links`
- ✔ `renders helpful catalog filter CTA when books list is empty`
- ✔ `omits duplicate middle breadcrumb when hideDirectoryBreadcrumb is set and adapts secondary CTA to directoryLabel`

</details>

<details>
<summary><b><code>src/components/presentation/DownloadDrawer.test.tsx</code></b> (18 tests)</summary>

- ✔ `should render active plain-text export and disabled Coming Soon formats with zero external Gutenberg hotlinks`
- ✔ `should return null when book is null`
- ✔ `should neutralize download links and show legal banner when book is protected in UK`
- ✔ `should expose same-origin plain-text download and Coming Soon states even when book.formats is empty`
- ✔ `fetches plain text via /api/books/content and triggers sanitized Blob download on click`
- ✔ `displays inline error banner without downloading when /api/books/content returns 404`
- ✔ `should render content advisory banner when book contains mature subjects`
- ✔ `renders Browser Offline Cache card and allows saving and removing book for offline reading`
- ✔ `displays Offline Mode Notice Banner, disables external format links and Save Offline when offline and book is not cached`
- ✔ `keeps Remove and cached Plain Text export active when offline and book is already downloaded`
- ✔ `copies book share link when clicking unified Title + Author block in DownloadDrawer`
- ✔ `serves cached plain text from QueryClient and surfaces HTTP 404/empty/unsupported export errors`
- ✔ `exports standalone Web HTML (.html) with fetched PNG cover artwork and Bookarium closing colophon`
- ✔ `exports valid EPUB 3 archive online when cover returns 404 and uses IndexedDB cached cover when offline`
- ✔ `serves direct EPUB archive downloads, enables client HTML cross-conversion & Save Offline on epub books, and disables Save Offline on none books`
- ✔ `serves html_zip downloads, offline archiveBlob exports, client html_zip->epub conversion, and fail-closed archive error states`
- ✔ `handles cover MIME header fallback, oversized cover rejection, cover abort fallback, and clears offlineError on close`
- ✔ `aborts in-flight export fetch on drawer close and skips triggerBlobDownload`

</details>

<details>
<summary><b><code>src/components/presentation/EditorialQuoteSection.test.tsx</code></b> (35 tests)</summary>

- ✔ `renders section landmark, Classic of the Day badge, and book details`
- ✔ `navigates to reader and dispatches openReader on button click`
- ✔ `navigates to reader when tapping or pressing enter on the classic book cover card`
- ✔ `filters out books protected in Life+100 jurisdiction (Mexico)`
- ✔ `dynamically avoids collision when heroBookId matches candidate book`
- ✔ `accepts custom className and applies it to root section`
- ✔ `selects Classic of the Day strictly from Classics in useQuoteEnrichedBooks and prioritizes database quotes over static quoteExcerpt`
- ✔ `holds the Classic of the Day card invisible until the quote pool settles, then reveals it once`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`
- ✔ `renders title, author, and quote without punctuation or regex issues`

</details>

<details>
<summary><b><code>src/components/presentation/Footer.test.tsx</code></b> (3 tests)</summary>

- ✔ `should render legal manifesto, links, and attribution`
- ✔ `should apply responsive footer padding and centered copyright text alignment`
- ✔ `adds mobile bottom dock clearance when hasFloatingDock is true`

</details>

<details>
<summary><b><code>src/components/presentation/HeroFeaturedBook2DCard.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders featured book metadata, opening quote, and invokes read and shuffle callbacks`
- ✔ `handles omitted year/coverQuote fallbacks, rawBook click delegation, and turning/unshufflable button states`

</details>

<details>
<summary><b><code>src/components/presentation/HeroFeaturedBook3D.test.tsx</code></b> (18 tests)</summary>

- ✔ `renders book title, author, and public domain badges`
- ✔ `triggers shuffle when shuffle button is clicked`
- ✔ `triggers read callback when Read button is clicked`
- ✔ `renders static 2D presentation when hardware tier is low or heavy motion is disallowed`
- ✔ `triggers read callback from 2D presentation mode`
- ✔ `handles 3D stage pin toggling, hover transitions, keyboard Enter/Space, turning leaf animationEnd, and mobile guards`
- ✔ `dismisses open volume when clicking or tapping outside the 3D book stage`
- ✔ `dismisses open volume when clicking the explicit close button on open spread`
- ✔ `dynamically adapts fluid kinematics CSS variables across tablet landscape and desktop resolutions`
- ✔ `prevents synthesized touch hover from overriding closed state on touch devices`
- ✔ `renders multi-quote Catalog-aligned spreads, supports ArrowRight shuffle when open, and handles 3D copy-link actions`
- ✔ `adaptively scales Left Page title typography for long (>36 chars) and very long (>55 chars) titles`
- ✔ `dynamically renders 3 concise quotes on Left and Right pages and selects a fitting cover quote`
- ✔ `holds quote areas invisible until the quote pool settles, then reveals them once`
- ✔ `does not fade the cover or right page on first paint, and only animates the content wrapper after a user shuffle`
- ✔ `differentiates hero classic incipit from pool spreads using rawBook quote count`
- ✔ `defers full-quote lookup on passive homepage render when 1-2 pool quotes exist and enables on shuffle or open`
- ✔ `supports pin-toggle ArrowRight shortcut, mobile passage shuffle button, and cover compendium link click without bubbling`

</details>

<details>
<summary><b><code>src/components/presentation/HeroSearch.test.tsx</code></b> (26 tests)</summary>

- ✔ `should render headline, featured book, 4-pillar benefit strip, static volume badge, and focus classes`
- ✔ `supports mouse drag-to-scroll, wheel translation, and accidental click suppression on topics carousel`
- ✔ `handles search input lifecycle: typing validation, clear button, whitespace normalization, and explicit submit`
- ✔ `should handle topic chip and language selection`
- ✔ `keeps Featured Book stable and decoupled when topic or language filter changes`
- ✔ `should accept dynamic books prop from API, render open-book spread, and handle read featured book`
- ✔ `should accept dynamic books prop from API and render the active volume`
- ✔ `should shuffle to next passage within the featured book when rotate button is clicked`
- ✔ `should toggle pinned open and closed states on click and keyboard events on desktop, and trigger read from open action button`
- ✔ `should not toggle pinned open state on mobile viewports (< 1024px)`
- ✔ `should render the hourly hero book immediately on initial render without falling back to index 0`
- ✔ `synchronizes controlled search prop on rerender and supports featuredBook prop with or without rawBook`
- ✔ `selects Featured Book from the full useQuoteEnrichedBooks pool using exclusively database quotes`
- ✔ `locks the active Featured Book within the same hour across background pool updates to prevent refresh swaps`
- ✔ `enforces multi-screen responsive grid hierarchy across mobile, tablet, and desktop viewports`
- ✔ `supports custom feature subsets for paired 2-column layout`
- ✔ `renders initial Feature 1 statically for instant 0-CLS SSR hydration parity`
- ✔ `cycles through states via fake timers: pause -> backspace -> pause_empty -> typing -> next feature`
- ✔ `bypasses typewriter character slicing when prefers-reduced-motion is active`
- ✔ `auto-advances features every 5000ms when prefers-reduced-motion is active without character slicing`
- ✔ `steps through title typing, description typing, and backspace transitions seamlessly`
- ✔ `handles matchMedia throwing gracefully in reduced-motion listeners`
- ✔ `enriches a custom featuredBook prop with database quotes when available in quote pool`
- ✔ `passes quote-pool readiness to the 3D Featured Book so quotes are revealed once, and treats a custom featured book as ready`
- ✔ `cleanly tears down timers on unmount without errors or state leaks`
- ✔ `pauses typewriter ticks when activeMediaQuery does not match or document is hidden`

</details>

<details>
<summary><b><code>src/components/presentation/HomeClient.test.tsx</code></b> (58 tests)</summary>

- ✔ `should render catalog, hero search, sticky toolbar, and books list`
- ✔ `should handle search, topic, and language change interactions`
- ✔ `should open advanced filter drawer and apply era and sort filters`
- ✔ `should switch to bookshelf view and require confirmation to clear shelf`
- ✔ `should switch to Favorites virtual shelf inside Bookshelf and require confirmation to clear favorites`
- ✔ `persists Bookshelf [Grid | Shelf] view mode in preferences and keeps Favorites pill visible in both modes`
- ✔ `adapts top clear button and confirmation modal to the active custom shelf or downloaded shelf`
- ✔ `should open download hub and close it`
- ✔ `should open 3D book preview modal when book cover is clicked and close it on desktop`
- ✔ `renders 4 top-level tabs and synchronizes document.title plus always-visible Favorites shelf across views`
- ✔ `navigates to /account when swiping left on mobile while on Bookmarks view`
- ✔ `swipes right on Catalog to wrap around to Account page with backward directional slide parameter`
- ✔ `mounts with animate-view-slide-right when ?dir=backward is in URL and settles cleanly on animationEnd`
- ✔ `allows user to toggle between 6, 12, and 24 books per page via toolbar`
- ✔ `prevents search execution on 1-character query in HeroSearch on catalog page`
- ✔ `triggers predictive prefetching when approaching batch end on sub-page 4 (size 6) and on size 24 single-page batches`
- ✔ `E2E Journey: full catalog search -> preview open -> reader launch -> shelf curation`
- ✔ `should dynamically filter bookshelf books with smart multi-word search in arbitrary order`
- ✔ `should dynamically filter Favorites virtual shelf books and show empty search feedback`
- ✔ `should switch to Notebook view when Notebook tab in Navbar is clicked`
- ✔ `switches to Bookmarks view and renders reading ledger when Bookmarks nav tab is clicked`
- ✔ `smoothly scrolls to catalog-section and updates display mode when toggling between Cards and Bookshelves`
- ✔ `smoothly scrolls to catalog-section when page size is changed via StickyCatalogToolbar`
- ✔ `smoothly scrolls to catalog-section when filters are applied via Show Results`
- ✔ `smoothly scrolls to catalog-section when filters are cleared via quick clear button`
- ✔ `switches views when swiping horizontally across main on mobile`
- ✔ `switches views when swiping horizontally across main on tactile tablet devices`
- ✔ `ignores horizontal touch swipes on non-tactile desktop PCs (> 1366px, pointer: fine) while executing repeatable directional Navbar tab transitions and preserving inner .animate-page-turn containers`
- ✔ `renders sort dropdown and bottom pagination on Bookshelf when books exceed 2-shelf capacity on desktop`
- ✔ `sorts saved books on Bookshelf by title ascending and author descending`
- ✔ `renders sort dropdown and bottom pagination on Favorites shelf in Grid mode when exceeding 24 items even with 0 General books`
- ✔ `resets pagination page to 1 when collection search query changes`
- ✔ `enforces overflow-x-clip on root and main containers and tightens catalog-section padding`
- ✔ `handles HeroSearch onReadFeaturedBook, active filter chip removal, and custom shelf filtering`
- ✔ `handles BookPreviewModal onReadBook and BookshelfMobileModal callbacks`
- ✔ `opens RemoveOfflineBookModal when removing downloaded book from BookshelfMobileModal`
- ✔ `returns to Catalog from empty NotebookView, BookmarksView, Bookshelf, and Favorites via Explore Catalog`
- ✔ `renders Reader view when served as offline App Shell fallback for /read/[id] route`
- ✔ `filters bookshelf books to offline books when sorting by Downloaded`
- ✔ `filters bookshelf books to offline books when active shelf is DOWNLOADED_SHELF_ID`
- ✔ `filters Favorites shelf books to offline books when sorting by Downloaded and shows empty state when none are offline`
- ✔ `shows empty state in Bookshelf when sorting by Downloaded and none are offline`
- ✔ `resets catalog page and filters when clicking Bookarium brand logo in navbar`
- ✔ `resets page to 1 and scrolls to top when clicking the already-active Catalog tab`
- ✔ `applies responsive padding classes to catalog-section on catalog and py-6 sm:py-12 on collection views`
- ✔ `renders CatalogOfflineView when offline and 0 books are downloaded, allowing navigation to Bookshelf`
- ✔ `serves downloaded books locally in Catalog with an Offline Mode banner when offline and downloaded books exist`
- ✔ `filters offline catalog by topic, language, era, and sort order, and supports clearing Downloaded and Custom shelves`
- ✔ `preserves direct CatalogBook author metadata when reading the offline Hero spotlight book`
- ✔ `renders mobile capsule dock, handles floating search, filter drawer, and direction toggle on Bookshelf`
- ✔ `preserves scroll position when toggling 2-state sort on mobile sticky dock`
- ✔ `eliminates standalone BackToTop button in favor of the universal bottom capsule dock`
- ✔ `allows searching the catalog mid-scroll via the floating capsule dock search button`
- ✔ `updates catalog section heading dynamically across Recent, Popular, Oldest, and Search states`
- ✔ `skips phantom empty trailing sub-pages when advancing from a partial catalog batch and auto-clamps deep-linked empty sub-pages`
- ✔ `keeps General strictly separate from Favorites, supports Favorites/Popularity/custom shelves in Filter Drawer, and hydrates /favorites deep links`
- ✔ `renders keyless BookshelfRecommendationsStrip below Bookshelf pagination when online with saved volumes`
- ✔ `hits exact 0-hit idle preload callbacks (requestIdleCallback, cancelIdleCallback, setTimeout fallback)`

</details>

<details>
<summary><b><code>src/components/presentation/HomeOverlays.test.tsx</code></b> (3 tests)</summary>

- ✔ `mounts only BookPreviewModal on desktop (>= 1024px) and only BookshelfMobileModal on mobile (< 1024px)`
- ✔ `renders collection overlays, bottom dock (with layoutMode), clear modal, and remove offline modal when active`
- ✔ `supports legacy matchMedia addListener/removeListener and reacts to media query changes`

</details>

<details>
<summary><b><code>src/components/presentation/LanguageSelector.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders compact inline variant with Globe icon and label`
- ✔ `renders full width variant without inline wrapper`
- ✔ `triggers onChange with selected language code`
- ✔ `contains all 12 supported public domain languages`
- ✔ `displays synthetic option when value contains comma-separated multi-languages`

</details>

<details>
<summary><b><code>src/components/presentation/LiteraryQuotes.test.tsx</code></b> (15 tests)</summary>

- ✔ `should render section heading, kicker, and 3 literary quote cards`
- ✔ `should shuffle quotes when clicking Discover More button`
- ✔ `should have links pointing to valid /read/[id] routes`
- ✔ `should cleanly unmount without errors during active shuffle`
- ✔ `filters out quotes from protected authors in Life+100 jurisdiction (Mexico)`
- ✔ `maintains strictly unique quote IDs and Project Gutenberg bookIds across all anthology entries`
- ✔ `applies responsive section and balanced header divider spacing classes`
- ✔ `displays a single quote card on mobile while preserving multi-card on tablet/desktop, and aligns Discover More on a single row`
- ✔ `handles pre-mount fallback, rapid consecutive shuffles with timer completion, and jurisdiction backfill of shuffled quotes`
- ✔ `populates anthology cards exclusively from useQuoteEnrichedBooks across 3 distinct books and disables redundant useFeaturedQuotes calls`
- ✔ `rotates strictly to 3 unseen books on Discover More when 6+ quote-enriched books exist regardless of per-book passage count`
- ✔ `tops up with baseSafeQuotes when quoteEnrichedBooks has fewer than 3 valid books and deduplicates identical quote IDs`
- ✔ `excludes quote-enriched volumes that are restricted in the current user jurisdiction`
- ✔ `deterministically rotates literary quote trios based on hourlySeed without throwing or duplicating books`
- ✔ `holds the quote grid invisible and disables Discover More until the quote pool settles, then reveals once`

</details>

<details>
<summary><b><code>src/components/presentation/Navbar.test.tsx</code></b> (50 tests)</summary>

- ✔ `should render brand and navigation items with responsive title classes`
- ✔ `should fill highlighter icon when annotations are saved in notebook`
- ✔ `triggers onViewChange with notebook when Notebook tab is clicked`
- ✔ `falls back to router.push when onViewChange is not provided`
- ✔ `applies active styling when activeView is notebook`
- ✔ `triggers onViewChange with bookmarks when Bookmarks tab is clicked`
- ✔ `applies active styling when activeView is bookmarks`
- ✔ `should fill library icon when books are saved to bookshelf`
- ✔ `keeps Bookshelf badge strictly at General savedCount when books are favorited`
- ✔ `should trigger onViewChange callback when clicking tabs`
- ✔ `applies active styling when activeView is bookshelf`
- ✔ `should cycle through themes when clicking theme button and synchronize reader store and preferences timestamp`
- ✔ `renders Sign In button for guests immediately without a pulsing skeleton placeholder`
- ✔ `renders direct Account Link when user is authenticated`
- ✔ `renders Account Link on initial render when initialIsAuthenticated is true`
- ✔ `renders Account Link on initial render when auth hint cookie is set`
- ✔ `renders theme icon synchronously according to store theme without defaulting to light`
- ✔ `handles keyboard Enter and Space on brand logo to navigate back to catalog without reloading or resetting theme`
- ✔ `falls back to router.push(ROUTES.HOME) when brand logo is clicked without onViewChange and preserves sepia/dark theme`
- ✔ `applies -translate-y-full, aria-hidden, and inert when isVisible is false`
- ✔ `applies translate-y-0, transition-transform kinematics, and z-40 stacking context when isVisible is true so popovers stack above z-30 toolbars`
- ✔ `suppresses desktop drop shadow via sm:shadow-none when hasShadow is false while retaining z-40 and mobile shadow-md`
- ✔ `renders active account button styling when activeView is account`
- ✔ `renders active Sign In button styling for guests when activeView is account`
- ✔ `renders GitHub repository link with target _blank on the header`
- ✔ `renders dynamic active view masthead subtitle with section theme color and responsive classes`
- ✔ `routes Sign In clicks via signInHref when mounted on static (public) pages`
- ✔ `applies hidden and lg:inline responsive classes to navigation and action text labels`
- ✔ `renders 0px-width fellowship notification dot on Account link when pending invitations exist`
- ✔ `renders simplified Account dropdown links and reactively updates notification bubbles across trigger and Invitations link`
- ✔ `caps trigger bubble at 9+ and surfaces Verify notification badge on Account item for unverified email`
- ✔ `renders red offline Account button and offline dot when authenticated user is offline`
- ✔ `renders red offline Sign In button for guests when offline and routes to /account on click`
- ✔ `falls back to button border when dimensions are 0 (e.g. unmeasured or SSR)`
- ✔ `renders gliding indicator with position, width, and theme bottom border when measurable`
- ✔ `updates indicator styling for different views`
- ✔ `glides directly in a single phase without elongating width when moving right on high tier`
- ✔ `glides directly in a single phase without elongating width when moving left on high tier`
- ✔ `applies direct target rect without bridge phase on medium tier`
- ✔ `falls back to border-primary and sets aria-current on Compendium when unmeasured`
- ✔ `keeps gliding indicator visible with border-primary on compendium and fades out on account`
- ✔ `re-measures on window resize event`
- ✔ `disables gliding indicator and stays on fallback border when prefers-reduced-motion is active`
- ✔ `opens the hover quick-menu on mouse enter, closes after 150ms on mouse leave, and triggers signOut on Sign Out click`
- ✔ `toggles the hover quick-menu on touch pointer events and closes on outside tap`
- ✔ `supports Spacebar default prevention on brand, Primary navigation aria-current, and keyboard Account menu navigation`
- ✔ `opens Account menu with ArrowDown, closes with Escape returning focus, and closes on outside blur`
- ✔ `forwards optional onCompendiumClick, hover-debounced onPrefetchCompendium, and onAccountNavigate callbacks cleanly`
- ✔ `CQ-3: still navigates home when signOut rejects from the account hover menu`
- ✔ `renders Skip-to-Main-Content link, cycles Account menu with Arrow/Home/End, and wires aria-describedby for offline/notifications`

</details>

<details>
<summary><b><code>src/components/presentation/NotablePassagesSpread.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders primary quote with Public Domain header badge and single outer curly quotes`
- ✔ `renders secondary and tertiary quotes when provided without double quotation marks`
- ✔ `adjusts padding and line clamp when there are 2 quotes`
- ✔ `renders Protected (RO) header badge and Jurisdictional Protection card when isRestricted is true`
- ✔ `renders fallback reason in Jurisdictional Protection card when evaluation.reason is omitted`
- ✔ `renders Not Downloaded header badge when isUnavailableOffline is true and not restricted`
- ✔ `renders Extracting Passages… badge, active loading card, and scan indicator when isLoading is true`
- ✔ `renders calm original archive notice for non-txt content formats (epub, html_zip, none)`

</details>

<details>
<summary><b><code>src/components/presentation/notebook/NotebookExportModal.test.tsx</code></b> (3 tests)</summary>

- ✔ `defaults to Markdown and personal-only scope, lets user opt into fellow marginalia, and triggers download`
- ✔ `hides the fellow toggle when there are no fellow annotations`
- ✔ `shows a helpful hint when filtered view contains only Fellow highlights and includeFellows is off`

</details>

<details>
<summary><b><code>src/components/presentation/notebook/NotebookFilterStrip.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders symposium source pills when fellowCount > 0 and triggers source and color filter callbacks`

</details>

<details>
<summary><b><code>src/components/presentation/notebook/NotebookVolumeGroup.test.tsx</code></b> (2 tests)</summary>

- ✔ `links volume header to Compendium online and invokes onOpenVolume when offline and accessible`
- ✔ `renders Not Downloaded or Protected badges and blocks onOpenVolume when restricted or offline`

</details>

<details>
<summary><b><code>src/components/presentation/notebook/QuickColorSwatchPopover.test.tsx</code></b> (1 tests)</summary>

- ✔ `toggles color picker popover and invokes onSelectColor when a swatch is chosen`

</details>

<details>
<summary><b><code>src/components/presentation/NotebookQuoteCard.test.tsx</code></b> (19 tests)</summary>

- ✔ `renders book metadata, quote excerpt, and note`
- ✔ `renders Protected badge when isRestricted is true`
- ✔ `toggles color swatch popover and updates color on click`
- ✔ `dismisses color popover when pressing Escape`
- ✔ `enters edit mode and handles saving modified note and color shade`
- ✔ `calls onCancelEdit when cancelling editing`
- ✔ `triggers delete reflection from editor and from note header`
- ✔ `triggers delete annotation and jump to reader from card footer`
- ✔ `copies formatted citation to clipboard and displays Copied state`
- ✔ `displays Add a personal note prompt when annotation has no note`
- ✔ `renders Fellow Marginalia attribution badge and hides edit/delete controls for fellow annotations`
- ✔ `renders paired fellow badge, shared quote overlap span, and stacked reflections when pairedFellowAnnotation is present`
- ✔ `renders fellow box with fallback attribution line when pairedFellowAnnotation has no written note`
- ✔ `renders Save to My Notes button on standalone fellow note and calls onSaveFellowAsOwn`
- ✔ `renders In My Notes badge and Edit My Note when matching personal annotation exists`
- ✔ `disables Read Passage button without repeating topline Not Downloaded pill when isUnavailableOffline is true`
- ✔ `applies active tactile styling matching hover effect when isActive is true`
- ✔ `invokes onActivate with annotation ID when card is clicked`
- ✔ `supports Arrow, Home, and End keyboard navigation across edit-mode highlight color swatches`

</details>

<details>
<summary><b><code>src/components/presentation/NotebookView.test.tsx</code></b> (56 tests)</summary>

- ✔ `renders empty state when there are no annotations`
- ✔ `renders saved annotations grouped by volume with resolved metadata`
- ✔ `cleans raw Gutenberg preamble titles and resolves authentic metadata in Notebook`
- ✔ `cleans raw preamble titles for non-featured books and falls back gracefully for placeholders`
- ✔ `resolves authentic title and author for non-featured, non-saved book (e.g. 31635) via remote book query`
- ✔ `resolves authentic title, author, and Protected badge for restricted books`
- ✔ `filters annotations by search query across quote, note, title, and author`
- ✔ `filters annotations by pastel color tabs`
- ✔ `allows toggling between By Book grouping and Chronological stream`
- ✔ `allows user to edit note inline and cancel or save`
- ✔ `allows deleting personal reflection via card header with confirmation modal`
- ✔ `allows deleting personal reflection from within edit mode toolbar`
- ✔ `allows copying quote with formatted academic citation`
- ✔ `navigates directly to the reader when clicking Read Passage`
- ✔ `shows confirmation modal and deletes an individual quote card when confirmed`
- ✔ `cancels individual quote deletion when clicking cancel in modal`
- ✔ `clears all annotations when confirming clear everything in modal`
- ✔ `cancels clear everything in modal when clicking cancel button`
- ✔ `allows adding a personal note when none was initially provided`
- ✔ `links volume header title to Compendium when online`
- ✔ `shows reset filters button when search returns 0 results and resets filters`
- ✔ `resolves metadata from savedBooks and fallback when bookTitle is not stored`
- ✔ `translates vertical wheel scroll to horizontal scroll on color filter tabs`
- ✔ `allows click-and-drag grab-to-scroll on notebook color tabs and suppresses accidental filter switch on drag`
- ✔ `toggles quick color popover and changes highlight color on 1-click swatch`
- ✔ `dismisses quick color popover when clicking outside or pressing Escape`
- ✔ `allows full editing of personal reflection and color via card footer Edit button`
- ✔ `live-previews selected color during edit mode and reverts if cancelled`
- ✔ `does NOT display Protected badge for featured public domain classics in Life+70 jurisdiction (RO)`
- ✔ `resolves author lifespans from recentBooks without showing Protected badge in Life+70`
- ✔ `recovers author lifespans for saved books with incomplete metadata from featured fixtures`
- ✔ `correctly displays Protected badge for truly copyright-restricted authors in foreign jurisdiction`
- ✔ `sorts chronological quotes by Date Added Oldest and Newest`
- ✔ `sorts chronological quotes alphabetically by title and author`
- ✔ `defaults By-Book mode to Date Annotated (recent desc) and sorts by Title, Author, and Most Quotes`
- ✔ `filters quotes to only downloaded books when sorting by Downloaded in chronological mode`
- ✔ `renders Downloaded empty state and resets filters in volume and chronological modes`
- ✔ `paginates chronological quotes with 12 items per page and scrolls to top on page change`
- ✔ `paginates volume groups with 6 books per page in By-Book mode`
- ✔ `resets page to 1 when changing search query, color filter, or sort order`
- ✔ `applies tactile animate-page-turn to notebook-content-anchor across grouping, color filter, and pagination transitions`
- ✔ `renders source filter pills when fellowAnnotations are present and filters between All, Mine, and Fellows`
- ✔ `merges overlapping own and fellow annotations into a single unified card in All mode`
- ✔ `matches paired fellow annotation color and fellow details in notebook search and color filters`
- ✔ `allows saving fellow note to own notebook using onSaveFellowAsOwn`
- ✔ `resolves metadata for shared fellowAnnotations lacking title/author and primes useReaderStore on Jump to Context`
- ✔ `renders quote cards in a single-column grid on tablet and two-column grid on desktop (lg:grid-cols-2)`
- ✔ `renders Not Downloaded badge on volume header and disables Read Passage when offline and book is not downloaded`
- ✔ `covers paired fellow search/color matching and chronological & volume sort options including downloaded filter reset`
- ✔ `clamps pagination when deleting the last item on the final page and resets page when switching marginalia source filter`
- ✔ `primes useReaderStore when clicking a downloaded volume heading offline in By-Book mode`
- ✔ `handles mobile single-column scroll focus zone, boundaries, tap activation, and dismissal`
- ✔ `invokes passive annotation sync with 120s cooldown on authenticated online mount`
- ✔ `drives mobile bottom dock toggles, filter drawer view/direction switching, and reset all`
- ✔ `Batch B (F-08.3): shows fellow marginalia truncation notice only when filter is not mine`
- ✔ `opens the Commonplace Notebook export modal beside Clear All Highlights`

</details>

<details>
<summary><b><code>src/components/presentation/OfflineUnavailableNotice.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders compact banner with default title and copy`
- ✔ `renders dense hover-card banner variant cleanly`
- ✔ `renders badge variant with cn()-merged className, title, ariaLabel, and custom label`

</details>

<details>
<summary><b><code>src/components/presentation/OpenBookLeftPageSpread.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders public domain header, book metadata, opening and secondary quotes, and subject footer`
- ✔ `renders restricted copyright badge and offline unavailable badge when applicable`

</details>

<details>
<summary><b><code>src/components/presentation/StickyCatalogToolbar.test.tsx</code></b> (33 tests)</summary>

- ✔ `should render filter trigger, active chips, and unified API status badge`
- ✔ `should handle page size selection and reflect aria-pressed state`
- ✔ `should trigger filter opening, remove individual chips, and clear all filters`
- ✔ `should handle view mode switching between grid and shelf`
- ✔ `should handle pagination next button and direct page jump form`
- ✔ `should display error indicator in status badge when isError is true`
- ✔ `formats millisecond latencies under 1000ms and returns ellipsis when undefined`
- ✔ `renders loading indicator when latencyMs is undefined and switches to value once resolved`
- ✔ `formats second latencies at or above 1000ms with up to 3 decimals without trailing zeros`
- ✔ `renders formatted second latency in StickyCatalogToolbar when latencyMs >= 1000`
- ✔ `applies translate-y-0 when isHeaderVisible is true and -translate-y-16 when false`
- ✔ `applies -translate-y-[calc(100%+4rem+env(safe-area-inset-top,0px))] and pointer-events-none when isVisible is false`
- ✔ `renders archive fetching badge when isFetching is true and unifies telemetry into zero-CLS radar pill`
- ✔ `renders dual-service status in compact popover across Supabase, Archive Cache, and offline states`
- ✔ `dynamically flips popover orientation between downwards and upwards based on viewport clearance`
- ✔ `supports touch tap toggling, outside-tap dismissal, and Escape key dismissal for telemetry popover`
- ✔ `renders direct page jump input without redundant Pg label`
- ✔ `renders mobile dock with filter trigger, view mode switch, and scroll-to-top buttons`
- ✔ `handles mobile filter opening and view mode switching`
- ✔ `scrolls smoothly to top when mobile dock top button is clicked while scrolled, and mutes button when at top`
- ✔ `controls mobile dock visibility with isMobileDockVisible prop`
- ✔ `keeps mobile dock docked at translate-y-0, resting dimmed at top and waking on scroll`
- ✔ `renders ambient light aura and multi-stop dark/sepia shadows for mobile dock`
- ✔ `dims to opacity-30 after scroll inactivity timeout`
- ✔ `does not fade out mobile dock after idle timeout if filter drawer is open`
- ✔ `cancels idle dimming while user hovers over dock and resumes timer on pointerleave`
- ✔ `renders circular filter button with absolute counter badge on mobile dock when filters are active`
- ✔ `renders search trigger on mobile dock and handles toggle clicks`
- ✔ `renders segmented quick clear button on desktop toolbar when filters are active and clears filters on click`
- ✔ `does not render quick clear buttons on desktop or mobile when activeFilterCount is 0`
- ✔ `enforces mutually exclusive responsive breakpoint isolation and border-y between desktop and mobile bars`
- ✔ `collapses top border to border-b when isDocked and isHeaderVisible are both true to prevent a 2px double-border seam under Navbar`
- ✔ `renders mobile dock sort toggle button and invokes onSortToggle on click`

</details>

### 📖 In-Browser Focus Reader (33 Suites · 358 Tests)

<details>
<summary><b><code>src/components/reader/BookReaderClient.test.tsx</code></b> (64 tests)</summary>

- ✔ `renders SSR initialBook heading and opening excerpt inside loading state before text stream finishes`
- ✔ `renders header, reading surface, and sticky footer with metadata`
- ✔ `navigates back to origin page when back button is clicked and exit modal is confirmed`
- ✔ `falls back to router.push("/") when history length is <= 1 and exit modal is confirmed`
- ✔ `saves bookmark and sets currently_reading when user chooses Bookmark & Leave in exit modal`
- ✔ `opens and closes Table of Contents drawer`
- ✔ `opens and closes appearance controls popover`
- ✔ `navigates between chapters using footer Next/Prev buttons`
- ✔ `supports keyboard navigation via ArrowLeft and ArrowRight`
- ✔ `handles quick theme cycling from the header`
- ✔ `handles quick font size adjustments`
- ✔ `handles page jump input directly from footer`
- ✔ `sets reading progress to 0% on page 1 and updates progress as reader advances`
- ✔ `automatically resumes at saved chapter and page, renders resume toast, and handles restart`
- ✔ `renders language and translation dropdown in reader and navigates on translation selection`
- ✔ `opens In-Book Search Drawer, finds matching phrase, and jumps to chapter on selection`
- ✔ `toggles In-Book Search Drawer using Ctrl+F keyboard shortcut`
- ✔ `enforces mutual exclusivity between all 5 reader drawers (TOC, Search, Controls, Language, Annotations)`
- ✔ `automatically dismisses text selection popover when any reader drawer is opened`
- ✔ `toggles Read Aloud audio bar and triggers speech controls`
- ✔ `automatically closes any open side drawer when Read Aloud narration is opened from the header`
- ✔ `automatically minimizes Read Aloud into mini-pill and docks at top when a reader drawer is opened`
- ✔ `toggles Annotations & Notes drawer from reader header`
- ✔ `renders selection popover on mouseUp and applies chosen highlight color`
- ✔ `elevates tactile TextHighlightPopover above Read Aloud bar with zIndex 10002 when speech is open`
- ✔ `attaches and saves a personal reflection note to an existing highlight`
- ✔ `displays saved note in notes drawer and closes drawer upon jumping to passage`
- ✔ `updates highlight color in-place without duplicating annotations in store`
- ✔ `removes highlight and note upon confirmation in delete modal`
- ✔ `keeps reading status undefined on Page 1 & 2 and transitions to currently_reading upon active engagement`
- ✔ `renders volume completion modal with star rating and sets status to finished on the final page`
- ✔ `persists authentic resolved book metadata to recentBooks and warms reader store on load`
- ✔ `synchronizes document.title with the authentic resolved book title and author`
- ✔ `renders HTTP 451 legal restriction screen when useBookContent encounters copyright restriction and triggers one-shot auto-retry when verified lifespans resolve`
- ✔ `navigates directly to chapter and page specified in URL search params`
- ✔ `navigates to targeted annotation and scrolls it into view when annotationId is provided in URL`
- ✔ `displays Literary Symposium milestone dispatch banner and reveals companion progress micro-pill when dismissed`
- ✔ `allows user to save own highlight and note on passage previously annotated by a fellow scholar`
- ✔ `handles authenticated cloud sync, slash keyboard search, delete cancel, and completion modal Bookshelf navigation`
- ✔ `resolves bookId from window.location.pathname when useParams() is empty (App Shell fallback)`
- ✔ `hydrates recentBooks and reader store from extracted Gutenberg header metadata when upstream booksData is unavailable (offline fallback)`
- ✔ `handles symposium companion derivation as non-host fellow, syncs theme from global store, and re-fetches fellow annotations when opening drawer`
- ✔ `resets residual outer window scrollY to 0 on mount and anchors the viewport container`
- ✔ `persists readingMode and columnWidth in useReaderStore and supports My Default & Factory Reset in ReaderControls`
- ✔ `disables redundant /api/books?ids=<id> query when currentBook in useReaderStore already has complete metadata and verified author lifespans`
- ✔ `intercepts exit with ReaderExitBookmarkModal when back is clicked without a line bookmark`
- ✔ `saves reading position with bookmarkRow: 1 and sets status currently_reading when Bookmark is clicked in exit modal`
- ✔ `bypasses exit modal when a bookmark exists further ahead or when reminder is disabled`
- ✔ `syncs pinch font size, Read-Aloud rate/voice, and controls exit-reminder toggles to Supabase profiles.preferences`
- ✔ `syncs Spoiler Shield drawer toggle and Exit Bookmark Modal reminder checkbox to Supabase profiles.preferences`
- ✔ `surfaces active silk bookmark inside Notes & Highlights drawer with header dot indicator, cross-chapter jump, and clear flows`
- ✔ `allows adjusting an existing personal highlight selection via Crop button, previews without saving on Cancel, and persists resized text on Save`
- ✔ `resolves metadata from local shelf collections and IndexedDB offline records during direct client navigation`
- ✔ `unlocks mid-chapter Fellow highlights by page navigation in Notes & Highlights and retains them when stepping backward`
- ✔ `forwards prevPageBookmarkRow into ReaderSurface incoming-unfurl curls when scrubbing back to a bookmarked page`
- ✔ `stops active speech narration when toggled off via mobile floating tools pod button`
- ✔ `toggles immersive bars on surface tap, exercises footer tools, controls sliders, and retries content errors`
- ✔ `triggers Footer drawers, surface immersive tap, ReaderControls setters, and AnnotationsDrawer note/fellow actions`
- ✔ `highlights the bookmarked sentence immediately on Read Aloud activation before asynchronous utterance.onstart fires`
- ✔ `aligns Read Aloud with stripped chapter headings, preserves highlight while paused, starts from bookmarks or scroll viewport, and supports remote Bookmark p. X jump`
- ✔ `allows flipping away from a ?annotationId= target without snapping back to the annotation page`
- ✔ `strips mismatched cached SSR initialBook metadata/translations/hubs and updates document.title on offline shell reuse`
- ✔ `flattens all multi-page EPUB/HTML-ZIP chapter blocks in continuous scroll mode`
- ✔ `activates dual-page spread at >= 1024px and falls back to single page below 1024px without mutating pageLayout`

</details>

<details>
<summary><b><code>src/components/reader/DeleteAnnotationModal.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders correctly when open with quote text and note preview`
- ✔ `calls onClose when Cancel button is clicked`
- ✔ `calls onConfirm when Delete Highlight button is clicked`
- ✔ `supports custom title, headline, description, confirmLabel, and confirmTestId overrides`
- ✔ `applies optional reader theme surface tokens and standalone backdrop override when supplied`

</details>

<details>
<summary><b><code>src/components/reader/EpubContentRenderer.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders pure React JSX prose, highlights across nested inline tags with fellow badge, and marks SVG nonProse`
- ✔ `renders TTS speech sentence highlights across prose text`
- ✔ `renders block and inlineEquation images without leaking data-archive-path, maps SVG/table attrs, and scrolls fragment links strictly inside container`
- ✔ `renders overlapping personal + fellow highlights with trailing prose and ignores clicks during active text selection`
- ✔ `highlights speech sentences spanning inline elements and overlapping annotations and disambiguates duplicate sentences by ratio`
- ✔ `bounds deeply nested EpubNode trees beyond MAX_ARCHIVE_DOM_DEPTH without stack overflow`
- ✔ `matches cross-block, <br>, list, and table highlights/TTS, inherits lineHeight, renders overlap ring, and invokes onImageLoad`
- ✔ `delegates cross-page and cross-spine fragment links to onNavigateFragment`

</details>

<details>
<summary><b><code>src/components/reader/GutenbergInfoModal.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders null when not open`
- ✔ `renders volume metadata, title, and handles close action`
- ✔ `triggers onClose when clicking backdrop`
- ✔ `renders content advisory banner when subjects indicate mature historical content`

</details>

<details>
<summary><b><code>src/components/reader/QuoteDeletePreview.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders selectedText within quotes`
- ✔ `renders note when provided`
- ✔ `does not render note section when note is null or omitted`

</details>

<details>
<summary><b><code>src/components/reader/ReaderAnnotatedProse.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders archival frontispiece header for section 0 when title or author exists`
- ✔ `renders chapter header for inner sections and null when sectionTitle is omitted after section 0`
- ✔ `renders raw text with zero wrapper elements when there are no annotations or speech highlights`
- ✔ `highlights the active speech sentence when no annotations match`
- ✔ `renders personal highlights, fellow badges, overlapping inner spans, and guards active text selection clicks`
- ✔ `uses non-interactive curl preview testids and omits annotation click handlers when isOverlayPreview is true`
- ✔ `highlights canonical speech sentences across line breaks, overlapping user/fellow annotations, and duplicate offset ratios`
- ✔ `activates interactive highlight marks via Enter and Space keys`

</details>

<details>
<summary><b><code>src/components/reader/ReaderAnnotationCard.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders personal card with paired fellow overlap highlight, note edit controls, delete trigger, and passage jump`
- ✔ `supports standalone fellow save and reply workflows cleanly`
- ✔ `applies notebook card tint, sepia surface tokens, keyboard quote activation, and copies formatted citations`

</details>

<details>
<summary><b><code>src/components/reader/ReaderAnnotationsDrawer.test.tsx</code></b> (19 tests)</summary>

- ✔ `renders annotations list with quotes and section pills`
- ✔ `renders empty state when there are no annotations`
- ✔ `filters annotations by color tab`
- ✔ `filters annotations by search input`
- ✔ `calls onJumpToAnnotation and closes drawer when jump button is clicked`
- ✔ `allows editing an annotation note`
- ✔ `shows confirmation modal and calls onDeleteAnnotation when confirmed`
- ✔ `cancels deletion when clicking cancel in modal`
- ✔ `translates vertical wheel scroll to horizontal scroll on color filter tags`
- ✔ `allows click-and-drag grab-to-scroll on color filter tabs and suppresses accidental filter selection on drag`
- ✔ `renders a vertically scrollable list container with sticky non-compressible controls`
- ✔ `renders progressive-disclosure Symposium source filter and Spoiler Shield when fellowAnnotations exist`
- ✔ `merges overlapping own and fellow annotations into a unified item with both badges and reflections in All mode`
- ✔ `renders Save to My Notes and + Add My Note buttons on standalone fellow annotation and invokes onSaveFellowAnnotation`
- ✔ `renders In My Notes badge and Edit My Note when fellow annotation matches existing personal annotation in Fellows tab`
- ✔ `renders pinned bookmark card, filters exclusively via Bookmark pill, hides in Fellows tab, and supports jump & clear`
- ✔ `renders bookmark chapter fallback and suppresses empty state when annotations list is empty`
- ✔ `enforces page-level Spoiler Shield progression with furthest-page high-water retention without requiring a bookmark`
- ✔ `Batch D (F-09.4): renders manual companion refresh button when callback is supplied and honors loading state`

</details>

<details>
<summary><b><code>src/components/reader/ReaderControls.test.tsx</code></b> (14 tests)</summary>

- ✔ `renders theme and font selection buttons`
- ✔ `renders correctly under sepia and dark themes`
- ✔ `triggers onThemeChange and onFontFamilyChange`
- ✔ `triggers onReadingModeChange and onColumnWidthChange`
- ✔ `handles font size and line height slider changes with proper aria attributes`
- ✔ `handles page brightness slider and preset buttons (50%, 75%, 100%)`
- ✔ `renders default 100% brightness and handles slider changes when onBrightnessChange is omitted`
- ✔ `closes controls on Escape key press`
- ✔ `does not render when isOpen is false`
- ✔ `renders My Default and Factory Reset footer buttons and triggers callbacks`
- ✔ `renders Exit Bookmark Prompt toggle and calls onExitBookmarkReminderChange`
- ✔ `renders Page Turn options (3D Flip, Fade, Off), invokes onPageTransitionChange, and shows scroll hint`
- ✔ `shows Fade on illustrated editions hint when isRichMode and pageTransition is 3d in paginated mode`
- ✔ `renders Page Layout control (Single | 2-Page), viewport/scroll hints, and Fade in 2-page spread caption`

</details>

<details>
<summary><b><code>src/components/reader/ReaderDrawerBookmarkCard.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders coordinates, current-page badge, quote preview, and invokes clear and jump callbacks`
- ✔ `renders chapter fallback when quote text is empty and omits optional controls when handlers are omitted`
- ✔ `applies reader theme drawer colors and supports keyboard Enter on quote jump`
- ✔ `renders static quote without button semantics when onJumpBookmark is omitted and renders nothing below header when both text and chapterTitle are absent`

</details>

<details>
<summary><b><code>src/components/reader/ReaderDrawerShell.test.tsx</code></b> (15 tests)</summary>

- ✔ `renders children when open`
- ✔ `sets aria-modal="true" when role is dialog`
- ✔ `does not render when isOpen is false`
- ✔ `calls onClose when close button is clicked`
- ✔ `calls onClose when clicking the backdrop`
- ✔ `calls onClose when pressing Escape key`
- ✔ `applies min-h-0 and overflow-hidden to the panel by default`
- ✔ `allows custom className to override overflow using cn/twMerge`
- ✔ `renders mobile grab handle and bottom sheet responsive classes`
- ✔ `supports custom backdropZIndexClassName override`
- ✔ `traps focus with Tab and Shift+Tab within the drawer panel`
- ✔ `restores focus to previous element when unmounted`
- ✔ `supports ReactNode titles, sepia/dark themes, backdrop touchMove lock, auto-focus timer, and mobile viewport motion branches`
- ✔ `supports mobile pull-down-to-dismiss gesture on header and grab handle while springing back on short pulls`
- ✔ `tracks rapid flick velocity during mouse drag and closes on fast short downward flick (> 20px)`

</details>

<details>
<summary><b><code>src/components/reader/ReaderErrorView.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders error message and retry button for generic errors`
- ✔ `renders without retry button when onRetry is not provided`
- ✔ `renders dedicated HTTP 451 legal restriction view when error is LegalRestrictionError`
- ✔ `renders legal restriction view for plain object with isLegalRestriction: true`
- ✔ `renders authentic bookTitle and bookAuthor in legal restriction view when provided`
- ✔ `renders authentic bookTitle and bookAuthor in generic error view when provided`
- ✔ `renders calm archive download view when contentFormat is epub, html_zip, or none`
- ✔ `renders HTTP 451 legal restriction view ahead of EPUB/HTML archive notice when both are present`

</details>

<details>
<summary><b><code>src/components/reader/ReaderExitBookmarkModal.test.tsx</code></b> (6 tests)</summary>

- ✔ `renders exploratory exit prompt for under-threshold pages with left-side ribbon discovery hint`
- ✔ `renders in-depth session prompt when isUnderThreshold is false`
- ✔ `fires callbacks on button clicks`
- ✔ `handles "Don't ask me again" checkbox toggle`
- ✔ `does not render dialog content when isOpen is false`
- ✔ `applies active reader theme surface tokens cleanly`

</details>

<details>
<summary><b><code>src/components/reader/ReaderFloatingToolsPod.test.tsx</code></b> (3 tests)</summary>

- ✔ `toggles the floating quick tools menu and invokes search, theme, controls, annotations, speech, and translation callbacks`
- ✔ `renders leather-brown bookmark indicator dot when hasPinnedBookmark is true and annotationsCount is 0, and hides dot behind numeric badge when highlights exist`
- ✔ `supports ArrowUp/ArrowDown/Home/End keyboard repositioning on the slider handle and wakes dimmed dock on focus`

</details>

<details>
<summary><b><code>src/components/reader/ReaderFooter.test.tsx</code></b> (12 tests)</summary>

- ✔ `renders global volume pagination and chapter title`
- ✔ `triggers onPrevPage and onNextPage callbacks when buttons are clicked`
- ✔ `handles page jump input changes`
- ✔ `disables previous and next buttons when boundary disabled flags are set`
- ✔ `renders continuous flow indicator and chapter navigation when in scroll mode`
- ✔ `renders contoured TOC button, [Search + Settings] mobile bar controls, and vertical draggable floating toolbar with modal auto-suspend/restore and idle translucency`
- ✔ `renders Prev and Next buttons with visible labels and accessible touch target classes`
- ✔ `slides footer down out of view as a fixed overlay when isHidden is true`
- ✔ `forwards hasPinnedBookmark to floating tools pod badge when highlights count is zero`
- ✔ `allows transient empty backspace drafts without losing immediate valid jumps and clamps out-of-range input on blur`
- ✔ `handles Enter clamping, Escape cancellation, and unchanged onBlur without redundant jumps`
- ✔ `displays dual-page spread range for chapter and global counters when spread props are provided`

</details>

<details>
<summary><b><code>src/components/reader/ReaderHeader.test.tsx</code></b> (22 tests)</summary>

- ✔ `renders book title, author, and progress metrics correctly`
- ✔ `triggers onBack when back button is clicked`
- ✔ `triggers onToggleToc and onToggleControls when respective buttons are clicked`
- ✔ `triggers onToggleSearch when search button is clicked`
- ✔ `triggers right-side theme cycling for light, sepia, and dark`
- ✔ `opens and closes the Gutenberg Archive volume info modal`
- ✔ `sanitizes and renders extra long titles and multiline strings gracefully`
- ✔ `filters out placeholder author strings and falls back to featured fixture`
- ✔ `renders the dedicated sub-header metadata ribbon with Book ID, Section, and Progress`
- ✔ `renders integrated resume notice ribbon in sub-header and handles restart and dismiss`
- ✔ `renders language and translation switcher and handles edition selection`
- ✔ `renders language button with current language label for single edition`
- ✔ `renders language button with count badge when multiple editions exist and maintains invariant border across themes for zero CLS`
- ✔ `opens the social share and reading card modal when desktop share button is clicked and supports link copying`
- ✔ `opens and closes the social share and reading card modal from the mobile share button`
- ✔ `dispatches TOC, Search, and Controls actions from desktop tool row`
- ✔ `renders and dispatches Annotations toggle with count badge`
- ✔ `renders Read Aloud button and handles click toggles`
- ✔ `forwards symposiumCompanion to the sub-header ribbon`
- ✔ `slides header up out of view as a fixed overlay when isHidden is true`
- ✔ `renders leather-brown bookmark indicator dot and updated tooltip when hasPinnedBookmark is true`
- ✔ `launches SymposiumInviteModal directly from ReaderShareModal for signed-in readers`

</details>

<details>
<summary><b><code>src/components/reader/ReaderHighlightAdjustOverlay.test.tsx</code></b> (6 tests)</summary>

- ✔ `renders accessible crop sliders, supports keyboard word/row navigation, and invokes sentence/paragraph/save/cancel controls`
- ✔ `displays repeated-passage warning badge when occurrenceCount > 1 and disables Save when unchanged or under minimum length`
- ✔ `supports touch drag initiation, Cancel click, sepia/dark palettes, null fallback rects, and flips toolbar above bottom edges`
- ✔ `deduplicates redundant touchStart immediately following touch pointerDown in real touch browsers`
- ✔ `cancels adjust mode and prevents default when Escape is pressed from a toolbar button or window`
- ✔ `ignores Escape when a modal dialog is open and supports ResizeObserver measurement callback`

</details>

<details>
<summary><b><code>src/components/reader/ReaderLanguageDrawer.test.tsx</code></b> (7 tests)</summary>

- ✔ `does not render content when isOpen is false`
- ✔ `renders archival editions with language badges and current indicator`
- ✔ `does not trigger onSelectTranslation when clicking current active edition`
- ✔ `displays empty state when no translations exist`
- ✔ `renders a loading notice while on-demand editions are being queried`
- ✔ `renders with sepia and dark themes correctly`
- ✔ `enforces offline parity: disables uncached editions and allows cached editions when offline`

</details>

<details>
<summary><b><code>src/components/reader/ReaderLoadingView.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders loading indicators and typography text cleanly when metadata is absent`
- ✔ `renders SSR semantic h1 heading, author, genres, opening hook, and crawlable hub/related links`

</details>

<details>
<summary><b><code>src/components/reader/ReaderOverlaysHost.test.tsx</code></b> (4 tests)</summary>

- ✔ `mounts zero secondary overlays while all flags are closed`
- ✔ `latches lazy overlay mounting once opened and supports preloadReaderDrawers()`
- ✔ `mounts and renders TOC, controls, search, translations, speech, annotations, exit modal, delete modal, and selection popover overlays`
- ✔ `Batch D (F-09.4): forwards manual companion refresh props to ReaderAnnotationsDrawer`

</details>

<details>
<summary><b><code>src/components/reader/ReaderPageCurlOverlay.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders forward and backward diagonal peel overlays with theme paper palettes and scroll alignment`
- ✔ `invokes onComplete once curl duration finishes and cancels cleanly on unmount`
- ✔ `biases fold geometry by vertical anchorY, supports incoming-unfurl mode, and defers lifecycle when externalProgress is provided`

</details>

<details>
<summary><b><code>src/components/reader/ReaderRowBookmark.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders single-row and multi-row line bookmark badges and handles rail click, drag, double-click, and keyboard navigation`

</details>

<details>
<summary><b><code>src/components/reader/ReaderSearchDrawer.test.tsx</code></b> (10 tests)</summary>

- ✔ `renders search drawer with input when isOpen is true`
- ✔ `does not render when isOpen is false`
- ✔ `updates search query, shows match count, and renders result cards`
- ✔ `clears search query when clear button is clicked`
- ✔ `calls onSelectMatch and onClose when clicking a search match card`
- ✔ `invokes optional onSelectMatchDetail alongside 2-arg onSelectMatch`
- ✔ `shows empty feedback when no matches are found`
- ✔ `closes drawer on Escape key press`
- ✔ `closes drawer when clicking the backdrop`
- ✔ `applies crisp focus ring styling to search input`

</details>

<details>
<summary><b><code>src/components/reader/ReaderShareModal.test.tsx</code></b> (12 tests)</summary>

- ✔ `renders the live canvas reading card preview, customization controls, and all 8 social share links`
- ✔ `copies the share link and share caption to the clipboard`
- ✔ `initializes the reading card theme to match the active reader theme on open`
- ✔ `copies the rendered PNG card image to the clipboard when ClipboardItem is supported`
- ✔ `handles unsupported ClipboardItem gracefully when copying card image`
- ✔ `downloads the reading card as a PNG file`
- ✔ `triggers native device share with PNG file attachment or falls back to link share`
- ✔ `canonicalizes ephemeral preview window origins to SITE_CONFIG.SITE_URL and passes SITE_CONFIG.SITE_HOST`
- ✔ `reports actionable status messages when image clipboard copy, PNG export, or native share fails`
- ✔ `renders Read Together symposium action and active companion status for authenticated readers`
- ✔ `supports progress-free and symposium-free Book Card sharing for non-reader routes`
- ✔ `renders centered Modal dialog without reader drawer handle when layout="modal"`

</details>

<details>
<summary><b><code>src/components/reader/ReaderSliderWithPresets.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders labeled slider with ARIA bounds, displays value badge, and delegates range and preset changes`
- ✔ `supports label-free span heading and suppresses aria-pressed when emitAriaPressed is false`

</details>

<details>
<summary><b><code>src/components/reader/ReaderSpeechBar.test.tsx</code></b> (19 tests)</summary>

- ✔ `renders null when isOpen is false`
- ✔ `renders with elevated z-[10001] stacking context to remain interactive above drawer backdrops`
- ✔ `renders narration metadata, page coordinates, and progress percentage`
- ✔ `handles play, pause, and resume actions accurately`
- ✔ `disables previous sentence button and skips to next sentence at start of text`
- ✔ `disables next sentence button and skips to previous sentence at end of text`
- ✔ `allows changing voices via dropdown`
- ✔ `renders categorized optgroups for Natural and Standard voices with quality badge`
- ✔ `allows selecting speed rates from the popover menu`
- ✔ `calls onClose when clicking close button`
- ✔ `adapts properly to sepia and dark themes across playing and idle states`
- ✔ `renders with mobile-responsive positioning and WCAG touch target classes`
- ✔ `correctly uses UseReaderSpeechReturn facade prop for play, pause, resume, skip, rate, and voice callbacks`
- ✔ `renders expanded card by default and allows manual toggling to minimized mini-pill and back with isolated DOM surfaces`
- ✔ `automatically enters minimized mode and docks at the top when isDrawerOpen is true`
- ✔ `handles playback toggling, pause, themes, and empty sentence counts inside minimized mode`
- ✔ `supports drag threshold cues, downward collapse to mini-pill, downward dismiss from mini-pill, upward drawer dismiss, and vertical magnetic snapping`
- ✔ `renders optional "Bookmark p. X" jump pill in expanded and minimized modes and hides when docked above drawer or omitted`
- ✔ `positions docked top bar clear of header ribbon and desktop right-aligned drawers when isDrawerOpen is true`

</details>

<details>
<summary><b><code>src/components/reader/ReaderSubHeaderRibbon.test.tsx</code></b> (6 tests)</summary>

- ✔ `renders default archival metadata, section counter, and progress pill`
- ✔ `renders resume notice when resumeNotice data is provided`
- ✔ `renders clean completed notice without Resumed prefix when chapterTitle includes Completed`
- ✔ `renders symposium companion progress micro-pill when symposiumCompanion is provided`
- ✔ `falls back to @username in companion pill when displayName is absent`
- ✔ `renders symposium milestone dispatch banner when no resumeNotice is active and yields priority when resumeNotice is active`

</details>

<details>
<summary><b><code>src/components/reader/ReaderSurface.test.tsx</code></b> (50 tests)</summary>

- ✔ `renders archival frontispiece banner on opening section and standard chapter banner on subsequent sections`
- ✔ `applies dynamic fontSize and lineHeight directly to the content body`
- ✔ `renders loading spinner and status message when isLoading is true`
- ✔ `renders error alert with retry button when isError is true`
- ✔ `renders legal restriction screen when isError is true with LegalRestrictionError`
- ✔ `forwards bookTitle and bookAuthor to ReaderErrorView when isError is true`
- ✔ `applies correct surface theme classes for Sepia and Dark themes`
- ✔ `triggers next and previous page handlers on mobile horizontal swipe gestures`
- ✔ `renders correctly in scroll reading mode and handles empty content fallback`
- ✔ `ignores vertical touch swipes or touches in scroll mode`
- ✔ `renders narrow, wide, mono, and sans typography and layout modes`
- ✔ `scales up font size and displays HUD pill on pinch-out gesture`
- ✔ `clamps font size to minimum (12px) on extreme pinch-in gesture`
- ✔ `clamps font size to maximum (36px) on extreme pinch-out gesture`
- ✔ `renders highlighted sentence with mark tag when highlightedSentence matches text`
- ✔ `renders user annotations with designated highlight color marks and triggers onSelectAnnotation`
- ✔ `renders multiple annotations with amber, mint, and rose colors alongside speech highlight`
- ✔ `detects window text selection and triggers onTextSelected on mouseUp`
- ✔ `uses multi-line getClientRects bounds to anchor horizontal center onto the final selected line`
- ✔ `applies color-specific selection styling to highlight marks`
- ✔ `triggers onTextSelected on selectionchange within reader content`
- ✔ `ignores collapsed text selections on mouseUp`
- ✔ `ignores text selections anchored outside reader content body`
- ✔ `triggers onTextSelected with text and coordinate bounds on valid mouseUp`
- ✔ `scrolls target annotation into view and applies focus ring pulse`
- ✔ `renders Fellow Scholar highlights with dashed underline and @fellow badge, and supports overlapping highlights`
- ✔ `correctly partitions partially overlapping highlights into sub-spans with single trailing fellow badge`
- ✔ `does not clobber active drag text selection when clicking inside fellow annotation mark`
- ✔ `renders interactive in-page row-snapping bookmark and supports rail click, drag, keyboard arrows, and double-click reset`
- ✔ `extracts bookmarkText from the rendered row and spans startRow to endRow when bookmarkText wraps across multiple rows`
- ✔ `applies overscroll-y-contain and bottom clearance padding when isSpeechOpen is true even while paused`
- ✔ `waits for bookmarkText layout resolution before centering the viewport on the reflowed row span and finalizes touch drag on touchcancel`
- ✔ `deduplicates leading chapter heading and absorbed subtitle on Page 1 when the chapter banner is visible`
- ✔ `re-centers the bookmark guide line and pulses its highlight ring on bookmarkJumpNonce increments in paginated and scroll modes`
- ✔ `renders live preview and interactive crop handles in adjust mode, supports + Sentence / Cancel / Save, and drags handles cleanly`
- ✔ `drags Start and End crop handles across multi-row coordinates, steps rows via keyboard, and snaps + Paragraph`
- ✔ `keeps expanded + Paragraph preview highlighted even when an earlier highlight begins at the paragraph start, and expands across paragraphs on repeat click`
- ✔ `renders bidirectional diagonal paper-curl overlays, keeps <article> untransformed across 3d turns, preserves bookmark placement parity, and respects reduced-motion override`
- ✔ `tracks live finger-scrubbed forward/backward curls using prevPagePreview/nextPagePreview, commits once without double-flipping, and cancels cleanly on snap-back or touchcancel`
- ✔ `renders personal, Fellow, and speech highlights inside triggered and interactive N+1 curl overlays without duplicating live DOM IDs and suppresses post-swipe mark clicks`
- ✔ `aligns incoming-unfurl backward curl vertical offset to prevPageBookmarkRow and avoids duplicate page-entry bookmark scroll jumps`
- ✔ `auto-scrolls out-of-band speech highlights cleanly, skips when already visible or flipping 3D, registers viewport metrics getter, and isolates 3D underlay speech`
- ✔ `does not emit spurious scrollTo jumps when Read Aloud starts centered on a bookmarked sentence`
- ✔ `captures departing page bookmarkRow on triggered and interactive outgoing-peel curls instead of flashing destination bookmarks`
- ✔ `cleans up nested annotation highlight clearTimer on unmount, skips prevSnapshot cascades in non-3D mode, and purges pageScrollTopCache on typography change`
- ✔ `renders collapsible About This Edition panel outside overlayContainerRef with author, genre/collection, translation hreflang, and related links`
- ✔ `resets scrollTop to 0 when switching chapters in continuous scroll mode`
- ✔ `renders dual-page open-book spread with sibling leaf containers, spine gutter, 3d->fade coercion, and end-of-section ornament`
- ✔ `handles searchScrollTarget fallback scrolling and EPUB #fragment anchor jumps in scroll and spread modes`
- ✔ `pulses and clears targetAnnotationId highlight ring cleanly on timer completion and unmount`

</details>

<details>
<summary><b><code>src/components/reader/ReaderTocDrawer.test.tsx</code></b> (7 tests)</summary>

- ✔ `renders table of contents with chapters and starting page badges`
- ✔ `filters chapters based on search query and clears search query`
- ✔ `calls onSelectChapter and onClose when a chapter item is clicked`
- ✔ `closes drawer on Escape key press`
- ✔ `does not render when isOpen is false`
- ✔ `renders Illustration label for image-only plate chapters`
- ✔ `uses flex-1 min-h-0 scrolling container so chapter lists fill responsive drawers cleanly`

</details>

<details>
<summary><b><code>src/components/reader/SpeechTransportControls.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders expanded Play/Resume/Pause labels, disables boundary buttons accurately, and fires transport callbacks`
- ✔ `omits verbose Play/Pause text in compact variant while preserving accessible button names`

</details>

<details>
<summary><b><code>src/components/reader/SpeechVoiceAndSpeedControls.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders categorized voice optgroups and updates selected voice and playback speed`
- ✔ `falls back to ungrouped options when voice groups are empty and hides select when no voices exist`
- ✔ `supports ArrowDown open and Arrow/Home/End roving keyboard navigation inside playback speed menu`

</details>

<details>
<summary><b><code>src/components/reader/TextHighlightPopover.test.tsx</code></b> (24 tests)</summary>

- ✔ `renders all 7 color choices and action buttons`
- ✔ `calls onSelectColor when a color button is clicked`
- ✔ `expands note input and calls onSaveNote with entered text`
- ✔ `calls onCopyQuote when copy button is clicked`
- ✔ `renders delete button and calls onDelete when existingAnnotationId is present`
- ✔ `calls onClose when escape key is pressed`
- ✔ `calls onClose when clicking outside the popover`
- ✔ `calls onCopyQuote when provided, or copies selected text to clipboard`
- ✔ `renders note in Read Mode by default with Edit button, transitions to Edit Mode with Save button on click, and saves`
- ✔ `allows canceling note edits to revert back to Read Mode`
- ✔ `renders in sepia and dark themes without crashing`
- ✔ `calls onClose when touchstart occurs outside the popover`
- ✔ `positions docked at bottom with layout centering and zIndex 10002 on touch devices, clearing Read Aloud and software keyboards`
- ✔ `positions contextually near anchor on desktop devices, flips below top header, and clamps bottom edge`
- ✔ `renders Read-Only Scholar Attribution view when isFellowOnly is true`
- ✔ `links popover fellow attribution to /u/[username] in a new tab when fellowIsPublic is true`
- ✔ `allows 1-click saving of fellow highlight via fellow-popover-save-highlight-btn`
- ✔ `renders 2-pill overlap switcher when both self and fellow annotations exist`
- ✔ `renders privacy-aware fallback text when fellow annotation has no note`
- ✔ `shows Adjust selection boundaries button strictly for editable personal highlights and invokes callback`
- ✔ `closes cleanly inside persistent portal AnimatePresence even when position clears simultaneously`
- ✔ `renders highlight-share-quote-btn when onShareQuote is provided and invokes callback`
- ✔ `shows Define button only for single non-fellow words, opens classic glossary offline/standalone, and shows non-English notice`
- ✔ `exercises ResizeObserver measurement updates, empty-note save collapse, and Escape close when Define is open`

</details>

<details>
<summary><b><code>src/components/reader/VolumeCompletionModal.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders completion celebratory state, star rating controls, and navigation actions`
- ✔ `prioritizes My Bookshelf as primary CTA over Close and applies reader theme surface tokens`

</details>

### 🏛️ Account, Bookshelf, Profile & Social UI (44 Suites · 215 Tests)

<details>
<summary><b><code>src/components/accolades/accolade-icons.test.ts</code></b> (1 tests)</summary>

- ✔ `maps every icon referenced in ACCOLADES_CATALOG to a valid icon component`

</details>

<details>
<summary><b><code>src/components/accolades/AccoladeCelebrationModal.test.tsx</code></b> (7 tests)</summary>

- ✔ `renders nothing when activeAccolade is null`
- ✔ `renders celebration details when an accolade is provided`
- ✔ `dismisses when close button is clicked`
- ✔ `dismisses when backdrop is clicked`
- ✔ `dismisses when Escape key is pressed`
- ✔ `reads activeCelebration from useAccoladesStore, triggers vibration, stops inner card propagation, and dismisses via acceptance CTA`
- ✔ `portals into document.body at z-[10010], focuses the celebration card container, and traps Tab and Shift+Tab`

</details>

<details>
<summary><b><code>src/components/accolades/ExLibrisBookplate.test.tsx</code></b> (10 tests)</summary>

- ✔ `renders title, Latin motto, and description`
- ✔ `displays unlocked state with date and interactive pin button`
- ✔ `displays pinned state when isPinned is true`
- ✔ `displays locked state with progress indicator and lock icon`
- ✔ `disables pinning when isPinningDisabled is true and item is not already pinned`
- ✔ `handles mouse interactions for 3D perspective sheen and resets on mouse leave`
- ✔ `triggers mobile haptic vibration when pinning and falls back to Award icon for unknown iconName`
- ✔ `applies theme-aware solid borders on woodcut frame and dividers without vanishing fractional opacities`
- ✔ `applies GPU-stabilized vector rendering and z-index isolation without conflicting scale-105`
- ✔ `suppresses 3D tilt and specular glare when locked or prefers-reduced-motion: reduce is active`

</details>

<details>
<summary><b><code>src/components/account/AccountAccoladesCard.test.tsx</code></b> (9 tests)</summary>

- ✔ `renders card title, subtitle, and subtle category indicator without inline tab strip`
- ✔ `shows empty showcase message when no bookplates are pinned`
- ✔ `supports controlled activeCategory filtering, open filter trigger, and Show all reset pill`
- ✔ `renders pinned bookplate in showcase when pinned`
- ✔ `displays warning when trying to pin more than 3 bookplates`
- ✔ `invokes cloud sync on mount with passive cooldown if userId is provided`
- ✔ `applies theme-aware solid borders without vanishing fractional opacities`
- ✔ `renders compendium grid with performance-tier-gated StaggerGroup across allowHeavyMotion true and false`
- ✔ `auto-clears pin limit warning after 4s timeout, supports uncontrolled category reset, and clears timer on unpin`

</details>

<details>
<summary><b><code>src/components/account/AccountActiveSessionsCard.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders session rows, masked IPs, duplicate fingerprint hints, and action triggers`
- ✔ `renders offline, RPC-unavailable, loading, error/success, and empty states cleanly`

</details>

<details>
<summary><b><code>src/components/account/AccountBottomDock.test.tsx</code></b> (7 tests)</summary>

- ✔ `renders ambient capsule with data-no-swipe, muted scroll-to-top at scrollY=0, and active scroll-to-top when scrolled`
- ✔ `honors prefers-reduced-motion: reduce in defaultJumpToSection`
- ✔ `supports profile mode section quick jumps and pending invite badge without public showcase link`
- ✔ `supports habits mode jumps, accolade category filter popover selection, Escape, and outside click dismissal`
- ✔ `supports preferences quick theme cycler and narration/display jumps`
- ✔ `supports security anchors, online session refresh, guest-offline switcher, and guest top-hiding`
- ✔ `computes smooth target scroll coordinates when using default section jump handler`

</details>

<details>
<summary><b><code>src/components/account/AccountConnectedAccountsCard.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders Connect Google when unlinked and invokes onLinkGoogle`
- ✔ `renders Google Connected status, lockout warning when no password, and disconnect action`

</details>

<details>
<summary><b><code>src/components/account/AccountDeleteModal.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders confirmation modal and handles cancel and send deletion link`
- ✔ `prevents dismissal while email dispatch is in flight (isSendingDeletionEmail)`
- ✔ `renders nothing when closed, displays deleteError banner, and closes on Escape/backdrop when idle`
- ✔ `gates deletion link dispatch behind Turnstile token when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured`

</details>

<details>
<summary><b><code>src/components/account/AccountGuestWorkspace.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders online guest workspace below sign-in card without duplicate quota card and executes Clear All Local Data confirmation flow`
- ✔ `renders guest-offline-workspace strictly before guest-signin-card and switches offline tabs`

</details>

<details>
<summary><b><code>src/components/account/AccountHabitsCard.test.tsx</code></b> (11 tests)</summary>

- ✔ `renders reading habits card with streak, duration, and canonical challenge horizontal strips`
- ✔ `renders 7-day activity indicators in the streak strip with even mobile spacing`
- ✔ `displays today 5-minute reading logged indicator when read today`
- ✔ `displays remaining streak progress prompt when partially read today`
- ✔ `renders dual immersion breakdown badges for reading and listening time`
- ✔ `renders canonical 4-tier milestone ladder cards with titles, Latin mottos, and paces`
- ✔ `elevates milestone target dynamically as reader completes books`
- ✔ `does not expose arbitrary user edit buttons or input fields (anti-tamper integrity)`
- ✔ `triggers cloud sync on mount once per user without re-syncing on completedBooksCount prop changes`
- ✔ `applies theme-aware solid borders and static surfaces without false hover affordances or fractional opacity variants`
- ✔ `renders pre-hydration streak and immersion skeletons instead of flashing zeroed stats`

</details>

<details>
<summary><b><code>src/components/account/AccountIdentityCard.test.tsx</code></b> (9 tests)</summary>

- ✔ `renders PublicProfileView-styled hero identity header without inline name form or duplicate collection links`
- ✔ `always renders a neutral 🔥 0d Streak pill when readingStreak is 0 to prevent hydration CLS`
- ✔ `renders unverified badge and handles resend verification click`
- ✔ `renders sending spinner and cooldown timer during resend verification states`
- ✔ `displays resend error and resend success feedback banners`
- ✔ `renders muted streak badge when readingStreak is 0`
- ✔ `falls back gracefully to 2-letter monogram initials across metadata, single-word, username, and BS defaults`
- ✔ `renders Sign Out aligned to the right on narrow stacked rows alongside Streak and requires confirmation before invoking it`
- ✔ `reveals inline Turnstile challenge before resending verification email when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set`

</details>

<details>
<summary><b><code>src/components/account/AccountLibraryDefaultsSubPanel.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders accessible defaults and emits updates for Catalog, Bookshelf, and Compendium`

</details>

<details>
<summary><b><code>src/components/account/AccountNarrationSubPanel.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders speed presets, voice select, and assistance toggles when active`
- ✔ `applies hidden class when isActive is false and omits Reset button if callback is undefined`
- ✔ `previews the highest-quality natural voice when speechVoiceURI is null (Auto-Select)`
- ✔ `displays a polite status notice when Test Voice is clicked without Web Speech support`

</details>

<details>
<summary><b><code>src/components/account/AccountPasswordFormCard.test.tsx</code></b> (4 tests)</summary>

- ✔ `handles password updates, reset email trigger, generator, visibility toggle, and feedback banners`
- ✔ `gates password updates and reset requests behind Turnstile tokens when configured`
- ✔ `renders offline hint and OAuth set-password mode cleanly`
- ✔ `displays Minimum 8 characters hint and progressive Security Verification Code input when needsReauthNonce is true`

</details>

<details>
<summary><b><code>src/components/account/AccountPreferencesSection.test.tsx</code></b> (11 tests)</summary>

- ✔ `handles theme switching and sticky scroll toggle without nested sub-tabs`
- ✔ `renders read-aloud section and handles speed selection`
- ✔ `handles auto-page advance and sentence highlight toggles`
- ✔ `handles voice preview audio playback and toggle`
- ✔ `triggers onThemeChange when clicking Light and Dark theme buttons`
- ✔ `handles speech synthesis voice preview completion and error callbacks`
- ✔ `renders Appearance & Scroll and Read-Aloud Studio simultaneously without sub-tab hiding and enables Smart Auto-Hide`
- ✔ `uses solid border-border across Read-Aloud Studio icon box and footer divider without border-border/60`
- ✔ `handles Save as My Default, Revert to My Default, and Factory Reset confirmation modal`
- ✔ `passes exit bookmark prompt and page turn settings through to typography subpanel`
- ✔ `renders Offline Storage Limit (This Device) presets and emits selected limit`

</details>

<details>
<summary><b><code>src/components/account/AccountPublicProfileSection.test.tsx</code></b> (13 tests)</summary>

- ✔ `defaults to read-only View Mode data indicators with two 2-column identity rows, full-width bio, and footer Edit button`
- ✔ `renders Private Shield and Hidden indicators plus empty fallbacks when profile fields are unset or hidden`
- ✔ `enters Edit Mode cleanly with Cancel left of Save, allows toggling public switch, and discards drafts on Cancel`
- ✔ `validates username format in Edit Mode and displays descriptive error`
- ✔ `copies shareable link to clipboard directly from View Mode without entering Edit Mode`
- ✔ `submits updated display_name and public sanctuary settings cleanly on Save and returns to View Mode`
- ✔ `blocks submission, keeps Edit Mode open, and displays errors when public is enabled without username or display name is empty`
- ✔ `stays in Edit Mode and displays error message if update fails`
- ✔ `allows toggling Saved Works and Custom Shelves independently inside Edit Mode`
- ✔ `uses solid border-border without fractional borders in both View Mode and Edit Mode`
- ✔ `syncs reactive state when profile prop updates, toggles all privacy checkboxes, and recovers from thrown errors`
- ✔ `disables @username input and shows offline hint when entering Edit Mode offline while keeping bio and privacy editable`
- ✔ `picks a saved highlight as motto, saves book attribution, and clears attribution on manual edit or removal`

</details>

<details>
<summary><b><code>src/components/account/AccountSanctuaryVisibilityPanel.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders View Mode public/private badges and telemetry visibility indicators`
- ✔ `toggles public switch, double-opt-in directory switch, and all four granular visibility checkboxes in Edit Mode`

</details>

<details>
<summary><b><code>src/components/account/AccountScholarBioField.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders View Mode indicator with empty fallback and source attribution when linked`
- ✔ `renders Edit Mode textarea, counter, picker trigger, and attribution removal action`

</details>

<details>
<summary><b><code>src/components/account/AccountSecuritySection.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders password fields, strength meter, and buttons`
- ✔ `renders forgot-password email trigger, confirmation banner, and recovery mode state`
- ✔ `disables Update Password and Delete Account buttons when offline`
- ✔ `renders Connected Accounts card with Connect Google, Google-only Set Account Password mode, and Disconnect when dual-linked`
- ✔ `reveals inline Turnstile challenge before requesting password reset when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set`
- ✔ `renders active device sessions with masked IP, Revoke controls, and confirmed Sign Out All Devices dialog`
- ✔ `allows confirmed local sign-out offline while disabling remote session and Google disconnect actions`
- ✔ `renders honest session revocation modal copy and displays sessions-duplicate-hint only for duplicate device+IP rows`

</details>

<details>
<summary><b><code>src/components/account/AccountSymposiumSection.test.tsx</code></b> (9 tests)</summary>

- ✔ `renders un-tabbed Active Symposiums, Reader Circle, and conditional Pending Invitations simultaneously`
- ✔ `hides the Invitations card when pendingCount is 0 and renders clean empty states for symposiums and circle`
- ✔ `handles fellow invitation form submission with error and success banners`
- ✔ `allows declining an incoming circle invitation`
- ✔ `renders completed companion symposium cards, opens New Symposium Pact modal, and handles leaving a symposium with confirmation`
- ✔ `supports Reader Circle fellow Symposium launch, fellow removal with confirmation, and all pending invitation actions`
- ✔ `disables live invitation controls and enforces offline parity for uncached symposiums when offline`
- ✔ `renders Pending Invitations card when only outgoing sent invitations exist (0 incoming)`
- ✔ `invites a scholar directly from the Scholar Directory and surfaces error or success feedback`

</details>

<details>
<summary><b><code>src/components/account/AccountTypographySubPanel.test.tsx</code></b> (6 tests)</summary>

- ✔ `renders live editorial specimen preview with active theme, font, size, line height, and brightness`
- ✔ `invokes typeface, font size, line spacing, brightness, reading mode, column width, and spoiler shield callbacks`
- ✔ `renders exit bookmark prompt options and invokes onExitBookmarkReminderChange`
- ✔ `renders Default Page Turn Animation options and interactive Test Flip specimen preview`
- ✔ `renders Default Page Layout control and 2-column specimen preview in spread mode`
- ✔ `clears specimen flip overlay automatically on timer and skips 3D curl under reduced motion`

</details>

<details>
<summary><b><code>src/components/account/AccountWorkspaceSkeleton.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders body skeleton without chrome by default`
- ✔ `wraps skeleton inside outer page chrome when includeChrome is true`

</details>

<details>
<summary><b><code>src/components/account/ConnectedAccountPreferencesSection.test.tsx</code></b> (1 tests)</summary>

- ✔ `connects store state to AccountPreferencesSection and propagates updates and cloud sync`

</details>

<details>
<summary><b><code>src/components/account/ConnectedAccountSecuritySection.test.tsx</code></b> (1 tests)</summary>

- ✔ `wires AccountSecuritySection, exposes imperative refreshSessions handle, and bridges modal open state`

</details>

<details>
<summary><b><code>src/components/account/HighlightBioPickerModal.test.tsx</code></b> (4 tests)</summary>

- ✔ `normalizes whitespace and truncates highlights cleanly at word boundaries`
- ✔ `resolves non-placeholder book titles and authors without falling back to Anonymous`
- ✔ `renders empty state and passively syncs annotations online when local list is empty`
- ✔ `searches highlights via multi-token matching, filters no-match queries, and emits clean selection payload`

</details>

<details>
<summary><b><code>src/components/account/OfflineStorageLimitCard.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders extended MB/GB/Browser Limit presets, usage formatting, and emits selected preset`
- ✔ `preserves legacy 50 MB selection, formats GB usage, shows cover-cache delta, and handles persistence badge/request`
- ✔ `renders an accessible progress bar for numeric limits and shows denial feedback when persist() returns false`

</details>

<details>
<summary><b><code>src/components/account/SeasonalChallengesCard.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders the active seasonal anthology, switches season tabs, and links picks to reader/compendium routes`
- ✔ `shows Seasonal Anthologist badge when 3 matching public-domain volumes are finished`
- ✔ `supports ArrowLeft, ArrowRight, Home, and End roving focus across season tabs`

</details>

<details>
<summary><b><code>src/components/account/symposium/FellowshipInvitationsSubTab.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders incoming and outgoing circle and symposium invitations and invokes action handlers`
- ✔ `links requester/host names cleanly when requester_is_public or host_is_public is true`

</details>

<details>
<summary><b><code>src/components/account/symposium/ReaderCircleSubTab.test.tsx</code></b> (3 tests)</summary>

- ✔ `submits scholar invitation handle and triggers symposium and circle removal callbacks`
- ✔ `links fellow name to /u/[username] strictly when isPublic is true`
- ✔ `renders Share Your Sanctuary Link callout only when owner sanctuary is public with a handle`

</details>

<details>
<summary><b><code>src/components/account/symposium/ScholarDirectorySubTab.test.tsx</code></b> (2 tests)</summary>

- ✔ `stays collapsed by default with zero network calls and expands to show non-bio opted-in scholars`
- ✔ `shows offline message instead of fetching when offline`

</details>

<details>
<summary><b><code>src/components/account/symposium/SymposiumPactsSubTab.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders symposium creation trigger and active reading pacts with leave confirmation`
- ✔ `makes the companion scholar name clickable when fellow_is_public is true`

</details>

<details>
<summary><b><code>src/components/bookshelf/ReadingStatusSelector.test.tsx</code></b> (10 tests)</summary>

- ✔ `renders all three reading status options`
- ✔ `marks current status as checked`
- ✔ `calls onChange with selected status when clicked`
- ✔ `clears status when clicking the active option`
- ✔ `renders clear button when status is active and invokes onChange(null)`
- ✔ `renders clear button immediately following the selected option across all status variants`
- ✔ `applies theme-aware border and background classes to active and inactive buttons without unsupported opacity variants`
- ✔ `opens confirmation modal with bookmark reset notice when marking Finished on a book with an active bookmark`
- ✔ `supports Arrow, Home, and End roving keyboard navigation across reading status radios`
- ✔ `opens bookmark confirmation dialog when moving onto Finished via keyboard on a bookmarked volume`

</details>

<details>
<summary><b><code>src/components/profile/PinnedAccoladesShelf.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders pinned bookplate items and badge count`
- ✔ `renders empty showcase state when no bookplates are pinned and uses solid border-border on header badges`

</details>

<details>
<summary><b><code>src/components/profile/PrivateProfileNotice.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders neutral not-found sanctuary title and classical description without echoing username`
- ✔ `renders distinct catalog and compendium navigation links with no nested buttons`
- ✔ `renders gracefully without username parameter, uses solid border-border on epigraph, and mounts decorative warm sanctuary glow`

</details>

<details>
<summary><b><code>src/components/profile/ProfileShareModal.test.tsx</code></b> (4 tests)</summary>

- ✔ `initializes canvas preview from active app theme and renders bio attribution plus stats toggle`
- ✔ `switches card themes, toggles public stats visibility, and copies canonical profile URL`
- ✔ `hides stats toggle when privacy settings expose zero metric pills and resets theme override on close`
- ✔ `exports PNG blob via shared primitives when copying card image`

</details>

<details>
<summary><b><code>src/components/profile/PublicProfileBookshelvesSection.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders empty state cleanly when scholar has zero public bookshelves`
- ✔ `renders shelf items, offline-unavailable guards, empty shelves, and symposium slots`

</details>

<details>
<summary><b><code>src/components/profile/PublicProfileHeaderCard.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders identity, invite & share actions, error alert, and bio read link`
- ✔ `disables bio reading link when offline and book is not cached`

</details>

<details>
<summary><b><code>src/components/profile/PublicProfileSymposiumsSection.test.tsx</code></b> (2 tests)</summary>

- ✔ `returns null when sharedSymposiums is empty`
- ✔ `renders active, incoming pending, and outgoing pending symposiums with action handlers`

</details>

<details>
<summary><b><code>src/components/profile/PublicProfileTelemetrySection.test.tsx</code></b> (2 tests)</summary>

- ✔ `returns null when habits are missing or both privacy toggles are disabled`
- ✔ `renders reading consistency and annual reading challenge cards according to toggles`

</details>

<details>
<summary><b><code>src/components/profile/PublicProfileView.test.tsx</code></b> (17 tests)</summary>

- ✔ `renders public scholar view with profile info, telemetry, and bookshelves`
- ✔ `renders PrivateProfileNotice when is_public is false`
- ✔ `enforces strict Zero-PII guarantee (no email or sensitive fields)`
- ✔ `respects granular privacy toggles by omitting telemetry and bookshelves`
- ✔ `falls back to username handle when display_name is missing`
- ✔ `falls back to Bookarium Scholar when both display_name and username are missing`
- ✔ `opens the Scholar Share Canvas modal when Share Profile is clicked and copies the canonical profile link`
- ✔ `renders Invite to Reader Circle button for authenticated visitor and dispatches invite`
- ✔ `renders Start Symposium button when visitor is already an accepted Fellow Scholar and closes modal`
- ✔ `renders empty bookshelves message, empty shelf items, and anonymous author fallback`
- ✔ `uses solid border-border across header, telemetry tiles, and bookshelf items without fractional border-border/* or hover:border-primary/40`
- ✔ `enforces offline parity: disables fellowship actions and uncached bookshelf items when offline`
- ✔ `displays Read Book link with offline parity exclusively when bio originates from a highlight`
- ✔ `uses single-DOM responsive header grid so trust pills span cleanly without wrapping mid-date and renders AmbientSanctuaryGlow`
- ✔ `supports incoming circle Accept/Decline, outgoing Cancel with confirmation, and invite error display`
- ✔ `renders In Your Circle badge, Shared Symposiums strip, and per-book shelf Symposium triggers for accepted fellows`
- ✔ `covers incoming/outgoing pending symposium pact accept/decline/cancel confirmations, error alerts, and username-less share fallback`

</details>

<details>
<summary><b><code>src/components/profile/ScholarIdentityLink.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders a clickable sanctuary link strictly when isPublic is true and username is valid`
- ✔ `adds target="_blank" and rel="noopener noreferrer" when openInNewTab is true`
- ✔ `invokes custom onClick handlers when clicked on a public link`
- ✔ `renders non-clickable span text when isPublic is false or omitted`
- ✔ `renders non-clickable span text when username is a placeholder even if isPublic is true`

</details>

<details>
<summary><b><code>src/components/pwa/ServiceWorkerRegister.test.tsx</code></b> (11 tests)</summary>

- ✔ `renders null without throwing`
- ✔ `attempts registration immediately in production when document.readyState is complete and posts CACHE_URLS`
- ✔ `falls back to navigator.serviceWorker.controller when active/waiting/installing are null and handles registration rejection`
- ✔ `lazily warms visited /compendium, /account, and /read/<id> shells once per category per session`
- ✔ `registers on window load event when document.readyState is loading`
- ✔ `does not attempt registration in development mode`
- ✔ `handles install static precache (even with no-store/private HTML shells) + HTML asset discovery and activate stale cache cleanup`
- ✔ `sanitizes CACHE_URLS messages (dropping //, cross-origin, /auth/, /api/, enforcing 100-URL cap, and deduplicating /read/* shell warming)`
- ✔ `rejects opaque/no-store/private responses, evicts non-immutable scripts cleanly, and caps HTML chunk extraction at 40`
- ✔ `enforces cross-origin & /auth/ pass-through, /api/ 503 offline fallback, /read/* offline shell fallback, and _rsc anti-HTML guard`
- ✔ `serves precached .svg, .ico, and /icons/*.png assets with ?v=4 query strings via ignoreSearch fallback without network fetch`

</details>

<details>
<summary><b><code>src/components/share/SocialSharePanel.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders primary share actions, copyable caption, and 8 rel="noopener noreferrer" social intent links`
- ✔ `copies profile link, caption, and PNG card image via clipboard APIs with user feedback`
- ✔ `downloads rendered PNG image and surfaces actionable fallback messages on errors or AbortError`

</details>

<details>
<summary><b><code>src/components/symposium/SymposiumInviteModal.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders quick Reader Circle handle invite when no accepted fellows exist`
- ✔ `dispatches a Literary Symposium pact for an accepted fellow scholar`
- ✔ `renders preselectedFellow, falls back to #1342 when savedBooks is empty, and surfaces error alerts`
- ✔ `clears stale validation and handle inputs when reopened after close`
- ✔ `merges suggestedBooks under a Fellow Public Shelves optgroup and blocks duplicate symposium creation`

</details>

### 🔐 Authentication, Security, Policy & SAST (28 Suites · 264 Tests)

<details>
<summary><b><code>src/components/auth/AuthModal.test.tsx</code></b> (30 tests)</summary>

- ✔ `renders nothing when isAuthModalOpen is false`
- ✔ `renders Sign In view with email and password inputs`
- ✔ `renders Sign Up view with inputs and create button`
- ✔ `requires checking the Terms of Service checkbox on Sign Up and resets it when the modal reopens`
- ✔ `submits valid Sign Up credentials to auth store`
- ✔ `renders email verification screen and navigates to sign in when email confirmation is required`
- ✔ `validates password mismatch on Sign Up`
- ✔ `handles form submission in sign in mode`
- ✔ `renders error alert when error exists`
- ✔ `renders status notice banner when statusMessage exists`
- ✔ `renders resend link when error indicates email not confirmed and executes resend`
- ✔ `submits magic link request on valid email`
- ✔ `renders magic link confirmation screen and navigates back to sign in`
- ✔ `handles Suggest Strong Password generation and visibility toggle`
- ✔ `navigates from sign in view to forgot password view`
- ✔ `submits password reset request and displays check email confirmation`
- ✔ `navigates back to sign in from confirmation screen`
- ✔ `closes modal on Escape key press`
- ✔ `binds dynamic unique useId to dialog header`
- ✔ `traps Tab and Shift+Tab focus within the auth dialog card`
- ✔ `restores focus to previous active element when unmounted`
- ✔ `executes useShallow selector, relies on auth-state listener without duplicate shelf sync, switches views across all 4 modes, and handles resend verification errors`
- ✔ `blocks automated form submissions when the honeypot field is populated`
- ✔ `mounts Cloudflare Turnstile when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured, enforces verification, forwards token, and resets widget`
- ✔ `renders Continue with Google button on sign_in and sign_up views and invokes signInWithOAuth`
- ✔ `keeps Email not confirmed Resend Link visible while awaiting Turnstile re-check and forwards verified token across both resend flows`
- ✔ `bounds dialog height to mobile viewport with a pinned header and scrollable Sign Up body`
- ✔ `resets transient local inputs cleanly when reopened after closing`
- ✔ `wires sign_up htmlFor/id labels, exposes alert role on errors, and clears resendSuccess timer on close`
- ✔ `enforces 8-character password minimum on sign_up while keeping sign_in tolerant of legacy 6-character passwords`

</details>

<details>
<summary><b><code>src/components/auth/AuthPasswordFields.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders Forgot password? in sign_in mode and toggles password visibility`
- ✔ `renders Confirm Password, strength meter, and copied confirmation in sign_up mode`

</details>

<details>
<summary><b><code>src/components/auth/EmailSentView.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders title, email, and message prefix`
- ✔ `renders optional subtitle and resendSuccess message`
- ✔ `triggers onBackToSignIn with custom label`
- ✔ `renders and handles resend button interactions`
- ✔ `mounts Turnstile on resend screens when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set and gates/forwards verification token`

</details>

<details>
<summary><b><code>src/components/auth/GoogleBrandIcon.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders an aria-hidden 4-path Google brand SVG and forwards custom className`

</details>

<details>
<summary><b><code>src/components/auth/TurnstileChallengePanel.test.tsx</code></b> (3 tests)</summary>

- ✔ `returns null when siteKey is empty or blank`
- ✔ `renders auto-submit variant with Cancel button, handles token, reset, and error banner`
- ✔ `renders centered gated prompt without Cancel button when variant is gated`

</details>

<details>
<summary><b><code>src/components/auth/TurnstileWidget.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders nothing when NEXT_PUBLIC_TURNSTILE_SITE_KEY is empty or active is false`
- ✔ `mounts Turnstile, forwards verification/error callbacks, resets via imperative handle, and cleans up on unmount`

</details>

<details>
<summary><b><code>src/lib/auth-credentials-actions.test.ts</code></b> (8 tests)</summary>

- ✔ `signs in and signs up with captcha token forwarding and profile hydration`
- ✔ `dispatches verification resends, OTP magic links, and OAuth link/unlink with anti-lockout guard`
- ✔ `lists active device sessions, handles unavailable RPCs, and checks session validity on signOutOtherDevices`
- ✔ `resets passwords, enforces current-password re-auth, and marks recovery tokens consumed`
- ✔ `normalizes thrown rejections in credential/identity actions and formats GitHub lockout errors`
- ✔ `supports requestPasswordReauthentication, reauthNonce forwarding, and prepareStoreForAuthenticatedUser barriers`
- ✔ `normalizes thrown rejections across signUp, resend, OTP, OAuth, password reset, and requestPasswordReauthentication edge states`
- ✔ `handles moved verifyPasswordRecoverySession, verifyDeletionSession, revokeSession, and requestAccountDeletion actions`

</details>

<details>
<summary><b><code>src/lib/auth-payload-utils.test.ts</code></b> (7 tests)</summary>

- ✔ `sanitizes persisted auth users down to non-sensitive UI metadata`
- ✔ `Batch C (SEC-I3): sanitizes persisted auth profiles by stripping deletion_requested_at and unknown fields`
- ✔ `extracts structured Supabase errors and detects unavailable RPC errors`
- ✔ `distinguishes definitive invalid auth errors from transient reload aborts`
- ✔ `validates usernames against length and character bounds`
- ✔ `sanitizes profile update payloads via explicit 15-column allowlist and enforces account-scoped pending entries`
- ✔ `classifies invalid password credentials errors cleanly`

</details>

<details>
<summary><b><code>src/lib/auth-recovery.test.ts</code></b> (10 tests)</summary>

- ✔ `returns false when authMethods are empty or missing`
- ✔ `rejects password and oauth sessions even when a recent recovery_sent_at exists`
- ✔ `accepts otp AMR entry only when issued after a fresh recovery_sent_at within TTL`
- ✔ `supports explicit recovery string and object AMR entries within TTL`
- ✔ `rejects malformed entries and already-consumed recovery_sent_at markers`
- ✔ `authorizes fresh otp and magiclink amr entries within DELETION_REAUTH_TTL_SECONDS`
- ✔ `rejects expired otp, ambient password/oauth, string-only, or future-dated entries`
- ✔ `marks, reads across tabs via localStorage with 2h TTL, and selectively clears consumed recovery timestamps per user`
- ✔ `handles corrupted localStorage payloads and storage errors gracefully`
- ✔ `migrates legacy string storage entries, prunes malformed entries, and handles clear/storage fallback errors`

</details>

<details>
<summary><b><code>src/lib/copyright-engine.test.ts</code></b> (39 tests)</summary>

- ✔ `normalizes valid 2-letter codes to uppercase`
- ✔ `defaults null, undefined, or empty values to US`
- ✔ `identifies US jurisdictions`
- ✔ `identifies Life + 100 jurisdictions`
- ✔ `identifies Life + 80 jurisdictions`
- ✔ `enforces extended Life+75/80 and Life+95/100 terms across newly mapped countries`
- ✔ `identifies Life + 70 EU and non-EU jurisdictions`
- ✔ `defaults unknown or unmapped international countries to Life + 70`
- ✔ `evaluates Agatha Christie (d. 1976): Allowed in US, Blocked in GB/EU and MX`
- ✔ `evaluates Ernest Hemingway (d. 1961): Allowed in US, Blocked in GB/CA/AU and MX`
- ✔ `evaluates F. Scott Fitzgerald (d. 1940): Allowed in US and GB, but Blocked in Mexico (Life + 100)`
- ✔ `evaluates Arthur Conan Doyle (d. 1930): Allowed in US and GB, but Blocked in Mexico (Life + 100)`
- ✔ `evaluates Jane Austen (d. 1817): Allowed globally`
- ✔ `withholds work if any co-author died within the regional copyright period`
- ✔ `withholds ancient work if modern translator died within regional term`
- ✔ `allows ancient work if translator died long ago`
- ✔ `blocks author born in 1890 with null death year in Life + 70`
- ✔ `clears author born in 1840 with null death year in Life + 70`
- ✔ `withholds book outside US if both birth and death years are null (fail-closed)`
- ✔ `handles null or undefined book gracefully`
- ✔ `blocks book in US if copyright === true`
- ✔ `evaluates canonical Book interface with string authors and authorDetails`
- ✔ `withholds book if authors array is completely empty outside US`
- ✔ `formats human-readable descriptions for all jurisdiction rules`
- ✔ `coerces string birth and death years correctly`
- ✔ `extracts embedded birth and death years from author name string when fields are null`
- ✔ `ignores secondary illustrators and visual contributors with unlisted dates`
- ✔ `defines calibrated baseline counts for all jurisdiction rules`
- ✔ `resolves valid country codes to full English names`
- ✔ `gracefully handles unmapped or normalized codes`
- ✔ `generates concise badge labels with authentic country names`
- ✔ `partitions all books into downloadable in US jurisdiction`
- ✔ `partitions books accurately in Life + 70 jurisdiction (e.g. GB / RO)`
- ✔ `handles empty collection gracefully`
- ✔ `parses standard 4-digit year ranges, BCE negative ranges, and single-bound death/birth dates`
- ✔ `maps Berne and national jurisdiction rules to canonical post-mortem terms`
- ✔ `constructs canonical LegalRestrictionError with HTTP 451 metadata`
- ✔ `resolves regional conglomerate membership accurately across EU, US territories, exceptions, and default countries`
- ✔ `builds sorted passport region groups directly from authoritative sets`

</details>

<details>
<summary><b><code>src/lib/csp.test.ts</code></b> (6 tests)</summary>

- ✔ `generates distinct 128-bit Base64 cryptographic nonces`
- ✔ `gates document CSP nonces strictly to HTML routes while skipping API, asset, prefetch, and RSC requests`
- ✔ `builds strict production CSP with per-request nonce, strict-dynamic, pre-paint theme hash, worker-src, and zero unsafe-inline/eval in script-src`
- ✔ `cryptographically matches PUBLIC_PREPAINT_THEME_SCRIPT_HASH in both buildContentSecurityPolicy and next.config.ts`
- ✔ `gates unsafe-eval and loopback connect-src strictly to development and ignores malformed nonces`
- ✔ `pins Supabase connect-src to the configured project origin and safely serializes JSON-LD payloads`

</details>

<details>
<summary><b><code>src/lib/password.test.ts</code></b> (8 tests)</summary>

- ✔ `generates a password of default length 16`
- ✔ `generates a password of custom length`
- ✔ `produces distinct passwords on successive calls (entropy check)`
- ✔ `handles empty or null string`
- ✔ `handles passwords shorter than 8 characters as Too short`
- ✔ `rates standard 8-character passwords as Weak`
- ✔ `rates mixed-case alphanumeric 8+-character passwords as Moderate`
- ✔ `rates long complex passwords with symbols as Strong`

</details>

<details>
<summary><b><code>src/lib/rate-limiter.test.ts</code></b> (11 tests)</summary>

- ✔ `allows requests within the configured max limit`
- ✔ `blocks requests exceeding the max limit within the sliding window`
- ✔ `isolates rate limits between different clients`
- ✔ `resets sliding window after the windowMs expires`
- ✔ `cleans up stale records during periodic garbage collection and preserves active ones`
- ✔ `allows manual reset of all records`
- ✔ `supports default options in constructor and global exports`
- ✔ `evicts the oldest tracked key when maxKeys capacity is exceeded`
- ✔ `throttles capacity-triggered stale scans to O(1) eviction within 10s intervals and sweeps after 10s`
- ✔ `retains recently active throttled keys at the MRU tail ahead of idle keys under maxKeys pressure`
- ✔ `exports mode-scoped global singletons with calibrated thresholds`

</details>

<details>
<summary><b><code>src/lib/redirect-sanitizer.test.ts</code></b> (15 tests)</summary>

- ✔ `returns default root slash for null, undefined, or empty path`
- ✔ `allows safe absolute paths starting with a single slash`
- ✔ `blocks open redirect protocol-relative double slashes, backslashes, and WHATWG control characters`
- ✔ `preserves localhost and 127.0.0.1 origins for local development`
- ✔ `normalizes Vercel preview deployment origins to the canonical production site URL`
- ✔ `returns canonical fallback when currentOrigin is undefined or malformed`
- ✔ `rejects loopback currentOrigin on Vercel or configured production builds while allowing local unconfigured probes`
- ✔ `builds a sanitized redirect URL using the canonical origin`
- ✔ `sanitizes unsafe redirect paths back to root on canonical origin`
- ✔ `dynamically preserves production https origins and localhost origins`
- ✔ `normalizes ephemeral Vercel preview URLs and rejects untrusted protocols`
- ✔ `builds a valid book share URL and falls back to root on invalid book IDs`
- ✔ `identifies /account paths containing recovery=true while rejecting non-account or external paths`
- ✔ `strips recovery query param while preserving remaining query parameters and hash fragments`
- ✔ `identifies /auth/confirm-deletion while rejecting unrelated or external paths`

</details>

<details>
<summary><b><code>src/proxy.test.ts</code></b> (18 tests)</summary>

- ✔ `calls updateSession with the incoming request`
- ✔ `gracefully falls back to NextResponse.next when updateSession throws`
- ✔ `exports valid matcher config excluding stateless CDN covers, OG cards, content streams, public ISR hubs, and public JSON APIs`
- ✔ `rejects DISALLOWED_SCRAPER_BOT_USER_AGENTS early with non-cacheable 403 ahead of SSR and avoids redundant geo Set-Cookie on unchanged/bot requests`
- ✔ `detects country from x-vercel-ip-country and stamps cookie and header`
- ✔ `respects development query parameter override ?country=DE`
- ✔ `falls back to existing cookie when no IP headers are present in production`
- ✔ `infers country from system timezone in development when no override or edge header exists`
- ✔ `defaults to US when no geo signals exist in production`
- ✔ `skips updateSession and Set-Cookie on /api/books* and /api/profiles* routes to preserve Vercel Edge CDN s-maxage caching`
- ✔ `forwards valid ?s= share token into x-bookarium-share-token header and ignores malformed tokens`
- ✔ `skips updateSession for auth callback routes, service worker precache, and background link prefetches`
- ✔ `skips updateSession on all client RSC navigations while preserving checks on document requests`
- ✔ `blocks direct browser deeplinks and cross-site subresource hotlinks on /api/books/content without breaking app assets, OG cards, or crawlers`
- ✔ `fast-rejects CMS/PHP/.env/.git scanner probes with cacheable 404 ahead of updateSession even with forged auth cookies`
- ✔ `scrubs untrusted client-supplied x-nonce, x-bookarium-share-token, and x-bookarium-country headers`
- ✔ `attaches per-request CSP nonces on SW precache HTML requests and skips nonces on API, prefetch, and RSC requests`
- ✔ `negotiates scoped Accept: text/markdown on GET/HEAD / and unknown 404s without bypassing security or RSC/known routes`

</details>

<details>
<summary><b><code>scripts/eslint-rules/bookarium-security.test.ts</code></b> (33 tests)</summary>

- ✔ `flags unencrypted http:// URLs and direct untrusted searchParams in fetch()`
- ✔ `permits HTTPS and relative internal API fetch() calls`
- ✔ `flags unencrypted http:// in Node https.get/http.get inside scripts/ while permitting loopback dev probing`
- ✔ `flags unvalidated NextResponse.redirect() calls using raw searchParams or request.url`
- ✔ `permits NextResponse.redirect() when path and origin are sanitized via redirect-sanitizer`
- ✔ `flags server-only module imports and secret process.env access in client components`
- ✔ `permits NEXT_PUBLIC_* and NODE_ENV in client-reachable modules`
- ✔ `flags eval(), new Function(), string setTimeout(), shell execSync() in src/, and catastrophic backtracking ReDoS regex literals or static new RegExp() patterns`
- ✔ `permits function-reference setTimeout(), setInterval(), RegExp.prototype.exec(), and dynamic template new RegExp()`
- ✔ `flags { shell: true } in scripts/ spawn/execFile calls while permitting shell: false array args`
- ✔ `flags dangerouslySetInnerHTML, .innerHTML, document.write, insertAdjacentHTML, JSX javascript: href, Reverse Tabnabbing target="_blank", and wildcard postMessage("*")`
- ✔ `permits <a target="_blank" rel="noopener noreferrer"> and explicit origin postMessage`
- ✔ `flags dynamic JSX href/src expressions with concatenated, conditional, logical, template, TS-cast, or split-constant dangerous URI schemes`
- ✔ `flags imperative setAttribute("srcdoc"|"href"|"src") XSS sinks and window.open(..., "_blank") missing noopener`
- ✔ `flags CWE-116 chained double-unescaping and double-escaping while allowing single-pass map replacements`
- ✔ `tracks taint from searchParams, headers, cookies, and request.json() to fetch, redirect, DB writes, shell, fs, external URLs, PostgREST .or(), and new RegExp()`
- ✔ `clears taint when values pass through isAllowedR2EndpointUrl() and other registered sanitizers`
- ✔ `tracks module-level process.argv CLI taint into shell and HTTP sinks while exempting sanitized CLI URLs and config file paths`
- ✔ `enforces sink-scoped sanitization and catches cross-sink sanitizer misuse`
- ✔ `tracks client useSearchParams() and document.referrer taint into router.push()/replace() while allowing static path prefixes, ROUTES builders, and sanitized paths`
- ✔ `flags NEXT_PUBLIC_ secret naming, service role usage in API routes, process.env serialization, missing RateLimiter, missing API security headers, and unsafe response cookie writes`
- ✔ `passes compliant public API route handlers that invoke RateLimiter.check(), apply buildApiSecurityHeaders(), and set sameSite + secure cookies`
- ✔ `flags arrow-function export const GET/POST API route handlers missing RateLimiter or buildApiSecurityHeaders while permitting compliant arrow handlers`
- ✔ `flags describe.only, it.only, expect(true).toBe(true), and zero-assertion test blocks in test files`
- ✔ `flags copyright=true query strings, URLSearchParams.set("copyright", "true"), direct fetch() to www.gutenberg.org, runtime PG mirror fetch() in src/, bare-hostname .includes("aleph.gutenberg.org"), and incomplete regex escaping .replace(/\./g, "\\.")`
- ✔ `permits copyright=false, single-column download_count ordering, and PK-bounded quote queries while blocking mirror fetch() in both src/ and scripts/`
- ✔ `permits registered R2 URL allowlist guard isAllowedR2EndpointUrl across CLI scripts`
- ✔ `flags 78k-row index violations (Rule 10): chaining .order("id") onto .order("download_count") or combining .neq("quotes") with .order("download_count") without .in("id")`
- ✔ `flags external gutendex.com runtime URLs in production code while permitting DTO types and test fixtures (ADR-080)`
- ✔ `restores positive if-guard sanitization on block exit and rejects unanchored regex .match() sanitizers`
- ✔ `flags execSync, shell interpreter spawning, unsafe rsync -rltz, ReDoS newline regexes, unvalidated .or() templates, and secure:false cookies`
- ✔ `closes Track C evasion paths across taint reassignment, compound ops, De Morgan guards, expanded sinks, and per-handler exports`
- ✔ `verifies zero AST, parse, or taint violations across src/, scripts/, public/sw.js, and root JS/TS config files`

</details>

<details>
<summary><b><code>scripts/eslint-rules/boundary-policy-and-test-rules.test.ts</code></b> (4 tests)</summary>

- ✔ `exports all four rules with valid ESLint meta descriptors`
- ✔ `blocks server-only fs imports in client components`
- ✔ `blocks NEXT_PUBLIC_ secret env vars and focused tests`
- ✔ `blocks runtime Project Gutenberg fetches outside the official catalog feed script`

</details>

<details>
<summary><b><code>scripts/eslint-rules/dom-exec-and-taint-rules.test.ts</code></b> (4 tests)</summary>

- ✔ `exports all three rules with valid ESLint meta descriptors`
- ✔ `flags eval() and allows harmless code under no-dangerous-execution`
- ✔ `flags innerHTML assignment under no-unsafe-dom-injection`
- ✔ `flags tainted fetch URL from searchParams and allows sanitized numeric ID`

</details>

<details>
<summary><b><code>scripts/eslint-rules/network-and-redirect-rules.test.ts</code></b> (3 tests)</summary>

- ✔ `exports both rules with valid ESLint meta descriptors`
- ✔ `flags insecure http:// fetch URLs and allows https:// URLs`
- ✔ `flags unvalidated NextResponse.redirect targets and allows sanitizeRedirectPath`

</details>

<details>
<summary><b><code>scripts/eslint-rules/security-taint-helpers.test.ts</code></b> (7 tests)</summary>

- ✔ `registers parsePositiveBookId and parseBookAssetFileId as universal sanitizers alongside numeric parsers`
- ✔ `detects direct request and CLI taint sources accurately`
- ✔ `recognizes global objects, fetch references, and Location header expressions`
- ✔ `tracks sink-scoped sanitization and intra-procedural taint propagation`
- ✔ `classifies filenames, client directives, and early-return validator guards`
- ✔ `enforces polarity-sound De Morgan decomposition in extractUrlValidatorGuardedVars`
- ✔ `supports expanded taint sources, recursive patterns, global/alias isFetchCall, and narrow local-dev-url sink tags`

</details>

<details>
<summary><b><code>scripts/lib/sast/ast-utils.test.ts</code></b> (2 tests)</summary>

- ✔ `parses modules, unwraps TS assertions, and extracts call/string metadata`
- ✔ `detects matching subnodes and collects identifier names`

</details>

<details>
<summary><b><code>scripts/lib/sast/doc-and-legal-parity.test.ts</code></b> (1 tests)</summary>

- ✔ `flags missing SECURITY.md symbols and legal disclosure mismatches`

</details>

<details>
<summary><b><code>scripts/lib/sast/headers-csp-and-sw.test.ts</code></b> (2 tests)</summary>

- ✔ `exposes all 7 required OWASP headers and rejects unsafe CSP / SW patterns`
- ✔ `validates live HTTP security probe snapshots and handles missing manifest cleanly`

</details>

<details>
<summary><b><code>scripts/lib/sast/runtime-boundaries.test.ts</code></b> (1 tests)</summary>

- ✔ `detects unsafe env, API route, redirect, public-domain, Rule 9, proxy, and R2 patterns`

</details>

<details>
<summary><b><code>scripts/lib/sast/supply-chain-and-workflows.test.ts</code></b> (4 tests)</summary>

- ✔ `flags banned lifecycle scripts and copyleft licenses in package/lockfile fixtures`
- ✔ `flags unpinned actions and resolves live workflows directory by default`
- ✔ `CQ-21: rejects commented or sibling-only head_repository guards on workflow_run checkout jobs`
- ✔ `SEC-H2: rejects unguarded or comment-masked secret-bearing workflow_dispatch jobs lacking refs/heads/master if:`

</details>

<details>
<summary><b><code>scripts/lib/sast-validators.test.ts</code></b> (31 tests)</summary>

- ✔ `passes the repository next.config.ts without header or CSP violations`
- ✔ `flags SAMEORIGIN clickjacking regression, ungated unsafe-eval, production script-src unsafe-inline, missing worker-src/object-src, missing (!isDev) HSTS guard, and syntax errors`
- ✔ `accepts valid compiled production routes-manifest headers and flags tampered manifests`
- ✔ `passes all repository .github/workflows/*.yml files cleanly`
- ✔ `catches missing permissions, pull_request_target write escalation, mutable @v4 uses:, and shell context injections`
- ✔ `rejects zero-checkout workflows calling context-dependent gh CLI commands without GH_REPO or --repo`
- ✔ `detects per-job zero-checkout gh gaps, bare always(), catalog-sync master/checksum regressions, release verify write-job scopes, and missing dependabot cooldown`
- ✔ `accepts live repository .github/workflows/release.yml with workflow_run env bindings and job isolation`
- ✔ `Batch B (SEC-9): flags workflow_run head_sha checkouts lacking head_repository.full_name == github.repository`
- ✔ `Batch A (SEC-H2): flags workflow_dispatch jobs referencing privileged secrets without refs/heads/master if:`
- ✔ `validates real repo package.json / package-lock.json and rejects tampered lockfiles or lifecycle hooks`
- ✔ `passes live public/sw.js and flags missing cross-origin, CACHE_URLS, auth, eval, or comment-spoofed guards`
- ✔ `passes live repository config/client files and detects bracket, destructured, aliased, and client privilege leaks`
- ✔ `passes all live src/app/api route handlers and catches missing limiter, tainted fetch, and manual-redirect omissions`
- ✔ `passes live auth callback route and detects external HTTP redirects and unsanitized searchParams redirects`
- ✔ `passes live useBooks.ts and refactored parameter names while rejecting commented or missing filters`
- ✔ `passes live useAuthStore.ts parity against schema tables and local stores, and rejects missing or comment-only wipes`
- ✔ `passes valid production headers, 400 SSRF rejections, and origin-locked redirects while rejecting regressions`
- ✔ `passes when SECURITY.md compiled markers cover all live ESLint rules, SAST exports, DB table count, and feed integrity tokens`
- ✔ `flags missing markers, newly added undocumented ESLint rules or SAST exports, table-count drift, and missing feed integrity tokens`
- ✔ `passes against live privacy/page.tsx, copyright/page.tsx, and AccountDeleteModal.tsx specs`
- ✔ `detects SW/cache/cookie/CDN TTL drift, bare 300 duration false-positives, missing offlineStorageLimitMb, and missing AccountDeleteModal warnings`
- ✔ `strips JSX, single-line, and block/JSDoc comments before scanning legal disclosures`
- ✔ `passes against live proxy, country-resolver, api-utils, auth callback, route guards, and supabase client modules`
- ✔ `flags missing CSP header scrub, un-excluded stateless routes, missing guardContentAssetRequest, un-gated proxy/IP headers, missing callback no-store, or missing secure cookie binding`
- ✔ `passes live src/lib/csp.ts and rejects missing nonce bypasses, unsafe-inline scripts, ungated eval, or raw JSON-LD`
- ✔ `passes live src/lib/r2-client.ts and rejects missing redirect:manual, globalThis.fetch bypasses, PG host fallbacks, or missing caps`
- ✔ `enforces control-flow dominance, globalThis.fetch, and HOF/specifier handlers in validateApiRoutesSecurityAst`
- ✔ `rejects expanded GitHub workflow untrusted context spans, comment-masked scalar blocks, write-all, and top-level write scopes`
- ✔ `enforces banned dependencies hook, non-bundled lockfile SRI, and rejects hardcoded falsy secure attributes`
- ✔ `validates comment-stripped SQL parser (RLS comments, CREATE FUNCTION variants, $fn$, trailing attributes, omitted FOR, shared service_role) and .husky/pre-commit hooks`

</details>

<details>
<summary><b><code>scripts/lib/verify/pass05-secret-scanner.test.ts</code></b> (4 tests)</summary>

- ✔ `detects all 17 secret patterns using dynamically constructed synthetic tokens`
- ✔ `flags service_role JWTs, Trojan Source BiDi chars, and zero-width/mid-file BOM in code files`
- ✔ `validates .gitignore, tracked .env files, forbidden artifacts, root TS files, .env.example, and AST env parity`
- ✔ `detects direct and 2-hop transitive client-to-server AST dependency leaks`

</details>

<details>
<summary><b><code>scripts/lib/verify/sql-security-validator.test.ts</code></b> (3 tests)</summary>

- ✔ `strips SQL comments safely and preserves dollar-quoted bodies`
- ✔ `extracts SQL functions and flags missing RLS / search_path / REVOKE EXECUTE`
- ✔ `validates live supabase/schema.sql Batch D unaccent, rate-limit, decline cooldown, and privacy guards`

</details>

### ⚡ Zustand State Stores & Sync Engines (25 Suites · 434 Tests)

<details>
<summary><b><code>src/lib/annotation-cloud-sync.test.ts</code></b> (11 tests)</summary>

- ✔ `retains real scholar handles over placeholder handles in setOrUpdateFellowMapEntry and buildFellowScholarsMap`
- ✔ `maps database rows to FellowAnnotation and converts Annotation to db row payload`
- ✔ `dispatches DELETE_ANNOTATION and UPSERT_ANNOTATION with exact Supabase table, column, and conflict arguments`
- ✔ `resolves missing and placeholder fellow scholar profiles via Supabase while skipping currentUserId and known handles`
- ✔ `builds fellow scholars map from circles and symposiums, skips Supabase when all IDs resolve locally, and handles syncAnnotationMutation success and outbox fallback`
- ✔ `generates valid RFC 4122 v4 UUID with native crypto.randomUUID`
- ✔ `generates valid RFC 4122 v4 UUID when crypto.randomUUID is unavailable using getRandomValues`
- ✔ `generates valid RFC 4122 v4 UUID when global crypto is completely unavailable`
- ✔ `defers lastAnnotationSyncAt on guest upload failure without outbox queuing and queues UPSERT_ANNOTATION when available`
- ✔ `handles unknown outbox actions, dirty marking while in flight, delete error fallback, and cloud fetch error propagation`
- ✔ `Batch B (F-03.2 & F-08.2): drops stale offline UPSERT_ANNOTATION before flush and chains id ASC tie-breaker`

</details>

<details>
<summary><b><code>src/lib/auth-profile-sync.test.ts</code></b> (8 tests)</summary>

- ✔ `hydrates profile via get_own_profile RPC and falls back to explicit select on RPC miss`
- ✔ `flushes matching pending profile updates on fetchProfile and drops cross-user entries`
- ✔ `short-circuits flushPendingProfileUpdates when clean or offline and flushes write-only when dirty`
- ✔ `validates username edits, queues offline patches cleanly, and refreshes fellowship/marginalia on name changes`
- ✔ `honors minSyncIntervalMs cooldown in syncWithCloud unless pendingProfileUpdates exist`
- ✔ `clears public profile cache and triggers same-origin revalidation on public mutations, and queues transient preferences-only errors`
- ✔ `Batch B (F-03.2): drops stale pending preferences patch before flushing when remote preferences are newer`
- ✔ `handles offline/missing-user guards, RPC thrown fallback, and handle-change fellowship skip cleanly`

</details>

<details>
<summary><b><code>src/lib/bookshelf-cloud-sync.test.ts</code></b> (25 tests)</summary>

- ✔ `applies deterministic item ordering when order method is single-level or chainable`
- ✔ `flushes outbox actions and retains only actions that fail`
- ✔ `discards stale cross-account outbox actions whose payload.user_id does not match the active userId without calling Supabase`
- ✔ `resets syncing state when flushing the outbox rejects`
- ✔ `executes custom shelf creation, rename, privacy toggle, move, migration, and deletion`
- ✔ `dispatches all 6 outbox action types and handles empty outbox`
- ✔ `synchronizes shelves, tombstones, favorites, and LWW curation in executeBookshelfCloudSync`
- ✔ `covers shelf deletion reassignment to defaultShelf, moveBookToShelf existing item & error fallback, and validation guards`
- ✔ `dispatches MOVE_BOOK and UPDATE_SHELF outbox actions and handles offline / error outbox queuing`
- ✔ `handles subsequent cloud sync (authoritative mode), __downloaded__ active shelf preservation, and query error branches`
- ✔ `preserves rich local metadata in mergeCloudBookWithLocal, deduplicates multi-shelf books, and coalesces concurrent syncs`
- ✔ `enforces minSyncIntervalMs cooldown on passive syncs and flushes mid-flight dirty outbox mutations cleanly`
- ✔ `exits offline cloud sync cleanly, skips flush/sync when session verification fails, and deletes orphaned shelf items when no default shelf remains`
- ✔ `batch-hydrates cold-device lean bookshelf_items and user_favorites from public.books and falls back gracefully for withdrawn IDs`
- ✔ `never lets placeholder Volume #<id> cloud stubs clobber authentic local titles and self-heals corrupted local titles on sync`
- ✔ `reconciles initial guest bookshelf_items upload in a single .upsert().select() roundtrip without a duplicate SELECT`
- ✔ `skips lastFavoritesSyncAt and bookshelfSyncController.markSynced when guest curation or favorites upserts fail`
- ✔ `enrichNonRegressiveCatalogBook short-circuits when unchanged and preserves authentic local metadata`
- ✔ `preserves unsynced bookshelf state when upsertBookshelfItemsAndReconcile fails via select error, non-select fallback, or thrown exception`
- ✔ `Batch B (F-03.1): preserves newer remote re-saves over stale tombstones and prunes confirmed tombstones`
- ✔ `Batch B (F-03.2 & F-03.3): drops stale offline UPSERT_CURATION before flush and prunes cleared remote curations`
- ✔ `Batch B (F-08.1): chunks >500 bookshelf item upserts cleanly`
- ✔ `handles tombstone timestamp comparisons, cold-device book hydration, and un-synced curation upload errors`
- ✔ `hits exact 0-hit delete-error retention, mixed pre-fetch outbox pruning, and recentBooks local fallback`
- ✔ `covers non-array upsert.select(), non-select upsert errors, safeSelectByUser throw/non-array, outbox DELETE_BOOK/DELETE_CURATION pruning, and guest favorites upload failure`

</details>

<details>
<summary><b><code>src/lib/bookshelf-outbox.test.ts</code></b> (4 tests)</summary>

- ✔ `strips retired bibliographic columns from INSERT_BOOK and UPSERT_FAVORITE actions`
- ✔ `dispatches all outbox mutation types and retains only failed items`
- ✔ `aborts flush when active cloud session verification fails and exposes cooldown helpers`
- ✔ `scopes DELETE_BOOK by optional user_id, supports single-field UPDATE_SHELF updates, and ignores unknown action types`

</details>

<details>
<summary><b><code>src/lib/bookshelf-shelf-crud.test.ts</code></b> (9 tests)</summary>

- ✔ `blocks reserved General name and creates new custom shelves`
- ✔ `updates shelf title & privacy online and queues UPDATE_SHELF when offline`
- ✔ `reassigns items to default shelf on custom shelf delete and moves books cleanly`
- ✔ `migrates local guest books and favorites via relational upserts`
- ✔ `handles executeSyncCurationMutation upsert, null-delete, and offline outbox fallback`
- ✔ `removes overlapping defaultShelf items before reassignment and aborts shelf deletion on error`
- ✔ `does not set lastFavoritesSyncAt if migration favorites upsert fails, and falls back on 0-row move updates`
- ✔ `Batch B (F-08.1): paginates >1000 rows in executeDeleteCloudBookshelf and chunks overlapping deletes & guest migrations by 500`
- ✔ `handles guard returns, delete fallback without defaultShelf, per-row overlap delete, update error, and curation delete catch`

</details>

<details>
<summary><b><code>src/lib/fellow-marginalia-sync.test.ts</code></b> (8 tests)</summary>

- ✔ `protects authentic handles over placeholders and builds combined scholar maps`
- ✔ `resolves missing fellow profiles via get_fellow_profiles RPC and updates stale placeholders`
- ✔ `enriches, prunes by fellow or symposium, and reconciles fellow marginalia against symposiums`
- ✔ `fetches global and per-book fellow annotations with minSyncIntervalMs cooldown checks`
- ✔ `preserves bookMetaMap metadata and coalesces overlapping executeFetchFellowAnnotationsForBook calls`
- ✔ `buildFellowMarginaliaScope dedupes active/completed symposiums and short-circuits empty scopes with 0 queries`
- ✔ `Batch B (F-08.2 & F-08.3): chains id ASC tie-breaker and flags isFellowMarginaliaTruncated at 5000 rows`
- ✔ `handles unauthenticated/empty scope cleanup, fetch errors, stale profile is_public updates, and scoped in() filters`

</details>

<details>
<summary><b><code>src/lib/fellowship-cloud-sync.test.ts</code></b> (11 tests)</summary>

- ✔ `evaluates placeholder usernames and formats fellow scholar labels`
- ✔ `prefers authoritative live profile handles and falls back cleanly when offline or placeholder`
- ✔ `hydrates lean normalized reader_circles and symposium_sessions rows from profiles and offline fallbacks`
- ✔ `fetches scholar profile maps via get_fellow_profiles RPC and resolves self scholar identity from Supabase`
- ✔ `hasReadableSymposiums mirrors active/completed RLS visibility across users and optional bookId`
- ✔ `skips symposium progress DB updates and retains pendingSymposiumProgress when verifyActiveCloudSession fails`
- ✔ `aborts DB writes and catch-block state mutations if active user changes mid-flight during executeFlushPendingSymposiumProgress`
- ✔ `caches resolved non-placeholder fellow profiles for 15m and supports bypassCache`
- ✔ `Batch B (F-08.3): chunks get_fellow_profiles RPC calls at 200 UUIDs per batch and paginates reader_circles/symposium_sessions`
- ✔ `Batch D (F-09.3): merges server-promoted completed status and companion progress returned by update().select().maybeSingle()`
- ✔ `handles executeSyncSymposiumProgress immediate flush, offline queueing, no-op redundant ticks, and debounce timer firing`

</details>

<details>
<summary><b><code>src/lib/preferences-cross-tab.test.ts</code></b> (3 tests)</summary>

- ✔ `rehydrates theme, updates DOM + reader store without rewriting cookies, and never schedules cloud sync`
- ✔ `rehydrates preferences, reader, and annotations stores for matching localStorage keys`
- ✔ `ignores unrelated keys and non-localStorage storage areas, and rehydrates all on key=null`

</details>

<details>
<summary><b><code>src/lib/preferences-sync.test.ts</code></b> (13 tests)</summary>

- ✔ `returns FACTORY_PREFERENCES clone when input is null, undefined, or non-object`
- ✔ `clamps out-of-range numeric values and falls back on invalid enum strings`
- ✔ `compares full snapshots and reader appearance subsets accurately`
- ✔ `applies snapshot across all 4 stores, saves custom defaults, reverts to custom defaults, and resets to factory`
- ✔ `schedules debounced cloud sync and pushes preferences payload to updateProfile`
- ✔ `hydrates local stores from structured cloud profile.preferences when remote is newer`
- ✔ `pushes newer local preferences to cloud when local preferencesUpdatedAt is newer than remote`
- ✔ `supports non-writing fallback reads on pre-migration legacy profile payloads and emits preferences-only updates`
- ✔ `self-heals divergent useThemeStore vs useReaderStore theme and preserves local dark/sepia over empty cloud preferences on refresh`
- ✔ `reconciles newer cloud customDefaults and non-theme preferences even when self-healing globalTheme !== readerTheme drift`
- ✔ `flushPendingPreferencesCloudSync short-circuits when clean or offline and flushes scheduled updates immediately`
- ✔ `applies legacy cloud fields without clobbering healed theme drift and schedules only one consolidated upload`
- ✔ `Batch B (F-03.3): reconciles customDefaultsUpdatedAt independently from active updatedAt`

</details>

<details>
<summary><b><code>src/lib/reader-cloud-sync.test.ts</code></b> (8 tests)</summary>

- ✔ `identifies ghost reading positions and ghost cloud rows`
- ✔ `decodes remote reading positions and preserves local lifespans when remote lacks them`
- ✔ `extracts position metadata cleanly and hydrates lean cloud rows from public.books or local fallbacks`
- ✔ `resolves cached book metadata in memory via registered local pool or FEATURED_HERO_BOOKS while rejecting placeholders`
- ✔ `distinguishes >1 meaningful resume coordinates from >=3 page/bookmark engaged sessions`
- ✔ `preserves mid-flight newer dirty IDs, retries bookmark_text schema errors, and clears ghost positions`
- ✔ `Batch B (F-08.2): chains book_id ASC tie-breaker and skips local-only pruning when capped at 5000 rows`
- ✔ `covers executeFlushPendingPositions, executeClearCloudReadingPosition, and executeClearAllCloudVolumes offline/error/empty guards`

</details>

<details>
<summary><b><code>src/lib/supabase/client.test.ts</code></b> (5 tests)</summary>

- ✔ `returns placeholder URL when input is undefined, empty, or only slashes`
- ✔ `strips trailing /rest/v1 suffixes and trailing slashes`
- ✔ `initializes createBrowserClient with sanitized URL and anon key fallback`
- ✔ `strips CR/LF/tab and non-ASCII characters, clamps to 512 chars, and rejects blanks or non-strings`
- ✔ `rejects unset or placeholder credentials and accepts real URL + anon key pairs`

</details>

<details>
<summary><b><code>src/lib/supabase/middleware.test.ts</code></b> (8 tests)</summary>

- ✔ `bypasses Supabase client creation when environment variables are missing`
- ✔ `short-circuits createServerClient when local session cookie expires_at or JWT exp is fresh beyond margin`
- ✔ `propagates request and response cookies and refreshes auth user session`
- ✔ `bypasses Supabase client creation for anonymous requests or PKCE code-verifier-only cookies`
- ✔ `suppresses auth.getSession rejections without failing route navigation`
- ✔ `forwards sanitized User-Agent headers and does NOT stamp bookarium-client-ip-sync on rotated SSR auth cookies`
- ✔ `fails safe to null on malformed URI encoding, invalid base64 JSON, malformed JWTs, and missing .0 chunks`
- ✔ `sets secure=true on rotated response cookies when options.secure or HTTPS request requires it`

</details>

<details>
<summary><b><code>src/lib/supabase/server.test.ts</code></b> (4 tests)</summary>

- ✔ `wires Next.js cookieStore getAll and setAll into createServerClient`
- ✔ `gracefully ignores cookieStore.set errors when called from a Server Component`
- ✔ `forwards sanitized User-Agent headers when server client options specify userAgent`
- ✔ `resolves protocol-aware secure cookie defaults across x-forwarded-proto, loopback hosts, production env, and rejected headers()`

</details>

<details>
<summary><b><code>src/lib/sync-primitives.test.ts</code></b> (8 tests)</summary>

- ✔ `coalesces overlapping calls per userId with identical promise identity and runs one trailing pass when marked dirty`
- ✔ `enforces passive cooldowns, bypasses cooldown when pending work exists, and schedules dirty rerun on mid-flight mutations`
- ✔ `flushes typed outbox with in-flight deduplication, drops cross-account items, and retains failed mutations`
- ✔ `aborts outbox flush cleanly when session verification fails`
- ✔ `bounds continuous dirty reruns with MAX_DIRTY_RERUNS in coalesceInFlightByUser`
- ✔ `evicts permanent SQLSTATE 22*/23* poison-pill outbox entries while retaining transient failures`
- ✔ `invokes onDirtyCapped and resets user cooldown when maxDirtyRetries is exhausted`
- ✔ `fetchPaginatedUserRows handles multi-page accumulation, maxRows cap, unmocked nulls, non-range mocks, non-arrays, and errors`

</details>

<details>
<summary><b><code>src/lib/sync-utils.test.ts</code></b> (8 tests)</summary>

- ✔ `triggers syncWithCloud concurrently on Auth, Bookshelf, Annotation, Reader, Habits, and Accolades stores, plus Fellowship hydration`
- ✔ `safely exits without calling stores if userId is empty`
- ✔ `gracefully settles and does not throw if one store encounters a network rejection`
- ✔ `verifies active cloud session, skips unauthenticated syncs when cookies are cleared, and preserves user on transient wake-up errors`
- ✔ `coalesces overlapping syncAllStoresWithCloud calls per user and allows subsequent sequential runs`
- ✔ `gates post-settlement fetchAllFellowAnnotations strictly on active or completed symposiums`
- ✔ `flushAllPendingWritesBeforeSignOut coordinates all 7 store flushes, respects offline/empty guards, and isolates rejections`
- ✔ `exports PASSIVE_VIEW_SYNC_COOLDOWN_MS (120s) and lets Wave-2 fellow sync proceed after Wave-1 personal sync (F-9)`

</details>

<details>
<summary><b><code>src/stores/useAccoladesStore.test.ts</code></b> (13 tests)</summary>

- ✔ `initializes with clean default state`
- ✔ `evaluates and unlocks accolades when context meets criteria`
- ✔ `dismisses active celebration and shifts next pending celebration`
- ✔ `toggles pinning of unlocked accolades up to MAX_PINNED_ACCOLADES`
- ✔ `rejects pinning locked accolades`
- ✔ `enforces maximum pinned limit of 3 accolades`
- ✔ `retrieves pinned accolade definitions via selector`
- ✔ `syncs with cloud by merging remote accolades and pushing local ones`
- ✔ `covers authenticated evaluateAndUnlock, authenticated togglePin, dismissCelebration empty guard, syncWithCloud errors, and useHydratedAccolades`
- ✔ `queues pendingPinUpdates when togglePin is called offline and flushes them on syncWithCloud`
- ✔ `respects minSyncIntervalMs passive cooldown unless pendingPinUpdates exist or pin state changes`
- ✔ `flushPendingPinUpdates short-circuits when clean or offline and flushes dirty pin updates cleanly`
- ✔ `prevents unhandled rejections during evaluateAndUnlock upsert failures and skips markSynced on sync upload errors`

</details>

<details>
<summary><b><code>src/stores/useAnnotationStore.test.ts</code></b> (42 tests)</summary>

- ✔ `initializes with empty annotations and outbox`
- ✔ `adds an annotation in guest mode (offline/local only)`
- ✔ `updates an annotation note`
- ✔ `updates an annotation color without creating duplicates`
- ✔ `deduplicates addAnnotation on identical text by updating color and note`
- ✔ `syncs color update to Supabase when userId is provided and queues outbox on error`
- ✔ `deletes an annotation`
- ✔ `filters annotations by book and page correctly`
- ✔ `syncs to Supabase when userId is provided`
- ✔ `queues outbox mutation on Supabase error and flushes on reconnect`
- ✔ `syncWithCloud merges remote notes and uploads un-synced guest notes`
- ✔ `queues guest annotations to outbox when upsert fails during syncWithCloud`
- ✔ `updates annotation note with userId and falls back to outbox on network error`
- ✔ `deletes annotation with userId and falls back to outbox on network error`
- ✔ `handles syncWithCloud with empty userId or network error safely`
- ✔ `records tombstones on deleteAnnotation and prevents zombie resurrection during sync`
- ✔ `clamps oversized text and note payloads to prevent localStorage quota exhaustion`
- ✔ `updates book metadata for annotations with missing or placeholder metadata`
- ✔ `ignores invalid or placeholder titles when calling updateBookMetadata`
- ✔ `flushes outbox with polymorphic dispatchers for UPSERT and DELETE actions`
- ✔ `retains failing actions in outbox when dispatcher throws error`
- ✔ `toggles marginaliaSourceFilter and spoilerShieldEnabled and fetches fellow annotations for a book`
- ✔ `auto-resolves fellow identity from useFellowshipStore when fellowScholarsMap is omitted and heals cached fellow_scholar entries via enrichFellowAnnotations`
- ✔ `covers fetchFellowAnnotationsForBook profile fallback, early return, error fallback, and enrichFellowAnnotations symposium fallback`
- ✔ `heals fellowAnnotations stuck on scholar or fellow_scholar via resolveStaleFellowProfiles`
- ✔ `buildFellowScholarsMap retains real handle when merging placeholder companion records`
- ✔ `fetchAllFellowAnnotations queries all fellow annotations and enriches metadata and companion profiles`
- ✔ `fetchAllFellowAnnotations returns empty array when currentUserId is not provided`
- ✔ `fetchAllFellowAnnotations handles supabase errors gracefully`
- ✔ `fetchAllFellowAnnotations resolves companion identity when current user is fellow and preserves metadata`
- ✔ `fetchAllFellowAnnotations falls back to profiles table for missing companion handles`
- ✔ `addAnnotation persists expanded selected_text to supabase when new highlight covers a wider range`
- ✔ `addAnnotation enforces chapterIndex isolation for identical text phrases in different chapters`
- ✔ `covers setOrUpdateFellowMapEntry placeholder upgrade, enrichFellowAnnotations host matching, cached fellow bookMeta, and addAnnotation expand outbox fallback`
- ✔ `preserves newer local annotation edits via LWW during syncWithCloud and provides useHydratedAnnotationCount`
- ✔ `prunes and reconciles fellowAnnotations when fellows or symposiums are removed or deleted`
- ✔ `prunes flushed tombstones after syncWithCloud and drops remotely deleted user annotations based on lastAnnotationSyncAt`
- ✔ `respects opt-in minSyncIntervalMs passive cooldown when clean and bypasses on dirty queues, explicit sync, or invalidation`
- ✔ `updates highlight selection boundaries locally, syncs to Supabase for signed-in users, queues outbox on failure, and enforces length/no-op guards`
- ✔ `coalesces concurrent fetchAllFellowAnnotations calls and respects passive minSyncIntervalMs cooldown without truncating rows`
- ✔ `skips trailing fetchAllFellowAnnotations when skipFellowAnnotations is true or synced fellowship has zero readable symposiums`
- ✔ `Batch B (F-06): partialize excludes transient fellowAnnotations/isFellowMarginaliaTruncated/isSyncing and caps tombstones at 500`

</details>

<details>
<summary><b><code>src/stores/useAuthStore.test.ts</code></b> (72 tests)</summary>

- ✔ `manages modal open, close, view, and statusMessage state transitions`
- ✔ `handles signInWithPassword success and error states`
- ✔ `handles sign in error and sets error message`
- ✔ `handles signOut`
- ✔ `handles signUpWithPassword success (with session and unconfirmed)`
- ✔ `handles resendVerificationEmail success and error`
- ✔ `handles signInWithOtp (magic link) success and error with /auth/callback redirect`
- ✔ `handles signInWithOAuth success, non-root next path preservation, and error with /auth/callback redirect`
- ✔ `handles linkOAuthIdentity and unlinkOAuthIdentity with anti-lockout protection`
- ✔ `hydrates user on initializeAuth when active session exists`
- ✔ `short-circuits network getUser in initializeAuth when getSession reports no local session for anonymous visitors`
- ✔ `updates auth state when onAuthStateChange triggers SIGNED_OUT`
- ✔ `clears local user stores when initializeAuth or onAuthStateChange switches from a cached user to a different user`
- ✔ `unsubscribes cleanly when initializeAuth cleanup function is called`
- ✔ `returns error when updateProfile is called while logged out`
- ✔ `updates profile display name in Supabase and local store when logged in`
- ✔ `handles updateProfile database failure and records error`
- ✔ `handles resetPasswordForEmail success and failure with PKCE callback redirect`
- ✔ `handles updatePassword in recovery mode and with currentPassword re-authentication`
- ✔ `returns false when no authenticated user is present`
- ✔ `verifies a fresh otp AMR entry aligned with recovery_sent_at and sets isPasswordRecovery`
- ✔ `fetches fresh user metadata via getUser() when cached user lacks recovery_sent_at`
- ✔ `rejects sessions authenticated only via password/oauth or stale otp issued before recovery_sent_at`
- ✔ `marks recovery consumed on updatePassword and clears consumed marker after resetPasswordForEmail`
- ✔ `handles requestAccountDeletion success and failure with PKCE callback redirect`
- ✔ `handles deleteAccount success, 11-table database purge, IndexedDB offline purge, and local state reset`
- ✔ `deleteAccount fails closed and preserves local state when delete_current_user RPC returns a server error`
- ✔ `deleteAccount fails closed immediately when delete_current_user RPC is unavailable (PGRST202) without wiping partial rows`
- ✔ `verifyDeletionSession authorizes only fresh otp/magiclink amr sessions and sanitizePersistedAuthUser strips sensitive fields`
- ✔ `deleteAccount finishes local teardown cleanly even if global signOut rejects after RPC cascade`
- ✔ `requestAccountDeletion and deleteAccount fail cleanly when offline`
- ✔ `clearGuestDeviceData wipes local stores, IndexedDB books, and quote caches without Supabase calls`
- ✔ `rejects empty or whitespace-only username`
- ✔ `rejects username shorter than 3 characters`
- ✔ `rejects username longer than 30 characters`
- ✔ `rejects invalid characters like spaces or special symbols`
- ✔ `accepts valid alphanumeric handles with underscores and hyphens`
- ✔ `rejects update when username is invalid`
- ✔ `normalizes username to lowercase and updates public profile preferences`
- ✔ `normalizes empty string username to null`
- ✔ `signs out from Supabase, clears user profile, flushes outboxes, and resets all 6 local user stores`
- ✔ `supports explicit global signOut, signOutOtherDevices, listActiveSessions, and revokeSession`
- ✔ `preserves persisted user and profile when initializeAuth runs offline`
- ✔ `preserves session user on transient network/reload errors while online and clears only on definitive 401/session_not_found errors`
- ✔ `updates profile optimistically offline and flushes pendingProfileUpdates on syncWithCloud when online`
- ✔ `honors opt-in minSyncIntervalMs cooldown on clean syncWithCloud while bypassing on pending updates or omitted options`
- ✔ `forwards optional Cloudflare Turnstile captchaToken across auth actions`
- ✔ `coalesces overlapping Strict-Mode initializeAuth calls onto one getUser request and resets on settle`
- ✔ `skips duplicate INITIAL_SESSION profile fetch while checkInitialUser is still pending`
- ✔ `coalesces concurrent fetchProfile calls per user without suppressing subsequent sequential fetches`
- ✔ `falls back to the explicit 15-column public.profiles projection (never select *) when get_own_profile returns empty`
- ✔ `coalesceInFlightByUser collapses passive callers and executes one trailing pass when marked dirty`
- ✔ `enforces 5m cooldown, preserves transient errors offline/5xx, and tears down local state on 403 session_not_found`
- ✔ `reconciles browser IP/UA via bookarium-client-ip-sync cookie while skipping offline or recovery flows`
- ✔ `rejects revokeSession when RPC returns false and triggers dead-session checks on listActiveSessions / signOutOtherDevices`
- ✔ `completes interrupted store cleanup on reload via PENDING_STORE_CLEANUP while keeping guest and offline data untouched`
- ✔ `upgrades in-flight non-wipe cleanup to full device wipe across concurrent SIGNED_OUT + wipe recovery and handles getUser errors`
- ✔ `coalesces verifyActiveSessionValidity, catches definitive thrown invalidation, and skips reconcile on ?recovery`
- ✔ `handles signed-out guards, rpc exceptions, verifyPasswordRecoverySession fallback, and fetchProfile/syncWithCloud outbox flushing`
- ✔ `syncAuthCookieHint appends Secure only on https origins`
- ✔ `clears local auth state and preferencesUpdatedAt on signOut even if Supabase signOut throws, and evicts SW Cache Storage`
- ✔ `guards initializeAuth transitions with monotonic authTransitionSeq and normalizes thrown requestAccountDeletion rejections`
- ✔ `clears customDefaults, speechVoiceURI, and auth theme on sign-out while syncing sibling device-wipe broadcasts`
- ✔ `hasVerifiedCloudSyncSession returns true when unverified and delegates to verifyActiveCloudSession when mocked`
- ✔ `rejects PKCE code-verifier cookies in hasSupabaseAuthCookie and skips unchanged syncAuthCookieHint writes`
- ✔ `seeds lastSessionCheckAtMs on clean checkInitialUser and honors minCooldownMs on verifyActiveSessionValidity`
- ✔ `prepareStoreForAuthenticatedUser wipes User A local stores before hydrating User B and coalesces concurrent cleanups`
- ✔ `purges HTML and RSC Cache Storage entries on signOut while preserving static bundles and anonymous root shell`
- ✔ `handles SESSION_VERIFIED BroadcastChannel updates and ignores malformed or self-originated broadcasts`
- ✔ `Batch A (SEC-2, SEC-11, SEC-12): falls back to local signOut when global signOut returns an error or throws, clears customDefaultsUpdatedAt, and clears sessionsCache`
- ✔ `Batch C (SEC-L4, SEC-L8, SEC-I3): clears sessionStorage recovery keys & LRU caches on signOut, deletes legacy bookarium-covers-v1 on wipe, and strips deletion_requested_at from persisted profile`
- ✔ `covers deleteAccount local signOut fallback on global error, reconcileClientSessionOrigin guards, and onRehydrateStorage recovery`

</details>

<details>
<summary><b><code>src/stores/useBookshelfStore.test.ts</code></b> (57 tests)</summary>

- ✔ `should initialize with empty collections`
- ✔ `should toggle save book in bookshelf`
- ✔ `should clean up orphaned IndexedDB offline cache when removing a book or clearing saved books`
- ✔ `should manage reading queue`
- ✔ `should toggle favorite status and store favoriteBooks`
- ✔ `should sync and clear favorite books`
- ✔ `should enrich saved books with fresh author lifespans`
- ✔ `should call Supabase upsert and delete on toggleFavoriteBook with userId`
- ✔ `returns live hydrated state and reactive actions`
- ✔ `clears only books on the specified custom shelf without affecting General or other shelves`
- ✔ `handles activeBookshelfId selection and cloud bookshelf list`
- ✔ `handles syncWithCloud fetching bookshelves and items`
- ✔ `orders bookshelf_items by created_at descending during syncWithCloud for stable placement`
- ✔ `preserves existing local savedBooks and favoriteBooks when Supabase queries error out during syncWithCloud`
- ✔ `bidirectionally pushes unsynced local books and favorites to Supabase during syncWithCloud`
- ✔ `treats Supabase as authoritative for savedBooks on subsequent syncs and does not re-upload missing books`
- ✔ `handles createCloudBookshelf and migrateLocalBooksToCloud`
- ✔ `updates cloud bookshelf name and updates local store state`
- ✔ `updates bookshelf privacy status via updateBookshelfPrivacy`
- ✔ `deletes cloud bookshelf and falls back activeBookshelfId to default shelf`
- ✔ `handles moveBookToShelf properly`
- ✔ `creates a new bookshelf item if book is not in cloudBookshelfItems yet`
- ✔ `queues offline actions to outbox when Supabase network rejects and flushes them on syncWithCloud`
- ✔ `queues MOVE_BOOK and UPDATE_SHELF to outbox when offline and flushes them on reconnect`
- ✔ `preserves activeBookshelfId when set to __downloaded__ during syncWithCloud`
- ✔ `returns saved books count via useSavedBooksCount`
- ✔ `returns isSaved status via useIsBookSaved`
- ✔ `returns book rating via useBookRating`
- ✔ `returns reading status via useReadingStatus`
- ✔ `returns combined curation via useBookCuration`
- ✔ `initializes with empty ratings and statuses`
- ✔ `sets and clears 1-5 star ratings with proper clamping`
- ✔ `sets and toggles reading statuses`
- ✔ `queues outbox action when rating a book while offline/authenticated`
- ✔ `flushes UPSERT_CURATION and DELETE_CURATION from outbox`
- ✔ `syncs curation from cloud and merges with local guest ratings`
- ✔ `resets curation upon clearBookshelf`
- ✔ `synchronizes reading progress to 100% in reader store when marked finished`
- ✔ `enriches sparse readingPositions from local shelf collections when marked finished`
- ✔ `tracks mutation timestamps in curationHistory`
- ✔ `preserves newer local offline curation over older cloud records via LWW`
- ✔ `manages deletedBookIds tombstones and suppresses ghost resurrection during syncWithCloud`
- ✔ `manages deletedFavoriteBookIds and suppresses ghost favorite resurrection during syncWithCloud`
- ✔ `removes local favorite when deleted on another device and syncing with cloud`
- ✔ `enriches savedBooks and recentBooks with author lifespans and translators`
- ✔ `covers syncFavoriteBooks, authenticated curation deletion/error outbox fallbacks, and toggleSaveBook insert outbox`
- ✔ `chains created_at DESC and book_id ASC when order function is available on query builder`
- ✔ `gracefully handles single-order mocks where first order returns a Promise or non-chainable object`
- ✔ `returns original query if query has no order function`
- ✔ `enriches savedBooks and favoriteBooks with authentic authors when incoming fresh books have authentic authors without lifespans`
- ✔ `covers enrichSavedBooks with recentBooks, cloudBookshelfItems, authenticated userId, and clearCustomShelfBooks cloud delete`
- ✔ `heals legacy Gutenberg cover URLs locally and strips retired cloud fields in onRehydrateStorage`
- ✔ `heals placeholder Volume #<id> titles in savedBooks, recentBooks, and favoriteBooks via enrichSavedBooks and syncFavoriteBooks`
- ✔ `supports numeric toggleFavoriteBook upsert/fallback and queues DELETE_BOOK on clearCustomShelfBooks error`
- ✔ `removes custom-shelf-only books via toggleSaveBook and syncs clearFavoriteBooks/clearSavedBooks deletions to Supabase`
- ✔ `Batch B (F-06): partialize excludes isSyncing, strips quotes while keeping subjects/bookshelves, and caps tombstones at 500`
- ✔ `covers rehydration sanitization of legacy cloud items, outbox, and clearSavedBooks delete failure queuing`

</details>

<details>
<summary><b><code>src/stores/useFellowshipStore.test.ts</code></b> (24 tests)</summary>

- ✔ `invites a Fellow Scholar by @username via invite_scholar_by_username RPC (masking private display_name) and accepts invitation`
- ✔ `validates empty and self @username invitations and handles missing handles`
- ✔ `creates a Literary Symposium invite, accepts it, and synchronizes reading progress to completion`
- ✔ `calculates incoming pending invite count and cascades fellow removal to symposiums`
- ✔ `fetches fellowship data and exposes hydrated fellowship hook`
- ✔ `covers unauthenticated guards, profile lookup fallback, duplicate symposiums, decline symposium, and error recovery`
- ✔ `heals companion placeholder identities during fetchFellowshipData and covers companion progress and fellow removal`
- ✔ `resolves stale placeholder recipient identities via profiles lookup in inviteFellowByProfile and createSymposiumInvite`
- ✔ `queues pendingSymposiumProgress when offline and flushes to Supabase on syncWithCloud`
- ✔ `correctly identifies placeholder usernames`
- ✔ `formats fellow scholar labels cleanly avoiding (@scholar)`
- ✔ `fetchScholarProfilesMap returns empty map for empty input or failed query`
- ✔ `prunes orphaned pendingSymposiumProgress and fellowAnnotations on removeFellow, leaveSymposium, and fetchFellowshipData`
- ✔ `respects minSyncIntervalMs passive cooldown and invalidates on pending progress, explicit refresh, clear, or membership mutations`
- ✔ `skips fellowship Supabase queries when verifyActiveCloudSession fails under an auth-capable client`
- ✔ `writes strictly relational payloads on invite creation and hydrates lean DB rows from public.profiles (including cold-device self & renames)`
- ✔ `rejects SQL wildcard handles in inviteFellowByUsername and surfaces Supabase write errors`
- ✔ `debounces rapid mid-book syncSymposiumProgress ticks, flushes 100% completion & fetchFellowshipData immediately, and cancels timers on clearFellowshipState`
- ✔ `resolves highest-precedence Symposium status and companion label via resolveBookSymposiumState`
- ✔ `surfaces lookup failures cleanly, avoids phantom invite inserts, and rolls back state on Supabase write errors`
- ✔ `suppresses stale in-flight optimistic rollbacks after clearFellowshipState() advances fellowshipStateEpoch`
- ✔ `uses surgical entity rollbacks on failure and does not resurrect a deleted circle when symposium cancellation fails`
- ✔ `selectIncomingInviteCount counts only pending incoming circles and symposiums`
- ✔ `Batch D (F-09.4): persists monotonic 25%-bucket dismissedSymposiumMilestones with FIFO cap and resets on clearFellowshipState`

</details>

<details>
<summary><b><code>src/stores/useHabitsStore.test.ts</code></b> (23 tests)</summary>

- ✔ `initializes with default values`
- ✔ `records daily activity without duplicates`
- ✔ `accumulates reading duration and logs today date once 5-minute threshold is met`
- ✔ `accumulates listening duration independently and contributes to daily streak threshold`
- ✔ `updates annual reading target clamped between 1 and 365`
- ✔ `resets habits back to defaults`
- ✔ `provides computed selectors for streaks, progress, and duration`
- ✔ `preserves freshly set local goal over older Supabase goal via Last-Write-Wins`
- ✔ `adopts remote Supabase goal on fresh device where local goal was never modified`
- ✔ `provides computed immersion selectors and breakdown strings`
- ✔ `computes partial streak progress correctly when under 5 minutes`
- ✔ `synchronizes and merges total_listening_seconds with Supabase cloud`
- ✔ `covers authenticated debounced sync on duration/goal/activity, error handling, getTodayImmersionSeconds, and useHydratedHabits`
- ✔ `preserves the greater completed_books_count and retries only for missing schema columns`
- ✔ `skips redundant upsert when remote user_reading_habits already matches converged local state`
- ✔ `coalesces passive concurrent syncs and executes one trailing pass when setAnnualGoal runs mid-flight`
- ✔ `respects minSyncIntervalMs passive cooldown and invalidates cooldown after goal mutations`
- ✔ `skips empty default row upsert for passive accounts with no remote habits row`
- ✔ `filters malformed non-ISO calendar dates before upserting to native DATE[] user_reading_habits`
- ✔ `flushPendingSync short-circuits when clean or offline and flushes pending immersion debounce timers immediately`
- ✔ `prunes dailyActivitySeconds to the newest MAX_DAILY_ACTIVITY_DAYS (90) entries on immersion recording`
- ✔ `Batch B (F-08.4): merges post-sync multi-device deltas additively, preserves pending on error, reconciles goal+year LWW, and clamps activeDates at 5000`
- ✔ `covers streak-unlock debounce timer, leading-window batching, flushPendingSync, and rehydration normalization`

</details>

<details>
<summary><b><code>src/stores/useJurisdictionStore.test.ts</code></b> (9 tests)</summary>

- ✔ `initializes with default US public domain rule`
- ✔ `updates country and switches jurisdiction rule to Life + 70 for GB`
- ✔ `updates country and switches jurisdiction rule to Life + 100 for MX`
- ✔ `supports developer country overrides`
- ✔ `reads cookie value from document.cookie`
- ✔ `resolves initial country from cookie when present`
- ✔ `resolves initial country from timezone when cookie is absent in development`
- ✔ `falls back to US when cookie and timezone are unknown`
- ✔ `initializes jurisdiction safely via initializeJurisdiction`

</details>

<details>
<summary><b><code>src/stores/usePreferencesStore.test.ts</code></b> (10 tests)</summary>

- ✔ `initializes with stickyScrollEnabled = true by default`
- ✔ `sets stickyScrollEnabled to specified boolean value`
- ✔ `toggles stickyScrollEnabled back and forth`
- ✔ `initializes with exitBookmarkReminderEnabled = true by default and allows toggling`
- ✔ `initializes speech preferences with default values`
- ✔ `updates bookshelfViewMode locally and resets it to shelf via resetAllPreferencesStore`
- ✔ `updates speech preferences and resets them correctly`
- ✔ `updates bookshelfViewMode locally and resets it to shelf via resetAllPreferencesStore`
- ✔ `stores customDefaults, preferencesUpdatedAt, and resets all store state via resetAllPreferencesStore`
- ✔ `supports extended MB/GB/Browser Limit storage presets, legacy 50 MB compatibility, and formatting helpers`

</details>

<details>
<summary><b><code>src/stores/useReaderStore.test.ts</code></b> (43 tests)</summary>

- ✔ `should initialize with default reader settings`
- ✔ `should validate and update pageLayout`
- ✔ `should open and close reader modal with book`
- ✔ `should clamp font size between 12 and 36`
- ✔ `should clamp line height between 1.2 and 2.6`
- ✔ `should update theme and font family`
- ✔ `should record and retrieve reading progress percentage`
- ✔ `should save, retrieve, and clear exact reading positions`
- ✔ `should toggle and set isMobileTrayOpen`
- ✔ `should set and clamp page brightness between 30 and 100`
- ✔ `does not invoke Supabase in guest mode (Zero Auth / Zero Key)`
- ✔ `debounces cloud upsert by 12000ms when authenticated`
- ✔ `restores reading position and progress from cloud`
- ✔ `enriches cloud upsert with book metadata from currentBook`
- ✔ `upgrades stored readingPositions with author lifespans via enrichReadingPositions`
- ✔ `bulk synchronizes all user reading progress via syncWithCloud`
- ✔ `deletes from Supabase when clearReadingPosition is invoked while authenticated`
- ✔ `deletes all user records from Supabase on clearAllVolumes while authenticated`
- ✔ `does not upsert ghost reading position (0% progress on Page 1) to Supabase`
- ✔ `filters out remote ghost records and prunes local ghost entries during syncWithCloud`
- ✔ `returns 0 for null, undefined, or empty state`
- ✔ `returns unique volume count across positions and progress`
- ✔ `provides hydration-safe reader defaults and activeReadingCount`
- ✔ `covers saveReadingPosition metadata preservation, LWW conflict resolution, ghost cloud restore, and active debounce timer cancellation`
- ✔ `preserves verified author lifespans across openReader, saveReadingPosition, enrichReadingPositions, and cloud sync`
- ✔ `encodes and decodes bookmarkRow via fractional scroll_offset in cloud sync and preserves Page-1 bookmarked rows`
- ✔ `syncWithCloud decodes bookmarkRow from remote row and populates readingPositions`
- ✔ `records deletedPositionBookIds tombstones when clearing a position offline and flushes deletions + local-only positions on syncWithCloud`
- ✔ `enriches Anonymous or missing authors in readingPositions when fresh book arrives with authentic authors without lifespans`
- ✔ `batches multiple healedInCloud and enrichReadingPositions rows into a single reading_progress upsert with bookmark_text fallback`
- ✔ `skips passive syncWithCloud within 15s cooldown unless tombstones exist or interval elapsed`
- ✔ `prunes locally cached bookmarks deleted on another device while preserving standalone Finished curation`
- ✔ `preserves offline/debounced edits via dirtyPositionBookIds, guards mid-flight saves, and bypasses passive cooldown when dirty`
- ✔ `handles upsert/fallback failure booleans, retains unsynced items on failed healedInCloud upload, and aborts on SELECT error`
- ✔ `guards against cross-device clock skew, handles enrichReadingPositions batch dirty recovery, and resets session watermark on resetReaderSession`
- ✔ `scrubs 0% Page-1 ghost positions from dirtyPositionBookIds across save, restart debounce, and early syncWithCloud while protecting concurrent real edits`
- ✔ `sanitizes legacy Gutenberg cover URLs in readingPositions on rehydration while preserving custom URLs`
- ✔ `protects authentic titles from placeholder overwrites, replaces placeholders when currentBook loads, and heals missing cloud metadata on sync`
- ✔ `reuses in-memory bookshelf/featured metadata during cold syncWithCloud and restoreReadingPositionFromCloud with zero public.books queries`
- ✔ `flushPendingPositions short-circuits when clean or offline and flushes dirty debounced positions immediately on sign-out`
- ✔ `records tombstones in clearAllVolumes on cloud delete failure and filters ghost rows with bookmark_text IS NULL`
- ✔ `useHydratedReaderAppearance ignores high-frequency readingPositions, readingProgress, and mobile tray updates`
- ✔ `Batch B (F-06): partialize excludes isOpen/isMobileTrayOpen, strips currentBook.quotes, and caps deletedPositionBookIds at 500`

</details>

<details>
<summary><b><code>src/stores/useThemeStore.test.ts</code></b> (8 tests)</summary>

- ✔ `initializes with default light theme`
- ✔ `sets sepia theme and syncs sepia DOM class and theme-color meta tag`
- ✔ `sets dark theme and syncs dark DOM class and theme-color meta tag`
- ✔ `sets light theme and clears dark/sepia DOM classes and syncs theme-color meta tag`
- ✔ `cycles theme through light -> sepia -> dark -> light`
- ✔ `applyThemeToDocument handles document manipulation safely and appends Secure on https`
- ✔ `preserves client-persisted dark or sepia theme when initializeTheme is called with fallback light`
- ✔ `synchronizes getInitialState().theme with active theme during initializeTheme, setTheme, and cycleTheme for SSR`

</details>

### 📚 Gutenberg Parsers, Catalog & Domain Utilities (70 Suites · 749 Tests)

<details>
<summary><b><code>src/lib/accolades-engine.test.ts</code></b> (14 tests)</summary>

- ✔ `determines antiquity from author years`
- ✔ `determines victorian/19th century from author years`
- ✔ `determines renaissance from author years`
- ✔ `falls back to subjects and languages when author years are null`
- ✔ `returns null if no era markers can be inferred`
- ✔ `covers middle-ages, enlightenment, and early-20th eras by year and subject fallback`
- ✔ `identifies antiquity and middle-ages works as ancient`
- ✔ `defaults all fields safely when called with empty params`
- ✔ `builds a comprehensive context from store state slices`
- ✔ `finds definitions by ID`
- ✔ `formats progress with correct units`
- ✔ `accurately unlocks accolades and reports newly unlocked`
- ✔ `evaluates progressive tiers of curation ladder based on completedBooksCount`
- ✔ `does not include already unlocked accolades in newlyUnlocked`

</details>

<details>
<summary><b><code>src/lib/adapters/book.adapter.test.ts</code></b> (25 tests)</summary>

- ✔ `normalizes "LastName, FirstName" to "FirstName LastName"`
- ✔ `returns single word or standard formatted names unchanged`
- ✔ `handles multiple commas gracefully`
- ✔ `extracts exact matching MIME type`
- ✔ `extracts partial/prefix match if exact match is absent`
- ✔ `returns null when no preferred MIME is available or formats is invalid`
- ✔ `identifies valid canonical Book object`
- ✔ `rejects raw CatalogBook or non-book values`
- ✔ `transforms CatalogBook into canonical Book with normalized authors and format URLs`
- ✔ `is idempotent when given an already-canonical Book`
- ✔ `handles missing or empty fields safely with reasonable fallbacks`
- ✔ `cleans Gutenberg title preambles and normalizes author names with dates`
- ✔ `reconstructs CatalogBook with R2 format URLs and normalized author objects`
- ✔ `routes legacy Gutenberg cover_url and null cover_url through same-origin R2 endpoints`
- ✔ `formats a CatalogBook into a standardized Supabase insert payload`
- ✔ `reconstructs lifespans from legacy cloud rows and falls back cleanly on lean book_id-only rows`
- ✔ `omits bookshelf_id when not provided`
- ✔ `normalizes derivable Project Gutenberg and same-origin proxy cover URLs while preserving custom URLs`
- ✔ `formats Author objects with birth/death years, single bounds, and avoids duplicating existing lifespans`
- ✔ `extracts authorDetails lifespans when toCanonicalBook receives string authors with embedded dates`
- ✔ `covers string author input, birth-only lifespan, Author objects in cloud row, and partial hybrid books`
- ✔ `returns an existing CatalogBook unchanged`
- ✔ `converts a canonical Book with authorDetails, translators, and explicit URLs to a CatalogBook`
- ✔ `falls back to parsing author string lifespans and R2 format URLs when authorDetails or URLs are absent`
- ✔ `handles empty authors array gracefully`

</details>

<details>
<summary><b><code>src/lib/api-utils.test.ts</code></b> (30 tests)</summary>

- ✔ `prioritizes x-vercel-forwarded-for only when running on Vercel and extracts rightmost hop`
- ✔ `trusts cf-connecting-ip only outside Vercel when TRUST_CLOUDFLARE_HEADERS=true`
- ✔ `trusts x-real-ip only outside Vercel when TRUST_X_REAL_IP=true`
- ✔ `extracts rightmost edge client IP from x-forwarded-for to prevent client spoofing`
- ✔ `falls back to 127.0.0.1 when no IP headers are present`
- ✔ `returns a 429 response with default message and standard headers`
- ✔ `merges custom message and additional body properties`
- ✔ `emits same-origin and cross-origin CORP policies paired with nosniff`
- ✔ `creates a no-store JSON error response with hardened headers`
- ✔ `accepts allowlisted params and allows dev-only params outside production`
- ✔ `rejects unknown params and rejects dev-only params in production`
- ✔ `detects HTTPS from x-forwarded-proto proxy headers or request URLs while allowing HTTP localhost`
- ✔ `blocks browser deeplink navigations, embed destinations, and cross-site subresource hotlinks`
- ✔ `permits same-origin image/fetch requests, same-site subdomains, type=card social cards, and headerless crawlers`
- ✔ `blocks explicit raw-text CLI scrapers, bulk AI-training bots, and non-empty raw-text destinations while sparing /covers/* and legitimate bots`
- ✔ `returns false safely on malformed request URLs without throwing`
- ✔ `ignores spoofed cf-connecting-ip when running on Vercel without x-vercel-forwarded-for`
- ✔ `normalizes IPv6 hosts to canonical /64 prefixes, unwraps IPv4-mapped IPv6, and strips ports/zones`
- ✔ `escapes PostgreSQL ILIKE wildcards, asterisks, and backslashes cleanly`
- ✔ `identifies CMS/webshell/secret scanner paths while sparing normal Bookarium routes`
- ✔ `evaluates multi-hop x-forwarded-proto values cleanly and returns null when absent`
- ✔ `synchronizes scraper bot identifiers across robots directives and raw-text bot detection`
- ✔ `validates strictly positive bounded integer book IDs and rejects malformed or oversized values`
- ✔ `extracts bounded book IDs from asset filenames with exact extension matching and rejects whitespace`
- ✔ `rejects out-of-range IPv4 octets, double ::, invalid hex groups, and malformed IPv4-mapped IPv6`
- ✔ `trusts rightmost x-forwarded-host value on Vercel for same-origin content asset verification`
- ✔ `blocks disallowed scraper UAs with 403 private, no-store on proxy-excluded routes and /covers/*`
- ✔ `supports bounded TRUSTED_PROXY_HOPS for non-Vercel x-forwarded-for selection and non-collapsing malformed rate-limit keys`
- ✔ `Batch B (SEC-3, SEC-14): validates rightmost-hop resolveTrustedRequestOrigin and strict isSameOriginBrowserRequest`
- ✔ `covers malformed referer/origin/site-url headers, same-origin null origin rules, and empty-dest fetch context`

</details>

<details>
<summary><b><code>src/lib/book-export-runner.test.ts</code></b> (8 tests)</summary>

- ✔ `detects cover MIME signatures, builds metadata, linked abort signals, and triggers Blob downloads`
- ✔ `resolves plain text from IndexedDB, QueryClient, and fetch with offline & error guards`
- ✔ `resolves cover assets from IndexedDB or bounded fetch and rejects oversized payloads`
- ✔ `executes rich archive and plain-text exports cleanly and respects abort guards`
- ✔ `short-circuits createLinkedAbortSignal synchronously when any input signal is already aborted`
- ✔ `enforces local copyright restriction checks for protected authors and translators before offline or cached export`
- ✔ `covers pre-aborted AbortSignal guards, cover fetch error/timeout fallbacks, 404/500 error mapping, and epub->html exports`
- ✔ `covers html_zip->epub export, single-signal createLinkedAbortSignal, non-browser triggerBlobDownload guard, and corrupted offline prose fallback`

</details>

<details>
<summary><b><code>src/lib/book-metadata.test.ts</code></b> (27 tests)</summary>

- ✔ `strips Gutenberg preamble prefixes cleanly`
- ✔ `identifies placeholder and empty authors correctly`
- ✔ `identifies placeholder and generic volume titles correctly`
- ✔ `resolves curated static fixtures (Tier 1) for featured book IDs with 0ms preloaded data`
- ✔ `resolves metadata from Zustand client store (Tier 2) when matching ID`
- ✔ `resolves metadata from REST API response (Tier 3)`
- ✔ `falls back to extracted Gutenberg raw text header (Tier 4) when store and API are unavailable or have placeholders`
- ✔ `bypasses store placeholder authors and uses authentic API/header authors`
- ✔ `handles fallback defaults when all metadata sources are empty`
- ✔ `resolves languages correctly with strict ID-guarding from store, API, and header metadata`
- ✔ `resolves structured authors with lifespans from featured static fixtures (Tier 1)`
- ✔ `preserves structured authors and translators from API results (Tier 3)`
- ✔ `resolves lifespans from canonical Book authorDetails and embedded date strings in storeBook`
- ✔ `resolves subjects and bookshelves across fixture, store, API, and empty fallbacks`
- ✔ `evaluates hasAuthenticAuthors across strings, Author objects, and placeholders`
- ✔ `evaluates hasAuthorLifespans for both numeric fields and embedded name lifespans`
- ✔ `converts a FeaturedHeroBook into a canonical CatalogBook with default and custom overrides`
- ✔ `formats keyword-first SEO reader titles, truncates cleanly at word boundaries, and resolves opening snippets`
- ✔ `falls back to localBook collection or offline metadata ahead of extracted headers while preserving lifespans`
- ✔ `normalizes missing birth/death years from embedded author strings cleanly`
- ✔ `prefers authentic titles and lifespan-complete entries across findBookInPools, findBestBookInPools, and deduplicateRichestBooksById`
- ✔ `resolves authors from primary candidates, book pools, position strings, and featured fallback`
- ✔ `evaluates evaluateLocalBookCopyright across US, non-US authors/translators, copyright flags, and server deferral`
- ✔ `covers content_format preservation, requireAuthenticMeta filtering, and long-title/author budget trimming`
- ✔ `formats lifespans consistently across BCE, unknown-bound, parenthesized, and fallback modes`
- ✔ `normalizes direct CatalogBook, wrapper rawBook, hero fixture, and fallback book`
- ✔ `builds normalized 4-tuple book-content query keys and detects corrupted binary text`

</details>

<details>
<summary><b><code>src/lib/book-sorting.test.ts</code></b> (18 tests)</summary>

- ✔ `exposes unified sort option lists for Bookshelf (including Popularity, without legacy Favorites)`
- ✔ `handles empty arrays, undefined inputs, and single-item arrays safely`
- ✔ `handles undefined authors, undefined readingProgress, and missing download_count`
- ✔ `does not mutate the original array (immutability check)`
- ✔ `sorts alphabetically by title ascending and descending (cleans preamble)`
- ✔ `sorts alphabetically by author ascending and descending`
- ✔ `sorts by reading progress percentage descending and ascending`
- ✔ `sorts by download count (popularity) descending`
- ✔ `preserves order when sortBy is "recent", "downloaded", or unrecognized`
- ✔ `merges and deduplicates downloaded shelf books across savedBooks and offlineBooks`
- ✔ `resolves bookshelf view state across default, downloaded, and custom shelves`
- ✔ `exposes unified de-duplicated base sort options for Bookshelf`
- ✔ `falls back to Date Added ordering for unread (0%) or tied books under progress sort`
- ✔ `resolves composite sort keys from base fields and directions correctly`
- ✔ `decomposes composite sort keys into base fields, directions, and disabled states correctly`
- ✔ `sorts by date added ascending (reversal) and popularity ascending`
- ✔ `overlays local blob cover URLs from offlineBooks onto savedBooks in mergeDownloadedShelfBooks`
- ✔ `partitions books cleanly into balanced or sequential shelf rows via chunkBooksIntoShelfRows`

</details>

<details>
<summary><b><code>src/lib/book-tags.test.ts</code></b> (8 tests)</summary>

- ✔ `resolves Frankenstein into concise canonical genres without character name noise`
- ✔ `resolves Pride and Prejudice into Classics and Romance rather than geographic subdivisions`
- ✔ `resolves Dracula into Gothic and Horror/Vampires`
- ✔ `resolves Alice in Wonderland with curated Childrens Literature`
- ✔ `resolves The Republic into Philosophy and Politics`
- ✔ `safely falls back to Classics on undefined, null, or empty inputs`
- ✔ `guarantees that every resolved badge never contains ellipsis and is <= 14 chars`
- ✔ `strips administrative Category and Banned Books prefixes from unabridged tags`

</details>

<details>
<summary><b><code>src/lib/bounded-lru.test.ts</code></b> (5 tests)</summary>

- ✔ `enforces maxEntries FIFO-LRU eviction and refreshes recency on get()`
- ✔ `evicts expired entries on get() and has() without returning stale values`
- ✔ `anchors plain Map and Set instances on globalThis and bounds Set growth`
- ✔ `coalesces concurrent in-flight promises with identical reference and identity-checked cleanup`
- ✔ `shares globalThis.__bookariumMetadataCache via getSharedBookMetadataCache`

</details>

<details>
<summary><b><code>src/lib/catalog/book-hydrator.test.ts</code></b> (2 tests)</summary>

- ✔ `hydrates via primary-key chunking, warms shared metadata cache, and falls back to FEATURED_HERO_BOOKS`
- ✔ `resolves localMap and LRU cache hits ahead of /api/books Edge CDN chunks and falls back cleanly on error`

</details>

<details>
<summary><b><code>src/lib/catalog/catalog-mappers.test.ts</code></b> (6 tests)</summary>

- ✔ `evaluates R2 MIME support and book format matching accurately`
- ✔ `detects PostgreSQL statement timeout errors across codes and messages`
- ✔ `filters bibliographic sentinel quotes and maps DatabaseBook rows to CatalogBook`
- ✔ `rotates quote pool candidate IDs deterministically per 12h window and sorts hero books ahead of popularity`
- ✔ `narrows PostgREST Json author arrays while preserving optional lifespan keys strictly when present`
- ✔ `maps Quote Pool rows with canonical R2 formats, sentinel filtering, and txtOnly enforcement`

</details>

<details>
<summary><b><code>src/lib/catalog/curated-fallback.test.ts</code></b> (3 tests)</summary>

- ✔ `returns curated public domain books with cache source, formats, quotes, and pagination metadata`
- ✔ `enforces multi-jurisdictional Life+100 filtering in MX and bypasses when includeRestrictedMetadata is true`
- ✔ `filters by search query (>= 2 chars), topic, languages, author era, mimeType, quotes/pool, and sorts by ID`

</details>

<details>
<summary><b><code>src/lib/catalog/query-parser.test.ts</code></b> (14 tests)</summary>

- ✔ `defaults to safe base values when no query parameters are provided`
- ✔ `normalizes whitespace in search query and trims input`
- ✔ `drops single-character search queries to protect upstream API`
- ✔ `promotes pure #ID search queries (including 1-digit #ID) to bounded ids while keeping unprefixed numbers as search`
- ✔ `parses valid numeric page and limit while defaulting invalid values`
- ✔ `truncates long search/topic queries, bounds language & id arrays, and validates mime_type and era ranges`
- ✔ `parses author year bounds, sort directions, and mime_type`
- ✔ `parses include_restricted_metadata and has_quotes flags (ignoring include_restricted_metadata without ids)`
- ✔ `automatically expands default limit up to 100 when ids batch exceeds 32 items and limit is omitted`
- ✔ `parses comma-separated languages into string array`
- ✔ `parses pool=quotes parameter with 48 default and strict DEFAULT_QUOTE_POOL_LIMIT ceiling`
- ✔ `Batch D (SEC-M9): validateCatalogQueryParams rejects malformed copyright/sort/pool/boolean params`
- ✔ `resolves country code through the priority cascade`
- ✔ `parses bounded bookshelf parameter cleanly while dropping empty values`

</details>

<details>
<summary><b><code>src/lib/catalog/seo-hub-data.test.ts</code></b> (8 tests)</summary>

- ✔ `resolves request country defensively via headers/cookies and falls back to US outside request scope`
- ✔ `returns null on homepage SSR fetch when Supabase is unconfigured and hydrates index-aligned rows when configured`
- ✔ `fetches genre, language, and related reader books with curated fallbacks and strict allowlists`
- ✔ `supports bounded genre pagination, taxonomies, collections, authors, eras, popular, and SSR translation caches`
- ✔ `handles Mode-0 page>1 guards, invalid slugs/rows, taxonomy DB responses, and partial author lifespans cleanly`
- ✔ `routes non-English language hubs and collection hubs through query_books_by_facet with PGRST202 fallback while keeping English on direct table scans`
- ✔ `coalesces and memoizes taxonomy lookups in isolate LRU and re-throws transient timeouts only during static export workers`
- ✔ `handles non-PGRST202 RPC errors and empty/degraded Supabase page > 1 responses gracefully`

</details>

<details>
<summary><b><code>src/lib/catalog/supabase-provider.test.ts</code></b> (53 tests)</summary>

- ✔ `returns true when valid non-placeholder URL and key are set`
- ✔ `returns false when NEXT_PUBLIC_SUPABASE_URL contains placeholder`
- ✔ `returns false when NEXT_PUBLIC_SUPABASE_ANON_KEY contains placeholder`
- ✔ `returns false when credentials are missing or empty`
- ✔ `correctly maps all fields and defaults nullish values`
- ✔ `handles non-array or nullish authors and download count while deriving uniform R2 formats`
- ✔ `returns false when Supabase is not configured and no client was injected`
- ✔ `returns true when client returns count > 0 without error and passes estimated head count with abortSignal`
- ✔ `returns false when table has count === 0 (unseeded)`
- ✔ `returns false when select returns an error or rejects`
- ✔ `caches health check result for 60 seconds without re-querying Supabase`
- ✔ `successfully queries books and applies US public domain rules`
- ✔ `queries books using GIN search_vector when only topic is provided`
- ✔ `queries books using GIN search_vector with OR union when multiple topics are provided`
- ✔ `filters out authors protected under Life + 70 when client is in GB and applies SQL B-Tree cutoff`
- ✔ `applies SQL B-Tree cutoff bounds for Life + 80 (CO) and Life + 100 (MX) jurisdictions`
- ✔ `uses limit + 1 probing for exact next/previous pagination links without phantom empty pages`
- ✔ `filters results when supported R2 mimeType filters are specified`
- ✔ `short-circuits unsupported mimeType filters before querying Supabase to avoid query amplification`
- ✔ `matches plain text formats across charset variations (e.g. text/plain; charset=us-ascii vs utf-8)`
- ✔ `filters by comma-delimited book IDs`
- ✔ `applies ascending and descending sort directions`
- ✔ `retries once on transient initial query error and throws CatalogProviderError when retry also fails`
- ✔ `detects SQLSTATE 57014 statement timeout errors and fails fast with 504 without retrying`
- ✔ `bypasses copyright filtering when includeRestrictedMetadata is true`
- ✔ `filters by non-empty quotes JSONB column and excludes sentinel-only or quoteless rows when hasQuotes is true`
- ✔ `caches searchBooks results for 5 minutes and pre-warms globalThis bookMetadataCache`
- ✔ `automatically backfills toward limit + 1 when runtime copyright filtering withholds rows and SQL has not reached EOF`
- ✔ `keeps estimated total count stable when runtime filtering occurs and SQL is not exhausted`
- ✔ `handles pool === "quotes" by querying candidate pool, slicing quotes to 2 spreads, and sorting deterministically`
- ✔ `handles pool === "quotes" with native PostgREST quote0 and quote1 aliased projection`
- ✔ `excludes books flagged with copyright === true from pool === "quotes"`
- ✔ `returns empty array for invalid bookId`
- ✔ `returns translations when cluster exists, verifies query args, and sorts by isCurrent -> isOriginal -> download_count DESC`
- ✔ `throws CatalogProviderError (503) instead of caching or returning [] on database error`
- ✔ `filters out translation editions that are copyrighted or restricted in the caller jurisdiction`
- ✔ `maps optional quotes JSONB array in mapDatabaseBookToCatalogBook when present`
- ✔ `projects only mapped catalog metadata columns and rotates 12-hour quote pool candidate slices deterministically`
- ✔ `hits Quote Pool cache, expires stale TTL entries, handles partial scan chains, skips invalid rows, and wraps Quote Pool failures`
- ✔ `handles backfill error/empty/saturation break paths, LRU cache eviction, and unexpected search exceptions`
- ✔ `throws CatalogProviderError (503/504) on translation step errors and filters copyright=true editions in getBookTranslations`
- ✔ `shares L4 searchBooks across countries with identical jurisdictionRule, shares quotePool globally, coalesces concurrent misses, and caches non-error getBookTranslations`
- ✔ `hydrates books by ID via fetchCatalogBooksByIds with deduplication, chunking, and featured fallback on failure`
- ✔ `normalizes mixed-case search, topic, and sort keys in L4 catalog query cache`
- ✔ `resolves localMap hits, queries sorted 100-ID chunks via /api/books Edge CDN, caches for 10m, and falls back to direct Supabase on Edge failure`
- ✔ `deduplicates multi-work edition IDs in getBookTranslations and preserves content_format in fetchQuoteEnrichedPool`
- ✔ `treats plain PostgREST abort/timeout objects as fail-fast 504s and OR-merges is_original across duplicate work_ids`
- ✔ `routes pure bookshelf and non-English language queries via query_books_by_facet RPC and falls back on PGRST202`
- ✔ `loads book_translations once via range(), caches hits and misses, and OR-merges is_original across work_ids`
- ✔ `falls back to 2-step indexed query when table overflows maxRows and when useGlobalCache is false`
- ✔ `does not cache transient DB errors from the full-table load`
- ✔ `canonicalizes comma-separated ids in searchCacheKey so permutations share one L4 LRU entry`
- ✔ `Batch D (F-11.2): runs a single GIN prefix-rescue query on page 1 when Pass 1 search returns zero rows`

</details>

<details>
<summary><b><code>src/lib/catalog/supabase-query-builder.test.ts</code></b> (7 tests)</summary>

- ✔ `uses planned counts on filtered searches, single-column download_count sorting, and Life+100 SQL bounds`
- ✔ `omits counts when includeCount is false and uses estimated counts for unfiltered browsing`
- ✔ `filters batches by jurisdiction rules, MIME formats, and sentinel-stripped quotes`
- ✔ `chains separate search_vector filters for search and expanded topic tokens, plus overlaps for exact bookshelves`
- ✔ `builds GIN-first query_books_by_facet RPC params for bookshelf and non-English language facets only`
- ✔ `Batch D (F-11.2): builds accent-folded, transliteration-expanded, and prefix-rescue tsquery specs while preserving websearch phrases`
- ✔ `selects CATALOG_WITH_QUOTES_COLUMNS for includeQuotes without adding .neq quotes filter or facet RPC routing`

</details>

<details>
<summary><b><code>src/lib/catalog/translation-cluster-index.test.ts</code></b> (9 tests)</summary>

- ✔ `exports expected cache & timeout constants`
- ✔ `builds and reuses the in-memory cluster index with is_original OR-merge`
- ✔ `falls back to 2-step indexed queries when row count exceeds maxRows`
- ✔ `short-circuits immediately via estimated head count when count exceeds maxRows`
- ✔ `falls back to indexed lookup when serialized tuple index exceeds MAX_IN_MEMORY_TRANSLATION_BYTES`
- ✔ `falls back to indexed lookup when client mock lacks .range()`
- ✔ `propagates 504 on timeout and 503 on generic errors`
- ✔ `attaches abort signal when supported and classifies timeout errors accurately`
- ✔ `returns empty array for unindexed books, reuses overflow cache on repeat calls, and propagates range/cluster errors`

</details>

<details>
<summary><b><code>src/lib/challenges-engine.test.ts</code></b> (3 tests)</summary>

- ✔ `matches books by curated PG ID, historical era, or keyword`
- ✔ `computes completed vs in-progress counts, deduplicates IDs, and flags completed challenges`
- ✔ `classifies eras cleanly from author dates and subject fallbacks`

</details>

<details>
<summary><b><code>src/lib/client-error-reporter.test.ts</code></b> (4 tests)</summary>

- ✔ `detects ChunkLoadError and performs at most one online reload per pathname`
- ✔ `handles unhandledrejection events, string reasons, query/hash stripping, and fetch/sendBeacon errors`
- ✔ `enforces session beacon cap, dedupe, /auth suppression, webdriver suppression, and 10% minor sampling`
- ✔ `falls back to fetch when sendBeacon is unavailable and ignores cross-origin extension scripts`

</details>

<details>
<summary><b><code>src/lib/compendium-author-stats.test.ts</code></b> (3 tests)</summary>

- ✔ `defines all four statutory passport representatives`
- ✔ `builds sampled stats snapshot in memory with clearance meters and timeline`
- ✔ `prefers pre-aggregated fullStats when version === 1 and totalVolumes > 0`

</details>

<details>
<summary><b><code>src/lib/compendium-collection-stats.test.ts</code></b> (3 tests)</summary>

- ✔ `prefers full_catalog stats and links verified top authors in-SPA`
- ✔ `falls back cleanly to loaded sample books when fullStats is absent`
- ✔ `classifies medieval, c16, c17, c18, c20, birth-year-only, and unknown-lifespan books safely`

</details>

<details>
<summary><b><code>src/lib/compendium-corpus-stats.test.ts</code></b> (2 tests)</summary>

- ✔ `prefers full_catalog CorpusFullStats and links verified authors in-SPA`
- ✔ `falls back cleanly to directory index metrics when fullStats is absent`

</details>

<details>
<summary><b><code>src/lib/compendium-stats-helpers.test.ts</code></b> (5 tests)</summary>

- ✔ `exposes the 4 canonical statutory representatives`
- ✔ `resolves language labels and rolls up >5 languages into Other (N)`
- ✔ `builds format slices, ranked bars, and popularity bars cleanly`
- ✔ `clamps clearance meters and evaluates fullStats and sample books`
- ✔ `orders era bars chronologically and ignores zero counts`

</details>

<details>
<summary><b><code>src/lib/compendium-utils.test.ts</code></b> (7 tests)</summary>

- ✔ `partitions author bibliography cleanly including nobility suffixes`
- ✔ `finds overlapping contemporaries and excludes self or undated entries`
- ✔ `extracts initial letter and filters/sorts authors and taxonomies`
- ✔ `builds a 4-rule Public Domain Passport preserving conglomerate labels alongside user membership badge`
- ✔ `aggregates in-memory author stats snapshots including sampling, ranking, language rollup, authorship split, and timeline bounds`
- ✔ `formats MLA, APA, Chicago, and BibTeX citations cleanly including translator metadata`
- ✔ `buckets dated authors chronologically into canonical centuries and excludes undated records`

</details>

<details>
<summary><b><code>src/lib/content-advisory.test.ts</code></b> (6 tests)</summary>

- ✔ `returns false for clean public domain classical literature`
- ✔ `detects erotic literature keyword in subjects`
- ✔ `detects sexual themes keyword in bookshelves`
- ✔ `detects other mature keywords like prostitution or sadism`
- ✔ `handles empty, undefined, or malformed inputs gracefully`
- ✔ `exports valid mature keywords list`

</details>

<details>
<summary><b><code>src/lib/country-resolver.test.ts</code></b> (19 tests)</summary>

- ✔ `resolves European capitals to correct ISO country codes`
- ✔ `resolves American and Asian timezones`
- ✔ `returns null for unmapped, invalid, or empty timezones`
- ✔ `prioritizes explicit ?country=XX URL query override`
- ✔ `prioritizes searchParams argument if provided explicitly`
- ✔ `respects DEV_COUNTRY environment variable when no query override is present`
- ✔ `respects dev override cookie when no query param or env var is present`
- ✔ `infers country from system timezone in development`
- ✔ `falls back to US when timezone is unmapped and no other signals exist`
- ✔ `strictly ignores ?country=XX query override in production`
- ✔ `strictly ignores DEV_COUNTRY environment variable in production`
- ✔ `prioritizes x-vercel-ip-country edge header`
- ✔ `ignores spoofed cf-ipcountry by default and ignores x-vercel-ip-country when TRUST_CLOUDFLARE_HEADERS=true outside Vercel`
- ✔ `supports downstream x-bookarium-country header when allowProxyHeader is enabled and rejects it when disabled`
- ✔ `falls back to cookie if no edge IP headers exist in production`
- ✔ `defaults to US when zero signals exist in production`
- ✔ `ignores spoofed cf-ipcountry when running on Vercel and supports allowCookieFallback: false`
- ✔ `resolves SSR header and cookie stores cleanly via resolveCountryFromHeaderAndCookieStore`
- ✔ `Batch B (SEC-7): maps anonymous/Tor proxy codes (T1, A1, A2) explicitly to XX (LIFE_70) instead of failing open to US`

</details>

<details>
<summary><b><code>src/lib/cover-palette.test.ts</code></b> (6 tests)</summary>

- ✔ `converts between RGB and HSL accurately and computes WCAG relative luminance`
- ✔ `returns null for invalid, transparent, monochrome B&W, or speck-only pixel buffers`
- ✔ `produces Light ink and brighter Dark/Sepia glow variants for distinct two-tone covers`
- ✔ `compresses vividness gaps so quiet vintage bindings get higher intensity than neon covers`
- ✔ `extracts and memoizes palettes from loaded HTMLImageElement canvases and fails closed cleanly on errors`
- ✔ `evicts oldest entries cleanly once cache reaches MAX_COVER_PALETTE_CACHE_ENTRIES`

</details>

<details>
<summary><b><code>src/lib/dictionary-lookup.test.ts</code></b> (4 tests)</summary>

- ✔ `gates English vs non-English book languages accurately`
- ✔ `extracts single words cleanly and rejects multi-word phrases, numbers, or punctuation`
- ✔ `derives 1–2 letter shard prefixes and archaic/inflected English lemma candidates`
- ✔ `resolves definitions from R2 shard ahead of CLASSIC_ARCHAIC_GLOSSARY and falls back cleanly`

</details>

<details>
<summary><b><code>src/lib/epub/epub-pagination.test.ts</code></b> (5 tests)</summary>

- ✔ `extracts normalized inline prose while excluding nonProse subtrees`
- ✔ `collects blocks recursively through div/section containers and preserves visual plates`
- ✔ `splits single-file HTML-ZIP block streams on top-level h1/h2 headings`
- ✔ `paginates rich blocks and computes cumulative ChapterSection coordinates`
- ✔ `indexes epub-* fragment IDs and sourceDocPath coordinates across chapters and pages`

</details>

<details>
<summary><b><code>src/lib/epub/epub-reader.test.ts</code></b> (13 tests)</summary>

- ✔ `parses EPUB3 spine, TOC labels, raster blob URLs, MathML, and SVG while stripping XSS sinks`
- ✔ `splits single-file HTML-ZIP archives on H1/H2 headings and preserves plate-only sections`
- ✔ `rejects oversized compressed payloads and directory traversal entries`
- ✔ `supports EPUB2 NCX TOCs, OPF discovery fallbacks, empty-spine fallback, and multi-page pagination`
- ✔ `unwraps unknown wrappers, flattens nested sections, detects inline equations, and revokes blobs on empty-chapter errors`
- ✔ `rejects Windows drive paths, duplicate entries, STORE size mismatches, caps spine items, isolates namespaces, and verifies raster magic bytes`
- ✔ `rejects DEFLATE entries whose unpacked byte length disagrees with Central Directory originalSize and caps DOM depth at MAX_ARCHIVE_DOM_DEPTH`
- ✔ `rejects case-insensitive duplicate entries and unsupported ZIP compression methods`
- ✔ `falls back to HTML parsing on malformed XHTML parsererror and sanitizes MathML namespaces/attributes`
- ✔ `resolves safe intra-archive href links, sets sourceDocPath, rejects external schemes, and honors AbortSignal`
- ✔ `Batch C (SEC-M5, SEC-L6, SEC-L7): enforces streaming DEFLATE ratio ceiling, caps OPF-less spine items, and isolates XML namespaces`
- ✔ `handles short non-ZIP buffers, corrupt Central Directory metadata, null/leading-slash paths, empty/multi-slice entries, and inline equation heuristics`
- ✔ `hits exact 0-hit guards for hash-only src, missing EOCD, missing DOMParser, comments, invalid ids, and missing manifest items`

</details>

<details>
<summary><b><code>src/lib/epub/export-rich-formats.test.ts</code></b> (5 tests)</summary>

- ✔ `converts HTML-ZIP / EPUB archives to standalone Day/Sepia/Dark HTML with inline raster Base64 images and zero script tags`
- ✔ `converts HTML-ZIP archive into a valid EPUB 3 package with uncompressed mimetype and embedded images`
- ✔ `supports light/dark themes, authorNames & empty metadata defaults, EPUB fallbackLanguage, and repeated image cache hits`
- ✔ `embeds png, gif, webp, and jpeg images with matching OPF media types when building EPUB 3`
- ✔ `Batch C (SEC-L7): strips internal data-epub-target-doc attributes from exported HTML and EPUB files`

</details>

<details>
<summary><b><code>src/lib/fellowship-mutations.test.ts</code></b> (6 tests)</summary>

- ✔ `validates handles, blocks self-invites, and inserts circles via invite_scholar_by_username RPC`
- ✔ `guards respondToCircleInvite rollback by epoch and never resurrects deleted circles on partial removeFellow failure`
- ✔ `creates, accepts, and leaves symposium sessions cleanly while pruning fellow annotations`
- ✔ `maps invite RPC status error codes and rolls back accept/remove failures cleanly`
- ✔ `Batch D (F-09.2): normalizes P0001 rate-limit and 24h post-decline cooldown errors on createSymposiumInvite`
- ✔ `covers legacy profile fallback error, optimistic offline circle/symposium creation, and invite/accept/leave rollback paths`

</details>

<details>
<summary><b><code>src/lib/gutenberg/export-epub.test.ts</code></b> (2 tests)</summary>

- ✔ `packages a valid EPUB 3 archive with uncompressed first-entry mimetype, Dublin Core OPF, nav, toc.ncx, and closing Bookarium colophon`
- ✔ `supports PNG cover artwork and omits cover entries cleanly when absent`

</details>

<details>
<summary><b><code>src/lib/gutenberg/export-html.test.ts</code></b> (4 tests)</summary>

- ✔ `generates a complete standalone HTML5 edition with Bookarium metadata, linked TOC, dark CSS, and closing attribution`
- ✔ `embeds valid JPEG and multi-chunk PNG cover assets cleanly as Base64 data URIs`
- ✔ `omits invalid, empty, or unsupported cover MIME types cleanly without failing`
- ✔ `seeds initial CSS radio theme from Bookarium website theme (light/sepia/dark) with zero-JS switcher`

</details>

<details>
<summary><b><code>src/lib/gutenberg/export-shared.test.ts</code></b> (10 tests)</summary>

- ✔ `builds sanitized deterministic filenames across .txt, .html, and .epub`
- ✔ `falls back to bookarium-pg<id> for empty/non-Latin titles and clamps invalid IDs`
- ✔ `escapes XML special characters in a single pass without double-escaping`
- ✔ `normalizes valid BCP-47 tags and falls back to en on empty or malformed values`
- ✔ `converts Gutenberg italic wrappers into escaped <em> spans while preserving snake_case`
- ✔ `renders paragraphs, scene breaks, verse stanzas, and ASCII tables into well-formed XHTML`
- ✔ `returns empty string when body has only whitespace`
- ✔ `prepares chapters with italics preserved, deduplicated subjects, translators, and PG license detection`
- ✔ `falls back cleanly to Anonymous and authorNames when structured authors are empty`
- ✔ `validates binary export cover assets and renders standardized XHTML title page and chapter headers`

</details>

<details>
<summary><b><code>src/lib/gutenberg/metadata.test.ts</code></b> (2 tests)</summary>

- ✔ `extracts Title and Author directly from Gutenberg header preamble`
- ✔ `normalizes language names to standard codes`

</details>

<details>
<summary><b><code>src/lib/gutenberg/pagination.test.ts</code></b> (5 tests)</summary>

- ✔ `correctly calculates reading time based on 200 WPM`
- ✔ `calculates dynamic characters per page scaled by font size`
- ✔ `calculates true continuous volume page spreads`
- ✔ `paginates chapter content snapping cleanly to sentence and word boundaries without splitting words`
- ✔ `caches and retrieves paginated chapter content with clearPaginationCache support`

</details>

<details>
<summary><b><code>src/lib/gutenberg/passages.test.ts</code></b> (15 tests)</summary>

- ✔ `returns empty array on empty or invalid text`
- ✔ `extracts opening lines and authentic quote passages from full book text`
- ✔ `extracts passages from a 5-chapter book across narrative arc`
- ✔ `extracts passages from a 3-chapter and 2-chapter book`
- ✔ `extracts passages from a single-chapter un-segmented text by paragraph chunks`
- ✔ `filters out Distributed Proofreading and Transcriber boilerplate in Newest Releases`
- ✔ `does not duplicate opening line into secondary or tertiary quotes on short chapters`
- ✔ `filters out ASCII divider rules, framed copyright colophons, and underscore blank lines (reproducing book #79835)`
- ✔ `rejects quoted blanks and horizontal dividers in unsegmented single-text books`
- ✔ `extracts up to maxPassages (10–16) spreads when maxPassages > 5 across multi-chapter and compact books`
- ✔ `truncates long passages cleanly at sentence boundaries or whole-word boundaries without splitting words in half`
- ✔ `dynamically packs left, right, and cover quotes within line budgets, promotes shorter tertiary candidates, and deduplicates across pages`
- ✔ `filters Distributed Proofreading colophons, ASCII dividers, copyright blocks, footnotes, and low-letter noise`
- ✔ `splits Chapter II midpoint paragraphs on 2-chapter volumes with >= 2 paragraphs so Chapter II and Act III quotes differ`
- ✔ `handles adversarial 5,000-char unclosed quote sequences in linear time without ReDoS stall`

</details>

<details>
<summary><b><code>src/lib/gutenberg/reflow.test.ts</code></b> (6 tests)</summary>

- ✔ `reflows single-newline Gutenberg hard wraps while preserving double newlines`
- ✔ `reflows standard Gutenberg paragraphs that have 4-space first-line indentation`
- ✔ `preserves indented verse and poetry lines during reflow`
- ✔ `preserves alternating-indent poetry and unindented short-line stanzas while unwrapping 70-column hanging-indent dramatic prose speeches`
- ✔ `converts 2-hyphen prose dashes to em-dashes and strips _italic_ wrappers while preserving Victorian redacted blanks, snake_case, and ASCII tables`
- ✔ `preserves _italic_ markers when opted in and splits italic segments cleanly`

</details>

<details>
<summary><b><code>src/lib/gutenberg/segmentation.test.ts</code></b> (23 tests)</summary>

- ✔ `returns empty array on null or undefined input`
- ✔ `falls back cleanly to Complete Volume for unformatted single-block text`
- ✔ `prepends verbatim 1.E.1 preamble to Complete Volume (index 0) and appends verbatim Colophon & License at index 1 on single-section books without shifting Complete Volume index`
- ✔ `parses structured Project Gutenberg eBook into preamble, chapters, and license colophon`
- ✔ `suppresses front-matter Table of Contents cluster lines from becoming empty duplicate chapters`
- ✔ `parses short story anthologies with front-matter CONTENTS lists into individual story sections`
- ✔ `parses books formatted with standalone Roman numerals (such as The Great Gatsby)`
- ✔ `parses multi-work anthologies with standalone titles and footnote brackets (e.g. Book 831 Four Arthurian Romances)`
- ✔ `parses complex TOC without catastrophic backtracking or thread lock`
- ✔ `parses books formatted with dotted Roman numerals and subtitle lines (such as The Time Machine)`
- ✔ `suppresses single-digit front-matter TOC items with subtitles and enriches body chapter titles (such as Jules Verne)`
- ✔ `preserves repeated chapter numbers across multi-part books`
- ✔ `harvests subtitles from Roman and Arabic numeral front-matter TOC lists and attaches them to chapters`
- ✔ `harvests body subtitles when chapter headings have standalone subtitle lines without a TOC`
- ✔ `deduplicates analytical/descriptive front-matter TOC entries with multi-line synopses`
- ✔ `protects real chapters from suppression when referenced elsewhere in body narrative or footnotes`
- ✔ `segments books with spelled-out chapter numbers or Stave/Letter divisions via Strategy 1B while ignoring isolated mid-book letters`
- ✔ `strips duplicate leading chapter headings and absorbed subtitles for display while preserving non-duplicate opening lines`
- ✔ `strips underscore italic markers by default while preserving them when preserveItalicMarkers is enabled`
- ✔ `completes segmentation in linear time on adversarial blank-line sequences (ReDoS guard)`
- ✔ `formats display slices by stripping leading chapter headings only when a banner is active`
- ✔ `prunes front-matter TOC entries matching multiple later body headings linearly without losing body sections`
- ✔ `completes adversarial 25,000-char blank/newline payloads in linear time without backtracking`

</details>

<details>
<summary><b><code>src/lib/gutenberg-parser.test.ts</code></b> (2 tests)</summary>

- ✔ `re-exports all core Gutenberg subsystems and functions without regression`
- ✔ `delegates parsing correctly through the facade`

</details>

<details>
<summary><b><code>src/lib/in-book-search.test.ts</code></b> (11 tests)</summary>

- ✔ `returns empty result when chapters array is empty or undefined`
- ✔ `returns empty result when search query is empty, whitespace, or less than 2 chars`
- ✔ `finds exact case-insensitive matches across chapters`
- ✔ `finds phrase matches preserving surrounding context and pagination coordinates`
- ✔ `safely handles regex special characters and punctuation in query`
- ✔ `handles diacritic normalization fallback`
- ✔ `caps matches to maxResults limit`
- ✔ `safely skips chapters with null or empty content`
- ✔ `caps matches to maxResults when using diacritic fallback`
- ✔ `matches canonical typography variations such as -- vs — and straight vs curly quotes`
- ✔ `reuses WeakMap-cached lowercase page index across repeated searches on identical chapter arrays`

</details>

<details>
<summary><b><code>src/lib/markdown-negotiation.test.ts</code></b> (8 tests)</summary>

- ✔ `returns false for missing, empty, HTML-only, and wildcard headers`
- ✔ `returns true for explicit text/markdown with equal or higher q-weight than HTML`
- ✔ `returns false when HTML has higher q-weight or text/markdown q is 0 or malformed`
- ✔ `recognizes all exact (app) routes, trailing slashes, dynamic reader/profile routes, and /api prefixes`
- ✔ `rejects unknown paths and malformed dynamic segments`
- ✔ `sets, appends, and deduplicates Vary tokens case-insensitively`
- ✔ `builds home Markdown document with canonical links and normalized origin`
- ✔ `builds static non-reflecting 404 Markdown document with recovery links`

</details>

<details>
<summary><b><code>src/lib/notebook-export.test.ts</code></b> (5 tests)</summary>

- ✔ `builds deterministic filenames with UTC ISO dates`
- ✔ `excludes fellow symposium marginalia by default and includes it only on explicit opt-in`
- ✔ `normalizes CRLF/control chars, prefixes every Markdown quote line, escapes angle brackets, and emits canonical share links`
- ✔ `emits sandboxed standalone HTML with strict CSP, zero <script> tags, XML escaping, and theme seeding`
- ✔ `formats plain-text archival citations and delegates Blob download cleanly`

</details>

<details>
<summary><b><code>src/lib/notebook-sorting.test.ts</code></b> (3 tests)</summary>

- ✔ `decomposes and resolves volume and chronological sort options`
- ✔ `filters, groups by volume, and sorts notebook annotations chronologically and by volume group`
- ✔ `handles every volume/chronological sort option and fallback branch`

</details>

<details>
<summary><b><code>src/lib/offline-cover-cache.test.ts</code></b> (12 tests)</summary>

- ✔ `reuses pinned object URLs and skips pinned entries during LRU eviction`
- ✔ `validates raster magic bytes and evicts expired/overflow cover_cache records`
- ✔ `patches offline book cover byteSize and notifies listeners`
- ✔ `warms covers cleanly, skips 429 cooldowns, and resets warm state`
- ✔ `aborts queue drain offline, falls back on invalid Retry-After header, rejects non-raster blobs, and survives IDB write errors`
- ✔ `guards getAll() behind count(), refreshes stale LRU cachedAt, and clears non-pinned covers via clearCoverCache()`
- ✔ `Batch C (SEC-M6): resetCoverWarmState aborts in-flight fetch and discards stale resolved blobs across epoch boundaries`
- ✔ `handles 429 cooldown, invalid HTML/SVG content-type, missing stores, and clearCoverCache fallback`
- ✔ `evicts oldest covers beyond maxCachedCovers, falls back to getAll in clearCoverCache, and patches valid online covers`
- ✔ `hits exact 0-hit IDB error callbacks, missing count/openCursor/getAll fallbacks, and offline/invalid fetchAndPatchOfflineCover guards`
- ✔ `hits exact 0-hit warmedCoverIds LRU eviction, memory cache miss, missing store put guard, and offline warm queue clear`
- ✔ `keeps pinned slots when memory cache is saturated and survives synchronous db.transaction throws across read/write/overflow paths`

</details>

<details>
<summary><b><code>src/lib/offline-storage.test.ts</code></b> (30 tests)</summary>

- ✔ `saves book text to offline storage`
- ✔ `retrieves offline book text correctly`
- ✔ `returns null when book is not offline`
- ✔ `checks if a book is offline`
- ✔ `removes offline book`
- ✔ `fetches all offline book IDs`
- ✔ `retrieves all offline books metadata without returning full text payloads and self-heals authors`
- ✔ `clears all offline books`
- ✔ `returns storage quota metrics from navigator.storage.estimate`
- ✔ `evicts oldest downloaded books first to free requested space`
- ✔ `clears transient cover_cache before evicting user-downloaded offline_books and reuses singleton openDB()`
- ✔ `returns null from getStorageQuota when storage API is unavailable or throws`
- ✔ `returns 0 freed bytes when offline store is empty or eviction fails`
- ✔ `triggers pre-emptive eviction during saveOfflineBook when storage buffer is low`
- ✔ `recovers from QuotaExceededError by evicting emergency space and retrying`
- ✔ `throws error when QuotaExceededError cannot free sufficient space`
- ✔ `returns empty array from getOfflineBookIds when store error occurs`
- ✔ `covers database upgrade, transaction/request error handlers, and missing IndexedDB fallbacks`
- ✔ `updates offline book authors when stored record has missing or placeholder authors`
- ✔ `persists and retrieves coverBlobs with patch and self-healing support`
- ✔ `persists mirror-agnostic cover_cache LRU entries, expires stale TTL entries, warms cleanly with 429 cooldown, and clears on wipe`
- ✔ `reads offline_books and cover_cache in one transaction inside getOfflineBookCover and handles legacy schemas`
- ✔ `evicts oldest cover_cache entries beyond MAX_CACHED_COVERS, refreshes changed coverBlob URLs, and skips offline warm queue`
- ✔ `invokes registered cache reset listeners on clearAllOfflineBooks, coalesces batched notifications, and avoids byteSize double-counting on cover re-patch`
- ✔ `evicts oldest coverObjectUrlCache entries via FIFO-LRU with URL.revokeObjectURL and ignores HTML or >2MiB cover responses`
- ✔ `pins offline book covers against transient LRU eviction and promotes reads on getMemoryCachedCoverUrl`
- ✔ `supports cursor enumeration, GB limit formatting, persisted() fallback, and requestPersistentOfflineStorage()`
- ✔ `persists and round-trips subjects, bookshelves, and languages metadata across getAllOfflineBooks() and getAllOfflineBookMetas()`
- ✔ `throws OfflineStorageLimitError when saveOfflineBook exceeds maxStorageBytes, handles onblocked, cursor errors, and clearAllOfflineBooks failures`
- ✔ `patches placeholder authors via patchOfflineBookAuthors while preserving authentic authors`

</details>

<details>
<summary><b><code>src/lib/og-card-renderer.test.ts</code></b> (4 tests)</summary>

- ✔ `emits 24h cached 307 canonical share-card redirects anchored to canonical origin`
- ✔ `builds consistent Satori archival shell, header, and footer element trees`
- ✔ `renders once, populates isolate cache, replays cached bytes cleanly, and coalesces in-flight promises`
- ✔ `cancels unread original ImageResponse stream after cloning PNG bytes`

</details>

<details>
<summary><b><code>src/lib/profile-card-export.test.ts</code></b> (6 tests)</summary>

- ✔ `derives monogram initials cleanly across full names, single handles, and missing values`
- ✔ `builds at most 4 privacy-gated scholar metric pills respecting visibility toggles`
- ✔ `encodes visual-only share tokens bound to normalized handle and rejects cross-handle replays or tampering`
- ✔ `builds canonical share URLs and literary share copy with motto excerpt or default fallback`
- ✔ `renders Scholar Sanctuary 1200x630 canvas with monogram seal, motto attribution, and stats pills`
- ✔ `renders fallback literary copy and hides stat pills when includeStats is false`

</details>

<details>
<summary><b><code>src/lib/public-profile-queries.test.ts</code></b> (4 tests)</summary>

- ✔ `normalizes handles without throwing on malformed percent encodings and validates handle syntax`
- ✔ `resolves shelf visibility flags and filters public shelves safely`
- ✔ `uses get_public_profile_by_username RPC when available, honors strict RPC errors, and neutralizes ILIKE wildcards`
- ✔ `resolves public reading habits via RPC with legacy table fallback`

</details>

<details>
<summary><b><code>src/lib/r2-client.test.ts</code></b> (20 tests)</summary>

- ✔ `validates R2 env configuration and rejects malformed account IDs or bucket names`
- ✔ `generates deterministic AWS Signature V4 GET request headers for private R2 paths`
- ✔ `detects HTML error interstitials by content-type or leading markup snippet`
- ✔ `fetches cover bytes cleanly from R2 and fails closed on 404, redirects, HTML, and oversize`
- ✔ `fetches and decompresses .txt.gz book payloads while guarding invalid or corrupt bodies`
- ✔ `guards pre-aborted signals, empty or oversized streams, and null-body arrayBuffer fallbacks`
- ✔ `signs HEAD requests cleanly and probes cover existence via headR2CoverExists without downloading JPEG bytes`
- ✔ `aborts signed R2 fetches on request timeout, mid-flight AbortSignal, and stream read errors`
- ✔ `streams validated .epub and .html.zip archives from R2 and enforces ZIP magic bytes, headers, and byte limits`
- ✔ `stitches split ZIP headers across stream pulls, detects mid-stream limits, and supports stream cancellation`
- ✔ `probes R2 fallback archive formats in preference order via headR2AvailableArchiveFormat`
- ✔ `cancels unread error bodies, keeps externalSignal live during archive streaming, and enforces per-chunk idle timeouts`
- ✔ `enforces isAllowedR2EndpointUrl SSRF allowlist and rejects non-JPEG cover payloads`
- ✔ `fetchR2BookTextStream validates gzip magic and non-HTML text before streaming and respects maxCacheChars`
- ✔ `rejects non-R2 endpoints during request signing and rejects HTML/empty/whitespace gzip payloads`
- ✔ `logs sanitized structured JSON on R2 upstream HTTP errors without leaking signed URLs or secrets`
- ✔ `Batch D (SEC-M8): fetchR2BookTextStream enforces idle timeout and externalSignal abort teardown`
- ✔ `fetchR2DictionaryShard validates prefix, enforces decompression cap & plain-object JSON, and handles not_found/unconfigured`
- ✔ `covers fetchR2BookTextStream payload validations, onCompleteText callback, stream idle timeout/cancel, and dictionary prefix/env guards`
- ✔ `hits exact 0-hit endpoint, full-stream close, idle timeout, abort, and dictionary timeout paths`

</details>

<details>
<summary><b><code>src/lib/reader-annotator.test.ts</code></b> (34 tests)</summary>

- ✔ `returns empty array when text or annotations are empty`
- ✔ `returns empty array when no annotations match the text`
- ✔ `matches single annotation with exact coordinates`
- ✔ `sorts multiple disjoint annotations in start order`
- ✔ `resolves overlapping annotations by prioritizing earlier non-overlapping spans`
- ✔ `captures multiple occurrences of the same phrase`
- ✔ `preserves both selfAnnotation and fellowAnnotation when identical text is highlighted`
- ✔ `splits intervals at exact boundaries when fellow annotation extends beyond self annotation`
- ✔ `splits intervals when self annotation starts first and fellow overlaps beyond`
- ✔ `returns false when books or chapters differ`
- ✔ `returns true when selectedText matches exactly or as substring`
- ✔ `returns false when text passages do not overlap`
- ✔ `returns exact match structure when passages are identical`
- ✔ `identifies sub-span when personal text contains fellow text`
- ✔ `identifies sub-span when fellow text contains personal text`
- ✔ `merges overlapping own and fellow annotations into a single unified item`
- ✔ `preserves standalone fellow annotations that do not overlap with own notes`
- ✔ `matches legacy annotations containing ASCII -- dashes, _italic_ underscores, hard newlines, and straight quotes against reflowed text`
- ✔ `highlights legacy annotations in computeAnnotationSpans and detects Fellow overlaps across -- and — differences`
- ✔ `finds exact matching own annotation`
- ✔ `finds substring overlapping own annotation`
- ✔ `returns undefined when bookId or chapter differs`
- ✔ `filters "mine" and attaches pairedFellowAnnotation when overlapping`
- ✔ `filters "fellows" and attaches matchingOwnAnnotation when overlapping`
- ✔ `pairs and deduplicates overlapping items under "all"`
- ✔ `matches boundary-straddling highlights split across virtual page breaks`
- ✔ `normalizes curly single quotes, padded needles, empty text guards, and symmetric quote overlap containment`
- ✔ `resolves initial offsets, snaps word boundaries, and expands abbreviation-safe sentence and paragraph spans`
- ✔ `handles separator-heavy boundary snapping, clamping bounds, sentence chaining, and CRLF paragraphs`
- ✔ `resolves exact reflowed page preferring preferredPage before falling back across virtual pages`
- ✔ `computes monotonic high-water Spoiler Shield boundary and gates fellow annotations strictly`
- ✔ `resolves wrapped canonical sentences and disambiguates duplicate sentences using preferredStartRatio`
- ✔ `partitions slices against active speech spans cleanly across non-overlapping, partial, and contained ranges`
- ✔ `Batch C (SEC-L8): clearCanonicalIndexMapCache executes cleanly and subsequent canonical lookups remain accurate`

</details>

<details>
<summary><b><code>src/lib/reader-bookmark-geometry.test.ts</code></b> (13 tests)</summary>

- ✔ `collects contiguous text segments while excluding fellow scholar highlight badges`
- ✔ `returns null when needle or haystack is empty or needle is not found`
- ✔ `selects the occurrence closest to targetRatio when needle appears multiple times`
- ✔ `extracts row text and resolves row spans using range bounding rects`
- ✔ `returns undefined or null gracefully when targetRow <= 0 or range measurement is empty`
- ✔ `disambiguates duplicate phrases on the same page by picking the occurrence closest to fallbackRow`
- ✔ `resolves legacy bookmark_text containing -- dashes and _italic_ wrappers against reflowed content`
- ✔ `falls back to nearest row slice in extractRowTextFromElement when targetRow falls in an inter-line gap`
- ✔ `hits exact 0-hit source-to-DOM whitespace/mismatch alignment, null-rect binary search abort, and rightward neighbor fallback`
- ✔ `resolves row-snapped DOM client points, steps vertically by row, and aligns source-to-DOM endpoint rects around fellow badges`
- ✔ `returns 0 near scroll top, maps geometric visible lines, and falls back proportionally without layout rects`
- ✔ `handles empty segments, out-of-range offsets, and throwing Range.getBoundingClientRect gracefully`
- ✔ `covers missing TreeWalker/createRange guards, empty row span, whitespace row slice, leftward neighbor fallback, and caretRangeFromPoint`

</details>

<details>
<summary><b><code>src/lib/reader-selection-bounds.test.ts</code></b> (10 tests)</summary>

- ✔ `exposes canonical selection length limits`
- ✔ `snaps start and end offsets to whole-word boundaries across spaces and em-dashes`
- ✔ `handles trailing and leading whitespace safely`
- ✔ `steps start and end boundaries left and right by one word`
- ✔ `enforces maxLength and refuses stepping past document edges`
- ✔ `respects literary abbreviations, initials, ellipses, and closing quote wrappers`
- ✔ `clamps oversized sentence expansions cleanly to maxLength`
- ✔ `expands to paragraph breaks and appends the next paragraph on repeat trigger`
- ✔ `returns original bounds on empty text`
- ✔ `steps start boundary backward/forward and clamps single-word & short selections cleanly`

</details>

<details>
<summary><b><code>src/lib/reader-session-coordinates.test.ts</code></b> (8 tests)</summary>

- ✔ `compares reading coordinates lexicographically`
- ✔ `resolves reflowed coordinates by bookmarkText and formats resume notices`
- ✔ `adopts newer or bookmarkText-enriched incoming positions only`
- ✔ `computes adjacent page previews across chapter boundaries in paginated mode only`
- ✔ `aligns dual-page spread coordinates to chapter-aligned odd/even pairs`
- ✔ `persists right-leaf targetChapterPage and targetGlobalPage when pinning bookmarks`
- ✔ `computes volume progress, directions, page jumps, and bookmark transitions`
- ✔ `deduplicates unchanged restores and builds save payloads when dirty`

</details>

<details>
<summary><b><code>src/lib/reading-analytics.test.ts</code></b> (25 tests)</summary>

- ✔ `formats a date to YYYY-MM-DD`
- ✔ `pads single-digit month and day with zeros`
- ✔ `returns zeroes when activeDates is empty`
- ✔ `filters out invalid date strings`
- ✔ `calculates 1-day streak when user has only read today`
- ✔ `preserves grace period streak if user read yesterday but not yet today`
- ✔ `breaks current streak to 0 if neither today nor yesterday was active`
- ✔ `accurately calculates consecutive streaks and longest historical streak`
- ✔ `handles deduplication and arbitrary sorting order`
- ✔ `populates 7 days of weekActivity ending with today`
- ✔ `returns "0 min" for zero or negative values`
- ✔ `returns "< 1 min" for durations under 60 seconds`
- ✔ `returns minutes for durations between 1 and 59 minutes`
- ✔ `returns decimal hours for durations between 1 and 10 hours`
- ✔ `returns rounded hours for large durations`
- ✔ `handles zero completed books`
- ✔ `clamps target to at least 1`
- ✔ `calculates accurate percentages and remaining counts`
- ✔ `marks isCompleted as true and caps percent at 100 when target is met or exceeded`
- ✔ `returns 0 when both maps are undefined or empty`
- ✔ `deduplicates finished statuses and >= 100% progress entries`
- ✔ `returns null when neither habitRow nor fallback is provided`
- ✔ `resolves online habitRow and merges localCompletedBooksCount when provided`
- ✔ `preserves explicit current_streak, longest_streak, active_days, and remote completed_books_count for visitor views`
- ✔ `resolves offline local fallback when habitRow is null`

</details>

<details>
<summary><b><code>src/lib/reading-card-export.test.ts</code></b> (10 tests)</summary>

- ✔ `returns empty array for empty or whitespace-only text`
- ✔ `wraps words across multiple lines within maxWidth and truncates with ellipsis when exceeding maxLines`
- ✔ `keeps a single short line intact without truncation`
- ✔ `returns false when canvas 2d context is unavailable`
- ✔ `renders archival bookplate card with reading progress bar across light, sepia, and dark themes`
- ✔ `resolves with a PNG Blob when canvas.toBlob succeeds`
- ✔ `resolves with null when canvas.toBlob is missing or throws`
- ✔ `formats share text with or without reading progress`
- ✔ `builds all 8 zero-key social platform Web Intent URLs`
- ✔ `roundtrips light, sepia, and dark themes with or without progress and rejects tampered or cross-book tokens`

</details>

<details>
<summary><b><code>src/lib/safe-storage.test.ts</code></b> (10 tests)</summary>

- ✔ `delegates getItem, setItem, and removeItem to window.localStorage`
- ✔ `gracefully handles exceptions in window.localStorage.getItem`
- ✔ `gracefully handles QuotaExceededError in window.localStorage.setItem`
- ✔ `gracefully handles exceptions in window.localStorage.removeItem`
- ✔ `returns null on getItem without throwing or referencing window`
- ✔ `acts as a safe no-op on setItem without throwing`
- ✔ `acts as a safe no-op on removeItem without throwing`
- ✔ `returns ; Secure only on active https origins`
- ✔ `extracts decoded cookie values using exact prefix boundaries and handles malformed encoding or SSR safely`
- ✔ `detects QuotaExceededError variants, compacts transient caches on retry, and dispatches throttled warning on persistent failure`

</details>

<details>
<summary><b><code>src/lib/scroll-utils.test.ts</code></b> (19 tests)</summary>

- ✔ `returns false when element does not exist in DOM`
- ✔ `does not scroll when element top is already comfortably in view`
- ✔ `scrolls smoothly to element when top is scrolled off-screen above viewport`
- ✔ `scrolls smoothly to element when top is far below the threshold ratio`
- ✔ `clamps targetY to minimum 0 if target position is negative`
- ✔ `uses instant scroll behavior in smartScrollToContent when prefers-reduced-motion matches`
- ✔ `translates vertical wheel events to horizontal scroll`
- ✔ `ignores horizontal wheel events with dominant deltaX`
- ✔ `pans scrollLeft during mouse drag and suppresses click when drag exceeds threshold`
- ✔ `allows button click to fire when movement is within threshold (stationary click)`
- ✔ `ignores secondary and tertiary mouse buttons`
- ✔ `cleans up listeners on returned cleanup invocation`
- ✔ `forwards pointermove/mousemove and single-touch events, calls preventDefault when cancelable, and cleans up all listeners symmetrically`
- ✔ `supports multi-touch forwarding, passive/non-preventing touchmove, pointercancel exclusion, and SSR guard`
- ✔ `re-exports exact referential bindings from tab-scrubber for backward compatibility`
- ✔ `preserves and synchronously restores window.scrollY if a DOM mutation shifts the scroll offset immediately`
- ✔ `restores scroll position on requestAnimationFrame if a shift occurs in the next tick`
- ✔ `does not invoke window.scrollTo if scroll position remains completely stable`
- ✔ `safely runs action without error when window is undefined (SSR)`

</details>

<details>
<summary><b><code>src/lib/seo-hubs.test.ts</code></b> (8 tests)</summary>

- ✔ `registers all 32 curated genres and 20 languages with unique slugs and reader-focused metadata`
- ✔ `resolves highest-specificity genre hubs from book subjects/bookshelves and maps BCP-47 locales`
- ✔ `builds valid CollectionPage + BreadcrumbList structured data for hubs`
- ✔ `registers ERA_HUBS, POPULAR_HUB, MAX_HUB_PAGE, and canonical author slug normalization helpers`
- ✔ `pickVerifiedAuthorsForBooks projects only matching minimal author hub entries`
- ✔ `parseBoundedHubPage validates integer page bounds strictly within 1..MAX_HUB_PAGE`
- ✔ `buildDiscoveryPageMetadata supports default and absolute titles, custom locale, and ogAlt`
- ✔ `formatEraYearRange formats BCE ranges cleanly and selectHubSiblingEntries keeps active slug included`

</details>

<details>
<summary><b><code>src/lib/server-data-cache.test.ts</code></b> (2 tests)</summary>

- ✔ `invokes underlying callback cleanly under VITEST without requiring incrementalCache store`
- ✔ `uses unstable_cache invoker outside VITEST and falls back cleanly only when incrementalCache is missing`

</details>

<details>
<summary><b><code>src/lib/server-error-reporter.test.ts</code></b> (4 tests)</summary>

- ✔ `strips query strings and hashes and sanitizes error messages`
- ✔ `validates webhook URLs strictly to public HTTPS hosts without credentials`
- ✔ `enforces per-fingerprint 15m cooldown, evicts oldest fingerprints past 256 entries, and enforces global 3/15m ceiling`
- ✔ `logs sanitized JSON and dispatches webhook only when configured and safe`

</details>

<details>
<summary><b><code>src/lib/server-rsc-nav.test.ts</code></b> (3 tests)</summary>

- ✔ `returns true when Next.js RSC or prefetch headers are present`
- ✔ `returns false for standard document HTML requests or outside request scope`
- ✔ `detects Service Worker precache requests via x-bookarium-sw-precache header`

</details>

<details>
<summary><b><code>src/lib/session-device-parser.test.ts</code></b> (6 tests)</summary>

- ✔ `identifies desktop browsers and platforms accurately`
- ✔ `identifies mobile and tablet user agents and handles empty strings gracefully`
- ✔ `masks public IPv4, IPv4-mapped IPv6, and already-masked IPv4 inputs idempotently`
- ✔ `masks IPv6 addresses to /48 prefix and preserves already-masked IPv6 values`
- ✔ `labels loopback addresses locally and returns null for empty or invalid values`
- ✔ `formats valid ISO timestamps and falls back to Unknown for invalid dates`

</details>

<details>
<summary><b><code>src/lib/share-card-primitives.test.ts</code></b> (5 tests)</summary>

- ✔ `wraps text lines cleanly and truncates overflow with ellipsis at maxLines`
- ✔ `draws archival borders, corner ornaments, and footer bar cleanly onto 1200x630 canvas`
- ✔ `guards unsafe jsdom canvas getContext and throwing toBlob exports gracefully`
- ✔ `encodes Base64URL payloads, verifies salted signatures, and maps theme codes safely`
- ✔ `builds encoded Web Intent URLs for all 8 supported platforms`

</details>

<details>
<summary><b><code>src/lib/shelf-recommendations.test.ts</code></b> (3 tests)</summary>

- ✔ `returns null when shelf and favorites are empty or only contain negatively rated books`
- ✔ `infers top 2 canonical GENRE_HUBS facets with engagement weighting and <=2 star dampening`
- ✔ `excludes known volumes, caps repeated authors at 2, and breaks ties deterministically by id ASC`

</details>

<details>
<summary><b><code>src/lib/smart-search.test.ts</code></b> (25 tests)</summary>

- ✔ `should return empty string for null, undefined, or empty inputs`
- ✔ `should lowercase text`
- ✔ `should strip diacritics and accents`
- ✔ `should replace punctuation with single spaces and trim`
- ✔ `should return empty array for empty queries`
- ✔ `should split multi-word query into normalized tokens`
- ✔ `should return true for empty or whitespace query`
- ✔ `should match single exact and partial words`
- ✔ `should match multi-word query in natural order`
- ✔ `should match multi-word query in REVERSE / arbitrary word order`
- ✔ `should return false if any token is missing from haystack or haystack is empty`
- ✔ `should return all books when query is empty or blank`
- ✔ `should filter by title`
- ✔ `should filter by author name`
- ✔ `should filter with title + author in mixed / arbitrary word order`
- ✔ `should filter by subject / genre`
- ✔ `should filter by bookshelf tag`
- ✔ `should filter with diacritics / accent variations`
- ✔ `should filter cleanly by exact #ID (including 1-digit and multi-ID queries) without matching partial IDs or unprefixed numbers`
- ✔ `should return empty array when query does not match any volume`
- ✔ `parses single and comma/space-separated positive #ID tokens up to 8 digits cleanly`
- ✔ `rejects empty, zero, oversized, unprefixed, or mixed text queries and caps batches at MAX_ID_SEARCH_BATCH`
- ✔ `should concatenate title, authors, subjects, bookshelves, and languages into searchable string`
- ✔ `handles translators and missing/undefined book properties gracefully`
- ✔ `Batch D (F-11.2): folds Latin ligatures/diacritics and expands classical author transliterations bidirectionally`

</details>

<details>
<summary><b><code>src/lib/speech-utils.test.ts</code></b> (12 tests)</summary>

- ✔ `normalizes Android underscore locales to BCP-47 hyphenated tags`
- ✔ `matches regional dialects of the target book language while rejecting unrelated languages`
- ✔ `returns true for high-definition neural, natural, voiceURI network/wavenet, and cloud voices`
- ✔ `returns false for standard mechanical or missing voice names`
- ✔ `removes vendor brand prefixes and trims whitespace`
- ✔ `awards highest points to natural/neural voices compatible with language and demotes mechanical`
- ✔ `sorts voices prioritizing natural and language-matched voices first`
- ✔ `resolves best voice prioritizing preferredVoiceURI if compatible or defaulting to top ranked`
- ✔ `segments prose into normalized spoken sentences paired with exact raw start/end bounds`
- ✔ `prioritizes active silk bookmarks (with duplicate row-ratio disambiguation), then scroll offset, then page start`
- ✔ `sub-splits oversized Victorian sentences beyond MAX_SPEECH_UTTERANCE_CHARS while preserving exact raw bounds and ranks local voices offline`
- ✔ `covers edge guards for voice lang, sorting, preferred voice URI, and hard-cut mega-token splitting`

</details>

<details>
<summary><b><code>src/lib/tab-scrubber.test.ts</code></b> (14 tests)</summary>

- ✔ `resolves tab IDs via bounding box, bridges inter-button flex gaps, clamps edges, and falls back to document.elementFromPoint when rects have zero width`
- ✔ `scrubs live across multiple tabs across React handler re-renders, updates data-scrub-active attributes, tracks window move/up, and suppresses post-drag click`
- ✔ `scrubs live across tabs during tactile touch hold-and-swipe and supports one-finger relative thumb-arc stepping across wide containers`
- ✔ `tracks 1:1 cursor overlap on mouse across variable-width tabs without jumping ahead of the pointer`
- ✔ `survives mobile pointercancel during touch gestures and disambiguates hold-to-scrub vs flick-to-scroll on overflowing tab bars`
- ✔ `scrubs immediately on touch with default holdDelayMs = 0 even on overflowing bars without mounting duplicate document.body scrub indicators`
- ✔ `calibrates phone (<640px) tactile scrubbing with a 14px activation deadzone, full-tab-width step distance, 0.70x threshold, and 8px directional hysteresis`
- ✔ `returns inline when totalTabs <= 2 or inactiveLabelClass is explicitly inline`
- ✔ `returns distance-graded max-width and opacity classes across d = 0, 1, 2, and >= 3 with responsive full-screen overrides`
- ✔ `computes distance-graded label visibility and mask classes across breakpoints`
- ✔ `computes distance-graded flex growth weights across <=2, lg:inline, md:inline, xl:inline, and sm tiers`
- ✔ `handles released mouse buttons, non-primary clicks, and window pointercancel cleanup in createTabScrubberHandlers`
- ✔ `downgrades smooth scroll behavior cleanly when prefers-reduced-motion is active`
- ✔ `ignores non-primary mouse buttons, no-op pointer leave, click suppression after scrub, and fallback touch handlers`

</details>

<details>
<summary><b><code>src/lib/utils.test.ts</code></b> (34 tests)</summary>

- ✔ `should merge class names correctly`
- ✔ `resolves Tailwind v4 shadow-xs/2xs and custom design-token shadows without duplicate shadow classes`
- ✔ `should extract standard Gutenberg format keys`
- ✔ `should handle empty or undefined formats gracefully`
- ✔ `should generate canonical R2 fallback URLs when bookId is provided`
- ✔ `should reject unsafe or non-HTTPS format URLs and fall back cleanly when bookId is provided`
- ✔ `should allow valid https URLs and reject dangerous or plain http schemes`
- ✔ `should permit blob URLs only when allowBlob is explicitly enabled`
- ✔ `should permit same-origin /api/books/content paths only when allowInternalContentPath is explicitly enabled`
- ✔ `should format numbers with k and M suffix`
- ✔ `should estimate reading time based on word counts`
- ✔ `should truncate strings with ellipsis`
- ✔ `should convert last, first author strings to natural first last`
- ✔ `should strip birth and death years and parenthesized expansions from author strings`
- ✔ `should preserve generational and lineage suffixes at the end of author names`
- ✔ `should preserve single or clean names without commas`
- ✔ `returns unified cover state classes with restricted precedence`
- ✔ `should format array of author objects or strings into comma separated string`
- ✔ `strips LCSH subdivisions separated by double dashes`
- ✔ `handles truncation when maxLength is specified`
- ✔ `falls back to Classic Literature for empty or missing inputs`
- ✔ `extracts and deduplicates clean subject tags up to maxTags`
- ✔ `deduplicates identical base subjects`
- ✔ `falls back to Classic Literature when empty or missing`
- ✔ `returns "Just now" for timestamps less than 1 minute ago`
- ✔ `returns minutes ago for timestamps under 1 hour`
- ✔ `returns hours ago for timestamps under 24 hours`
- ✔ `returns days ago for timestamps under 7 days`
- ✔ `formats date string for timestamps older than 7 days`
- ✔ `falls back gracefully to "Recently" for invalid dates or epoch zero`
- ✔ `synthesizes native EPUB, HTML archive, and cover-only (none) R2 format maps`
- ✔ `preserves internal epub/html paths without fabricating txt when contentFormat is non-txt`
- ✔ `detects authentic raster magic bytes, rejects spoofed blobs, and hardens resolveBookCoverUrl`
- ✔ `covers invalid bookId URL builders, control-char/malformed cover URLs, sanitizeBookFormatUrl guards, and author suffix/time edge cases`

</details>

<details>
<summary><b><code>src/workers/gutenberg.worker.test.ts</code></b> (4 tests)</summary>

- ✔ `ignores malformed messages missing id or contentText`
- ✔ `parses chapters, calculates volume pagination, and posts GutenbergWorkerOutput without rawChapters duplication`
- ✔ `posts { id, error: true } on unexpected parser exceptions without crashing the worker thread`
- ✔ `caches parsed rawChapters across fontSize updates, allows bookIdentity-only requests, and posts error on cold cache miss`

</details>

### 🔄 Hooks & React Query (62 Suites · 506 Tests)

<details>
<summary><b><code>src/hooks/queries/useBookContent.test.ts</code></b> (24 tests)</summary>

- ✔ `should fetch book text content from URL`
- ✔ `should return sample text when neither url nor bookId is provided`
- ✔ `should throw when fetch returns non-ok status or empty content`
- ✔ `should return offline cached content without calling fetch when available`
- ✔ `should handle request abort on network timeout`
- ✔ `should throw LegalRestrictionError when proxy returns HTTP 451`
- ✔ `should allow non-US international visitors to read verified public domain books from offline cache`
- ✔ `should block non-US visitors with LegalRestrictionError if cached offline book is protected in their country`
- ✔ `falls back to useReaderStore or useBookshelfStore when cached book authors are omitted from offline record`
- ✔ `allows offline fallback when device is offline without author metadata`
- ✔ `falls back to offline storage when upstream fetch fails with network error`
- ✔ `throws an error when upstream response returns empty text`
- ✔ `covers LegalRestrictionError default reason, 451 non-JSON body, non-US network-error fallback, and retry predicate`
- ✔ `recovers verified lifespans from authorDetails, favoriteBooks, recentBooks, readingPositions, FEATURED_HERO_BOOKS, or network proxy when offline record has null dates`
- ✔ `enforces LegalRestrictionError in network catch block when offline book is restricted in jurisdiction`
- ✔ `returns offline text when network fails and offline record has no local author metadata`
- ✔ `executes queryFn via networkMode always and resolves IndexedDB content even when navigator.onLine is false`
- ✔ `canonicalizes /api/books/content query string to ?id= when bookId is present and rejects URL-only calls without bookId`
- ✔ `aligns React Query gcTime with staleTime on BOOK_CONTENT_CACHE_TTL_MS`
- ✔ `scopes React Query cache keys by effectiveCountry so jurisdiction override switches never serve stale text`
- ✔ `enforces HTTP 451 on offline books when a translator died within the regional copyright term`
- ✔ `detects corrupted binary book payloads accurately via isCorruptedBinaryBookText without false positives on Unicode prose`
- ✔ `auto-heals corrupted IndexedDB cache entries by re-fetching clean UTF-8 text and rejects corrupted network payloads`
- ✔ `forwards external AbortSignal and skips IndexedDB fallback when externally aborted`

</details>

<details>
<summary><b><code>src/hooks/queries/useBooks.test.ts</code></b> (31 tests)</summary>

- ✔ `should fetch public domain books list successfully`
- ✔ `seeds initialData only when jurisdictionRule aligns with the effective client jurisdiction`
- ✔ `should filter books by search term, topic, languages, era, and sort`
- ✔ `should execute fetchBooks directly and attach measured client latencyMs`
- ✔ `should support predictive prefetching for next page`
- ✔ `propagates HTTP error status from internal /api/books without direct external fallback`
- ✔ `throws on network error and unexpected non-JSON or malformed payloads`
- ✔ `fetches from SITE_URL in server environment when window is undefined and throws on failure`
- ✔ `handles simulated offline network drop in useBooks hook`
- ✔ `respects enabled: false and includes effectiveCountry in React Query key to isolate jurisdictions`
- ✔ `filters protected books client-side for international users unless includeRestrictedMetadata is true`
- ✔ `should schedule idle prefetch via requestIdleCallback when available and cancel on unmount`
- ✔ `should fallback to setTimeout in usePrefetchNextPage and skip when hasNextPage is false`
- ✔ `should handle server runtime non-ok status, invalid JSON, and copyright filtering`
- ✔ `fetches featured quotes map from Supabase with fail-safe fallback when unconfigured, offline, or errored`
- ✔ `fetches quote-enriched books from Supabase, filters sentinel records, and falls back when unconfigured or offline`
- ✔ `is false during server rendering when Supabase is configured, so static fallback text is never painted as final`
- ✔ `is true immediately when Supabase is unconfigured or the caller opts out with enabled: false`
- ✔ `is true on mount with a warm localStorage cache and exposes the cached books`
- ✔ `stays false with a cold cache while the fetch is pending, then settles via the timeout safety net`
- ✔ `settles with a cold cache once the fetch completes, including when the fetch fails`
- ✔ `forwards all optional query parameters in usePrefetchNextPage and sorts cached quote-enriched books deterministically`
- ✔ `excludes copyright === true entries from fetchQuoteEnrichedBooks and fetchFeaturedQuotesMap`
- ✔ `does not retry HTTP 504 gateway timeouts even when QueryClient default retry is enabled, while retrying transient HTTP 503`
- ✔ `evaluates shouldRetryCatalogQuery across non-retryable timeouts/status codes and QueryClient retry modes`
- ✔ `reuses >= 3 locally extracted passages read-only without writing server quotes back into extracted passages cache`
- ✔ `treats >= 2 quote-pool cached passages as satisfied while still forwarding include_quotes=true in fetchBooks and canonicalizeUseBooksParams`
- ✔ `forwards caller AbortSignal in fetchQuoteEnrichedBooks and skips 1500ms settle timer when pool is warm`
- ✔ `keeps timeout timer alive through Supabase fallback when primary /api/books fails and skips fallback once aborted`
- ✔ `canonicalizeUseBooksParams collapses divergent ids, default page, and redundant copyright params`
- ✔ `covers quote pool cache malformed/empty/quota guards and copyrighted row filtering`

</details>

<details>
<summary><b><code>src/hooks/queries/useBookTranslations.test.ts</code></b> (21 tests)</summary>

- ✔ `strips subtitles after semicolons and colons`
- ✔ `strips volume and part suffixes`
- ✔ `returns original string when no subtitles or volumes exist`
- ✔ `strips leading structural stopwords to yield core search keywords`
- ✔ `extracts surname when author is formatted as "Surname, Forename"`
- ✔ `extracts primary name when author has noble prefix or is formatted without comma`
- ✔ `resolves known ISO codes to human-readable names`
- ✔ `falls back to uppercase code for unknown languages`
- ✔ `returns the current book as active translation immediately`
- ✔ `fetches and groups available international translations from API`
- ✔ `handles a bilingual or multi-language current volume and includes all constituent languages`
- ✔ `pulls all available languages when API returns diverse multilingual editions`
- ✔ `discovers alternative translations bi-directionally when active book is in a non-English edition (e.g. Dutch -> English)`
- ✔ `gracefully handles fetch error and retains current edition`
- ✔ `rejects candidate editions from stemmer collisions when author does not match (e.g. The Woman in the Alcove for Joan Alcover)`
- ✔ `requires title keyword match when volume has an anonymous or placeholder author`
- ✔ `prioritizes Tier 1 relational database editions when returned from /api/books/translations`
- ✔ `covers edge-case helper branches, DB missing current volume injection, and translator/duplicate language prioritization`
- ✔ `partitions translation React Query keys by effectiveCountry so jurisdiction changes refetch cleanly`
- ✔ `hydrates SSR initialTranslations cleanly without issuing client API calls when enabled is false`
- ✔ `surfaces Tier-1 relational HTTP errors without caching empty results when enableFallbackSearch is false`

</details>

<details>
<summary><b><code>src/hooks/queries/useCatalogTaxonomies.test.ts</code></b> (8 tests)</summary>

- ✔ `fetches live pre-aggregated taxonomies from /api/books/taxonomies and populates defaults safely`
- ✔ `throws on HTTP 503 or malformed JSON so outages never poison React Query while UI still receives curated fallback`
- ✔ `hydrates synchronously from initialData with zero /api/books/taxonomies requests within 1h staleTime`
- ✔ `fetches per-author full-corpus stats via ?author_slug= and degrades safely on error`
- ✔ `fetches per-collection stats via ?collection_kind=&collection_slug= with 1h/60s staleTime gating`
- ✔ `fetches global archive observatory stats via ?corpus_stats=1 with 1h/60s staleTime gating`
- ✔ `pre-warms the shared catalog-taxonomies query cache via prefetchCatalogTaxonomies`
- ✔ `uses retry: 0 and 24h gcTime in prefetchCatalogTaxonomies even when the QueryClient defaults to retry: 1`

</details>

<details>
<summary><b><code>src/hooks/queries/useDictionaryLookup.test.ts</code></b> (3 tests)</summary>

- ✔ `fetches /api/dictionary?prefix= only when enabled for English words and resolves shard entries`
- ✔ `falls back to CLASSIC_ARCHAIC_GLOSSARY offline and skips fetching for non-English books`
- ✔ `never throws when rendered without a QueryClientProvider`

</details>

<details>
<summary><b><code>src/hooks/queries/useRichBookArchive.test.tsx</code></b> (6 tests)</summary>

- ✔ `loads and parses archiveBlob directly from IndexedDB via Blob.arrayBuffer(), reuses cache across remounts, and revokes URLs on cache removal/replacement`
- ✔ `surfaces LegalRestrictionError on HTTP 451 without retrying`
- ✔ `fetches and parses HTTP 200 archive payloads from /api/books/content and supports offline epub archiveBlob`
- ✔ `retries once on transient HTTP 5xx, skips fetch offline, handles malformed 451 JSON, and stays idle when disabled or invalid`
- ✔ `blocks locally cached offline archiveBlob with HTTP 451 when author or translator is protected in jurisdiction`
- ✔ `aborts archive fetch on query unmount without falling back to IndexedDB`

</details>

<details>
<summary><b><code>src/hooks/queries/useScholarDirectory.test.ts</code></b> (2 tests)</summary>

- ✔ `stays idle when enabled is false and does not throw without QueryClientProvider`
- ✔ `fetches paginated directory entries when enabled inside QueryClientProvider`

</details>

<details>
<summary><b><code>src/hooks/reader/useContinueReadingLedger.test.ts</code></b> (34 tests)</summary>

- ✔ `returns empty list when no books have reading activity or saved state`
- ✔ `aggregates reading activity and normalizes metadata into canonical Book`
- ✔ `filters volumes by tab (all, in_progress, completed, on_hold)`
- ✔ `updates volume status and completes progress when set to completed`
- ✔ `allows transitioning completed volume back to in_progress with clean progress reset for re-reading`
- ✔ `allows transitioning completed volume to on_hold without getting trapped in completed`
- ✔ `infers completed status when progress is 100% on uncurated volume`
- ✔ `clears volume progress, coordinates, and recentBooks via clearVolumeProgress`
- ✔ `filters volumes by search query across title, author, and subject`
- ✔ `wipes all ledger progress and coordinates via clearAllVolumes without mutating bookshelf curation`
- ✔ `rounds floating-point readingProgress to the nearest integer`
- ✔ `excludes un-opened books that are only in recentBooks or bookStatuses with 0 progress`
- ✔ `resolves real title and author via resolveBookMetadata when book is not in savedBooks`
- ✔ `actively queries and hydrates missing book metadata (e.g. Volume #55179) and caches in recentBooks`
- ✔ `immediately renders volumes using cloud-restored bookTitle and authors on readingPosition without calling useBooks`
- ✔ `clears individual volume progress and all volumes via store methods`
- ✔ `resolves authorDetails and lifespans for featured volumes without savedBooks or API data`
- ✔ `excludes legacy 0% Page-1 books from volumes unless they advance or have curation status`
- ✔ `supports multi-attribute sorting by title, author, and progress`
- ✔ `enriches savedBooks lacking lifespans using posAuthorDetails or resolveBookMetadata`
- ✔ `extracts authorDetails lifespans and normalizes display names from embedded dates in readingPosition.bookAuthors`
- ✔ `preserves verified authorDetails lifespans from favoriteBooks/savedBooks when currentBook is a partial book`
- ✔ `filters volumes to only downloaded books when sortBy is "downloaded"`
- ✔ `computes counts.downloaded accurately and filters when activeFilter is "downloaded"`
- ✔ `resolves volume metadata directly from offlineBooks when book is not in savedBooks or favoriteBooks`
- ✔ `never overwrites authentic authors with Anonymous from offlineBooks in setOrMergeBook`
- ✔ `heals Anonymous authors when readingPosition has authentic bookAuthors`
- ✔ `handles setOrMergeBook lifespan preservation, translator merging, and currentBook in missingIds`
- ✔ `heals authorDetails from readingPositions with embedded lifespans when book has empty authors`
- ✔ `preserves existing authors and translators when candidate from offline has anonymous author and empty translators`
- ✔ `covers bookmarkRow inclusion at 0% progress, position authorDetails healing on anonymous book, and Public Domain Author fallbacks`
- ✔ `queues positions with placeholder bookTitle into missingIds so authentic titles hydrate`
- ✔ `prevents placeholder Volume #<id> savedBooks titles from overriding authentic favorite/position titles`
- ✔ `filters ledger volumes by exact #ID query without substring collisions`

</details>

<details>
<summary><b><code>src/hooks/reader/useGutenbergParserWorker.test.ts</code></b> (9 tests)</summary>

- ✔ `returns empty result when contentText is empty or undefined`
- ✔ `parses text synchronously via fallback when workerFactory returns null`
- ✔ `dispatches worker postMessage and handles worker response when Worker is available`
- ✔ `falls back gracefully when worker encounters an error`
- ✔ `cancels in-flight worker and prevents stale data when switching books`
- ✔ `preserves persistent worker across font size changes without terminating it`
- ✔ `handles createGutenbergWorker instantiation, constructor exceptions, and synchronous postMessage throws`
- ✔ `activates sync fallback on worker { id, error: true } and differentiates equal-length texts with identical PG headers`
- ✔ `omits contentText after worker confirms bookIdentity and retains stale chapters while re-paginating fontSize`

</details>

<details>
<summary><b><code>src/hooks/reader/useHighlightAdjustSession.test.ts</code></b> (2 tests)</summary>

- ✔ `initializes draft offsets, measures relative endpoint boxes, and steps word/row and sentence/paragraph boundaries`
- ✔ `tracks window pointer dragging for start and end handles and ignores commit when text is unchanged`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderAnnotationActions.test.ts</code></b> (3 tests)</summary>

- ✔ `handles text selection, existing annotation matching, color/note saves, and deletion queueing`
- ✔ `starts, cancels, commits, and page-auto-resets interactive highlight selection adjustment mode`
- ✔ `persists right-leaf chapterPage on selection and keeps adjustingAnnotation active across spread leaves`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderBookIdentity.test.ts</code></b> (4 tests)</summary>

- ✔ `uses complete initialBook synchronously without triggering network useBooks fetch`
- ✔ `falls back to IndexedDB offline record and Gutenberg text headers when metadata is missing`
- ✔ `skips redundant useBooks query when authoritative SSR initialBook lacks author lifespans`
- ✔ `resolves offline unshelved EPUB/HTML-ZIP contentFormat from IndexedDB and clears isOfflineFormatPending`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderCloudSync.test.ts</code></b> (3 tests)</summary>

- ✔ `syncs annotations, reader position, fellowship state, and readable fellow marginalia when authenticated and online`
- ✔ `skips cloud sync when offline or guest, and refreshes marginalia when opening the annotations drawer`
- ✔ `Batch D (F-09.4): polls active symposium companion state every 60s only while tab is visible`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderDrawers.test.ts</code></b> (6 tests)</summary>

- ✔ `initializes with all drawers closed`
- ✔ `opens a drawer via openDrawer`
- ✔ `toggles a drawer open and closed`
- ✔ `switches between drawers maintaining mutual exclusivity`
- ✔ `supports annotations drawer with strict mutual exclusivity`
- ✔ `closes active drawer via closeDrawer`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderExitBookmark.test.ts</code></b> (22 tests)</summary>

- ✔ `returns false when existingPos is null, undefined, or lacks a placed bookmark`
- ✔ `returns true when a placed bookmark exists in a later chapter`
- ✔ `returns true when a placed bookmark exists on a later page within the same chapter`
- ✔ `returns false when a placed bookmark is on the current page or an earlier page`
- ✔ `resolves cross-device reflowed page via bookmarkText and chaptersWithPagination before comparing coordinates`
- ✔ `returns false when volume is finished`
- ✔ `returns false when exit bookmark reminder is disabled by user preference`
- ✔ `returns false when a line bookmark is already placed on the current page`
- ✔ `returns false when a placed bookmark exists further ahead in the volume`
- ✔ `returns true when all conditions pass and the user should be prompted`
- ✔ `initializes with modal closed and evaluates isUnderThreshold correctly`
- ✔ `opens modal on handleHeaderBack when intercept conditions are met`
- ✔ `performs immediate silent exit on handleHeaderBack when a bookmark is ahead`
- ✔ `performs immediate silent exit when exitBookmarkReminderEnabled is false or volume is finished`
- ✔ `handles confirm exit without saving by closing modal and navigating`
- ✔ `handles confirm bookmark and exit with default row 1 and extracted line text`
- ✔ `calls custom onExit callback when provided instead of default router navigation`
- ✔ `falls back to router.push("/") when window.history.length <= 1`
- ✔ `prioritizes closing open drawers on handleHeaderBack and Escape key before opening the exit modal`
- ✔ `strips duplicate Page 1 chapter headings and resolves scrolled viewport row with immediateCloudSync on confirm`
- ✔ `persists caller-supplied bookMetadata when confirming exit bookmark without hydrated currentBook`
- ✔ `ignores Escape when a modal dialog with aria-modal="true" is open`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderGestures.test.ts</code></b> (14 tests)</summary>

- ✔ `initializes with null zoom feedback`
- ✔ `triggers onNextPage on leftward swipe with sufficient distance`
- ✔ `triggers onPreviousPage on rightward swipe with sufficient distance`
- ✔ `does not trigger swipe if vertical delta exceeds threshold ratio`
- ✔ `handles 2-finger pinch scaling with 14px deadzone and 24px-per-step damping`
- ✔ `cancels pending zoom feedback timeout upon unmounting or repeated pinch operations`
- ✔ `suppresses swipe navigation when text selection is active`
- ✔ `suppresses swipe navigation when touch target is inside a dialog or popover`
- ✔ `triggers onTapSurface on clean single-finger tap and ignores taps on marks or swipes`
- ✔ `attaches non-passive listeners to containerRef and prevents native browser canvas zoom on 2-finger gestures and gesturestart`
- ✔ `calls e.preventDefault on synthetic handleTouchMove if 2 fingers are present and event is cancelable`
- ✔ `supports live horizontal curl scrubbing with vertical anchorY tracking, native scroll lock, flick vs snap-back, and boundary guards`
- ✔ `cancels an active interactive curl when DOM text selection or 2-finger pinch begins`
- ✔ `allows horizontal swipe and 3D curl starting on <mark> highlights while reserving stationary taps for popovers`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderHabitTelemetry.test.ts</code></b> (7 tests)</summary>

- ✔ `transitions reading status to currently_reading on start and finished at end, and derives symposium companion milestones`
- ✔ `enriches stores from booksData, auto-retries refetch once on content error when lifespans arrive, updates document.title, and derives fellow-side symposium progress`
- ✔ `gates currently_reading auto-transition to active engagement (page >= 3, chapter > 0, bookmark placed)`
- ✔ `heals sparse readingPositions from header fallback without lifespans and from late-arriving API books`
- ✔ `flushes pending debounced symposium progress on pagehide and unmount when an active symposium is open`
- ✔ `ignores mismatched booksData entries whose id differs from numericId`
- ✔ `Batch D (F-09.4): persists dismissed 25% milestone bucket across remounts and re-surfaces at 50%`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderKeyboardShortcuts.test.ts</code></b> (3 tests)</summary>

- ✔ `triggers search on Ctrl/Cmd+F and slash outside form fields, and triggers pagination arrows cleanly`
- ✔ `ignores slash and arrow shortcuts when typing inside inputs or textareas, while still allowing Ctrl+F`
- ✔ `respects modifier keys, scroll-mode pagination disable, contentEditable, and active overlays`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderPageCurlController.test.ts</code></b> (3 tests)</summary>

- ✔ `compares annotation render lists accurately`
- ✔ `handles interactive curl start/move/cancel and triggered 3D turns cleanly`
- ✔ `settles interactive curls cleanly on commit (next/prev) and revert, and clears active flip on mode switch`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderSession.test.ts</code></b> (24 tests)</summary>

- ✔ `initializes on chapter 0 and page 1`
- ✔ `handles next and previous page transitions across chapters`
- ✔ `allows chapter selection and restart to chapter 0 page 1`
- ✔ `jumps to target page accurately across chapters`
- ✔ `auto-resumes from stored local reading position and triggers notice`
- ✔ `restores position from cloud when authenticated and local is empty`
- ✔ `does not overwrite readingProgress with 0 and shows completed notice when readingStatus is finished`
- ✔ `handleRestart resets progress to 0 and transitions readingStatus to currently_reading`
- ✔ `jumps directly to a specified chapter and page using jumpTo`
- ✔ `works with default internalized hasMounted when not explicitly passed`
- ✔ `does not save reading position or progress on initial load when remaining on Page 1`
- ✔ `keeps reading position null on Page 1 & 2, and records position and progress immediately upon reaching Page 3`
- ✔ `restores saved bookmarkRow with line resumeNotice, persists setBookmarkRow on Page 1, and resets bookmarkRow on page turn`
- ✔ `preserves an existing ahead bookmark in the store when opening a volume via initialPosition`
- ✔ `self-heals chapterPage when bookmarkText shifts to an adjacent page after fontSize re-pagination`
- ✔ `supports initialPosition override, scroll mode content, dynamic pagination fallback, within-chapter prevPage, and dismissResumeNotice`
- ✔ `preserves localPos.lastReadAt on passive restore and adopts a newer cloud bookmark from another device`
- ✔ `exposes decoupled pinnedBookmark coordinates across page turns, clear, and restart`
- ✔ `persists caller-supplied bookMetadata during Page 3+ saves and restart when currentBook is unset`
- ✔ `tracks bidirectional pageTurnDirection and navigation-only pageTurnCount without firing on layout reflow`
- ✔ `derives read-only prevPagePreview and nextPagePreview across chapter and volume boundaries without mutating session state`
- ✔ `tracks monotonic furthestReadPosition across forward progress, backward review, bookmark jumps, and handleRestart`
- ✔ `prevents stale cloud restore from overwriting manual jumpTo and auto-dismisses cross-device resume notice`
- ✔ `steps chapter-aligned odd/even dual-page spreads (±2), credits right leaf progress/high-water, and tracks right-leaf bookmarks`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderSpeech.test.ts</code></b> (32 tests)</summary>

- ✔ `returns true for high-definition neural, natural, and voiceURI network voices`
- ✔ `returns false for standard mechanical or missing voice names and normalizes locales`
- ✔ `splits paragraphs into punctuation-delimited sentences and handles dialogue and whitespace`
- ✔ `detects Web Speech API support, filters voices to match the book language, and prioritizes Natural voices`
- ✔ `falls back to all device voices when no voice matches the book language and normalizes Android underscore locales`
- ✔ `plays sentences and updates playback state`
- ✔ `pauses and resumes playback correctly`
- ✔ `progresses to next sentence on utterance onend`
- ✔ `triggers onPageComplete callback when all sentences finish`
- ✔ `supports skipNext and skipPrev navigation`
- ✔ `allows rate adjustment and voice switching`
- ✔ `handles utterance onerror correctly`
- ✔ `handles voiceschanged event and diverse voice scoring keywords`
- ✔ `triggers MediaSession action handlers`
- ✔ `updates utterance dynamically when setRate or setVoice called while actively playing`
- ✔ `handles fallback when no voices are available`
- ✔ `cleans up and cancels speech upon stop() or unmount`
- ✔ `adapts to text change when user flips page while playing and restarts from sentence 0`
- ✔ `triggers onNextPage when skipNext called on the final sentence of current page`
- ✔ `triggers onPreviousPage when skipPrev called on the first sentence of current page`
- ✔ `respects defaultRate, preferredVoiceURI, and invokes onRateChange and onVoiceChange`
- ✔ `skips empty whitespace sentences when narrating`
- ✔ `clears active inter-sentence delay timeout on stop()`
- ✔ `handles Chromium fallback polling timers on mount and text flip during active sentence delay`
- ✔ `hydrates voices when voices load asynchronously after initial mount (Chromium cold start)`
- ✔ `exposes sentenceSpans, currentSentenceSpan, and currentSentenceOffsetRatio when starting mid-page via play(startIndex)`
- ✔ `synchronizes currentSentenceIndex immediately on play(startIndex) before asynchronous utterance.onstart fires`
- ✔ `keeps sentence refs aligned right after chapter text expansion and avoids redundant voice partition updates when voices are unchanged`
- ✔ `reconciles text changes before passive effects so immediate commit-phase play(startIndex) is never overwritten to sentence 0`
- ✔ `sets playing state synchronously in resume() before immediate onend and honors manual rate overrides over async defaultRate`
- ✔ `cancels pending 40ms inter-sentence timer when pause(), skipNext(), or skipPrev() is invoked`
- ✔ `skips speechSynthesis.cancel() on natural onend progression, retries once on network error with local voice, and reconciles stalled visibilitychange`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderSpeechOrchestrator.test.ts</code></b> (4 tests)</summary>

- ✔ `toggles speech bar open, closes drawer, computes remoteBookmarkPage, and closes cleanly`
- ✔ `jumps to remote bookmark and triggers pending bookmark speech once target coordinates match`
- ✔ `auto-advances paginated pages via onPageComplete, suppresses when disabled/scroll/at-end, and stops speech on toggle close`
- ✔ `treats pinned bookmarks on visibleRightChapterPage as local in dual-page spread mode`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderSurfaceAnnotations.test.ts</code></b> (4 tests)</summary>

- ✔ `enforces monotonic Spoiler Shield using furthestReadPosition and filters active + adjacent curl previews`
- ✔ `resolves pinned bookmark reflow coordinates, deep-links urlAnnotationId once populated, and handles annotation jumps`
- ✔ `applies urlAnnotationId once without snapping back when jumpTo identity updates on page flips`
- ✔ `credits spreadRightChapterPage for Spoiler Shield visibility and right-leaf pinned bookmark state`

</details>

<details>
<summary><b><code>src/hooks/reader/useReaderTextSelection.test.ts</code></b> (4 tests)</summary>

- ✔ `captures valid selection inside container, strips embedded fellow badge nodes and trailing handle text, and computes position`
- ✔ `captures optional chapterPage from closest [data-chapter-page] spread leaf inside container`
- ✔ `ignores selections that are disabled, collapsed, too short, or outside the reader container`
- ✔ `debounces document selectionchange events and removes listeners cleanly on unmount`

</details>

<details>
<summary><b><code>src/hooks/reader/useRowBookmarkController.test.ts</code></b> (2 tests)</summary>

- ✔ `computes row bounds, resolves layout reflow spans, and centers viewport cleanly`
- ✔ `handles user drag tracking, phrase extraction on release, and bookmarkJumpNonce pulse animation`

</details>

<details>
<summary><b><code>src/hooks/reader/useSpeechSafeBandAutoscroll.test.ts</code></b> (2 tests)</summary>

- ✔ `registers and tears down the lazy viewport metrics getter in useLayoutEffect`
- ✔ `auto-scrolls mainEl when speech-highlight sits below the safe band and honors reduced motion`

</details>

<details>
<summary><b><code>src/hooks/reader/useSpreadViewport.test.ts</code></b> (3 tests)</summary>

- ✔ `tracks matchMedia (min-width: 1024px) changes and cleans up listeners on unmount`
- ✔ `falls back to window.innerWidth resize detection when matchMedia is unavailable`
- ✔ `supports legacy MediaQueryList addListener/removeListener fallback cleanly`

</details>

<details>
<summary><b><code>src/hooks/useAccountSecurityActions.test.ts</code></b> (12 tests)</summary>

- ✔ `manages password validation/updates, verification resend, and account deletion state`
- ✔ `enforces password validation rules, supports recovery mode without currentPassword, and propagates action errors`
- ✔ `handles cooldown timers, clipboard password copy, unauthenticated guard clauses, and unexpected exceptions`
- ✔ `resolves Google-only vs dual-identity states, allows password creation without currentPassword, and handles link/unlink actions`
- ✔ `forwards optional Turnstile captchaToken on password reset and verification resend while ignoring invalid tokens`
- ✔ `loads active sessions on Security tab, resets on user change, and handles revocation and sign-out scopes`
- ✔ `syncs sessions across tabs via BroadcastChannel, token refresh events, and already-ended revocations`
- ✔ `covers OAuth timeout clearing, BroadcastChannel fallbacks, and error/offline/unmount guards across session actions`
- ✔ `ignores stale listActiveSessions responses across rapid user changes and cleans timers on unmount`
- ✔ `triggers progressive Supabase reauthenticate flow and forwards nonce on reauthentication_needed errors`
- ✔ `handles reauth nonce validation, reauth resend errors/catches, and auto-clearing passwordSuccess timer`
- ✔ `exposes reusable useEmailVerificationResend with cooldown and error handling`

</details>

<details>
<summary><b><code>src/hooks/useAccountSessionsManager.test.ts</code></b> (5 tests)</summary>

- ✔ `loads sessions on security tab, resets on user change, and handles local/other/global/single revocations`
- ✔ `reloads automatically on broadcast and auth-token-refreshed events and handles RPC failures`
- ✔ `ignores slow sessions responses from a previous userId even when staying on the security tab`
- ✔ `Batch A (SEC-2, SEC-12): surfaces error, skips onAfterSignOut, and evicts sessionsCache when signOut(global) rejects`
- ✔ `serves cached sessions across remounts without refetching when bypassCache is false`

</details>

<details>
<summary><b><code>src/hooks/useAmbientDockScrollState.test.ts</code></b> (1 tests)</summary>

- ✔ `tracks top-of-page threshold, scroll wake, idle dimming, and pointer wake interactions`

</details>

<details>
<summary><b><code>src/hooks/useAuthModalController.test.ts</code></b> (2 tests)</summary>

- ✔ `keeps Turnstile un-reset on client-side validation errors and generates strong password`
- ✔ `validates password length and terms, handles sign_in/sign_up/magic_link/forgot_password/OAuth, and enforces Turnstile & resend cooldowns`

</details>

<details>
<summary><b><code>src/hooks/useBookCopyright.test.ts</code></b> (3 tests)</summary>

- ✔ `evaluates public domain works as allowed in US`
- ✔ `evaluates Agatha Christie as allowed in US but restricted in GB`
- ✔ `handles null book gracefully`

</details>

<details>
<summary><b><code>src/hooks/useBookPassageShuffle.test.ts</code></b> (8 tests)</summary>

- ✔ `initializes with curated fallback passages for known books`
- ✔ `cycles to the next passage on shuffleNextPassage`
- ✔ `resets passages to index 0 on resetPassages`
- ✔ `correctly sets isCuratedFeatured flag and prioritizes dynamic passages for non-featured books`
- ✔ `automatically resets isTurningLeaf after 450ms safety timeout and normalizes string authors / id=0 fallback`
- ✔ `persists dynamically extracted passages in 30-day localStorage LRU cache and serves them on subsequent opens without refetching`
- ✔ `defers full-text useBookContent download while deferContentFallback is true and fetches once settled`
- ✔ `defers localStorage passage cache reads and content fetches until useHasMounted is true for SSR hydration parity`

</details>

<details>
<summary><b><code>src/hooks/useBookshelfCapacity.test.ts</code></b> (6 tests)</summary>

- ✔ `returns default capacity of 18 on wide desktop viewports (>= 1280px)`
- ✔ `returns calculated capacity of 14 on small desktop / laptop viewports (1024px)`
- ✔ `returns calculated capacity of 10 on tablet viewports (768px)`
- ✔ `returns clamped minimum capacity of 6 on mobile viewports (< 640px)`
- ✔ `updates capacity dynamically when window resize event is triggered`
- ✔ `removes the window resize listener on unmount and provides a deterministic SSR snapshot`

</details>

<details>
<summary><b><code>src/hooks/useCatalogFilters.test.ts</code></b> (32 tests)</summary>

- ✔ `initializes with default catalog filters and page 1`
- ✔ `updates search and resets page to 1`
- ✔ `handles topic, language, and era updates correctly`
- ✔ `removes individual filter chips`
- ✔ `resets all filters cleanly`
- ✔ `toggles view modes and drawer visibility`
- ✔ `hydrates initial filter state from clean pathname /bookshelf`
- ✔ `hydrates initial filter state from clean pathname /favorites, /notebook, and /bookmarks`
- ✔ `preserves backward compatibility by hydrating from legacy query param view=bookshelf`
- ✔ `preserves backward compatibility with legacy view=notebook and view=bookmarks`
- ✔ `preserves backward compatibility with legacy view=favorites and view=likes`
- ✔ `parses page from searchParams in SSR and client environments`
- ✔ `handles empty parameters with safe defaults`
- ✔ `sanitizes invalid page numbers to default page 1`
- ✔ `correctly maps route pathname to view mode`
- ✔ `parses size parameter with valid values and safe fallback`
- ✔ `maps client sub-pages to upstream 24-batch apiPage`
- ✔ `translates reading position when switching pageSize between 6, 12, and 24`
- ✔ `keeps unified default pageSize 12 on mobile viewports (<768px) and across resizes`
- ✔ `does not alter page or pageSize when explicit size override is set`
- ✔ `synchronizes catalog pagination to URL as /?page=2 via pushState when on catalog view`
- ✔ `omits catalog pagination parameter when navigating from catalog page 2 to /bookshelf`
- ✔ `restores catalog pagination position when switching back from /bookshelf to catalog`
- ✔ `prevents search, topic, and sort filters from leaking into personal collection views`
- ✔ `batches multiple filter changes atomically via handleApplyFilters`
- ✔ `calculates bounding year range for multi-era selection and formats chips accurately`
- ✔ `extractReaderBookIdFromPath identifies reader routes and extracts numeric ID`
- ✔ `preserves /read/[id] in window.history and does not overwrite it to /`
- ✔ `synchronizes filters on browser popstate events and ignores reader paths`
- ✔ `handles format change, removing language/era/format chips, and no-op pageSize change`
- ✔ `translates pure #ID search terms into queryParams.ids while preserving URL search state and active chips`
- ✔ `covers setViewMode cloud sync trigger, multi-item chip labels, handleResetAllFilters, and non-matching removeFilterChip`

</details>

<details>
<summary><b><code>src/hooks/useCatalogWindowedPagination.test.ts</code></b> (2 tests)</summary>

- ✔ `slices 24-item batches, skips partial trailing pages on next, and auto-clamps out-of-range page`
- ✔ `toggles sort direction with scroll lock`

</details>

<details>
<summary><b><code>src/hooks/useCollectionAutoHeal.test.tsx</code></b> (16 tests)</summary>

- ✔ `stays dormant with 0 query params when all collections are healthy`
- ✔ `detects missing favorite IDs and queries /api/books`
- ✔ `detects incomplete saved books and enriches author lifespans`
- ✔ `deduplicates book IDs when a book is in both favorites and bookshelf`
- ✔ `does not loop and terminates cleanly when upstream books also lack author lifespans`
- ✔ `synchronously enriches featured hero books without firing network queries`
- ✔ `detects incomplete books with empty authors array and queries /api/books`
- ✔ `returns empty collections and does not query when not mounted`
- ✔ `suppresses redundant network queries for book IDs already attempted in sessionStorage`
- ✔ `detects and heals incomplete favoriteBooks and readingPositions lacking author lifespans`
- ✔ `detects and heals incomplete fellowAnnotations and active symposiums lacking author lifespans`
- ✔ `disables upstream network query when device is offline`
- ✔ `recognizes embedded lifespans in book.authors, recentBooks, and readingPositions and skips hero books in favoriteBooks`
- ✔ `heals sparse readingPositions from local collections without network requests and flags placeholder titles`
- ✔ `heals placeholder Volume #<id> titles on savedBooks and favoriteBooks even when author lifespans already exist`
- ✔ `sorts combined missing book IDs ascending for canonical Edge CDN cache keys`

</details>

<details>
<summary><b><code>src/hooks/useCooldownTimer.test.ts</code></b> (1 tests)</summary>

- ✔ `counts down once per second until zero and cleans up interval on reset or unmount`

</details>

<details>
<summary><b><code>src/hooks/useCopyFeedback.test.ts</code></b> (1 tests)</summary>

- ✔ `writes to navigator.clipboard, sets copiedKey, and resets after resetDelayMs`

</details>

<details>
<summary><b><code>src/hooks/useCoverPalette.test.ts</code></b> (3 tests)</summary>

- ✔ `normalizes blob and online cover cache keys consistently`
- ✔ `invokes onImageLoadComplete synchronously, extracts aura tokens on load, and suppresses blocked states`
- ✔ `extracts cached pre-complete DOM images via requestAnimationFrame and cancels pending frames on unmount`

</details>

<details>
<summary><b><code>src/hooks/useCursorTooltip.test.ts</code></b> (5 tests)</summary>

- ✔ `initializes with default state and 300ms default delay constant`
- ✔ `updates mouse coordinates on handleMouseMove`
- ✔ `activates tooltip after specified delay on mouseEnter`
- ✔ `cleans up state and resets action on mouseLeave`
- ✔ `suppresses mousePos React state churn while hidden and updates DOM imperatively when imperativePositioning is enabled`

</details>

<details>
<summary><b><code>src/hooks/useDialogFocusTrap.test.ts</code></b> (6 tests)</summary>

- ✔ `auto-focuses the first enabled visible tabbable element, handles Escape, wraps Tab/Shift+Tab, and restores prior focus on close`
- ✔ `skips initial focus jump when autoFocus is false while still containing Tab and Shift+Tab inside the dialog`
- ✔ `prevents Tab navigation when the container has zero tabbable descendants`
- ✔ `excludes tabbable elements nested inside [inert], [aria-hidden="true"], [hidden], or display:none/visibility:hidden ancestors`
- ✔ `enforces topmost-dialog stack isolation, prevents Escape default, locks html scroll, supports container autoFocus, and restores inertBackground before returning focus`
- ✔ `preserves pre-existing inert attribute and skips status/tooltip siblings when restoring background`

</details>

<details>
<summary><b><code>src/hooks/useHasMounted.test.ts</code></b> (1 tests)</summary>

- ✔ `returns true after mounting on client`

</details>

<details>
<summary><b><code>src/hooks/useHourlyClock.test.ts</code></b> (2 tests)</summary>

- ✔ `shares a single reference-counted 60s interval across subscribers and tears down on final unmount`
- ✔ `returns deterministic 0 SSR snapshots so hydration never drifts across server/client clocks`

</details>

<details>
<summary><b><code>src/hooks/useMobileViewportCardFocus.test.ts</code></b> (1 tests)</summary>

- ✔ `focuses the first card near the top of the page on mobile and clears on outside pointerdown`

</details>

<details>
<summary><b><code>src/hooks/useMobileViewSwipe.test.ts</code></b> (17 tests)</summary>

- ✔ `advances to next view on valid swipe left`
- ✔ `navigates to previous view on valid swipe right`
- ✔ `clamps at boundaries when wrapAround is disabled`
- ✔ `supports circular carousel wrap-around by default (catalog right to account, account left to catalog)`
- ✔ `ignores swipe if touch starts within 20px edge dead-zone (native Safari/Android back-forward)`
- ✔ `permits swipes starting just outside edge dead-zone (e.g. 25px from bezel)`
- ✔ `ignores swipe originating on focused inputs/textareas, horizontal scrollers, or dialogs while allowing unfocused fields and native selects`
- ✔ `permits swipe originating on button or link while preserving stationary taps`
- ✔ `ignores diagonal or vertical scroll gestures failing dominance ratio`
- ✔ `ignores gestures exceeding max duration or below min distance`
- ✔ `permits deliberate swipes within 650ms and responsive flicks down to 40px`
- ✔ `does nothing when disabled`
- ✔ `supports custom config overrides`
- ✔ `cycles across all 6 views in sequence`
- ✔ `allows natural biomechanical thumb arcs conforming to 1.25 dominance ratio`
- ✔ `invokes onSwipeDirection callback and updates lastSwipeDirection state`
- ✔ `handleTouchCancel safely aborts active gesture without triggering navigation`

</details>

<details>
<summary><b><code>src/hooks/useNetworkStatus.test.ts</code></b> (5 tests)</summary>

- ✔ `returns online status when navigator.onLine is true`
- ✔ `returns offline status when navigator.onLine is false`
- ✔ `reactively updates when window offline and online events fire`
- ✔ `defaults to online when navigator lacks onLine, supports SSR snapshot, and removes event listeners on unmount`
- ✔ `shares a single online/offline window listener pair and frozen snapshots across subscribers`

</details>

<details>
<summary><b><code>src/hooks/useNotebookMetadataResolver.test.ts</code></b> (3 tests)</summary>

- ✔ `resolves book title, author, and jurisdiction restriction from annotation and featured fixtures, and primes reader store`
- ✔ `resolves metadata from savedBooks/offlineBooks pools and enforces LIFE_70 copyright restriction in GB`
- ✔ `queries remote useBooks for unindexed volume IDs, auto-heals local stores, and hydrates Fellow Scholar profiles when online`

</details>

<details>
<summary><b><code>src/hooks/useNotebookViewController.test.ts</code></b> (3 tests)</summary>

- ✔ `filters highlights, resets page on filter change, switches sort mode, and jumps to reader`
- ✔ `handles source/color filtering, CRUD actions, reflection deletion, clear all, and pagination scroll fallback`
- ✔ `Batch B (F-08.3): exposes isFellowMarginaliaTruncated from useAnnotationStore`

</details>

<details>
<summary><b><code>src/hooks/useOfflineBooks.test.ts</code></b> (28 tests)</summary>

- ✔ `initializes and fetches offline book IDs and metadata on mount`
- ✔ `downloads a single book and updates offline status`
- ✔ `downloads a single book successfully even when cover fetch fails`
- ✔ `handles download failure gracefully`
- ✔ `removes an offline book and refreshes ids`
- ✔ `removes all books in batch`
- ✔ `normalizes authorDetails and embedded lifespan strings when saving a book offline`
- ✔ `normalizes author from favoriteBooks and recentBooks when authors is Anonymous or missing`
- ✔ `handles canonical Book object conversion and empty text failure`
- ✔ `handles removeAll with empty array and handles custom events`
- ✔ `synchronizes offlineBookIds across multiple mounted hook instances via window event broadcast`
- ✔ `handles getOfflineBookIds rejection on mount`
- ✔ `handles getAllOfflineBookMetas and getStorageQuota rejection on mount and offline-updated event`
- ✔ `updates storage quota state across quota change transitions`
- ✔ `handles edge cases in normalizeOfflineAuthors and downloading events`
- ✔ `commits offlineBookIds, offlineBooks, and isLoaded atomically when getAllOfflineBookMetas resolves slower than getOfflineBookIds`
- ✔ `discards stale slower storage reads when a newer offline-updated event completes first`
- ✔ `hydrates newly mounted useOfflineBooks instances synchronously from the warm snapshot cache on Frame 1`
- ✔ `saves epub archives offline as archiveBlob and fail-closes when content_format is none`
- ✔ `preloads reader drawers on downloadBook, uses O(1) isBookOffline Set lookup, and keeps clearOfflineError stable across rerenders`
- ✔ `retains window listeners across partial unmounts and resetOfflineBooksCache, detaching only on 0 subscribers`
- ✔ `drops invalid SVG cover payloads and persists optional translators when downloading offline`
- ✔ `tracks exact offlineBooksBytes, refreshes isPersisted via requestPersistentStorage, and triggers persistence on download`
- ✔ `conditionally warms one /read/<id> shell once per session only when online with existing offline books`
- ✔ `reuses canonical 4-tuple book-content cache on downloadBook and rejects corrupted binary payloads`
- ✔ `skips redundant storage rescans when mounting additional subscribers after load and reuses cached cover blobs`
- ✔ `schedules idle cover backfill via requestIdleCallback and setTimeout fallback and cancels cleanly on unmount`
- ✔ `hits exact 0-hit guards for clearOfflineError, epub archive 404/empty failures, and unmounted backfill abort`

</details>

<details>
<summary><b><code>src/hooks/useOfflineCatalogFallback.test.ts</code></b> (1 tests)</summary>

- ✔ `returns empty results when online and filters/sorts/paginates downloaded books when offline`

</details>

<details>
<summary><b><code>src/hooks/useOfflineCoverImage.test.ts</code></b> (8 tests)</summary>

- ✔ `routes empty, null, Gutenberg, and mirror cover URLs through same-origin /covers/<id>.jpg without external hotlinking`
- ✔ `resolves default R2 cover URL for omitted coverUrl and sets imageError on load error`
- ✔ `resolves same-origin R2 cover route, transitions cleanly to imageError on failure, and resets on prop change`
- ✔ `loads a blob URL from IndexedDB when offline cover blob is available and revokes it on unmount`
- ✔ `serves in-memory cached blob URL synchronously and avoids remote warming on blob URLs`
- ✔ `checks IndexedDB before serving same-origin cover route and warms cache on load miss`
- ✔ `self-heals errored blob cover URLs from IndexedDB and falls back to same-origin R2 only while online`
- ✔ `hydrates SSR markup without mismatch when indexedDB exists, avoids skeleton flicker, and upgrades to cached IDB cover post-hydration`

</details>

<details>
<summary><b><code>src/hooks/useOfflineToggleConfirm.test.ts</code></b> (2 tests)</summary>

- ✔ `downloads non-offline volumes directly and prompts before removing offline copies`
- ✔ `no-ops cleanly when confirmRemoveOfflineBook is invoked with no pending book`

</details>

<details>
<summary><b><code>src/hooks/usePerformanceTier.test.ts</code></b> (4 tests)</summary>

- ✔ `classifies high, medium, and low hardware tiers and caches frozen snapshots`
- ✔ `should respect reduced motion preference and clean up matchMedia listeners on unmount`
- ✔ `reactively updates allowHeavyMotion on matchMedia change events and handles missing matchMedia safely`
- ✔ `shares a single window.matchMedia listener across usePrefersReducedMotion subscribers and handles throwing matchMedia`

</details>

<details>
<summary><b><code>src/hooks/usePersonalCollectionsController.test.ts</code></b> (7 tests)</summary>

- ✔ `filters, sorts, paginates, and clears General and Favorites shelf collections`
- ✔ `excludes is_default shelves from bookshelfDrawerShelves and supports Favorites, Popularity, Progress, and Downloaded shelves`
- ✔ `handles grid vs shelf page sizing, page clamping, and Downloaded auto-fallback when offline cache empties`
- ✔ `prevents placeholder Volume #<id> savedBooks entries from overwriting authentic favorite or catalog titles`
- ✔ `exposes unified activeCollectionView toolbar, drawer, direction, and reset handlers across General and Favorites shelves`
- ✔ `memoizes resolvedOfflineBooks cleanly without duplicating shelf items across unrelated state rerenders`
- ✔ `derives categoryOptions from shelf tags and filters paginatedSavedBooks via onSelectCategory`

</details>

<details>
<summary><b><code>src/hooks/usePublicProfileFellowshipActions.test.ts</code></b> (1 tests)</summary>

- ✔ `invites scholar to Reader Circle, opens/closes symposium modal, and formats confirmation copy`

</details>

<details>
<summary><b><code>src/hooks/usePublicScholarProfile.test.ts</code></b> (5 tests)</summary>

- ✔ `rejects malformed handles immediately and sets not-found title without querying Supabase`
- ✔ `hydrates public profile, pinned accolades, and shelves for a public scholar handle`
- ✔ `uses local own-profile fallback for accolades, saved books, and reactive habits when remote queries are empty`
- ✔ `triggers coalesced fetchFellowshipData when an authenticated visitor views another scholar profile online`
- ✔ `caches non-own public profiles for 2 minutes and reuses hydrated own cloudBookshelves without direct shelf queries`

</details>

<details>
<summary><b><code>src/hooks/useReadingTimer.test.ts</code></b> (11 tests)</summary>

- ✔ `does nothing when disabled or bookId is missing`
- ✔ `does not grant daily streak on mounting until 5 minutes of immersion are completed`
- ✔ `accumulates reading seconds and flushes on interval`
- ✔ `flushes uncommitted seconds on unmount`
- ✔ `stops accumulating seconds when user is idle beyond idleTimeoutMs`
- ✔ `resets idle guard when registerInteraction is invoked`
- ✔ `tracks listening duration when isPlayingTTS is true, even in background tab`
- ✔ `pauses visual reading time when tab is hidden but resumes when visible`
- ✔ `qualifies 5-minute daily streak when 300 seconds of immersion are accumulated`
- ✔ `defaults to 60s periodic flush, skips flushing on visibilitychange hidden, and flushes immediately on pagehide`
- ✔ `uses latest userIdRef when signing in mid-read without stale closure and flushes pending cloud sync on exit`

</details>

<details>
<summary><b><code>src/hooks/useScrollDirection.test.ts</code></b> (11 tests)</summary>

- ✔ `initializes with BOTH header and toolbar visible at top of page`
- ✔ `preserves BOTH_VISIBLE while scrolling down within Hero section (scrollY <= dockOffset)`
- ✔ `preserves header visibility on initial arrival at catalog dock point`
- ✔ `transitions to toolbar-only docked at top-0 on subsequent downward scroll gesture`
- ✔ `transitions to fully hidden during a single long continuous scroll gesture past continuousThreshold`
- ✔ `transitions to fully hidden on third downward scroll gesture`
- ✔ `immediately reveals filter toolbar upon upward scroll reversal`
- ✔ `measures dynamic element offset from DOM when heroDockSelector is provided`
- ✔ `correctly calculates document Y by traversing nested offsetParent hierarchies`
- ✔ `keeps both header and toolbar unconditionally visible when enabled is false while still tracking isDocked`
- ✔ `clamps bottom rubber-band overscroll so bounce-back does not falsely trigger upward reveal`

</details>

<details>
<summary><b><code>src/hooks/useTouchDevice.test.ts</code></b> (8 tests)</summary>

- ✔ `returns true for tactile tablet in portrait (800px, coarse pointer, 10 touch points)`
- ✔ `returns true for tactile tablet in landscape (1200px, coarse pointer, 10 touch points)`
- ✔ `returns true for mobile device (390px, coarse pointer, 5 touch points)`
- ✔ `returns false for non-touch desktop (1920px, fine pointer, 0 touch points)`
- ✔ `returns false for large touch monitors exceeding tablet width (1920px, coarse pointer, 10 touch points)`
- ✔ `detects touch points even when pointer: coarse is not reported by browser`
- ✔ `detects pointer: coarse even when maxTouchPoints is 0`
- ✔ `subscribes to media query changes and unmounts cleanly`

</details>

<details>
<summary><b><code>src/hooks/useViewSwipeTransition.test.ts</code></b> (2 tests)</summary>

- ✔ `computes slide classes from initial direction, ordered triggers, and instant view resets`
- ✔ `ignores bubbling child animations and cleans up ?dir URL param on own animationEnd`

</details>

<details>
<summary><b><code>src/hooks/useVisualViewportKeyboard.test.ts</code></b> (3 tests)</summary>

- ✔ `returns zeros when visualViewport is not supported in the environment`
- ✔ `tracks keyboard height elevation when visual viewport shrinks`
- ✔ `unsubscribes listeners on unmount`

</details>

### 🤖 CLI Ingestion, AST & Docs Pipelines (41 Suites · 281 Tests)

<details>
<summary><b><code>scripts/approval-gate.test.ts</code></b> (5 tests)</summary>

- ✔ `accepts valid single-line chained and multi-line set -e hooks`
- ✔ `rejects empty, comment-only, exit-masking, negated, and incomplete hooks`
- ✔ `accepts full verify-build hooks and rejects --security-only, --fast, and bypass operators`
- ✔ `passes on a valid isolated fixture and on the live repository root`
- ✔ `fails closed on missing configs, invalid JSON, disallowed commands, unknown scripts, and bad hooks`

</details>

<details>
<summary><b><code>scripts/build-dictionary-shards.test.ts</code></b> (2 tests)</summary>

- ✔ `parses Webster 1913 text extracts and truncates defs cleanly to 3 entries and 240 chars`
- ✔ `buckets headwords into 2-letter gzipped shards and enforces the 512 KiB uncompressed ceiling`

</details>

<details>
<summary><b><code>scripts/cut-release.test.ts</code></b> (4 tests)</summary>

- ✔ `parses CLI flags and validates bump modes, dates, and archive limits`
- ✔ `computes SemVer bumps and infers minor vs patch from UNRELEASED`
- ✔ `validates non-empty UNRELEASED and constructs normalized release entries`
- ✔ `rewrites generate-changelog.js source, clears UNRELEASED, and archives overflow entries`

</details>

<details>
<summary><b><code>scripts/ingest-catalog.test.ts</code></b> (8 tests)</summary>

- ✔ `prioritizes explicit NEXT_PUBLIC_GITHUB_REPO and optional contact email`
- ✔ `falls back through GITHUB_REPOSITORY and VERCEL_GIT_REPO_* cleanly`
- ✔ `enforces public-domain copyright=false and contributor records across all curated titles`
- ✔ `returns null bounds when contributor lists are empty`
- ✔ `computes max death across authors and translators under Berne Art. 7bis/Art. 2(3)`
- ✔ `uses birth + 100 heuristic when death_year is missing, and fails closed if any contributor lacks both years`
- ✔ `emits idempotent ON CONFLICT metadata upsert SQL, escapes single quotes safely, and omits retired columns`
- ✔ `resolves NEXT_PUBLIC_SITE_URL, normalized Vercel production domains, and clean default fallback`

</details>

<details>
<summary><b><code>scripts/ingest-translations.test.ts</code></b> (22 tests)</summary>

- ✔ `normalizes common language names and variants to ISO codes`
- ✔ `extracts primary identifying surname across various international conventions`
- ✔ `identifies and quarantines omnibus multi-work collections`
- ✔ `strips subtitles and volume numbers to reveal significant keywords`
- ✔ `blocks disparate authors (Zero False Positive Enforcement)`
- ✔ `permits authentic translations sharing primary authors or translators`
- ✔ `rejects different works by the same prolific author`
- ✔ `matches authentic translations via cognates or subjects`
- ✔ `quarantines omnibuses even if author matches (Defense 2)`
- ✔ `loads offline backup snapshot successfully`
- ✔ `generates atomic transaction with foreign key safe join on public.books`
- ✔ `returns all candidate IDs when supabase client is not provided`
- ✔ `filters out book IDs that do not exist in public.books table`
- ✔ `fails closed by default on database query errors and allows explicit throwOnError: false opt-out`
- ✔ `normalizes canonical origin fallbacks across NEXT_PUBLIC_SITE_URL and Vercel production vars`
- ✔ `builds descriptive Bookarium-Gatekeeper User-Agent strings from explicit or resolved origins`
- ✔ `aborts hung Wikidata SPARQL requests via WIKIDATA_SPARQL_TIMEOUT_MS socket timeout handler`
- ✔ `traverses FRBR P629 links and retries transient 429/503 Wikidata errors`
- ✔ `overrides edition language from catalog, resolves is_original from workLangCode, quarantines omnibus titles, and drops disparate authors`
- ✔ `retries transient FK pre-checks, honors throwOnError, and returns empty Set when catalog is empty`
- ✔ `retries transient batch upserts, bisects failing chunks down to failing rows, and tracks failedRowCount`
- ✔ `appends unified H2 translation run summary to GITHUB_STEP_SUMMARY when path is provided`

</details>

<details>
<summary><b><code>scripts/lib/architecture/diagrams.test.ts</code></b> (1 tests)</summary>

- ✔ `returns all 20 fenced Mermaid diagrams passing validateMermaidDiagramsInMarkdown cleanly`

</details>

<details>
<summary><b><code>scripts/lib/architecture/doc-syncers.test.ts</code></b> (3 tests)</summary>

- ✔ `builds docs/CODEBASE_MAP.md with all 12 subsystem rows, live counts, and Diagrams 18-20`
- ✔ `updates README.md architecture directory markers idempotently on an isolated temp fixture`
- ✔ `syncs PIPELINE_GUIDE.md ci-workflow-steps marker idempotently from .github/workflows/ci.yml`

</details>

<details>
<summary><b><code>scripts/lib/architecture/slice-builders.test.ts</code></b> (3 tests)</summary>

- ✔ `defines all 7 modular architecture subdoc specs`
- ✔ `relativizes repo-root links accurately for docs/architecture/* targets`
- ✔ `derives script test suite layer and role from companion @scope without scriptSuiteMetaMap`

</details>

<details>
<summary><b><code>scripts/lib/ast/architecture-catalogs.test.ts</code></b> (4 tests)</summary>

- ✔ `extracts service worker metadata, worker roles, public assets, and env consumers`
- ✔ `extracts test titles from source AST accurately`
- ✔ `computes live nodeSuites and jsdomSuites dynamically from vitest.config.mts`
- ✔ `computes layerBreakdown test counts from source AST on default includeLayerBreakdown`

</details>

<details>
<summary><b><code>scripts/lib/ast/contracts-catalog.test.ts</code></b> (2 tests)</summary>

- ✔ `preserves exact protection tiers and parses JSDoc contract tags`
- ✔ `extracts contracts catalog cleanly from a synthetic fixture`

</details>

<details>
<summary><b><code>scripts/lib/ast/cross-boundary-coupling.test.ts</code></b> (1 tests)</summary>

- ✔ `maps internal API callers, storage access, and Supabase table touchpoints`

</details>

<details>
<summary><b><code>scripts/lib/ast/dependency-graph.test.ts</code></b> (3 tests)</summary>

- ✔ `computes LF-normalized sizes for text files and raw bytes for binaries`
- ✔ `detects circular runtime deps, layer violations, orphans, and script requires`
- ✔ `caches parsed ASTs by (absPath, cacheTag), invalidates on source change, bounds at 2048 entries, and clears cleanly`

</details>

<details>
<summary><b><code>scripts/lib/ast/runtime-spec-extractor.test.ts</code></b> (2 tests)</summary>

- ✔ `extracts live repository runtime specs with zero missing constants`
- ✔ `returns bounded defaults cleanly on empty temp root`

</details>

<details>
<summary><b><code>scripts/lib/ast-parser.test.ts</code></b> (30 tests)</summary>

- ✔ `detects static circular dependencies with hasCycles while ignoring type-only import cycles`
- ✔ `records parse errors explicitly instead of silently ignoring malformed TypeScript files`
- ✔ `flags static architectural layer violations while allowing type-only references`
- ✔ `extracts inherited and intersected component Props, persist keys via AST, and all route HTTP methods`
- ✔ `extracts SQL tables, functions with nested parentheses, triggers, and full quoted test titles`
- ✔ `verifies live src/ repository graph has zero cycles, zero parse errors, zero orphans, and zero layer violations`
- ✔ `separates runtime edges from inline and declaration type-only imports in the dependency graph`
- ✔ `extracts cross-boundary Supabase tables/RPCs, API callers, signals, storage keys, and scripts CommonJS graph`
- ✔ `orders cross-boundary catalogs with OS-independent UTF-16 codepoint ordering`
- ✔ `verifies live repository cross-boundary signals, API/RPC callers, and scripts graph cleanly`
- ✔ `extracts module-level and symbol-level @scope/@invariant/@rationale/@adr tags across TS and CommonJS without misattribution`
- ✔ `verifies all Tier-1, Tier-2, Tier-3, and Tier-4 protected modules in the live repository maintain valid @scope/@invariant contracts`
- ✔ `verifies zero orphaned lookup keys exist across all 14 live generator registries`
- ✔ `merges unattached JSDoc @scope blocks and flags empty secondary @adr tags cleanly`
- ✔ `detects orphaned lookup keys across all generator registries when modules, deps, workflows, SQL entities, signals, workers, or env vars are removed`
- ✔ `produces deterministic codepoint-sorted consumer lists and LF-normalized text asset sizes regardless of CRLF`
- ✔ `loads hub and deterministic codepoint-sorted docs/architecture/*.md slices while ignoring non-Markdown entries`
- ✔ `loads hub and deterministic codepoint-sorted docs/contracts/*.md slices while ignoring non-Markdown entries`
- ✔ `validates live Mermaid diagrams across docs/ARCHITECTURE.md, docs/architecture/*.md, README.md, docs/GUTENBERG_PARSER.md, and docs/INFRASTRUCTURE.md with zero violations`
- ✔ `rejects parent-child subgraph cycles, compound cycles, unquoted edge parens, HTML-tag swallowing, and orphan nodes in Mermaid diagrams`
- ✔ `validates chained Mermaid flowchart arrows, inline quoted arrow labels, and standalone nodes containing arrows cleanly`
- ✔ `extracts .env.example consumers across default-param env, local loadEnv bindings, and scripts/lib modules without false positives`
- ✔ `discovers declared .env.example and NODE_ENV consumers across root config files and public/sw.js`
- ✔ `discovers R2 and Supabase service-role code consumers on the live repository via extractEnvironmentDependencyCatalog`
- ✔ `extracts workflow YAML branch triggers across inline brackets, indented block lists, and missing blocks`
- ✔ `extracts SQL userScopedTables from delete_current_user() and runtime specs from synthetic fixtures without falling back to defaults`
- ✔ `extracts GitHub Actions workflows and Dependabot config from synthetic YAML fixtures`
- ✔ `extracts live repository runtime specs, governance constants, and workflow catalog consistently`
- ✔ `loadDecisionsCorpus loads single-file and multi-file ADR slices and computes latestAdrId via Math.max`
- ✔ `collects script files recursively excluding data/ and tests, and extracts relative JSON dataRequires`

</details>

<details>
<summary><b><code>scripts/lib/catalog/format-reconciler.test.ts</code></b> (3 tests)</summary>

- ✔ `returns null cleanly when R2 credentials are unset`
- ✔ `writes escaped Post-R2 Format Reconciliation summary markdown`
- ✔ `reconciles fallback content_format updates in Supabase and snapshot cache`

</details>

<details>
<summary><b><code>scripts/lib/catalog/rdf-csv-parsers.test.ts</code></b> (5 tests)</summary>

- ✔ `parses years including BCE and rejects invalid strings`
- ✔ `parses contributors and enforces fail-closed RDF rights clearance`
- ✔ `resolves effective book format honoring preferred formats and fallback flag`
- ✔ `detects leading HTML outage payloads and computes file SHA-256 digests`
- ✔ `streams CSV records accurately including quoted commas`

</details>

<details>
<summary><b><code>scripts/lib/catalog/snapshot-cache.test.ts</code></b> (4 tests)</summary>

- ✔ `computes SHA-256 digests, parses sidecars, and compares timing-safely`
- ✔ `round-trips catalog snapshot cache with checksum verification`
- ✔ `computes Two-Tier quote pool promoted and demoted IDs`
- ✔ `enforces 256 MiB MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES and throws RangeError pre-write when exceeded`

</details>

<details>
<summary><b><code>scripts/lib/catalog/taxonomy-aggregator.test.ts</code></b> (5 tests)</summary>

- ✔ `normalizes slugs and formats category, reading-list, and author labels`
- ✔ `builds taxonomy rows honoring MIN_TAXONOMY_BOOK_COUNT and author stats bounds`
- ✔ `tracks uncapped distinctLanguages on authors and classifies era buckets`
- ✔ `keeps HUB_GENRE_DEFS, HUB_LANGUAGE_DEFS, and HUB_ERA_DEFS in 1:1 parity with seo-hubs.ts and counts hub rows`
- ✔ `skips stale pruning when syncCatalogTaxonomies runs on partial scopes`

</details>

<details>
<summary><b><code>scripts/lib/cli-common.test.ts</code></b> (5 tests)</summary>

- ✔ `exposes the canonical 27 priority Hero book IDs and codepoint sorting`
- ✔ `loads .env.local then .env without overriding existing process env variables`
- ✔ `escapes Markdown table cells and writes GitHub step summaries strictly and best-effort`
- ✔ `computes conservative Berne Art. 7bis lifespan bounds cleanly`
- ✔ `resolves site origin fallbacks, repository URLs, and descriptive User-Agent strings`

</details>

<details>
<summary><b><code>scripts/lib/cli-progress.test.ts</code></b> (4 tests)</summary>

- ✔ `formats durations and ETA suffixes across sub-minute, minute, and multi-hour ranges`
- ✔ `detects interactive TTY vs GitHub Actions / CI environments deterministically`
- ✔ `overwrites padded \r lines cleanly in interactive TTY mode and clears ahead of logEvent and finish`
- ✔ `emits throttled newline heartbeats in CI / non-TTY mode without raw \r and stays silent when disabled`

</details>

<details>
<summary><b><code>scripts/lib/gutenberg-rsync.test.ts</code></b> (5 tests)</summary>

- ✔ `enforces allowed rsync hosts, ftp.ibiblio.org-first auto ordering, sources, and error detection`
- ✔ `resolves native rsync vs Windows WSL rsync and rejects deprecated HTTPS asset mode`
- ✔ `validates allowed feed files and runs shell-free single-file rsync downloads`
- ✔ `probes --list-only freshness metadata, ranks newer mtime first, parses --progress speed tokens, and aborts sustained <64 KB/s transfers`
- ✔ `emits periodic heartbeat progress updates during silent rsync transfers and clears timer on close`

</details>

<details>
<summary><b><code>scripts/lib/mermaid-validator.test.ts</code></b> (3 tests)</summary>

- ✔ `tokenizes flowchart edge chains with inline quoted operators while ignoring non-chain lines`
- ✔ `validates well-formed flowchart and sequence diagrams without violations`
- ✔ `detects unclosed fences, invalid headers, reserved IDs, HTML tags, unquoted edge parens, and orphan nodes`

</details>

<details>
<summary><b><code>scripts/lib/quotes/quote-extractor.test.ts</code></b> (2 tests)</summary>

- ✔ `strips Gutenberg boilerplate markers and splits readable prose paragraphs`
- ✔ `wraps clean quotes, extracts spreads, builds sentinels, deduplicates, and emits SQL`

</details>

<details>
<summary><b><code>scripts/lib/quotes/quote-pool-window.test.ts</code></b> (3 tests)</summary>

- ✔ `computes bounded random delays and schedule windows`
- ✔ `blends Two-Tier candidates without overlap and plans Option-A out-of-window pruning`
- ✔ `loads quote-diff.json files cleanly`

</details>

<details>
<summary><b><code>scripts/lib/quotes/quote-reporting.test.ts</code></b> (3 tests)</summary>

- ✔ `computes tier progress and formats source/count labels`
- ✔ `enforces shouldFailFeaturedQuotesRun thresholds accurately`
- ✔ `formats run reports, console summaries, usage guide, and writes step summaries`

</details>

<details>
<summary><b><code>scripts/lib/r2-delta-planner.test.ts</code></b> (4 tests)</summary>

- ✔ `evaluates PG rich-fallback eligibility accurately`
- ✔ `reads checksum-verified gzipped catalog snapshot files`
- ✔ `prioritizes hero classics, excludes copyrighted uploads, and enforces prune floor`
- ✔ `exports aligned 256 MiB MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES ceiling`

</details>

<details>
<summary><b><code>scripts/lib/r2-sigv4.test.ts</code></b> (5 tests)</summary>

- ✔ `validates R2 credentials strictly (all-unset skip, partial fail-fast, lowercase normalization)`
- ✔ `enforces strict Cloudflare R2 HTTPS endpoint allowlist and deterministic AWS SigV4 signatures`
- ✔ `unescapes XML entities in one CWE-116 safe pass and paginates ListObjectsV2 prefix keys & IDs`
- ✔ `fetches gzipped R2 book text safely with manual redirects, retries, size caps, and optional HTML checks`
- ✔ `escapes Markdown cells, appends Step Summary files, and executes bounded concurrency pools`

</details>

<details>
<summary><b><code>scripts/lib/r2-sync-reporting.test.ts</code></b> (3 tests)</summary>

- ✔ `compacts titles and summarizes active format modes`
- ✔ `enforces failure-ratio threshold via shouldFailR2SyncRun`
- ✔ `formats coverage banner, run report, console summary, and appends step summary`

</details>

<details>
<summary><b><code>scripts/lib/r2-sync-state.test.ts</code></b> (3 tests)</summary>

- ✔ `matches valid book object keys and rejects unrelated prefixes`
- ✔ `prunes expired entries, union-merges maps, and clears cooldowns cleanly`
- ✔ `reads gzipped sync state from R2 and handles missing/error responses safely`

</details>

<details>
<summary><b><code>scripts/lib/schema-workflow-parser.test.ts</code></b> (6 tests)</summary>

- ✔ `extracts tables, explicit per-table columns, indexes, triggers, functions, and delete_current_user targets`
- ✔ `parses single workflows with multiple cron schedules alongside Dependabot config`
- ✔ `extracts SQL function params (required, defaulted, nested precision) and RETURNS TABLE columns`
- ✔ `parses all live non-TRIGGER RPCs and statement-level quota triggers in supabase/schema.sql cleanly`
- ✔ `parses REFERENCING NEW TABLE AS ... FOR EACH STATEMENT triggers alongside FOR EACH ROW triggers`
- ✔ `CQ-22: parses zero-indented YAML block lists and strips trailing inline comments`

</details>

<details>
<summary><b><code>scripts/lib/verify/live-server-probe.test.ts</code></b> (3 tests)</summary>

- ✔ `allocates a free loopback port and sends HTTP probes to 127.0.0.1`
- ✔ `returns promptly from stopChildProcessGracefully when child already exited`
- ✔ `clears NEXT_PUBLIC_SITE_URL for loopback probing and avoids duplicate cross-site cover probes`

</details>

<details>
<summary><b><code>scripts/lib/verify/pass5-docs-and-architecture.test.ts</code></b> (7 tests)</summary>

- ✔ `counts nested .test.ts/.test.tsx suites while skipping node_modules and .next`
- ✔ `returns structured violations and suite count from validateSemanticDocsAndArchitectureParity`
- ✔ `ignores inline backticked mermaid code mentions when verifying architecture diagram counts`
- ✔ `flags stale Service Worker version references in README.md and docs/INFRASTRUCTURE.md`
- ✔ `enforces mandatory .husky/pre-commit parity and rejects --security-only in optional .husky/pre-push`
- ✔ `skips .git directories inside countRepoTestSuites`
- ✔ `flags .github/FUNDING.yml handle drift vs SITE_CONFIG.GITHUB_PROFILE and missing README/package.json in pull_request_template.md`

</details>

<details>
<summary><b><code>scripts/lib/verify/pass5-release-and-freshness.test.ts</code></b> (5 tests)</summary>

- ✔ `compares SemVer strings accurately`
- ✔ `handles non-git temp directories gracefully in freshness & release gates`
- ✔ `allows ## [Unreleased] above SemVer header, full-changelog ADR citation across MINOR bumps, and no hardcoded patch strings in workflow/issue template`
- ✔ `downgrades Gate 7 changelog drift to advisory when advisoryOnly is true`
- ✔ `flags edits inside decomposed scripts/lib/sast/ as behavioral freshness drift`

</details>

<details>
<summary><b><code>scripts/lib/verify/pass5-schema-and-graph.test.ts</code></b> (2 tests)</summary>

- ✔ `flags missing governance docs, missing co-located tests, and SQL<->TS table drift`
- ✔ `exposes validateGraphContractsAndTouchpoints cleanly`

</details>

<details>
<summary><b><code>scripts/open-browser.test.ts</code></b> (4 tests)</summary>

- ✔ `sanitizes local loopback dev URLs and rejects remote, credentialed, query, or non-HTTP inputs`
- ✔ `resolves platform-specific shell-free browser launcher executables`
- ✔ `launches browser once via shell: false, handles spawn errors, and ignores duplicate calls`
- ✔ `polls until HTTP readiness, retries on 500/error, and falls back after maxWaitMs timeout`

</details>

<details>
<summary><b><code>scripts/plan-impact.test.ts</code></b> (9 tests)</summary>

- ✔ `parses CLI flags, deduplicates normalized paths, and flags invalid targets`
- ✔ `normalizes relative paths and rejects traversal, absolute, and drive-prefixed paths`
- ✔ `classifies T1–T6 triggers dynamically including ci.yml generated artifacts`
- ✔ `filters generic basenames from search tokens while keeping full relative paths`
- ✔ `discovers Stage 4a/4c hits, CODEBASE_MAP metadata, @adr tags, and co-located tests in an isolated fixture`
- ✔ `smoke-tests live repo resolution for scripts/plan-impact.js, T2 ci.yml artifacts, and exempt modules`
- ✔ `prefers scripts/lib/verify/pass5-schema-and-graph.js over scripts/verify-build.js for STANDALONE_RUNNER_SCRIPTS`
- ✔ `classifies decomposed scripts/lib/{verify,sast,architecture}/ and approval-gate.js as T4 and dependabot.yml as T5`
- ✔ `scans .github/ISSUE_TEMPLATE/*.yml and .github/FUNDING.yml as Stage 4c guide hits`

</details>

<details>
<summary><b><code>scripts/purge-vercel-cache.test.ts</code></b> (7 tests)</summary>

- ✔ `parses --tags, --target, --dry-run, and --max-retries flags with deduplication and validation`
- ✔ `constructs canonical invalidate-by-tags (default) and dangerously-delete-by-tags (--hard-delete) URLs with optional teamId and rejects empty projectId`
- ✔ `skips cleanly and writes step summary when Vercel credentials are unconfigured or --dry-run is active`
- ✔ `emits a GitHub Actions warning when skipping purge on refs/heads/master without credentials and isolates ambient process.env`
- ✔ `sends authenticated POST requests to invalidate-by-tags by default (and batches > 16 tags) and retries transient 429/5xx errors`
- ✔ `fails fast on non-retryable 401/403/404 responses, validates empty tags, and logs step summary failures safely`
- ✔ `chunks requests at MAX_TAGS_PER_PURGE_REQUEST (16) and supports --hard-delete endpoint`

</details>

<details>
<summary><b><code>scripts/scan-r2-content.test.ts</code></b> (6 tests)</summary>

- ✔ `parses CLI flags strictly with defaults and rejects unsafe or out-of-range inputs`
- ✔ `performs linear literal scanning with sanitized single-line snippets and ReDoS-safe metacharacter handling`
- ✔ `skips cleanly when all R2_* secrets are unset and fails fast on partial R2 configuration`
- ✔ `runs --dry-run using ListObjectsV2 only with 0 GetObject Class B reads`
- ✔ `scans stored books/*.txt.gz files, formats Step Summary with escaped cells, and handles 404 + corrupt gzip`
- ✔ `supports targeted --ids scans without ListObjectsV2, respects --max-minutes budget, and flags excessive failures`

</details>

<details>
<summary><b><code>scripts/sync-featured-quotes.test.ts</code></b> (21 tests)</summary>

- ✔ `enforces Cloudflare R2-only text source normalization and core pool defaults`
- ✔ `parses CLI arguments and rejects retired mirror/delay flags cleanly`
- ✔ `blends Two-Tier candidates (40 Popular + 10 Recent default, or custom 20 + 5) with overlap deduplication and automatic backfill, and prunes out-of-window quotes`
- ✔ `computes randomized float delays and 1.0h–2.0h float schedule windows`
- ✔ `extracts multi-quote spreads, builds sentinel spreads, and merges upsert-only without duplicates`
- ✔ `fails fast on unconfigured R2 credentials and rejects retired PG mirror source modes`
- ✔ `queries public.books by download_count DESC and executes runFeaturedQuotesSync strictly against Cloudflare R2 with sentinel fallback`
- ✔ `tags every blended candidate with its tier, including both backfill directions`
- ✔ `computes zero-query tier progress, counting overlapping books once under Top, with ETA`
- ✔ `formats the Markdown run report with progress, totals, escaped titles and tier labels`
- ✔ `formats initial pool status banner with progress percentages and deficit backfill notes`
- ✔ `logs the initial pool banner and formats single-line dual-progress per-book logs without duplicate worker lines`
- ✔ `appends the report to the GitHub step summary best-effort without ever throwing`
- ✔ `reports manual --ids books with real tiers: already-quoted, topped-up, not-found and force-refreshed, without pruning`
- ✔ `falls back to Manual labels when the tier pool scan fails, and records failed outcomes when R2 reads throw`
- ✔ `consumes --diff-file (quote-diff.json) without scanning the database pool, prioritizes promotedIds, and prunes demotedIds`
- ✔ `discovers 100% of out-of-window quoted books via partial index pagination, applies Option-A cushion & drain, and yields past 500 prunes`
- ✔ `reads books/<id>.txt.gz strictly from private R2 and records non-sentinel r2-miss without touching PG mirrors`
- ✔ `supports --source=auto|r2, rejects --mirrors/--source=mirrors, displays startup Text Source telemetry, and records non-sentinel r2-miss handling`
- ✔ `evaluates infrastructure failure thresholds strictly via shouldFailFeaturedQuotesRun`
- ✔ `condenses routine saves into CI heartbeats above progressThreshold while keeping exceptions visible`

</details>

<details>
<summary><b><code>scripts/sync-gutenberg-catalog.test.ts</code></b> (43 tests)</summary>

- ✔ `parses empty or missing strings safely`
- ✔ `parses single author with standard birth and death years`
- ✔ `parses multiple authors separated by semicolons`
- ✔ `correctly categorizes translators based on role annotations`
- ✔ `correctly ignores illustrators and visual contributors from authors array`
- ✔ `handles BCE year dates correctly`
- ✔ `handles death-only notation`
- ✔ `handles birth-only notation with b., born, or trailing hyphen`
- ✔ `safely parses authors with single-letter initials without mistaking them for birth years`
- ✔ `handles authors without any lifespan dates`
- ✔ `returns nulls for empty inputs`
- ✔ `calculates min birth and max death spanning authors and translators`
- ✔ `sets maxDeath to null when any author or translator has completely unlisted dates under Berne Art. 7bis joint authorship`
- ✔ `uses 100-year longevity heuristic when birth year is known but death year is null`
- ✔ `returns null for malformed or non-text rows`
- ✔ `normalizes valid Gutenberg CSV row into complete Book schema object without formats`
- ✔ `normalizes multi-line and whitespace title strings cleanly`
- ✔ `successfully upserts a batch when Supabase returns no error`
- ✔ `adaptively splits the batch in half when encountering statement timeout`
- ✔ `ignores JSONB key-order differences when all catalog fields match byte-for-byte`
- ✔ `detects even a single-character, single-space, or lifespan year change across any catalog field`
- ✔ `deduplicates duplicate book IDs within a batch and filters out unchanged rows while stripping quotes and retired formats/media_type/content`
- ✔ `retries in place and adaptively splits .in(id, batchIds) when encountering connection pool timeouts`
- ✔ `re-checks database state before retrying a timed-out upsertBatch so already-updated books are not re-sent`
- ✔ `skips pruning if activeCatalogIds is below the safety floor`
- ✔ `scans public.books via keyset pagination, protects Hero classics, and deletes withdrawn book IDs`
- ✔ `triggers the maxPrunePerRun safety circuit breaker when candidate removals exceed cap`
- ✔ `retries keyset scan and delete chunks in place when encountering transient connection pool timeouts`
- ✔ `extracts bookId, download_count, and <dcterms:rights> copyrighted IDs from multi-chunk RDF XML streams`
- ✔ `enforces ftp.ibiblio.org-first rsync ordering, parses RDF archives with progress updates, and preserves cached state if all rsync mirrors fail`
- ✔ `attaches download_count and RDF copyright flags in normalizeCsvRow, preserves cached flags on outage, and detects copyright diffs`
- ✔ `streams pg_catalog.csv.gz via rsync with host failover and sticky dynamic write chunk sizing in upsertBatch`
- ✔ `saves and loads compressed .json.gz snapshot caches and enforces the minCatalogSize safety floor`
- ✔ `diffs incoming batches and reconciles withdrawn books 100% in RAM without querying Supabase when cachedBooksById is provided`
- ✔ `computes Two-Tier quote pool promotedIds, demotedIds, and candidatePoolIds and writes quote-diff.json`
- ✔ `promotes strictly newer rsync mirrors via --list-only probes under auto, verifies exact size & SHA-256, and streams --progress telemetry`
- ✔ `rejects truncated rsync transfers & HTML outage files, aborts throttled hosts <64 KB/s past 45s, and fails over across mirrors`
- ✔ `supports official /cache/epub/feeds/ HTTPS primary with SHA-256/truncation/HTML guards and automatic rsync failover`
- ✔ `appends Markdown rsync transport & SHA-256 summary rows to GITHUB_STEP_SUMMARY when configured`
- ✔ `writes H2 Post-R2 Format Reconciliation summary with final patched snapshot SHA-256`
- ✔ `preserves cached and live-DB copyright=true flags and defers brand-new unverified volumes during RDF outages`
- ✔ `rejects oversized RDF streams and overlong XML lines while killing spawned tar on bomb overflow`
- ✔ `builds pre-aggregated category, reading_list, and author taxonomies and skips partial-run prune cleanly`

</details>

<details>
<summary><b><code>scripts/sync-r2-assets.test.ts</code></b> (21 tests)</summary>

- ✔ `validates server-only R2 credentials strictly and rejects malformed identifiers`
- ✔ `restricts R2 endpoints strictly to HTTPS allowlisted hosts`
- ✔ `parses flags cleanly and rejects malformed or retired HTTPS CLI values`
- ✔ `resolves rsync or wsl-rsync transfer engines safely and rejects retired https mode`
- ✔ `signs canonical ListObjectsV2 query parameters and paginates prefix keys`
- ✔ `fetches and decompresses R2 book text safely and rejects HTML or oversized responses`
- ✔ `reads and prunes expired 90-day entries from _meta/r2-sync-state.json.gz`
- ✔ `prioritizes 27 hero classics then popularity DESC, honors cooldowns, excludes copyrighted uploads, and enforces 50k prune safety floor`
- ✔ `permits withdrawn ID deletion cleanly when full >= 50,000 catalog is verified within prune cap`
- ✔ `automates rich fallback for missingTexts entries with eligible pg_formats unless cooled down in unrecoverableTexts or already cached`
- ✔ `executes shell-free rsync --files-from batches, compresses texts, uploads R2 assets, records misses, and writes bounded summary tables`
- ✔ `rejects retired HTTPS fallback mode, requires rsync/wsl-rsync binaries, caps huge ledgers cleanly, and skips unconfigured runs`
- ✔ `decodes ListObjectsV2 XML entities in a single pass without double-unescaping doubly-encoded payloads`
- ✔ `enforces strict partial/invalid R2 config validation, preserves remote sync state across read failures & races, and handles budgets, concurrency, purge tags, and failure ratios`
- ✔ `supports --rsync-host ordering (auto/aleph -> ibiblio and ibiblio -> aleph) with automatic multi-host rsync failover`
- ✔ `passes valid UTF-8 (including ASCII, multi-byte, and UTF-8 BOM) through untouched`
- ✔ `transcodes legacy ISO-8859-1 and Windows-1252 bytes cleanly to UTF-8 without replacement chars`
- ✔ `omits retired pg<id>.txt.utf8 from ::gutenberg-epub manifests, transcodes legacy -8.txt fallbacks, and enforces MAX_R2_BOOK_BYTES post-transcode`
- ✔ `gates rawNeedsText on RDF pg_formats, separates existingTextsCount from existingReadableCount, and eliminates phantom Remaining counts`
- ✔ `sub-chunks Pass 3 at richBatchSize, skips empty Pass 1 manifests, parses --progress telemetry, logs per-book outcomes, promotes fresh aleph mirror, and stops cleanly on budget`
- ✔ `enforces rsync option-injection guards, WSL -- prefix, stat.size caps, and Markdown escaping`

</details>

### 🧩 UI Primitives, Motion, Config & Test Harness (51 Suites · 230 Tests)

<details>
<summary><b><code>src/components/motion/ContentCrossfade.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders children with default page-turn variant and overflow-anchor:none`
- ✔ `supports custom variants: fade, slide-left, and slide-right`
- ✔ `merges custom className and passes inline styles`

</details>

<details>
<summary><b><code>src/components/motion/motion-config.test.ts</code></b> (2 tests)</summary>

- ✔ `defines spring physics, cubic-bezier easing arrays, and duration tokens`
- ✔ `defines fadeInVariants and staggerContainerVariants using motionTokens`

</details>

<details>
<summary><b><code>src/components/motion/MotionReveal.test.tsx</code></b> (3 tests)</summary>

- ✔ `should render children elements properly`
- ✔ `supports staggerChild and disabled modes cleanly inside StaggerGroup`
- ✔ `merges positive delay cleanly without breaking rendering`

</details>

<details>
<summary><b><code>src/components/motion/StaggerGroup.test.tsx</code></b> (3 tests)</summary>

- ✔ `should render staggered child nodes`
- ✔ `renders cleanly when disabled is true`
- ✔ `supports compact fast-stagger mode for dense grids`

</details>

<details>
<summary><b><code>src/components/ui/Alert.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders info, success, warning, error, and neutral role defaults accurately`
- ✔ `supports stacked vertical layout when footer slot is supplied`

</details>

<details>
<summary><b><code>src/components/ui/AmbientCapsuleDock.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders the floating capsule dock, ambient aura, and pointer interaction handlers`

</details>

<details>
<summary><b><code>src/components/ui/AmbientSanctuaryGlow.test.tsx</code></b> (9 tests)</summary>

- ✔ `renders an aria-hidden pointer-events-none borderless container with warm/card defaults`
- ✔ `applies the configured semantic corner glow classes for tone="warm"`
- ✔ `applies the configured semantic corner glow classes for tone="celebration"`
- ✔ `applies the configured semantic corner glow classes for tone="calm"`
- ✔ `applies the configured semantic corner glow classes for tone="alert"`
- ✔ `applies the configured semantic corner glow classes for tone="neutral"`
- ✔ `applies the configured dimensions for scale="hero" and forwards className`
- ✔ `applies the configured dimensions for scale="card" and forwards className`
- ✔ `applies the configured dimensions for scale="compact" and forwards className`

</details>

<details>
<summary><b><code>src/components/ui/BackToTop.test.tsx</code></b> (6 tests)</summary>

- ✔ `does not render when scrollY is below threshold`
- ✔ `renders when scrolled past threshold`
- ✔ `scrolls smoothly to top when clicked`
- ✔ `hides when scrolling back below threshold`
- ✔ `renders immediately on mount when initial window.scrollY is already above threshold`
- ✔ `scrolls instantly when prefers-reduced-motion: reduce matches`

</details>

<details>
<summary><b><code>src/components/ui/Badge.test.tsx</code></b> (3 tests)</summary>

- ✔ `should render badge content with variant and size classes`
- ✔ `should render success variant correctly`
- ✔ `should render default secondary variant and md size`

</details>

<details>
<summary><b><code>src/components/ui/BottomSheetDrawerShell.test.tsx</code></b> (3 tests)</summary>

- ✔ `splits and toggles CSV filter tokens accurately`
- ✔ `renders nothing when closed and handles Escape, backdrop click, reset, and apply actions when open`
- ✔ `portals into document.body at z-[10010], focuses the dialog container without highlighting Close, and traps Tab navigation`

</details>

<details>
<summary><b><code>src/components/ui/BrandLogo.test.tsx</code></b> (4 tests)</summary>

- ✔ `renders default soaring book emblem with optically centered viewBox and default attributes`
- ✔ `correctly namespaces gradient IDs and fill references using custom idPrefix`
- ✔ `applies custom className and forwards extra SVG attributes`
- ✔ `removes aria-hidden when an explicit aria-label is provided for accessibility`

</details>

<details>
<summary><b><code>src/components/ui/Button.test.tsx</code></b> (7 tests)</summary>

- ✔ `should render button text and handle click events`
- ✔ `should display loading spinner and disable button when isLoading is true`
- ✔ `should apply variant and size classes properly`
- ✔ `should render polymorphically with as="a" and apply chip size styling`
- ✔ `supports all 6 variants, all 5 sizes, and forwards refs to the underlying element`
- ✔ `uses disabled:cursor-not-allowed without blocking pointer hover tooltips on disabled buttons`
- ✔ `exports buttonVariants with hover:* for links and maps disabled polymorphic links to aria-disabled`

</details>

<details>
<summary><b><code>src/components/ui/Card.test.tsx</code></b> (1 tests)</summary>

- ✔ `should render card children properly`

</details>

<details>
<summary><b><code>src/components/ui/CompendiumAuthorLinks.test.tsx</code></b> (3 tests)</summary>

- ✔ `links multiple raw Gutenberg authors without splitting comma names and calls stopPropagation/onNavigate`
- ✔ `keeps a single "Last, First" string author intact without comma splitting`
- ✔ `renders plain text for placeholder authors, empty lists, and offline mode`

</details>

<details>
<summary><b><code>src/components/ui/ConfirmActionModal.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders heading, description, optional preview children, and invokes onClose and onConfirm`
- ✔ `supports primary tone, omitted heading, and disabled loading state`
- ✔ `uses semantic destructive variant and supports optional backdropClassName override`

</details>

<details>
<summary><b><code>src/components/ui/CursorTooltip.test.tsx</code></b> (15 tests)</summary>

- ✔ `renders null when not visible`
- ✔ `renders null when mousePos is null`
- ✔ `renders in document.body with applied coordinate offsets`
- ✔ `flips horizontal and vertical transform offsets near right and bottom viewport edges and supports multiline wrapping`
- ✔ `suppresses native title on mouseover, renders stylized tooltip after 300ms, and restores title on mouseout`
- ✔ `ignores elements inside data-cursor-tooltip-zone="true" and dismisses on scroll or keydown`
- ✔ `copies book link on clicking a data-copy-book-id block, morphs tooltip in-place to "Copied link to book!", and reverts after 1800ms`
- ✔ `supports keyboard Enter/Space activation on handleCopyBookLinkClick and direct document click fallback`
- ✔ `tracks mousemove, switches targets cleanly, clears on empty titles or scroll/mousedown, and ignores hover:none devices`
- ✔ `renders CopyBookLinkBlock as div or inline span with click/Enter/Space clipboard copy and tooltip sync`
- ✔ `CopyBookLinkButton renders accessible sibling button attributes, stops propagation, and defaults author to Anonymous`
- ✔ `GlobalTitleTooltip supports keyboard focusin/focusout and Escape dismissal`
- ✔ `hits exact 0-hit native title backup/restore on focusIn, switch-before-timer, and copy-revert cleanup`
- ✔ `links aria-describedby to the live tooltip id, restores pre-existing tokens, and preserves copy confirmation on Enter/Space`
- ✔ `clears active tooltip on focusOut outside active element and preserves tooltip on internal focusOut`

</details>

<details>
<summary><b><code>src/components/ui/EditorialUnderlineTabs.test.tsx</code></b> (6 tests)</summary>

- ✔ `renders tabs with active underline, responsive label visibility, count badges, and handles selection`
- ✔ `supports aria-pressed selection mode when selectionAttr is aria-pressed`
- ✔ `displays all tab labels inline by default when tabs.length <= 2`
- ✔ `renders zero-shift fixed grid columns, uniform active/inactive padding, compact mobile labels, and roving keyboard navigation`
- ✔ `renders inline 2-tab capsule layout, supports aria-pressed & >4 tabs fallback, and glides GPU capsule when measurable`
- ✔ `supports default Arrow/Home/End keyboard navigation, buttonId/ariaControls, and renders div tablist on underline variant`

</details>

<details>
<summary><b><code>src/components/ui/Input.test.tsx</code></b> (5 tests)</summary>

- ✔ `should render input and handle text changes`
- ✔ `should render clear button when onClear is provided and value is not empty`
- ✔ `supports opt-in typewriterPlaceholder alongside empty and filled states`
- ✔ `isolates typewriter overlay classes from background/border bleed and supports compact search props`
- ✔ `strips opaque background classes from implicit typewriter overlays when overlayClassName is omitted`

</details>

<details>
<summary><b><code>src/components/ui/Modal.test.tsx</code></b> (10 tests)</summary>

- ✔ `should not render anything when isOpen is false`
- ✔ `should render modal content when isOpen is true`
- ✔ `should trigger onClose when clicking backdrop or pressing Escape`
- ✔ `supports custom backdropClassName to override default dimming`
- ✔ `portals modal dialog directly into document.body outside transformed parent containers and sets data-no-swipe`
- ✔ `supports custom zIndexClassName, ariaLabel, and ariaLabelledBy overrides`
- ✔ `binds dynamic unique useId to dialog title and aria-labelledby`
- ✔ `traps keyboard Tab and Shift+Tab navigation within modal dialog`
- ✔ `restores focus to previously active element on modal unmount`
- ✔ `preserves input focus when parent re-renders with a new inline onClose callback`

</details>

<details>
<summary><b><code>src/components/ui/OfflineToggleIconButton.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders available, offline hover-swap, downloading, and unavailable states across variants`
- ✔ `respects stopPropagation, hover handlers, omitted titles, and restricted modes`

</details>

<details>
<summary><b><code>src/components/ui/Pagination.test.tsx</code></b> (9 tests)</summary>

- ✔ `renders null when totalPages is 1 or less`
- ✔ `renders pagination controls when totalPages is greater than 1`
- ✔ `disables previous button on the first page`
- ✔ `disables next button on the last page`
- ✔ `navigates to previous and next pages via buttons`
- ✔ `navigates directly to a page when a page pill button is clicked`
- ✔ `marks current page with aria-current="page"`
- ✔ `renders item range counts when totalItems and pageSize are provided`
- ✔ `renders ellipses for large totalPages counts`

</details>

<details>
<summary><b><code>src/components/ui/PasswordStrengthMeter.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders nothing when strength is empty or score is 0 without label`
- ✔ `renders score segments and label for Moderate password`
- ✔ `renders all 3 segments filled for Strong password`

</details>

<details>
<summary><b><code>src/components/ui/RemoveCollectionBookModal.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders Remove from Favorites modal with book title and triggers onConfirm / onClose`
- ✔ `renders Remove from Bookshelf modal with generic fallback when bookTitle is omitted`
- ✔ `does not render when isOpen is false or collectionType is null`

</details>

<details>
<summary><b><code>src/components/ui/RemoveOfflineBookModal.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders modal with book title and reassurance message when open`
- ✔ `triggers onConfirm when Remove Download button is clicked`
- ✔ `triggers onClose when Cancel button is clicked`
- ✔ `renders generic fallback prompt when bookTitle is omitted`
- ✔ `does not render when isOpen is false`

</details>

<details>
<summary><b><code>src/components/ui/SectionHeader.test.tsx</code></b> (5 tests)</summary>

- ✔ `renders title text inside default h2 with decorative flank lines`
- ✔ `supports custom semantic heading tag and hiding flank lines`
- ✔ `renders eyebrow, title, and subtitle correctly`
- ✔ `renders optional children like buttons or badges`
- ✔ `applies responsive mobile typography, flank line sizing, and vertical margins`

</details>

<details>
<summary><b><code>src/components/ui/SegmentedControl.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders accessible toggle group, emits selected values, and applies custom per-option styles`
- ✔ `supports custom isSelected tolerance predicates and omitting aria-pressed when disabled`
- ✔ `toggles between two options on active-segment click only when toggleOnActiveClick is true and options.length === 2`

</details>

<details>
<summary><b><code>src/components/ui/Select.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders a bare <select> with zero wrapper div by default and forwards ref + optgroups`
- ✔ `renders relative wrapper, leading icon, and trailing chevron only when configured`

</details>

<details>
<summary><b><code>src/components/ui/Skeleton.test.tsx</code></b> (2 tests)</summary>

- ✔ `renders accessible aria-hidden placeholder with reduced-motion safeguard by default`
- ✔ `supports circular and pill variants alongside custom aria attributes`

</details>

<details>
<summary><b><code>src/components/ui/StarRating.test.tsx</code></b> (8 tests)</summary>

- ✔ `renders 5 interactive star buttons in interactive mode`
- ✔ `marks the active star as aria-checked`
- ✔ `calls onChange with star index on click`
- ✔ `toggles rating off (calls onChange with null) when clicking active star`
- ✔ `updates display rating on hover and restores on mouse leave with fixed width to prevent layout shift`
- ✔ `supports keyboard navigation with arrow keys, Home, End, focus tracking, and 24px minimum target sizing`
- ✔ `renders correctly in readOnly mode without interactive buttons`
- ✔ `supports compactOnMobile in readOnly mode hiding stars 2 to 5 on mobile viewports`

</details>

<details>
<summary><b><code>src/components/ui/Switch.test.tsx</code></b> (3 tests)</summary>

- ✔ `renders accessible button switch mode with aria-checked and thumb slide state`
- ✔ `applies disabled cursor-not-allowed and peer-disabled cues in checkbox mode`
- ✔ `renders checkbox-backed peer switch compatible with .toBeChecked() assertions`

</details>

<details>
<summary><b><code>src/components/ui/Textarea.test.tsx</code></b> (1 tests)</summary>

- ✔ `forwards ref, applies variant styles without forcing resize-none on reader variant, and handles change events`

</details>

<details>
<summary><b><code>src/components/ui/ThemeIcon.test.tsx</code></b> (1 tests)</summary>

- ✔ `renders Sun, Coffee, and Moon icons with contrast tones and optional aria-hidden`

</details>

<details>
<summary><b><code>src/components/ui/TypewriterPlaceholder.test.tsx</code></b> (6 tests)</summary>

- ✔ `advances state machine cleanly across paused, deleting, paused_empty, and typing phases`
- ✔ `cycles through title -> author -> #ID via timer steps and resets cleanly when value clears`
- ✔ `renders plain passthrough <input> without wrapper DOM when typewriter is omitted`
- ✔ `TypewriterInput toggles placeholder transparency cleanly when animating and stops when user types`
- ✔ `stays inactive under prefers-reduced-motion`
- ✔ `pauses cycling timers while document.visibilityState is hidden`

</details>

<details>
<summary><b><code>src/config/accolades-config.test.ts</code></b> (3 tests)</summary>

- ✔ `defines complete visual token mappings for all 4 accolade tiers`
- ✔ `defines all 6 filter categories starting with "all"`
- ✔ `evaluates all 15 bookplate accolades accurately across empty and populated contexts`

</details>

<details>
<summary><b><code>src/config/annotation-tokens.test.ts</code></b> (6 tests)</summary>

- ✔ `contains configurations for all 7 archival highlight colors`
- ✔ `populates ANNOTATION_COLOR_LIST with all 7 items`
- ✔ `provides complete styling tokens for each color theme`
- ✔ `exports valid fallback class for all colors filter badge`
- ✔ `exports proprietary BOOKMARK_DRAWER_TOKEN leather-brown styling separate from highlight colors`
- ✔ `exports FELLOW_NOTEBOOK_CARD_TOKEN outside ANNOTATION_COLOR_CONFIG`

</details>

<details>
<summary><b><code>src/config/api-endpoints.test.ts</code></b> (1 tests)</summary>

- ✔ `exposes strictly internal Next.js App Router API routes backed by private Cloudflare R2`

</details>

<details>
<summary><b><code>src/config/catalog-filters.test.ts</code></b> (2 tests)</summary>

- ✔ `defines chronological LITERARY_ERAS with valid start < end boundaries`
- ✔ `defines all 32 Project Gutenberg Bookshelf & Subject facets and 20 top languages with progressive disclosure limits`

</details>

<details>
<summary><b><code>src/config/challenges-config.test.ts</code></b> (3 tests)</summary>

- ✔ `defines four quarterly zero-UGC seasonal anthologies targeting 3 volumes each`
- ✔ `resolves the active calendar season cleanly across all 12 months`
- ✔ `looks up anthology definitions by SeasonalChallengeId`

</details>

<details>
<summary><b><code>src/config/featured-books.test.ts</code></b> (14 tests)</summary>

- ✔ `exports a curated list of featured hero books with Pride and Prejudice as primary default`
- ✔ `identifies curated featured classic volumes by id or case-insensitive title`
- ✔ `prioritizes multi-spread passages from book.quotes when present on the volume`
- ✔ `returns the canonical 1-spread static fallback for featured books when Supabase quotes are not yet loaded`
- ✔ `synthesizes truthful bibliographic edition spread for non-featured catalog books without generic other-author quotes`
- ✔ `allows all featured books in the US public domain`
- ✔ `filters out Life+70 and Life+100 restricted authors or translators in Romania (RO) and Mexico (MX)`
- ✔ `deterministically rotates the hourly hero book every 3,600,000 ms`
- ✔ `advances getDailyEditorialBook to the next candidate when it collides with heroBookId and wraps around at the end`
- ✔ `identifies Classics by canonical ID, pre-1900 author death_year, or classical taxonomy`
- ✔ `maps CatalogBook to FeaturedHeroBook using exclusively database quotes`
- ✔ `selects Featured Book from the entire quoteEnrichedBooks pool and supports topic/language filters`
- ✔ `selects Classic of the Day strictly from Classics in quoteEnrichedBooks and avoids heroBookId collision`
- ✔ `enriches SSR fallback when ssrMatch is present and preserves SSR fallback across 12-hour cache window boundaries without swapping`

</details>

<details>
<summary><b><code>src/config/library-tokens.test.ts</code></b> (5 tests)</summary>

- ✔ `contains all expected library section keys`
- ✔ `guarantees non-empty class strings and valid metadata for every section`
- ✔ `preserves intentional conceptual grouping between bookshelf and customShelves`
- ✔ `maps correct route targets for favorites and notebook`
- ✔ `retrieves tokens via getLibraryTheme helper correctly`

</details>

<details>
<summary><b><code>src/config/literary-quotes.test.ts</code></b> (3 tests)</summary>

- ✔ `maintains a rich collection of unique, well-formed literary quotes`
- ✔ `returns all quotes for US default jurisdiction and filters Life+70 / Life+100 restricted quotes`
- ✔ `handles empty candidate pools and small distinct-book pools in selectHourlyLiteraryQuotes`

</details>

<details>
<summary><b><code>src/config/reader-config.test.ts</code></b> (6 tests)</summary>

- ✔ `defines valid font size boundaries, device defaults, and presets`
- ✔ `resolves device-adaptive default font size across phone, tablet, and desktop widths`
- ✔ `defines valid gesture and damped pinch-to-zoom thresholds`
- ✔ `defines page-turn transition defaults, timings, and hardware-tier resolution`
- ✔ `defines dual-page spread config and breakpoint eligibility (>= 1024px)`
- ✔ `computes tactile interactive curl spans, flick commit decisions, and settle durations`

</details>

<details>
<summary><b><code>src/config/reader-themes.test.ts</code></b> (4 tests)</summary>

- ✔ `returns valid config tokens for all supported themes`
- ✔ `falls back gracefully to light theme for null, undefined, or invalid theme`
- ✔ `correctly cycles through themes with NEXT_READER_THEME`
- ✔ `maps every ReaderFontFamily key in READER_FONT_FAMILY_CLASS cleanly`

</details>

<details>
<summary><b><code>src/config/routes.test.ts</code></b> (5 tests)</summary>

- ✔ `provides static canonical routes`
- ✔ `builds dynamic reader route with id`
- ✔ `builds dynamic public profile route with sanitized username`
- ✔ `builds clean crawler cover and OpenGraph reading card asset routes`
- ✔ `builds clean view path route correctly`

</details>

<details>
<summary><b><code>src/config/site-config.test.ts</code></b> (6 tests)</summary>

- ✔ `provides site branding and metadata constants`
- ✔ `normalizes site origins and resolves canonical SITE_URL / SITE_HOST fallback chain`
- ✔ `dynamically resolves repository URL across environments without hardcoding personal usernames`
- ✔ `builds Project Gutenberg-compliant descriptive User-Agent strings with optional contact email`
- ✔ `builds canonical Gutenberg ebook URL and defines legal intake form property`
- ✔ `provides persistent storage keys`

</details>

<details>
<summary><b><code>src/config/spine-styles.test.ts</code></b> (6 tests)</summary>

- ✔ `resolves format badge labels only for special rich archive formats (omitting TXT)`
- ✔ `exposes 8 theme-adaptive cloth swatches with balanced surfaces, 4 fine-press finishes, and 5 material textures`
- ✔ `classifies book subjects and bookshelves into editorial genre families with fallback`
- ✔ `derives deterministic bounded spine dimensions, genre-paired materiality, title scales, and line clamping`
- ✔ `de-duplicates adjacent swatches and textures, computes neighbor depth flags, print-run tones, and multi-directional leans`
- ✔ `handles edge-case negative or non-finite book IDs gracefully`

</details>

<details>
<summary><b><code>src/config/translation-languages.test.ts</code></b> (3 tests)</summary>

- ✔ `contains curated popular languages with valid codes and flags`
- ✔ `contains complete alphabetized language catalog`
- ✔ `resolves languages correctly by full code or prefix`

</details>

<details>
<summary><b><code>src/config/views.config.test.ts</code></b> (6 tests)</summary>

- ✔ `contains all 4 primary navigation items`
- ✔ `has valid labels, titles, and icons for each nav item`
- ✔ `assigns correct countKey for collections`
- ✔ `has label and activeColor configuration for all views including account and compendium`
- ✔ `correctly calculates catalog titles and subtitles`
- ✔ `correctly formats bookshelf content`

</details>

<details>
<summary><b><code>src/instrumentation.test.ts</code></b> (3 tests)</summary>

- ✔ `exposes a no-op register() hook`
- ✔ `strips query strings and hashes and omits headers/cookies from formatted error logs`
- ✔ `emits single-line structured JSON via console.error in onRequestError() and normalizes non-Error values`

</details>

<details>
<summary><b><code>src/mocks/handlers.test.ts</code></b> (6 tests)</summary>

- ✔ `intercepts hosted Supabase endpoints across rest, auth, storage, realtime, functions, and graphql with 503 offline fallback`
- ✔ `intercepts local Supabase CLI :54321 endpoints cleanly without live socket I/O`
- ✔ `provides deterministic catalog and content mocks via MSW`
- ✔ `throws fail-closed when handleUnhandledMswRequest sees unmocked Supabase, :54321, or external URLs`
- ✔ `enforces fail-closed MSW v3 frame interception across HTTP and WebSocket frames`
- ✔ `maintains live-route parity across /api/books, taxonomies, content archives, translations, OG cards, and auth/callback`

</details>

<details>
<summary><b><code>src/test/service-worker.test.ts</code></b> (6 tests)</summary>

- ✔ `install precaches static assets with credentials omitted and skips uncacheable responses`
- ✔ `activate removes legacy caches while retaining current CACHE_NAME and claims clients`
- ✔ `message CACHE_URLS sanitizes URLs, caps extracted assets at 40, deduplicates /read/ shells, and applies 50-entry FIFO eviction`
- ✔ `protects /compendium and /account shells and refreshes shells + prunes stale chunks on build skew`
- ✔ `fetch enforces bypass rules, offline /api 503 JSON, RSC HTML-substitution ban, icon ignoreSearch fallback, and /read shell fallback`
- ✔ `Batch C (SEC-L5): rejects cross-origin/empty message origins, skips no-cache/Vary:*/markdown responses, bypasses exact prefixes, and avoids root text/markdown collisions`

</details>

---

## 🧹 Static Analysis & Dead Code Audit (ESLint 10 & Knip)

- **ESLint 10 Code Quality**: **0 errors**, **0 warnings**
- **Knip Dead Code & Unused Exports**: **0 issues** (0 unused files, 0 unused dependencies, 0 dead exports)
---

## Quality Gate Verification
All 7 Closed-Loop Quality Gateways passed with zero blockers. The application is release-ready.
