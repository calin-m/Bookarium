# Bookarium System Contracts & Behavioral Invariants (AST-Compiled)

> **Auto-Generated Living Specification**: This document is 100% compiled by [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js) using [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js). Never edit this file directly — author `@scope`, `@invariant`, `@rationale` (`@why`), and `@adr` JSDoc tags in source files and run `npm run docs:contracts` (or `npm run docs:sync`).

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

- **Total Scanned Executable Modules**: `409` (`src/**`, `scripts/**/*.js`, `next.config.ts`, `public/sw.js`)
- **Annotated Contract Modules**: `232` (**56.7%** coverage; `29` Tier-1 + `48` Tier-2 + `78` Tier-3 + `63` Tier-4 = `218` Protected)
- **Extracted Module Invariants**: `300`
- **Symbol-Level Contracts**: `1`
- **Pending Annotation Queue**: `177` *(auto-ranked below by AST blast radius & external boundary exposure)*

| Architectural Layer | Total Modules | Contracted | Pending | Coverage |
| :--- | :---: | :---: | :---: | :---: |
| **Edge Proxy & API Routes** | `14` | `14` | `0` | 100.0% |
| **Domain Engines & Adapters** | `76` | `75` | `1` | 98.7% |
| **State Stores (Zustand)** | `10` | `10` | `0` | 100.0% |
| **React Hooks & Queries** | `52` | `31` | `21` | 59.6% |
| **Web Workers** | `2` | `2` | `0` | 100.0% |
| **App Router Pages & Layouts** | `47` | `31` | `16` | 66.0% |
| **UI & Feature Components** | `162` | `38` | `124` | 23.5% |
| **Config & Type Contracts** | `19` | `12` | `7` | 63.2% |
| **CLI Pipelines & Governance** | `27` | `19` | `8` | 70.4% |

---

## 🛡️ Active Behavioral Contracts & Invariants

### Layer: Edge Proxy & API Routes (14 Contracted)

#### [`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Bounded Satori `1200x630` OpenGraph reading card PNG cache/coalescer (`bookCardPngLru` / `MAX_BOOK_CARD_PNG_CACHE_ENTRIES = 64` via `og-card-renderer.ts`) powering `/og/books/[file]` (re-exporting `enforceBookAssetJurisdictionGate` from `jurisdiction-gate.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce unified `HTTP 451` US + international copyright blocking (`503 no-store` fail-closed on transient Supabase metadata outages across both US and non-US callers, `404 no-store` on confirmed missing rows, and `503 no-store` for non-US unconfigured lookups) ahead of OpenGraph card rendering (`enforceBookAssetJurisdictionGate`), render neutral `ARCHIVE #<bookId>` / `Public Domain Volume #<bookId>` labels on standalone PNG cards via `renderCachedOgCardPng` (`__bookariumBookCardPngLru` + `__bookariumBookCardInFlight`, `clearBookCardPngCache()`) without unlinked Project Gutenberg trademark stamps (`1.E.5`), and emit explicit `CONTENT_CARD_CACHE_CONTROL` + `resolveBookAssetVaryHeader(metadata)` while never caching errors.
- **Design Rationale (`@rationale`)**:
  - Centralizing isolate-local PNG coalescing and shared Satori primitives keeps `/og/books/[file]` isolated from `/covers/[file]` and `/api/books/content` so non-OG routes never trace `next/og`, `@img/sharp`, or `resvg.wasm`.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/og/books/[file]/route.ts`](../src/app/og/books/[file]/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/asset-renders.test.ts`](../src/app/api/books/content/asset-renders.test.ts) (3 tests)

#### [`src/app/api/books/content/cover-asset.ts`](../src/app/api/books/content/cover-asset.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Standalone server-side R2 cover image streamer (`fetchR2CoverAssetResponse`, `CONTENT_COVER_CACHE_CONTROL`, `DEFAULT_R2_COVER_HEADERS`) shared across `/covers/[file]` and `/api/books/content?type=cover` without importing `next/og` / `sharp`.
- **Behavioral Invariants (`@invariant`)**:
  - Serve binary JPEG covers strictly from private Cloudflare R2 (`404 no-store` on miss/unconfigured, `502 no-store` on R2 upstream error), emit `CONTENT_COVER_CACHE_CONTROL` (`public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000`), `Vary: Accept-Encoding`, surgical `Vercel-Cache-Tag: covers,cover:<bookId>` (`buildDefaultR2CoverHeaders`), and `Cross-Origin-Resource-Policy: same-origin` (`DEFAULT_R2_COVER_HEADERS`), and never cache error responses.
- **Design Rationale (`@rationale`)**:
  - Isolating R2 cover streaming away from `asset-renders.ts` keeps `next/og` (`@img/sharp` / `libvips` and `resvg.wasm`, ~22 MB) out of `/covers/[file]` serverless function traces while keeping CDN headers identical.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts), [`src/app/covers/[file]/route.ts`](../src/app/covers/[file]/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/cover-asset.test.ts`](../src/app/api/books/content/cover-asset.test.ts) (2 tests)

#### [`src/app/api/books/content/jurisdiction-gate.ts`](../src/app/api/books/content/jurisdiction-gate.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure non-OG `HTTP 451` jurisdiction clearance gate (`enforceBookAssetJurisdictionGate`) and global-PD `Vary` resolver (`resolveBookAssetVaryHeader`) shared across `/api/books/content` and `/og/books/[file]` without importing `next/og`, `@img/sharp`, or `resvg.wasm`.
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate US and international copyright clearance with `allowCookieFallback: false` directly against `resolveBookMetadataStatus(bookId)` (eliminating shared status map races and returning `503 no-store` fail-closed on transient Supabase metadata outages, `404 no-store` on confirmed missing rows, `503 no-store` on non-US unconfigured lookups, and `451` on restricted volumes), and collapse `Vary` strictly to `'Accept-Encoding'` via `resolveBookAssetVaryHeader` ONLY when `metadata !== null && metadata.copyright !== true && isBookPublicDomainInJurisdiction(metadata, 'US').isAllowed && isBookPublicDomainInJurisdiction(metadata, 'MX').isAllowed` (universally public-domain clearance); otherwise emit `resolveVaryCountryHeader()`.
- **Design Rationale (`@rationale`)**:
  - Separating jurisdiction enforcement from Satori/Resvg rendering keeps `/api/books/content` free of the ~22 MB `next/og` bundle trace, while collapsing `Vary` on universally public-domain classics unifies ~200 country Edge cache keys into a single global CDN entry with zero Edge Middleware.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts), [`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/jurisdiction-gate.test.ts`](../src/app/api/books/content/jurisdiction-gate.test.ts) (6 tests)

#### [`src/app/api/books/content/metadata-cache.ts`](../src/app/api/books/content/metadata-cache.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-side shared LRU metadata (`MAX_METADATA_CACHE_ENTRIES` = `MAX_SHARED_BOOK_METADATA_ENTRIES` via `getSharedBookMetadataCache()`) and bounded `BoundedLruCache` plain-text (`MAX_CACHED_BOOKS`, `MAX_CACHEABLE_BOOK_CHARS`, `CACHE_TTL_MS`) caches powering `/api/books/content` copyright resolution and private Cloudflare R2 streaming across Supabase and curated fixtures.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse shared `globalThis.__bookariumMetadataCache` via `getSharedBookMetadataCache()` (`bounded-lru.ts`), track confirmed missing volumes (`bookNotFoundLruCache`) alongside transient configured Supabase errors via `resolveBookMetadataStatus()` / `consumeBookMetadataStatus()`, and back `bookContentLruCache` with `BoundedLruCache` (`MAX_CACHED_BOOKS` FIFO-LRU eviction), skipping empty or oversized (`> MAX_CACHEABLE_BOOK_CHARS`) payloads cleanly.
  - Enrich Supabase book metadata missing author lifespans from `FEATURED_HERO_BOOKS` (`enrichWithFeaturedLifespans`) after filtering malformed JSONB elements (`sanitizeMetadataContributors`) and distinguish `'found' | 'not_found' | 'unavailable' | 'unconfigured'` outcomes cleanly via `resolveBookMetadataStatus` / `resolveBookMetadata` without throwing.
- **Design Rationale (`@rationale`)**:
  - Sharing `BoundedLruCache` primitives and server metadata entries across routes keeps serverless cold/warm invocations predictable without risking OOM memory spikes on massive omnibus volumes.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-070](decisions/adr-066-079.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/api/books/content/jurisdiction-gate.ts`](../src/app/api/books/content/jurisdiction-gate.ts), [`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/app/api/books/content/metadata-cache.test.ts`](../src/app/api/books/content/metadata-cache.test.ts) (12 tests)

#### [`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Multi-purpose non-OG book asset endpoint streaming plain-text volumes (`type=''`), original EPUB/HTML-ZIP archives (`type=epub|html_zip`), and legacy R2-backed cover JPEGs (`type=cover`), strictly isolated from `next/og` / `@img/sharp` / `resvg.wasm` (`src/proxy.ts`-excluded, guarded directly via `guardContentAssetRequest`).
- **Behavioral Invariants (`@invariant`)**:
  - Reject disallowed query params (`ALLOWED_CONTENT_QUERY_KEYS`: `id`, `type` only — `?s=` and `?url=` rejected with `400 no-store`) and unsupported `type` values (`SUPPORTED_CONTENT_TYPES`: `''`, `'cover'`, `'epub'`, `'html_zip'` — legacy `type=card` returns `400 no-store`) ahead of rate limiting, enforce defense-in-depth Fetch Metadata isolation (`guardContentAssetRequest` returning `403 no-store` on browser deeplinks and `cross-site` hotlinks for text, `type=epub|html_zip`, and `type=cover`, plus disallowed bot UAs and non-`empty` destinations on text/archives, while exempting headerless crawlers/Node probes), enforce mode-scoped and non-additive context-scoped rate limiters (checking `bookContentRateLimiter` first for all plain-text/archive requests plus `bookContentUnverifiedRateLimiter` when unverified, alongside `bookCoverRateLimiter`) partitioned by `/64`-normalized IP keys (`getRateLimitClientKey`), emit `resolveBookAssetVaryHeader(resolvedMetadata)` on `200` jurisdiction-filtered streams (`'Accept-Encoding'` for global `Life+100`-cleared volumes, `resolveVaryCountryHeader()` otherwise), reject HTTP `200` `text/html` outage/interstitial pages (`isHtmlPayload`), and bound payloads (`MAX_R2_BOOK_BYTES` text, `MAX_R2_ARCHIVE_BYTES` archive with `PK\x03\x04` magic-byte check, and `MAX_R2_COVER_BYTES` cover).
  - Enforce `HTTP 451` gatekeeping whenever resolved metadata restricts a volume in the caller's jurisdiction (including US `copyright === true` blocks) on plain-text and `type=epub|html_zip` requests via `enforceBookAssetJurisdictionGate` (`jurisdiction-gate.ts`), fail closed with `503` on transient configured DB outages across both US and international callers (`404` on confirmed missing rows) while bypassing `resolveBookMetadata` for `type=cover` requests; emit `Cross-Origin-Resource-Policy: same-origin` on all responses.
  - Serve `type=cover`, streamed decompressed UTF-8 text (`books/<id>.txt.gz` validated via `fetchR2BookTextStream` + `gunzipBounded` pre-header bomb check and emitted in `64 KiB` `ReadableStream` chunks so Next.js / Vercel Edge apply transport compression cleanly without double-encoding or buffering past Vercel's 4.5 MB limit), and fallback archives (`type=epub|html_zip` with `request.signal` abort forwarding, `Content-Disposition: attachment`, and sandboxed `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'none'`) strictly from private Cloudflare R2 (`404` on R2 miss—short-circuiting R2 `HEAD` probes using projected `contentFormat` for `'epub' | 'html_zip' | 'none'` and enriching plain-text `404` payloads with `availableFormat` via `headR2AvailableArchiveFormat` only when format is unknown or `'txt'`—and `503` when R2 is unconfigured for plain text/archives or `404` for covers, zero Project Gutenberg or external mirror fallback), fail closed cleanly via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, cache resolved text payloads `<= MAX_CACHEABLE_BOOK_CHARS` in `bookContentLruCache`, and attach surgical `Vercel-Cache-Tag` (`covers,cover:<bookId>` on `200` cover responses, `book-content,book:<bookId>` on `200` plain-text and archive responses) while keeping `no-store` errors untagged.
- **Design Rationale (`@rationale`)**:
  - Keeping R2 credentials server-only eliminates browser/runtime Project Gutenberg requests and external cover hotlinking completely, isolating `/api/books/content` from `next/og` sheds ~22 MB of serverless trace per deployment, excluding it from `src/proxy.ts` removes duplicate Fluid Compute invocations on CDN hits, and collapsing `Vary` on `Life+100`-cleared classics eliminates ~200× country cache fragmentation.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/route.test.ts`](../src/app/api/books/content/route.test.ts) (34 tests) + [`src/app/api/books/content/route.security.test.ts`](../src/app/api/books/content/route.security.test.ts) (9)

#### [`src/app/api/books/route.ts`](../src/app/api/books/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Read-only Edge/serverless catalog gateway serving paginated searches, ID lookups, and the 2-spread rotating quote pool (`?pool=quotes`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict parameter allowlisting (`ALLOWED_CATALOG_QUERY_KEYS`, dev-only `?country=`), `booksApiRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses.
  - Fail closed with HTTP `504` on PostgreSQL statement timeouts (`57014`) and HTTP `503` with `Cache-Control: no-store, max-age=0` on transient Supabase outages or `pool=quotes` unavailability; never return static fixture fallback on live DB errors.
  - Differentiate CDN caching by query mode (`no-store, max-age=0` untagged for `result.source === 'cache'`; `s-maxage=43200` + `Vary: Accept-Encoding` + `Vercel-Cache-Tag: quotes` for `?pool=quotes`; `s-maxage=604800` + `Vary: Accept-Encoding` strictly for `include_restricted_metadata=true`; `s-maxage=86400` + `Vary: resolveVaryCountryHeader()` for country-filtered pages including plain `?ids=...&has_quotes=true`) while normalizing country-agnostic `?pool=quotes` and `include_restricted_metadata=true` metadata (`clientCountry: 'GLOBAL'`, `jurisdictionRule: 'US_PUBLIC_DOMAIN'`).
- **Design Rationale (`@rationale`)**:
  - Prevents Vercel Edge CDN cache poisoning during DB outages, stops query-cache busting abuse, and shields the 78k-row database via global CDN offloading.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/route.test.ts`](../src/app/api/books/route.test.ts) (11 tests)

#### [`src/app/api/books/taxonomies/route.ts`](../src/app/api/books/taxonomies/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Read-only Edge/serverless gateway serving weekly pre-aggregated Main Categories, Curated Reading Lists, and Top Authors from `public.catalog_taxonomies`, plus on-demand single-row full-corpus author stats (`?author_slug=<slug>`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict query allowlisting (`kind`: `'category' | 'reading_list' | 'author'`, or mutually exclusive `author_slug` matching `/^[a-z0-9-]{1,80}$/`), `booksApiRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses; keep standard directory projections excluding `stats` so payloads stay `< 150 KB`; shield `public.catalog_taxonomies` with separate 5-minute L4 `BoundedLruCache` instances (`__bookariumTaxonomiesCache`, max `8` entries, and `__bookariumAuthorStatsCache`, max `64` entries) and `coalesceInFlightWithLeader` cold-miss coalescing (caching strictly non-empty live Supabase responses); return `HTTP 503` with `Cache-Control: no-store, max-age=0` on live Supabase errors while returning curated/null fallbacks untagged with `no-store, max-age=0` only when Supabase is unconfigured or empty.
- **Design Rationale (`@rationale`)**:
  - Serving pre-aggregated taxonomies via a dedicated cookie-free endpoint keeps Catalog filter drawers synchronized 1:1 with `public.books` without runtime `GROUP BY` full-table scans on 78k+ rows.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-091](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.catalog_taxonomies`
- **Test Contract**: [`src/app/api/books/taxonomies/route.test.ts`](../src/app/api/books/taxonomies/route.test.ts) (6 tests)

#### [`src/app/api/books/translations/route.ts`](../src/app/api/books/translations/route.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Stateless API route handler (`GET /api/books/translations`) serving FRBR-linked alternate language editions filtered by resolved client copyright jurisdiction.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce IP rate limiting (`booksApiRateLimiter`), reject unknown query keys outside `id` (plus dev-only `country`), and validate numeric `bookId` within `1..MAX_BOOK_ID` (`10_000_000`).
  - Emit `Cache-Control` with `Vary: isGloballyPublicDomain ? 'Accept-Encoding' : resolveVaryCountryHeader()` (`Accept-Encoding` when every readable non-copyrighted edition in the pre-country work cluster clears both `US` and `MX` `Life+100`, otherwise `x-vercel-ip-country, Accept-Encoding` default adding `cf-ipcountry` when `TRUST_CLOUDFLARE_HEADERS=true`) and `Vercel-Cache-Tag: translations` on `200` responses (disabling cookie-based jurisdiction fallback so cookies never poison Edge caches), and fail closed with `Cache-Control: no-store` (`createNoStoreErrorResponse`) on `400`/`503`/`504` outage or timeout errors (never poisoning Edge caches with `HTTP 200 []`).
- **Design Rationale (`@rationale`)**:
  - Varying Edge caches strictly by Geo-IP country prevents cross-jurisdiction public-domain leakage while pinning error responses to `no-store` prevents Edge caching transient failures.
- **Governing Decisions (`@adr`)**: [ADR-010](decisions/adr-001-035.md), [ADR-016](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/translations/route.test.ts`](../src/app/api/books/translations/route.test.ts) (4 tests)

#### [`src/app/api/profiles/card/profile-card-render.ts`](../src/app/api/profiles/card/profile-card-render.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared server-side Satori OpenGraph PNG renderers for both the cached neutral ADR-033 Scholar Sanctuary fallback card and themed public scholar cards.
- **Behavioral Invariants (`@invariant`)**:
  - Cache the neutral fallback PNG strictly once on `globalThis.__bookariumNeutralScholarCardBytes` with per-key in-flight coalescing (`__bookariumNeutralScholarCardInFlightMap`), never interpolate unverified or private handle fields onto neutral fallback cards, and render public cards strictly from pre-filtered `PublicScholarCardPayload` fields and validated `?s=` tokens.
- **Design Rationale (`@rationale`)**:
  - Separating Satori card element trees and isolate-level byte caching from the `/api/profiles/card` route handler mirrors `asset-renders.ts` and keeps HTTP rate-limiting and ADR-033 dispatch crisp and easy to audit.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/profiles/card/route.ts`](../src/app/api/profiles/card/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/profiles/card/profile-card-render.test.ts`](../src/app/api/profiles/card/profile-card-render.test.ts) (3 tests)

#### [`src/app/api/profiles/card/route.ts`](../src/app/api/profiles/card/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Stateless Next.js GET route orchestrating rate limits, handle validation (`isValidScholarHandle`), canonical `?s=` redirects (`createCanonicalShareCardRedirect`), and delegated Satori profile card rendering (`profile-card-render.ts`) with strict ADR-033 anti-enumeration fallback and isolate-cached neutral fallback bytes.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `profileCardRateLimiter` via `getRateLimitClientKey`, reject disallowed query keys outside `ALLOWED_PROFILE_CARD_QUERY_KEYS` with `createNoStoreErrorResponse` (`400 no-store`) and unexpected runtime failures with `503 no-store`, validate `?s=<token>` synchronously via `decodeProfileCardShareToken` ahead of Supabase queries (returning Edge-cached `307` canonical redirects via `createCanonicalShareCardRedirect` on invalid tokens), validate handles via `isValidScholarHandle` (`public-profile-queries.ts`), collapse missing/private profiles onto `NEUTRAL_CARD_HEADERS` (`s-maxage=86400`) vs. transient Supabase outages onto `UNAVAILABLE_NEUTRAL_CARD_HEADERS` (`no-store`) via `renderNeutralScholarCardResponse` while rendering public profiles via `renderPublicScholarCardResponse`, and emit `Cross-Origin-Resource-Policy: cross-origin`.
- **Design Rationale (`@rationale`)**:
  - Separating Satori card rendering (`profile-card-render.ts`) and shared canonical redirect helpers (`og-card-renderer.ts`) keeps security headers and rate limits crystal-clear in `route.ts` while blocking Satori CPU amplification and profile enumeration.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/profiles/card/route.test.ts`](../src/app/api/profiles/card/route.test.ts) (4 tests)

#### [`src/app/auth/callback/route.ts`](../src/app/auth/callback/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: OAuth PKCE code exchange (`GET /auth/callback`) and Login-CSRF-protected email OTP verification callback route (`GET` -> `/auth/verify` interstitial + `POST /auth/callback`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `authCallbackRateLimiter` (`429 no-store`) and bounded auth token lengths (`MAX_AUTH_TOKEN_LENGTH = 512`) ahead of Supabase Auth exchanges; validate origins via `resolveCanonicalAuthOrigin`, constrain `?next=` targets via `sanitizeRedirectPath`, strip recovery query routes on non-recovery flows (`stripRecoveryFromRedirectPath`), and allowlist strictly known `VALID_OTP_TYPES`.
  - Redirect bare `GET` `token_hash` links (`307 no-store`) to `ROUTES.AUTH_VERIFY` without mutating auth state so email scanners and cross-site `<img src>`/`<a>` probes cannot consume single-use OTPs; require same-origin `Origin`/`Sec-Fetch-Site` validation on `POST /auth/callback` ahead of `verifyOtp`; wrap every redirect with `applyAuthRedirectHeaders` (`Cache-Control: no-store, max-age=0` + `Cross-Origin-Resource-Policy: same-origin`), propagate protocol-aware `secure: secureCookie` to `createClient()`, catch transient `createClient()`/`exchangeCodeForSession`/`verifyOtp` exceptions cleanly into `/?auth_error=verification_failed` redirects, map cross-device PKCE verifier failures cleanly, and stamp `AUTH_HINT` + conditional `CLIENT_IP_SYNC` cookies (omitting `CLIENT_IP_SYNC` on recovery and `/auth/confirm-deletion` flows).
- **Design Rationale (`@rationale`)**:
  - Prevents Login CSRF, email-scanner single-use token burning, open redirects, brute-force/DoS amplification against Supabase Auth, accidental recovery-mode entry via normal logins, and confusing error screens on secondary mobile mail clients.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-auth-hint`, `bookarium-client-ip-sync`
- **Test Contract**: [`src/app/auth/callback/route.test.ts`](../src/app/auth/callback/route.test.ts) (15 tests)

#### [`src/app/covers/[file]/route.ts`](../src/app/covers/[file]/route.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Crawler-accessible, same-origin JPEG cover route (`/covers/<id>.jpg`) streaming R2 artwork outside `/api/*` while enforcing browser anti-deeplink & hotlink Fetch Metadata isolation.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardContentAssetRequest(request)` (`403 no-store` on browser tab `navigate`/`document` deeplinks and `cross-site` subresource hotlinks while permitting headerless SEO crawlers and same-origin `<img>` requests), validate strict `<id>.jpg` digits, enforce `bookCoverRateLimiter`, reject unexpected query params, and serve `30d` CDN-cached JPEGs strictly from private R2 (`404 no-store` on miss/unconfigured).
- **Design Rationale (`@rationale`)**:
  - Separating clean `.jpg` URLs from `/api/*` enables Googlebot-Image & social crawlers to fetch verified book covers under `robots.ts` while keeping raw plain-text books and third-party browser hotlinking blocked.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/covers/[file]/route.test.ts`](../src/app/covers/[file]/route.test.ts) (4 tests)

#### [`src/app/og/books/[file]/route.ts`](../src/app/og/books/[file]/route.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Crawler-accessible stateless `1200x630` OpenGraph reading card endpoint (`/og/books/<id>.png`) operating outside `/api/*` for social unfurlers and fallback `Book.image` structured data.
- **Behavioral Invariants (`@invariant`)**:
  - Validate `<id>.png` pattern strictly, allow exclusively signed share tokens (`?s=`) while redirecting malformed `?s=` probes (`307` Edge-cached `24h`) to the clean canonical `/og/books/<id>.png` URL ahead of DB/Satori I/O, enforce `bookCardRateLimiter`, fail closed via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, apply unified US + non-US `HTTP 451` / `503` jurisdiction gatekeeping (`enforceBookAssetJurisdictionGate`), and emit `Cross-Origin-Resource-Policy: cross-origin` with `24h` CDN caching.
- **Design Rationale (`@rationale`)**:
  - Exposing clean `.png` OpenGraph card URLs outside `/api/*` satisfies `robots.txt`, prevents `?s=` cache-busting Satori CPU amplification without breaking truncated links, and guarantees zero `404` schema/social images even for volumes without R2 cover art.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/og/books/[file]/route.test.ts`](../src/app/og/books/[file]/route.test.ts) (3 tests)

#### [`src/proxy.ts`](../src/proxy.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Edge middleware proxy coordinating scanner-probe fast-404 short-circuiting, early bulk-scraper `403` denial (`isDisallowedScraperBotUserAgent`), untrusted internal header scrubbing (`x-nonce`, `x-bookarium-*`), per-request cryptographic CSP nonce attachment on `(app)` HTML document routes, jurisdiction resolution (`x-vercel-ip-country` / `bookarium-geo-country`), share token forwarding (`?s=`), and conditional Supabase SSR session refresh while excluding stateless CDN-cached `/covers/*`, `/og/*`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, and zero-auth `(public)` ISR discovery hubs (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`) from proxy execution.
- **Behavioral Invariants (`@invariant`)**:
  - Fast-reject automated CMS/webshell/secret/repo scanner paths (`isScannerProbePathname`, excluding `/.well-known/*`) with a cacheable `404` (`s-maxage=86400`, `nosniff`, `CORP: same-origin`) and `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`isDisallowedScraperBotUserAgent`) with a non-cacheable `403` (`private, no-store, max-age=0`) ahead of `updateSession` and SSR; exclude stateless CDN routes (`/covers/*`, `/og/*`, `/api/books` exact, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`) and read-only `(public)` ISR discovery hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages*`) in `config.matcher` (while keeping `guardContentAssetRequest` enforced directly inside `/api/books/content/route.ts` and `/covers/[file]/route.ts`); scrub incoming client-supplied `x-nonce`, `content-security-policy`, `content-security-policy-report-only`, `x-bookarium-share-token`, and `x-bookarium-country` headers before resolving trusted values; generate a fresh 128-bit CSP nonce (`generateCspNonce`) and enforce `'nonce-...' 'strict-dynamic'`, `worker-src 'self' blob:`, and HTTPS-gated `upgrade-insecure-requests` (`buildContentSecurityPolicy`) strictly on matched `(app)` HTML document navigations (`shouldAttachDocumentCspNonce`) without exposing `x-nonce` on `response.headers` or mutating stateless `/api/*`/`/covers/*`/`/og/*` CDN responses, while enforcing `Cache-Control: no-store, max-age=0` and `Referrer-Policy: no-referrer` on `/auth/verify`; skip `updateSession` on public `/api/books*`, `/api/profiles*`, `/covers/*`, and `/og/*` paths, `/auth/*` routes, service-worker precaches, and Next.js router prefetches while only emitting `bookarium-geo-country` cookies on human interactive requests when missing or changed (`!isPublicStatelessApi && !isSwPrecache && !isPrefetchRequest && !isBotRequest`), and omit response `x-bookarium-country` stamps on stateless `/covers/*` and `/api/profiles/*` routes; configure browser-readable geo/override cookies with `sameSite: 'lax'` and protocol-aware `secure: isHttpsRequest(request)`.
  - Bypass SSR token rotation on App Router RSC navigations (`rsc: 1`) outside `/account` and `/account/*`; only set `x-middleware-override-headers` when `validShareToken` or scrubbed spoofed internal headers are present on content asset routes.
- **Design Rationale (`@rationale`)**:
  - Excluding `/api/books/content` and `(public)` ISR discovery hubs eliminates duplicate Fluid Compute invocations on Edge cache hits while retaining direct `guardContentAssetRequest` isolation inside content handlers and strict per-request CSP nonces across every authenticated/interactive `(app)` route.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-033](decisions/adr-001-035.md), [ADR-035](decisions/adr-001-035.md), [ADR-042](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-dev-country-override`, `bookarium-geo-country` · Env Vars: `NODE_ENV`
- **Test Contract**: [`src/proxy.test.ts`](../src/proxy.test.ts) (17 tests)


### Layer: Domain Engines & Adapters (75 Contracted)

#### [`src/lib/accolades-engine.ts`](../src/lib/accolades-engine.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Deterministic literary accolades and Ex-Libris bookplate evaluation engine (`evaluateAccolades`, `buildAccoladeContext`, `determineBookEra`, `isAncientBook`, `getAccoladeById`, `formatAccoladeProgress`).
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate accolade criteria purely from sanitized `AccoladeEvaluationContext` inputs without side effects or network I/O, derive historical eras deterministically from contributor lifespans (`death_year` / `birth_year`) with subject/bookshelf/language fallbacks (`determineBookEra`), and never clamp progress fractions outside `[0, target]`.
- **Design Rationale (`@rationale`)**:
  - Keeping accolade criteria purely deterministic over local reading, shelf, streak, and annotation state lets guests and signed-in scholars unlock Ex-Libris honors identically offline and across devices.
- **Governing Decisions (`@adr`)**: [ADR-027](decisions/adr-001-035.md), [ADR-030](decisions/adr-001-035.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/accolades/ExLibrisBookplate.tsx`](../src/components/accolades/ExLibrisBookplate.tsx), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/stores/useAccoladesStore.ts`](../src/stores/useAccoladesStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/accolades-engine.test.ts`](../src/lib/accolades-engine.test.ts) (14 tests)

#### [`src/lib/adapters/book.adapter.ts`](../src/lib/adapters/book.adapter.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure bidirectional DTO adapters (`toCanonicalBook`, `toCatalogBook`, `toCatalogBookFromCloudRow`, `toCloudBookInsert`, `sanitizeCatalogBookCover`, `normalizeCloudCoverUrl`) reconciling catalog DTOs, lean relational rows, and domain `Book` entities.
- **Behavioral Invariants (`@invariant`)**:
  - Strip derivable R2 cover paths (`/covers/<id>.jpg` and legacy `/api/books/content`), Gutenberg mirror URLs (`GUTENBERG_COVER_HOSTS`), and transient `blob:`/`data:` URIs inside `normalizeCloudCoverUrl`, rewrite legacy mirror covers to same-origin R2 defaults via `sanitizeCatalogBookCover` and `resolveBookCoverUrl`, preserve `authorDetails` lifespans idempotently, and emit metadata-free `(user_id, book_id[, bookshelf_id])` inserts via `toCloudBookInsert`.
- **Design Rationale (`@rationale`)**:
  - Keeping cloud rows normalized to IDs while deriving uniform R2 covers and preserving verified author lifespans in memory prevents metadata bloat and external Gutenberg hotlinking across local and cloud collections.
- **Governing Decisions (`@adr`)**: [ADR-070](decisions/adr-066-079.md), [ADR-084](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx), [`src/hooks/reader/useContinueReadingLedger.ts`](../src/hooks/reader/useContinueReadingLedger.ts), [`src/lib/bookshelf-cloud-sync.ts`](../src/lib/bookshelf-cloud-sync.ts), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/lib/adapters/book.adapter.test.ts`](../src/lib/adapters/book.adapter.test.ts) (25 tests)

#### [`src/lib/annotation-cloud-sync.ts`](../src/lib/annotation-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Personal `user_annotations` cloud synchronization, outbox queueing/flushing, RFC 4122 UUID generation, and facade re-exports for `fellow-marginalia-sync`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `MAX_ANNOTATION_TEXT_LENGTH` (`5000`) and `MAX_ANNOTATION_NOTE_LENGTH` (`2000`) bounds, generate valid v4 UUIDs even over non-HTTPS LAN contexts, select explicit slim `user_annotations` columns (no `select('*')`), project explicit allowlisted columns in `ANNOTATION_OUTBOX_DISPATCHERS.UPSERT_ANNOTATION`, prune flushed deletion `tombstones` once cloud deletes confirm, advance `lastAnnotationSyncAt` only after guest `user_annotations` uploads succeed or fail cleanly over to `outbox`, coalesce syncs via `annotationSyncController`/`annotationOutboxController`, and gate trailing `fetchAllFellowAnnotations` calls inside `executeAnnotationCloudSync` behind `skipFellowAnnotations` / `hasSyncedFellowshipForUser` / `hasReadableSymposiums`.
- **Design Rationale (`@rationale`)**:
  - Isolating personal annotation outbox/sync mechanics and fellow marginalia orchestration keeps `useAnnotationStore.ts` concise while preserving all existing public imports and spy boundaries.
- **Governing Decisions (`@adr`)**: [ADR-019](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/stores/useAnnotationStore.ts`](../src/stores/useAnnotationStore.ts), [`src/lib/fellow-marginalia-sync.ts`](../src/lib/fellow-marginalia-sync.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.user_annotations`
- **Test Contract**: [`src/lib/annotation-cloud-sync.test.ts`](../src/lib/annotation-cloud-sync.test.ts) (10 tests)

#### [`src/lib/api-utils.ts`](../src/lib/api-utils.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared HTTP security utilities enforcing API query allowlists, Fetch Metadata & programmatic raw-text isolation (`guardContentAssetRequest`, shared `DISALLOWED_SCRAPER_BOT_USER_AGENTS`), `nosniff`/`CORP` response headers, unified HTTPS proxy detection (`resolveForwardedProtoIsHttps`, `isHttpsRequest`), and rightmost-hop client IP + IPv6 `/64` rate-limit key normalization.
- **Behavioral Invariants (`@invariant`)**:
  - Reject unexpected query keys (`hasUnexpectedQueryParams`, restricting dev diagnostic params to `NODE_ENV !== 'production'`), block browser deeplinks (`document|iframe|frame|embed|object|fencedframe`, `mode: navigate`) and `cross-site` subresource hotlinks across `/api/books/content` and `/covers/*` (`isBlockedContentAssetRequest`, returning `403 no-store` while failing open on headerless crawlers/Node probes) plus disallowed raw-text destinations and `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`isDisallowedScraperBotUserAgent` / `isDisallowedRawTextBotUserAgent`), trust non-Vercel `cf-connecting-ip` / `x-real-ip` proxy headers only behind explicit opt-in flags (`TRUST_CLOUDFLARE_HEADERS` / `TRUST_X_REAL_IP`), collapse unparseable non-IP rate-limit keys to `'unknown'`, normalize IPv6 addresses to `/64` prefixes (`getRateLimitClientKey`), and emit `Cache-Control: no-store, max-age=0` + `Cross-Origin-Resource-Policy` (`same-origin` default) on all error and rate-limit responses.
- **Design Rationale (`@rationale`)**:
  - Centralizing Fetch Metadata, proxy HTTPS detection (`resolveForwardedProtoIsHttps` shared with Supabase SSR & callback routes), bot blocklists (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` shared with `robots.ts`), and `no-store` error headers prevents security-header drift, cache poisoning, and subnet-rotation rate-limit bypasses across API routes.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 19 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts), [`src/app/api/books/content/cover-asset.ts`](../src/app/api/books/content/cover-asset.ts), [`src/app/api/books/content/jurisdiction-gate.ts`](../src/app/api/books/content/jurisdiction-gate.ts), …)
- **Cross-Boundary Coupling**: Env Vars: `NODE_ENV`, `TRUST_CLOUDFLARE_HEADERS`, `TRUST_X_REAL_IP`
- **Test Contract**: [`src/lib/api-utils.test.ts`](../src/lib/api-utils.test.ts) (24 tests)

#### [`src/lib/auth-credentials-actions.ts`](../src/lib/auth-credentials-actions.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Credential sign-in/sign-up, OTP, OAuth sign-in & identity linking, password reset/update, device listing, and other-device sign-out actions for `useAuthStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce safe redirect URL building via `buildAuthRedirectUrl` and `sanitizeRedirectPath`, await cross-account cleanup barriers (`prepareStoreForAuthenticatedUser`) before mutating active user state in `signInWithPassword` and `signUpWithPassword`, record `tos_accepted_version: SITE_CONFIG.TOS_VERSION` in Supabase Auth `options.data` during `signUpWithPassword`, support progressive Supabase nonce re-authentication (`requestPasswordReauthentication` + optional `reauthNonce` in `updatePassword`), wrap every Supabase Auth/RPC credential, OAuth, and password action in fail-safe `toAuthError` `try/catch` handlers, prevent last-auth-method lockout in `unlinkOAuthIdentity` with provider-specific guidance, consume password recovery markers via `markRecoveryConsumed`, and verify current session validity after global-other sign-outs or empty active-session responses.
- **Design Rationale (`@rationale`)**:
  - Separating stateless credential & identity flows from `useAuthStore` keeps Rule-9 account deletion, session revocation (`revokeSession`), guest device wiping, and store teardown isolated and auditable in `useAuthStore.ts`.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: RPCs: `public.get_active_sessions()` · API Calls: `/auth/callback`
- **Test Contract**: [`src/lib/auth-credentials-actions.test.ts`](../src/lib/auth-credentials-actions.test.ts) (7 tests)

#### [`src/lib/auth-payload-utils.ts`](../src/lib/auth-payload-utils.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure auth payload sanitization, username validation, Supabase error classification, and persisted session-slice projection helpers for `useAuthStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Strip sensitive identity/provider metadata (`identities`, `phone`, `factors`, `recovery_sent_at`, raw OAuth metadata) via `sanitizePersistedAuthUser` before writing to `localStorage`, enforce the explicit 14-column `WRITABLE_PROFILE_COLUMNS` allowlist (`sanitizeProfileUpdatePayload`, rejecting arrays/non-objects and dropping immutable, retired, or unknown columns), and enforce user-scoped `pendingProfileUpdates` entries (`{ userId, patch }`) via `extractPendingProfileEntry`.
  - Classify Supabase Auth HTTP `400`/`401`/`403` and `DEFINITIVE_AUTH_ERROR_CODES` strictly via `isDefinitiveAuthInvalidError` so transient offline aborts never trigger false client sign-outs.
- **Design Rationale (`@rationale`)**:
  - Keeping pure serialization and error-classification helpers free of Supabase SDK side effects allows exhaustive unit testing and clean module composition inside `useAuthStore`, `auth-profile-sync`, and `auth-credentials-actions`.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/auth-credentials-actions.ts`](../src/lib/auth-credentials-actions.ts), [`src/lib/auth-profile-sync.ts`](../src/lib/auth-profile-sync.ts), [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/auth-payload-utils.test.ts`](../src/lib/auth-payload-utils.test.ts) (6 tests)

#### [`src/lib/auth-profile-sync.ts`](../src/lib/auth-profile-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Cloud profile hydration, passive sync reconciliation, profile mutations, and write-only pre-sign-out profile queue flushing for `useAuthStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Hydrate owner profiles via `get_own_profile()` RPC first (falling back to explicit non-sensitive column projection only when RPC is unavailable), validate/normalize usernames before DB writes, enforce explicit writable-column allowlisting via `sanitizeProfileUpdatePayload`, and scope every `pendingProfileUpdates` flush strictly to `{ userId, patch }` matching `user.id`.
  - `flushPendingProfileUpdates(userId)` performs a write-only `.update(...)` flush without triggering a redundant `get_own_profile()` read and short-circuits immediately when `pendingProfileUpdates` has no valid entry for `userId` or when offline.
- **Design Rationale (`@rationale`)**:
  - Decoupling profile cloud RPC/reconciliation from `useAuthStore` shrinks store surface area while preserving injected `profileSyncController` cooldowns and dynamic circularity-safe preference reconciliation.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles` · RPCs: `public.get_own_profile()`
- **Test Contract**: [`src/lib/auth-profile-sync.test.ts`](../src/lib/auth-profile-sync.test.ts) (5 tests)

#### [`src/lib/auth-recovery.ts`](../src/lib/auth-recovery.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Fail-closed Supabase JWT `amr` claim verifier for password recovery (`isRecoverySessionAmrVerified`), email-verified account deletion (`isDeletionSessionAmrVerified`), and single-use recovery consumption markers (`bookarium-consumed-recovery`).
- **Behavioral Invariants (`@invariant`)**:
  - Authorize password-recovery reset flows ONLY when signed JWT `amr` claims prove a fresh (`<= RECOVERY_LINK_TTL_SECONDS = 3600`s) unconsumed `'recovery'` or post-request `'otp'` event matching `recoverySentAt`, and authorize account deletion ONLY when signed JWT `amr` claims prove a fresh (`<= DELETION_REAUTH_TTL_SECONDS = 1800`s) `'otp'` or `'magiclink'` event with a valid numeric timestamp.
  - Persist consumed `recoverySentAt` timestamps per user (`markRecoveryConsumed`) so `?recovery=true` URLs or back-button reloads cannot replay recovery privileges.
- **Design Rationale (`@rationale`)**:
  - Treating client URL routes (`/auth/confirm-deletion`, `?recovery=true`) as untrusted hints closes password-reset and unattended-browser account-deletion hijacking.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/auth-credentials-actions.ts`](../src/lib/auth-credentials-actions.ts), [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-consumed-recovery`
- **Test Contract**: [`src/lib/auth-recovery.test.ts`](../src/lib/auth-recovery.test.ts) (9 tests)

#### [`src/lib/book-export-runner.ts`](../src/lib/book-export-runner.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Client-side book export orchestration resolving IndexedDB, React Query, or same-origin R2 payloads and executing plain-text, HTML, EPUB, and EPUB<->HTML cross-conversion downloads with cancellation safety.
- **Behavioral Invariants (`@invariant`)**:
  - Read cached offline text, `archiveBlob`, and cover blobs from IndexedDB (`offline-storage.ts`) ahead of same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` fetches, evaluate `evaluateLocalBookCopyright` across author and translator lifespans ahead of exporting local or streamed volumes, validate cover JPEG/PNG magic-byte signatures and size (`MAX_EXPORT_COVER_BYTES`, `COVER_FETCH_TIMEOUT_MS`), abort cleanly via `isAborted()` before triggering Blob downloads, and defer `URL.revokeObjectURL` after `link.click()`.
- **Design Rationale (`@rationale`)**:
  - Decoupling pure export resolution and Blob dispatch from `DownloadDrawer.tsx` removes 350+ lines of imperative I/O from the React modal while keeping it directly unit-testable without store or UI framework coupling.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/lib/book-export-runner.test.ts`](../src/lib/book-export-runner.test.ts) (7 tests)

#### [`src/lib/book-metadata.ts`](../src/lib/book-metadata.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Canonical bibliographic identity normalization, placeholder guard predicates (`isPlaceholderAuthor`, `isPlaceholderTitle`), canonical SERP title/excerpt formatters (`formatReaderDocumentTitle`, `truncateTextAtWordBoundary`, `resolveBookOpeningSnippet`), multi-pool book & author-lifespan resolution utilities, and local copyright evaluation (`evaluateLocalBookCopyright`).
- **Behavioral Invariants (`@invariant`)**:
  - Identify generic fallback strings (`"Anonymous"`, `"Unknown Author"`, `"Classic Masterwork"`, `"Volume #N"`, `"Gutenberg Volume #N"`) consistently so storage, sync, and ledger layers never overwrite authentic author metadata or titles with placeholders.
  - Resolve authentic title/author identity in priority order `FEATURED_HERO_BOOKS` / `currentBook` -> `booksData` -> `localBook` -> `extractedMeta` while cleaning raw Project Gutenberg title preambles (`cleanBookTitle`), preserve `' — Read Free Online | <siteName>'` within `MAX_READER_TITLE_LENGTH` inside `formatReaderDocumentTitle`, prioritize verified lifespan-bearing or non-placeholder records cleanly in `findBestBookInPools`, `deduplicateRichestBooksById`, and `resolveBestAuthorListFromPools`, and enforce fail-closed local jurisdiction evaluation (`evaluateLocalBookCopyright`) across both authors and translators ahead of local text/archive playback or client export.
- **Design Rationale (`@rationale`)**:
  - Consistent placeholder detection, SERP title-budget preservation, and shared local copyright verification across Reader, rich archives, Bookshelf, Exports, Cloud Sync, and IndexedDB prevent metadata loss, title truncation, and jurisdiction-bypass regressions without layer violations.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-070](decisions/adr-066-079.md), [ADR-074](decisions/adr-066-079.md), [ADR-089](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md)
- **AST Blast Radius**: 32 runtime, 0 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/book-metadata.test.ts`](../src/lib/book-metadata.test.ts) (23 tests)

#### [`src/lib/book-sorting.ts`](../src/lib/book-sorting.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared virtual-shelf identifiers (`FAVORITES_SHELF_ID`, `DOWNLOADED_SHELF_ID`), unified Bookshelf sorting/filtering utilities (`BOOKSHELF_BASE_SORT_OPTIONS`), virtual/custom shelf view resolution (`resolveBookshelfViewState`), and downloaded offline blob overlay merging.
- **Behavioral Invariants (`@invariant`)**:
  - Expose unified `BOOKSHELF_BASE_SORT_OPTIONS` (`Date Added`, `Title`, `Author`, `Progress`, `Popularity`, `Downloaded`) across all shelves (`General`, `Favorites`, `Downloaded`, custom shelves), and fall back to Date Added order when `readingProgress` entries tie or are unread (`0%`).
  - Overlay locally cached IndexedDB `blob:` cover URLs onto `formats['image/jpeg']` via `mergeDownloadedShelfBooks`, preserving `savedBooks` order first (filtered by `isBookOffline`) followed by any additional offline volumes.
- **Design Rationale (`@rationale`)**:
  - Consolidating `Favorites` into an always-visible virtual shelf (`FAVORITES_SHELF_ID`) and housing virtual-shelf IDs in Layer 3 keeps sorting consistent across Shelf/Card modes while preventing Layer 3/4 stores and hooks from importing Layer 5 components.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/components/presentation/BookshelfRack.tsx`](../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx), [`src/components/presentation/bookshelf/BookshelfShelfControls.tsx`](../src/components/presentation/bookshelf/BookshelfShelfControls.tsx), [`src/hooks/useCatalogFilters.ts`](../src/hooks/useCatalogFilters.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/book-sorting.test.ts`](../src/lib/book-sorting.test.ts) (18 tests)

#### [`src/lib/book-tags.ts`](../src/lib/book-tags.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Library of Congress Subject Heading and Gutenberg bookshelf semantic normalizer (`resolveBookTags`).
- **Behavioral Invariants (`@invariant`)**:
  - Prioritize curated bookshelves ahead of raw subjects, filter administrative `NOISE_PATTERNS`, normalize card badges via canonical mappings with `'Classics'` fallback, and cap card badge slots (`1` mobile / `2` desktop) without truncation while exposing deduplicated `allTags` and overflow counts.
- **Design Rationale (`@rationale`)**:
  - Raw bibliographic headings contain long library subdivisions and noise tokens that overflow compact catalog cards unless mapped deterministically into concise genre pills.
- **Governing Decisions (`@adr`)**: [ADR-053](decisions/adr-036-065.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/DiscoveryHubView.tsx`](../src/components/presentation/DiscoveryHubView.tsx), [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/book-tags.test.ts`](../src/lib/book-tags.test.ts) (8 tests)

#### [`src/lib/bookshelf-cloud-sync.ts`](../src/lib/bookshelf-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Supabase bi-directional synchronization facade for `bookshelves`, `bookshelf_items`, `user_favorites`, and `user_book_curation`.
- **Behavioral Invariants (`@invariant`)**:
  - Coalesce outbox flushes via `bookshelf-outbox` (`executeFlushOutbox`), select explicit slim column projections per user table (no `select('*')`), guard reads/writes behind `verifyActiveCloudSession`, reconcile initial guest shelf uploads in a single `.upsert(...).select()` roundtrip (`upsertBookshelfItemsAndReconcile`), gate `lastBookshelfSyncAt`, `lastFavoritesSyncAt`, and `bookshelfSyncController.markSynced()` strictly on zero-error uploads, and honor caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) unless dirty outboxes exist.
  - Hydrate missing or placeholder-titled (`isPlaceholderTitle`) cold-device book metadata from `public.books` in one batched primary-key query (`fetchCatalogBooksByIds`) while preserving authentic local `CatalogBook` titles, lifespans, and subjects non-regressively on warm syncs (`mergeCloudBookWithLocal`, `sanitizeCatalogBookCover`), delete tombstoned shelf items via composite `(bookshelf_id, book_id)` keys, and enforce tombstone filtering (`reconcileTombstonedBookCollection`) before committing multi-shelf deduplicated state.
- **Design Rationale (`@rationale`)**:
  - Single-commit atomic state reconciliation, batched `public.books` hydration, shared tombstone collection merging, and modular outbox/CRUD submodules keep multi-device shelf sync maintainable without breaking public facade imports.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useBookshelfStore.ts`](../src/stores/useBookshelfStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_book_curation`, `public.user_favorites`
- **Test Contract**: [`src/lib/bookshelf-cloud-sync.test.ts`](../src/lib/bookshelf-cloud-sync.test.ts) (17 tests)

#### [`src/lib/bookshelf-outbox.ts`](../src/lib/bookshelf-outbox.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Offline bookshelf outbox queue types, legacy payload sanitization, PostgREST action dispatchers, and per-user sync controllers.
- **Behavioral Invariants (`@invariant`)**:
  - Sanitize every persisted outbox action payload through an explicit per-action column allowlist via `sanitizeBookshelfOutboxAction` before PostgREST `.upsert()`, project explicit allowlisted columns in `OUTBOX_DISPATCHERS.UPSERT_CURATION`, flush mutations coalesced per `userId` via `outboxFlushController` and `flushTypedOutbox` (scoping `DELETE_BOOK` by optional `user_id` when present while preserving legacy queued items), and invalidate passive mount cooldowns on local writes (`invalidateBookshelfSyncCooldown`, `markBookshelfOutboxDirty`).
- **Design Rationale (`@rationale`)**:
  - Isolating the relational outbox mechanics from multi-table cloud reconciliation keeps returning offline PWAs compatible with slim normalized schemas without bloating `bookshelf-cloud-sync.ts`.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/lib/bookshelf-cloud-sync.ts`](../src/lib/bookshelf-cloud-sync.ts), [`src/lib/bookshelf-shelf-crud.ts`](../src/lib/bookshelf-shelf-crud.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_book_curation`, `public.user_favorites`
- **Test Contract**: [`src/lib/bookshelf-outbox.test.ts`](../src/lib/bookshelf-outbox.test.ts) (4 tests)

#### [`src/lib/bookshelf-shelf-crud.ts`](../src/lib/bookshelf-shelf-crud.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Cloud custom-shelf CRUD executors, shelf-to-shelf moves, guest library migration, and unified `user_book_curation` upsert/delete synchronization.
- **Behavioral Invariants (`@invariant`)**:
  - Protect reserved default shelf names (`"general"` case-insensitive), fall back to `UPDATE_SHELF`/`MOVE_BOOK` outbox queueing when offline or on upload failure/0-row update misses (`executeMoveBookToShelf`), remove overlapping `defaultShelf` `book_id`s before reassigning items and check `{ error }` ahead of `ON DELETE CASCADE` shelf deletion (`executeDeleteCloudBookshelf`), gate `lastFavoritesSyncAt` on successful guest migration upserts (`executeMigrateLocalBooksToCloud`), and delete/upsert `user_book_curation` uniformly when rating/status mutate.
- **Design Rationale (`@rationale`)**:
  - Separating shelf CRUD and curation RPC/outbox dispatchers from multi-table full sync keeps `useBookshelfStore.ts` and `bookshelf-cloud-sync.ts` focused and free of duplicate curation persistence branches.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/bookshelf-cloud-sync.ts`](../src/lib/bookshelf-cloud-sync.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_book_curation`, `public.user_favorites`
- **Test Contract**: [`src/lib/bookshelf-shelf-crud.test.ts`](../src/lib/bookshelf-shelf-crud.test.ts) (7 tests)

#### [`src/lib/bounded-lru.ts`](../src/lib/bounded-lru.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared bounded FIFO-LRU cache (`BoundedLruCache`), bounded Set eviction (`addBoundedSetEntry`), in-flight promise coalescers (`coalesceInFlight`, `coalesceInFlightWithLeader`), and typed `globalThis.__bookariumMetadataCache` accessor (`getSharedBookMetadataCache`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict `maxEntries` eviction on every `set()`, promote live hits to MRU tail on `get()`, evict expired entries deterministically via `isExpired`, anchor shared Maps/Sets directly as plain `Map`/`Set` instances on `globalThis` when `globalKey` is provided, and remove coalesced promises inside `.finally()` only when the stored promise still matches identity (`map.get(key) === promise`).
- **Design Rationale (`@rationale`)**:
  - Consolidating 10 hand-rolled FIFO-LRU caches and ad-hoc in-flight coalescers into one zero-dependency module eliminates subtle eviction/identity-guard drift and removes untyped dual-interface `globalThis.__bookariumMetadataCache` coupling between catalog and content routes.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 12 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts), [`src/app/api/books/content/metadata-cache.ts`](../src/app/api/books/content/metadata-cache.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/bounded-lru.test.ts`](../src/lib/bounded-lru.test.ts) (5 tests)

#### [`src/lib/catalog/book-hydrator.ts`](../src/lib/catalog/book-hydrator.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client & server primary-key and Edge-CDN-first batch catalog book metadata hydrators (`fetchCatalogBooksByIds`, `fetchCatalogBooksByIdsEdgeFirst`) with shared server metadata cache warming.
- **Behavioral Invariants (`@invariant`)**:
  - Deduplicate positive integer book IDs, check caller `localBookMap` and bounded `500`-entry / `10m` `clientBookHydrationCache` ahead of Edge CDN `/api/books?ids=...&include_restricted_metadata=true` fetches (`100`-ID canonical ascending chunks), fall back cleanly to batched `.in('id', chunk)` Supabase primary-key reads (`warmBookMetadataCache`) and bundled `FEATURED_HERO_BOOKS`, and expose `clearClientCatalogHydrationCache()` for deterministic test isolation.
- **Design Rationale (`@rationale`)**:
  - Separating primary-key/Edge hydration from `SupabaseCatalogProvider` lets client stores (`useBookshelfStore`, `useReaderStore`, `bookshelf-cloud-sync`) hydrate lean metadata rows without pulling server-side catalog search classes or quote fixtures into client bundles.
- **Governing Decisions (`@adr`)**: [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/hooks/usePublicScholarProfile.ts`](../src/hooks/usePublicScholarProfile.ts), [`src/lib/bookshelf-cloud-sync.ts`](../src/lib/bookshelf-cloud-sync.ts), [`src/lib/catalog/supabase-provider.ts`](../src/lib/catalog/supabase-provider.ts), [`src/lib/reader-cloud-sync.ts`](../src/lib/reader-cloud-sync.ts))
- **Cross-Boundary Coupling**: API Calls: `/api/books`
- **Test Contract**: [`src/lib/catalog/book-hydrator.test.ts`](../src/lib/catalog/book-hydrator.test.ts) (2 tests)

#### [`src/lib/catalog/catalog-mappers.ts`](../src/lib/catalog/catalog-mappers.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server catalog projection constants, R2 MIME filter predicates, statement-timeout detection, bibliographic sentinel filtering, and deterministic Quote Pool windowing & sorting helpers.
- **Behavioral Invariants (`@invariant`)**:
  - Never execute network/Supabase queries inside `catalog-mappers.ts`; always synthesize deterministic R2 `formats` and `'Text'` `media_type` via `buildR2BookFormats(row.id, row.content_format ?? 'txt')`, strip 1-item bibliographic sentinel records cleanly, and enforce deterministic `(download_count DESC, id ASC)` tie-breaking in JS.
- **Design Rationale (`@rationale`)**:
  - Isolating pure catalog mappers and column constants from `SupabaseCatalogProvider` prevents client hooks (`useBooks`) and stores from bundling server provider singletons or heavyweight static quote fixtures.
- **Governing Decisions (`@adr`)**: [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/hooks/queries/useBooks.ts`](../src/hooks/queries/useBooks.ts), [`src/lib/catalog/book-hydrator.ts`](../src/lib/catalog/book-hydrator.ts), [`src/lib/catalog/curated-fallback.ts`](../src/lib/catalog/curated-fallback.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/catalog/catalog-mappers.test.ts`](../src/lib/catalog/catalog-mappers.test.ts) (4 tests)

#### [`src/lib/catalog/curated-fallback.ts`](../src/lib/catalog/curated-fallback.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Keyless Mode 0/offline catalog search fallback (`searchCuratedCatalogFallback`) backed by bundled `FEATURED_HERO_BOOKS` fixtures.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `isBookPublicDomainInJurisdiction` filtering before applying `ids`, `search` (`length >= 2`), `topic`, `languages`, author era, MIME, or quote-pool predicates unless `includeRestrictedMetadata` is explicitly enabled, never performing network or Supabase I/O.
- **Design Rationale (`@rationale`)**:
  - Keeps fresh developer sandboxes, CI smoke tests, and unconfigured previews functional and legally compliant in every Berne/US jurisdiction without upstream DB credentials.
- **Governing Decisions (`@adr`)**: [ADR-038](decisions/adr-036-065.md), [ADR-040](decisions/adr-036-065.md), [ADR-084](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/books/route.ts`](../src/app/api/books/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/catalog/curated-fallback.test.ts`](../src/lib/catalog/curated-fallback.test.ts) (3 tests)

#### [`src/lib/catalog/query-parser.ts`](../src/lib/catalog/query-parser.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authoritative input parser and sanitizer (`parseCatalogQuery`) normalizing `/api/books` search parameters and resolving active client copyright jurisdiction.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict upper bounds (`MAX_CATALOG_PAGE`, `MAX_SEARCH_LENGTH`, `MAX_TOPIC_LENGTH`, `MAX_BOOKSHELF_LENGTH`, `MAX_IDS_BATCH`, `MAX_LANGUAGES`, `MAX_MIME_TYPE_LENGTH`, `MIN_ERA_YEAR`..`MAX_ERA_YEAR`, and `DEFAULT_QUOTE_POOL_LIMIT` when `pool === 'quotes'`), gate `includeRestrictedMetadata` strictly on `Boolean(ids)`, validate regex patterns for ISO languages/IDs/MIME types, promote pure `#ID` `?search=` tokens via `parseBookIdSearchQuery` into bounded `ids`, and delegate jurisdiction resolution exclusively to `resolveClientCountry`.
- **Design Rationale (`@rationale`)**:
  - Bounding page offsets, ID batch counts, string lengths, and quote pool limits upfront shields the 78k-row PostgreSQL database and Vercel Edge cache keys from unconstrained offset scans and cache-busting payloads, while `#ID` promotion routes exact volume lookups to `books_pkey`.
- **Governing Decisions (`@adr`)**: [ADR-008](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/books/route.ts`](../src/app/api/books/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/catalog/query-parser.test.ts`](../src/lib/catalog/query-parser.test.ts) (13 tests)

#### [`src/lib/catalog/seo-hub-data.ts`](../src/lib/catalog/seo-hub-data.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-only SEO discovery data gateway (`fetchSsrHomeCatalogData`, `fetchGenreHubBooks`, `fetchLanguageHubBooks`, `fetchCatalogTaxonomiesByKind`, `resolveCollectionTaxonomyBySlug`, `fetchCollectionHubBooks`, `fetchAuthorHubBooks`, `fetchEraHubBooks`, `fetchPopularBooks`, `fetchRelatedBooksForReader`) backed by 24h cross-isolate Next.js Data Caching (`createOptionalDataCache`) and 78k-row `public.books` / `public.catalog_taxonomies` B-Tree / GIN indexes.
- **Behavioral Invariants (`@invariant`)**:
  - Strictly filter every PostgreSQL catalog query with `.eq('copyright', false).neq('content_format', 'none')` plus indexed `max_author_death_year <= cutoffYear` when `jurisdictionRule !== 'US_PUBLIC_DOMAIN'`, align queries with `idx_books_readable_id` (home `id DESC`), `idx_books_search_vector` (genre `websearch` OR tokens & author `plain` search + `download_count DESC`), `idx_books_bookshelves` (collection hubs routed via GIN-first `public.query_books_by_facet`), `idx_books_languages` (non-English language hubs routed via GIN-first `public.query_books_by_facet` with transparent `PGRST202` fallback), `idx_books_author_birth_year`/`death_year` (eras), `idx_books_readable_download_count` (popular & English hub), `idx_catalog_taxonomies_kind_count`, and `idx_book_translations_book_id` without ever chaining `.order('id')` in SQL, request `{ count: 'estimated' }` inside `fetchSsrHomeCatalogData` (`bookarium-ssr-home-catalog-v4`) and derive `next` from `rawRows.length >= SSR_HUB_BOOK_LIMIT` so Page 1 matches `/api/books` total counts, enforce `1 <= page <= MAX_HUB_PAGE` and allowlisted hubs ahead of cache/DB I/O, key 24h caches strictly by bounded `jurisdictionRule` buckets (`4` max), re-verify results via `isBookPublicDomainInJurisdiction`, and degrade gracefully to curated/null fallbacks whenever Supabase is unconfigured or unavailable.
- **Design Rationale (`@rationale`)**:
  - Bounding SSR queries to 24-row, index-aligned slices and pre-aggregated taxonomy counts under 24h `unstable_cache` enables crawlable SSR HTML across `/`, `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, and `/read/[id]` without exceeding Supabase Free Tier egress or PostgreSQL planner limits.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: 16 runtime, 0 type-only ([`src/app/(app)/compendium/page.tsx`](<../src/app/(app)/compendium/page.tsx>), [`src/app/(app)/page.tsx`](<../src/app/(app)/page.tsx>), [`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), …)
- **Cross-Boundary Coupling**: DB Tables: `public.books`, `public.catalog_taxonomies` · RPCs: `public.query_books_by_facet()` · Storage/Cookies: `bookarium-geo-country`
- **Test Contract**: [`src/lib/catalog/seo-hub-data.test.ts`](../src/lib/catalog/seo-hub-data.test.ts) (6 tests)

#### [`src/lib/catalog/supabase-provider.ts`](../src/lib/catalog/supabase-provider.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authoritative Supabase PostgreSQL catalog facade delegating pure mappers (`catalog-mappers.ts`), batched PK/Edge hydrators (`book-hydrator.ts`), and query builders (`supabase-query-builder.ts`) alongside bounded `BoundedLruCache` L4 caches (`__bookariumCatalogQueryCache`, `__bookariumTranslationCache`), a 24h `createOptionalDataCache` (`bookarium-translation-index-v1`, `tags: ['translations']`) + isolate `__bookariumTranslationIndexCache` capped at `MAX_IN_MEMORY_TRANSLATION_ROWS` (`10_000`), and `coalesceInFlightWithLeader` cold-miss coalescing.
- **Behavioral Invariants (`@invariant`)**:
  - Never chain `.order('id', { ascending: true })` onto `.order('download_count', { ascending: false })` in SQL across the 78k-row `public.books` table; perform deterministic `id ASC` tie-breaking in memory in JS via `catalog-mappers.ts`.
  - Never combine `.neq('quotes', '[]')` with `ORDER BY download_count DESC` without a Primary Key `.in('id', chunk)` bound (`books_pkey`); cap quote pool transfers at `DEFAULT_QUOTE_POOL_LIMIT` (`48`) using `quote0:quotes->0, quote1:quotes->1`, preserve `content_format` in `fetchQuoteEnrichedPool` (`buildR2BookFormats`), strip 1-item bibliographic sentinel rows, short-circuit unsupported `?mime_type=` requests (`isSupportedR2MimeTypeFilter`) before touching PostgreSQL, share `fetchQuoteEnrichedPool` across countries while normalizing `searchBooks` and `getBookTranslations` L4 `BoundedLruCache` keys by `jurisdictionRule` (backing `resolveBookTranslationClusterEditions` with the 24h `bookarium-translation-index-v1` cache up to `MAX_IN_MEMORY_TRANSLATION_ROWS` with automatic fallback to 2-step indexed `eq('book_id')` -> `in('work_id')` queries on overflow, injected test clients, or mocks lacking `.range()`, enforcing `TRANSLATIONS_QUERY_TIMEOUT_MS` `AbortSignal.timeout`, deduplicating multi-`work_id` editions with `is_original` OR-merge, and propagating `getBookTranslations` errors via `CatalogProviderError` `503`/`504` so caches never poison with `[]`), and coalesce concurrent cold misses via `coalesceInFlightWithLeader` / `coalesceInFlight` (`bounded-lru.ts`).
  - Use `{ count: 'planned' }` inside `buildCatalogSearchQuery` (`supabase-query-builder.ts`) on multi-predicate filtered initial queries (`search`/`topic`/`bookshelf`/`languages`/`era`), route pure bookshelf and non-English language facet probes through `public.query_books_by_facet(...)` (transparently falling back on `PGRST202`), omit count options during `backfillQuery` chunks, fail fast with `HTTP 504` without retrying SQLSTATE `57014` (`isStatementTimeoutError`), short-circuit deep pagination past `MAX_CATALOG_OFFSET` (`48_000`), and enforce `limit + 1` dynamic backfill under non-US copyright filters while re-exporting all submodules for zero-break facade compatibility.
- **Design Rationale (`@rationale`)**:
  - Keeping SQL query builders, mappers, and hydrators modular behind a full facade decouples client callers from server singletons while preserving 78k-row B-Tree index bounds, low Supabase catalog egress, and thundering-herd protection.
- **Governing Decisions (`@adr`)**: [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 1 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/route.ts`](../src/app/api/books/route.ts), [`src/app/api/books/translations/route.ts`](../src/app/api/books/translations/route.ts), [`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.book_translations`, `public.books` · RPCs: `public.query_books_by_facet()`
- **Test Contract**: [`src/lib/catalog/supabase-provider.test.ts`](../src/lib/catalog/supabase-provider.test.ts) (51 tests)

#### [`src/lib/catalog/supabase-query-builder.ts`](../src/lib/catalog/supabase-query-builder.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Server-side PostgREST query builder (`buildCatalogSearchQuery`), GIN-first facet RPC parameter builder (`buildCatalogFacetRpcParams`), and multi-jurisdictional runtime batch filter (`filterCatalogBatch`) for `SupabaseCatalogProvider`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `.eq('copyright', false)`, exclude `content_format = 'none'` on public catalog queries (`!options.ids && !options.includeRestrictedMetadata`), expand multi-term `topic` filters via `expandTopicTokens` with separate `.textSearch('search_vector', ...)` chaining for `search` + `topic`, filter `options.bookshelf` via `overlaps('bookshelves', ...)` on `idx_books_bookshelves`, route pure bookshelf and non-English language facet queries through `buildCatalogFacetRpcParams` (`public.query_books_by_facet`), push down `options.mimeType` to `content_format` (`'txt'`, `'epub'`, `'html_zip'`), select `CATALOG_WITH_QUOTES_COLUMNS` only when `options.hasQuotes`, apply `{ count: hasSelectiveFilters ? 'planned' : 'estimated' }` on initial queries while omitting count during backfill (`queryConfig.includeCount === false`), apply indexed `max_author_death_year` SQL cutoffs via `getJurisdictionTermYears` for non-US rules, and never chain `.order('id')` onto `.order('download_count')`.
- **Design Rationale (`@rationale`)**:
  - Extracting query assembly and batch verification isolates PostgREST planner and index contracts from caching/coalescing state inside `SupabaseCatalogProvider`.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/lib/catalog/supabase-provider.ts`](../src/lib/catalog/supabase-provider.ts), [`src/lib/catalog/seo-hub-data.ts`](../src/lib/catalog/seo-hub-data.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/lib/catalog/supabase-query-builder.test.ts`](../src/lib/catalog/supabase-query-builder.test.ts) (5 tests)

#### [`src/lib/compendium-utils.ts`](../src/lib/compendium-utils.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server reference utilities for `/compendium`: author bibliography partitioning (`partitionAuthorBibliography`), in-memory lifespan contemporaries matching (`findAuthorContemporaries`), directory filtering & sorting (`filterAndSortCompendiumAuthors`, `filterAndSortTaxonomies`), chronological century bucketing (`buildAuthorTimelineBuckets`), 4-rule regional-conglomerate Public Domain Passport evaluation (`buildPublicDomainPassport`), pure author statistics aggregation (`buildAuthorStatsSnapshot`), and academic citation formatting (`buildAcademicCitations`).
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, component, hook, network, or server-only imports; canonicalize contributor names strictly via `normalizeAuthorSlug` (`src/lib/seo-hubs.ts`) so nobility/parenthetical variants match `public.catalog_taxonomies.slug`; evaluate all four copyright statutes (`US_PUBLIC_DOMAIN`, `LIFE_70`, `LIFE_80`, `LIFE_100`) and regional conglomerate membership exclusively via `src/lib/copyright-engine.ts` (`getCountryMembershipContext`, preserving conglomerate labels alongside `userMembershipLabel`); compute author statistics strictly from already-loaded in-memory data with explicit `isSampled` flagging; and emit deterministic non-empty citation strings across `mla`, `apa`, `chicago`, and `bibtex`.
- **Design Rationale (`@rationale`)**:
  - Keeping bibliography partitioning, lifespan overlap calculations, statutory passport generation, author statistics aggregation, and citation synthesis pure and testable in isolation lets `/compendium` run directory exploration, author charts, and Book Dossier rendering with zero redundant database queries.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 3 runtime, 2 type-only ([`src/components/compendium/CompendiumAuthorStats.tsx`](../src/components/compendium/CompendiumAuthorStats.tsx), [`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../src/components/compendium/CompendiumArchivePanels.tsx) *(type)*, [`src/components/compendium/CompendiumFilterDrawer.tsx`](../src/components/compendium/CompendiumFilterDrawer.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/compendium-utils.test.ts`](../src/lib/compendium-utils.test.ts) (7 tests)

#### [`src/lib/content-advisory.ts`](../src/lib/content-advisory.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Non-blocking historical content advisory classifier (`evaluateContentAdvisory`) inspecting Library of Congress subjects and Project Gutenberg bookshelves against `MATURE_CONTENT_KEYWORDS`.
- **Behavioral Invariants (`@invariant`)**:
  - Match whole-word case-insensitive leading keyword stems deterministically from `subjects` and `bookshelves` without mutating, filtering, or censoring catalog availability, returning neutral defaults (`isMature: false`) on clean metadata.
- **Design Rationale (`@rationale`)**:
  - Providing contextual cultural-preservation notices lets scholars access unexpurgated historical works responsibly under EU DSA / UK Online Safety expectations without silent censorship.
- **Governing Decisions (`@adr`)**: [ADR-044](decisions/adr-036-065.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx), [`src/components/reader/GutenbergInfoModal.tsx`](../src/components/reader/GutenbergInfoModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/content-advisory.test.ts`](../src/lib/content-advisory.test.ts) (6 tests)

#### [`src/lib/copyright-engine.ts`](../src/lib/copyright-engine.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authoritative pure-domain evaluator (`getJurisdictionTermYears`, `isBookPublicDomainInJurisdiction`, `getCountryMembershipContext`, `getPassportRegionGroups`, `LegalRestrictionError`) computing regional public domain eligibility and conglomerate membership across US, Life+70, Life+80, and Life+100 statutes.
- **Behavioral Invariants (`@invariant`)**:
  - US jurisdictions allow works published `<= 1930` or cleared with `copyright === false`; non-US jurisdictions apply strict post-mortem terms resolved via `getJurisdictionTermYears(rule)` from the last surviving contributor (`max_author_death_year` across authors + translators).
  - Missing author death years apply a conservative 100-year longevity heuristic rather than defaulting to allowed; placeholder names (`"Anonymous"`) must never overwrite authentic lifespans upstream; typed `LegalRestrictionError` carries canonical `HTTP 451` restriction metadata shared across client hooks and export pipelines.
- **Design Rationale (`@rationale`)**:
  - Centralizing legal rules, typed `HTTP 451` errors, and term-year lookups (`getJurisdictionTermYears` shared with SQL query cutoff builders) in a pure zero-network module guarantees SSR, Edge routes, catalog queries, offline archives, exports, and Reader `HTTP 451` checks produce identical deterministic decisions without layer violations.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-044](decisions/adr-036-065.md), [ADR-070](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 28 runtime, 4 type-only ([`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/jurisdiction-gate.ts`](../src/app/api/books/content/jurisdiction-gate.ts), [`src/app/api/books/content/metadata-cache.ts`](../src/app/api/books/content/metadata-cache.ts), [`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts) *(type)*, [`src/components/presentation/NotablePassagesSpread.tsx`](../src/components/presentation/NotablePassagesSpread.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/copyright-engine.test.ts`](../src/lib/copyright-engine.test.ts) (39 tests)

#### [`src/lib/country-resolver.ts`](../src/lib/country-resolver.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Deterministic 8-tier jurisdiction resolver (`resolveClientCountry`, `resolveCountryFromHeaderAndCookieStore`) mapping Edge Geo-IP headers, proxy stamps, session cookies, and dev-only overrides to ISO 3166-1 alpha-2 country codes.
- **Behavioral Invariants (`@invariant`)**:
  - Restrict `?country=`, `DEV_COUNTRY`, `bookarium-dev-country-override`, and timezone inference strictly to `process.env.NODE_ENV === 'development'` so production users cannot bypass territorial copyright gates via query/env spoofing.
  - Evaluate production requests strictly in precedence `Edge IP Headers (x-vercel-ip-country | cf-ipcountry [only when TRUST_CLOUDFLARE_HEADERS=true outside Vercel] | request.geo)` -> `x-bookarium-country` (only when `allowProxyHeader !== false`, which defaults to `allowCookieFallback`) -> `bookarium-geo-country` cookie (when `allowCookieFallback !== false`) -> `'US'`, enforcing 2-letter uppercase ISO format (`^[A-Z]{2}$`) across both `NextRequest` and SSR `headers()`/`cookies()` callers (`resolveCountryFromHeaderAndCookieStore`), and keep `cf-ipcountry` out of `Vary` headers via `resolveVaryCountryHeader()` unless `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel.
- **Design Rationale (`@rationale`)**:
  - Isolating dev overrides behind `NODE_ENV === 'development'` and sharing SSR header/cookie precedence prevents HTTP 451 copyright circumvention while allowing zero-network local jurisdiction testing.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-042](decisions/adr-036-065.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>), [`src/app/api/books/content/jurisdiction-gate.ts`](../src/app/api/books/content/jurisdiction-gate.ts), [`src/app/api/books/route.ts`](../src/app/api/books/route.ts), [`src/app/api/books/translations/route.ts`](../src/app/api/books/translations/route.ts), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-dev-country-override`, `bookarium-geo-country` · Env Vars: `DEV_COUNTRY`, `NODE_ENV`, `TRUST_CLOUDFLARE_HEADERS`
- **Test Contract**: [`src/lib/country-resolver.test.ts`](../src/lib/country-resolver.test.ts) (18 tests)

#### [`src/lib/cover-palette.ts`](../src/lib/cover-palette.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Client-side offscreen 2D canvas cover color extraction (`extractCoverPaletteFromImage`), chroma-weighted pixel quantization (`extractCoverPaletteFromPixels`), perceptual WCAG relative-luminance targeting (`getRelativeLuminance`, `hslToHexAtTargetLuminance`), band-pass saturation compression & inverse vividness scaling (`rgbToHsl`, `hslToHex`), and bounded in-memory LRU caching (`getCachedCoverPalette`, `clearCoverPaletteCache`) powering theme-adaptive auras on `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview`.
- **Behavioral Invariants (`@invariant`)**:
  - Sample only already-loaded same-origin or IndexedDB `blob:` cover `<img>` elements at `SAMPLE_GRID_SIZE` with zero network requests and zero persistent disk storage (`BoundedLruCache` bounded to `MAX_COVER_PALETTE_CACHE_ENTRIES`); normalize extracted hues into separate Light-card ink targets (`Y = 0.24/0.28`) and Dark/Sepia-card glow targets (`Y = 0.31/0.25`) with `[0.52, 0.82]` / `[0.46, 0.74]` saturation compression and `[0.78, 1.0]` inverse vividness `intensity`; suppress monochrome/low-saturation covers cleanly (`null`); and fail closed inside `try/catch` when `getContext('2d')` is unavailable or `getImageData` fails.
- **Design Rationale (`@rationale`)**:
  - Targeting WCAG relative luminance separately for Light (`#ffffff`) and Dark/Sepia (`#1c1917`/`#3c281e`) surfaces prevents pale gold covers from vanishing on light paper and deep navy/crimson covers from vanishing on dark surfaces while band-pass chroma compression keeps ultra-vivid artwork from blowing out cards.
- **Governing Decisions (`@adr`)**: [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/useCoverPalette.ts`](../src/hooks/useCoverPalette.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/cover-palette.test.ts`](../src/lib/cover-palette.test.ts) (6 tests)

#### [`src/lib/csp.ts`](../src/lib/csp.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Per-request cryptographic CSP nonce generation, HTML document route gating, origin-safe JSON-LD escaping (`serializeJsonLd`), dynamic Supabase `connect-src` resolution (`resolveSupabaseConnectOrigin`), and strict Content-Security-Policy header assembly shared across `src/proxy.ts` and root/route layouts.
- **Behavioral Invariants (`@invariant`)**:
  - Generate 128-bit Base64 nonces strictly via Web Crypto CSPRNG (`generateCspNonce`), attach per-request `'nonce-<value>' 'strict-dynamic'` CSP only on HTML document routes while skipping `/api/*`, `/covers/*`, `/og/*`, prefetches, and App Router RSC payloads (`shouldAttachDocumentCspNonce`), emit explicit `worker-src 'self' blob:` so `'strict-dynamic'` never blocks `public/sw.js` or `gutenberg.worker.ts`, emit `upgrade-insecure-requests` whenever `!isDev && isHttps`, never include `'unsafe-inline'` in `script-src`, gate `'unsafe-eval'` strictly behind `isDev`, and escape `<`, `>`, `&`, `\u2028`, `\u2029` inside `serializeJsonLd()` ahead of `<script type="application/ld+json">` injection.
- **Design Rationale (`@rationale`)**:
  - Centralizing CSP construction and document-only nonce gating eliminates `'unsafe-inline'` script execution in production without mutating headers or fragmenting Edge CDN cache keys on stateless API, cover, and OpenGraph routes.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 18 runtime, 0 type-only ([`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>), [`src/app/(app)/read/[id]/layout.tsx`](<../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/u/[username]/layout.tsx`](<../src/app/(app)/u/[username]/layout.tsx>), [`src/app/(public)/authors/[slug]/page.tsx`](<../src/app/(public)/authors/[slug]/page.tsx>), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_URL`
- **Test Contract**: [`src/lib/csp.test.ts`](../src/lib/csp.test.ts) (5 tests)

#### [`src/lib/epub/epub-reader.ts`](../src/lib/epub/epub-reader.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Client-side bounded ZIP unpacker and DOMParser AST sanitizer (`parseRichArchive`, `paginateRichChapterBlocks`, `buildPaginatedRichChapters`) converting `.epub` and `-h.zip` packages into pure React-renderable `EpubNode` trees and aligned `ChapterSection[]` pagination slices.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`), `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), `MAX_ARCHIVE_ENTRY_COUNT`, `MAX_ARCHIVE_SPINE_ITEMS` (`500`), Windows drive-letter/`..`/absolute/duplicate ZIP path rejection, ZIP STORE size integrity, pre-extraction `filter` size bounds, decoded HTML cumulative size ceilings, raster magic-byte validation (`detectRasterImageMimeType`), strict HTML/SVG/MathML namespace nesting, SVG `fill`/`stroke` `url(...)` rejection, and `epub-`-prefixed fragment IDs; parse HTML/XHTML strictly through `DOMParser` with an explicit element/attribute allowlist (stripping `<script>`, `<style>`, `<iframe>`, `on*`, `javascript:`, `@font-face`, external `http(s):` images, and `image/svg+xml` blobs); tag `<svg>`, `<math>`, and `<img>` nodes as `nonProse: true`; and keep `fflate` dynamically imported so initial bundles carry zero archive overhead.
- **Design Rationale (`@rationale`)**:
  - Keeping EPUB/HTML parsing AST-only and isolating `DOMParser` + `blob:` asset management on the client main thread eliminates XSS sinks, namespace-confusion `<title>`/vector injection, ZIP bomb exhaustion, and Web Worker `DOMParser` unavailability while enabling 1:1 highlights, silk bookmarks, and TTS over non-`.txt` editions.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 2 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/hooks/queries/useRichBookArchive.ts`](../src/hooks/queries/useRichBookArchive.ts), [`src/hooks/useOfflineBooks.ts`](../src/hooks/useOfflineBooks.ts), [`src/lib/epub/export-rich-formats.ts`](../src/lib/epub/export-rich-formats.ts), [`src/components/reader/EpubContentRenderer.tsx`](../src/components/reader/EpubContentRenderer.tsx) *(type)*, [`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/epub/epub-reader.test.ts`](../src/lib/epub/epub-reader.test.ts) (6 tests)

#### [`src/lib/epub/export-rich-formats.ts`](../src/lib/epub/export-rich-formats.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Client-side cross-format converter (`buildRichHtmlFromArchive`, `buildEpubFromHtmlZipArchive`) transforming sanitized `.epub` and `.html.zip` archives into standalone themed `.html` documents or spec-compliant EPUB 3 `.epub` packages with zero server involvement.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse `parseRichArchive` (`epub-reader.ts`) strictly under `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`) and `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), escape every text node and attribute via single-pass `escapeXmlText`, restrict inline `data:` images to validated raster MIME types (`image/jpeg|png|gif|webp`) encoded in chunked Base64, emit an explicit sandbox `<meta http-equiv="Content-Security-Policy" ... />` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';`) on `.html` output, store EPUB `mimetype` uncompressed (`level: 0`), emit zero inline `<script>` tags, and include the Bookarium closing attribution colophon.
- **Design Rationale (`@rationale`)**:
  - Converting between `.epub` and `.html.zip` directly in-browser via `fflate` and sanitized AST serialization preserves diagrams, MathML equations, SVG vector art, and tables without inflating R2 storage or server compute.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-081](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/book-export-runner.ts`](../src/lib/book-export-runner.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/epub/export-rich-formats.test.ts`](../src/lib/epub/export-rich-formats.test.ts) (4 tests)

#### [`src/lib/fellow-marginalia-sync.ts`](../src/lib/fellow-marginalia-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Symposium fellow identity resolution, batched scholar profile lookup hydration, passive cooldown caches, and fellow marginalia query/prune executors for `useAnnotationStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Never overwrite verified companion handles with placeholder usernames (`isPlaceholderUsername`) in `setOrUpdateFellowMapEntry`, propagate `fellowIsPublic` cleanly from `get_fellow_profiles` / hydrated circle & symposium rows, verify active cloud sessions (`verifyActiveCloudSession`) ahead of remote reads so expired cookies never wipe cached marginalia, preserve `bookMetaMap` titles/authors across both `executeFetchAllFellowAnnotations` and `executeFetchFellowAnnotationsForBook`, select explicit slim `user_annotations` columns (no `select('*')`), scope queries to active/completed symposium `(book_id, user_id)` pairs via `.in()` when `options.scope` is supplied (short-circuiting to `[]` with zero queries when empty) with bounded `.range()` pagination (`PAGE_SIZE = 1000`, cap `5000`), pass `getLastUserSyncAt` from `annotationSyncController` to enforce zero-cycle `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) gating alongside per-user and per-book cooldown maps (`lastAllFellowSyncByUser`, `lastFellowBookSyncByKey`), and coalesce full-feed and per-book fetches via `coalesceInFlight`.
- **Design Rationale (`@rationale`)**:
  - Separating fellow marginalia feed/resolution logic from personal highlight mutations keeps `useAnnotationStore` and `annotation-cloud-sync` modular with zero static circularity between `@/lib/annotation-cloud-sync` and `@/lib/fellow-marginalia-sync`.
- **Governing Decisions (`@adr`)**: [ADR-019](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/annotation-cloud-sync.ts`](../src/lib/annotation-cloud-sync.ts), [`src/lib/sync-utils.ts`](../src/lib/sync-utils.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.user_annotations`
- **Test Contract**: [`src/lib/fellow-marginalia-sync.test.ts`](../src/lib/fellow-marginalia-sync.test.ts) (6 tests)

#### [`src/lib/fellowship-cloud-sync.ts`](../src/lib/fellowship-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Privacy-safe scholar identity resolution, `public.get_fellow_profiles()` hydration, coalesced `reader_circles` / `symposium_sessions` synchronization (`executeFetchFellowshipData`, `fellowshipSyncController` via `createUserSyncController`), debounced symposium progress uploads (`executeSyncSymposiumProgress`, `SYMPOSIUM_PROGRESS_DEBOUNCE_MS`), and write-only pre-sign-out flushing (`executeFlushPendingSymposiumProgress`).
- **Behavioral Invariants (`@invariant`)**:
  - Treat blank, `'scholar'`, and `'fellow_scholar'` strings as replaceable placeholders (`isPlaceholderUsername`), select explicit slim `reader_circles` and `symposium_sessions` column lists (no `select('*')`), hydrate lean `reader_circles`/`symposium_sessions` DB rows via `get_fellow_profiles(target_user_ids)` and `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow`, gate fellow marginalia queries via `hasReadableSymposiums` (`status IN ('active', 'completed')`), and validate all participant UUIDs via `isSafePostgrestFilterId()` before `.or()` filter assembly.
  - Guard `executeFetchFellowshipData` and `executeFlushPendingSymposiumProgress` behind `verifyActiveCloudSession` and `fellowshipSyncController` (`invalidateFellowshipAndAnnotationCooldowns`), reset timers cleanly on store resets (`clearSymposiumDebounceTimer`, `clearAllSymposiumDebounceTimers`, `resetFellowshipSyncState`, `isFellowshipSyncedForUser`), and debounce mid-book online `executeSyncSymposiumProgress` writes via `SYMPOSIUM_PROGRESS_DEBOUNCE_MS` while flushing `>= 100%` completions, offline entries, and pending updates cleanly inside `executeFlushPendingSymposiumProgress` (re-queueing when offline or transiently failing while aborting without re-populating `pendingSymposiumProgress` if `verifyActiveCloudSession` triggers sign-out teardown / account switch).
- **Design Rationale (`@rationale`)**:
  - Keeping `public.profiles` as the single source of truth alongside coalesced RPC hydration and PostgREST filter validation eliminates profile cascade triggers while protecting companion progress across debounced page turns and voluntary sign-out.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/profile/ScholarIdentityLink.tsx`](../src/components/profile/ScholarIdentityLink.tsx), [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts), [`src/stores/useFellowshipStore.ts`](../src/stores/useFellowshipStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles`, `public.reader_circles`, `public.symposium_sessions` · RPCs: `public.get_fellow_profiles()`
- **Test Contract**: [`src/lib/fellowship-cloud-sync.test.ts`](../src/lib/fellowship-cloud-sync.test.ts) (7 tests)

#### [`src/lib/gutenberg-parser.ts`](../src/lib/gutenberg-parser.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Public TypeScript barrel re-exporting all Gutenberg parsing, pagination, passage extraction, and typography normalization helpers from `./gutenberg`.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve every public export from `./gutenberg` unchanged so client hooks, Web Workers, tests, and doc generators keep backward-compatible `@/lib/gutenberg-parser` imports.
- **Design Rationale (`@rationale`)**:
  - Allows incremental internal decomposition of `src/lib/gutenberg/*` without churning consumer imports across reader pages, workers, or test suites.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md)
- **AST Blast Radius**: 9 runtime, 2 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx), [`src/components/reader/ReaderTocDrawer.tsx`](../src/components/reader/ReaderTocDrawer.tsx), [`src/hooks/reader/useGutenbergParserWorker.ts`](../src/hooks/reader/useGutenbergParserWorker.ts), [`src/components/reader/ReaderSearchDrawer.tsx`](../src/components/reader/ReaderSearchDrawer.tsx) *(type)*, [`src/hooks/reader/useReaderSurfaceAnnotations.ts`](../src/hooks/reader/useReaderSurfaceAnnotations.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg-parser.test.ts`](../src/lib/gutenberg-parser.test.ts) (2 tests)

#### [`src/lib/gutenberg/export-epub.ts`](../src/lib/gutenberg/export-epub.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Client-side EPUB 3 (+ EPUB 2 `toc.ncx` compatibility) archive generator (`buildBookEpubArchive`) packaging structured XHTML chapters, Bookarium Dublin Core metadata (`OEBPS/content.opf`), EPUB 3 `nav.xhtml`, optional binary cover artwork, intact Project Gutenberg license sections, and the closing Bookarium edition page via `fflate`.
- **Behavioral Invariants (`@invariant`)**:
  - Store `mimetype` (`application/epub+zip`) strictly as the first ZIP entry uncompressed (`level: 0`), escape all XML/XHTML strings via single-pass `escapeXmlText`, keep global stylesheet theme colors neutral so hardware e-readers preserve Light/Sepia/Night modes, preserve verbatim Project Gutenberg license matter before `OEBPS/bookarium-colophon.xhtml` while gating OPF `<dc:rights>` intact-license wording strictly on `prepared.hasLicenseSection`, and keep `fflate` dynamically imported by UI triggers to avoid initial route bundle bloat.
- **Design Rationale (`@rationale`)**:
  - Building standards-compliant `.epub` containers directly in-browser from existing plain-text + cover streams unlocks Apple Books, Kobo, and Kindle (Send to Kindle) offline reading with zero server storage multiplication and zero external Gutenberg hotlinking.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-081](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/book-export-runner.ts`](../src/lib/book-export-runner.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/export-epub.test.ts`](../src/lib/gutenberg/export-epub.test.ts) (2 tests)

#### [`src/lib/gutenberg/export-html.ts`](../src/lib/gutenberg/export-html.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Standalone UTF-8 HTML5 book exporter (`buildBookHtmlDocument`) wrapping prepared Gutenberg chapters, Bookarium `<head>` metadata, website-seeded Day/Sepia/Dark theming with a zero-JS pure-CSS switcher pill, linked TOC, optional inline Base64 cover artwork, and the conversion-only Bookarium closing edition page.
- **Behavioral Invariants (`@invariant`)**:
  - Escape every dynamic string via `escapeXmlText`, restrict inline `data:` image URIs strictly to allowlisted `image/jpeg` and `image/png` MIME types encoded in chunked Base64 without stack overflow, emit an explicit sandbox `<meta http-equiv="Content-Security-Policy" ... />` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';`), seed initial theme styling strictly from the caller's normalized `HtmlExportTheme` (`light` | `sepia` | `dark`) with zero `@media (prefers-color-scheme: dark)` OS overrides and zero inline `<script>` tags, preserve all Project Gutenberg license matter verbatim ahead of the Bookarium closing section, and execute zero network calls.
- **Design Rationale (`@rationale`)**:
  - Producing a self-contained single-file `.html` archive directly from plain-text + cached cover bytes enables offline browser reading across any OS in Bookarium's Day/Sepia/Dark palettes without external stylesheets, third-party trackers, inline scripts, or companion asset files.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-081](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/book-export-runner.ts`](../src/lib/book-export-runner.ts), [`src/lib/epub/export-rich-formats.ts`](../src/lib/epub/export-rich-formats.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/export-html.test.ts`](../src/lib/gutenberg/export-html.test.ts) (4 tests)

#### [`src/lib/gutenberg/export-shared.ts`](../src/lib/gutenberg/export-shared.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared client-side book export pipeline converting raw Gutenberg plain text and `CatalogBook` metadata into well-formed XHTML chapter sections, shared title/chapter header markup, Bookarium closing edition pages, and canonical filenames (`buildExportFilename`, `escapeXmlText`, `prepareBookExportDocument`, `renderGutenbergSectionBodyToXhtml`, `renderExportChapterHeaderXhtml`, `renderBookTitlePageXhtml`, `isValidExportCoverAsset`, `renderBookariumColophonXhtml`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `parseGutenbergChapters` calls opted into `{ preserveItalicMarkers: true }` strictly inside this export pipeline without altering ReaderSurface pagination offsets, escape all untrusted book/author metadata and `renderBookTitlePageXhtml` `coverSrc` via single-pass `XML_ESCAPE_MAP` (`CWE-116` safe), enforce magic-byte JPEG/PNG validation in `isValidExportCoverAsset` (`detectRasterImageMimeType`), emit strictly XML-well-formed XHTML fragments (`&#39;`, `<hr />`, `<br />`), escape Project Gutenberg license sections strictly verbatim (`verbatim: true` without `_italic_` -> `<em>` conversion), preserve `Title & Preamble` (`1.E.1`) and closing `Colophon & License` sections ahead of the conversion-only Bookarium attribution page (including the PGLAF non-affiliation disclaimer), and track `hasLicenseSection` accurately so exports without an embedded license section never claim one is shown above.
- **Design Rationale (`@rationale`)**:
  - Sharing one XHTML serializer and metadata resolver across both standalone `.html` downloads and `.epub` chapter archives eliminates typography drift, protects EPUB XML strictness, rejects forged non-raster cover payloads, and preserves 100% Project Gutenberg Section `1.E.6` license compliance without touching the runtime Web Reader or plain-text downloads.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-081](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 1 type-only ([`src/lib/book-export-runner.ts`](../src/lib/book-export-runner.ts), [`src/lib/epub/export-rich-formats.ts`](../src/lib/epub/export-rich-formats.ts), [`src/lib/gutenberg/export-epub.ts`](../src/lib/gutenberg/export-epub.ts), [`src/lib/gutenberg/export-html.ts`](../src/lib/gutenberg/export-html.ts), [`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/export-shared.test.ts`](../src/lib/gutenberg/export-shared.test.ts) (10 tests)

#### [`src/lib/gutenberg/metadata.ts`](../src/lib/gutenberg/metadata.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Project Gutenberg plain-text preamble header extractor (`extractGutenbergHeaderMetadata`) and ISO 639-1 language normalizer (`normalizeLanguageToCode`).
- **Behavioral Invariants (`@invariant`)**:
  - Scan at most `GUTENBERG_PARSER_CONFIG.HEADER_SCAN_BYTES` of leading preamble text and normalize both full language names and 2–3 letter ISO tags case-insensitively without throwing on null/malformed input.
- **Design Rationale (`@rationale`)**:
  - Bounding header inspection strictly to preamble bytes prevents expensive full-book regex scans while extracting authentic Title, Author, and Language metadata for offline/uploaded editions.
- **Governing Decisions (`@adr`)**: [ADR-014](decisions/adr-001-035.md), [ADR-017](decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/metadata.test.ts`](../src/lib/gutenberg/metadata.test.ts) (2 tests)

#### [`src/lib/gutenberg/pagination.ts`](../src/lib/gutenberg/pagination.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Virtual page-spread slicer (`paginateChapterContent`, `calculateVolumePageSpread`) and reading-time estimator (`calculateReadingTime`).
- **Behavioral Invariants (`@invariant`)**:
  - Snap page splits strictly to paragraph (`\n\n`), sentence (`[.!?]`), or whole-word whitespace boundaries (`>= 75%` window) so words are never torn across pages.
  - Bound `paginationCache` via `MAX_PAGINATION_CACHE_ENTRIES` (`500`) FIFO eviction keyed on length, `charsPerPage`, head, and tail samples.
- **Design Rationale (`@rationale`)**:
  - Bounded memoization eliminates redundant O(N) text re-slicing during rapid chapter/font-size adjustments while keeping browser memory flat on omnibus editions.
- **Governing Decisions (`@adr`)**: [ADR-001](decisions/adr-001-035.md), [ADR-017](decisions/adr-001-035.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/epub/epub-reader.ts`](../src/lib/epub/epub-reader.ts), [`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/pagination.test.ts`](../src/lib/gutenberg/pagination.test.ts) (5 tests)

#### [`src/lib/gutenberg/passages.ts`](../src/lib/gutenberg/passages.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Dynamic literary passage and dialogue extractor (`extractDynamicBookPassages`) filtering raw Gutenberg texts into clean spreads.
- **Behavioral Invariants (`@invariant`)**:
  - Bound scan windows via `PASSAGE_SCAN_BYTES` (or `900 KB` when `maxPassages > 5`) with non-backtracking linear quote character classes (`/["'“][^"'“”]{15,}["'”]/g`), exclude preamble/license/Distributed Proofreading/ASCII dividers/copyright colophons, and enforce `MIN_PASSAGE_LETTERS` (`25`) + `MIN_ALPHABETIC_DENSITY` (`50%`).
  - Truncate long quotes inside `safeCleanQuote` strictly at sentence endings or whole-word whitespace boundaries without mid-word clipping.
- **Design Rationale (`@rationale`)**:
  - Bounded linear-time scanning keeps extraction instantaneous in browser modals and CLI quote ingestion alike while blocking ReDoS backtracking, proofreader banners, and separator art from appearing as literary excerpts.
- **Governing Decisions (`@adr`)**: [ADR-074](decisions/adr-066-079.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 6 runtime, 0 type-only ([`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../src/components/presentation/HeroFeaturedBook2DCard.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../src/components/presentation/HeroFeaturedBook3D.tsx), [`src/components/presentation/NotablePassagesSpread.tsx`](../src/components/presentation/NotablePassagesSpread.tsx), [`src/components/presentation/OpenBookLeftPageSpread.tsx`](../src/components/presentation/OpenBookLeftPageSpread.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/passages.test.ts`](../src/lib/gutenberg/passages.test.ts) (15 tests)

#### [`src/lib/gutenberg/reflow.ts`](../src/lib/gutenberg/reflow.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Plain-text Gutenberg typography normalizer (`formatGutenbergTypography`), italic token splitter (`splitGutenbergItalicSegments`), and hard-wrap paragraph reflow engine (`reflowGutenbergParagraphs`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve divider rules, `4+`-space indented verse/blockquotes, alternating-indent short poetry (`maxTrimmedLen <= 62`, `avgTrimmedLen <= 52`), and unindented short-line verse (`isShortVerse`: `lines.length >= 3 && maxTrimmedLen < 45`), while unwrapping hard 70-column prose lines into fluid browser paragraphs.
  - Convert prose double-hyphens (`--`) to em-dashes (`—`) without mutating ASCII table borders (`+--+`, `|--|`), `---` rules, or `-->` arrows, strip `_italic_` underscores (unless `preserveItalicMarkers` is enabled for XHTML/EPUB export conversion) while keeping redacted `____` blanks and `snake_case` intact, and bypass `formatGutenbergTypography` entirely when `preserveVerbatimTypography` is enabled so Project Gutenberg license/header notices stay punctuation-verbatim.
- **Design Rationale (`@rationale`)**:
  - Project Gutenberg texts mix hard-wrapped prose, poetry, and tabular illustrations; geometry-aware reflow adapts prose cleanly to responsive columns without mangling verse stanzas or typographic artifacts.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-074](decisions/adr-066-079.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/gutenberg/export-shared.ts`](../src/lib/gutenberg/export-shared.ts), [`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts), [`src/lib/gutenberg/segmentation.ts`](../src/lib/gutenberg/segmentation.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/reflow.test.ts`](../src/lib/gutenberg/reflow.test.ts) (6 tests)

#### [`src/lib/gutenberg/segmentation.ts`](../src/lib/gutenberg/segmentation.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Project Gutenberg structural chapter parser (`parseGutenbergChapters`), duplicate heading suppression (`stripDuplicateLeadingChapterHeading`), and surface display formatting (`formatReaderDisplayContent`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve Project Gutenberg `preBody` (`1.E.1` opening header) and `postBody` (`Colophon & License` closing notice) with `preserveVerbatimTypography: true` (preventing `--` or `_` mutations inside legal text) — keeping `preBody` prominently at the start of Section `0` (`Title & Preamble` on segmented books and `Complete Volume` on single-section books without shifting `chapterIndex: 0`) and `postBody` in `Colophon & License` — while suppressing front-matter TOC false chapter splits via linear non-backtracking heading/TOC regexes.
  - Keep `chapter.content` unmodified while stripping duplicate top headings inside `stripDuplicateLeadingChapterHeading` so virtual page boundaries and canonical text offsets never shift.
- **Design Rationale (`@rationale`)**:
  - Project Gutenberg terms require retaining license notices in distributed e-texts, while display-only heading stripping and non-overlapping blank-line regex anchors prevent redundant stacked chapter banners and ReDoS backtracking without invalidating saved page coordinates or annotations.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/gutenberg/export-shared.ts`](../src/lib/gutenberg/export-shared.ts), [`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts), [`src/lib/gutenberg/passages.ts`](../src/lib/gutenberg/passages.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/segmentation.test.ts`](../src/lib/gutenberg/segmentation.test.ts) (23 tests)

#### [`src/lib/gutenberg/types.ts`](../src/lib/gutenberg/types.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared TypeScript interfaces (`ChapterSection`, `DynamicBookPassage`) and AST-parsed heuristic thresholds (`GUTENBERG_PARSER_CONFIG`) for Gutenberg parsing, pagination, and quote extraction.
- **Behavioral Invariants (`@invariant`)**:
  - Export `GUTENBERG_PARSER_CONFIG` as a frozen `as const` literal dictionary so `ast-parser.js` and `generate-parser-docs.js` extract single-source parser/pagination/quote bounds without hardcoded drift.
- **Design Rationale (`@rationale`)**:
  - Keeping structural types and numeric parser bounds isolated in a zero-dependency module prevents circular imports across worker, passage, reflow, and segmentation engines.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-074](decisions/adr-066-079.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 5 runtime, 2 type-only ([`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts), [`src/lib/gutenberg/metadata.ts`](../src/lib/gutenberg/metadata.ts), [`src/lib/gutenberg/pagination.ts`](../src/lib/gutenberg/pagination.ts), [`src/lib/gutenberg/passages.ts`](../src/lib/gutenberg/passages.ts), [`src/lib/epub/epub-reader.ts`](../src/lib/epub/epub-reader.ts) *(type)*, [`src/lib/gutenberg/export-shared.ts`](../src/lib/gutenberg/export-shared.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`src/lib/in-book-search.ts`](../src/lib/in-book-search.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Paginated full-book text search engine (`searchInBook`) supporting exact regex phrase matches and canonical typography/diacritic-insensitive fallback (`findAllCanonicalTextSpans`).
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit queries shorter than 2 trimmed characters to empty results, evaluate exact regex matches on each page before canonical fallback without zero-width infinite loops, and stop immediately once `maxResults` is reached while preserving `chapterPage` and `globalPage` coordinates.
- **Design Rationale (`@rationale`)**:
  - Separating primary regex hits from normalized curly-quote/diacritic fallback prevents duplicate per-page results and keeps reader search responsive across multi-hundred-page volumes.
- **Governing Decisions (`@adr`)**: [ADR-017](decisions/adr-001-035.md), [ADR-019](decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSearchDrawer.tsx`](../src/components/reader/ReaderSearchDrawer.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/in-book-search.test.ts`](../src/lib/in-book-search.test.ts) (10 tests)

#### [`src/lib/notebook-sorting.ts`](../src/lib/notebook-sorting.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Bidirectional sort-option decomposition, resolution, and deterministic comparators for Scholar Notebook views (`decomposeVolumeSort`, `resolveVolumeSort`, `decomposeChronoSort`).
- **Behavioral Invariants (`@invariant`)**:
  - Treat `'downloaded'` as a directionless (`isDirectionDisabled: true`) primary sort bucket while mapping `title`, `author`, `count`, `recent`, and `date` cleanly between ascending and descending tokens.
- **Design Rationale (`@rationale`)**:
  - Decoupling base sort dimensions from toggleable direction arrows keeps tablet and desktop collection toolbars synchronized across highlight, quote, and bookmark tabs.
- **Governing Decisions (`@adr`)**: [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/NotebookView.tsx`](../src/components/presentation/NotebookView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/notebook-sorting.test.ts`](../src/lib/notebook-sorting.test.ts) (3 tests)

#### [`src/lib/offline-storage.ts`](../src/lib/offline-storage.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Browser IndexedDB persistence (`BookariumOfflineDB` / `offline_books` for both `.txt` prose and binary `epub`/`html_zip` `archiveBlob` payloads + bounded `cover_cache` LRU), `OfflineStorageLimitError` device quota enforcement, `coverObjectUrlCache` reuse, background cover warming, batched change notifications (`withBatchedOfflineStorageNotifications`), Rule-9 cache reset listeners (`registerOfflineCacheResetListener`), and non-regressive author metadata healing.
- **Behavioral Invariants (`@invariant`)**:
  - Never overwrite authentic author metadata with placeholder names (`isPlaceholderAuthor`, e.g., `"Anonymous"`); heal missing contributor lifespans via `patchOfflineBookAuthors` and persist optional contributor `translators?: Author[]` alongside `authors`.
  - Store optional binary `archiveBlob?: Blob` alongside `contentFormat?: 'txt' | 'epub' | 'html_zip'` and optional catalog taxonomy metadata (`subjects?: string[]`, `bookshelves?: string[]`, `languages?: string[]`) cleanly in `offline_books`, enumerate metadata via `openCursor()` (`O(1)` peak text/archive RAM, falling back cleanly when `openCursor` is unavailable in mocks), propagate `contentFormat`, `translators`, `subjects`, `bookshelves`, `languages`, plus exact `usageBytes` across `getAllOfflineBooks()`, `getAllOfflineBookMetasAndUsage()`, and `getAllOfflineBookMetas()`, surface `isPersisted` and deduplicated `requestPersistentOfflineStorage()` (`navigator.storage.persist()`), and enforce explicit `maxStorageBytes` device limits (`OfflineStorageLimitError`) plus origin storage quota checks in `saveOfflineBook()` ahead of committing writes.
  - Validate raster cover image magic bytes (`isValidRasterImageBlob`) before persisting cover blobs in `saveOfflineBook()`, `saveCachedCoverBlob()`, `patchOfflineBookCover()`, `fetchAndPatchOfflineCover()`, and `drainCoverWarmQueue()`; lookup cover art in-memory (`getMemoryCachedCoverUrl` with MRU promotion) and across IndexedDB via a single-transaction dual-store read (`[offline_books, cover_cache]`, returning `offline_books.coverBlob` before non-expired `cover_cache.blob` capped at `MAX_CACHED_COVERS` and `COVER_CACHE_TTL_MS`), populate via same-origin `/covers/<id>.jpg` (`buildR2CoverUrl`) with `{ cache: 'force-cache' }`, pin downloaded `offline_books` cover `blob:` URLs (`pinnedOfflineCoverIds`) so `coverObjectUrlCache` LRU eviction never revokes live offline shelf artwork, manage `coverObjectUrlCache` revocation and `byteSize` deltas cleanly, coalesce multi-book updates via `withBatchedOfflineStorageNotifications`, clear both stores plus all registered module-level reset listeners (`registerOfflineCacheResetListener`) and rethrow any post-`openDB()` erasure failure (including real browser `DOMException`s) inside `clearAllOfflineBooks()`, and broadcast changes through `OFFLINE_BOOKS_UPDATED_EVENT` (`bookarium:offline-updated`).
- **Design Rationale (`@rationale`)**:
  - Cross-origin Service Worker image caching triggers CSP `connect-src`/CORS failures, whereas a bounded canonical `bookId`-keyed IndexedDB cover cache using single-transaction reads and browser HTTP cache reuse prevents repeat downloads across refreshes while raster magic-byte checks reject spoofed HTML/SVG payloads and registered reset listeners guarantee unmounted hook caches wipe cleanly on Rule-9 account deletion or guest teardown.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-070](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/hooks/queries/useBookContent.ts`](../src/hooks/queries/useBookContent.ts), [`src/hooks/queries/useRichBookArchive.ts`](../src/hooks/queries/useRichBookArchive.ts), [`src/hooks/reader/useReaderBookIdentity.ts`](../src/hooks/reader/useReaderBookIdentity.ts), …)
- **Cross-Boundary Coupling**: Signals: emits `CustomEvent:bookarium:offline-updated` · Storage/Cookies: `BookariumOfflineDB`
- **Test Contract**: [`src/lib/offline-storage.test.ts`](../src/lib/offline-storage.test.ts) (27 tests)

#### [`src/lib/og-card-renderer.ts`](../src/lib/og-card-renderer.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared server-side OpenGraph 1200x630 archival card layout primitives, cached/coalesced `ImageResponse` PNG renderer, and canonical `307` share-card redirect builder.
- **Behavioral Invariants (`@invariant`)**:
  - Construct Satori elements via `React.createElement` using `CARD_DIMENSIONS` and `ReadingCardPalette`, render `ImageResponse` lazily only on cache/in-flight miss while coalescing concurrent renders cleanly, and sanitize canonical `307` share-card redirects via `resolveCanonicalAuthOrigin` + `sanitizeRedirectPath` with `CORP: cross-origin`.
- **Design Rationale (`@rationale`)**:
  - Centralizing archival Satori card chrome, isolate PNG buffering, and `?s=` token canonicalization removes duplication across book reading cards and scholar profile cards without shifting visual layout, security headers, or rate-limit boundaries.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-033](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts), [`src/app/api/profiles/card/profile-card-render.ts`](../src/app/api/profiles/card/profile-card-render.ts), [`src/app/api/profiles/card/route.ts`](../src/app/api/profiles/card/route.ts), [`src/app/og/books/[file]/route.ts`](../src/app/og/books/[file]/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/og-card-renderer.test.ts`](../src/lib/og-card-renderer.test.ts) (4 tests)

#### [`src/lib/password.ts`](../src/lib/password.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client-safe password generation (`generateStrongPassword`) and heuristic strength scoring (`evaluatePasswordStrength`) shared across registration and account security forms.
- **Behavioral Invariants (`@invariant`)**:
  - Use Web Crypto `window.crypto.getRandomValues` whenever available in browser contexts, enforce `MIN_PASSWORD_LENGTH = 8` across sign-up and account password updates, and score empty or sub-`MIN_PASSWORD_LENGTH` passwords deterministically at `score: 0` without blocking sign-in with legacy credentials.
- **Design Rationale (`@rationale`)**:
  - Centralizing CSPRNG password generation and complexity feedback keeps AuthModal and AccountSecuritySection aligned without adding third-party zxcvbn bundle weight.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md)
- **AST Blast Radius**: 3 runtime, 1 type-only ([`src/components/account/AccountPasswordFormCard.tsx`](../src/components/account/AccountPasswordFormCard.tsx), [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx), [`src/hooks/useAccountSecurityActions.ts`](../src/hooks/useAccountSecurityActions.ts), [`src/components/ui/PasswordStrengthMeter.tsx`](../src/components/ui/PasswordStrengthMeter.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/password.test.ts`](../src/lib/password.test.ts) (8 tests)

#### [`src/lib/preferences-sync.ts`](../src/lib/preferences-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Cross-store scholar preferences coordinator bundling active display/narration settings, `customDefaults` presets, write-only pre-sign-out flushing (`flushPendingPreferencesCloudSync`), and LWW `public.profiles.preferences` cloud sync.
- **Behavioral Invariants (`@invariant`)**:
  - Sanitize every untrusted local or cloud field through `sanitizePreferencesSnapshot` with clamped numeric bounds and resolve adaptive baseline font sizing (`resolveDefaultReaderFontSize`) and hardware-tier page transitions (`resolveDefaultPageTransition`) via `getFactoryPreferences`.
  - Perform Last-Write-Wins reconciliation strictly on `updatedAt` timestamps in `public.profiles.preferences` JSONB (writing only `preferences`, with non-writing fallback read compatibility for pre-migration legacy payloads), heal unsynced local `useThemeStore` vs. `useReaderStore` theme drift without aborting cloud `customDefaults` / LWW reconciliation, flush any queued debounce edits cleanly via `flushPendingPreferencesCloudSync()` on sign-out without emitting requests when clean or offline, and preserve unauthenticated local customization on sign-out unless explicitly wiped.
- **Design Rationale (`@rationale`)**:
  - Centralizing cross-store capture/application breaks circular dependencies between `useThemeStore`, `useReaderStore`, `usePreferencesStore`, and `useAnnotationStore`, while consolidating settings into `profiles.preferences` removes split-brain legacy column dual-writes.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-079](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/presentation/Navbar.tsx`](../src/components/presentation/Navbar.tsx), [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/preferences-sync.test.ts`](../src/lib/preferences-sync.test.ts) (12 tests)

#### [`src/lib/profile-card-export.ts`](../src/lib/profile-card-export.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client 1200x630 Scholar Sanctuary Canvas card renderer, human-readable share copy formatter, and handle-salted visual-only `?s=<token>` integrity codec.
- **Behavioral Invariants (`@invariant`)**:
  - Bind `?s=` FNV-1a signatures strictly to the normalized lowercase handle via `'bookarium-profile-card-v1'`, enforce unpadded canonical Base64URL syntax without surrounding whitespace inside `decodeProfileCardShareToken`, and encode ONLY visual display flags (`theme`, `includeStats`) — never embedding client-supplied bio text or reading counts inside URL tokens.
- **Design Rationale (`@rationale`)**:
  - Keeping profile card share URLs free of serialized user claims allows stateless server `/api/profiles/card` renders to verify visibility toggles and live scholar metadata directly against public Supabase rows (ADR-033).
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/u/[username]/layout.tsx`](<../src/app/(app)/u/[username]/layout.tsx>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/profiles/card/profile-card-render.ts`](../src/app/api/profiles/card/profile-card-render.ts), [`src/app/api/profiles/card/route.ts`](../src/app/api/profiles/card/route.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/profile-card-export.test.ts`](../src/lib/profile-card-export.test.ts) (6 tests)

#### [`src/lib/public-profile-queries.ts`](../src/lib/public-profile-queries.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Strictly isomorphic Supabase public scholar profile, reading habit RPC (`get_public_profile_by_username`, `get_public_reading_habits`), handle regex/normalization (`VALID_HANDLE_REGEX`, `normalizeScholarHandle`, `isValidScholarHandle`), and shelf visibility helpers (`PUBLIC_PROFILE_SUMMARY_COLUMNS`, `PUBLIC_PROFILE_FULL_COLUMNS`, `MAX_PUBLIC_PINNED_BOOKPLATES`, `resolveShelfVisibilityFlags`, `isPublicShelfEligible`, `fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep zero `next/cache` or server-only LRU imports so browser and Edge/SSR callers share identical validation, use `get_public_profile_by_username` RPC-first with escaped `.ilike()` (`escapePostgrestIlikePattern`) and exact lowercase equality checks (`ADR-033` anti-enumeration), clamp public bookplate queries cleanly to `MAX_PUBLIC_PINNED_BOOKPLATES`, and enforce optional `timeoutMs` `AbortSignal` bounds across both profile and reading-habit (`get_public_reading_habits`) RPCs as well as table fallbacks.
- **Design Rationale (`@rationale`)**:
  - Sharing one dependency-free query and handle-validation module prevents SSR vs. client drift on `/u/[username]` and `/api/profiles/card` without triggering client-to-server Next.js bundle violations.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/profiles/card/route.ts`](../src/app/api/profiles/card/route.ts), [`src/hooks/usePublicScholarProfile.ts`](../src/hooks/usePublicScholarProfile.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles`, `public.user_reading_habits` · RPCs: `public.get_public_profile_by_username()`, `public.get_public_reading_habits()`
- **Test Contract**: [`src/lib/public-profile-queries.test.ts`](../src/lib/public-profile-queries.test.ts) (4 tests)

#### [`src/lib/r2-client.ts`](../src/lib/r2-client.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Server-only Cloudflare R2 S3-compatible AWS SigV4 fetch, HEAD existence check, bounded archive stream (`books/<id>.epub`, `books/<id>.html.zip`), and gzip decompression client for private book texts (`books/<id>.txt.gz`) and cover artwork (`covers/<id>.jpg`).
- **Behavioral Invariants (`@invariant`)**:
  - Never expose `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, or `R2_SECRET_ACCESS_KEY` to client bundles, validate `accountId` and `bucket` identifiers before URL construction, enforce `isAllowedR2EndpointUrl()` and `redirect: 'manual'` on all outbound R2 requests, cancel unconsumed `GET` response bodies (`cancelUnreadBody`) on rejected status/HTML/size exits to prevent Undici socket leaks, keep `externalSignal` active alongside a per-chunk `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS` guard inside `fetchR2BookArchiveStream` via `clearHeaderTimeout()`/`detachExternalSignal()`, and bound streamed cover payloads (`MAX_R2_COVER_BYTES` with `0xFF 0xD8 0xFF` JPEG magic-byte verification), gzip decompression output (`MAX_R2_BOOK_BYTES` via `gunzipBounded` pre-header validation before chunked `64 KiB` `ReadableStream` output in `fetchR2BookTextStream`), and streamed EPUB/HTML-ZIP archives (`MAX_R2_ARCHIVE_BYTES` with `PK\x03\x04` magic-byte pre-validation).
  - Return explicit `'unconfigured'` status when `R2_*` credentials are absent so local unconfigured environments fail closed predictably (`404`/`503`) without unhandled configuration errors or Project Gutenberg fallbacks.
- **Design Rationale (`@rationale`)**:
  - Using built-in `node:crypto` AWS Signature V4 signing and bounded `node:zlib` `gunzip` keeps R2 reads completely dependency-free, fast on serverless Node runtimes, and resilient against decompression bombs or open redirects.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/cover-asset.ts`](../src/app/api/books/content/cover-asset.ts), [`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts))
- **Cross-Boundary Coupling**: Env Vars: `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_SECRET_ACCESS_KEY`
- **Test Contract**: [`src/lib/r2-client.test.ts`](../src/lib/r2-client.test.ts) (14 tests)

#### [`src/lib/rate-limiter.ts`](../src/lib/rate-limiter.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Route-mode-scoped sliding-window rate limiters (`booksApiRateLimiter`, `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `profileCardRateLimiter`, `authCallbackRateLimiter`) anchored on `globalThis`.
- **Behavioral Invariants (`@invariant`)**:
  - Anchor singleton limiters (`booksApiRateLimiter`, `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `profileCardRateLimiter`, `authCallbackRateLimiter`) on `globalThis` with bounded `maxKeys` capacity, MRU retention for active keys, and throttled `pruneStaleRecords` eviction (`>= 10_000ms` at capacity before O(1) oldest-key fallback) to prevent unbounded memory growth.
  - Keep `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `booksApiRateLimiter`, `profileCardRateLimiter`, and `authCallbackRateLimiter` buckets isolated so cover, card, contextless probe, or auth-callback bursts never starve verified reader text requests.
- **Design Rationale (`@rationale`)**:
  - Zero-dependency `globalThis` persistence preserves quota tracking across hot reloads and warm serverless invocations without requiring external Redis infrastructure.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts), [`src/app/api/books/route.ts`](../src/app/api/books/route.ts), [`src/app/api/books/taxonomies/route.ts`](../src/app/api/books/taxonomies/route.ts), [`src/app/api/books/translations/route.ts`](../src/app/api/books/translations/route.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/rate-limiter.test.ts`](../src/lib/rate-limiter.test.ts) (11 tests)

#### [`src/lib/reader-annotator.ts`](../src/lib/reader-annotator.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Canonical text span matching (`findAllCanonicalTextSpans`), canonical speech-sentence matching & slice splitting (`resolveHighlightedSentenceSpan`, `splitSliceWithSpeechRange`), reflow page lookup (`resolveReflowedChapterPage`), Spoiler Shield visibility predicates (`resolveSpoilerShieldBoundary`, `isFellowAnnotationVisibleUnderShield`), dual-band self+fellow overlap interval slicing, word/sentence/paragraph selection boundary helpers, and highlight reconciliation utilities.
- **Behavioral Invariants (`@invariant`)**:
  - Execute an `O(N)` exact `indexOf` fast path first before falling back to `buildCanonicalIndexMap` (`--` <-> `—`, `_italic_`, whitespace, curly <-> straight quote equivalence) so saved annotations, bookmarks, and spoken sentence spans remain resilient across typography updates.
  - Slice overlapping personal and fellow marginalia into non-overlapping `AnnotationSpan` segments while filtering PII (`isFellowAnnotation`) cleanly, honoring `priorityAnnotationId` precedence during live crop previews, and keeping adjusted selections word-aligned and clamped cleanly within `[MIN_ADJUSTED_SELECTION_LENGTH, MAX_ADJUSTED_SELECTION_LENGTH]`.
- **Design Rationale (`@rationale`)**:
  - Character-index-mapped canonical search and pure boundary-snapping helpers prevent annotation orphaning across reflow changes and keep interactive highlight resizing and Read Aloud spans deterministic and zero-DOM.
- **Governing Decisions (`@adr`)**: [ADR-018](decisions/adr-001-035.md), [ADR-019](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 17 runtime, 1 type-only ([`src/components/presentation/NotebookQuoteCard.tsx`](../src/components/presentation/NotebookQuoteCard.tsx), [`src/components/presentation/NotebookView.tsx`](../src/components/presentation/NotebookView.tsx), [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../src/components/reader/EpubContentRenderer.tsx), [`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reader-annotator.test.ts`](../src/lib/reader-annotator.test.ts) (33 tests)

#### [`src/lib/reader-bookmark-geometry.ts`](../src/lib/reader-bookmark-geometry.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: DOM `Range` row-geometry engine measuring per-line bookmark placement (`extractRowTextFromElement`), duplicate-line reflow resolution (`resolveTextRowSpanInElement`), visible scroll-viewport source offset resolution (`resolveFirstVisibleSourceOffset`), and interactive highlight crop handle hit-testing (`resolveTextOffsetFromClientPoint`, `measureSelectionEndpointRects`).
- **Behavioral Invariants (`@invariant`)**:
  - Exclude injected `[data-testid="fellow-highlight-badge"]` DOM superscripts and `[data-epub-nonprose="true"]` SVG/MathML/image subtrees inside `collectContentTextSegments` (`TreeWalker`) so character offsets stay aligned with pure canonical page text (`buildSourceToDomOffsetMap`).
  - Binary-search rendered character bounding rectangles (`measureCharRect`), resolve vertical row-snapped drag points via visual line grouping (`DEFAULT_ROW_Y_TOLERANCE_PX`), resolve top-visible scroll offsets with a proportional layoutless fallback (`resolveFirstVisibleSourceOffset`), and disambiguate duplicate phrases on the same page by shortest row distance to `fallbackRow` with relative ratio tiebreaking.
- **Design Rationale (`@rationale`)**:
  - Separating pure DOM `Range` geometry from React components allows reflow-resilient multi-row bookmark snapping, scroll-aware Read Aloud anchors, and row-snapping crop handles to remain fast and deterministically unit-tested.
- **Governing Decisions (`@adr`)**: [ADR-018](decisions/adr-001-035.md), [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx), [`src/hooks/reader/useHighlightAdjustSession.ts`](../src/hooks/reader/useHighlightAdjustSession.ts), [`src/hooks/reader/useReaderExitBookmark.ts`](../src/hooks/reader/useReaderExitBookmark.ts), [`src/hooks/reader/useRowBookmarkController.ts`](../src/hooks/reader/useRowBookmarkController.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reader-bookmark-geometry.test.ts`](../src/lib/reader-bookmark-geometry.test.ts) (10 tests)

#### [`src/lib/reader-cloud-sync.ts`](../src/lib/reader-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Complete Supabase `reading_progress` synchronization, coalescing (`readerSyncController` via `createUserSyncController`), debounce scheduler (`scheduleDebouncedPositionSync`), write-only pre-sign-out batch flush (`executeFlushPendingPositions`), cloud clearing (`executeClearCloudReadingPosition`, `executeClearAllCloudVolumes`), fractional row-bookmark decoding, synthetic Page-1 ghost detection (`isGhostReadingPosition`, `isGhostCloudRow`), stored-resume (`hasMeaningfulReadingPosition`) vs. session-engagement (`isEngagedReadingPosition`) thresholds, cycle-free local pool lookup (`registerLocalBookPoolResolver`, `resolveLocalCachedBook`), and lifespan-preserving reconciliation for `public.reading_progress`.
- **Behavioral Invariants (`@invariant`)**:
  - Encode row bookmark offsets fractionally on `scroll_offset` (`page + row / 1000`) alongside reflow-anchored `bookmark_text`, coerce malformed numeric fields safely via `toFiniteNumber`, identify and purge empty Page-1 ghost rows cleanly via `isGhostReadingPosition` / `isGhostCloudRow` (preserving non-null `bookmark_text` rows via `.is('bookmark_text', null)`), cancel pending `progressDebounceTimers` when a newer cloud bookmark is adopted (`clearPositionDebounceTimer`, `clearAllPositionDebounceTimers`), debounce routine position writes by `POSITION_SYNC_DEBOUNCE_MS` (`12_000ms`), select explicit slim `reading_progress` columns (no `select('*')`), clear uploaded IDs cleanly via `clearUploadedDirtyPositions`, record `deletedPositionBookIds` tombstones when `executeClearAllCloudVolumes` fails or runs offline, and flush pending dirty/debounced coordinates in one batch (`upsertReadingProgressBatch`) inside `executeFlushPendingPositions` without emitting writes when clean or offline.
  - Reject placeholder titles/authors (`hasAuthenticPositionTitle`, `hasAuthenticPositionAuthors`), coalesce reads via `readerSyncController` (`invalidateReaderSyncCooldown`), verify active cloud sessions ahead of mutations, reuse authentic local bookshelf/favorite/recent or `FEATURED_HERO_BOOKS` metadata in memory (`resolveLocalCachedBook`) before hydrating lean `public.reading_progress` rows from `public.books` (`fetchCatalogBooksByIds`), and keep embedded contributor lifespans (`hasEmbeddedLifespans`) during cloud merges (`extractVerifiedAuthors`).
- **Design Rationale (`@rationale`)**:
  - Extracting batched cloud sync, debounce timers, and zero-cycle metadata hydration into `reader-cloud-sync.ts` protects reading coordinates across reloads and clean logouts while preventing `HTTP 451` lifespan regressions and redundant metadata writes.
- **Governing Decisions (`@adr`)**: [ADR-014](decisions/adr-001-035.md), [ADR-068](decisions/adr-066-079.md), [ADR-070](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 1 type-only ([`src/hooks/reader/useContinueReadingLedger.ts`](../src/hooks/reader/useContinueReadingLedger.ts), [`src/hooks/reader/useReaderBookIdentity.ts`](../src/hooks/reader/useReaderBookIdentity.ts), [`src/hooks/reader/useReaderHabitTelemetry.ts`](../src/hooks/reader/useReaderHabitTelemetry.ts), [`src/hooks/reader/useReaderSession.ts`](../src/hooks/reader/useReaderSession.ts), [`src/hooks/reader/useReaderExitBookmark.ts`](../src/hooks/reader/useReaderExitBookmark.ts) *(type)*, …)
- **Cross-Boundary Coupling**: DB Tables: `public.reading_progress`
- **Test Contract**: [`src/lib/reader-cloud-sync.test.ts`](../src/lib/reader-cloud-sync.test.ts) (5 tests)

#### [`src/lib/reading-analytics.ts`](../src/lib/reading-analytics.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure domain calculators for consecutive streaks (`calculateStreak`), duration formatting (`formatReadingDuration`), deduplicated completed counts (`calculateCompletedBooksCount`), and public sanctuary habit telemetry (`resolvePublicReadingHabits`).
- **Behavioral Invariants (`@invariant`)**:
  - Validate strictly `YYYY-MM-DD` local dates via `formatLocalDate`, honor yesterday's grace period before zeroing `currentStreak` while keeping `longestStreak >= currentStreak`, deduplicate finished + `>= 100%` progress IDs in `calculateCompletedBooksCount`, and never fabricate unconfigured goals (`annual_goal` <= 0) inside `resolvePublicReadingHabits`.
- **Design Rationale (`@rationale`)**:
  - Keeping streak math, completion deduplication, and public stats projection pure and timezone-local prevents UTC midnight off-by-one streak breaks and client/SSR sanctuary stat discrepancies.
- **Governing Decisions (`@adr`)**: [ADR-013](decisions/adr-001-035.md), [ADR-033](decisions/adr-001-035.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 6 runtime, 1 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/hooks/usePublicScholarProfile.ts`](../src/hooks/usePublicScholarProfile.ts), [`src/lib/public-profile-queries.ts`](../src/lib/public-profile-queries.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reading-analytics.test.ts`](../src/lib/reading-analytics.test.ts) (25 tests)

#### [`src/lib/reading-card-export.ts`](../src/lib/reading-card-export.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client-side `1200x630` HTML5 Canvas reading card exporter, book-bound FNV-1a `?s=` share token codec (`encodeReadingCardShareToken`, `decodeReadingCardShareToken`, `buildReadingCardShareUrl`), and literary share copy builder.
- **Behavioral Invariants (`@invariant`)**:
  - Bind every `?s=` share token signature (`computeShareTokenSignature`) to the target `bookId` via `computeSaltedShareSignature` and enforce canonical unpadded Base64URL syntax without whitespace, quantized 5% `progress` buckets, and `1.1` section bounds when `incCode === '1'` during `decodeReadingCardShareToken`, render Canvas bookplates using neutral `ARCHIVE #<bookId>` badges (avoiding unlinked Project Gutenberg trademark stamps on standalone quote PNGs per `1.E.5`) and `SITE_CONFIG.SITE_HOST` in the footer, and emit canonical relative/origin-validated URLs via `buildReadingCardShareUrl`.
- **Design Rationale (`@rationale`)**:
  - Signing visual-only `?s=` reading card tokens to `bookId` prevents arbitrary OpenGraph spoofing across volumes while keeping share previews 100% stateless and cacheable.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../src/app/(app)/read/[id]/layout.tsx>), [`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts), [`src/app/og/books/[file]/route.ts`](../src/app/og/books/[file]/route.ts), [`src/components/reader/ReaderShareModal.tsx`](../src/components/reader/ReaderShareModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reading-card-export.test.ts`](../src/lib/reading-card-export.test.ts) (10 tests)

#### [`src/lib/redirect-sanitizer.ts`](../src/lib/redirect-sanitizer.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Open-redirect validator, canonical auth/share origin resolver, recovery/deletion callback classifiers, recovery query scrubber, and `/read/<id>` book share URL builder.
- **Behavioral Invariants (`@invariant`)**:
  - Force relative redirects through `sanitizeRedirectPath` (single leading `/`, rejecting control chars `[\u0000-\u001f\u007f]`, backslashes `\`, protocol-relative `//`, and WHATWG URL origin escapes), detect `recovery` / `confirm-deletion` routes cleanly via `isRecoveryRedirectPath` / `isConfirmDeletionRedirectPath`, and strip `recovery` params after consumption.
  - Normalize ephemeral Vercel preview hosts (`bookarium-*.vercel.app`) to canonical `SITE_CONFIG.SITE_URL` inside `resolveCanonicalAuthOrigin` / `resolveCanonicalShareOrigin` while allowing `localhost` / `127.0.0.1` only outside Vercel when running in non-production environments or with an unconfigured/local site URL.
- **Design Rationale (`@rationale`)**:
  - Prevents Open Redirect (`CWE-601`) including WHATWG tab/CR/LF stripping (`/%09/evil.com`) and stops Vercel Deployment Protection URLs from leaking into OAuth confirmation emails or public OpenGraph share links.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-035](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/app/(app)/auth/verify/page.tsx`](<../src/app/(app)/auth/verify/page.tsx>), [`src/app/(public)/collections/[slug]/page/[page]/page.tsx`](<../src/app/(public)/collections/[slug]/page/[page]/page.tsx>), [`src/app/(public)/genres/[slug]/page/[page]/page.tsx`](<../src/app/(public)/genres/[slug]/page/[page]/page.tsx>), [`src/app/(public)/popular/page/[page]/page.tsx`](<../src/app/(public)/popular/page/[page]/page.tsx>), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SITE_URL`, `NODE_ENV`
- **Test Contract**: [`src/lib/redirect-sanitizer.test.ts`](../src/lib/redirect-sanitizer.test.ts) (15 tests)

#### [`src/lib/safe-storage.ts`](../src/lib/safe-storage.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: SSR-safe, quota-resilient Zustand `StateStorage` wrapper (`safeLocalStorage`) around `window.localStorage`, plus client cookie HTTPS attribute helper (`resolveClientCookieSecureAttribute`).
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit to `null`/no-op whenever `typeof window === 'undefined'` and catch all `QuotaExceededError` / `SecurityError` browser exceptions cleanly without rethrowing; emit `; Secure` only on active `https:` browser origins so local HTTP development keeps functional cookies working.
- **Design Rationale (`@rationale`)**:
  - Node 22+ / Node 24 LTS emits warnings or `TypeError`s on bare `localStorage` access during SSR, while private browsing modes can throw synchronously on `getItem`/`setItem`.
- **Governing Decisions (`@adr`)**: [ADR-003](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/stores/useAccoladesStore.ts`](../src/stores/useAccoladesStore.ts), [`src/stores/useAnnotationStore.ts`](../src/stores/useAnnotationStore.ts), [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts), [`src/stores/useBookshelfStore.ts`](../src/stores/useBookshelfStore.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/safe-storage.test.ts`](../src/lib/safe-storage.test.ts) (9 tests)

#### [`src/lib/scroll-utils.ts`](../src/lib/scroll-utils.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Viewport-aware smooth scrolling (`smartScrollToContent`), grab/wheel horizontal scrolling (`attachHorizontalDragAndWheelScroll`), window drag listener lifecycle (`attachWindowDragListeners`), facade re-exports for reduced-motion scroll helpers and touch/pointer tab scrubbing (`tab-scrubber.ts`), and zero-drift `runPreservingScrollPosition`.
- **Behavioral Invariants (`@invariant`)**:
  - Guard all DOM APIs cleanly against SSR (`typeof window === 'undefined'`), downgrade `'smooth'` scrolling via `resolveAccessibleScrollBehavior` under `prefers-reduced-motion: reduce`, suppress trailing synthetic clicks after horizontal drag gestures via `hasDragged` inside `handleClickCapture` (while delegating touch/pointer tab scrubbing to `tab-scrubber.ts`), and restore pre-mutation vertical scroll synchronously and on `requestAnimationFrame` inside `runPreservingScrollPosition`.
- **Design Rationale (`@rationale`)**:
  - Standard `scrollIntoView` overshoots collection headers while dynamic card re-sorts trigger browser scroll jumps; preserving exact viewport coordinates keeps browsing and tab scrubbing jitter-free.
- **Governing Decisions (`@adr`)**: [ADR-079](decisions/adr-066-079.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 19 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/accolades/ExLibrisBookplate.tsx`](../src/components/accolades/ExLibrisBookplate.tsx), [`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx), [`src/components/compendium/CompendiumBottomDock.tsx`](../src/components/compendium/CompendiumBottomDock.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/scroll-utils.test.ts`](../src/lib/scroll-utils.test.ts) (19 tests)

#### [`src/lib/seo-hubs.ts`](../src/lib/seo-hubs.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server SEO discovery registry projecting `GENRE_FACETS` (`32` genres), `CATALOG_LANGUAGES` (`20` languages), `ERA_HUBS` (`6` historical eras), `POPULAR_HUB`, and verified `AuthorHubMatch` helpers into canonical URL slugs, page metadata templates, Footer collection anchors, primary book genre resolution, and BCP-47 OpenGraph locale mappings.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero network, database, or server-only imports so both client components (`Footer`, reader attribution) and Server Components (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/read/[id]`) share deterministic `slug`/`code` allowlists and bounded `MAX_HUB_PAGE` pagination; normalize unknown hub parameters safely to `null`.
- **Design Rationale (`@rationale`)**:
  - Centralizing indexable genre, reading-list, author, era, popular, and language hub definitions guarantees `sitemap.xml`, `robots.txt`, `BreadcrumbList` structured data, Footer links, and App Router pages stay 100% synchronized with `catalog-filters.ts` without cache-key or URL drift.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: 24 runtime, 0 type-only ([`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(public)/authors/[slug]/page.tsx`](<../src/app/(public)/authors/[slug]/page.tsx>), [`src/app/(public)/authors/page.tsx`](<../src/app/(public)/authors/page.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/seo-hubs.test.ts`](../src/lib/seo-hubs.test.ts) (5 tests)

#### [`src/lib/server-data-cache.ts`](../src/lib/server-data-cache.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reusable Next.js App Router `unstable_cache` helper providing cross-isolate server Data Caching with safe fallback when executing outside Next.js request/cache runtimes.
- **Behavioral Invariants (`@invariant`)**:
  - Never catch or suppress upstream data/network errors thrown inside the cached callback so transient DB or R2 outages are never cached cleanly across revalidation windows; only fall back to direct execution when Next.js `incrementalCache` runtime store is absent.
- **Design Rationale (`@rationale`)**:
  - Centralizing `unstable_cache` fallback handling prevents stale outage caching and avoids duplicating runtime guards across `/read/[id]` metadata lookups and dynamic `sitemap.xml` queries.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/sitemap.ts`](../src/app/sitemap.ts), [`src/lib/catalog/seo-hub-data.ts`](../src/lib/catalog/seo-hub-data.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/server-data-cache.test.ts`](../src/lib/server-data-cache.test.ts) (2 tests)

#### [`src/lib/server-rsc-nav.ts`](../src/lib/server-rsc-nav.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-only App Router navigation header inspector isolating `next/headers` checks from client component bundles.
- **Behavioral Invariants (`@invariant`)**:
  - Read Next.js internal flight/prefetch headers (`rsc`, `next-router-state-tree`, `next-router-prefetch`, `accept`) defensively inside `try/catch`, returning `false` outside active request scopes and never importing client-side modules.
- **Design Rationale (`@rationale`)**:
  - Keeping `next/headers` inside a dedicated server leaf lets layout utilities detect RSC transitions cleanly without failing `Pass 0.5` transitive client-to-server AST isolation checks.
- **Governing Decisions (`@adr`)**: [ADR-035](decisions/adr-001-035.md), [ADR-042](decisions/adr-036-065.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/compendium/page.tsx`](<../src/app/(app)/compendium/page.tsx>), [`src/app/(app)/page.tsx`](<../src/app/(app)/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/layout.tsx`](<../src/app/(app)/u/[username]/layout.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/server-rsc-nav.test.ts`](../src/lib/server-rsc-nav.test.ts) (2 tests)

#### [`src/lib/session-device-parser.ts`](../src/lib/session-device-parser.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: User-Agent browser/OS/device classifier and session payload normalizer supporting `get_active_sessions` device security cards.
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate ordered browser signatures (`Edge` / `Opera` / `Chrome` / `Safari` precedence) safely without throwing on malformed or null `User-Agent` strings, falling back cleanly to `'Browser session'` / `'unknown'`.
- **Design Rationale (`@rationale`)**:
  - Parsing UA strings purely from `userAgent` tokens lets `/account` display recognizable active-device rows without storing invasive fingerprinting metadata.
- **Governing Decisions (`@adr`)**: [ADR-072](decisions/adr-066-079.md)
- **AST Blast Radius**: 1 runtime, 5 type-only ([`src/components/account/AccountActiveSessionsCard.tsx`](../src/components/account/AccountActiveSessionsCard.tsx), [`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx) *(type)*, [`src/hooks/useAccountSecurityActions.ts`](../src/hooks/useAccountSecurityActions.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/session-device-parser.test.ts`](../src/lib/session-device-parser.test.ts) (6 tests)

#### [`src/lib/share-card-primitives.ts`](../src/lib/share-card-primitives.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Shared 1200x630 HTML5 canvas bookplate primitives, Light/Sepia/Dark archival color palettes, privacy-preserving Web Intent builders, and handle/book-salted Base64URL FNV-1a token codecs.
- **Behavioral Invariants (`@invariant`)**:
  - Constrain all client and server canvas geometry to `CARD_DIMENSIONS` (`1200x630`), validate Base64URL token envelopes strictly against `^[A-Za-z0-9_-]{8,64}$`, and bind FNV-1a integrity signatures to an explicit caller namespace (`computeSaltedShareSignature`).
- **Design Rationale (`@rationale`)**:
  - Centralizing palette definitions, word wrapping, archival border ornaments, Web Intent URL formatting, and Base64URL codecs prevents UI or cryptographic drift between book Reading Cards and Scholar Sanctuary Profile Cards.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 27 runtime, 0 type-only ([`src/app/(app)/compendium/layout.tsx`](<../src/app/(app)/compendium/layout.tsx>), [`src/app/(app)/copyright/layout.tsx`](<../src/app/(app)/copyright/layout.tsx>), [`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>), [`src/app/(app)/privacy/layout.tsx`](<../src/app/(app)/privacy/layout.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/share-card-primitives.test.ts`](../src/lib/share-card-primitives.test.ts) (5 tests)

#### [`src/lib/smart-search.ts`](../src/lib/smart-search.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Order-independent multi-token fuzzy search (`normalizeSearchText`, `extractSearchTokens`, `matchesSmartSearch`, `filterBooksSmart`) paired with exact `#ID` volume query parsing (`parseBookIdSearchQuery`, `resolvePureBookIdSet`).
- **Behavioral Invariants (`@invariant`)**:
  - Treat only `#`-prefixed positive integer tokens capped at `MAX_ID_SEARCH_BATCH` as pure `#ID` queries in `parseBookIdSearchQuery` so unprefixed years (e.g. `"1984"`), mixed keyword queries, and invalid tokens fall back to normalized multi-token text matching without partial-ID substring collisions.
- **Design Rationale (`@rationale`)**:
  - Sharing one client/URL `#ID` parser and NFD-normalized AND-matcher across Catalog API query promotion, Offline Catalog fallback, Bookshelf, Favorites, Bookmarks, Notebook, and Profile bio highlight pickers prevents divergent search semantics or numeric-title regressions.
- **Governing Decisions (`@adr`)**: [ADR-008](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/hooks/reader/useContinueReadingLedger.ts`](../src/hooks/reader/useContinueReadingLedger.ts), [`src/hooks/useCatalogFilters.ts`](../src/hooks/useCatalogFilters.ts), [`src/hooks/useOfflineCatalogFallback.ts`](../src/hooks/useOfflineCatalogFallback.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/smart-search.test.ts`](../src/lib/smart-search.test.ts) (24 tests)

#### [`src/lib/speech-utils.ts`](../src/lib/speech-utils.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure Web Speech API voice ranking (`getVoiceQualityScore`, `sortVoicesByQuality`, `resolveBestVoice`), sentence-span segmentation (`segmentTextIntoSentenceSpans`), and bookmark/scroll-aware Read Aloud start resolution (`resolveSpeechStartSentenceIndex`).
- **Behavioral Invariants (`@invariant`)**:
  - Never mutate the caller's `voices` array; prioritize voices passing language compatibility before engine quality tiers and honor `preferredVoiceURI` across compatible/sorted pools.
  - Segment raw prose into trimmed non-empty `SpeechSentenceSpan` records preserving canonical text + raw `{ start, end }` bounds, and resolve start indices deterministically in strict priority order (active silk bookmark -> scroll viewport offset -> page start `0`).
- **Design Rationale (`@rationale`)**:
  - Deterministic voice scoring, raw offset preservation, and pure start-index resolution prevent robotic default narrators and keep Read Aloud anchored to bookmarks or visible lines without DOM coupling.
- **Governing Decisions (`@adr`)**: [ADR-018](decisions/adr-001-035.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/account/AccountNarrationSubPanel.tsx`](../src/components/account/AccountNarrationSubPanel.tsx), [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/SpeechVoiceAndSpeedControls.tsx`](../src/components/reader/SpeechVoiceAndSpeedControls.tsx), [`src/hooks/reader/useReaderSpeech.ts`](../src/hooks/reader/useReaderSpeech.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/speech-utils.test.ts`](../src/lib/speech-utils.test.ts) (10 tests)

#### [`src/lib/supabase/client.ts`](../src/lib/supabase/client.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Browser Supabase SSR client factory plus shared Supabase config/cookie predicates and URL/User-Agent sanitization helpers consumed across browser, server, and Edge middleware Supabase clients.
- **Behavioral Invariants (`@invariant`)**:
  - Strip trailing `/rest/v*` suffixes and trailing slashes inside `sanitizeSupabaseUrl`, falling back to `https://placeholder.supabase.co` and `'placeholder-anon-key'` when env vars are unset so zero-API-key builds succeed.
  - Strip non-printable ASCII (`[^\x20-\x7e]`) and cap `sanitizeForwardedUserAgent` at `512` characters before forwarding client User-Agent headers in server-side Supabase Auth requests, and configure protocol-aware `cookieOptions.secure` on `createBrowserClient`.
- **Design Rationale (`@rationale`)**:
  - Header injection sanitization prevents malformed Auth session telemetry, while keyless placeholders maintain strict local offline parity without mandatory `.env` setup.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md)
- **AST Blast Radius**: 27 runtime, 1 type-only ([`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/books/content/metadata-cache.ts`](../src/app/api/books/content/metadata-cache.ts), [`src/lib/catalog/book-hydrator.ts`](../src/lib/catalog/book-hydrator.ts) *(type)*, …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NODE_ENV`
- **Test Contract**: [`src/lib/supabase/client.test.ts`](../src/lib/supabase/client.test.ts) (5 tests)

#### [`src/lib/supabase/middleware.ts`](../src/lib/supabase/middleware.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Edge Proxy session refresh helper (`updateSession`) synchronizing Supabase Auth cookies across SSR navigations without triggering redundant hourly `CLIENT_IP_SYNC` refreshes.
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit immediately when Supabase env vars or `SUPABASE_AUTH_COOKIE_PATTERN` cookies are absent, and ignore `setAll` calls containing solely empty cookie values (`Max-Age=0` deletion protection) so raced server refreshes never wipe active sessions.
  - Propagate rotated auth cookies with protocol-aware `secure` flags (`isHttpsRequest(request)`) without stamping `CLIENT_IP_SYNC` (which is reserved strictly for initial sign-in exchanges in `/auth/callback`), and swallow transient `supabase.auth.getUser()` network errors without blocking navigation.
- **Design Rationale (`@rationale`)**:
  - Concurrent SSR requests can race single-use Supabase refresh tokens; refusing empty cookie deletions preserves valid browser sessions while allowing explicit client sign-out to clear credentials deterministically.
- **Governing Decisions (`@adr`)**: [ADR-035](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/proxy.ts`](../src/proxy.ts))
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`
- **Test Contract**: [`src/lib/supabase/middleware.test.ts`](../src/lib/supabase/middleware.test.ts) (5 tests)

#### [`src/lib/supabase/server.ts`](../src/lib/supabase/server.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Request-scoped Next.js Server Component & Route Handler Supabase SSR client factory.
- **Behavioral Invariants (`@invariant`)**:
  - Bind per-request `cookies()` getters/setters while enforcing protocol-aware `secure` cookie flags, catching `cookieStore.set` read-only throws inside Server Components, and forwarding only sanitized User-Agent headers (`sanitizeForwardedUserAgent`).
- **Design Rationale (`@rationale`)**:
  - Allows Server Components and `/auth/callback` route handlers to read authenticated Supabase sessions cleanly while preserving accurate multi-device session logs without crashing RSC renders.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-042](decisions/adr-036-065.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/auth/callback/route.ts`](../src/app/auth/callback/route.ts))
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NODE_ENV`
- **Test Contract**: [`src/lib/supabase/server.test.ts`](../src/lib/supabase/server.test.ts) (4 tests)

#### [`src/lib/sync-primitives.ts`](../src/lib/sync-primitives.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared per-user cloud-sync coalescing (`coalesceInFlightByUser`), passive cooldown + dirty-rerun controller (`createUserSyncController`), and cross-account-safe outbox flush engine (`flushTypedOutbox`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve identical Promise identity (`p1 === p2`) across overlapping per-user calls via `coalesceInFlightByUser`, bound trailing reruns via `MAX_DIRTY_RERUNS` when mutations arrive mid-flight (`dirtyUsers`) while notifying `onDirtyCapped` / invalidating passive cooldown whenever the cap interrupts pending work, bypass passive `minSyncIntervalMs` whenever pending local work exists, evict permanently failing SQLSTATE `22*`/`23*` poison-pill entries cleanly alongside cross-account outbox entries (`payload.user_id !== userId`) inside `flushTypedOutbox`, and retain transient/network failures for retry.
- **Design Rationale (`@rationale`)**:
  - Consolidating the 7 identical store sync cooldown/in-flight controllers and 2 outbox flushers eliminates duplicated state machines, closes cross-account/concurrency gaps in `useAnnotationStore.flushOutbox`, and decouples sibling stores from importing `useAuthStore.ts` purely for coalescing primitives.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/lib/annotation-cloud-sync.ts`](../src/lib/annotation-cloud-sync.ts), [`src/lib/auth-profile-sync.ts`](../src/lib/auth-profile-sync.ts), [`src/lib/bookshelf-outbox.ts`](../src/lib/bookshelf-outbox.ts), [`src/lib/fellowship-cloud-sync.ts`](../src/lib/fellowship-cloud-sync.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/sync-primitives.test.ts`](../src/lib/sync-primitives.test.ts) (7 tests)

#### [`src/lib/sync-utils.ts`](../src/lib/sync-utils.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Cross-store Supabase cloud synchronization coordinator (`syncAllStoresWithCloud`), pre-sign-out write flush coordinator (`flushAllPendingWritesBeforeSignOut`), and session-validity re-export hub.
- **Behavioral Invariants (`@invariant`)**:
  - Reject empty `userId` and coalesce overlapping pull/reconcile calls per `userId` via `coalesceInFlightByUser` so concurrent mount/focus events share one Promise identity (`p1 === p2`), and execute `flushAllPendingWritesBeforeSignOut(userId)` across all 7 synced stores (`useBookshelfStore.flushOutbox`, `useAnnotationStore.flushOutbox`, `useReaderStore.flushPendingPositions`, `useHabitsStore.flushPendingSync`, `useFellowshipStore.flushPendingSymposiumProgress`, `useAccoladesStore.flushPendingPinUpdates`, and `flushPendingPreferencesCloudSync` -> `useAuthStore.flushPendingProfileUpdates`) under `Promise.allSettled` while short-circuiting cleanly when clean or offline.
  - Verify an active authenticated cookie/session via `verifyActiveCloudSession` after awaiting `waitForActiveLocalStoreCleanup()` before dispatching PostgREST queries across the 7 syncable stores, gating post-settlement `fetchAllFellowAnnotations` on `hasReadableSymposiums` (`skipFellowAnnotations: true` during the parallel wave), and forwarding optional `PASSIVE_SYNC_COOLDOWN_MS` (`authMinSyncIntervalMs` / `minSyncIntervalMs`) cleanly when supplied.
- **Design Rationale (`@rationale`)**:
  - Without pre-sync token verification, stale tabs whose `sb-*-auth-token` cookies were cleared emit bursts of PostgreSQL `42501` RLS write violations and overwrite state with false empty `SELECT` arrays, while flushing debounced/queued writes strictly before voluntary `signOut()` prevents cross-device data loss without slowing clean logouts.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-035](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/providers.tsx`](../src/app/providers.tsx), [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/sync-utils.test.ts`](../src/lib/sync-utils.test.ts) (7 tests)

**Exported & Symbol-Level Contracts:**

| Symbol | Signature | Scope / Invariants / Rationale |
| :--- | :--- | :--- |
| `syncAllStoresWithCloud` | `(userId, options)` | **Scope**: Fans out unified 7-store cloud synchronization for a verified `userId`. **Invariants**: Must execute `waitForActiveLocalStoreCleanup()` and `verifyActiveCloudSession` inside the coalesced per-user flight before calling `syncWithCloud` / `fetchFellowshipData`. |

#### [`src/lib/tab-scrubber.ts`](../src/lib/tab-scrubber.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-dependency reduced-motion scroll helpers (`prefersReducedMotion`, `resolveAccessibleScrollBehavior`), pure touch-swipe and pointer-drag tab bar scrubber (`resolveScrubbedTabId`, `createTabScrubberHandlers`), and distance-graded responsive accordion tab sizing utilities (`getAccordionTabLabelClass`, `getAccordionTabFlexClass`) backing `EditorialUnderlineTabs` and re-exported by `src/lib/scroll-utils.ts`.
- **Behavioral Invariants (`@invariant`)**:
  - Guard all DOM and `matchMedia` APIs cleanly against SSR (`typeof window === 'undefined'`), resolve smooth scrolling to `'instant'` whenever `prefers-reduced-motion: reduce` matches (`resolveAccessibleScrollBehavior`), suppress trailing synthetic clicks after drag/scrub gestures (`onClickCapture`), preserve mobile (`< 640px`) 14px activation deadzone and 8px directional hysteresis without duplicate `document.body` overlays, and maintain backward-compatible facade exports in `scroll-utils.ts`.
- **Design Rationale (`@rationale`)**:
  - Extracting zero-dependency tab-scrubber physics lets `EditorialUnderlineTabs` drop general scroll helpers while retaining 1:1 API compatibility for existing facade consumers.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-081](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/ui/EditorialUnderlineTabs.tsx`](../src/components/ui/EditorialUnderlineTabs.tsx), [`src/lib/scroll-utils.ts`](../src/lib/scroll-utils.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/tab-scrubber.test.ts`](../src/lib/tab-scrubber.test.ts) (13 tests)

#### [`src/lib/utils.ts`](../src/lib/utils.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Core presentation, R2 asset URL derivation, protocol sanitization, raster image magic-byte inspection, author/LCSH normalization, and Tailwind class-merge utilities.
- **Behavioral Invariants (`@invariant`)**:
  - Map missing and legacy Project Gutenberg cover hosts (`GUTENBERG_COVER_HOSTS`) to same-origin R2 endpoints (`buildR2CoverUrl`, `buildR2TextUrl`, `buildR2BookFormats`, `resolveBookCoverUrl`) for positive integer book IDs, restrict `resolveBookCoverUrl` to safe same-origin paths, `https:` URLs, `blob:` URLs, and raster base64 `data:` images (upgrading/falling back SVG/HTML/cleartext/script URIs to R2 defaults), and fall back safely to R2 defaults inside `extractBookFormats`.
  - Detect authentic raster images (`JPEG`, `PNG`, `GIF`, `WebP`) via `detectRasterImageMimeType` and `isValidRasterImageBlob`; enforce strict protocol allowlisting inside `sanitizeBookFormatUrl` (permitting only `https:`, optional `blob:`, and same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` or `/covers/<id>.jpg` paths when `allowInternalContentPath` is set) while rejecting `javascript:`, `data:`, `vbscript:`, `//`, and unencrypted `http:` URLs; preserve lineage suffixes cleanly in `formatAuthorName`.
- **Design Rationale (`@rationale`)**:
  - Eliminating runtime Gutenberg cover URLs, unverified non-raster cover payloads, and unsafe data/script URIs at the normalization boundary prevents browser mirror hotlinking, SVG/HTML content spoofing, and mixed-content/XSS URI injection across cards, shelves, bookmarks, and reader adapters.
- **Governing Decisions (`@adr`)**: [ADR-070](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 64 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/asset-renders.ts`](../src/app/api/books/content/asset-renders.ts), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/auth/TurnstileChallengePanel.tsx`](../src/components/auth/TurnstileChallengePanel.tsx), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`, `/covers/[file]`
- **Test Contract**: [`src/lib/utils.test.ts`](../src/lib/utils.test.ts) (32 tests)


### Layer: State Stores (Zustand) (10 Contracted)

#### [`src/stores/useAccoladesStore.ts`](../src/stores/useAccoladesStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Literary accolades unlock ledger, pending celebration queue, personal Ex-Libris showcase pinning (`MAX_PINNED_ACCOLADES = 3`), offline pin outbox sync, and write-only pre-sign-out flushing (`flushPendingPinUpdates`).
- **Behavioral Invariants (`@invariant`)**:
  - Cap showcased bookplates strictly at `MAX_PINNED_ACCOLADES` (`3`), attach non-blocking error handlers to background `evaluateAndUnlock` upserts, select explicit slim `user_accolades` columns (`accolade_id, unlocked_at, is_pinned` — omitting unused `id` and `metadata JSONB`), gate `accoladesSyncController.markSynced()` strictly on zero-error cloud upserts while preserving pending offline pin mutations (`pendingPinUpdates`) until flush succeeds (`flushPendingPinUpdates(userId)`), and coalesce sync via `accoladesSyncController` (`createUserSyncController`).
  - Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown via `accoladesSyncController` on explicit unlocks/pins (`invalidateAccoladesSyncCooldown`).
- **Design Rationale (`@rationale`)**:
  - Coalescing sync flights via `accoladesSyncController` and flushing `pendingPinUpdates` before sign-out prevents celebration loops or un-pinned showcase regressions when switching devices after offline milestones.
- **Governing Decisions (`@adr`)**: [ADR-027](decisions/adr-001-035.md), [ADR-030](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/hooks/usePublicScholarProfile.ts`](../src/hooks/usePublicScholarProfile.ts), [`src/lib/sync-utils.ts`](../src/lib/sync-utils.ts), …)
- **Cross-Boundary Coupling**: DB Tables: `public.user_accolades` · Storage/Cookies: `bookarium-accolades-storage`
- **Test Contract**: [`src/stores/useAccoladesStore.test.ts`](../src/stores/useAccoladesStore.test.ts) (13 tests)

#### [`src/stores/useAnnotationStore.ts`](../src/stores/useAnnotationStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Personal Commonplace highlights/notes, Fellow Marginalia feed, chapter Spoiler Shield state, and delegated `user_annotations` outbox sync (`annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Prune flushed deletion `tombstones` after cloud delete confirmation while advancing `lastAnnotationSyncAt` so stale local tombstones never block restored annotations or resurrect remotely deleted highlights.
  - Enforce `MAX_ANNOTATION_TEXT_LENGTH` / `MAX_ANNOTATION_NOTE_LENGTH` bounds (plus `>= 2`-char trimmed selection minimum and no-op parity on `updateAnnotationSelection`), and delegate coalesced sync (`annotationSyncController` / `executeAnnotationCloudSync`), cross-account-safe outbox flushing (`annotationOutboxController` / `executeFlushAnnotationOutbox`), and `hasReadableSymposiums`-gated fellow marginalia fetches (`fellow-marginalia-sync.ts`) cleanly without circular dependencies.
- **Design Rationale (`@rationale`)**:
  - Separating persisted LWW `lastAnnotationSyncAt` anchors and delegating cloud/marginalia engines to dedicated modules prevents multi-device highlight divergence and redundant queries without bloating store code.
- **Governing Decisions (`@adr`)**: [ADR-019](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 14 runtime, 17 type-only ([`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/presentation/Navbar.tsx`](../src/components/presentation/Navbar.tsx), [`src/components/presentation/NotebookQuoteCard.tsx`](../src/components/presentation/NotebookQuoteCard.tsx) *(type)*, [`src/components/presentation/notebook/NotebookFilterStrip.tsx`](../src/components/presentation/notebook/NotebookFilterStrip.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: DB Tables: `public.user_annotations` · Storage/Cookies: `bookarium-annotations-storage`
- **Test Contract**: [`src/stores/useAnnotationStore.test.ts`](../src/stores/useAnnotationStore.test.ts) (41 tests)

#### [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authentication lifecycle, Cloudflare Turnstile & honeypot bot guards, delegated profile/credential actions (`auth-profile-sync.ts`, `auth-credentials-actions.ts`), best-effort pre-sign-out write flush (`flushAllPendingWritesBeforeSignOut`), active session verification, session revocation RPCs, fresh `amr` account-deletion re-auth, atomic fail-closed GDPR account deletion, minimized offline auth persistence, guest device wipe, and 4-layer Rule 9 parity.
- **Behavioral Invariants (`@invariant`)**:
  - Non-wipe `resetClientAuthState` teardown must clear all user collections (`customDefaults`, `speechVoiceURI`, `preferencesUpdatedAt`, plus `useThemeStore`/`useReaderStore` light baseline when `hadAuthenticatedUser` is true while leaving unauthenticated guest themes untouched) BEFORE setting `user: null` while preserving IndexedDB `offline_books` and anonymous root `'/'` HTML (non-`_rsc` / non-`RSC: 1`) inside `bookarium-app-shell-*` Cache Storage, resetting reader shell warmup (`resetReaderShellWarmup`), and pruning sensitive/dynamic HTML/RSC (`/account*`, `/u/*`, `_rsc`, `RSC: 1`) entries; voluntary `signOut()` invokes best-effort `flushAllPendingWritesBeforeSignOut(user.id)` prior to auth session termination, whereas `deleteAccount()` invokes atomic `supabase.rpc('delete_current_user')` first without flushing writes and fails closed on any server error before canceling pending cloud debounce timers (`cancelAllPendingCloudDebounceTimers`) and invoking `resetClientAuthState({ wipeDeviceStorage: true })` (shared directly with zero server calls by guest `clearGuestDeviceData`, and broadcast to sibling open tabs via `BroadcastChannel('bookarium-sessions-sync')` `'device-wipe'`), resetting auth session/profile state alongside all 8 user/preference Zustand stores (`useJurisdictionStore` preserved), all consumed-recovery markers (`clearConsumedRecoveryMarker(null)`), registered TanStack Query caches (`registerQueryClientClearer`), localStorage keys/quote caches, cookies, `bookarium-app-shell-*` Cache Storage (`clearServiceWorkerAppShellCaches`), and IndexedDB in lockstep (`Rule 9`).
  - Persist `STORAGE_KEYS.PENDING_STORE_CLEANUP` synchronously across teardowns so interrupted reloads finish cleanup in `initializeAuth()` without affecting offline signed-in sessions or guest users, scope `pendingProfileUpdates` to `{ userId, patch }` so account switches never flush another user's offline edits, sanitize persisted `bookarium-auth-profile` user payloads via `sanitizePersistedAuthUser` (`auth-payload-utils.ts`), and await module-scoped `waitForActiveLocalStoreCleanup()` / `prepareStoreForAuthenticatedUser()` barriers across interactive sign-in, sign-up, `onAuthStateChange`, and cloud sync transitions so rapid account switches never overwrite fresh sessions or overlap stores.
  - Delegate profile sync (`get_own_profile()`, `profileSyncController = createUserSyncController()`, write-only `flushPendingProfileUpdates`, `sanitizeProfileUpdatePayload`) via `createAuthProfileActions` and credential/OTP/session/reauthentication actions (`requestPasswordReauthentication()`, progressive `nonce` forwarding in `updatePassword()`, `request_account_deletion_challenge()`, `verifyDeletionSession()`, Turnstile forwarding, `try/catch` error normalization in `requestAccountDeletion`) via `createAuthCredentialsActions`, sequence `onAuthStateChange` store cleanups with monotonic `authTransitionSeq` guards alongside active module cleanup awaits so stale sign-outs never clobber rapid sign-ins, coordinate live session validity checks across open tabs via `BroadcastChannel('bookarium-sessions-sync')` `'session-verified'` timestamps (`SESSION_VALIDITY_CHECK_COOLDOWN_MS = 300_000`), and verify `verifyActiveCloudSession` strictly read-only/coalesced via `coalesceInFlight`.
- **Design Rationale (`@rationale`)**:
  - Ordering atomic `delete_current_user()` ahead of teardown eliminates partial-data wipes, pre-sign-out best-effort flushing preserves offline edits during clean logouts, minimizing `localStorage` payloads reduces PII exposure, and hydrating own preferences through `get_own_profile()` pairs with PostgreSQL column-level `profiles.preferences` locking.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 32 runtime, 2 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/providers.tsx`](../src/app/providers.tsx), [`src/components/account/AccountPublicProfileSection.tsx`](../src/components/account/AccountPublicProfileSection.tsx), [`src/lib/auth-credentials-actions.ts`](../src/lib/auth-credentials-actions.ts) *(type)*, [`src/lib/auth-profile-sync.ts`](../src/lib/auth-profile-sync.ts) *(type)*, …)
- **Cross-Boundary Coupling**: RPCs: `public.delete_current_user()`, `public.request_account_deletion_challenge()`, `public.revoke_user_session()` · API Calls: `/auth/callback` · Signals: emits `BroadcastChannel:bookarium-sessions-sync`, `CustomEvent:bookarium:auth-token-refreshed`; listens `BroadcastChannel:bookarium-sessions-sync` · Storage/Cookies: `bookarium-auth-hint`, `bookarium-auth-profile`, `bookarium-client-ip-sync`, `bookarium-extracted-passages-v1`, `bookarium-pending-store-cleanup`, `bookarium-quote-enriched-books-v1`, `bookarium_auto_heal_attempted` · Env Vars: `NODE_ENV`
- **Test Contract**: [`src/stores/useAuthStore.test.ts`](../src/stores/useAuthStore.test.ts) (63 tests)

#### [`src/stores/useBookshelfStore.ts`](../src/stores/useBookshelfStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Personal library state (saved volumes, queue, favorites, custom named shelves, ratings, statuses), tombstone tracking, and offline outbox orchestration.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve authentic contributor lifespans (`isPlaceholderAuthor`) and heal placeholder titles (`isPlaceholderTitle`, `"Volume #<id>"`) during `enrichSavedBooks` and `syncFavoriteBooks`, register the cycle-free in-memory lookup pool (`registerLocalBookPoolResolver`) for Reader cloud sync, sanitize persisted legacy Gutenberg covers to same-origin R2 routes locally (`sanitizeCatalogBookCover`), scrub retired bibliographic fields from persisted `outbox` and `cloudBookshelfItems` entries on rehydration (`sanitizeBookshelfOutboxAction`), and retain IndexedDB `offline_books` whenever a removed book still exists on another shelf, in `favoriteBookIds`, or in active reading progress.
  - Route all Supabase persistence through `bookshelf-cloud-sync.ts` lean relational outbox queues (queueing `DELETE_BOOK` with `user_id` on failed `clearCustomShelfBooks` / `clearSavedBooks` / `toggleSaveBook` deletes and `DELETE_FAVORITE` on failed `clearFavoriteBooks` deletes, plus supporting numeric `toggleFavoriteBook` cloud/outbox upserts), tombstone filters (`deletedBookIds`, `deletedFavoriteBookIds`), and passive mount cooldown invalidation (`invalidateBookshelfSyncCooldown`, `PASSIVE_SYNC_COOLDOWN_MS`).
- **Design Rationale (`@rationale`)**:
  - Scoped IndexedDB retention prevents losing downloaded chapters while organizing multiple shelves, outbox + tombstone separation keeps offline edits deterministic across multi-device syncs, and stripping retired metadata columns from persisted outboxes keeps returning offline PWAs 100% compatible.
- **Governing Decisions (`@adr`)**: [ADR-003](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 29 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx), …)
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.user_favorites` · Storage/Cookies: `bookarium-bookshelf-storage`
- **Test Contract**: [`src/stores/useBookshelfStore.test.ts`](../src/stores/useBookshelfStore.test.ts) (55 tests)

#### [`src/stores/useFellowshipStore.ts`](../src/stores/useFellowshipStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Reader Circle 1-on-1 fellowship state, per-volume Literary Symposium dual-reading sessions, and delegated offline/debounced symposium progress sync (`fellowship-cloud-sync.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Delegate cloud reconciliation (`executeFetchFellowshipData`), debounced progress uploads (`executeSyncSymposiumProgress`), and write-only pre-sign-out flushes (`flushPendingSymposiumProgress` -> `executeFlushPendingSymposiumProgress`) cleanly to `src/lib/fellowship-cloud-sync.ts`, clearing timers/cooldowns cleanly (`invalidateFellowshipAndAnnotationCooldowns`, `resetFellowshipSyncState`) across mutations and sign-out resets.
  - Write strictly normalized relational participant IDs to `reader_circles` and `symposium_sessions` (zero duplicated username/display_name columns), validate all participant IDs via `isSafePostgrestFilterId()` before `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit and network error surfacing, return `{ error }` and apply surgical entity-scoped `fellowshipStateEpoch`-guarded functional rollbacks on DB write or transport failures (preserving concurrent slice mutations and tracking `circleDeleted` so partial `removeFellow` failures never resurrect an already-deleted circle while blocking stale rollbacks after `clearFellowshipState()`), hydrate live scholar handles and `isPublic` visibility via `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow` (`AcceptedFellowSummary.isPublic`), keep `getPendingInviteCount` strictly incoming-only for notification dots, and derive consistent active/pending book companion labels via `resolveBookSymposiumState`.
- **Design Rationale (`@rationale`)**:
  - Delegating coalesced RPC sync and debounced symposium uploads to `fellowship-cloud-sync.ts` eliminates profile cascade triggers and keeps companion reading progress synchronized offline-first.
- **Governing Decisions (`@adr`)**: [ADR-055](decisions/adr-036-065.md), [ADR-069](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 29 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/AccountSymposiumSection.tsx`](../src/components/account/AccountSymposiumSection.tsx), [`src/components/account/symposium/FellowshipInvitationsSubTab.tsx`](../src/components/account/symposium/FellowshipInvitationsSubTab.tsx), …)
- **Cross-Boundary Coupling**: DB Tables: `public.profiles`, `public.reader_circles`, `public.symposium_sessions` · RPCs: `public.get_public_profile_by_username()`, `public.invite_scholar_by_username()` · Storage/Cookies: `bookarium-fellowship-storage`
- **Test Contract**: [`src/stores/useFellowshipStore.test.ts`](../src/stores/useFellowshipStore.test.ts) (22 tests)

#### [`src/stores/useHabitsStore.ts`](../src/stores/useHabitsStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Reading streak telemetry (`MIN_STREAK_DURATION_SECONDS = 300`), daily activity calendar, annual reading goal tracking, unified immersion counters (`recordImmersionDuration`), and write-only pre-sign-out sync flushing (`flushPendingSync`).
- **Behavioral Invariants (`@invariant`)**:
  - Require `>= 300` active daily immersion seconds to unlock a streak day, validate calendar entries as strict `YYYY-MM-DD` strings (`filterValidIsoDates`) before native PostgreSQL `DATE[]` upserts, coalesce syncs via `habitsSyncController` (`createUserSyncController`), and skip redundant `user_reading_habits` upserts when `isRemoteAlreadyConverged` or `isPassiveDefaultRow` holds.
  - Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown via `habitsSyncController` whenever debounce timers or dirty updates are pending, batch routine immersion duration cloud flushes on a leading `HABITS_CLOUD_SYNC_DEBOUNCE_MS` (`300_000ms`) window while flushing streak-day unlocks quickly (`HABITS_STREAK_UNLOCK_DEBOUNCE_MS = 2_000ms`), select explicit slim `user_reading_habits` columns (no `select('*')`), flush pending edits cleanly on voluntary sign-out or exit via `flushPendingSync(userId)`, and reset timers cleanly on factory resets.
- **Design Rationale (`@rationale`)**:
  - Skipping converged no-op upserts cuts redundant Postgres writes across navigation/account mounts while `habitsSyncController` coalescing, pre-sign-out flushing, and strict ISO date filtering protect native `DATE[]` storage against malformed or lost telemetry.
- **Governing Decisions (`@adr`)**: [ADR-027](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 1 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/AccountHabitsCard.tsx`](../src/components/account/AccountHabitsCard.tsx), [`src/hooks/usePublicScholarProfile.ts`](../src/hooks/usePublicScholarProfile.ts), [`src/lib/accolades-engine.ts`](../src/lib/accolades-engine.ts) *(type)*, …)
- **Cross-Boundary Coupling**: DB Tables: `public.user_reading_habits` · Storage/Cookies: `bookarium-habits-storage`
- **Test Contract**: [`src/stores/useHabitsStore.test.ts`](../src/stores/useHabitsStore.test.ts) (21 tests)

#### [`src/stores/useJurisdictionStore.ts`](../src/stores/useJurisdictionStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client-side regional copyright jurisdiction state (`country`, `rule`, `overrideCountry`) synchronized with `bookarium-geo-country` cookie context.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize every ISO country code through `normalizeCountryCode`, resolve initial territory synchronously from `GEO_COOKIE_NAME` (or dev timezone / `'US'` default), and recompute `rule` via `getJurisdictionRule`.
  - Never persist `overrideCountry` across reloads or allow stale cookie drift to bypass copyright gating.
- **Design Rationale (`@rationale`)**:
  - Synchronous initial country resolution avoids client hydration flicker on regional availability badges while matching server edge-proxy `bookarium-geo-country` headers.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-042](decisions/adr-036-065.md), [ADR-044](decisions/adr-036-065.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/app/providers.tsx`](../src/app/providers.tsx), [`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/BookshelfRack.tsx`](../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/EditorialQuoteSection.tsx`](../src/components/presentation/EditorialQuoteSection.tsx), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-geo-country` · Env Vars: `NODE_ENV`
- **Test Contract**: [`src/stores/useJurisdictionStore.test.ts`](../src/stores/useJurisdictionStore.test.ts) (9 tests)

#### [`src/stores/usePreferencesStore.ts`](../src/stores/usePreferencesStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Persisted UI/accessibility preferences (`stickyScrollEnabled`, `exitBookmarkReminderEnabled`, Web Speech narration voice/rate settings, device-local `offlineStorageLimitMb` & `bookshelfViewMode`), saved user `customDefaults` snapshot, and `preferencesUpdatedAt` watermark.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `FACTORY_PREFERENCES` alignment for sticky scroll, exit bookmark reminder, TTS settings, and device-local `DEFAULT_OFFLINE_STORAGE_LIMIT_MB` (`250` MiB; presets `100 | 250 | 500 | 1024 | 2048 | null`, legacy `50` preserved in union) / `DEFAULT_BOOKSHELF_VIEW_MODE`, and reset every field to factory defaults on `resetAllPreferencesStore()` during account deletion (`Rule 9`).
  - Coordinate cross-store preset capture/restore and Supabase `profiles.preferences` JSONB sync exclusively through `src/lib/preferences-sync.ts` (keeping `offlineStorageLimitMb` and `bookshelfViewMode` strictly device-local and excluded from `ScholarPreferencesSnapshot`).
- **Design Rationale (`@rationale`)**:
  - Separating durable user presets and audio settings from volatile reader positions ensures full `clearLocalUserStores({ wipeDeviceStorage: true })` local erasure parity across all 8 user/preference stores plus auth session state (preserving `useJurisdictionStore`) without cross-store cycles.
- **Governing Decisions (`@adr`)**: [ADR-009](decisions/adr-001-035.md), [ADR-018](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountGuestWorkspace.tsx`](../src/components/account/AccountGuestWorkspace.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-navigation-preferences`
- **Test Contract**: [`src/stores/usePreferencesStore.test.ts`](../src/stores/usePreferencesStore.test.ts) (10 tests)

#### [`src/stores/useReaderStore.ts`](../src/stores/useReaderStore.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader persisted typography/theme/page-turn state (`pageTransition`, `isPageTransitionCustomized`), reflow-safe reading positions, silk row-bookmark persistence, and delegated `reading_progress` cloud reconciliation (`reader-cloud-sync.ts`) with pre-sign-out write flushing (`flushPendingPositions`).
- **Behavioral Invariants (`@invariant`)**:
  - Suppress and scrub synthetic `0%` Page-1 ghost coordinates (`isGhostReadingPosition`) from local dirty tracking and cloud writes while preserving explicit user `'finished'` statuses, resolve hardware-tier baseline transitions cleanly inside `useHydratedReader()` (`resolveDefaultPageTransition` when uncustomized), and normalize persisted `readingPositions[*].coverUrl` away from legacy Gutenberg URLs (`resolveBookCoverUrl`) during save, enrichment, and rehydration.
  - Track dirty edits via `dirtyPositionBookIds`, forward cloud sync (`executeReaderCloudSync`), debounced position uploads (`scheduleDebouncedPositionSync`), write-only pre-sign-out flushes (`flushPendingPositions` -> `executeFlushPendingPositions`), cloud clearing (`executeClearCloudReadingPosition`, `executeClearAllCloudVolumes`), and cold-device `fetchCatalogBooksByIds` hydration cleanly to `src/lib/reader-cloud-sync.ts`, and never erase authentic contributor lifespans (`hasEmbeddedLifespans` / `isPlaceholderAuthor`) or replace authentic titles with placeholders.
  - Cancel pending debounce timers (`clearPositionDebounceTimer`, `clearAllPositionDebounceTimers`) whenever newer cloud bookmarks are adopted or stores reset so stale tabs cannot overwrite or resurrect cleared positions.
- **Design Rationale (`@rationale`)**:
  - Delegating multi-volume batching and conflict resolution to `reader-cloud-sync.ts` keeps `useReaderStore` concise while eliminating mount-reflow bookmark overwrites, runtime Gutenberg cover hotlinks, and sign-out position loss.
- **Governing Decisions (`@adr`)**: [ADR-003](decisions/adr-001-035.md), [ADR-014](decisions/adr-001-035.md), [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 32 runtime, 33 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/bookshelf/ReadingStatusSelector.tsx`](../src/components/bookshelf/ReadingStatusSelector.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx) *(type)*, [`src/components/account/AccountTypographySubPanel.tsx`](../src/components/account/AccountTypographySubPanel.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-reader-preferences`
- **Test Contract**: [`src/stores/useReaderStore.test.ts`](../src/stores/useReaderStore.test.ts) (40 tests)

#### [`src/stores/useThemeStore.ts`](../src/stores/useThemeStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Global visual theme state (`light` Day Paper, `sepia` Cozy Coffee, `dark` Obsidian) with zero-flash SSR cookie synchronization (`STORAGE_KEYS.THEME`).
- **Behavioral Invariants (`@invariant`)**:
  - Mirror every theme transition synchronously to `document.documentElement` classes (`dark` / `sepia`) and the protocol-aware `bookarium-theme-preference` cookie alongside Zustand `persist` storage.
  - Resolve client-persisted `dark`/`sepia` overrides inside `initializeTheme` without reverting explicit SSR non-light initializations.
- **Design Rationale (`@rationale`)**:
  - Synchronizing the theme cookie lets `src/app/(app)/layout.tsx` server-render the exact theme class on initial HTML response, guaranteeing 0.00 CLS and zero white-flash on dark/sepia loads.
- **Governing Decisions (`@adr`)**: [ADR-001](decisions/adr-001-035.md), [ADR-042](decisions/adr-036-065.md), [ADR-079](decisions/adr-066-079.md)
- **AST Blast Radius**: 12 runtime, 8 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/app/providers.tsx`](../src/app/providers.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>) *(type)*, [`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-theme-preference`
- **Test Contract**: [`src/stores/useThemeStore.test.ts`](../src/stores/useThemeStore.test.ts) (8 tests)


### Layer: React Hooks & Queries (31 Contracted)

#### [`src/hooks/queries/useBookContent.ts`](../src/hooks/queries/useBookContent.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reader text fetcher and React Query hook (`useBookContent`) resolving IndexedDB offline storage, same-origin `/api/books/content?id=<bookId>` R2 streams, and typed `LegalRestrictionError` (`HTTP 451`) failures.
- **Behavioral Invariants (`@invariant`)**:
  - Configure `networkMode: 'always'` so locally persisted IndexedDB books resolve instantaneously when offline, and resolve authoritative local author & translator lifespans via `verifyLocalBookCopyrightAccess` (`evaluateLocalBookCopyright`) before serving offline volumes in non-US jurisdictions while online or offline.
  - Never dispatch legacy `?url=` proxy queries without a positive integer `bookId`, never retry `LegalRestrictionError` (`HTTP 451`) or requests while `!navigator.onLine`, reject corrupted binary network payloads and auto-heal corrupted cached IndexedDB entries via `isCorruptedBinaryBookText`, align React Query `staleTime` and `gcTime` on `BOOK_CONTENT_CACHE_TTL_MS` (`60m`), and fall back to verified local IndexedDB text on network timeouts (`BOOK_CONTENT_TIMEOUT_MS`).
- **Design Rationale (`@rationale`)**:
  - Default React Query `online` mode pauses queries when the browser reports offline, breaking IndexedDB offline reading; `networkMode: 'always'` preserves local-first reading while enforcing territorial clearance and zero Project Gutenberg fallback.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-070](decisions/adr-066-079.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderErrorView.tsx`](../src/components/reader/ReaderErrorView.tsx), [`src/hooks/queries/useRichBookArchive.ts`](../src/hooks/queries/useRichBookArchive.ts), [`src/hooks/useBookPassageShuffle.ts`](../src/hooks/useBookPassageShuffle.ts))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/hooks/queries/useBookContent.test.ts`](../src/hooks/queries/useBookContent.test.ts) (23 tests)

#### [`src/hooks/queries/useBookTranslations.ts`](../src/hooks/queries/useBookTranslations.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Two-tier edition discovery hook (`useBookTranslations`) resolving alternate language editions via relational `/api/books/translations` links with root-title + author-surname fallback lookup.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize titles and author surnames (`extractRootTitle`, `extractAuthorSurname`) while ignoring placeholder authors (`isPlaceholderAuthor`) when constructing fallback search queries, partition Tier-1 & Tier-2 query keys by normalized `effectiveCountry` so jurisdiction changes never reuse stale regional edition lists, and hydrate SSR-resolved editions (`initialTranslations`) without firing client API calls while `enabled` is false.
  - Deduplicate Tier-1 relational DB translations and Tier-2 `/api/books` fallback candidates against `currentBookId`, preserve `isOriginal` relational metadata on Tier-1 options, honor `enableFallbackSearch: false` opt-outs (e.g. `CompendiumBookDossier`) to skip noisy Tier-2 searches, and retain ISO-639-1 human-readable language labels via `resolveLanguageLabel`.
- **Design Rationale (`@rationale`)**:
  - Combines exact Wikidata FRBR links from Supabase with deterministic catalog search fallback so unseeded or locally tested books still surface sibling translations reliably.
- **Governing Decisions (`@adr`)**: [ADR-010](decisions/adr-001-035.md), [ADR-038](decisions/adr-036-065.md), [ADR-086](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 2 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderHeader.tsx`](../src/components/reader/ReaderHeader.tsx) *(type)*, [`src/components/reader/ReaderLanguageDrawer.tsx`](../src/components/reader/ReaderLanguageDrawer.tsx) *(type)*)
- **Cross-Boundary Coupling**: API Calls: `/api/books`, `/api/books/translations`
- **Test Contract**: [`src/hooks/queries/useBookTranslations.test.ts`](../src/hooks/queries/useBookTranslations.test.ts) (20 tests)

#### [`src/hooks/queries/useBooks.ts`](../src/hooks/queries/useBooks.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: TanStack React Query hooks and fetchers for `/api/books` catalog search (`useBooks`), featured passage hydration (`useFeaturedQuotes`), popularity-ranked quote pools (`useQuoteEnrichedBooks`), and quote-pool cache teardown (`clearCachedQuotePool`).
- **Behavioral Invariants (`@invariant`)**:
  - Force `copyright=false` on every outbound `/api/books` request, forward TanStack Query `AbortSignal`s alongside a `15s` request controller on `fetchBooks` and `QUOTE_FETCH_TIMEOUT_MS` (`12s`) controllers on quote-pool / featured-quote fetches, never auto-retry `HTTP 504` / abort timeouts or `400`/`429` rejections, and re-filter returned books through `isBookPublicDomainInJurisdiction` unless `includeRestrictedMetadata` is requested.
  - Guard `useQuoteEnrichedBooks` with `bookarium-quote-enriched-books-v1` `localStorage` caching and `QUOTE_POOL_SETTLE_TIMEOUT_MS` (`1500ms`, skipped when warm cached books already exist) so UI quote consumers wait cleanly until `isPoolSettled` without swapping database text over fallback text in place; consult `bookarium-extracted-passages-v1` read-only (`>= 3` locally extracted passages) inside `fetchFeaturedQuotesMap` without writing server DB quotes back into `bookarium-extracted-passages-v1`, and expose `clearCachedQuotePool` for Rule 9 device teardown.
- **Design Rationale (`@rationale`)**:
  - Client-side copyright filtering, deterministic quote sorting, and non-retrying timeout errors prevent regional/visual flash regressions and retry storms against timed-out catalog scans, while read-only passage reuse avoids redundant deep-quote requests without suppressing dynamic text extraction.
- **Governing Decisions (`@adr`)**: [ADR-004](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/EditorialQuoteSection.tsx`](../src/components/presentation/EditorialQuoteSection.tsx), …)
- **Cross-Boundary Coupling**: DB Tables: `public.books` · API Calls: `/api/books` · Storage/Cookies: `bookarium-extracted-passages-v1`, `bookarium-quote-enriched-books-v1`
- **Test Contract**: [`src/hooks/queries/useBooks.test.ts`](../src/hooks/queries/useBooks.test.ts) (28 tests)

#### [`src/hooks/queries/useCatalogTaxonomies.ts`](../src/hooks/queries/useCatalogTaxonomies.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: TanStack React Query hooks (`useCatalogTaxonomies`, `useAuthorStats`) fetching weekly pre-aggregated Project Gutenberg Main Categories, Reading Lists, Top Authors, and on-demand full-corpus author stats (`?author_slug=`) from `/api/books/taxonomies`.
- **Behavioral Invariants (`@invariant`)**:
  - Query `API_ENDPOINTS.INTERNAL_API_TAXONOMIES` cleanly with `placeholderData` / fallback resilience (`CURATED_CATEGORY_TAXONOMIES`, `CURATED_READING_LIST_TAXONOMIES`, `CURATED_AUTHOR_TAXONOMIES`), accept optional SSR `initialData` to seed the shared `['catalog-taxonomies']` cache immediately as fresh for 12 hours (`staleTime`, zero duplicate network fetches on mount), and apply non-blocking retry guards so `AdvancedFilterDrawer` and `/compendium` open instantaneously even offline or in Mode 0.
- **Design Rationale (`@rationale`)**:
  - Hydrating catalog drawer facets from `/api/books/taxonomies` keeps UI category and reading-list options 100% synchronized with live `public.books` rows at zero runtime `GROUP BY` cost.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-091](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/AdvancedFilterDrawer.tsx`](../src/components/presentation/AdvancedFilterDrawer.tsx))
- **Cross-Boundary Coupling**: API Calls: `/api/books/taxonomies`
- **Test Contract**: [`src/hooks/queries/useCatalogTaxonomies.test.ts`](../src/hooks/queries/useCatalogTaxonomies.test.ts) (4 tests)

#### [`src/hooks/queries/useRichBookArchive.ts`](../src/hooks/queries/useRichBookArchive.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client React Query hook (`useRichBookArchive`) fetching, unpacking, and lifecycle-managing sanitized `.epub` and `.html.zip` `ParsedRichArchive` payloads from IndexedDB `archiveBlob` or `/api/books/content`.
- **Behavioral Invariants (`@invariant`)**:
  - Read IndexedDB `record.archiveBlob` directly via `Blob.arrayBuffer()` (never `fetch(blobUrl)` to honor CSP `connect-src`), fall back to `/api/books/content?id=<bookId>&type=<epub|html_zip>` with `LegalRestrictionError` on `HTTP 451`, keep `parseRichArchive` one-time per volume (leaving font-size re-pagination pure in `useMemo`), and revoke all generated `blob:` image URLs deterministically on `bookId` changes and unmount.
- **Design Rationale (`@rationale`)**:
  - Separating one-time archive unpacking from synchronous font-size pagination prevents `blob:` URL thrashing and memory leaks across typography adjustments and translation switches.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-084](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/hooks/queries/useRichBookArchive.test.tsx`](../src/hooks/queries/useRichBookArchive.test.tsx) (5 tests)

#### [`src/hooks/reader/useContinueReadingLedger.ts`](../src/hooks/reader/useContinueReadingLedger.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Headless Continue Reading ledger hook merging multi-store book metadata (`favorites -> saved -> recent -> offline -> currentBook -> API`), reading coordinates, and offline/status filtering for `/bookmarks`.
- **Behavioral Invariants (`@invariant`)**:
  - Merge metadata non-regressively inside `setOrMergeBook` using `isPlaceholderTitle`, `hasAuthenticAuthors`, and `hasLifespan` checks so offline or partial records never replace verified titles or author lifespans with fallback placeholders.
  - Hydrate remaining incomplete IDs only once mounted (`hasMounted`) via session-tracked `attemptedMissingIds` deduplication, support exact `#ID` volume matching alongside metadata filtering, and expose accurate tab counts (`all`, `in_progress`, `completed`, `on_hold`, `downloaded`).
- **Design Rationale (`@rationale`)**:
  - Reading ledgers combine data stored before and after metadata healing; prioritizing verified author lifespans preserves offline reading accuracy and non-US copyright clearance.
- **Governing Decisions (`@adr`)**: [ADR-008](decisions/adr-001-035.md), [ADR-013](decisions/adr-001-035.md), [ADR-070](decisions/adr-066-079.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useContinueReadingLedger.test.ts`](../src/hooks/reader/useContinueReadingLedger.test.ts) (34 tests)

#### [`src/hooks/reader/useGutenbergParserWorker.ts`](../src/hooks/reader/useGutenbergParserWorker.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Reader AST segmentation and pagination hook offloading `gutenberg.worker.ts` parsing off the main thread with two-stage memoized synchronous fallback.
- **Behavioral Invariants (`@invariant`)**:
  - Dispatch `{ id, contentText, fontSize }` payloads to `gutenberg.worker.ts`, discard stale out-of-order responses whose `id` mismatches the latest request, terminate workers cleanly on unmount, and fall back synchronously via two decoupled `useMemo` stages (`syncRawChapters` keyed on `[contentText, workerFailed]` feeding `calculateVolumePageSpread` keyed on `[syncRawChapters, fontSize]`) so font-size adjustments avoid re-segmenting raw book prose when Web Workers are unavailable.
- **Design Rationale (`@rationale`)**:
  - Request-ID gating and two-stage synchronous memoization ensure rapid font-size ticks never apply stale pagination spreads or re-parse megabyte volumes unnecessarily in restricted/jsdom environments.
- **Governing Decisions (`@adr`)**: [ADR-014](decisions/adr-001-035.md), [ADR-017](decisions/adr-001-035.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useGutenbergParserWorker.test.ts`](../src/hooks/reader/useGutenbergParserWorker.test.ts) (7 tests)

#### [`src/hooks/reader/useReaderBookIdentity.ts`](../src/hooks/reader/useReaderBookIdentity.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader multi-pool book identity, author lifespan, position-metadata, and `content_format` resolver (`useReaderBookIdentity`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve book titles, contributor lifespans, and `contentFormat` across live catalog queries (`includeRestrictedMetadata: true`), SSR `initialBook`, local shelf pools, raw Gutenberg text headers, and IndexedDB `getOfflineBookRecord` fallback so offline/direct links never revert to placeholder `"Anonymous"` or `"Volume #<id>"` labels.
- **Design Rationale (`@rationale`)**:
  - Centralizing identity healing across all reader data pools preserves Core Principle 2 contributor lifespan accuracy and prevents format-routing regressions.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderBookIdentity.test.ts`](../src/hooks/reader/useReaderBookIdentity.test.ts) (2 tests)

#### [`src/hooks/reader/useReaderCloudSync.ts`](../src/hooks/reader/useReaderCloudSync.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Authenticated online Focus Reader cloud synchronization coordinator for `useAnnotationStore`, `useReaderStore`, `useFellowshipStore`, readable symposium marginalia (`hasReadableSymposiums`), and `fellowAnnotationsCount` self-healing identity enrichment.
- **Behavioral Invariants (`@invariant`)**:
  - Pass `{ minSyncIntervalMs: 15_000, skipFellowAnnotations: true }` on mount and drawer open so passive reads honor the 15-second cooldown and avoid scanning `user_annotations` for fellow notes unless `hasReadableSymposiums` holds, skipping all cloud calls when offline or unauthenticated.
- **Design Rationale (`@rationale`)**:
  - Isolating Focus Reader cloud orchestration into a dedicated hook prevents overlapping all-books and per-book marginalia queries inside `BookReaderClient.tsx`.
- **Governing Decisions (`@adr`)**: [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderCloudSync.test.ts`](../src/hooks/reader/useReaderCloudSync.test.ts) (2 tests)

#### [`src/hooks/reader/useReaderGestures.ts`](../src/hooks/reader/useReaderGestures.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Headless focus reader touch gesture controller encapsulating 2-finger pinch-to-zoom font scaling, tactile single-tap chrome toggling, live horizontal interactive curl scrubbing (`3D Flip`), velocity-based flick/snap-back evaluation, and selection/bookmark conflict suppression.
- **Behavioral Invariants (`@invariant`)**:
  - Suppress native canvas magnification via non-passive `{ passive: false }` `touchmove`/`gesturestart` listeners on 2-finger pinch and while a horizontal curl is actively locked (`isInteractiveCurlActiveRef`), keep `'fade'` / `'off'` / `'scroll'` modes free of `touchmove` curl work (`enableInteractiveCurl`), permit horizontal drag/curl initiation across `<mark>` highlight spans while reserving stationary `<mark>` taps for highlight popover activation (`BLOCKED_TAP_TARGET_SELECTOR` excludes `mark` from `onTapSurface`), notify `onTouchSwipeTriggered` on curl/swipe engagement so trailing synthetic clicks never open popovers, and abort active curls immediately when DOM text selection starts (`hasActiveTextSelection()`), a 2-finger pinch engages, `touchcancel` fires, or a `[data-prevent-swipe]` / bookmark control target is touched.
- **Design Rationale (`@rationale`)**:
  - Driving horizontal curl progress (`0 -> 1`) and normalized vertical touch anchor (`anchorYRatio`) directly from `touchmove` lets `ReaderPageCurlOverlay` update Framer Motion `MotionValue`s at zero React re-renders per frame while preserving smooth vertical reading scroll, highlight popover taps, OS long-press text selection, and bookmark dragging.
- **Governing Decisions (`@adr`)**: [ADR-009](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderGestures.test.ts`](../src/hooks/reader/useReaderGestures.test.ts) (14 tests)

#### [`src/hooks/reader/useReaderHabitTelemetry.ts`](../src/hooks/reader/useReaderHabitTelemetry.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader lifecycle telemetry hook coordinating book identity healing, canonical tab titles, reading status transitions, symposium progress sync, and immersion timing.
- **Behavioral Invariants (`@invariant`)**:
  - Self-heal sparse `readingPositions` unconditionally on metadata arrival (`enrichReadingPositions`), format client tab titles via `formatReaderDocumentTitle`, promote volumes to `'currently_reading'` only on genuine engagement (`>= page 3`, `chapter > 0`, bookmark, or saved position) and to `'finished'` on `isAtEnd`, flush pending debounced symposium progress via `flushPendingSymposiumProgress` on `pagehide` and unmount, and delegate immersion tracking to `useReadingTimer`.
- **Design Rationale (`@rationale`)**:
  - Centralizing reader side-effects prevents phantom page-1 `'currently_reading'` pollution and ensures debounced symposium coordinates persist cleanly when leaving a volume.
- **Governing Decisions (`@adr`)**: [ADR-027](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderHabitTelemetry.test.ts`](../src/hooks/reader/useReaderHabitTelemetry.test.ts) (5 tests)

#### [`src/hooks/reader/useReaderSession.ts`](../src/hooks/reader/useReaderSession.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Headless Reader session controller managing chapter pagination state, `bookmarkText`-first reflow-resilient auto-resume (`resolveReflowedChapterPage`), Page-2+ resume vs. Page-3+ engagement thresholds (`hasMeaningfulReadingPosition`, `isEngagedReadingPosition`), bidirectional page navigation (`pageTurnDirection`, `pageTurnCount`), monotonic session `furthestReadPosition` high-water tracking, read-only adjacent page previews (`prevPagePreview`, `nextPagePreview`), active `pinnedBookmark` inspection, unified auto-dismissed resume notices, and cancellation-safe coordinate persistence.
- **Behavioral Invariants (`@invariant`)**:
  - Restore saved positions via `resolveReflowedChapterPage` when `bookmarkText` shifts pages across font/viewport reflows, guard async `restoreReadingPositionFromCloud` resolutions and restore microtasks behind unmount `isMountedRef` and `hasUserModifiedSessionRef` (plus `.catch(() => {})`) while cleaning unified `resumeNoticeTimerRef` timers on dismissal/unmount, expose immutable `pinnedBookmark` coordinates (`PinnedBookmarkCoordinate`) while preserving them across passive page turns, maintain monotonic in-memory `furthestReadPosition` across forward progress and backward review (resetting cleanly on `'finished'` start-over or explicit `handleRestart`), derive read-only `prevPagePreview`/`nextPagePreview` slices purely in memory without mutating `readingPositions` or `pageTurnCount`, clamp out-of-bounds chapter/page indices safely, increment navigation-only `pageTurnCount` cleanly across forward/backward jumps without firing on mount restore or layout reflow healing, and separate layout adjustments (`isLayoutSync`) from user navigation/bookmark mutations (`hasUserModifiedSessionRef`, including `jumpTo`).
- **Design Rationale (`@rationale`)**:
  - Font size changes and desktop-to-mobile transitions alter virtual page numbers; phrase-anchored coordinate resolution keeps readers anchored to their exact sentence, guarding async cloud restores against user jumps prevents backward pulls, unified timer refs prevent stuck cross-device banners, and tracking `furthestReadPosition` unlocks page-level Spoiler Shield marginalia cleanly.
- **Governing Decisions (`@adr`)**: [ADR-003](decisions/adr-001-035.md), [ADR-014](decisions/adr-001-035.md), [ADR-058](decisions/adr-036-065.md), [ADR-068](decisions/adr-066-079.md), [ADR-070](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 2 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx) *(type)*, [`src/hooks/reader/useReaderSurfaceAnnotations.ts`](../src/hooks/reader/useReaderSurfaceAnnotations.ts) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderSession.test.ts`](../src/hooks/reader/useReaderSession.test.ts) (23 tests)

#### [`src/hooks/reader/useReaderTextSelection.ts`](../src/hooks/reader/useReaderTextSelection.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader DOM highlight selection listener (`useReaderTextSelection`) capturing quote text and multi-line popover anchor bounds across mouse and touch gestures.
- **Behavioral Invariants (`@invariant`)**:
  - Scope selections strictly inside `containerRef.current`, clone and strip `[data-testid="fellow-highlight-badge"]` and `[data-epub-nonprose="true"]` subtrees (plus trailing `@username` handle tokens) before emitting `onTextSelected`, and debounce mobile `selectionchange` capture cleanly with timer cleanup.
- **Design Rationale (`@rationale`)**:
  - Excluding inline marginalia badges and non-prose SVG/MathML/image nodes keeps saved annotation quotes 1:1 aligned with canonical plain-text and EPUB DOM prose offsets.
- **Governing Decisions (`@adr`)**: [ADR-019](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderTextSelection.test.ts`](../src/hooks/reader/useReaderTextSelection.test.ts) (3 tests)

#### [`src/hooks/useAccountSecurityActions.ts`](../src/hooks/useAccountSecurityActions.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Headless Account Security controller managing current-password verified updates, email verification resends, OAuth identity linking/unlinking, and deletion requests while delegating multi-device sessions to `useAccountSessionsManager`.
- **Behavioral Invariants (`@invariant`)**:
  - Guard OAuth unlinking behind `canUnlinkGoogle` (`hasGoogleIdentity && hasPasswordIdentity`), enforce `MIN_PASSWORD_LENGTH` (`8` chars) plus `currentPassword` and progressive Supabase `reauthenticate()` nonce verification (`reauthNonce` when `reauthentication_needed` occurs) on password updates, and delegate multi-device session loading, cross-tab synchronization (`BroadcastChannel('bookarium-sessions-sync')`, `bookarium:auth-token-refreshed`), and revocation cleanly to `useAccountSessionsManager`.
  - Clean up feedback-dismiss timers (`resendSuccessTimerRef`, `passwordSuccessTimerRef`, `identitySuccessTimerRef`) alongside cooldown intervals on unmount and avoid updating unmounted state via `isMountedRef`.
- **Design Rationale (`@rationale`)**:
  - Centralizing OWASP re-authentication, cooldowns, feedback timers, and identity invariants while isolating session orchestration in `useAccountSessionsManager` keeps security components purely presentational.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-073](decisions/adr-066-079.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useAccountSecurityActions.test.ts`](../src/hooks/useAccountSecurityActions.test.ts) (11 tests)

#### [`src/hooks/useAccountSessionsManager.ts`](../src/hooks/useAccountSessionsManager.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Headless active-device session manager handling initial Security-tab loading, cross-tab `BroadcastChannel('bookarium-sessions-sync')` + `bookarium:auth-token-refreshed` synchronization, sequence-guarded session refreshes, and local/other/global/single-session revocation.
- **Behavioral Invariants (`@invariant`)**:
  - Reset all transient session lists and error/success state synchronously on account switches (`currentUserId !== prevSessionUserId`), sequence async reloads behind `sessionsRequestIdRef` + `latestUserIdRef` + `isMountedRef` (bumping `sessionsRequestIdRef` cleanly when `currentUserId` changes so post-sign-out responses are discarded), suppress fetches and mutations when `isOffline` or `isPreviewMode`, and clean up `BroadcastChannel` and window listeners cleanly on unmount or tab change.
- **Design Rationale (`@rationale`)**:
  - Separating session lifecycle orchestration from password, identity, and deletion controls keeps both `useAccountSecurityActions` and `useAccountSessionsManager` focused, readable, and independently testable.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-073](decisions/adr-066-079.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/useAccountSecurityActions.ts`](../src/hooks/useAccountSecurityActions.ts))
- **Cross-Boundary Coupling**: Signals: emits `BroadcastChannel:bookarium-sessions-sync`; listens `BroadcastChannel:bookarium-sessions-sync`, `CustomEvent:bookarium:auth-token-refreshed`
- **Test Contract**: [`src/hooks/useAccountSessionsManager.test.ts`](../src/hooks/useAccountSessionsManager.test.ts) (3 tests)

#### [`src/hooks/useBookCopyright.ts`](../src/hooks/useBookCopyright.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reactive React copyright facade (`useBookCopyright`) combining active `useJurisdiction` country/rule state with `isBookPublicDomainInJurisdiction` evaluations and accessible restricted ARIA copy.
- **Behavioral Invariants (`@invariant`)**:
  - Recompute `isAllowed`/`isRestricted`, `badgeLabel`, `ruleDescription`, and `formatActionAriaLabel` memoized against `[book, country, rule]` so regional switches immediately lock or unlock download/read actions cleanly.
- **Design Rationale (`@rationale`)**:
  - Centralizing territorial evaluation and accessible restricted-action labels prevents individual cards, spines, and drawers from drifting on badge strings or jurisdiction checks.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-044](decisions/adr-036-065.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useBookCopyright.test.ts`](../src/hooks/useBookCopyright.test.ts) (3 tests)

#### [`src/hooks/useBookPassageShuffle.ts`](../src/hooks/useBookPassageShuffle.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Interactive book preview passage coordinator managing three-tier quote sourcing, bounded `EXTRACTED_PASSAGES_CACHE_KEY` caching, and reduced-motion-safe 3D leaf-turn resets.
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit non-plain-text volumes (`!isPlainTextBook`, i.e. `contentFormat` `'epub' | 'html_zip' | 'none'`) to empty `passages` without reading caches or fetching content, gate `readCachedBookPassages` and `shouldFetchFullContent` behind `useHasMounted()` so SSR and initial client hydration renders match identically without pre-mount network fetches, and prioritize pre-seeded `supabaseQuotes` (skipping redundant full-text fetches whenever `>= 2` passages are present) before falling back to bounded `EXTRACTED_PASSAGES_CACHE_KEY` (`MAX_EXTRACTED_PASSAGES_ENTRIES`, `EXTRACTED_PASSAGES_TTL_MS`) or `curatedPassages`.
  - Reset `isTurningLeaf` via timeout safety fallback so page-turn interactions never lock under `prefers-reduced-motion` or 2D mobile mode.
- **Design Rationale (`@rationale`)**:
  - Avoiding unnecessary full-text fetches on quote-enriched Hero and Catalog volumes honors zero-pull homepage protection while preserving instant passage shuffling everywhere.
- **Governing Decisions (`@adr`)**: [ADR-074](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../src/components/presentation/HeroFeaturedBook3D.tsx), [`src/hooks/queries/useBooks.ts`](../src/hooks/queries/useBooks.ts), [`src/stores/useAuthStore.ts`](../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-extracted-passages-v1`
- **Test Contract**: [`src/hooks/useBookPassageShuffle.test.ts`](../src/hooks/useBookPassageShuffle.test.ts) (8 tests)

#### [`src/hooks/useCollectionAutoHeal.ts`](../src/hooks/useCollectionAutoHeal.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Background metadata recovery hook (`useCollectionAutoHeal`) healing missing author lifespans and titles across Bookshelf, Favorites, Reading Positions, Annotations, and IndexedDB offline books.
- **Behavioral Invariants (`@invariant`)**:
  - Synchronously enrich matching `FEATURED_HERO_BOOKS` and sparse `readingPositions` from local collections (`savedBooks`, `favoriteBooks`, `recentBooks`) first, then batch remaining incomplete IDs (including `"Volume #<id>"` placeholder titles via `isBookIncomplete` and `!hasAuthenticPositionTitle(pos?.bookTitle) || !hasAuthorLifespans(pos?.bookAuthors)`) into a single canonical ascending-sorted `/api/books?ids=...` request (bounded to `MAX_AUTO_HEAL_IDS_BATCH`) gated by `hasMounted` and `!isOffline`.
  - Record queried book IDs inside `sessionStorage` (`bookarium_auto_heal_attempted`) and guard store/offline patching behind `patchOfflineBookAuthors` so un-annotated works never trigger infinite refetch loops or metadata regressions.
- **Design Rationale (`@rationale`)**:
  - Older localStorage snapshots or sparse mobile sync records may omit author lifespan bounds needed for non-US copyright evaluation or lose titles/authors on direct client navigation; session-bounded batch healing repairs them silently without UI blocking or redundant DB reads.
- **Governing Decisions (`@adr`)**: [ADR-070](decisions/adr-066-079.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium_auto_heal_attempted`
- **Test Contract**: [`src/hooks/useCollectionAutoHeal.test.tsx`](../src/hooks/useCollectionAutoHeal.test.tsx) (16 tests)

#### [`src/hooks/useCopyFeedback.ts`](../src/hooks/useCopyFeedback.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Timed clipboard copy-confirmation hook (`useCopyFeedback`) exposing `copiedKey`, `setCopiedKey`, `triggerCopied`, and `copyWithFeedback`.
- **Behavioral Invariants (`@invariant`)**:
  - Clear pending confirmation reset timers on repeated triggers or unmount so transient `"Copied"` feedback never leaks stale state across modal lifecycles.
- **Design Rationale (`@rationale`)**:
  - Centralizing clipboard write and temporary visual acknowledgment prevents orphaned timeouts across citation, passage, and link share controls.
- **Governing Decisions (`@adr`)**: [ADR-055](decisions/adr-036-065.md), [ADR-058](decisions/adr-036-065.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/account/AccountPublicProfileSection.tsx`](../src/components/account/AccountPublicProfileSection.tsx), [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx), [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/NotebookQuoteCard.tsx`](../src/components/presentation/NotebookQuoteCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCopyFeedback.test.ts`](../src/hooks/useCopyFeedback.test.ts) (1 test)

#### [`src/hooks/useCoverPalette.ts`](../src/hooks/useCoverPalette.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared client-side React hook (`useCoverPalette`) binding `cover-palette.ts` offscreen `16x16` pixel extraction, synchronous `BoundedLruCache` hits, cached-image `requestAnimationFrame` extraction, restriction/offline/error suppression, and theme-adaptive `--bookmark-cover-{light,dark}-{primary,secondary}` CSS variables across `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview`.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize cache keys cleanly across `blob:` and same-origin URLs (`${bookId}:blob|url`), always invoke `onImageLoadComplete` synchronously inside `handleCoverImageLoad`, defer already-complete cached `<img>` scans via cancelable `requestAnimationFrame`, and clear emitted palette tokens to `transparent` whenever `imageError`, `isRestricted`, or `isUnavailableOffline` is active.
- **Design Rationale (`@rationale`)**:
  - Centralizing cover-aura extraction state eliminates duplicated `requestAnimationFrame`/LRU plumbing between `BookmarkCard`, `BookCard`, and lazy shelf cover previews while sharing one bounded `200`-entry memory cache across Catalog, Favorites, Bookshelf, Bookmarks, and `BookPreviewModal`.
- **Governing Decisions (`@adr`)**: [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCoverPalette.test.ts`](../src/hooks/useCoverPalette.test.ts) (3 tests)

#### [`src/hooks/useDialogFocusTrap.ts`](../src/hooks/useDialogFocusTrap.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible modal/drawer focus containment and keyboard dismissal hook (`useDialogFocusTrap`).
- **Behavioral Invariants (`@invariant`)**:
  - When `isOpen` becomes true, optionally move focus to the first enabled, non-inert, non-`aria-hidden` tabbable descendant inside `containerRef`, cycle `Tab` and `Shift+Tab` within `containerRef`, dismiss on `Escape` via ref-stabilized `onClose`, and restore focus to `previousFocusRef` on teardown if still connected to `document.body`.
- **Design Rationale (`@rationale`)**:
  - Enforces WCAG 2.2 AA dialog focus management cleanly without re-binding keyboard listeners across parent re-renders.
- **Governing Decisions (`@adr`)**: [ADR-058](decisions/adr-036-065.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx), [`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/bookshelf/BookshelfMobileModal.tsx`](../src/components/presentation/bookshelf/BookshelfMobileModal.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useDialogFocusTrap.test.ts`](../src/hooks/useDialogFocusTrap.test.ts) (4 tests)

#### [`src/hooks/useHasMounted.ts`](../src/hooks/useHasMounted.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Hydration barrier hook (`useHasMounted`) distinguishing SSR/first-paint renders from mounted browser frames via React `useSyncExternalStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Return `false` on every server and initial hydration snapshot (`() => false`) and switch synchronously to `true` only after client mount (`emptySubscribe` no-op subscription) without triggering cascading `useEffect` state updates.
- **Design Rationale (`@rationale`)**:
  - Guaranteeing identical SSR and initial client HTML prevents React hydration mismatch errors across persisted Zustand stores, localStorage caches, and responsive layout hooks.
- **Governing Decisions (`@adr`)**: [ADR-079](decisions/adr-066-079.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 19 runtime, 0 type-only ([`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx), [`src/components/presentation/LiteraryQuotes.tsx`](../src/components/presentation/LiteraryQuotes.tsx), [`src/components/presentation/StickyCatalogToolbar.tsx`](../src/components/presentation/StickyCatalogToolbar.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useHasMounted.test.ts`](../src/hooks/useHasMounted.test.ts) (1 test)

#### [`src/hooks/useHourlyClock.ts`](../src/hooks/useHourlyClock.ts)

- **Intended Scope (`@scope`)**: Shared reference-counted hourly clock hook (`useHourlyIndex`, `useHourlyTimestamp`) consolidating spotlight and quote rotation timers into a single module-level interval.
- **Behavioral Invariants (`@invariant`)**:
  - Maintain at most one `60_000ms` interval while active subscribers exist (`0 -> 1` start, `1 -> 0` teardown), notify listeners only when the integer UTC hour rolls over, and return a deterministic `0` server snapshot during SSR so Next.js prerenders never drift across hydration boundaries.
- **Design Rationale (`@rationale`)**:
  - Sharing one reference-counted hourly ticker prevents duplicate per-component timers and SSR/client `Date.now()` hydration divergence while rotating featured books and literary quotes cleanly on hourly boundaries.
- **Governing Decisions (`@adr`)**: [ADR-069](decisions/adr-066-079.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/EditorialQuoteSection.tsx`](../src/components/presentation/EditorialQuoteSection.tsx), [`src/components/presentation/HeroSearch.tsx`](../src/components/presentation/HeroSearch.tsx), [`src/components/presentation/LiteraryQuotes.tsx`](../src/components/presentation/LiteraryQuotes.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useHourlyClock.test.ts`](../src/hooks/useHourlyClock.test.ts) (2 tests)

#### [`src/hooks/useNetworkStatus.ts`](../src/hooks/useNetworkStatus.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Hydration-safe shared React connectivity hook (`useNetworkStatus`) tracking browser `online` and `offline` events through one module-level listener `Set`.
- **Behavioral Invariants (`@invariant`)**:
  - Use `useSyncExternalStore` with a constant `true` server snapshot (`getServerNetworkSnapshot`) and frozen referentially stable return objects (`ONLINE_STATUS` / `OFFLINE_STATUS`) while managing at most one pair of `window` `online`/`offline` listeners across all mounted callers (`0 -> 1` attach, `1 -> 0` detach).
- **Design Rationale (`@rationale`)**:
  - Prevents React hydration mismatch warnings and eliminates N× global `window` listener churn across catalog/shelf cards while keeping connectivity indicators synchronized cleanly.
- **Governing Decisions (`@adr`)**: [ADR-069](decisions/adr-066-079.md)
- **AST Blast Radius**: 23 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountPublicProfileSection.tsx`](../src/components/account/AccountPublicProfileSection.tsx), [`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx), [`src/components/account/AccountSymposiumSection.tsx`](../src/components/account/AccountSymposiumSection.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useNetworkStatus.test.ts`](../src/hooks/useNetworkStatus.test.ts) (5 tests)

#### [`src/hooks/useOfflineBooks.ts`](../src/hooks/useOfflineBooks.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client hook orchestrating IndexedDB offline book downloads (`.txt` prose and binary `.epub`/`.html.zip` `archiveBlob` bundles), device-local `offlineStorageLimitMb` quota checks (`offlineError` / `clearOfflineError`), background idle cover backfill, Rule-9 cache teardown (`registerOfflineCacheResetListener`), shared module-level external store synchronization, and lazy drawer pre-warming (`preloadReaderDrawers`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve and normalize offline authors across Bookshelf state and `FEATURED_HERO_BOOKS` via `resolveBestAuthorListFromPools` and `normalizeAuthorWithLifespans` (`book-metadata.ts`) before `saveOfflineBook` so offline records never regress to `"Anonymous"` or trigger false `HTTP 451` blocks; reject `contentFormat === 'none'` cleanly, fetch `.epub`/`.html.zip` binary blobs via same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` (`?type=epub|html_zip`), enforce `offlineStorageLimitMb` (`OfflineStorageLimitError` surfaced via `offlineError`/`useCallback`-stable `clearOfflineError`), and register `resetOfflineBooksCache` at module load via `registerOfflineCacheResetListener` so Rule-9 `clearAllOfflineBooks()` resets module-level snapshots cleanly while detaching `window` listeners only when `storeSubscribers.size === 0`.
  - Back all mounted `useOfflineBooks` consumers with one single module-level `useSyncExternalStore` snapshot (`offlineStoreSnapshot`, including exact `offlineBooksBytes` computed via single-pass `getAllOfflineBookMetasAndUsage()`), `O(1)` `Set<number>` lookup (`idSet.has`), coalesced initial `syncFromStorage` reads, reference-counted `0 -> 1` / `1 -> 0` `window` listeners (`OFFLINE_BOOKS_UPDATED_EVENT`, `OFFLINE_DOWNLOADING_EVENT`, re-attached defensively on subscription whenever unattached), and a once-per-session idle `getAllOfflineBooks()` cover backfill plus once-per-session conditional `/read/<id>` Service Worker shell warming (`warmReaderShellInServiceWorker`) when online with existing offline books; expose `requestPersistentStorage` and opportunistically invoke it after `saveOfflineBook` succeeds in `downloadBook`, pre-warm `BookReaderClient` + `preloadReaderDrawers()` and modal/archive JS chunks dynamically after `downloadBook`, coalesce bulk IndexedDB notifications via `withBatchedOfflineStorageNotifications`, and ignore stale epoch snapshots atomically.
- **Design Rationale (`@rationale`)**:
  - Consolidating subscriptions into one reference-counted module store eliminates N× IndexedDB full-blob scans, duplicate `window` listeners, and Frame-1 pill/shelf flicker across view switches while preserving stale-epoch rejection and Rule-9 device-storage teardown.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-070](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/components/account/AccountGuestWorkspace.tsx`](../src/components/account/AccountGuestWorkspace.tsx), [`src/components/account/AccountSymposiumSection.tsx`](../src/components/account/AccountSymposiumSection.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content` · Signals: emits `CustomEvent:bookarium:offline-downloading`; listens `CustomEvent:bookarium:offline-downloading`, `CustomEvent:bookarium:offline-updated`
- **Test Contract**: [`src/hooks/useOfflineBooks.test.ts`](../src/hooks/useOfflineBooks.test.ts) (24 tests)

#### [`src/hooks/useOfflineCatalogFallback.ts`](../src/hooks/useOfflineCatalogFallback.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Adaptive offline catalog query, smart-search, topic/language/author-era filtering, sorting, and pagination hook over local IndexedDB books (`useOfflineCatalogFallback`).
- **Behavioral Invariants (`@invariant`)**:
  - Activate filtering solely when `isOffline` is true (returning an empty list when online), mirror catalog `filterBooksSmart`, multi-topic, multi-language, author era, and `sort` semantics over `resolvedOfflineBooks`, and slice deterministic `(page - 1) * pageSize` pages locally without network traffic.
- **Design Rationale (`@rationale`)**:
  - Maintaining search, filter, and pagination parity for offline IndexedDB volumes preserves Core Principle 3 offline-first browsing resilience when connectivity drops.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useOfflineCatalogFallback.test.ts`](../src/hooks/useOfflineCatalogFallback.test.ts) (1 test)

#### [`src/hooks/useOfflineCoverImage.ts`](../src/hooks/useOfflineCoverImage.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Local-first book cover image resolution (`coverObjectUrlCache` -> IndexedDB `offline_books`/`cover_cache` -> same-origin `/covers/<bookId>.jpg`) and background cache warming.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve SSR/client hydration parity via `useSyncExternalStore` (`isHydrated`) and `ssrInitialSourceKey` so SSR HTML and initial hydration render matching cover markup without post-hydration skeleton flicker while still checking IndexedDB (`getOfflineBookCover`) in the background and pre-checking IndexedDB (`coverObjectUrlCache` -> `getOfflineBookCover`) before network cover fetches on client-mounted cards; delegate cover URL resolution to `resolveBookCoverUrl` so both Project Gutenberg / mirror URLs (`GUTENBERG_COVER_HOSTS`) and empty/`null` inputs (`bookId > 0`) map strictly to same-origin `/covers/<bookId>.jpg` without client-side mirror hotlinking.
  - Trigger `warmCoverCache` on successful online `handleImageLoad` (`!blob:`), self-heal failed/revoked `blob:` cover URLs via `getOfflineBookCover(bookId)` or non-blob `buildR2CoverUrl(bookId)` fallback before collapsing to `imageError: true`, and revoke only `isOwned` fallback `blob:` URLs via `URL.revokeObjectURL` on unmount while leaving shared pooled `getOrCreateMemoryCoverUrl` URLs intact.
- **Design Rationale (`@rationale`)**:
  - Routing all online cover reads through the same-origin R2-backed endpoint eliminates external Gutenberg `<img>` hotlinking, fixes empty `cover_url: null` synced `BookmarkCard` gaps, tightens CSP `img-src` to `'self' data: blob:`, and makes missing R2 covers visibly fall back to typographic card artwork.
- **Governing Decisions (`@adr`)**: [ADR-070](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useOfflineCoverImage.test.ts`](../src/hooks/useOfflineCoverImage.test.ts) (8 tests)

#### [`src/hooks/useOfflineToggleConfirm.ts`](../src/hooks/useOfflineToggleConfirm.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Dependency-injected offline download trigger and `RemoveOfflineBookModal` confirmation state controller (`bookToRemoveOffline`, `isRemoveOfflineModalOpen`, `requestRemoveOfflineBook`, `handleToggleOfflineBook`, `closeRemoveOfflineModal`, `confirmRemoveOfflineBook`) shared across card, drawer, rack, bookmark, and Home surfaces.
- **Behavioral Invariants (`@invariant`)**:
  - Gate every offline book deletion behind explicit user confirmation state before calling injected `removeBook(bookId)`, trigger individual volume downloads via `downloadBook(book)`, and keep zero direct IndexedDB singleton hooks inside reusable UI cards.
- **Design Rationale (`@rationale`)**:
  - Centralizing offline removal confirmation prevents duplicate modal state machines across 7 presentation surfaces without violating Project Gutenberg individual-only download policy.
- **Governing Decisions (`@adr`)**: [ADR-069](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/BookshelfRack.tsx`](../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useOfflineToggleConfirm.test.ts`](../src/hooks/useOfflineToggleConfirm.test.ts) (2 tests)

#### [`src/hooks/usePerformanceTier.ts`](../src/hooks/usePerformanceTier.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client hardware-capability and shared reduced-motion detection hooks (`usePerformanceTier`, `usePrefersReducedMotion`) powering adaptive animation complexity and prefetching budgets.
- **Behavioral Invariants (`@invariant`)**:
  - Return referentially stable frozen `PerformanceInfo` snapshots (`defaultServerInfo` during SSR, `snapshotCache` on client) classifying `tier: 'low'` strictly on hardware capability (`cores <= 2 || memory <= 2`), while `prefers-reduced-motion: reduce` disables `allowHeavyMotion` without downgrading hardware `tier` or `enablePrefetching`, and share one reference-counted `window.matchMedia` listener across all subscribers (`0 -> 1` attach, `1 -> 0` teardown) guarded against throwing `matchMedia` implementations.
- **Design Rationale (`@rationale`)**:
  - Keeping SSR and client snapshots referentially stable satisfies `useSyncExternalStore` without hydration loops, while consolidating reduced-motion subscriptions eliminates duplicate `MediaQueryList` listeners across presentation and reader surfaces.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 9 runtime, 0 type-only ([`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../src/components/presentation/HeroFeaturedBook3D.tsx), [`src/components/presentation/HeroSearch.tsx`](../src/components/presentation/HeroSearch.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/usePerformanceTier.test.ts`](../src/hooks/usePerformanceTier.test.ts) (4 tests)

#### [`src/hooks/usePublicScholarProfile.ts`](../src/hooks/usePublicScholarProfile.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client data loader, own-profile local store fast-path, Edge-CDN-first public shelf hydration (`fetchCatalogBooksByIdsEdgeFirst`), anti-enumeration collapsing, and coalesced fellowship synchronization (`useFellowshipStore.fetchFellowshipData`) for `/u/[username]`.
- **Behavioral Invariants (`@invariant`)**:
  - Collapse private or nonexistent profiles into identical unauthenticated notice states via `isValidScholarHandle` and `fetchPublicProfileRowByUsername` (`is_public = true`), gate habit stats and shelves strictly on granular visibility flags (`resolveShelfVisibilityFlags`, `isPublicShelfEligible`), trigger coalesced `fetchFellowshipData` refresh when an authenticated visitor views another scholar's sanctuary online, hydrate shelves via 7-day Edge-cached `fetchCatalogBooksByIdsEdgeFirst` with own-profile local store bypass, and cap pinned accolades at `MAX_PUBLIC_PINNED_BOOKPLATES`.
- **Design Rationale (`@rationale`)**:
  - Extracting stateful sanctuary hydration and fellowship invite actions out of `src/app/(app)/u/[username]/page.tsx` keeps the page component focused purely on accessible rendering while enforcing ADR-033 privacy parity.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/u/[username]/page.tsx`](<../src/app/(app)/u/[username]/page.tsx>))
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_accolades`
- **Test Contract**: [`src/hooks/usePublicScholarProfile.test.ts`](../src/hooks/usePublicScholarProfile.test.ts) (4 tests)

#### [`src/hooks/useReadingTimer.ts`](../src/hooks/useReadingTimer.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Idle-aware visual reading and hands-free Web Speech TTS immersion timer feeding daily streak and habit telemetry (`useHabitsStore`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce the `idleTimeoutMs` (`120_000ms`) visual inactivity cutoff (bypassed while `isPlayingTTS` is true), read the latest authenticated account ID via `userIdRef` inside `flushTime` so mid-read sign-ins never flush under a stale `undefined` ID, persist duration locally on `flushIntervalMs` (`60_000ms`) while triggering immediate `useHabitsStore.flushPendingSync` on `pagehide` and unmount exit flushes, and treat `visibilitychange` (hidden) as pause-only for visual reading without emitting tab-switch DB write bursts.
- **Design Rationale (`@rationale`)**:
  - Separating visual pause events from periodic `60s` + exit flushes preserves exact reading streak accuracy while cutting `user_reading_habits` write amplification across frequent tab switches.
- **Governing Decisions (`@adr`)**: [ADR-027](decisions/adr-001-035.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/reader/useReaderHabitTelemetry.ts`](../src/hooks/reader/useReaderHabitTelemetry.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useReadingTimer.test.ts`](../src/hooks/useReadingTimer.test.ts) (11 tests)


### Layer: Web Workers (2 Contracted)

#### [`public/sw.js`](../public/sw.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Offline App Shell Service Worker managing `CACHE_NAME` precaching, bounded `CACHE_URLS` warmups, and network/cache routing strategies.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict same-origin (`url.origin === self.location.origin`) and non-`/auth/`, non-`/api/`, non-`/covers/`, non-`/og/` path-only sanitization with zero query/hash strings (`sanitizePrecacheUrl`, bounded by `MAX_MESSAGE_PRECACHE_URLS`), fetch precache assets with `credentials: 'omit'` (`fetchPrecacheAsset`), write general/navigation entries strictly for `200` `type === 'basic'` responses lacking `no-store`/`private` `Cache-Control` headers (`isCacheableSameOriginResponse`) while explicitly permitting anonymous unauthenticated `text/html` shells (`/` and `/read/<id>`) fetched via `fetchPrecacheAsset` (`isCacheableAnonymousShellPrecache`) and deduplicating `/read/` warming across `CACHE_URLS` messages, track background cache writes inside `trackCacheBackgroundTask` (`event.waitUntil` + fail-safe rejection suppression) and fall back cleanly on static `caches.match()` errors, cap dynamic HTML/RSC/mutable asset/warmed `CACHE_URLS` cache growth at `MAX_DYNAMIC_CACHE_ENTRIES` (`50`) via error-isolated FIFO eviction (`putDynamicCacheEntry`), constrain HTML-extracted chunk warmups strictly to `MAX_EXTRACTED_HTML_ASSETS` (`40`) attribute/flight-quoted `/_next/static/` paths without `..`, query strings, or hash fragments (`sanitizeStaticAssetUrl`), never intercept cross-origin or `/auth/*` requests, bypass App Shell caching for `/covers/` and `/og/` crawler image routes alongside `/api/`, never return HTML documents for `_rsc`/`RSC: 1` requests, and return `503` JSON for offline `/api/*` fetches.
- **Design Rationale (`@rationale`)**:
  - Bounding message-driven precaching and bypassing `/auth/*`, `/api/*`, `/covers/*`, `/og/*`, and cross-origin origins prevents CSWSH/cache poisoning, stale OAuth loops, and image-cache bloat while allowing anonymous precache shells (`/` and one `/read/<id>`) to store without triggering repeat SSR fetches on every navigation.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-020](decisions/adr-001-035.md), [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/pwa/ServiceWorkerRegister.test.tsx`](../src/components/pwa/ServiceWorkerRegister.test.tsx) (9 tests)

#### [`src/workers/gutenberg.worker.ts`](../src/workers/gutenberg.worker.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Background Web Worker off-loading `parseGutenbergChapters` and `calculateVolumePageSpread` off the UI main thread.
- **Behavioral Invariants (`@invariant`)**:
  - Guard `typeof self !== 'undefined'` cleanly for SSR/test compatibility, ignore malformed messages missing `id` or `contentText`, cache the latest parsed `rawChapters` by exact `contentText` so font-size ticks only recalculate `calculateVolumePageSpread`, and swallow non-fatal parse exceptions rather than crashing the worker loop.
- **Design Rationale (`@rationale`)**:
  - Parsing multi-megabyte classics like War and Peace off-thread preserves 60fps scrolling and zero main-thread jank when opening the Reader.
- **Governing Decisions (`@adr`)**: [ADR-014](decisions/adr-001-035.md), [ADR-017](decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/reader/useGutenbergParserWorker.ts`](../src/hooks/reader/useGutenbergParserWorker.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/workers/gutenberg.worker.test.ts`](../src/workers/gutenberg.worker.test.ts) (4 tests)


### Layer: App Router Pages & Layouts (31 Contracted)

#### [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Email-verified GDPR account deletion confirmation route enforcing fresh OTP JWT `amr` re-authentication ahead of irreversible erasure.
- **Behavioral Invariants (`@invariant`)**:
  - Require `verifyDeletionSession()` (fresh `<= 30 min` `'otp'`/`'magiclink'` JWT `amr` re-authentication) before unlocking `deleteAccount()`, offer a one-click re-request flow (`requestAccountDeletion`) when expired or unauthenticated, enumerate every erased cloud, telemetry, offline IndexedDB, and local browser cache category in confirmation and success disclosures, and never invoke partial client wipes if server erasure fails (`Rule 9`).
- **Design Rationale (`@rationale`)**:
  - Enforcing out-of-band email link re-authentication protects accounts against session hijacking and accidental permanent data erasure.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/auth/confirm-deletion/page.test.tsx`](<../src/app/(app)/auth/confirm-deletion/page.test.tsx>) (5 tests)

#### [`src/app/(app)/auth/verify/page.tsx`](<../src/app/(app)/auth/verify/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Login-CSRF-safe 1-click email link confirmation interstitial submitting a same-origin `POST /auth/callback` form with zero inline scripts.
- **Behavioral Invariants (`@invariant`)**:
  - Validate `token_hash` length (`<= 512`), allowlist strictly known email OTP types (`signup`, `email`, `recovery`, `magiclink`, `invite`, `email_change`), sanitize `next` via `sanitizeRedirectPath`, and never auto-consume tokens on `GET`.
- **Design Rationale (`@rationale`)**:
  - Requiring explicit user form submission blocks Login CSRF and stops corporate email link-scanners from burning single-use OTP links before the scholar opens them.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/auth/callback`
- **Test Contract**: [`src/app/(app)/auth/verify/page.test.tsx`](<../src/app/(app)/auth/verify/page.test.tsx>) (3 tests)

#### [`src/app/(app)/compendium/page.tsx`](<../src/app/(app)/compendium/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Async Server Component entrypoint for `/compendium` hydrating 24h `unstable_cache`-backed `public.catalog_taxonomies` (`author`, `reading_list`, `category`) into the interactive `<CompendiumClient />` Reference Atlas under strict per-request nonce CSP.
- **Behavioral Invariants (`@invariant`)**:
  - Skip redundant SSR taxonomy queries on client-side App Router RSC transitions (`isClientSideNavigation()`), wrap `<CompendiumClient />` in `<Suspense>` for `useSearchParams()`, inherit full `<Providers>` and SSR jurisdiction hydration from `(app)/layout.tsx`, and degrade gracefully to `initialTaxonomies={null}` whenever Supabase is unconfigured or unavailable.
- **Design Rationale (`@rationale`)**:
  - Placing `/compendium` under `(app)` keeps strict CSP nonces, React Query, `GlobalTitleTooltip`, and live country resolution active while 24h Data Caching keeps origin database load negligible.
- **Governing Decisions (`@adr`)**: [ADR-090](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/compendium/page.test.tsx`](<../src/app/(app)/compendium/page.test.tsx>) (3 tests)

#### [`src/app/(app)/copyright/page.tsx`](<../src/app/(app)/copyright/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Multi-jurisdictional public domain, Project Gutenberg compliance, HTTP 451 gatekeeping, and confidential notice/takedown governance page (`/copyright`).
- **Behavioral Invariants (`@invariant`)**:
  - Disclose global `copyright=false` exclusion, statutory cutoffs (`US <= 1930`, `Life+70`, `Life+80`, `Life+100`, Berne Art. 7bis & 2(3)), zero runtime Project Gutenberg HTTP traffic (`rsync`-only CLI mirrors `ftp.ibiblio.org` <-> `aleph.gutenberg.org` + private R2 edge delivery), dynamic `SITE_CONFIG.PUBLIC_USER_AGENT` & `Bookarium-Gatekeeper/1.0`, confidential intake portal / GitHub fallback links, and `100% Public Domain Governance`.
- **Design Rationale (`@rationale`)**:
  - Transparently documenting legal boundaries and takedown contacts keeps `/copyright` aligned with `copyright-engine.ts`, Pass 5 `auditLegalDocumentationParity`, and PGLAF trademark compliance.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/copyright/page.test.tsx`](<../src/app/(app)/copyright/page.test.tsx>) (12 tests)

#### [`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Next.js App Router dynamic root HTML layout for interactive/authenticated/legal routes (`(app)`), hydrating SSR jurisdiction (`resolveCountryFromHeaderAndCookieStore`), theme class (`light`/`dark`/`sepia`), auth hint state (`SUPABASE_AUTH_COOKIE_PATTERN`), per-request CSP nonce (`x-nonce`), and JSON-LD structured metadata without client flash.
- **Behavioral Invariants (`@invariant`)**:
  - Read SSR headers/cookies defensively inside `try/catch` (delegating country precedence to `resolveCountryFromHeaderAndCookieStore`, auth cookie checks to `SUPABASE_AUTH_COOKIE_PATTERN`, alongside `CSP_NONCE_HEADER`, `STORAGE_KEYS.THEME`, and `STORAGE_KEYS.AUTH_HINT`) without requiring external secrets during build or offline rendering, bind `HOME_TITLE`/`HOME_DESCRIPTION` and `/og/site.png` (`summary_large_image`), emit `Organization` + `WebSite` + `WebApplication` JSON-LD `@id` links, and forward hydrated props cleanly into `Providers`.
- **Design Rationale (`@rationale`)**:
  - Computing country, theme class, optimistic auth hints, and per-request CSP nonces on the server eliminates first-paint theme flicker, incorrect guest/jurisdiction states, and strict-CSP third-party script blocking across interactive `(app)` routes while `(public)` discovery hubs compile separately as 24h Edge-cached ISR.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-015](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-042](decisions/adr-036-065.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png` · Storage/Cookies: `bookarium-auth-hint`, `bookarium-geo-country`, `bookarium-theme-preference` · Env Vars: `NEXT_PUBLIC_SUPABASE_URL`
- **Test Contract**: [`src/app/(app)/layout.test.tsx`](<../src/app/(app)/layout.test.tsx>) (7 tests)

#### [`src/app/(app)/page.tsx`](<../src/app/(app)/page.tsx>)

- **Intended Scope (`@scope`)**: Async Server Component root entry hydrating 24h-cached initial public-domain catalog cards (`fetchSsrHomeCatalogData`) into `HomeClient` while respecting regional copyright statutes (`resolveSsrRequestCountry`) and RSC navigation fast-paths (`isClientSideNavigation`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve client jurisdiction defensively via `resolveSsrRequestCountry`, skip redundant SSR Supabase lookups during App Router RSC client transitions (`isClientSideNavigation`), and degrade gracefully to `initialCatalogData={null}` when Supabase is unconfigured or unavailable so `/` always returns HTTP `200` and delegates seamlessly to `HomeClient`.
- **Design Rationale (`@rationale`)**:
  - Server-hydrating the default page-1 catalog grid puts crawlable `<Link href="/read/[id]">` volume cards and genre links directly into initial SSR HTML for search crawlers with zero client layout flicker or database egress amplification.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/page.test.tsx`](<../src/app/(app)/page.test.tsx>) (2 tests)

#### [`src/app/(app)/privacy/page.tsx`](<../src/app/(app)/privacy/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Statutory privacy, ePrivacy cookie exemption, local-first storage, Rule-9 3-tier erasure, and global framework compliance disclosure page (`/privacy`).
- **Behavioral Invariants (`@invariant`)**:
  - Disclose zero third-party ad/behavioral trackers, enumerate every first-party cookie (`sb-*-auth-token`, `bookarium-client-ip-sync`, `bookarium-auth-hint`, `bookarium-geo-country`, `bookarium-theme-preference`), disclose `tos_accepted_version` auth metadata and cross-link `ROUTES.TERMS`, align 3-tier deletion disclosures across all `12` user tables (including `deletion challenge & invite throttle telemetry`), `bookarium-app-shell-*` Cache Storage, IndexedDB `offline_books` (including local taxonomy `subjects`/`bookshelves`/`languages`), and `15 public tables (16 total including internal migrations)`, and keep Turnstile placement synchronized across sign-in, sign-up, magic-link, password reset/update, email verification resend, and account deletion request/confirmation resend forms.
- **Design Rationale (`@rationale`)**:
  - Keeping `/privacy` copy synchronized with live schemas, cookies, and teardown hooks maintains Rule-9 deletion parity and Pass 5 `auditLegalDocumentationParity` compliance.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-073](decisions/adr-066-079.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/privacy/page.test.tsx`](<../src/app/(app)/privacy/page.test.tsx>) (7 tests)

#### [`src/app/(app)/read/[id]/layout.tsx`](<../src/app/(app)/read/[id]/layout.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server layout generating canonical `/read/[id]` SEO metadata, OpenGraph/Twitter reading cards, Schema.org `Book` + 3-tier `BreadcrumbList` JSON-LD, and copyright/missing-ID `noindex` directives.
- **Behavioral Invariants (`@invariant`)**:
  - Delegate SSR metadata and cover probing to `resolveReaderLayoutContext(bookId)` (which skips DB, taxonomy, translation, and R2 cover probes on client-side App Router transitions via `isClientSideNavigation` and gates extended SSR queries strictly on confirmed public-domain books so missing-ID `notFound()` paths never trigger R2 `HEAD` egress), validate `?s=` share tokens via `decodeReadingCardShareToken`, emit `noindex` and suppress `Book`/`BreadcrumbList` JSON-LD and `hreflang` alternates on US-copyrighted, invalid, `content_format === 'none'`, or confirmed-missing volumes via `isReaderBookNoIndex`, emit verified `Person.url` on matching author hubs and deduplicated BCP-47 `alternates.languages`, map `openGraph.locale` dynamically via `seo.openGraphLocale`, emit `/og/books/<id>.png?s=<token>` (`summary_large_image`) strictly when a valid `?s=` share token is present while defaulting unshared `openGraph.images`/`twitter` to verified `/covers/<id>.jpg` (`twitter.card = 'summary'`) or static `/og/site.png` (`summary_large_image`), and fall back JSON-LD `Book.image`/`thumbnailUrl` to static `/og/site.png` when coverless.
- **Design Rationale (`@rationale`)**:
  - Sharing `React.cache(resolveReaderRequestBook)` and `React.cache(resolveReaderLayoutContext)` across `generateMetadata`, layout rendering, and `page.tsx` eliminates duplicate navigation/metadata work, avoids triggering Satori `/og/books/<id>.png` renders on unshared URL previews or `robots.ts`-disallowed JSON-LD fallbacks, and links volumes cleanly into author and language hubs.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/covers/[file]`, `/og/books/[file]`, `/og/site.png`
- **Test Contract**: [`src/app/(app)/read/[id]/layout.test.tsx`](<../src/app/(app)/read/[id]/layout.test.tsx>) (13 tests)

#### [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-side Reader route ID validation (`parseStrictReaderBookId`), layered request-scoped `React.cache` resolvers (`resolveReaderRequestBook`, `resolveReaderLayoutContext`), unified volume+cover+translations bundle with 24h cross-isolate Next.js Data Cache (`bookarium-reader-book-v3` via `createOptionalDataCache`, throwing `NotFoundMetadataSentinel` so missing IDs never persist in Data Cache), sentinel-filtered `quote0` excerpt projection (`filterValidBookPassages`), cached R2 cover `HEAD` verification (`checkBookCoverAvailable`), deduplicated BCP-47 `hreflang` alternates (`buildHreflangAlternates`), isolate-memoized verified author/collection taxonomy lookups (`clearReaderTaxonomyLookupCache`), 5-minute TTL bounded negative-lookup LRU (`confirmedNotFoundIds`), and structured SEO schema/hub/locale builder for `/read/[id]`.
- **Behavioral Invariants (`@invariant`)**:
  - Anchor `serverMetadataCache`, `confirmedNotFoundIds` (`CONFIRMED_NOT_FOUND_TTL_MS = 5m` TTL), and `readerTaxonomyLookupCache` (`SERVER_METADATA_TTL_MS` = `24h` TTL) on `globalThis` capped at `MAX_SERVER_METADATA_CACHE_ENTRIES` FIFO-LRU entries with synchronized bounded `serverMetadataExpiresAt` TTL eviction, unify Supabase book metadata, R2 cover `HEAD`, and raw translation cluster editions (resolved via the 24h `bookarium-translation-index-v1` cached `resolveBookTranslationClusterEditions` lookup so unlinked volumes skip `book_translations` DB queries) inside a single `bookarium-reader-book-v3` Data Cache entry (throwing `NotFoundMetadataSentinel` on `!data` so nonexistent IDs never consume ISR Writes, R2 `HEAD` calls, or translation queries), filter raw translation editions synchronously per caller `requestCountry` via `isBookPublicDomainInJurisdiction`, skip author/collection taxonomy fetches when `meta.authors` or `meta.bookshelves` are empty, gate `resolveReaderRequestBook` client-side transitions strictly behind `hasFreshServerMetadata(bookId)` so expired isolate entries never trigger live Supabase queries during RSC navigation, preserve `'free online'` across plain-text, quoted-hook, and EPUB/HTML-ZIP descriptions alongside `resolveOpenGraphLocale`, `resolvePrimaryGenreHubForBook`, `resolveVerifiedAuthorHub`, and deduplicated `alternates.languages` (`hreflang` + `x-default`, suppressed on `shouldNoIndex` or `isClientTransition`), filter `quote0` through `filterValidBookPassages` so sentinel passages never reach SSR metadata, only mark IDs confirmed missing when Supabase is configured and responded cleanly (`!supabaseUnavailable`), and preserve curated fallback lifespans before emitting `noindex` or metadata.
- **Design Rationale (`@rationale`)**:
  - Cross-isolate Data Caching prevents Supabase egress exhaustion during bot crawls, isolate-memory taxonomy `Map` memoization removes repeated `unstable_cache` deserialization and `O(N)` map rebuilds per `/read/[id]` SSR hit, `HEAD` verification stops `Book.image` from emitting `404` cover URLs, deduplicated `hreflang` + author/collection internal links connect international editions and curated hubs cleanly, and distinguishing upstream outages from confirmed missing IDs protects search rankings.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-070](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>))
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/app/(app)/read/[id]/reader-layout-utils.test.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.test.ts>) (25 tests)

#### [`src/app/(app)/terms/page.tsx`](<../src/app/(app)/terms/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Terms of Service disclosure page (`/terms`) covering guest vs. optional account terms, PGLAF non-affiliation, 13+ eligibility, acceptable use, user content ownership, MIT software vs. public-domain licensing, and contact channels.
- **Behavioral Invariants (`@invariant`)**:
  - Display `SITE_CONFIG.TOS_VERSION`, cross-link `ROUTES.PRIVACY`, `ROUTES.COPYRIGHT`, and `ROUTES.ACCOUNT + '?tab=security'`, disclose Project Gutenberg / PGLAF non-affiliation and the 13+ digital age of consent requirement, keep card/pill borders aligned on `border-border` (never `border-primary/20`), and route private inquiries via `SITE_CONFIG.LEGAL_CONTACT_FORM` with `SITE_CONFIG.GITHUB_REPO` fallback.
- **Design Rationale (`@rationale`)**:
  - Providing clear, versioned Terms of Service alongside explicit sign-up clickwrap protects both readers and instance operators while separating MIT software rights from public-domain literary works.
- **Governing Decisions (`@adr`)**: [ADR-044](decisions/adr-036-065.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/terms/page.test.tsx`](<../src/app/(app)/terms/page.test.tsx>) (4 tests)

#### [`src/app/(app)/u/[username]/layout.tsx`](<../src/app/(app)/u/[username]/layout.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server layout generating opt-in public Scholar Sanctuary metadata, dynamic `/api/profiles/card` OpenGraph cards, and `ProfilePage` JSON-LD with strict anti-enumeration collapsing.
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit uncached DB queries on client-side App Router transitions (`isClientSideNavigation` + `!hasCachedScholarProfile`), verify visual-only `?s=` overrides via `decodeProfileCardShareToken`, emit `ProfilePage` JSON-LD strictly for `is_public = true` scholars, and collapse private, invalid, and nonexistent handles onto identical `noindex` fallback metadata with zero profile images or PII (`ADR-033`).
- **Design Rationale (`@rationale`)**:
  - Uniform fallback metadata across private and missing handles prevents username enumeration via OpenGraph scrapers while eliminating redundant SSR lookups on in-app profile navigations.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/api/profiles/card`
- **Test Contract**: [`src/app/(app)/u/[username]/layout.test.tsx`](<../src/app/(app)/u/[username]/layout.test.tsx>) (5 tests)

#### [`src/app/(app)/u/[username]/page.tsx`](<../src/app/(app)/u/[username]/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client UI sanctuary page composing `usePublicScholarProfile` to render opt-in public Scholar Sanctuaries (`is_public = true`), non-PII shelves, pinned accolades, and reading habit summaries.
- **Behavioral Invariants (`@invariant`)**:
  - Delegate handle validation, anti-enumeration lookups, shelf visibility checks, Edge-CDN-first hydration, and fellowship invitations cleanly to `usePublicScholarProfile`, and gate `<PublicProfileView />` vs. `<PrivateProfileNotice />` strictly on `Boolean(profile && profile.is_public)` so private, invalid, and nonexistent handles collapse onto an identical zero-PII fallback UI (`Scholar Sanctuary Not Found`).
- **Design Rationale (`@rationale`)**:
  - Keeping `u/[username]/page.tsx` a pure presentation shell over `usePublicScholarProfile` enforces ADR-033 anti-enumeration uniformly across SSR and client navigation without duplicating Supabase query logic.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/u/[username]/page.test.tsx`](<../src/app/(app)/u/[username]/page.test.tsx>) (13 tests)

#### [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.ts>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-side public handle resolution and `BoundedLruCache`-backed metadata cache (`serverProfileCache`) powering `/u/[username]` layout metadata, `/api/profiles/card`, and privacy gates.
- **Behavioral Invariants (`@invariant`)**:
  - Anchor `serverProfileCache` on `globalThis` via `BoundedLruCache` bounded by `MAX_PROFILE_CACHE_ENTRIES` and `PROFILE_CACHE_TTL_MS`, delegate handle normalization/validation (`isValidScholarHandle`, `normalizeScholarHandle`) and ADR-033 anti-enumeration profile/habit queries (`fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`) to isomorphic `src/lib/public-profile-queries.ts`, never cache `'unavailable'` errors, and collapse private or missing accounts uniformly to `private_or_missing`.
  - Gate `fetchPublicScholarCardPayload` metric queries and pill formatting strictly behind `is_public = true` and `resolveShelfVisibilityFlags` (`show_streak`, `show_challenge`, `show_bookshelves`, `show_saved_books`, `show_custom_shelves`), propagate `user_accolades` and `bookshelves` dependency errors inside `fetchPublicScholarCardPayloadUncached` so partial failures never enter `unstable_cache` / Edge CDN caches, throw `PrivateOrMissingScholarSentinel` on private/missing handles so `unstable_cache` never stores negative entries (catching it cleanly back to `{ status: 'private_or_missing' }`), and cap pinned bookplates at `MAX_PUBLIC_PINNED_BOOKPLATES`.
- **Design Rationale (`@rationale`)**:
  - Reusing isomorphic `public-profile-queries.ts` behind a bounded server LRU cache guarantees client/server query parity and ADR-033 anti-enumeration across SSR metadata and OpenGraph card routes.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 1 type-only ([`src/app/(app)/u/[username]/layout.tsx`](<../src/app/(app)/u/[username]/layout.tsx>), [`src/app/api/profiles/card/route.ts`](../src/app/api/profiles/card/route.ts), [`src/app/api/profiles/card/profile-card-render.ts`](../src/app/api/profiles/card/profile-card-render.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelves`, `public.user_accolades`
- **Test Contract**: [`src/app/(app)/u/[username]/profile-layout-utils.test.ts`](<../src/app/(app)/u/[username]/profile-layout-utils.test.ts>) (13 tests)

#### [`src/app/(public)/authors/[slug]/page.tsx`](<../src/app/(public)/authors/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR indexable Server Component author bibliography hub (`/authors/[slug]`) rendering popularity-ranked canonical `'US'` public-domain works for verified `catalog_taxonomies` contributors alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `resolveAuthorTaxonomyBySlug` (`notFound()` ahead of `public.books` search), query `fetchAuthorHubBooks(author.slug, displayName, 'US')` backed by `idx_books_search_vector` (`authors` tokens) + strict author slug filtering, and serve canonical `/authors/[slug]` metadata.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US bibliographies under 24h Edge-cached ISR captures author-specific search intent with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/authors/[slug]/page.test.tsx`](<../src/app/(public)/authors/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/authors/page.tsx`](<../src/app/(public)/authors/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR canonical SEO directory listing verified classic public-domain authors from `public.catalog_taxonomies` (`kind = 'author'`) alongside lifespan dates and readable book counts.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('author')` via 24h `unstable_cache` with deterministic Mode-0 `CURATED_AUTHOR_TAXONOMIES` fallback, expose crawlable `<Link href="/authors/[slug]">` cards in ISR HTML, and emit strict XSS-safe Schema.org `CollectionPage` + `BreadcrumbList` scripts.
- **Design Rationale (`@rationale`)**:
  - Providing an Edge-cached author index distributes PageRank across verified contributors (`>= 3` readable volumes) with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/authors/page.test.tsx`](<../src/app/(public)/authors/page.test.tsx>) (1 test)

#### [`src/app/(public)/collections/[slug]/page.tsx`](<../src/app/(public)/collections/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR indexable Server Component hub (`/collections/[slug]`) rendering popularity-ranked canonical `'US'` public-domain volumes for verified PG Reading Lists & Main Categories alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `resolveCollectionTaxonomyBySlug` (`notFound()` ahead of book queries), query `fetchCollectionHubBooks(item.raw_value, 'US', 1)` under 24h `unstable_cache`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, and link `/collections/[slug]/page/2` when additional titles exist.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US public-domain lists under 24h Edge-cached ISR captures long-tail list-intent queries with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/collections/[slug]/page.test.tsx`](<../src/app/(public)/collections/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/collections/[slug]/page/[page]/page.tsx`](<../src/app/(public)/collections/[slug]/page/[page]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR paginated collection discovery slice (`/collections/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`) enforcing clean canonical pagination while permanently redirecting `/page/1` and rejecting empty/out-of-range slices with `404`.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, redirect `page === '1'` permanently to `ROUTES.COLLECTION(taxonomy.slug)`, reject non-numeric pages, invalid slugs, or `page > MAX_HUB_PAGE` ahead of DB queries (`notFound()`), query canonical `'US'` catalog lists, and call `notFound()` when a trailing page returns zero books.
- **Design Rationale (`@rationale`)**:
  - Bounding pagination via Edge-cached path segments exposes deep collection titles cleanly to search crawlers with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/collections/[slug]/page/[page]/page.test.tsx`](<../src/app/(public)/collections/[slug]/page/[page]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/collections/page.tsx`](<../src/app/(public)/collections/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR canonical SEO directory listing Project Gutenberg Curated Reading Lists and Main Categories from `public.catalog_taxonomies` with live book counts and cross-links to `/genres`, `/authors`, `/eras`, and `/popular`.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('reading_list')` and `fetchCatalogTaxonomiesByKind('category')` cleanly through 24h `unstable_cache` with curated Mode-0 fallback, expose crawlable `<Link href="/collections/[slug]">` cards in ISR HTML, and serialize Schema.org `CollectionPage` + `BreadcrumbList` via `serializeJsonLd`.
- **Design Rationale (`@rationale`)**:
  - Giving Project Gutenberg's Reading Lists and Main Categories an Edge-cached indexable directory distributes authority evenly across curated collections with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/collections/page.test.tsx`](<../src/app/(public)/collections/page.test.tsx>) (1 test)

#### [`src/app/(public)/eras/[slug]/page.tsx`](<../src/app/(public)/eras/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR indexable Server Component hub (`/eras/[slug]`) rendering popularity-ranked canonical `'US'` public-domain works across each of the `6` `ERA_HUBS` periods alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`ERA_HUBS`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `getEraHubBySlug` (`notFound()` ahead of database or cache I/O), query `fetchEraHubBooks(hub.slug, 'US')` aligned with `idx_books_author_birth_year`/`idx_books_author_death_year` under 24h `unstable_cache`, and project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US chronological hubs under 24h Edge-cached ISR removes per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/eras/[slug]/page.test.tsx`](<../src/app/(public)/eras/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/eras/page.tsx`](<../src/app/(public)/eras/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Build-time static canonical SEO directory listing all `6` historical `ERA_HUBS` spanning Classical Antiquity through the Early 20th Century with canonical links and Schema.org structured data.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, render every `ERA_HUBS` slice directly as crawlable `<Link href="/eras/[slug]">` cards in static HTML without dynamic runtime DB scans, linking cross-directory into `/genres`, `/collections`, `/authors`, and `/popular`.
- **Design Rationale (`@rationale`)**:
  - Edge-cached chronological hubs match educational/curriculum search queries cleanly with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/eras/page.test.tsx`](<../src/app/(public)/eras/page.test.tsx>) (1 test)

#### [`src/app/(public)/genres/[slug]/page.tsx`](<../src/app/(public)/genres/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR indexable Server Component hub (`/genres/[slug]`) rendering top popularity-ranked canonical `'US'` public-domain titles for each of the `32` `GENRE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`GENRE_HUBS`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `getGenreHubBySlug` (`notFound()` ahead of database or cache I/O), query `fetchGenreHubBooks(hub.slug, 'US', 1)` through 24h `unstable_cache`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, and emit canonical `/genres/<slug>` metadata with `/og/site.png` social previews.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US public-domain lists under 24h Edge-cached ISR bypasses `?topic=` crawler blocks and eliminates per-request Fluid CPU while `/read/[id]` and `/api/books/content` remain the strict per-country `HTTP 451` enforcement boundary.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/genres/[slug]/page.test.tsx`](<../src/app/(public)/genres/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/genres/[slug]/page/[page]/page.tsx`](<../src/app/(public)/genres/[slug]/page/[page]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR bounded paginated Genre Hub slice (`/genres/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`) extending genre discovery beyond the top 32 popularity-ranked works.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`GENRE_HUBS` × `2..MAX_HUB_PAGE`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` against `getGenreHubBySlug` and numeric `page <= MAX_HUB_PAGE` ahead of DB I/O (`notFound()`), permanently redirect `page === 1` to `ROUTES.GENRE(hub.slug)`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, query canonical `'US'` catalog lists, and reject empty trailing slices (`notFound()`).
- **Design Rationale (`@rationale`)**:
  - Bounded 24h Edge-cached path pagination deepens topical crawl coverage without opening `?page=` query strings or incurring per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/genres/[slug]/page/[page]/page.test.tsx`](<../src/app/(public)/genres/[slug]/page/[page]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/genres/page.tsx`](<../src/app/(public)/genres/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Build-time static canonical SEO directory listing all `32` public-domain literary genres (`GENRE_HUBS`) and `20` classic languages (`LANGUAGE_HUBS`) with `CollectionPage` + `BreadcrumbList` Schema.org JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, expose every curated genre slug and BCP-47 language code directly as crawlable `<Link>` elements inside static HTML, bind canonical `/genres` plus `/og/site.png` social metadata, and emit strict XSS-safe `serializeJsonLd` scripts via React text children.
- **Design Rationale (`@rationale`)**:
  - Providing a single Edge-cached indexable collection directory anchors internal PageRank distribution across all 52 topical hubs with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-090](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/genres/page.test.tsx`](<../src/app/(public)/genres/page.test.tsx>) (1 test)

#### [`src/app/(public)/languages/[code]/page.tsx`](<../src/app/(public)/languages/[code]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR indexable Server Component hub (`/languages/[code]`) rendering popularity-ranked canonical `'US'` public-domain titles across `20` `LANGUAGE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`LANGUAGE_HUBS`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `code` strictly against `getLanguageHubByCode` (`notFound()` ahead of database or cache I/O), query `fetchLanguageHubBooks(hub.code, 'US')` through 24h `unstable_cache`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and emit canonical `/languages/<code>` metadata with `/og/site.png` previews.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US multilingual hubs under 24h Edge-cached ISR unlocks non-English organic discovery with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/languages/[code]/page.test.tsx`](<../src/app/(public)/languages/[code]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/layout.tsx`](<../src/app/(public)/layout.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Static/ISR-compatible Next.js App Router root layout serving Bookarium's 13 zero-auth, cookie-free SEO discovery hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/*`).
- **Behavioral Invariants (`@invariant`)**:
  - Never export `dynamic = 'force-dynamic'`, never call `cookies()` or `headers()`, and never mount `<Providers>`, `<AuthModal>`, or Service Worker sync hooks so child discovery hubs compile cleanly to 24h Edge-cached ISR HTML (`revalidate = 86400`); emit the same fonts, metadata defaults, and `Organization` + `WebSite` + `WebApplication` JSON-LD `@graph` via `serializeJsonLd` alongside `<PublicShellClient />`.
- **Design Rationale (`@rationale`)**:
  - Isolating cookie-free read-only SEO discovery hubs from the `(app)` nonce-CSP dynamic root layout unlocks Vercel Edge CDN HTML caching across public hub traffic without weakening per-request CSP nonces on authenticated or interactive routes.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/layout.test.tsx`](<../src/app/(public)/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/popular/page.tsx`](<../src/app/(public)/popular/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR canonical SEO flagship hub (`/popular`) showcasing the most widely read canonical `'US'` public-domain books ordered by `download_count DESC` via `idx_books_readable_download_count` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchPopularBooks('US', 1)` under 24h `unstable_cache`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, link sibling discovery hubs and `/popular/page/2`, and verify credited authors.
- **Design Rationale (`@rationale`)**:
  - Edge-caching the flagship `/popular` hub serves broad head queries at CDN speed with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/popular/page.test.tsx`](<../src/app/(public)/popular/page.test.tsx>) (1 test)

#### [`src/app/(public)/popular/page/[page]/page.tsx`](<../src/app/(public)/popular/page/[page]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24h ISR paginated slice (`/popular/page/[page]`, pages `2..MAX_HUB_PAGE`) extending most-popular canonical `'US'` public-domain rankings.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`2..MAX_HUB_PAGE`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate numeric `page <= MAX_HUB_PAGE` ahead of DB I/O (`notFound()`), permanently redirect `/popular/page/1` to `/popular`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and return `notFound()` when a page is empty.
- **Design Rationale (`@rationale`)**:
  - Bounded Edge-cached paginated slices distribute crawl discovery cleanly without exposing `?page=` query strings or incurring per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/popular/page/[page]/page.test.tsx`](<../src/app/(public)/popular/page/[page]/page.test.tsx>) (2 tests)

#### [`src/app/global-not-found.tsx`](../src/app/global-not-found.tsx)

- **Intended Scope (`@scope`)**: Next.js 16 top-level document 404 boundary (`experimental.globalNotFound`) rendered for totally unmatched URLs when Bookarium uses dual `(app)` and `(public)` root layouts.
- **Behavioral Invariants (`@invariant`)**:
  - Render its own complete `<html>` / `<body>` document importing `./globals.css` and loading the same font variables (`Playfair_Display`, `Inter`, `JetBrains_Mono`), exposing accessible `404` status copy and safe catalog recovery links without requiring request cookies, headers, or `Providers`.
- **Design Rationale (`@rationale`)**:
  - Splitting the former top-level root layout into `(app)` dynamic nonce-CSP and `(public)` ISR root layouts removes the single root layout, so `global-not-found.tsx` guarantees unmatched paths still receive Bookarium's styled 404 document.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/global-not-found.test.tsx`](../src/app/global-not-found.test.tsx) (1 test)

#### [`src/app/providers.tsx`](../src/app/providers.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client runtime provider orchestrating TanStack Query defaults, global Framer Motion `MotionConfig` accessibility, per-request `CspNonceContext` propagation, synchronous jurisdiction/theme initialization, auth notice consumption, online/focus/interval session validity polling, automation-filtered `@vercel/analytics/next` telemetry, and multi-store cloud sync triggers.
- **Behavioral Invariants (`@invariant`)**:
  - Hydrate `initializeJurisdiction` and `initializeTheme` synchronously during initial state setup, expose the per-request SSR CSP nonce strictly in memory via `CspNonceContext` (`useCspNonce`), register `queryClient.clear()` with `registerQueryClientClearer` so auth teardowns purge cached React Query entries cleanly without circular imports, wrap rendered client overlays inside `<MotionConfig reducedMotion="user">` while latching `hasOpenedAuthModal` so lazy-loaded `AuthModal` completes exit animations, honor passive visibility sync cooldown (`VISIBILITY_SYNC_COOLDOWN_MS = 300_000ms` forwarded as `{ minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS }` on `lastSyncTimeRef`), trigger `verifyActiveSessionValidity` on `online`, `visibilitychange` (`visible`), and visible-tab `SESSION_HEARTBEAT_INTERVAL_MS` (`600_000ms`) intervals while gating `syncAllStoresWithCloud` behind `hasActiveLocalStoreCleanup()` / `waitForActiveLocalStoreCleanup()` (passing `{ authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS }` on bootstrap mount vs. `{ minSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS, authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS }` on `bookarium:auth-token-refreshed`), filter out headless `navigator.webdriver` sessions inside `@vercel/analytics/next` and `@vercel/speed-insights/next` (`sampleRate={0.1}`) `beforeSend`, and consume one-time `auth_notice` / `auth_error` / `account_deleted=true` URL params via `window.history.replaceState` without stacking `AuthModal` sign-in prompts over already signed-in sessions (surfacing a dismissible `account-deleted-notice` confirmation banner for unauthenticated redirects from `/auth/confirm-deletion`).
- **Design Rationale (`@rationale`)**:
  - Consolidating session lifecycle listeners, token-refresh events (`bookarium:auth-token-refreshed`), CSP nonce distribution, and reconnect outbox synchronization in a single client boundary keeps Zustand stores decoupled from DOM/window listeners.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>), [`src/components/auth/TurnstileWidget.tsx`](../src/components/auth/TurnstileWidget.tsx), [`src/components/presentation/Navbar.tsx`](../src/components/presentation/Navbar.tsx))
- **Cross-Boundary Coupling**: Signals: listens `CustomEvent:bookarium:auth-token-refreshed`
- **Test Contract**: [`src/app/providers.test.tsx`](../src/app/providers.test.tsx) (18 tests)

#### [`src/app/robots.ts`](../src/app/robots.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Search engine and crawler `robots.txt` directive generator partitioning legitimate Search/AI-Search bots from bulk AI training and SEO harvesting crawlers (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` from `@/lib/api-utils`).
- **Behavioral Invariants (`@invariant`)**:
  - Allow canonical public routes (`/`, `/privacy`, `/terms`, `/copyright`, `/genres/`, `/collections/`, `/authors/`, `/eras/`, `/popular`, `/languages/`, `/compendium`, `/read/`, `/u/`, `/covers/`, `/og/site.png`) and legitimate Search/AI-Search crawlers under `*`, move `/og/books/` to explicit social-unfurler allowlisting (`Twitterbot`, `facebookexternalhit`, `LinkedInBot`, `Discordbot`, `Slackbot`, `WhatsApp`, `TelegramBot`, `Applebot`) while disallowing `/og/books/` and `/*?*s=*` on general `*` crawlers, disallow faceted catalog & compendium query permutations (`/*?*bookshelf=*`, `/*?*topic=*`, `/*?*author=*`, `/*?*tab=*`, `/*?*book=*`, etc.), private/personal SPA views (`/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`), `/api/*`, `/auth/*`, and `/account`, and explicitly disallow `/` for every agent in `DISALLOWED_SCRAPER_BOT_USER_AGENTS`.
- **Design Rationale (`@rationale`)**:
  - Blocking combinatorial search query permutations, duplicate share-token `?s=` URLs for general crawlers, and bulk AI-training/SEO scrapers sourced from a single `DISALLOWED_SCRAPER_BOT_USER_AGENTS` registry shields serverless functions, Supabase PostgreSQL, and Cloudflare R2 egress without harming organic Search discoverability.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/robots.test.ts`](../src/app/robots.test.ts) (3 tests)

#### [`src/app/sitemap.ts`](../src/app/sitemap.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 24-hour ISR dynamic XML sitemap indexing core views, legal manifests, indexable Genre, Reading List (`book_count >= SITEMAP_MIN_COLLECTION_BOOKS`), Author (top `SITEMAP_MAX_AUTHORS`), Era, Popular, and Language discovery hubs, priority curated classics, and the top `SITEMAP_TOP_BOOKS_LIMIT` US public-domain volumes.
- **Behavioral Invariants (`@invariant`)**:
  - Query strictly US public-domain volumes (`copyright = false`, `content_format != 'none'`, validated via `isBookPublicDomainInJurisdiction(..., 'US')`, ordered by `download_count DESC` up to `SITEMAP_TOP_BOOKS_LIMIT`) inside `createOptionalDataCache` (`revalidate = 86400`), deduplicate against `FEATURED_CLASSIC_BOOK_IDS` and `FEATURED_HERO_BOOKS`, include `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/compendium`, all `GENRE_HUBS`, `LANGUAGE_HUBS`, `ERA_HUBS`, collections with `book_count >= SITEMAP_MIN_COLLECTION_BOOKS`, and top `SITEMAP_MAX_AUTHORS` verified authors, emit authentic database `updated_at` timestamps only when available (zero synthetic rolling `new Date()` timestamps), and fall back gracefully to curated classics whenever Supabase is unconfigured or unavailable.
- **Design Rationale (`@rationale`)**:
  - Bounding the sitemap to top `SITEMAP_TOP_BOOKS_LIMIT` classics, high-density collections, and flagship authors concentrates crawl budget on highest-demand pages and executes a single Supabase query per 24h refresh instead of five.
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-092](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/app/sitemap.test.ts`](../src/app/sitemap.test.ts) (2 tests)


### Layer: UI & Feature Components (38 Contracted)

#### [`src/components/account/AccountActiveSessionsCard.tsx`](../src/components/account/AccountActiveSessionsCard.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Account Security active session viewer listing parsed device labels, masked client IPs (`formatSessionIpAddress`), timestamps, and per-session / global / other-device sign-out triggers.
- **Behavioral Invariants (`@invariant`)**:
  - Render parsed session fingerprints purely via `parseSessionDevice` and `formatSessionIpAddress` without exposing unmasked raw IP strings, disable mutation/refresh triggers when `isOffline` is true, and gate remote revocation actions through parent `ConfirmActionModal` callbacks (`onRequestRevokeSession`, `onRequestSignOutOthers`, `onRequestSignOutAll`).
- **Design Rationale (`@rationale`)**:
  - Separating session presentation from remote RPC revocation orchestration keeps security audit state deterministic while preventing accidental single-click session invalidation.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountActiveSessionsCard.test.tsx`](../src/components/account/AccountActiveSessionsCard.test.tsx) (2 tests)

#### [`src/components/account/AccountConnectedAccountsCard.tsx`](../src/components/account/AccountConnectedAccountsCard.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Account Security Google OAuth identity linking and unlink-lockout protection card (`AccountConnectedAccountsCard`).
- **Behavioral Invariants (`@invariant`)**:
  - Disable both Google linking and disconnection when `isOffline` is true, enforce `!canUnlinkGoogle` lockout protection with `google-unlink-lockout-hint` so OAuth-only users cannot unlink their sole authentication method without setting a password first, and route disconnects through `onRequestDisconnect`.
- **Design Rationale (`@rationale`)**:
  - Enforcing identity-lockout guardrails directly in the UI alongside Supabase identity checks prevents users from stranding themselves outside their accounts.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountConnectedAccountsCard.test.tsx`](../src/components/account/AccountConnectedAccountsCard.test.tsx) (2 tests)

#### [`src/components/account/AccountDeleteModal.tsx`](../src/components/account/AccountDeleteModal.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Email-verified self-service account deletion request modal (`AccountDeleteModal`) displaying itemized server/device erasure scope and optional Turnstile verification.
- **Behavioral Invariants (`@invariant`)**:
  - Gate `onRequestDeletion(captchaToken)` behind `TurnstileChallengePanel` whenever `getTurnstileSiteKey()` is configured, prevent modal dismissal during active email dispatch (`isSendingDeletionEmail`), and itemize permanent erasure including `deletion challenge & invite throttle telemetry` and same-browser offline downloads across both pre-send and post-send views.
- **Design Rationale (`@rationale`)**:
  - Requiring Turnstile verification and identical pre/post-send erasure disclosures upholds Rule-9 deletion parity and protects passwordless deletion OTP endpoints from automated abuse.
- **Governing Decisions (`@adr`)**: [ADR-072](decisions/adr-066-079.md), [ADR-073](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountDeleteModal.test.tsx`](../src/components/account/AccountDeleteModal.test.tsx) (2 tests)

#### [`src/components/account/AccountGuestWorkspace.tsx`](../src/components/account/AccountGuestWorkspace.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Unauthenticated Account Hub workspace rendering offline guest preferences/habits tabs, online device-local offline storage limits (`OfflineStorageLimitCard`), sign-in prompts, and Rule-9 local browser erasure controls (`clear-guest-local-data`).
- **Behavioral Invariants (`@invariant`)**:
  - Display the guest offline preferences and habits workspace (`guest-offline-workspace`) strictly when `isOffline` is true, expose `<OfflineStorageLimitCard />` to online guests (`!isOffline`) above `guest-local-data-card`, disable sign-in CTA when offline, and require two-step `ConfirmActionModal` confirmation (guarded by `isClearingGuestData`) before invoking `onClearGuestDeviceData()` to wipe all local stores, IndexedDB books/covers, and client quote/passage caches.
- **Design Rationale (`@rationale`)**:
  - Keeping full local data erasure accessible to signed-out guest readers honors GDPR privacy-by-design (`Rule 9`) without requiring an online session.
- **Governing Decisions (`@adr`)**: [ADR-069](decisions/adr-066-079.md), [ADR-072](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountGuestWorkspace.test.tsx`](../src/components/account/AccountGuestWorkspace.test.tsx) (2 tests)

#### [`src/components/account/AccountPasswordFormCard.tsx`](../src/components/account/AccountPasswordFormCard.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Account Security password update, initial password setup (OAuth accounts), high-entropy password generator, and Turnstile-gated reset email card.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `MIN_PASSWORD_LENGTH` (`8` chars) hints, render progressive Supabase reauthentication nonce verification inputs when `needsReauthNonce` is active, require single-use Cloudflare Turnstile token verification (`requiresPasswordTurnstile = Boolean(turnstileSiteKey && !isRecoveryMode && hasPasswordIdentity)`) before submitting password updates, reset Turnstile widgets cleanly in `finally` blocks on both reset requests and password submissions, and keep offline hints/disabled states enforced when `isOffline` is true.
- **Design Rationale (`@rationale`)**:
  - Isolating Turnstile token lifecycle and password confirmation state from `AccountSecuritySection` prevents bot-protection regressions during security UI refactors.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountPasswordFormCard.test.tsx`](../src/components/account/AccountPasswordFormCard.test.tsx) (4 tests)

#### [`src/components/account/AccountTypographySubPanel.tsx`](../src/components/account/AccountTypographySubPanel.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Account Hub Reader Typography, Layout, Spoiler Shield, Exit Bookmark Reminder, and 3-mode `Default Page Turn Animation` (`3D Flip` | `Fade` | `Off`) panel with live Specimen Preview (`Test Flip`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `Test Flip` aligned with `ReaderSurface` by reusing `ReaderPageCurlOverlay` (`variant="specimen"`), leave `[data-testid="preferences-typography-preview"]` untransformed in `'3d'` mode, apply `'fade'` / `'off'` classes declaratively, and honor OS `prefers-reduced-motion: reduce` on interactive preview turns.
- **Design Rationale (`@rationale`)**:
  - Sharing `ReaderPageCurlOverlay` across Reader and Account Studio prevents preview/reader drift and duplicates zero animation logic.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountTypographySubPanel.test.tsx`](../src/components/account/AccountTypographySubPanel.test.tsx) (4 tests)

#### [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Store-connected Account Preferences adapter synchronizing reader/speech preferences (`schedulePreferencesCloudSync`), custom preset snapshots, and device-local `offlineStorageLimitMb` quota telemetry.
- **Behavioral Invariants (`@invariant`)**:
  - Keep persisted cloud-synced reader/narration preferences aligned with `schedulePreferencesCloudSync()`, derive effective `fontSize`/`pageTransition` fallbacks against `usePerformanceTier` before explicit customization, and bind device-local `offlineStorageLimitMb` + `useOfflineBooks().storageQuota` directly without scheduling cloud writes.
- **Design Rationale (`@rationale`)**:
  - Isolating granular Zustand `useShallow` store subscriptions inside this connector prevents preference adjustments from triggering full Account Hub re-renders.
- **Governing Decisions (`@adr`)**: [ADR-018](decisions/adr-001-035.md), [ADR-020](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/components/account/AccountGuestWorkspace.tsx`](../src/components/account/AccountGuestWorkspace.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/ConnectedAccountPreferencesSection.test.tsx`](../src/components/account/ConnectedAccountPreferencesSection.test.tsx) (1 test)

#### [`src/components/account/OfflineStorageLimitCard.tsx`](../src/components/account/OfflineStorageLimitCard.tsx)

- **Intended Scope (`@scope`)**: Shared device-local IndexedDB storage quota & persistence card displaying exact `offline_books` usage, MB/GB/Browser Limit presets, separate browsing cover-cache / app-shell delta notes, and `navigator.storage.persist()` eviction protection.
- **Behavioral Invariants (`@invariant`)**:
  - Render all `OFFLINE_STORAGE_LIMIT_PRESETS` (`100 | 250 | 500 | 1024 | 2048 | null`, prepending legacy `50` only when actively persisted), format MB vs. GB cleanly via `formatOfflineStorageLimit` and `formatOfflineStorageBytes`, disclose non-counted browser cache deltas when `browserUsageBytes - offlineUsageBytes >= 0.1 MiB`, and expose interactive `Protect Storage` persistence upgrade when `isStoragePersisted === false`.
- **Design Rationale (`@rationale`)**:
  - Sharing one presentational card across `AccountPreferencesSection` and online `AccountGuestWorkspace` eliminates JSX drift and clarifies exact `offline_books` limits vs. browser-wide origin caches.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/account/AccountGuestWorkspace.tsx`](../src/components/account/AccountGuestWorkspace.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/OfflineStorageLimitCard.test.tsx`](../src/components/account/OfflineStorageLimitCard.test.tsx) (2 tests)

#### [`src/components/auth/TurnstileChallengePanel.tsx`](../src/components/auth/TurnstileChallengePanel.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared Cloudflare Turnstile bot-protection wrapper (`TurnstileChallengePanel`) composing `TurnstileWidget` across auto-submit and gated verification flows in `AuthModal`, `AccountPasswordFormCard`, `AccountDeleteModal`, and `/auth/confirm-deletion`.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve consistent `panelTestId`/`widgetTestId` test contracts, forward `onToken`/`onError`/`onCancel` cleanly, and suppress widget rendering when `getTurnstileSiteKey(siteKey)` is empty in unconfigured local/test environments.
- **Design Rationale (`@rationale`)**:
  - Centralizing Turnstile framing, prompt copy, and error banners prevents UI/accessibility divergence across sign-in, password update, email resend, and GDPR deletion challenges.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-072](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/components/account/AccountDeleteModal.tsx`](../src/components/account/AccountDeleteModal.tsx), [`src/components/account/AccountIdentityCard.tsx`](../src/components/account/AccountIdentityCard.tsx), [`src/components/account/AccountPasswordFormCard.tsx`](../src/components/account/AccountPasswordFormCard.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/auth/TurnstileChallengePanel.test.tsx`](../src/components/auth/TurnstileChallengePanel.test.tsx) (3 tests)

#### [`src/components/auth/TurnstileWidget.tsx`](../src/components/auth/TurnstileWidget.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Shared Cloudflare Turnstile Managed CAPTCHA widget wrapper for authentication, resend verification, and account password-reset forms.
- **Behavioral Invariants (`@invariant`)**:
  - Render zero external scripts, containers, or UI overhead when `getTurnstileSiteKey()` is blank or `active` is false, forward the per-request `useCspNonce()` token onto `<Script>` for strict `'nonce-...' 'strict-dynamic'` CSP compliance, isolate per-mount widget lifecycles via `removeTurnstileInstance`, and clear tokens deterministically on reset/expiration/error callbacks.
- **Design Rationale (`@rationale`)**:
  - Keeping CAPTCHA rendering strictly optional, nonce-aware, and keyless-graceful preserves 100% zero-config local/offline usability while hardening public auth forms in production deployments.
- **Governing Decisions (`@adr`)**: [ADR-022](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/components/account/AccountDeleteModal.tsx`](../src/components/account/AccountDeleteModal.tsx), [`src/components/account/AccountIdentityCard.tsx`](../src/components/account/AccountIdentityCard.tsx), [`src/components/account/AccountPasswordFormCard.tsx`](../src/components/account/AccountPasswordFormCard.tsx), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
- **Test Contract**: [`src/components/auth/TurnstileWidget.test.tsx`](../src/components/auth/TurnstileWidget.test.tsx) (2 tests)

#### [`src/components/compendium/CompendiumArchivePanels.tsx`](../src/components/compendium/CompendiumArchivePanels.tsx)

- **Intended Scope (`@scope`)**: Archive view (`CompendiumTimelinePanel`) and shared dual-mode footer (`CompendiumPaginationFooter`) for `/compendium`, supporting default pagination (`12/24/48` with `Prev`, numeric page jump, and `Next`) plus optional progressive `Load More` browsing.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `CompendiumTimelinePanel` 100% in-memory over `buckets`, and synchronize the editable page-jump input during render without `setState`-in-`useEffect`.
- **Design Rationale (`@rationale`)**:
  - Sharing one pagination/load-more footer across every `/compendium` directory and archive tab keeps client-side slicing predictable and lets readers toggle between structured pages and progressive expansion at any time.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumArchivePanels.test.tsx`](../src/components/compendium/CompendiumArchivePanels.test.tsx) (3 tests)

#### [`src/components/compendium/CompendiumAuthorStats.tsx`](../src/components/compendium/CompendiumAuthorStats.tsx)

- **Intended Scope (`@scope`)**: Lazy-loaded zero-dependency author analytics panel for `/compendium?author=<Name>` combining a 4-KPI summary strip, explicit full-catalog vs. sample-scope disclosure, and a 4-view multi-graph switcher (`Popularity` ranked `#1`–`#10` bars with `ChevronRight` and cold `onSelectBookId` click-through, `Subjects & Themes`, `Formats & Languages` with swatch-paired `Solo`/`Co-authored` Authorship Split and 3-color `Cleared`/`Restricted`/`Total` coverage bars, and `Lifespan & Eras` Gantt) rendered via semantic SVG and theme-native CSS variables.
- **Behavioral Invariants (`@invariant`)**:
  - Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useAuthorStats`), compute every metric exclusively through `buildAuthorStatsSnapshot` (`src/lib/compendium-utils.ts`), disclose whether weekly `full_catalog` snapshots or visitor-country `limit: 48` samples back the view, render ranked clickable Popularity rows (`#1`–`#10` + `ChevronRight`) without redundant pinned readout banners, keep Authorship Split bars strictly `Solo` vs. `Co-authored` with separate translator/related lines, render color-coded statutory markers + 3-tick x-axis on Lifespan Gantt, apply `tabular-nums`, expose native button rows and `role="img"` SVG labels for WCAG accessibility, honor Light/Dark/Sepia CSS variables and `sepia:text-emerald-300`/`sepia:text-amber-300` contrast, and respect `prefers-reduced-motion` (`motion-reduce:transition-none`).
- **Design Rationale (`@rationale`)**:
  - Keeping author visualizations dependency-free eliminates ~105–125 kB of charting bundle weight, passes supply-chain/license gates with zero new packages, renders natively across all 3 Bookarium themes, and stays snappy and offline-resilient on phones and tablets.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumAuthorStats.test.tsx`](../src/components/compendium/CompendiumAuthorStats.test.tsx) (3 tests)

#### [`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx)

- **Intended Scope (`@scope`)**: Full-page inline bibliographic dossier (`CompendiumBookDossier`) for `/compendium?book=<ID>`, surfacing cover art, all available formats/actions (including lazy-loaded progress-free `<ReaderShareModal />`), clickable authors & translators, subjects & bookshelves, relational cross-language editions (`isOriginal`), lazy-loaded featured quotes, regional-conglomerate 4-rule Public Domain Passport (with `"Your Region"` pill, contributor death-year anchor, and collapsible `Covered Countries & Exceptions` chip breakdown), and 1-click MLA/APA/Chicago/BibTeX citations.
- **Behavioral Invariants (`@invariant`)**:
  - Render inline inside `/compendium`'s `max-w-7xl` `<main>` canvas (zero new SSR route, zero SEO cannibalization with `/read/[id]`, native document scroll on phones/tablets, sticky 2-column desktop rail), hydrate from `initialBook` or fetch `/api/books?ids=<id>&include_restricted_metadata=true`, keep `useBookCopyright` clearance enforced on `Read Online`/`Save Offline`/`Download Formats`, reuse `<ReaderShareModal allowProgressToggle={false} showSymposiumSection={false} />` lazy-loaded on Share click, guard `Escape` exit while Share or Formats drawers are open, disable noisy Tier-2 fallback search inside `useBookTranslations` (`enableFallbackSearch: false`), load `useFeaturedQuotes([book.id])` strictly while open, derive Passport regional groups directly from `getPassportRegionGroups()`, keep the country breakdown collapsed by default, and construct every navigation link via `ROUTES.*` or `encodeURIComponent`.
- **Design Rationale (`@rationale`)**:
  - Keeping deep bibliographic metadata, statutory copyright reasoning, translations, and scholarly citations in an on-demand dossier prevents cluttering main catalog cards and avoids minting redundant SSR pages.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumBookDossier.test.tsx`](../src/components/compendium/CompendiumBookDossier.test.tsx) (4 tests)

#### [`src/components/compendium/CompendiumBottomDock.tsx`](../src/components/compendium/CompendiumBottomDock.tsx)

- **Intended Scope (`@scope`)**: Floating bottom capsule dock for `/compendium` built on `AmbientCapsuleDock` and `useAmbientDockScrollState`, offering quick Search (or Back to Directory in `?author=` mode), a slide-in `CompendiumFilterDrawer` trigger with active counter badge, 1-tap Quick Sort toggle, and context-aware Scroll to Top.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse `AmbientCapsuleDock` + `useAmbientDockScrollState` + `resolveAccessibleScrollBehavior('smooth')`, delegate multi-field filtering to `<CompendiumFilterDrawer />` via `onOpenFilters` (mirroring `CatalogMobileBottomDock`), hide cleanly whenever `isDossierOpen` is true so `z-40` dock never overlaps the `z-50` dossier dialog, pin awake while Search or Filter drawer is open, dismiss open Search popover on `Escape` or outside `pointerdown`, and perform `0` network calls.
- **Design Rationale (`@rationale`)**:
  - Adapting Bookarium's shared frosted capsule dock gives `/compendium` mobile-friendly one-handed search, drawer filtering, sorting, and back-to-top ergonomics consistent with Catalog, Bookshelf, Notebook, and Account.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumBottomDock.test.tsx`](../src/components/compendium/CompendiumBottomDock.test.tsx) (5 tests)

#### [`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx)

- **Intended Scope (`@scope`)**: Interactive client workspace for `/compendium` uniting the 7-tab Directory & Archive Explorer (`Authors`, `Reading Lists`, `Categories`, `Genres`, `Languages`, `Historical Eras`, `Timeline`) with centered `<SectionHeader />`, `<EditorialUnderlineTabs variant="underline" />`, `CollectionToolbar`-aligned inline `<form>` filter bar (primary `Filter` submit trigger + `CollectionSortDropdown` + `<Input variant="search" />`), `?author=<Name>` Author Bibliography (with `Bibliography` default | lazy `Statistics` sub-tab, Works vs. Related partitioning, and in-memory Contemporaries), `?book=<ID>` `<CompendiumBookDossier />`, slide-in `<CompendiumFilterDrawer />`, and floating `<CompendiumBottomDock />` (dedicated drawer trigger).
- **Behavioral Invariants (`@invariant`)**:
  - Route all dynamic URL transitions through `ROUTES.COMPENDIUM*` or `encodeURIComponent` using History API `window.history.pushState` (+ `popstate` and render-time `searchParamsKey` sync) so in-page tab/author/dossier navigation incurs `0` Vercel RSC/Proxy round-trips, seed `useCatalogTaxonomies({ initialData })` into the shared 12h `['catalog-taxonomies']` React Query cache, synchronize staged inline filter drafts (`draftQuery`, `draftMinBooksInput`, `draftEraId`, `draftAuthorSort`, `draftTaxonomySort`) during render via `prevInlineSync` (zero `setState`-in-`useEffect`) and commit them atomically on `<form>` submit (`Filter` button or `Enter`), default directory & archive browsing to client-side pagination (`COMPENDIUM_DEFAULT_PAGE_SIZE = 24`, selectable `12/24/48` with `Prev`/jump/`Next`) alongside an optional `Load More` mode and numeric type-in `minBooks` filter, query `/api/books` strictly with bounded `limit: 48` when `?author=` is active (treating `isPlaceholderData` as loading so author switches never flash stale results), hide `<CompendiumBottomDock />` while the full-page inline dossier view is open, and degrade gracefully with an explicit notice when `useNetworkStatus().isOffline` is true.
- **Design Rationale (`@rationale`)**:
  - Consolidating multi-facet exploration and bibliographic inspection into one app-shell atlas preserves strict CSP nonces, live country copyright filtering, and zero crawler parameter amplification.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 2 type-only ([`src/app/(app)/compendium/page.tsx`](<../src/app/(app)/compendium/page.tsx>), [`src/components/compendium/CompendiumBottomDock.tsx`](../src/components/compendium/CompendiumBottomDock.tsx) *(type)*, [`src/components/compendium/CompendiumFilterDrawer.tsx`](../src/components/compendium/CompendiumFilterDrawer.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumClient.test.tsx`](../src/components/compendium/CompendiumClient.test.tsx) (11 tests)

#### [`src/components/compendium/CompendiumFilterDrawer.tsx`](../src/components/compendium/CompendiumFilterDrawer.tsx)

- **Intended Scope (`@scope`)**: Slide-in bottom-sheet filter & display drawer for `/compendium` built on `BottomSheetDrawerShell`, matching Catalog's `AdvancedFilterDrawer` with staged draft state, numeric type-in `minBooks` input (+ quick-fill chips), context-aware Era/Sort/Letter/Period/Bibliography sections, and `Pages` (default) vs. `Load More` browsing mode + `12/24/48` page-size controls.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse `BottomSheetDrawerShell` (60fps GPU-composited slide-up sheet, backdrop scroll intercept, `useDialogFocusTrap`, `Reset All`, `Show Results (N)`), synchronize draft state cleanly during render via `prevSync` (zero `setState`-in-`useEffect`), clamp typed `minBooksInput` to digits (`0–999`), commit staged drafts atomically on `Show Results`, and perform `0` network calls.
- **Design Rationale (`@rationale`)**:
  - Reusing the same bottom-sheet drawer architecture as Catalog and Collections gives `/compendium` consistent tactile mobile/desktop filtering while staging multi-field edits before re-slicing directory views.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/components/compendium/CompendiumClient.tsx`](../src/components/compendium/CompendiumClient.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../src/components/compendium/CompendiumArchivePanels.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumFilterDrawer.test.tsx`](../src/components/compendium/CompendiumFilterDrawer.test.tsx) (4 tests)

#### [`src/components/layout/PublicShellClient.tsx`](../src/components/layout/PublicShellClient.tsx)

- **Intended Scope (`@scope`)**: Minimal `'use client'` island for `(public)` ISR discovery hub layouts synchronizing the visitor's saved theme (`useThemeStore`) and mounting webdriver-filtered Vercel Web Analytics.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero auth, session, Supabase, or Service Worker logic so static/ISR SEO hub routes stay lean and free of dynamic runtime dependencies; suppress `<Analytics />` beacons when `navigator.webdriver` is true.
- **Design Rationale (`@rationale`)**:
  - Keeping theme synchronization and bot-filtered pageview analytics inside a tiny leaf island lets all 13 public discovery hubs compile as 24h Edge-cached ISR HTML while still respecting returning dark/sepia reader preferences.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(public)/layout.tsx`](<../src/app/(public)/layout.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/layout/PublicShellClient.test.tsx`](../src/components/layout/PublicShellClient.test.tsx) (1 test)

#### [`src/components/motion/motion-config.ts`](../src/components/motion/motion-config.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared Framer Motion timing curves, spring physics presets (`motionTokens`), and reusable reveal/stagger variants (`fadeInVariants`, `staggerContainerVariants`, `compactStaggerContainerVariants`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `motionTokens` deeply immutable via `as const` so `motionTokens.ease.smooth` and `motionTokens.ease.fade` infer 4-tuple `BezierDefinition` types across `framer-motion` transitions without widening to `number[]`, preserve `staggerContainerVariants` (`0.06s` cadence) untouched, and expose `compactStaggerContainerVariants` (`0.025s` cadence) for dense multi-card grids.
- **Design Rationale (`@rationale`)**:
  - Centralizing physics tokens and `as const` easing tuples guarantees consistent editorial motion choreography across overlays and ribbons while preventing `motion-dom` type-widening build failures.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 19 runtime, 0 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx), [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx), [`src/components/motion/MotionReveal.tsx`](../src/components/motion/MotionReveal.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/motion/motion-config.test.ts`](../src/components/motion/motion-config.test.ts) (2 tests)

#### [`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Jurisdictional-gated book export and IndexedDB offline-bundle management modal (`DownloadDrawer`) delegating file resolution and download execution to `src/lib/book-export-runner.ts` (`executeBookExport`) while managing cancellation aborts and IndexedDB persistence UI.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `useBookCopyright` clearance before exposing export formats, delegate `.txt`, `.html`, `.epub`, and `EPUB <-> HTML` cross-conversion downloads to `executeBookExport` (`src/lib/book-export-runner.ts`, which prioritizes IndexedDB offline storage before same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` within `MAX_EXPORT_COVER_BYTES` and `COVER_FETCH_TIMEOUT_MS`), abort in-flight exports via `exportAbortControllerRef` on drawer close, `!isOpen`, book switches, or unmount, distinguish `contentFormat`-unavailable formats (`Unavailable`) from `.mobi` (`Coming Soon`), surface `OfflineStorageLimitError` cleanly, render `ContentAdvisoryBanner` non-blockingly, and confirm offline eviction via `RemoveOfflineBookModal`.
- **Design Rationale (`@rationale`)**:
  - Unifying browser exports, rich cross-conversion, cancellation-safe aborts, and persistent offline volumes behind copyright and R2/IndexedDB guards eliminates direct third-party asset fetches, post-dismiss downloads, and accidental local library deletion.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-069](decisions/adr-066-079.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/HomeOverlays.tsx`](../src/components/presentation/HomeOverlays.tsx), [`src/hooks/useOfflineBooks.ts`](../src/hooks/useOfflineBooks.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/DownloadDrawer.test.tsx`](../src/components/presentation/DownloadDrawer.test.tsx) (18 tests)

#### [`src/components/presentation/Navbar.tsx`](../src/components/presentation/Navbar.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Top navigation bar orchestrating view switching, collection counters, auth CTA/account hover menu, theme cycling, and hardware-adaptive active underline gliding.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve zero-flash auth chrome via `initialIsAuthenticated`, `useAuthHint()`, and `STORAGE_KEYS.AUTH_HINT` (`bookarium-auth-hint`), subscribe reactively to `useFellowshipStore` (`incomingInviteCount`) and `useAuthStore` email verification (`isEmailUnverified`) for the `Account` button's amber notification count bubble (`navbar-fellowship-dot`) and simplified hover/keyboard dropdown actions (`Account` + `Verify` badge when unverified, `Fellowship` / `Invitations` + count bubble, `Public Profile` when public, and `Sign Out`), disambiguate touch taps from desktop pointer hover and keyboard navigation (`aria-haspopup`, `aria-expanded`, `aria-controls`, `ArrowDown`, `Escape`, focus-out dismissal) on the Account dropdown inside `<AnimatePresence>`, label primary navigation (`aria-label="Primary navigation"` + `aria-current="page"`), render the standalone Compendium `<Link href={ROUTES.COMPENDIUM} prefetch={false}>` (`ScrollText`) immediately after `Catalog` without modifying `NAV_ITEMS`, prevent Spacebar scroll on the brand button, gate sliding indicator updates behind `allowHeavyMotion`, and skip indicator measurement when `!activeTabId` (e.g. `'account'`).
- **Design Rationale (`@rationale`)**:
  - Coupling server auth hints, touch/pointer/keyboard accessibility, and capability-gated layout measurement eliminates hydration CTA flicker, sticky mobile hover traps, keyboard nav gaps, and main-thread jank on lower-tier devices.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-055](decisions/adr-036-065.md), [ADR-072](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/copyright/page.tsx`](<../src/app/(app)/copyright/page.tsx>), [`src/app/(app)/privacy/page.tsx`](<../src/app/(app)/privacy/page.tsx>), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-auth-hint`
- **Test Contract**: [`src/components/presentation/Navbar.test.tsx`](../src/components/presentation/Navbar.test.tsx) (46 tests)

#### [`src/components/pwa/ServiceWorkerRegister.tsx`](../src/components/pwa/ServiceWorkerRegister.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Production client Service Worker registration and loaded-asset precache coordinator for `/sw.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Register `/sw.js` (`scope: '/'`) strictly in browser production environments (`process.env.NODE_ENV === 'production'`), guard against duplicate registrations (`hasRegistered`), and message already-loaded same-origin `/_next/static/` URLs via `CACHE_URLS` (`collectLoadedStaticAssetUrls`) without firing eager chunk imports or redundant `registration.update()` calls.
- **Design Rationale (`@rationale`)**:
  - Relying on natural SW install precaching for `/` and lazy route navigation warming avoids repeat `'/'` SSR triggers and eager multi-route JS chunk downloads on every page load.
- **Governing Decisions (`@adr`)**: [ADR-020](decisions/adr-001-035.md), [ADR-073](decisions/adr-066-079.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/providers.tsx`](../src/app/providers.tsx))
- **Cross-Boundary Coupling**: Env Vars: `NODE_ENV`
- **Test Contract**: [`src/components/pwa/ServiceWorkerRegister.test.tsx`](../src/components/pwa/ServiceWorkerRegister.test.tsx) (9 tests)

#### [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Interactive unabridged book reader workspace (`BookReaderClient`) orchestrating plain-text (`useBookContent`) and `.epub`/`.html.zip` archive (`useRichBookArchive`) reading, URL coordinate resolution, synced appearance/speech preferences, bookmark/viewport-aware Read Aloud orchestration, and lazy `next/dynamic` secondary drawer/modal orchestration (`preloadReaderDrawers`).
- **Behavioral Invariants (`@invariant`)**:
  - Guard persisted store hydration behind `useHasMounted` for zero SSR mismatch, derive numeric book IDs deterministically from URL path/params or `initialBook`, mount `key={readerKey}` cleanly across edition switches, route `.epub`/`.html.zip` volumes through `useRichBookArchive` + `buildPaginatedRichChapters` synchronous typography pagination, share one memoized `formatReaderDisplayContent` pass between `textToRead` and `canAdjustActivePopoverSelection` while anchoring Read Aloud playback to active silk bookmarks or scroll viewports (`resolveSpeechStartSentenceIndex`, remote `"Bookmark p. X"` jump orchestration, and retained paused speech highlights), mirror preference mutations locally before scheduling debounced cloud sync (`createSyncedPreferenceSetter` / `schedulePreferencesCloudSync`), and code-split the 10 secondary drawers/modals behind `next/dynamic` with open-latch mounting plus online idle and offline download `preloadReaderDrawers()` pre-warming so offline reading remains seamless.
- **Design Rationale (`@rationale`)**:
  - Isolating stateful reader orchestration from static SSR metadata shells and dynamically splitting secondary drawers shrinks initial reader bundle hydration while pre-warming guarantees full offline PWA drawer availability.
- **Governing Decisions (`@adr`)**: [ADR-012](decisions/adr-001-035.md), [ADR-016](decisions/adr-001-035.md), [ADR-018](decisions/adr-001-035.md), [ADR-058](decisions/adr-036-065.md), [ADR-068](decisions/adr-066-079.md), [ADR-089](decisions/adr-085-092.md), [ADR-090](decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>), [`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx), [`src/hooks/useOfflineBooks.ts`](../src/hooks/useOfflineBooks.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/BookReaderClient.test.tsx`](../src/components/reader/BookReaderClient.test.tsx) (61 tests)

#### [`src/components/reader/EpubContentRenderer.tsx`](../src/components/reader/EpubContentRenderer.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure React JSX AST renderer translating sanitized `EpubNode[]` trees (`epub-reader.ts`) into styled typography, illustrations, SVG/MathML figures, personal/symposium highlights, `@username` marginalia badges, and TTS sentence spans.
- **Behavioral Invariants (`@invariant`)**:
  - Never emit `dangerouslySetInnerHTML`, raw HTML strings, or `data-archive-path` attributes into the DOM; tag `<svg>`, `<math>`, and `<img>` nodes with `data-epub-nonprose="true"` while excluding `node.nonProse` text from `collectDomProseText()` so character offsets stay 1:1 with annotations and canonical TTS (`resolveHighlightedSentenceSpan` / `splitSliceWithSpeechRange`); apply dark-mode light backing (`bg-[#fcfbf9]`) to raster/vector illustrations; normalize element `id` props with the `epub-` prefix and scope `#epub-...` fragment anchor `scrollIntoView` lookups strictly inside `containerRef.current`.
- **Design Rationale (`@rationale`)**:
  - Rendering sanitized AST nodes directly through `React.createElement` preserves Focus Reader highlights, fellow marginalia, and Read-Aloud parity across `.epub` and `.html.zip` editions with zero XSS surface.
- **Governing Decisions (`@adr`)**: [ADR-018](decisions/adr-001-035.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/EpubContentRenderer.test.tsx`](../src/components/reader/EpubContentRenderer.test.tsx) (5 tests)

#### [`src/components/reader/ReaderAnnotatedProse.tsx`](../src/components/reader/ReaderAnnotatedProse.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Wrapper-free plain-text prose renderer (`ReaderAnnotatedProse`) and archival chapter header (`ReaderSectionBanner`) for Focus Reader and 3D curl overlay sheets.
- **Behavioral Invariants (`@invariant`)**:
  - Emit plain text nodes and inline `<mark>` highlight/TTS spans directly inside `[data-testid="reader-content-body"]` (zero outer wrapper elements when plain text has no active speech/annotation highlights), isolate overlay preview DOM (`isOverlayPreview`) from interactive click handlers, resolve spoken sentences canonically via `resolveHighlightedSentenceSpan` / `splitSliceWithSpeechRange` across wrapped prose and personal/fellow annotations, and preserve exact character slicing for `computeAnnotationSpans`.
- **Design Rationale (`@rationale`)**:
  - Keeping rendered plain text wrapper-free preserves 1:1 character offsets for `Range.getClientRects()` bookmark row positioning, text-selection anchors, and canonical TTS narration spans.
- **Governing Decisions (`@adr`)**: [ADR-018](decisions/adr-001-035.md), [ADR-019](decisions/adr-001-035.md), [ADR-068](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderAnnotatedProse.test.tsx`](../src/components/reader/ReaderAnnotatedProse.test.tsx) (7 tests)

#### [`src/components/reader/ReaderDrawerShell.tsx`](../src/components/reader/ReaderDrawerShell.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Portaled theme-aware reader drawer frame (`ReaderDrawerShell`) wrapping backdrop click, focus trapping (`useDialogFocusTrap`), and mobile sheet swipe dismissal.
- **Behavioral Invariants (`@invariant`)**:
  - Gate portal rendering behind `useHasMounted`, clamp/clean up active drag gesture listeners on unmount, and synchronize the active `role` (`'region'` or `'dialog'`) and `onClose` ref without forcing transition resets.
- **Design Rationale (`@rationale`)**:
  - Unifying reader overlay portaling, focus trapping, and touch-sheet dismissal prevents z-index stacking bugs and duplicate drag physics across TOC, search, settings, and annotation drawers.
- **Governing Decisions (`@adr`)**: [ADR-012](decisions/adr-001-035.md), [ADR-058](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 6 runtime, 0 type-only ([`src/components/reader/ReaderAnnotationsDrawer.tsx`](../src/components/reader/ReaderAnnotationsDrawer.tsx), [`src/components/reader/ReaderControls.tsx`](../src/components/reader/ReaderControls.tsx), [`src/components/reader/ReaderLanguageDrawer.tsx`](../src/components/reader/ReaderLanguageDrawer.tsx), [`src/components/reader/ReaderSearchDrawer.tsx`](../src/components/reader/ReaderSearchDrawer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderDrawerShell.test.tsx`](../src/components/reader/ReaderDrawerShell.test.tsx) (12 tests)

#### [`src/components/reader/ReaderErrorView.tsx`](../src/components/reader/ReaderErrorView.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader error, regional `HTTP 451` legal restriction, and non-plain-text archive fallback notice component (`ReaderErrorView`).
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate `LegalRestrictionError` (`HTTP 451`) before `contentFormat !== 'txt'` archive notices so legally blocked `.epub`/`.html.zip` books render `reader-legal-restriction-view` instead of download prompts; render `reader-format-notice` with safe `/api/books/content?id=...&type=epub|html_zip` download links when rich fallback UI requires archive notice rendering (or unavailable notice for `'none'`), render `reader-legal-restriction-view` with restricting author/projected PD telemetry on `LegalRestrictionError`, and provide retry + library return controls on network/offline errors.
- **Design Rationale (`@rationale`)**:
  - Surfacing distinct legal-compliance, missing-format, and transient-error recovery paths keeps Core Principle 2 copyright enforcement transparent to readers.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-084](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/components/reader/ReaderErrorView.test.tsx`](../src/components/reader/ReaderErrorView.test.tsx) (8 tests)

#### [`src/components/reader/ReaderPageCurlOverlay.tsx`](../src/components/reader/ReaderPageCurlOverlay.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Reusable Framer Motion diagonal corner-peel and cylindrical paper-back curl overlay (`ReaderPageCurlOverlay`) shared by `ReaderSurface` (both triggered clicks and live finger-scrubbed tactile curls) and `AccountTypographySubPanel`.
- **Behavioral Invariants (`@invariant`)**:
  - Isolate all curl clipping and cylindrical paper transforms inside `aria-hidden="true"`, `pointer-events-none`, `isolate` overlay layers (`z-0 isolate` `underlayContent` < `z-10` `sheet` < `z-20` `flap`) so live reader DOM and `<article>` bounding rects remain completely untransformed (`transform: none`) and inner `z-10` prose blocks in `underlayContent` cannot paint above the peeling sheet or flap, clamp vertical reader flow inside the visible viewport via `translateY(-outgoingScrollTop)` whenever `variant === 'reader' && outgoingScrollTop > 0` across both `outgoing-peel` and `incoming-unfurl` curls, render non-interactive (`pointer-events-none`) bookmark ribbon indicators (`reader-curl-underlay-bookmark` / `reader-curl-sheet-bookmark`) when `variant === 'reader'` and `underlayBookmarkRow > 0` / `outgoingBookmarkRow > 0`, keep the curled reverse-paper flap 100% opaque (`opacity: 1`) across active turn progression with sub-pixel fold seam overlap so underlying text never bleeds through, compute direction/vertical-anchor-aware (`externalAnchorY` / `rawAnchorY`) 6-point fold paths strictly from Framer Motion `MotionValue`s (`0` React re-renders per drag frame), and skip self-driving auto `animate()` timers when `externalProgress` governs lifecycle.
- **Design Rationale (`@rationale`)**:
  - Driving `progress` and vertical touch anchor (`externalAnchorY` / `rawAnchorY`) `MotionValue`s through `computeCurlGeometryPaths` yields responsive finger-following corner peels, tapered conical flaps, and optional `underlayContent` page previews without shifting bookmark layout coordinates.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/account/AccountTypographySubPanel.tsx`](../src/components/account/AccountTypographySubPanel.tsx), [`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderPageCurlOverlay.test.tsx`](../src/components/reader/ReaderPageCurlOverlay.test.tsx) (3 tests)

#### [`src/components/reader/ReaderSurface.tsx`](../src/components/reader/ReaderSurface.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Core Focus Reader reading viewport orchestrating theme palettes, fluid typography (`READER_FONT_FAMILY_CLASS`), plain-text (`ReaderAnnotatedProse`) and rich-archive (`EpubContentRenderer`) rendering, pre-paint scroll/bookmark restoration, safe-band Read Aloud auto-scrolling and lazy viewport-offset metrics (`onRegisterViewportMetricsGetter`), synchronous render-phase 3D curl state (`ReaderPageCurlOverlay` / `.animate-page-turn`), and cohesive delegation to `useHighlightAdjustSession`, `useRowBookmarkController`, `useReaderTextSelection`, and `ReaderSectionBanner`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep live `<article>`, `contentBodyRef`, and `ReaderRowBookmark` completely free of CSS 3D/scale transforms (`transform: none`) across `'3d'`, `'fade'`, and `'off'` modes so `getBoundingClientRect()` and `Range.getClientRects()` layout resolution never warps bookmark rows; delegate optional `richNodes?: EpubNode[]` pages to `EpubContentRenderer` while skipping `[data-epub-nonprose="true"]` during text selection/bookmark-row geometry and coercing `'3d'` page transitions to `'fade'` on rich archive pages; record pre-flip `scrollTop` per `${activeChapterIndex}:${chapterPage}` inside a layout-scoped, LRU-bounded `pageScrollTopCacheRef` (`100` entries, purged cleanly after mount when font/layout props change) and execute paginated pre-paint `useLayoutEffect` restoration keyed by `${activeChapterIndex}:${chapterPage}:${currentPageText.length}` (cached `scrollTop` first, then `resolveTextRowSpan` bookmark centering when `bookmarkRow > 0`, then `!bookmarkText` `top: 0` reset) so Frame 1 settles without post-paint flicker or jumps; delegate both triggered clicks and finger-scrubbed tactile `'3d'` curls (`scrubProgress`, `scrubAnchorY`, velocity-scaled settlement, read-only `prevPagePreview`/`nextPagePreview` with `pageScrollTopCacheRef`-first / `prevPageBookmarkRow`-fallback `incoming-unfurl` offsets, `outgoingBookmarkRow` preview badges, `underlayHighlightedSentence: undefined` isolation on forward underlays, and annotated snapshot/underlay previews isolated under `isOverlayPreview: true` without duplicate `data-annotation-id` anchors or interactive test IDs) exclusively to a viewport-pinned `sticky` `ReaderPageCurlOverlay` preserving `outgoingScrollTop` and suppressing duplicate post-commit flips (updating `hasRenderVisualsChanged` only when `effectiveTransition === '3d' && readingMode === 'paginated'` and cleaning up nested annotation highlight timers on unmount); keep Read Aloud's active `[data-testid="speech-highlight"]` inside the safe visible band above `ReaderSpeechBar` (`useLayoutEffect` commit registration for `onRegisterViewportMetricsGetter`, `resolveFirstVisibleSourceOffset` + smooth auto-scroll guarded by `!isFlipping3d && !isDraggingBookmark && !targetAnnotationId && !adjustingAnnotation && mainEl.clientHeight > 0 && markRect.height > 0` while honoring `usePrefersReducedMotion`); allow horizontal drag/curl initiation over `<mark>` highlights while suppressing trailing swipe clicks (`lastTouchSwipeAtRef`) so tap-and-release still opens annotation popovers; cancel active curls immediately when bookmark interaction, pinch, selection, or `touchcancel` occurs; downgrade `'3d'` to `'fade'` in continuous `'scroll'` mode; and honor OS `prefers-reduced-motion: reduce` to `'off'`.
- **Design Rationale (`@rationale`)**:
  - Keeping interactive prose and margin geometry untransformed gives `3D Flip` 1:1 bookmark layout parity with `Fade` and `Off`, pre-paint `useLayoutEffect` scroll positioning prevents visual jumps during page turns and backward bookmark restores, gating visual-change re-renders to 3D paginated mode avoids double-renders on every spoken TTS sentence, and purging layout-reflow scroll caches prevents stale pixel offsets after typography changes.
- **Governing Decisions (`@adr`)**: [ADR-001](decisions/adr-001-035.md), [ADR-018](decisions/adr-001-035.md), [ADR-019](decisions/adr-001-035.md), [ADR-068](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderSurface.test.tsx`](../src/components/reader/ReaderSurface.test.tsx) (46 tests)

#### [`src/components/ui/AmbientSanctuaryGlow.tsx`](../src/components/ui/AmbientSanctuaryGlow.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared decorative ambient corner-illumination primitive (`AmbientSanctuaryGlow`, `AmbientSanctuaryTone`, `AmbientSanctuaryScale`, `AMBIENT_GLOW_TONES`, `AMBIENT_GLOW_SCALES`) for standalone Bookarium focal cards and hero stages.
- **Behavioral Invariants (`@invariant`)**:
  - Render exclusively non-interactive (`aria-hidden="true"`, `pointer-events-none`) borderless radial `blur-3xl` glow layers derived from `AMBIENT_GLOW_TONES` and `AMBIENT_GLOW_SCALES`, clipped cleanly inside parent boundaries (`rounded-[inherit]`) without allocating timers, listeners, or runtime storage.
- **Design Rationale (`@rationale`)**:
  - Consolidating diagonal corner glow washes into a single semantic component eliminates inline class duplication across hero and sanctuary containers while preserving flat, crisp surfaces for repeating grids and reader prose.
- **Governing Decisions (`@adr`)**: [ADR-033](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/app/(app)/error.tsx`](<../src/app/(app)/error.tsx>), [`src/app/(app)/not-found.tsx`](<../src/app/(app)/not-found.tsx>), [`src/app/(public)/error.tsx`](<../src/app/(public)/error.tsx>), [`src/app/(public)/not-found.tsx`](<../src/app/(public)/not-found.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/AmbientSanctuaryGlow.test.tsx`](../src/components/ui/AmbientSanctuaryGlow.test.tsx) (3 tests)

#### [`src/components/ui/Button.tsx`](../src/components/ui/Button.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Polymorphic accessible button primitive (`Button`) supporting `ButtonVariant` and `ButtonSize` design tokens alongside loading state disablement.
- **Behavioral Invariants (`@invariant`)**:
  - Lock interactive clicks (`disabled || isLoading`) while preserving hover tooltips (`disabled:cursor-not-allowed` + `enabled:hover:*` without `disabled:pointer-events-none`), suppress loading spinner motion under `motion-reduce:animate-none`, forward refs safely across polymorphic `as` targets, and render deterministic Tailwind styling via `cn`.
- **Design Rationale (`@rationale`)**:
  - Keeping button variants, focus-visible rings, and loading locks in one isolated `src/components/ui/` primitive guarantees uniform WCAG focus styling across forms, modals, and toolbars without coupling UI atoms to stores or app routes.
- **Governing Decisions (`@adr`)**: [ADR-079](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 54 runtime, 0 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/error.tsx`](<../src/app/(app)/error.tsx>), [`src/app/(app)/not-found.tsx`](<../src/app/(app)/not-found.tsx>), [`src/app/(public)/error.tsx`](<../src/app/(public)/error.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Button.test.tsx`](../src/components/ui/Button.test.tsx) (6 tests)

#### [`src/components/ui/ConfirmActionModal.tsx`](../src/components/ui/ConfirmActionModal.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared warning/primary confirmation dialog (`ConfirmActionModal`) built atop `<Modal>` for collection removals, session revocations, offline deletes, and account confirmations.
- **Behavioral Invariants (`@invariant`)**:
  - Compose `<Modal>` with transparent backdrop override (`bg-transparent backdrop-blur-none`), support optional semantic `heading` banners, `tone?: 'destructive' | 'primary'` styling, and async `isLoading` lockstates (disabling Cancel and displaying spinner feedback on Confirm) while keeping buttons explicitly typed (`type="button"`) with caller `buttonSize` and explicit test IDs.
- **Design Rationale (`@rationale`)**:
  - Centralizing warning/primary confirmation typography, async loading locks, and backdrop pass-through prevents duplicate confirmation modal markup across cards, drawers, and account dialogs.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/components/account/AccountGuestWorkspace.tsx`](../src/components/account/AccountGuestWorkspace.tsx), [`src/components/account/AccountIdentityCard.tsx`](../src/components/account/AccountIdentityCard.tsx), [`src/components/account/AccountNarrationSubPanel.tsx`](../src/components/account/AccountNarrationSubPanel.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/ConfirmActionModal.test.tsx`](../src/components/ui/ConfirmActionModal.test.tsx) (2 tests)

#### [`src/components/ui/CursorTooltip.tsx`](../src/components/ui/CursorTooltip.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Cursor-tracking portal tooltip (`CursorTooltip`), cross-component `BOOK_LINK_COPIED_EVENT` clipboard feedback (`copyBookLinkToClipboard`, `handleCopyBookLinkClick`, `CopyBookLinkIndicator`, `CopyBookLinkBlock`), and global `[title]`/`[data-tooltip]` delegate (`GlobalTitleTooltip`).
- **Behavioral Invariants (`@invariant`)**:
  - Skip hover delegation on coarse non-hover devices (`(hover: none)`), honor `[data-cursor-tooltip-zone="true"]` opt-outs, restore stashed `[data-original-title]` attributes safely before unmount/clear, construct share links exclusively via `buildBookShareUrl`, and clamp viewport flips against `window.innerWidth`/`window.innerHeight`.
- **Design Rationale (`@rationale`)**:
  - Upgrading native OS `title` hints and syncing copy indicators cleanly in one portal prevents parent overflow clipping and stale browser tooltips across interactive bookshelves and citation cards.
- **Governing Decisions (`@adr`)**: [ADR-079](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/app/providers.tsx`](../src/app/providers.tsx), [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx), …)
- **Cross-Boundary Coupling**: Signals: emits `CustomEvent:bookarium:book-link-copied`; listens `CustomEvent:bookarium:book-link-copied`
- **Test Contract**: [`src/components/ui/CursorTooltip.test.tsx`](../src/components/ui/CursorTooltip.test.tsx) (10 tests)

#### [`src/components/ui/Input.tsx`](../src/components/ui/Input.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible form and search input primitive (`Input`, `InputProps`) supporting optional leading `icon`, `onClear` / `showClear` actions, `rightAdornment`, `containerTestId`, and opt-in `TypewriterInput` animated placeholders (`typewriterPlaceholder`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve backwards-compatible modal defaults under `variant="default"`, isolate `variant="search"` inputs from modal height/background/ring overrides via `extractSafeOverlayTypography` so opaque backgrounds and borders never bleed into `TypewriterPlaceholder` overlays, forward native refs directly to `<input>`, and keep `src/components/ui/**` free of store, app, or presentation imports.
- **Design Rationale (`@rationale`)**:
  - Centralizing ref-forwarded clearable inputs and sanitized typewriter overlays across auth, profile, shelf-management, collection toolbars, and themed reader drawers eliminates duplicate wrapper state and Sepia/Dark contrast bugs without breaking existing callers.
- **Governing Decisions (`@adr`)**: [ADR-008](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/account/AccountPasswordFormCard.tsx`](../src/components/account/AccountPasswordFormCard.tsx), [`src/components/account/AccountPublicProfileSection.tsx`](../src/components/account/AccountPublicProfileSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/account/symposium/ReaderCircleSubTab.tsx`](../src/components/account/symposium/ReaderCircleSubTab.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Input.test.tsx`](../src/components/ui/Input.test.tsx) (5 tests)

#### [`src/components/ui/Modal.tsx`](../src/components/ui/Modal.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible portal modal shell (`Modal`, `ModalProps`) rendering backdrop blur, `role="dialog"`, header/surface style overrides (`headerClassName`, `surfaceClassName`), and `useDialogFocusTrap` keyboard isolation.
- **Behavioral Invariants (`@invariant`)**:
  - Return `null` cleanly during SSR (`typeof document === 'undefined'`), mount into `document.body` via `createPortal` with `aria-modal="true"`, `data-no-swipe`, `text-inherit` heading cascading, `backdrop-blur-xs`, and `useDialogFocusTrap` Escape/focus management whenever `isOpen` is active.
- **Design Rationale (`@rationale`)**:
  - Isolating portal mounting, focus trapping, and swipe-blocking inside one shared dialog primitive prevents keyboard focus leaks and tactile view-swipe collisions across reader and account modals.
- **Governing Decisions (`@adr`)**: [ADR-079](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/components/account/AccountDeleteModal.tsx`](../src/components/account/AccountDeleteModal.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/bookshelf/ReadingStatusSelector.tsx`](../src/components/bookshelf/ReadingStatusSelector.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../src/components/presentation/DownloadDrawer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Modal.test.tsx`](../src/components/ui/Modal.test.tsx) (9 tests)

#### [`src/components/ui/SegmentedControl.tsx`](../src/components/ui/SegmentedControl.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Generic typed segmented toggle button bar (`SegmentedControl`) shared across catalog toolbars, preferences, share modals, and reader controls.
- **Behavioral Invariants (`@invariant`)**:
  - Expose `role` (defaulting to `'group'` when `ariaLabel` is supplied) and optional `aria-pressed` selection state on every option `<button>`, delegating custom fuzzy equality via `isSelected` without owning hidden selection state, and optionally flipping between the two options on active-segment click when `toggleOnActiveClick` is enabled for a binary pair (`options.length === 2`).
- **Design Rationale (`@rationale`)**:
  - Centralizing pill-group accessibility attributes and selection class dispatch eliminates diverging button-group implementations across interactive surfaces.
- **Governing Decisions (`@adr`)**: [ADR-058](decisions/adr-036-065.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/account/AccountTypographySubPanel.tsx`](../src/components/account/AccountTypographySubPanel.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../src/components/compendium/CompendiumArchivePanels.tsx), [`src/components/compendium/CompendiumFilterDrawer.tsx`](../src/components/compendium/CompendiumFilterDrawer.tsx), [`src/components/presentation/BookGrid.tsx`](../src/components/presentation/BookGrid.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/SegmentedControl.test.tsx`](../src/components/ui/SegmentedControl.test.tsx) (3 tests)

#### [`src/components/ui/Select.tsx`](../src/components/ui/Select.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible forwarded-ref native `<select>` UI primitive (`Select`) with optional decorative icon/chevron slots.
- **Behavioral Invariants (`@invariant`)**:
  - Return a bare `<select>` node with zero wrapper `<div>` elements whenever `leftIcon`, `rightChevron`, and `wrapperClassName` are omitted, forwarding `ref` and native HTML select attributes directly.
- **Design Rationale (`@rationale`)**:
  - Avoiding unrequested wrapper elements preserves exact flex-item and inline layout geometry in tight toolbars while still allowing icon-adorned selects where explicitly requested.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/account/AccountNarrationSubPanel.tsx`](../src/components/account/AccountNarrationSubPanel.tsx), [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/CollectionSortDropdown.tsx`](../src/components/presentation/CollectionSortDropdown.tsx), [`src/components/presentation/LanguageSelector.tsx`](../src/components/presentation/LanguageSelector.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Select.test.tsx`](../src/components/ui/Select.test.tsx) (2 tests)

#### [`src/components/ui/Skeleton.tsx`](../src/components/ui/Skeleton.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible, theme-aware placeholder loading primitive (`Skeleton`, `SkeletonProps`) respecting `prefers-reduced-motion`.
- **Behavioral Invariants (`@invariant`)**:
  - Render pure presentational markup (`aria-hidden="true"` by default) with zero store, hook, or feature imports, pairing Light/Sepia/Dark muted surfaces with `animate-pulse motion-reduce:animate-none`.
- **Design Rationale (`@rationale`)**:
  - Centralizing skeleton pulse styling and reduced-motion suppression eliminates duplicated shimmer utility drift across workspace, sanctuary, and reader loading states.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/app/(app)/u/[username]/page.tsx`](<../src/app/(app)/u/[username]/page.tsx>), [`src/components/account/AccountActiveSessionsCard.tsx`](../src/components/account/AccountActiveSessionsCard.tsx), [`src/components/account/AccountHabitsCard.tsx`](../src/components/account/AccountHabitsCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Skeleton.test.tsx`](../src/components/ui/Skeleton.test.tsx) (2 tests)

#### [`src/components/ui/ThemeIcon.tsx`](../src/components/ui/ThemeIcon.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure theme-mode icon primitive (`ThemeIcon`) mapping `'light'`, `'sepia'`, and `'dark'` to Day/Coffee/Moon Lucide icons with contrast-tuned tones (`'cycle'`, `'surface'`, `'surface-light'`, `'monochrome'`).
- **Behavioral Invariants (`@invariant`)**:
  - Render tone-specific contrast classes (omitting color accents in `'monochrome'` mode) and forward optional `ariaHidden` without owning or mutating theme store state.
- **Design Rationale (`@rationale`)**:
  - Decoupling theme iconography and contrast rules prevents visual drift across navbar toggles, monochrome share pills, and reader appearance controls.
- **Governing Decisions (`@adr`)**: [ADR-055](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx), [`src/components/presentation/Navbar.tsx`](../src/components/presentation/Navbar.tsx), [`src/components/profile/ProfileShareModal.tsx`](../src/components/profile/ProfileShareModal.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/ThemeIcon.test.tsx`](../src/components/ui/ThemeIcon.test.tsx) (1 test)


### Layer: Config & Type Contracts (12 Contracted)

#### [`next.config.ts`](../next.config.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Next.js application security headers, strict fallback Content-Security-Policy (paired with per-request nonces in `src/proxy.ts`), zero-remote image allowlist, and collection view rewrites.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `poweredByHeader: false`, `X-Frame-Options: DENY`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`, `worker-src 'self' blob:`, `img-src 'self' data: blob:`, zero `'unsafe-inline'` in `script-src` on `/(.*)`, path-scoped `publicIsrCspHeader` (`script-src 'self' 'unsafe-inline'`) strictly on the 6 zero-auth read-only `(public)` hub prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`), strip `'unsafe-eval'` outside `isDev`, emit `Cross-Origin-Resource-Policy: cross-origin` + `s-maxage=604800` on static `/og/site.png`, emit `no-store`/`no-referrer` headers on `/auth/verify`, and emit HSTS (`max-age=63072000`) in production builds while locking `images.remotePatterns` to `[]` and setting `experimental.globalNotFound`, `staticGenerationMaxConcurrency: 4`, and `staticGenerationRetryCount: 2` for dual root layouts and build-time Supabase pool pacing.
- **Design Rationale (`@rationale`)**:
  - Enforcing strict security headers and a zero-`'unsafe-inline'` fallback CSP on `/(.*)` blocks XSS, clickjacking, MIME sniffing, and external cover hotlinking across all authenticated/interactive routes (`(app)` layered with per-request `'nonce-...' 'strict-dynamic'` via `src/proxy.ts`), while narrowly scoping `publicIsrCspHeader` to cookie-free read-only `(public)` discovery hubs unlocks 24h Vercel Edge ISR HTML caching.
- **Governing Decisions (`@adr`)**: [ADR-021](decisions/adr-001-035.md), [ADR-022](decisions/adr-001-035.md), [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-092](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Env Vars: `BOOKARIUM_REPO_URL`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_SUPABASE_URL`, `NODE_ENV`
- **Test Contract**: [`scripts/lib/sast-validators.test.ts`](../scripts/lib/sast-validators.test.ts) (28 tests)

#### [`src/config/annotation-tokens.ts`](../src/config/annotation-tokens.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Authoritative 7-color archival highlight token registry (`ANNOTATION_COLOR_CONFIG`, `ANNOTATION_COLOR_LIST`), multi-color filter badge styling (`ALL_COLORS_FILTER_BADGE`), pinned bookmark theme tokens (`BOOKMARK_DRAWER_TOKEN`), and Symposium Fellow notebook card tokens (`FELLOW_NOTEBOOK_CARD_TOKEN`).
- **Behavioral Invariants (`@invariant`)**:
  - Derive `ANNOTATION_COLOR_LIST` directly from `ANNOTATION_COLOR_CONFIG` across every `HighlightColor` key, keep each `cardTintHex` `#rrggbb` color synchronized with `.notebook-card-tint` Light/Sepia/Dark `color-mix()` gradients in `src/app/globals.css`, and keep all 7 Light/Sepia/Dark highlighter surfaces distinct from `BOOKMARK_DRAWER_TOKEN` primary leather tones and `FELLOW_NOTEBOOK_CARD_TOKEN` outside `ANNOTATION_COLOR_CONFIG`.
- **Design Rationale (`@rationale`)**:
  - Single-source token configuration keeps reader `<mark>` styles, hover selections, adjust-handle overlap rings, notebook card corner washes, and notebook color swatches synchronized without hardcoding color lists in components.
- **Governing Decisions (`@adr`)**: [ADR-019](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/components/presentation/NotebookQuoteCard.tsx`](../src/components/presentation/NotebookQuoteCard.tsx), [`src/components/presentation/notebook/NotebookFilterStrip.tsx`](../src/components/presentation/notebook/NotebookFilterStrip.tsx), [`src/components/presentation/notebook/QuickColorSwatchPopover.tsx`](../src/components/presentation/notebook/QuickColorSwatchPopover.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../src/components/reader/EpubContentRenderer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/annotation-tokens.test.ts`](../src/config/annotation-tokens.test.ts) (6 tests)

#### [`src/config/api-endpoints.ts`](../src/config/api-endpoints.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Single-source internal Next.js App Router API route path registry (`API_ENDPOINTS`).
- **Behavioral Invariants (`@invariant`)**:
  - Expose immutable `as const` relative `/api/*` endpoint paths (`INTERNAL_API_BOOKS`, `INTERNAL_API_TAXONOMIES`, `INTERNAL_API_CONTENT`) with zero external Project Gutenberg or third-party host URLs.
- **Design Rationale (`@rationale`)**:
  - Centralizing internal API proxy paths guarantees consistent client fetches and strictly routes text/cover delivery through self-hosted `/api/books/content` Cloudflare R2 handlers.
- **Governing Decisions (`@adr`)**: [ADR-007](decisions/adr-001-035.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: 9 runtime, 0 type-only ([`src/components/reader/ReaderErrorView.tsx`](../src/components/reader/ReaderErrorView.tsx), [`src/hooks/queries/useBookContent.ts`](../src/hooks/queries/useBookContent.ts), [`src/hooks/queries/useBooks.ts`](../src/hooks/queries/useBooks.ts), [`src/hooks/queries/useCatalogTaxonomies.ts`](../src/hooks/queries/useCatalogTaxonomies.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/api-endpoints.test.ts`](../src/config/api-endpoints.test.ts) (1 test)

#### [`src/config/featured-books.ts`](../src/config/featured-books.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Bundled 27-classic masterwork anthology (`FEATURED_HERO_BOOKS`, `FEATURED_HERO_ID_SET`), hourly/daily spotlight selectors (`selectHourlyHeroFromPool`, `selectDailyClassicFromPool`), and cold fallback lifespan/passage helpers.
- **Behavioral Invariants (`@invariant`)**:
  - Filter every pool selection strictly through `isBookPublicDomainInJurisdiction` and `quotes.length > 0`, preserve deterministic `ssrMatch` -> `FEATURED_HERO_ID_SET` 12-hour sliding-cache guardrails without colliding `heroBookId` against `selectDailyClassicFromPool`, and wrap fallback items via `toFallbackHeroWithRawBook`.
- **Design Rationale (`@rationale`)**:
  - Bundling curated fallback classics with verified contributor lifespans enables zero-network offline previews, avoids SSR-to-client quote swaps, and heals missing database author dates deterministically.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-070](decisions/adr-066-079.md), [ADR-074](decisions/adr-066-079.md), [ADR-086](decisions/adr-085-092.md)
- **AST Blast Radius**: 18 runtime, 2 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/metadata-cache.ts`](../src/app/api/books/content/metadata-cache.ts), [`src/app/sitemap.ts`](../src/app/sitemap.ts), [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../src/components/presentation/HeroFeaturedBook2DCard.tsx) *(type)*, [`src/components/presentation/HeroFeaturedBook3D.tsx`](../src/components/presentation/HeroFeaturedBook3D.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/featured-books.test.ts`](../src/config/featured-books.test.ts) (14 tests)

#### [`src/config/reader-config.ts`](../src/config/reader-config.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Immutable Focus Reader typography/brightness limits (`READER_FONT_CONFIG`), tactile swipe/pinch/curl/tap thresholds (`READER_GESTURE_CONFIG`), page-turn animation timings/options (`READER_PAGE_TRANSITION_CONFIG`), adaptive baseline resolvers (`resolveDefaultReaderFontSize`, `resolveDefaultPageTransition`), and interactive curl math (`resolveInteractiveCurlSpanPx`, `shouldCommitInteractiveCurl`, `resolveCurlSettleDurationSec`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `READER_FONT_CONFIG`, `READER_GESTURE_CONFIG`, and `READER_PAGE_TRANSITION_CONFIG` authoritative across stores, gestures, and surfaces, evaluate tactile curl commit/snap-back thresholds consistently through shared pure helpers, and fall back safely to `DEFAULT_SIZE` and `DEFAULT_TRANSITION` during SSR or unrecognized hardware tiers.
- **Design Rationale (`@rationale`)**:
  - Concentrating typography bounds, gesture ergonomics, page-turn defaults, and tactile scrub math in one pure config prevents store presets, gesture hooks, and reader surfaces from diverging.
- **Governing Decisions (`@adr`)**: [ADR-001](decisions/adr-001-035.md), [ADR-009](decisions/adr-001-035.md), [ADR-018](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx), [`src/components/account/AccountTypographySubPanel.tsx`](../src/components/account/AccountTypographySubPanel.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/reader/ReaderControls.tsx`](../src/components/reader/ReaderControls.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/reader-config.test.ts`](../src/config/reader-config.test.ts) (5 tests)

#### [`src/config/reader-themes.ts`](../src/config/reader-themes.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader surface, chrome, drawer, scrollbar, font-family utility classes, and TTS highlight palettes (`READER_THEMES`, `NEXT_READER_THEME`, `READER_FONT_FAMILY_CLASS`, `getReaderTheme`) across `light`, `sepia`, and `dark` themes.
- **Behavioral Invariants (`@invariant`)**:
  - Maintain complete `ReaderThemeConfig` token sets for all three themes (`light`, `sepia`, `dark`) and degrade cleanly to `READER_THEMES.light` inside `getReaderTheme` for null or unrecognized values.
- **Design Rationale (`@rationale`)**:
  - Centralizing reader theme Tailwind class tokens keeps contrast ratios and high-contrast popovers consistent across all drawers, surfaces, and audio narration states.
- **Governing Decisions (`@adr`)**: [ADR-001](decisions/adr-001-035.md), [ADR-042](decisions/adr-036-065.md)
- **AST Blast Radius**: 27 runtime, 3 type-only ([`src/components/account/AccountTypographySubPanel.tsx`](../src/components/account/AccountTypographySubPanel.tsx), [`src/components/reader/BookReaderClient.tsx`](../src/components/reader/BookReaderClient.tsx), [`src/components/reader/DeleteAnnotationModal.tsx`](../src/components/reader/DeleteAnnotationModal.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../src/components/reader/EpubContentRenderer.tsx), [`src/components/reader/ReaderErrorView.tsx`](../src/components/reader/ReaderErrorView.tsx) *(type)*, [`src/components/reader/ReaderLoadingView.tsx`](../src/components/reader/ReaderLoadingView.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/reader-themes.test.ts`](../src/config/reader-themes.test.ts) (4 tests)

#### [`src/config/routes.ts`](../src/config/routes.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Single source of truth (`ROUTES`) for static navigation views, legal pages (`PRIVACY`, `TERMS`, `COPYRIGHT`), indexable discovery hubs (`GENRES`, `GENRE`, `GENRE_PAGE`, `COLLECTIONS`, `COLLECTION`, `COLLECTION_PAGE`, `AUTHORS`, `AUTHOR`, `ERAS`, `ERA`, `POPULAR`, `POPULAR_PAGE`, `LANGUAGE`, `COMPENDIUM`, `COMPENDIUM_AUTHOR`, `COMPENDIUM_BOOK`), parameterized reader/sanctuary builders (`READ`, `PUBLIC_PROFILE`), clean image gateways (`COVER_ASSET`, `OG_BOOK_CARD`, `OG_SITE_CARD`), and internal API routes (`API_BOOKS`, `API_TAXONOMIES`, `API_CONTENT`, `API_PROFILE_CARD`).
- **Behavioral Invariants (`@invariant`)**:
  - Normalize and URL-encode handles and hub params in `PUBLIC_PROFILE`, `GENRE`, `COLLECTION`, `AUTHOR`, `ERA`, `LANGUAGE`, `COMPENDIUM_AUTHOR`, and `COMPENDIUM_BOOK`, bound paginated route builders cleanly, keep `/covers/<id>.jpg`, `/og/books/<id>.png`, and `/og/site.png` synchronized with root crawler handlers, and map `'catalog'` cleanly to `'/'` inside `VIEW`.
- **Design Rationale (`@rationale`)**:
  - Centralizing route templates prevents broken internal links across App Router transitions, crawlers, discovery hubs, share cards, and ESLint open-redirect exemptions (`no-tainted-request-sink`).
- **Governing Decisions (`@adr`)**: [ADR-016](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-090](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 74 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/auth/verify/page.tsx`](<../src/app/(app)/auth/verify/page.tsx>), [`src/app/(app)/compendium/layout.tsx`](<../src/app/(app)/compendium/layout.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/routes.test.ts`](../src/config/routes.test.ts) (5 tests)

#### [`src/config/site-config.ts`](../src/config/site-config.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Canonical site identity constants (`SITE_CONFIG`), origin/repository/User-Agent resolvers, scholar bio length bounds (`SCHOLAR_BIO_MAX_LENGTH`), and `STORAGE_KEYS` registry.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `http:`/`https:` scheme allowlists inside `normalizeSiteOrigin`, resolve canonical origins deterministically without exposing server-only `VERCEL_PROJECT_PRODUCTION_URL` in browser execution inside `resolveSiteUrl`, and construct descriptive `buildDescriptiveUserAgent` headers without hardcoding personal secrets or leaking `GUTENBERG_CONTACT_EMAIL` when omitted.
  - Keep `STORAGE_KEYS` entries authoritative across persisted stores, SSR cookies (`AUTH_HINT`, `THEME`, `CLIENT_IP_SYNC`), and Rule 9 device cleanup markers (`PENDING_STORE_CLEANUP`).
- **Design Rationale (`@rationale`)**:
  - Centralizing canonical URLs, User-Agent construction, and storage keys prevents split-brain SSR/CSR origin drift, unencrypted scheme leaks, and broken localStorage key references across stores and layouts.
- **Governing Decisions (`@adr`)**: [ADR-005](decisions/adr-001-035.md), [ADR-016](decisions/adr-001-035.md), [ADR-042](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-090](decisions/adr-085-092.md)
- **AST Blast Radius**: 61 runtime, 0 type-only ([`src/app/(app)/compendium/layout.tsx`](<../src/app/(app)/compendium/layout.tsx>), [`src/app/(app)/copyright/layout.tsx`](<../src/app/(app)/copyright/layout.tsx>), [`src/app/(app)/copyright/page.tsx`](<../src/app/(app)/copyright/page.tsx>), [`src/app/(app)/layout.tsx`](<../src/app/(app)/layout.tsx>), …)
- **Cross-Boundary Coupling**: Env Vars: `BOOKARIUM_REPO_URL`, `GUTENBERG_CONTACT_EMAIL`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `NEXT_PUBLIC_LEGAL_CONTACT_FORM`, `NEXT_PUBLIC_SITE_URL`
- **Test Contract**: [`src/config/site-config.test.ts`](../src/config/site-config.test.ts) (6 tests)

#### [`src/config/views.config.ts`](../src/config/views.config.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Primary view navigation config (`NAV_ITEMS`, `NAVBAR_VIEW_CONFIG`), collection view strategies (`VIEW_CONTENT_CONFIG`), and search bar typewriter presets (`TypewriterPlaceholderConfig`, `CATALOG_SEARCH_TYPEWRITER`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`, `READER_SEARCH_TYPEWRITER`, `READER_TOC_TYPEWRITER`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `NAV_ITEMS` view keys and `VIEW_CONTENT_CONFIG` strategies declarative without hardcoded dynamic counts, include `#ID` as a cycling keyword across every global and personal collection typewriter preset (`CATALOG_SEARCH_TYPEWRITER`, `bookshelf`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`), and supply compact mobile prefixes where desktop prefixes exceed small-screen widths.
- **Design Rationale (`@rationale`)**:
  - Centralizing navigation metadata, view copy strategies, and typewriter placeholder specs eliminates divergent placeholder copy and hardcoded conditional ternaries across pages, toolbars, and mobile drawers.
- **Governing Decisions (`@adr`)**: [ADR-008](decisions/adr-001-035.md), [ADR-079](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md), [ADR-093](decisions/adr-093-110.md)
- **AST Blast Radius**: 10 runtime, 3 type-only ([`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx), [`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/HeroSearch.tsx`](../src/components/presentation/HeroSearch.tsx), [`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx), [`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>) *(type)*, [`src/components/ui/TypewriterPlaceholder.tsx`](../src/components/ui/TypewriterPlaceholder.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/views.config.test.ts`](../src/config/views.config.test.ts) (6 tests)

#### [`src/types/accolades.types.ts`](../src/types/accolades.types.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Canonical TypeScript contracts (`AccoladeId`, `AccoladeTier`, `AccoladeCategory`, `AccoladeDefinition`, `UnlockedAccolade`, `AccoladeProgress`, `AccoladeEvaluationResult`) for literary accolades and Ex-Libris bookplates.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `AccoladeId`, `AccoladeTier`, and `AccoladeCategory` unions synchronized with `ACCOLADES_CATALOG` and `evaluate` context shapes (`AccoladeEvaluationContext`) across client engines, Supabase serialization, and Account UI views.
- **Design Rationale (`@rationale`)**:
  - Isolating accolade domain types in a pure dependency-free contract module prevents circular dependencies between store persistence, evaluation math, and 3D bookplate components.
- **Governing Decisions (`@adr`)**: [ADR-027](decisions/adr-001-035.md), [ADR-030](decisions/adr-001-035.md), [ADR-080](decisions/adr-080-084.md)
- **AST Blast Radius**: 6 runtime, 4 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/accolades/ExLibrisBookplate.tsx`](../src/components/accolades/ExLibrisBookplate.tsx), [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx), [`src/config/accolades-config.ts`](../src/config/accolades-config.ts), [`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>) *(type)*, [`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`src/types/book.types.ts`](../src/types/book.types.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Core domain TypeScript contracts (`Author`, `BookContentFormat`, `BookPassage`, `CatalogBook`, `CatalogResponse`, `ReadingStatus`, `BookCuration`, `Book`, `LedgerFilter`, `ActiveReadingVolume`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve optional contributor lifespan bounds (`birth_year`, `death_year`) on `Author`, nullable PostgreSQL `copyright` flags and `BookContentFormat` format discriminators on `CatalogBook` and `Book`, and finite progress/bookmark coordinates on `ActiveReadingVolume`.
- **Design Rationale (`@rationale`)**:
  - Keeping provider DTOs (`CatalogBook`) and UI entities (`Book`) strictly typed in one dependency-free contract file enables bidirectional adapters and multi-jurisdictional evaluation without circular imports.
- **Governing Decisions (`@adr`)**: [ADR-036](decisions/adr-036-065.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 0 runtime, 73 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../src/app/(app)/read/[id]/layout.tsx>) *(type)*, [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`src/types/database.types.ts`](../src/types/database.types.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: TypeScript mirror (`Database`, `Json`) of all Supabase PostgreSQL `public` tables, composite PKs, lean JSONB payloads, and `Functions` RPC signatures.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `Database['public']['Tables']` 1:1 with `supabase/schema.sql` (omitting retired `books.{content, media_type, formats}`, duplicated user snapshot columns, and `active_dates` JSONB in favor of `string[]` `DATE[]`) and match all RPC arg/return signatures.
- **Design Rationale (`@rationale`)**:
  - Enforcing compile-time parity between `supabase/schema.sql` (`Pass 5`) and Supabase client queries prevents accidental writes to retired columns from returning PostgREST errors in production.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-084](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: 0 runtime, 35 type-only ([`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>) *(type)*, [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../src/app/(app)/read/[id]/reader-layout-utils.ts>) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_


### Layer: CLI Pipelines & Governance (19 Contracted)

#### [`scripts/approval-gate.js`](../scripts/approval-gate.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Governance pre-commit gate validating `.agents/hooks.json` schema completeness (`preCommit`, `prePush`, `postBuild`), npm script bindings against `package.json`, and static `.husky/pre-commit` hook integrity.
- **Behavioral Invariants (`@invariant`)**:
  - Require non-empty `preCommit`, `prePush`, and `postBuild` arrays inside `.agents/hooks.json`, fail closed (`exit 1`) on any command outside `/^npm\s+(?:run\s+([a-z0-9:_-]+)|test)$/i` or any `npm run <script>` entry absent from `package.json`, and fail closed via `validatePreCommitHookContent` if `.husky/pre-commit` is missing or its stripped non-comment lines contain exit-code masking (`||`, `;`, background `&`, `exit 0`, `set +e`, `true`, negated `!`) or lack anchored unquoted gate invocations for both `approval-gate.js` and `verify-build.js` (`set -e` required when multi-line).
- **Design Rationale (`@rationale`)**:
  - Prevents silent hook bypasses when npm scripts are renamed, `.agents/hooks.json` becomes malformed, or `.husky/pre-commit` loses pre-commit gate bindings.
- **Governing Decisions (`@adr`)**: [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`scripts/eslint-rules/bookarium-security.js`](../scripts/eslint-rules/bookarium-security.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Unified 9-rule Babel/ESLint SAST plugin enforcing SSRF guards, open-redirect sanitization, API rate limiting & per-handler security header parity, cookie flags, client/server isolation, query safety, secret env boundaries, copyright gates, zero tautological tests, and XSS/tabnabbing/`CWE-116` double-escaping sinks.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all 9 rules synchronized cleanly across both IDE ESLint plugin listeners (`rules`) and the standalone zero-IDE Babel AST auditor (`runStandaloneAstSecurityAudit`) scanning `src/`, `scripts/`, `public/sw.js`, and root JS/TS config files (`next.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `postcss.config.mjs`) across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` (reporting parse failures explicitly), including Node HTTP client (`https.get`/`http.get`) and global alias/`OptionalCallExpression` `fetch` checks, strict `{ shell: false }` enforcement & non-`false` `shell:` ban in `scripts/`, `'local-dev-url'` narrow `spawn` arg checks, `setHTMLUnsafe`/`parseHTMLUnsafe` & `DOMParser.parseFromString` allowlisting, `permanentRedirect`/`Location` header & JSX `href`/`src`/`action`/`formAction` sinks, per-handler HOF/specifier API route header & rate-limiter auditing, client/response `{ ...process.env }` guards (without breaking CLI `scripts/`), `CWE-116` chained XML/HTML entity `.replace()` detection, and `process.argv` CLI taint into shell/URL/redirect sinks.
  - Track intra-procedural taint flows across sanitized helper boundaries (`FETCH_SANITIZER_FUNCTIONS`, `REDIRECT_SANITIZER_FUNCTIONS`, `DB_AND_QUERY_SANITIZER_FUNCTIONS`), compound assignments, stale-sanitization evictions, and De Morgan guard checks without reporting false positives on allowlisted wrappers, CLI `--cache-file` flags, or static single-slash client routes.
- **Design Rationale (`@rationale`)**:
  - Sharing one AST rule suite across IDE linting and CI Pass 0.75 guarantees developers catch request-taint, client/server boundary leaks, response header/cookie omissions, entity double-escaping, and weak assertions in real time before commit.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-083](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js), [`scripts/generate-quality-report.js`](../scripts/generate-quality-report.js), [`scripts/verify-build.js`](../scripts/verify-build.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/security-taint-helpers.js`
- **Test Contract**: [`scripts/eslint-rules/bookarium-security.test.ts`](../scripts/eslint-rules/bookarium-security.test.ts) (33 tests)

#### [`scripts/eslint-rules/security-taint-helpers.js`](../scripts/eslint-rules/security-taint-helpers.js)

- **Intended Scope (`@scope`)**: Shared AST node matchers, sanitizer allowlists (`UNIVERSAL_SANITIZER_FUNCTIONS` including `parsePositiveBookId` and `parseBookAssetFileId`), request/CLI taint source detectors, and intra-procedural taint evaluators for `scripts/eslint-rules/bookarium-security.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all sanitizer allowlists, direct taint sources (`detectDirectTaintSource`), sink evaluators (`getNodeSanitizedSinks`, `isSanitizedNode`, `evaluateNodeTaint`), global/alias fetch & recursive pattern helpers (`isFetchCall`, `extractPatternBindingNames`), and polarity-sound validator extractors (`extractUrlValidatorGuardedVars`, `blockAlwaysReturnsOrThrows`) synchronized so IDE linting and Pass 0.75 share identical security boundaries.
- **Design Rationale (`@rationale`)**:
  - Separating pure AST/taint primitives from the 9 ESLint rule definitions in `bookarium-security.js` improves readability and allows direct unit testing of taint propagation and route-param sanitizer recognition.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/eslint-rules/bookarium-security.js`](../scripts/eslint-rules/bookarium-security.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/eslint-rules/security-taint-helpers.test.ts`](../scripts/eslint-rules/security-taint-helpers.test.ts) (6 tests)

#### [`scripts/ingest-catalog.js`](../scripts/ingest-catalog.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Offline SQL starter seed generator compiling idempotent `supabase/seed_books.sql` from `CURATED_CLASSICS` (with `--with-content` live Gutenberg mirror scraping retired under ADR-084).
- **Behavioral Invariants (`@invariant`)**:
  - Retire legacy `--pages=N` Gutendex pagination and `--with-content` Project Gutenberg HTTP text scraping safely while emitting idempotent PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` seed scripts without requiring network credentials for `--dry-run`.
  - Construct dynamic User-Agent headers via `resolveIngestUserAgent` honoring `NEXT_PUBLIC_GITHUB_REPO`, `BOOKARIUM_REPO_URL`, `GITHUB_REPOSITORY`, or site origin fallbacks alongside optional `GUTENBERG_CONTACT_EMAIL`, and emit lean metadata-only `INSERT ... ON CONFLICT DO UPDATE` SQL omitting retired `formats`, `content`, and `media_type` columns.
- **Design Rationale (`@rationale`)**:
  - Gives local developers and fresh Supabase installs clean curated catalog metadata SQL seeds aligned with `public.books` lifespan bounds while keeping online text storage strictly on Cloudflare R2 (`npm run r2:sync`).
- **Governing Decisions (`@adr`)**: [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/ingest-catalog.test.ts`](../scripts/ingest-catalog.test.ts) (8 tests)

#### [`scripts/ingest-translations.js`](../scripts/ingest-translations.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Wikidata SPARQL (`P2034` / `P407`) FRBR work-clustering CLI populating idempotent cross-language edition links in `public.book_translations`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce all anti-collision clustering defenses (`isOmnibusOrAnthology`, surname compatibility, significant keyword matching, singleton pruning), enforce bounded `WIKIDATA_SPARQL_TIMEOUT_MS` (`45s`) HTTP socket timeout cleanly triggering `Defense 3` snapshot fallback, validate `book_id` public-domain catalog presence (`copyright !== true` via `filterValidCatalogBookIds` — throwing fail-closed by default unless callers explicitly supply `{ throwOnError: false }` — and `WHERE b.copyright = false` in `generateAtomicSeedSql`, handling empty-catalog `validBookIds.size === 0` skips), and execute bounded-retry bisected upserts (`upsertTranslationBatchesWithRetry`) failing non-zero on persistent write errors.
  - Support offline `--dry-run` / `--output=...` atomic SQL seed generation (`generateAtomicSeedSql`) cleanly even when Supabase env credentials are absent, validate CLI flags strictly, and append Markdown-escaped `H2` run telemetry (`appendTranslationsStepSummary`) to `$GITHUB_STEP_SUMMARY`.
- **Design Rationale (`@rationale`)**:
  - Strict anthology rejection, socket-bounded Wikidata queries, fail-closed catalog FK pre-validation, bisected batch retries, and public-domain `copyright !== true` filtering eliminate stalled CI runners, silent upsert drops, spurious cross-author translation links, and copyrighted volume associations.
- **Governing Decisions (`@adr`)**: [ADR-010](decisions/adr-001-035.md), [ADR-038](decisions/adr-036-065.md), [ADR-080](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.book_translations`, `public.books` · Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/ingest-translations.test.ts`](../scripts/ingest-translations.test.ts) (20 tests)

#### [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Central Babel 8 AST, SQL, YAML & config static analysis engine compiling module dependency graphs, cross-boundary coupling catalogs (incl. internal routes, SSR cookies, and cache wrappers), `@scope`/`@invariant` contracts (across `src/`, `scripts/`, `next.config.ts`, and `public/sw.js`), SQL<->TS entities (incl. `userScopedTables` cascade targets), live runtime/CI specs (`extractRuntimeSpecConstants`, `extractWorkflowTriggerBranches`, `extractWorkflowSpecCatalog`), shared governance, architecture & decisions corpus registries (`REQUIRED_GOVERNANCE_DOCS`, `GENERATOR_LOOKUP_MAP_COUNT`, `loadArchitectureCorpus`, `loadDecisionsCorpus`), `.env.example` consumer discovery (`src/`, root JS/TS config files `next.config.ts`/`vitest.config.mts`/`eslint.config.mjs`/`postcss.config.mjs`, `public/sw.js`, `scripts/` incl. `lib/` & `eslint-rules/`, workflows), and Markdown Mermaid diagram syntax/cycle validation.
- **Behavioral Invariants (`@invariant`)**:
  - Separate runtime edges from `_(type)_` edges cleanly (`analyzeDependencyGraph`) with OS-independent codepoint sorting (`compareCodepoint`) across dependency graphs, cross-boundary catalogs, and pending contract queues, detect import cycles (`hasCycles` strictly matches `cycles.length > 0`), normalize LF byte counts for text assets (`getDeterministicTextOrBinaryBytes`), classify all Next.js App Router HTTP `route.ts` handlers alongside `src/proxy.ts` under `'Edge Proxy & API Routes'`, resolve `process.env`, defaulted parameter (`env = process.env`/`loadEnv`), and local `loadEnv()` variable bindings cleanly across `scripts/` (`collectScriptFiles`), extract declared constants/thresholds/triggers read-only from configs/sources/workflows (`extractRuntimeSpecConstants`, `extractWorkflowTriggerBranches`, `extractWorkflowSpecCatalog`), and surface Babel syntax parse failures (`getAstParseErrors`) rather than silently swallowing broken modules.
  - Audit all `generate-architecture-matrix.js` and `ast-parser.js` lookup registries (`GENERATOR_LOOKUP_MAP_COUNT` registries via `findOrphanedGeneratorLookupKeys`), load the hub-and-subdoc living architecture and decisions corpora deterministically (`loadArchitectureCorpus` spanning `docs/ARCHITECTURE.md` and `docs/architecture/*.md`; `loadDecisionsCorpus` spanning `docs/DECISIONS.md`, active `docs/decisions/*.md` slices, and `docs/decisions/archive/*.md` tombstones returning `activeAdrSet`/`archivedAdrSet` with `Math.max`-derived `latestAdrId`), reject fatal Mermaid subgraph cycles, unquoted special-char edge labels, HTML-swallowed tags, undeclared endpoints, and strictly orphan nodes via quote-aware linear tokenization (`validateMermaidDiagramsInMarkdown` / `splitMermaidEdgeChainSegments`), enforce placeholder guards in JSDoc contract tags (`parseJsDocContractTags`), and expose `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`).
- **Design Rationale (`@rationale`)**:
  - Providing one shared AST engine across `docs:sync` generators and `Pass 5` guarantees that architecture diagrams, contract docs, schema parity, and CI verification never diverge on different parsers or regexes.
- **Governing Decisions (`@adr`)**: [ADR-079](decisions/adr-066-079.md), [ADR-081](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md)
- **AST Blast Radius**: 6 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js), [`scripts/generate-changelog.js`](../scripts/generate-changelog.js), [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js), [`scripts/generate-parser-docs.js`](../scripts/generate-parser-docs.js), …)
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`, `scripts/lib/mermaid-validator.js`, `scripts/lib/schema-workflow-parser.js`
- **Test Contract**: [`scripts/lib/ast-parser.test.ts`](../scripts/lib/ast-parser.test.ts) (28 tests)

#### [`scripts/lib/cli-common.js`](../scripts/lib/cli-common.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency Node 24 CLI primitives consolidating `compareCodepoint()`, `.env` resolution, origin/User-Agent construction, Markdown escaping, GitHub Step Summary writes, Berne `computeLifespanBounds()`, and `PRIORITY_HERO_BOOK_IDS`.
- **Behavioral Invariants (`@invariant`)**:
  - Use solely Node 24 built-ins (`fs`, `path`, `child_process`) with zero third-party `npm` dependencies so CI workflows running without `npm ci` (`cache-purge.yml`, `r2-content-scan.yml`) execute cleanly; provide deterministic locale-free `compareCodepoint()` sorting; probe git remotes strictly via `spawnSync('git', ['config', '--get', 'remote.origin.url'], { shell: false })`; preserve Berne Art. 7bis indeterminate bounds in `computeLifespanBounds`; and keep `appendStepSummary` / `appendStepSummaryBestEffort` newline and logging contracts exact.
- **Design Rationale (`@rationale`)**:
  - Eliminates verbatim CLI helper duplication across 7 automation scripts and breaks cross-runner imports between `sync-featured-quotes.js` and `sync-r2-assets.js`.
- **Governing Decisions (`@adr`)**: [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`scripts/ingest-catalog.js`](../scripts/ingest-catalog.js), [`scripts/ingest-translations.js`](../scripts/ingest-translations.js), [`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js), [`scripts/lib/mermaid-validator.js`](../scripts/lib/mermaid-validator.js), …)
- **Cross-Boundary Coupling**: Env Vars: `BOOKARIUM_REPO_URL`, `GUTENBERG_CONTACT_EMAIL`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_SITE_URL`
- **Test Contract**: [`scripts/lib/cli-common.test.ts`](../scripts/lib/cli-common.test.ts) (5 tests)

#### [`scripts/lib/cli-progress.js`](../scripts/lib/cli-progress.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-dependency TTY- and CI-aware CLI progress telemetry utility rendering single-line `\r` overwrites in interactive terminals, throttled `\n` heartbeat checkpoints (`ciIntervalMs` / `ciPercentStep`) in GitHub Actions or non-TTY runners, and atomic event alerts across ingestion and scanning pipelines.
- **Behavioral Invariants (`@invariant`)**:
  - Keep stdout cleanly silent when `enabled === false` (`--json` mode), never emit raw `\r` overwrites when `GITHUB_ACTIONS` / `CI` is set or stdout is non-TTY, break/clear active `\r` lines atomically ahead of `logEvent()` alerts and `finish()`, and maintain zero third-party dependencies so zero-`npm ci` workflows (`r2-content-scan.yml`) execute cleanly.
- **Design Rationale (`@rationale`)**:
  - GitHub Actions live log viewers buffer `\r` overwrites and strip cursor-control sequences, whereas naive per-item `console.log()` lines flood logs across 78,000+ book scans. Routing progress updates through a shared throttled reporter delivers real-time visibility in CI, crisp single-line tickers locally, and live match/anomaly alerts without drowning logs.
- **Governing Decisions (`@adr`)**: [ADR-085](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`scripts/scan-r2-content.js`](../scripts/scan-r2-content.js), [`scripts/sync-featured-quotes.js`](../scripts/sync-featured-quotes.js), [`scripts/sync-gutenberg-catalog.js`](../scripts/sync-gutenberg-catalog.js), [`scripts/sync-r2-assets.js`](../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/cli-progress.test.ts`](../scripts/lib/cli-progress.test.ts) (4 tests)

#### [`scripts/lib/gutenberg-rsync.js`](../scripts/lib/gutenberg-rsync.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency Project Gutenberg `rsync` host ordering (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`), `--list-only` feed freshness probing, `--progress` telemetry parsing, transport-error detection, and throttled single-archive feed downloads across `sync-r2-assets.js` and `sync-gutenberg-catalog.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Strictly permit only official Project Gutenberg `rsync` hosts (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`), prioritize fast/current `ftp.ibiblio.org` -> `aleph.gutenberg.org` under `--rsync-host=auto` (ranking strictly newer server `mtime` first via `--list-only --no-motd` `probeRsyncFeedMetadata` + `rankFeedHostsByFreshness` across both catalog feeds and R2 asset transfers), validate operands via `assertSafeRsyncOperand` and emit `--` end-of-options guards before remote/local operands (and `['--', 'rsync', ...]` under `useWsl`), support optional integer `--max-size=` transfer bounds in `runRsyncFileDownload`, reject legacy `--source=https` requests, invoke `rsync` / `wsl` strictly with `{ shell: false }`, share `--progress` output parsing (`parseRsyncProgressLine`) across catalog and R2 pipelines, and enforce `{ '--no-motd', '--progress' }` + sustained `< 64 KB/s` throttle abort + exit `0` verification on single-file feed transfers.
- **Design Rationale (`@rationale`)**:
  - Centralizes Project Gutenberg Robot Access & Mirroring Policy `rsync` failover logic without third-party dependencies, hardens child-process argv boundaries against leading-dash option injection (`CWE-88`), retires HTTPS feed scraping and timed-out `rsync.ibiblio.org` in favor of live official `ftp.ibiblio.org` primary -> `aleph.gutenberg.org` failover, aligns Step 1 catalog feeds and Step 2 R2 delta sync onto the freshest mirror via `--list-only`, and mirrors live speed/ETA progress into `scripts/lib/cli-progress.js`.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-083](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`scripts/sync-gutenberg-catalog.js`](../scripts/sync-gutenberg-catalog.js), [`scripts/sync-r2-assets.js`](../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/gutenberg-rsync.test.ts`](../scripts/lib/gutenberg-rsync.test.ts) (5 tests)

#### [`scripts/lib/mermaid-validator.js`](../scripts/lib/mermaid-validator.js)

- **Intended Scope (`@scope`)**: Markdown Mermaid diagram syntax, subgraph hierarchy, cycle, HTML-tag label, edge-chain tokenization, and orphan-node static validator extracted from `scripts/lib/ast-parser.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Validate flowchart and sequence diagrams purely via linear quote-aware tokenization (`splitMermaidEdgeChainSegments`) and structural stack/cycle traversal (`validateMermaidDiagramsInMarkdown`), rejecting reserved node IDs (`MERMAID_RESERVED_NODE_IDS`), unclosed blocks, HTML tags under `htmlLabels:true`, unbalanced quotes, parent/compound subgraph cycles, undeclared endpoints, and disconnected orphan nodes without regex backtracking.
- **Design Rationale (`@rationale`)**:
  - Isolating the self-contained 450-line Mermaid structural validator into a zero-dependency leaf helper shrinks `ast-parser.js` while keeping Pass 5 diagram validation fast and independently testable.
- **Governing Decisions (`@adr`)**: [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/mermaid-validator.test.ts`](../scripts/lib/mermaid-validator.test.ts) (3 tests)

#### [`scripts/lib/r2-sigv4.js`](../scripts/lib/r2-sigv4.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency AWS Signature V4 transport, SSRF allowlist, strict config verification, paginated XML listing, and bounded `.txt.gz` reader for private Cloudflare R2 storage across CLI pipelines (`sync-r2-assets.js`, `scan-r2-content.js`, `sync-featured-quotes.js`).
- **Behavioral Invariants (`@invariant`)**:
  - Strictly validate `R2_ACCOUNT_ID` and `R2_BUCKET_NAME` via `assertValidR2ConfigIfPresent` (failing fast on partial or malformed configs while returning `null` only when all 4 `R2_*` variables are unset), lock all outbound requests to `isAllowedR2EndpointUrl` (`https://<account>.r2.cloudflarestorage.com`) with `redirect: 'manual'`, enforce bounded reads and gzip decompression (`MAX_R2_BOOK_BYTES`), and decode `ListObjectsV2` XML entities in a single regex pass (`XML_ENTITY_MAP`, `CWE-116` safe).
- **Design Rationale (`@rationale`)**:
  - Centralizing S3-compatible R2 SigV4 transport primitives into a zero-third-party-dependency module prevents duplicated cryptographic signing and allows standalone maintenance workflows such as `r2-content-scan.yml` to run on Node 24 without `npm ci`.
- **Governing Decisions (`@adr`)**: [ADR-083](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`scripts/scan-r2-content.js`](../scripts/scan-r2-content.js), [`scripts/sync-featured-quotes.js`](../scripts/sync-featured-quotes.js), [`scripts/sync-gutenberg-catalog.js`](../scripts/sync-gutenberg-catalog.js), [`scripts/sync-r2-assets.js`](../scripts/sync-r2-assets.js))
- **Cross-Boundary Coupling**: Env Vars: `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_SECRET_ACCESS_KEY` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/r2-sigv4.test.ts`](../scripts/lib/r2-sigv4.test.ts) (5 tests)

#### [`scripts/lib/sast-validators.js`](../scripts/lib/sast-validators.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Stateless Babel AST header, CSP builder (`validateCspBuilderAst`), R2 SigV4 client (`validateR2ClientSecurityAst`), compiled Next routes manifest, npm lockfile/lifecycle/license SCA, GitHub Actions YAML security, Service Worker, env/privilege boundary, API route, redirect, public-domain filter, 4-layer Rule 9 auth-store/guest-wipe parity, circular `SECURITY.md` parity, dynamic legal/privacy/deletion disclosure parity, and live HTTP response validators.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `REQUIRED_SECURITY_HEADERS` (`X-Frame-Options: DENY`, `nosniff`, `same-origin` COOP, conditional `!isDev` HSTS, CSP directives with `worker-src 'self' blob:`, zero production `'unsafe-inline'` in `script-src`, and non-inverted `isDev`-gated `'unsafe-eval'` across both `next.config.ts` and `src/lib/csp.ts` via `validateCspBuilderAst`), private Cloudflare R2 host allowlisting + `redirect: 'manual'` + `isGlobalFetchCall` + zero PG host fallback via `validateR2ClientSecurityAst`, immutable 40-char commit-SHA `uses:` pinning, read-only top-level permissions, `write-all` ban, full-span `${{ ... }}` untrusted context & comment-resilient `run:` scanning, per-job zero-checkout `gh` `--repo`/`GH_REPO` scoping, `!cancelled()` gating alongside `always()`, `refs/heads/master` cache-publish protection, `release.yml` verification vs. write-job isolation, and Dependabot `cooldown` enforcement (`validateGitHubWorkflowSecurity`), banned `BANNED_LIFECYCLE_HOOKS` (including `'dependencies'`), mandatory HTTPS/SHA-512 SRI for non-bundled lockfile entries, & `BANNED_PACKAGE_LICENSES` (`GPL`/`AGPL`), `validateLiveHttpSecurityResponse` runtime response & per-request CSP nonce contracts, `auditSecurityDocumentationParity` (`SECURITY.md` marker/ESLint-rule/SAST-export/RLS-count/rsync `expectedBytes` + `.sha256` feed-integrity checks), `auditLegalDocumentationParity` (`privacy/page.tsx`, `copyright/page.tsx`, and `AccountDeleteModal.tsx` sync/cookie/cache/TTL and PGLAF non-affiliation parity), and fail-closed Babel AST validation across `validateServiceWorkerSecurity` (`/auth/`, `/api/`, `/covers/`, `/og/` isolation), `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst` (per-method rate-limit checks, HOF/specifier exports, & control-flow-dominating `isAllowedR2EndpointUrl` guards), `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateProxyAndAuthHardeningAst` (rejecting hardcoded falsy `secure` attributes), and `validateRule9AuthStoreParityAst` (`deleteAccount()` RPC error capture, non-store cache resets, and device-local `clearGuestDeviceData()`) without executing external shells.
- **Design Rationale (`@rationale`)**:
  - Isolating pure validators away from top-level CLI runners allows direct unit testing against intentionally vulnerable fixtures while keeping `Pass 0.75` and `Pass 7` fast and deterministic.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-081](decisions/adr-080-084.md), [ADR-082](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`scripts/generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js), [`scripts/verify-build.js`](../scripts/verify-build.js))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`scripts/lib/sast-validators.test.ts`](../scripts/lib/sast-validators.test.ts) (28 tests)

#### [`scripts/lib/schema-workflow-parser.js`](../scripts/lib/schema-workflow-parser.js)

- **Intended Scope (`@scope`)**: Deterministic PostgreSQL DDL (`extractSqlSchemaEntities` with per-table column catalogs) and GitHub Actions YAML workflow (`extractWorkflowTriggerBranches`, `parseSingleWorkflowYaml`, `extractWorkflowSpecCatalog` returning all `crons`) parsers extracted from `scripts/lib/ast-parser.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Extract SQL tables, explicit per-table `tableColumns` sets, indexes, triggers, functions via balanced parenthesis scanning, and `delete_current_user` cascade tables cleanly from `supabase/schema.sql`; extract every `on.schedule` cron entry (`crons` alongside legacy `cron`), permissions, timeouts, secrets, and SHA-pinned actions across `.github/workflows/*.yml`.
- **Design Rationale (`@rationale`)**:
  - Moving non-Babel SQL DDL and YAML workflow scanners out of `ast-parser.js` into a standalone helper cuts monolith size while consolidating schema column extraction and multi-cron parsing across generators and verifiers.
- **Governing Decisions (`@adr`)**: [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`scripts/lib/ast-parser.js`](../scripts/lib/ast-parser.js))
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/lib/schema-workflow-parser.test.ts`](../scripts/lib/schema-workflow-parser.test.ts) (2 tests)

#### [`scripts/purge-vercel-cache.js`](../scripts/purge-vercel-cache.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Post-ingestion and R2 CDN invalidation CLI purging tagged Vercel Edge Cache entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`).
- **Behavioral Invariants (`@invariant`)**:
  - Exit with status `0` cleanly (`skipped: true`) whenever `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` is absent or `--dry-run` is active, so community forks and credential-free local runs never fail.
  - Allowlist cache tag formats strictly against `VALID_TAG_REGEX`, enforce `ALLOWED_PURGE_TARGETS` (`production` | `preview`), default to SWR `invalidate-by-tags` (opt-in `--hard-delete` for `dangerously-delete-by-tags`), chunk requests at `MAX_TAGS_PER_PURGE_REQUEST = 16`, apply bounded `Retry-After` / exponential retries (`<= 5` retries) on `429`/`5xx`, and log unified `H2` status markdown (`## 🧹 Vercel Edge Cache Purge`) to `$GITHUB_STEP_SUMMARY`.
- **Design Rationale (`@rationale`)**:
  - Prevents stale Vercel Edge cache entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`) after Sunday catalog/R2/quote/translation syncs or manual R2 overwrites/deletions while preserving zero-key fork safety and explicit CI observability.
- **Governing Decisions (`@adr`)**: [ADR-080](decisions/adr-080-084.md), [ADR-083](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Env Vars: `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` · Helpers: `scripts/lib/cli-common.js`
- **Test Contract**: [`scripts/purge-vercel-cache.test.ts`](../scripts/purge-vercel-cache.test.ts) (6 tests)

#### [`scripts/scan-r2-content.js`](../scripts/scan-r2-content.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-dependency read-only Cloudflare R2 content integrity scanner listing `books/<id>.txt.gz` objects via AWS SigV4 `ListObjectsV2` (or targeted `--ids`) and scanning gunzipped payloads for unwanted or injected terms (`asiafilm` default) without touching Vercel, Supabase, or Project Gutenberg mirrors.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `assertValidR2ConfigIfPresent` (clean `exit 0` skip when all 4 `R2_*` vars are unset, fail-fast on partial or malformed configs), lock key scope to `ALLOWED_SCAN_PREFIXES` (`books/`), match terms strictly via literal `String.prototype.indexOf` (`CWE-1333` ReDoS-safe, never `new RegExp()` on CLI input), cap concurrent `GetObject` streams (`MAX_SCAN_CONCURRENCY = 64`), enforce `MAX_R2_BOOK_BYTES` (`15 MB`) bounded gzip reads via `scripts/lib/r2-sigv4.js`, suppress progress chatter cleanly under `--json` while driving TTY/CI heartbeat + live match alerts + `MAX_INLINE_SCAN_ERRORS`-capped error logs via `scripts/lib/cli-progress.js`, and escape matched snippets, keys, `--terms`, and `--prefix` (`escapeMarkdownCell`) inside `$GITHUB_STEP_SUMMARY`.
- **Design Rationale (`@rationale`)**:
  - Scanning directly against private Cloudflare R2 via zero-dependency Node 24 built-ins eliminates `npm ci` workflow overhead, incurs zero R2 egress, consumes `< 0.8%` of the monthly Class B free quota across 78k books (`0` under `--dry-run`), isolates audit runs completely from production Next.js and PostgreSQL compute, and gives operators real-time discovery/scan progress and instant hit feedback without dumping 78k lines.
- **Governing Decisions (`@adr`)**: [ADR-083](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/lib/cli-progress.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/scan-r2-content.test.ts`](../scripts/scan-r2-content.test.ts) (6 tests)

#### [`scripts/sync-featured-quotes.js`](../scripts/sync-featured-quotes.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Bounded Two-Tier quote extraction worker maintaining the `Top 500 Popular + Rolling 64 Most Recent` JSONB spread pool in `public.books.quotes`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict Cloudflare R2-only text retrieval (`books/<id>.txt.gz` via `fetchBookTextFromR2`, `0s` delay, zero Project Gutenberg mirror scraping fallback), failing fast when partial/malformed `R2_*` credentials exist or when `R2_*` is unconfigured (`assertValidR2ConfigIfPresent`), failing non-zero via `shouldFailFeaturedQuotesRun` when `failed > 0 && (updated === 0 || failed / (updated + failed) >= 0.5)`, and recording uncached R2 volumes as non-sentinel `r2-miss` skips without writing false `[]`/placeholder entries or counting failures, while enforcing `MAX_BOOK_TEXT_BYTES` (`15 MB`) text limit, `row.copyright !== true` exclusion across both automated Two-Tier pools and manual `--ids` runs, 1-item sentinel guard (`buildSentinelQuoteSpread`) when available R2 text yields 0 extractable spreads, and clean `$GITHUB_STEP_SUMMARY` Markdown telemetry (`formatRunReport`).
  - Query quoted pool membership strictly via Primary-Key chunked `.in('id', chunk).neq('quotes', '[]')` (`books_pkey`) or partial index `idx_books_with_quotes_popular`, and prune out-of-window surplus via Option-A 1-for-1 sliding window up to `DEFAULT_MAX_PRUNE_PER_RUN` (`2,000`).
- **Design Rationale (`@rationale`)**:
  - Keeps database `quotes` footprint bounded (`<= 564` active books / ~2 MB), eliminates 100% of automated HTTP mirror scraping against Project Gutenberg servers during CI quote extraction, avoids 78k-row PostgreSQL statement timeouts, and ensures uncached volumes cleanly retry on later runs after `r2:sync` populates R2.
- **Governing Decisions (`@adr`)**: [ADR-074](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-083](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Env Vars: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · Helpers: `scripts/lib/cli-common.js`, `scripts/lib/cli-progress.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/sync-featured-quotes.test.ts`](../scripts/sync-featured-quotes.test.ts) (21 tests)

#### [`scripts/sync-gutenberg-catalog.js`](../scripts/sync-gutenberg-catalog.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Weekly streaming ingestion pipeline reconciling Project Gutenberg metadata (`pg_catalog.csv.gz` + `rdf-files.tar.bz2`), RDF `pg_formats`, R2 `content_format` into `public.books`, and weekly pre-aggregated Main Categories, Reading Lists, and Top Authors into `public.catalog_taxonomies`.
- **Behavioral Invariants (`@invariant`)**:
  - Acquire official `pg_catalog.csv.gz` and `rdf-files.tar.bz2` archives via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, default `auto`, `Bookarium-Gatekeeper/1.0` User-Agent, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection, wire `SHA-256`) with automatic failover to multi-host port-873 `rsync` `::gutenberg-epub/feeds/` transfers (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` via `scripts/lib/gutenberg-rsync.js`, defaulting to `--rsync-host=auto` with `--list-only` newest-`mtime` freshness ranking, `ftp.ibiblio.org` tie-break priority, and `30s` CI progress heartbeats), pipe live speed/ETA telemetry into `scripts/lib/cli-progress.js`, abort throttled mirrors (`< 64 KB/s` past `FEED_THROTTLE_WARMUP_MS` with failover), enforce fail-closed `tar`/`gunzip` exit checks, extract `<pgterms:downloads>`, RDF `<pgterms:file>` `pg_formats` (`txt`, `epub`, `html_zip`), and `<dcterms:rights>` via a fail-closed public-domain allowlist (`isRdfCopyrightedNotice` flagging any non-empty notice lacking explicit `public domain`/`not copyrighted` clearance as `copyright: true`), resolve initial `content_format` honoring `--formats` / `--auto-fallback` (`txt` / `epub` / `html_zip` / `none`) and reconcile post-R2 uploads via `--reconcile-formats=r2-format-report.json`, preserve cached and live DB `copyright` flags when RDF feeds are unavailable (including under `--update-existing`), and defer unverified brand-new books during unexpected RDF outages (`reconcileBatchWithoutRdfRights`).
  - Diff in RAM against `gutenberg-catalog-cache.json.gz` (skipping minor weekly `download_count` jitter via `hasSignificantDownloadCountChange` — persisting only `0 <-> >0`, `>= 50` & `>= 5%`, or `>= 500` deltas to curb MVCC heap/GIN bloat while preserving the existing DB/cached `download_count` in `nextSnapshotBooksById` for skipped rows so sub-threshold weekly deltas accumulate accurately and preserving cached `download_count` when RDF counts are absent — emitting companion `.sha256` sidecars verified via `crypto.timingSafeEqual` on restore, enforcing `--require-checksum` when supplied, bounding decompressed CSV/RDF/snapshot payloads via `MAX_CSV_UNCOMPRESSED_BYTES`, `MAX_RDF_UNCOMPRESSED_BYTES`, and `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, preserving existing `quotes` column on `ignoreDuplicates: false` upserts, and stripping deprecated `formats`, `media_type`, and `content` fields before `.upsert()`), aggregate full-run taxonomies into `public.catalog_taxonomies` (`MIN_TAXONOMY_BOOK_COUNT = 3`, `MAX_AUTHOR_TAXONOMIES = 500`, skipping stale pruning on `--limit`/`--languages` runs) via 2-pass `buildCatalogTaxonomyRows` computing bounded nullable `stats JSONB` strictly for the winning top-`MAX_AUTHOR_TAXONOMIES` authors (`stats: null` for `category` and `reading_list`), emit `--diff-output=quote-diff.json` for zero-scan downstream quote sync, and write Markdown-escaped unified `H2` `$GITHUB_STEP_SUMMARY` integrity reports (`appendCatalogStepSummary` including PD format breakdown/withdrawn/duration + `appendFormatReconciliationStepSummary` reporting final patched snapshot SHA-256).
  - Gate withdrawn-book deletion (`reconcileWithdrawnCatalogBooks`) behind `MIN_ACTIVE_CATALOG_FOR_PRUNE`, `MAX_WITHDRAWN_PRUNE_PER_RUN`, and `PROTECTED_HERO_BOOK_IDS`.
- **Design Rationale (`@rationale`)**:
  - Fetches fresh daily bulk catalog archives from Project Gutenberg's officially published `/cache/epub/feeds/` HTTPS endpoint (strictly the 2 compressed feed files, never HTML/book pages) while failing over cleanly to multi-host port-873 `rsync` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` with `30s` CI progress heartbeats) so weekly syncs complete in seconds rather than stalling silently on stale mirrors, prevents copyrighted Project Gutenberg titles from bypassing US public-domain filters, detects truncated/corrupted archives fail-closed, keeps bulk book/cover R2 sync strictly `rsync`-only and runtime `src/` strictly R2-only, pre-aggregates taxonomy counts off-database to protect Free Tier quotas, and eliminates retired column writes from PostgREST upserts and cache snapshots.
- **Governing Decisions (`@adr`)**: [ADR-040](decisions/adr-036-065.md), [ADR-073](decisions/adr-066-079.md), [ADR-080](decisions/adr-080-084.md), [ADR-083](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md), [ADR-087](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md), [ADR-091](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books`, `public.catalog_taxonomies` · Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · Helpers: `scripts/lib/cli-common.js`, `scripts/lib/cli-progress.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/sync-gutenberg-catalog.test.ts`](../scripts/sync-gutenberg-catalog.test.ts) (43 tests)

#### [`scripts/sync-r2-assets.js`](../scripts/sync-r2-assets.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Automated Cloudflare R2 delta synchronization and backfill engine managing `books/<id>.txt.gz`, multi-format fallback archives (`books/<id>.epub`, `books/<id>.html.zip`), `covers/<id>.jpg`, and missing-asset/oversized cooldown state `_meta/r2-sync-state.json.gz` via zero-dependency AWS Signature V4 S3 calls and targeted multi-host `rsync --files-from` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` + Windows `wsl-rsync`) with zero bulk HTTPS mirror scraping.
- **Behavioral Invariants (`@invariant`)**:
  - Unconditionally enforce `copyright !== true` (`Rule 2/4`) on all R2 uploads and fail closed on manual `--ids=` runs whenever catalog metadata (snapshot or Supabase) is missing or an ID is absent from verified `eligibleBooks` (`skippedUnverifiedIds`, never synthesizing `{ copyright: false }`), enforce `MIN_ACTIVE_CATALOG_FOR_PRUNE` before pruning withdrawn IDs across all `BOOK_OBJECT_KEY_REGEX` extensions (`.txt.gz`, `.epub`, `.html.zip`, bounded by `DEFAULT_MAX_PRUNE_PER_RUN` unless `--force-prune`), fail fast via `assertValidR2ConfigIfPresent` on partial or malformed `R2_*` configs while exiting `0` cleanly when all `R2_*` variables are unset, prevent transient `_meta/r2-sync-state.json.gz` read errors or `rsync` transport faults from wiping/poisoning 90-day missing cooldowns (union-merging remote state before writes and flushing state cleanly in `try ... finally` alongside mid-batch `isOverBudget` checks), rotate failing `rsync` batches across `RSYNC_HOSTS` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`) via `resolveRsyncHostOrder` (`--rsync-host=auto|aleph|ibiblio`) and automatically promote `aleph.gutenberg.org` under `--rsync-host=auto` via `--list-only --no-motd` `pg_catalog.csv.gz` freshness probing (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`) whenever strictly newer, validate `manifestFile`/`remoteSource` operands + emit `--` end-of-options and `--max-size=` transfer bounds (`MAX_R2_COVER_BYTES` on covers-only Pass 1, `MAX_RSYNC_TEXT_WIRE_BYTES` on text passes, `MAX_R2_ARCHIVE_BYTES` on Pass 3) paired with pre-read `stat.size` checks (`readVerifiedLocalBatchFileStatus`) and Markdown table escaping in `$GITHUB_STEP_SUMMARY`, honor `--formats`, `--auto-fallback` / `--no-auto-fallback`, `--format-report-out`, and `!hasTxtInR2` anti-bloat guards while gating both Pass 1/2 `.txt` probes (bypassed on `--force`/`--recheck-missing`) and Pass 3 rich fallback independently on RDF `pg_formats` + `unrecoverableTexts` (90-day cooldown bypassed by `--force`/`--recheck-missing`), sub-chunking Pass 3 at `RICH_FALLBACK_BATCH_SIZE` (`25`), skipping empty Pass 1 `manifest.txt` handshakes, streaming `rsync --progress` telemetry into `cli-progress.js` heartbeats + per-book stdout status lines, and reporting accurate `Readable Catalog` + `Catalog Metadata Cache` + per-format deletion telemetry alongside `content_format = 'none'` reconciliation on oversized `.txt`-only misses while capping rich fallback archives at `MAX_R2_ARCHIVE_BYTES` with `isValidZipBuffer` (`PK\x03\x04` magic-byte) verification, request canonical `pg<id>.txt` (dropping retired `pg<id>.txt.utf8`) in `::gutenberg-epub` manifests and normalize legacy non-UTF-8 text payloads via `normalizeTextBufferToUtf8` (`windows-1252` -> UTF-8, re-enforcing `MAX_R2_BOOK_BYTES`) before gzipping, require native or WSL `rsync` cleanly inside `resolveTransferEngine` (zero HTTPS mirror scraping fallback), parallelize `putR2Object` writes via `DEFAULT_R2_PUT_CONCURRENCY` (`8`), emit conditional purge tags (`--purge-tags-file`) strictly for deleted or `--force`-overwritten assets, fail non-zero via `shouldFailR2SyncRun` on total or `>= 50%` infrastructure failures, decode `ListObjectsV2` XML entities in a single pass via `XML_ENTITY_MAP` (`CWE-116` safe), validate R2 endpoints strictly via `isAllowedR2EndpointUrl` with `redirect: 'manual'` and bounded payload limits (`MAX_R2_BOOK_BYTES`, `MAX_R2_ARCHIVE_BYTES`, `MAX_R2_COVER_BYTES`), and invoke `rsync`/`wsl` strictly with `{ shell: false }`.
- **Design Rationale (`@rationale`)**:
  - Scanning private R2 prefixes with `ListObjectsV2` consumes ~157 Class A operations across ~78,000 books without requiring SQL indexes, sharing zero-dependency SigV4 transport helpers in `scripts/lib/r2-sigv4.js`, targeted `rsync --files-from` with automatic multi-host failover (`ftp.ibiblio.org` fastest primary to `aleph.gutenberg.org` failover, or `--rsync-host=aleph` when pinned) requesting canonical `pg<id>.txt` and normalizing legacy `ISO-8859-1`/`Windows-1252` fallback texts to UTF-8 complies strictly with Project Gutenberg Robot Access & Mirroring policies without bulk HTTP requests or browser mojibake, state read-fail guards + union merges prevent concurrent `catalog-sync`/`r2-sync` cooldown corruption, and prioritizing `PRIORITY_HERO_BOOK_IDS` followed by `download_count DESC` accelerates Quote Pool and classic asset readiness.
- **Governing Decisions (`@adr`)**: [ADR-083](decisions/adr-080-084.md), [ADR-084](decisions/adr-080-084.md), [ADR-085](decisions/adr-085-092.md), [ADR-089](decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books` · Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL` · Helpers: `scripts/lib/cli-common.js`, `scripts/lib/cli-progress.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/lib/r2-sigv4.js`
- **Test Contract**: [`scripts/sync-r2-assets.test.ts`](../scripts/sync-r2-assets.test.ts) (21 tests)

#### [`scripts/verify-build.js`](../scripts/verify-build.js) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: 7-Gateway Closed-Loop Quality Engine orchestrating secret/boundary scans (`Pass 0.5`), 7-Pillar SAST & offline license SCA (`Pass 0.75`), TypeScript (`Pass 1`), MSW API/query tests (`Pass 2`), V8 coverage thresholds (`Pass 3`), DAG-ordered living docs sync (`Pass 4`), bidirectional ADR/schema/graph/contract/colocation parity (`Pass 5`), ESLint/Knip (`Pass 6`), and Next.js production build + loopback HTTP probes (`Pass 7`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce zero live secrets, zero `ast-parse-error` bypasses across `.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts` and `.husky/` hooks, `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`) `@scope`/`@invariant` contracts, strict bidirectional heading/count parity on `docs/SYSTEM_CONTRACTS.md`, bidirectional TOC + corpus parity across `docs/ARCHITECTURE.md` and `docs/architecture/*.md`, active/archive Hub ↔ corpus parity (`loadDecisionsCorpus`, `## ✅ Active ADR Index`, `## 📦 Archived ADR Index`), active-only `@adr` enforcement (banning `archivedAdrSet` and `retiredAdrSet`), duplicate `Partially Superseded` boilerplate guard (`> 3` identical), grandfathered `ADR-093+` hygiene bounds (`> 12 KB` warn / `> 25 KB` cap, `<= 3,000` chars/line, `< 3` inline `vX.Y.Z` tags), circular `SECURITY.md` symbol parity (`auditSecurityDocumentationParity`), dynamic legal/privacy/deletion disclosure parity (`auditLegalDocumentationParity`), CSP/R2 AST hardening (`validateCspBuilderAst`, `validateR2ClientSecurityAst`), comment-stripped SQL parser/RLS/function parity (`validateSqlSchemaSecurity`), 4-layer Rule 9 deletion/cache/guest-wipe parity (`validateRule9AuthStoreParityAst`), blocking full-tree `high`/`critical` CVE audits (`npm audit --audit-level=high`), `README.md` Diagram 1 + `jurisdictionBaselines` + SQL index parity, relative Markdown link validity, dynamic `scripts/` co-location outside `STANDALONE_RUNNER_SCRIPTS`, `src/proxy.test.ts` co-location, and zero-drift workflow/threshold/1:1 test co-location compliance across `--security-only`, `--fast`, and `--pass6-verified` execution modes.
- **Design Rationale (`@rationale`)**:
  - Providing a single fail-closed CLI orchestrator shared by pre-commit hooks, local verification, and GitHub Actions CI eliminates blind spots between static security rules, database schemas, build outputs, and living documentation.
- **Governing Decisions (`@adr`)**: [ADR-073](decisions/adr-066-079.md), [ADR-079](decisions/adr-066-079.md), [ADR-081](decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/generate-architecture-matrix.js`, `scripts/generate-changelog.js`, `scripts/generate-contracts-docs.js`, `scripts/generate-parser-docs.js`, `scripts/generate-roadmap.js`, `scripts/lib/ast-parser.js`, `scripts/lib/sast-validators.js`
- **Test Contract**: _Covered via runtime/verification harness_

---

## 📋 AST-Prioritized Pending Contract Queue (177 Modules)

Unannotated modules ranked automatically by AST **fan-in blast radius** and **cross-boundary exposure** (`Supabase DB`, `RPC`, `/api/*`, `CustomEvent`/`BroadcastChannel`, `localStorage`/Cookies, `process.env.*`):

### High-Coupling Priority Candidates (26 Modules, Score >= 8)

| Priority Score | Module | Layer | Callers (Runtime / Type) | Cross-Boundary Touchpoints |
| :---: | :--- | :--- | :---: | :--- |
| `29` | [`src/config/catalog-filters.ts`](../src/config/catalog-filters.ts) | Config & Type Contracts | `14` / `1` | Pure / internal |
| `26` | [`src/components/presentation/Footer.tsx`](../src/components/presentation/Footer.tsx) | UI & Feature Components | `13` / `0` | Pure / internal |
| `22` | [`src/components/presentation/DiscoveryHubView.tsx`](../src/components/presentation/DiscoveryHubView.tsx) | UI & Feature Components | `9` / `0` | API Calls: `/covers/[file]` |
| `17` | [`src/types/catalog.types.ts`](../src/types/catalog.types.ts) | Config & Type Contracts | `3` / `11` | Pure / internal |
| `16` | [`src/components/profile/ScholarIdentityLink.tsx`](../src/components/profile/ScholarIdentityLink.tsx) | UI & Feature Components | `8` / `0` | Pure / internal |
| `16` | [`src/components/ui/BrandLogo.tsx`](../src/components/ui/BrandLogo.tsx) | UI & Feature Components | `8` / `0` | Pure / internal |
| `14` | [`src/config/accolades-config.ts`](../src/config/accolades-config.ts) | Config & Type Contracts | `7` / `0` | Pure / internal |
| `12` | [`src/components/ui/Alert.tsx`](../src/components/ui/Alert.tsx) | UI & Feature Components | `6` / `0` | Pure / internal |
| `11` | [`src/hooks/useAmbientDockScrollState.ts`](../src/hooks/useAmbientDockScrollState.ts) | React Hooks & Queries | `4` / `0` | Pure / internal |
| `10` | [`src/components/motion/ContentCrossfade.tsx`](../src/components/motion/ContentCrossfade.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/presentation/OfflineUnavailableNotice.tsx`](../src/components/presentation/OfflineUnavailableNotice.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/symposium/SymposiumInviteModal.tsx`](../src/components/symposium/SymposiumInviteModal.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/ui/RemoveOfflineBookModal.tsx`](../src/components/ui/RemoveOfflineBookModal.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `10` | [`src/components/ui/StarRating.tsx`](../src/components/ui/StarRating.tsx) | UI & Feature Components | `5` / `0` | Pure / internal |
| `9` | [`src/components/ui/RemoveCollectionBookModal.tsx`](../src/components/ui/RemoveCollectionBookModal.tsx) | UI & Feature Components | `4` / `1` | Pure / internal |
| `9` | [`src/hooks/useCursorTooltip.ts`](../src/hooks/useCursorTooltip.ts) | React Hooks & Queries | `3` / `0` | Pure / internal |
| `9` | [`src/hooks/useTouchDevice.ts`](../src/hooks/useTouchDevice.ts) | React Hooks & Queries | `3` / `0` | Pure / internal |
| `8` | [`src/components/presentation/CollectionEmptyState.tsx`](../src/components/presentation/CollectionEmptyState.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/AmbientCapsuleDock.tsx`](../src/components/ui/AmbientCapsuleDock.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/BackToTop.tsx`](../src/components/ui/BackToTop.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/EditorialUnderlineTabs.tsx`](../src/components/ui/EditorialUnderlineTabs.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/OfflineToggleIconButton.tsx`](../src/components/ui/OfflineToggleIconButton.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/SectionHeader.tsx`](../src/components/ui/SectionHeader.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/Textarea.tsx`](../src/components/ui/Textarea.tsx) | UI & Feature Components | `4` / `0` | Pure / internal |
| `8` | [`src/components/ui/TypewriterPlaceholder.tsx`](../src/components/ui/TypewriterPlaceholder.tsx) | UI & Feature Components | `3` / `2` | Pure / internal |
| `8` | [`src/hooks/useCatalogFilters.ts`](../src/hooks/useCatalogFilters.ts) | React Hooks & Queries | `1` / `3` | Pure / internal |

<details><summary>Standard & Leaf Modules Pending Optional Annotation (151 Modules)</summary>

| Priority Score | Module | Layer | Callers (Runtime / Type) | Cross-Boundary Touchpoints |
| :---: | :--- | :--- | :---: | :--- |
| `7` | [`scripts/generate-roadmap.js`](../scripts/generate-roadmap.js) | CLI Pipelines & Governance | `2` / `0` | Leaf / pure |
| `7` | [`src/components/presentation/CollectionSortDropdown.tsx`](../src/components/presentation/CollectionSortDropdown.tsx) | UI & Feature Components | `2` / `3` | Leaf / pure |
| `7` | [`src/hooks/useCooldownTimer.ts`](../src/hooks/useCooldownTimer.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useMobileViewSwipe.ts`](../src/hooks/useMobileViewSwipe.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useMobileViewportCardFocus.ts`](../src/hooks/useMobileViewportCardFocus.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useScrollDirection.ts`](../src/hooks/useScrollDirection.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useViewSwipeTransition.ts`](../src/hooks/useViewSwipeTransition.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `7` | [`src/hooks/useVisualViewportKeyboard.ts`](../src/hooks/useVisualViewportKeyboard.ts) | React Hooks & Queries | `2` / `0` | Leaf / pure |
| `6` | [`src/app/(app)/compendium/layout.tsx`](<../src/app/(app)/compendium/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/app/(app)/copyright/layout.tsx`](<../src/app/(app)/copyright/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/app/(app)/privacy/layout.tsx`](<../src/app/(app)/privacy/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/app/(app)/terms/layout.tsx`](<../src/app/(app)/terms/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | API Calls: `/og/site.png` |
| `6` | [`src/components/presentation/CollectionBottomDock.tsx`](../src/components/presentation/CollectionBottomDock.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionFilterDrawer.tsx`](../src/components/presentation/CollectionFilterDrawer.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionFloatingSearch.tsx`](../src/components/presentation/CollectionFloatingSearch.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CollectionToolbar.tsx`](../src/components/presentation/CollectionToolbar.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/ContentAdvisoryBanner.tsx`](../src/components/presentation/ContentAdvisoryBanner.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/presentation/CopyrightNoticeBanner.tsx`](../src/components/presentation/CopyrightNoticeBanner.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/profile/PublicProfileView.tsx`](../src/components/profile/PublicProfileView.tsx) | UI & Feature Components | `1` / `4` | Leaf / pure |
| `6` | [`src/components/reader/DeleteAnnotationModal.tsx`](../src/components/reader/DeleteAnnotationModal.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/ui/BottomSheetDrawerShell.tsx`](../src/components/ui/BottomSheetDrawerShell.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/components/ui/Pagination.tsx`](../src/components/ui/Pagination.tsx) | UI & Feature Components | `3` / `0` | Leaf / pure |
| `6` | [`src/config/literary-quotes.ts`](../src/config/literary-quotes.ts) | Config & Type Contracts | `3` / `0` | Leaf / pure |
| `6` | [`src/config/spine-styles.ts`](../src/config/spine-styles.ts) | Config & Type Contracts | `3` / `0` | Leaf / pure |
| `6` | [`src/hooks/reader/useReaderSpeech.ts`](../src/hooks/reader/useReaderSpeech.ts) | React Hooks & Queries | `1` / `1` | Leaf / pure |
| `6` | [`src/lib/gutenberg/index.ts`](../src/lib/gutenberg/index.ts) | Domain Engines & Adapters | `1` / `0` | Leaf / pure |
| `5` | [`scripts/generate-architecture-matrix.js`](../scripts/generate-architecture-matrix.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/eslint-rules/bookarium-security.js`, `scripts/generate-roadmap.js`, `scripts/lib/ast-parser.js`, `scripts/lib/sast-validators.js` |
| `5` | [`scripts/generate-changelog.js`](../scripts/generate-changelog.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/lib/ast-parser.js` |
| `5` | [`scripts/generate-contracts-docs.js`](../scripts/generate-contracts-docs.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/lib/ast-parser.js` |
| `5` | [`scripts/generate-parser-docs.js`](../scripts/generate-parser-docs.js) | CLI Pipelines & Governance | `1` / `0` | Helpers: `scripts/lib/ast-parser.js` |
| `5` | [`src/components/reader/ReaderAnnotationsDrawer.tsx`](../src/components/reader/ReaderAnnotationsDrawer.tsx) | UI & Feature Components | `1` / `3` | Leaf / pure |
| `5` | [`src/hooks/reader/useHighlightAdjustSession.ts`](../src/hooks/reader/useHighlightAdjustSession.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderAnnotationActions.ts`](../src/hooks/reader/useReaderAnnotationActions.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderDrawers.ts`](../src/hooks/reader/useReaderDrawers.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderExitBookmark.ts`](../src/hooks/reader/useReaderExitBookmark.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderKeyboardShortcuts.ts`](../src/hooks/reader/useReaderKeyboardShortcuts.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useReaderSurfaceAnnotations.ts`](../src/hooks/reader/useReaderSurfaceAnnotations.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/reader/useRowBookmarkController.ts`](../src/hooks/reader/useRowBookmarkController.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/useBookshelfCapacity.ts`](../src/hooks/useBookshelfCapacity.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/useNotebookMetadataResolver.ts`](../src/hooks/useNotebookMetadataResolver.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `5` | [`src/hooks/usePersonalCollectionsController.ts`](../src/hooks/usePersonalCollectionsController.ts) | React Hooks & Queries | `1` / `0` | Leaf / pure |
| `4` | [`src/components/accolades/ExLibrisBookplate.tsx`](../src/components/accolades/ExLibrisBookplate.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/accolades/accolade-icons.ts`](../src/components/accolades/accolade-icons.ts) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountAccoladesCard.tsx`](../src/components/account/AccountAccoladesCard.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/account/AccountHabitsCard.tsx`](../src/components/account/AccountHabitsCard.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/auth/GoogleBrandIcon.tsx`](../src/components/auth/GoogleBrandIcon.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/bookshelf/ReadingStatusSelector.tsx`](../src/components/bookshelf/ReadingStatusSelector.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/BookCard.tsx`](../src/components/presentation/BookCard.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/BookPreviewModal.tsx`](../src/components/presentation/BookPreviewModal.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/BookshelfRack.tsx`](../src/components/presentation/BookshelfRack.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/OpenBookLeftPageSpread.tsx`](../src/components/presentation/OpenBookLeftPageSpread.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/bookshelf/BookshelfMobileModal.tsx`](../src/components/presentation/bookshelf/BookshelfMobileModal.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/profile/PrivateProfileNotice.tsx`](../src/components/profile/PrivateProfileNotice.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderLoadingView.tsx`](../src/components/reader/ReaderLoadingView.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
| `4` | [`src/components/reader/ReaderShareModal.tsx`](../src/components/reader/ReaderShareModal.tsx) | UI & Feature Components | `2` / `0` | Leaf / pure |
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
| `3` | [`src/components/reader/ReaderSubHeaderRibbon.tsx`](../src/components/reader/ReaderSubHeaderRibbon.tsx) | UI & Feature Components | `1` / `1` | Leaf / pure |
| `2` | [`src/app/(app)/account/layout.tsx`](<../src/app/(app)/account/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/account/page.tsx`](<../src/app/(app)/account/page.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/auth/confirm-deletion/layout.tsx`](<../src/app/(app)/auth/confirm-deletion/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/auth/verify/layout.tsx`](<../src/app/(app)/auth/verify/layout.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/error.tsx`](<../src/app/(app)/error.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/loading.tsx`](<../src/app/(app)/loading.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/not-found.tsx`](<../src/app/(app)/not-found.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(app)/read/[id]/page.tsx`](<../src/app/(app)/read/[id]/page.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(public)/error.tsx`](<../src/app/(public)/error.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/(public)/not-found.tsx`](<../src/app/(public)/not-found.tsx>) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/global-error.tsx`](../src/app/global-error.tsx) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/app/manifest.ts`](../src/app/manifest.ts) | App Router Pages & Layouts | `0` / `0` | Leaf / pure |
| `2` | [`src/components/accolades/AccoladeCelebrationModal.tsx`](../src/components/accolades/AccoladeCelebrationModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountBottomDock.tsx`](../src/components/account/AccountBottomDock.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountIdentityCard.tsx`](../src/components/account/AccountIdentityCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountNarrationSubPanel.tsx`](../src/components/account/AccountNarrationSubPanel.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountPreferencesSection.tsx`](../src/components/account/AccountPreferencesSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountPublicProfileSection.tsx`](../src/components/account/AccountPublicProfileSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountSanctuaryVisibilityPanel.tsx`](../src/components/account/AccountSanctuaryVisibilityPanel.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountScholarBioField.tsx`](../src/components/account/AccountScholarBioField.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountSecuritySection.tsx`](../src/components/account/AccountSecuritySection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/AccountSymposiumSection.tsx`](../src/components/account/AccountSymposiumSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/HighlightBioPickerModal.tsx`](../src/components/account/HighlightBioPickerModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/symposium/FellowshipInvitationsSubTab.tsx`](../src/components/account/symposium/FellowshipInvitationsSubTab.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/symposium/ReaderCircleSubTab.tsx`](../src/components/account/symposium/ReaderCircleSubTab.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/account/symposium/SymposiumPactsSubTab.tsx`](../src/components/account/symposium/SymposiumPactsSubTab.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/auth/AuthModal.tsx`](../src/components/auth/AuthModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/auth/EmailSentView.tsx`](../src/components/auth/EmailSentView.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/motion/MotionReveal.tsx`](../src/components/motion/MotionReveal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/motion/StaggerGroup.tsx`](../src/components/motion/StaggerGroup.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/AdvancedFilterDrawer.tsx`](../src/components/presentation/AdvancedFilterDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/BookGrid.tsx`](../src/components/presentation/BookGrid.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/BookmarkCard.tsx`](../src/components/presentation/BookmarkCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/BookmarksView.tsx`](../src/components/presentation/BookmarksView.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CatalogMobileBottomDock.tsx`](../src/components/presentation/CatalogMobileBottomDock.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CatalogOfflineView.tsx`](../src/components/presentation/CatalogOfflineView.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CatalogTelemetryBadge.tsx`](../src/components/presentation/CatalogTelemetryBadge.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CollectionClearConfirmModal.tsx`](../src/components/presentation/CollectionClearConfirmModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/CollectionTopPagination.tsx`](../src/components/presentation/CollectionTopPagination.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/EditorialQuoteSection.tsx`](../src/components/presentation/EditorialQuoteSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../src/components/presentation/HeroFeaturedBook2DCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/HeroFeaturedBook3D.tsx`](../src/components/presentation/HeroFeaturedBook3D.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/HeroSearch.tsx`](../src/components/presentation/HeroSearch.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/HomeClient.tsx`](../src/components/presentation/HomeClient.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/HomeOverlays.tsx`](../src/components/presentation/HomeOverlays.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/LanguageSelector.tsx`](../src/components/presentation/LanguageSelector.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/LiteraryQuotes.tsx`](../src/components/presentation/LiteraryQuotes.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/NotablePassagesSpread.tsx`](../src/components/presentation/NotablePassagesSpread.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/NotebookQuoteCard.tsx`](../src/components/presentation/NotebookQuoteCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/NotebookView.tsx`](../src/components/presentation/NotebookView.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/StickyCatalogToolbar.tsx`](../src/components/presentation/StickyCatalogToolbar.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/bookshelf/BookshelfHeaderBar.tsx`](../src/components/presentation/bookshelf/BookshelfHeaderBar.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/bookshelf/BookshelfManageModals.tsx`](../src/components/presentation/bookshelf/BookshelfManageModals.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/bookshelf/BookshelfShelfControls.tsx`](../src/components/presentation/bookshelf/BookshelfShelfControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/bookshelf/BookshelfSpine.tsx`](../src/components/presentation/bookshelf/BookshelfSpine.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx`](../src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/notebook/NotebookFilterStrip.tsx`](../src/components/presentation/notebook/NotebookFilterStrip.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/notebook/NotebookVolumeGroup.tsx`](../src/components/presentation/notebook/NotebookVolumeGroup.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/presentation/notebook/QuickColorSwatchPopover.tsx`](../src/components/presentation/notebook/QuickColorSwatchPopover.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/profile/ProfileShareModal.tsx`](../src/components/profile/ProfileShareModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/profile/PublicProfileBookshelvesSection.tsx`](../src/components/profile/PublicProfileBookshelvesSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/profile/PublicProfileSymposiumsSection.tsx`](../src/components/profile/PublicProfileSymposiumsSection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/profile/PublicProfileTelemetrySection.tsx`](../src/components/profile/PublicProfileTelemetrySection.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/GutenbergInfoModal.tsx`](../src/components/reader/GutenbergInfoModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/QuoteDeletePreview.tsx`](../src/components/reader/QuoteDeletePreview.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderAnnotationCard.tsx`](../src/components/reader/ReaderAnnotationCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderControls.tsx`](../src/components/reader/ReaderControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderDrawerBookmarkCard.tsx`](../src/components/reader/ReaderDrawerBookmarkCard.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderExitBookmarkModal.tsx`](../src/components/reader/ReaderExitBookmarkModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderFloatingToolsPod.tsx`](../src/components/reader/ReaderFloatingToolsPod.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderFooter.tsx`](../src/components/reader/ReaderFooter.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderHeader.tsx`](../src/components/reader/ReaderHeader.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderLanguageDrawer.tsx`](../src/components/reader/ReaderLanguageDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderRowBookmark.tsx`](../src/components/reader/ReaderRowBookmark.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderSearchDrawer.tsx`](../src/components/reader/ReaderSearchDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderSliderWithPresets.tsx`](../src/components/reader/ReaderSliderWithPresets.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderSpeechBar.tsx`](../src/components/reader/ReaderSpeechBar.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/ReaderTocDrawer.tsx`](../src/components/reader/ReaderTocDrawer.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/SpeechTransportControls.tsx`](../src/components/reader/SpeechTransportControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/SpeechVoiceAndSpeedControls.tsx`](../src/components/reader/SpeechVoiceAndSpeedControls.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/TextHighlightPopover.tsx`](../src/components/reader/TextHighlightPopover.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/reader/VolumeCompletionModal.tsx`](../src/components/reader/VolumeCompletionModal.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/components/ui/Card.tsx`](../src/components/ui/Card.tsx) | UI & Feature Components | `1` / `0` | Leaf / pure |
| `2` | [`src/config/translation-languages.ts`](../src/config/translation-languages.ts) | Config & Type Contracts | `1` / `0` | Leaf / pure |

</details>

---

## 🔒 Verification & Compliance

This living contract reference is compiled in **Pass 4** and validated in **Pass 5 of the 7-Gateway Quality Engine** (`npm run verify`, `npm run security:audit`) alongside Tier-1..Tier-4 protected module preservation and `ADR-XXX` cross-reference checks (`ADR-081`).
