# System Contracts — Edge Proxy, API Routes & App Router Pages

[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)

> **Auto-Generated Contract Slice**: Compiled by [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js) (`npm run docs:contracts` / `npm run docs:sync`). Edge middleware (`src/proxy.ts`), server instrumentation (`src/instrumentation.ts`), Next.js API & asset route handlers, `next.config.ts`, `public/sw.js`, and App Router layouts/pages.

### Layer: Edge Proxy & API Routes (19 Contracted)

#### [`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Bounded Satori `1200x630` OpenGraph reading card PNG cache/coalescer (`bookCardPngLru` / `MAX_BOOK_CARD_PNG_CACHE_ENTRIES = 64` via `og-card-renderer.ts`) powering `/og/books/[file]` (re-exporting `enforceBookAssetJurisdictionGate` from `jurisdiction-gate.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce unified `HTTP 451` US + international copyright blocking (`503 no-store` fail-closed on transient Supabase metadata outages across both US and non-US callers, `404 no-store` on confirmed missing rows, and `503 no-store` for non-US unconfigured lookups) ahead of OpenGraph card rendering (`enforceBookAssetJurisdictionGate`), render neutral `ARCHIVE #<bookId>` / `Public Domain Volume #<bookId>` labels on standalone PNG cards via `renderCachedOgCardPng` (`__bookariumBookCardPngLru` + `__bookariumBookCardInFlight`, `clearBookCardPngCache()`) without unlinked Project Gutenberg trademark stamps (`1.E.5`), and emit explicit `CONTENT_CARD_CACHE_CONTROL` + `resolveBookAssetVaryHeader(metadata)` while never caching errors.
- **Design Rationale (`@rationale`)**:
  - Centralizing isolate-local PNG coalescing and shared Satori primitives keeps `/og/books/[file]` isolated from `/covers/[file]` and `/api/books/content` so non-OG routes never trace `next/og`, `@img/sharp`, or `resvg.wasm`.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/og/books/[file]/route.ts`](../../src/app/og/books/[file]/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/asset-renders.test.ts`](../../src/app/api/books/content/asset-renders.test.ts) (3 tests)

#### [`src/app/api/books/content/cover-asset.ts`](../../src/app/api/books/content/cover-asset.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Standalone server-side R2 cover image streamer (`fetchR2CoverAssetResponse`, `CONTENT_COVER_CACHE_CONTROL`, `CONTENT_COVER_NOT_FOUND_CACHE_CONTROL`, `DEFAULT_R2_COVER_HEADERS`, `clearCoverNotFoundCache`) shared across `/covers/[file]` and `/api/books/content?type=cover` without importing `next/og` / `sharp`.
- **Behavioral Invariants (`@invariant`)**:
  - Serve binary JPEG covers strictly from private Cloudflare R2, caching confirmed `not_found` `404` responses at the Edge (`CONTENT_COVER_NOT_FOUND_CACHE_CONTROL`: `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400`, `Vary: Accept-Encoding`, `Vercel-Cache-Tag: covers,cover:<bookId>`) with a 5-minute isolate negative LRU (`coverNotFoundLruCache`, `maxEntries: 2000`) and in-flight coalescing (`coalesceInFlight`), while keeping `unconfigured` (`404 no-store`) and R2 upstream errors (`502 no-store`) strictly uncached and untagged; emit `CONTENT_COVER_CACHE_CONTROL` (`public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000`), `Vary: Accept-Encoding`, surgical `Vercel-Cache-Tag: covers,cover:<bookId>` (`buildDefaultR2CoverHeaders`), and `Cross-Origin-Resource-Policy: same-origin` (`DEFAULT_R2_COVER_HEADERS`) on `200` hits.
- **Design Rationale (`@rationale`)**:
  - Isolating R2 cover streaming away from `asset-renders.ts` keeps `next/og` (`@img/sharp` / `libvips` and `resvg.wasm`, ~22 MB) out of `/covers/[file]` serverless function traces while keeping CDN headers identical, and caching confirmed R2 misses eliminates repeat Fluid Compute and R2 Class B `GET` ops for coverless volumes.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/api/books/content/route.ts`](../../src/app/api/books/content/route.ts), [`src/app/covers/[file]/route.ts`](../../src/app/covers/[file]/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/cover-asset.test.ts`](../../src/app/api/books/content/cover-asset.test.ts) (2 tests)

#### [`src/app/api/books/content/jurisdiction-gate.ts`](../../src/app/api/books/content/jurisdiction-gate.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure non-OG `HTTP 451` jurisdiction clearance gate (`enforceBookAssetJurisdictionGate`) and global-PD `Vary` resolver (`resolveBookAssetVaryHeader`) shared across `/api/books/content` and `/og/books/[file]` without importing `next/og`, `@img/sharp`, or `resvg.wasm`.
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate US and international copyright clearance with `allowCookieFallback: false` directly against `resolveBookMetadataStatus(bookId)` (eliminating shared status map races and returning `503 no-store` fail-closed on transient Supabase metadata outages, `404 no-store` on confirmed missing rows, `503 no-store` on non-US unconfigured lookups, and `451` tagged with `options.cacheTagScope` defaulting to `book-content` + `book:<id>` on restricted volumes), and collapse `Vary` strictly to `'Accept-Encoding'` via `resolveBookAssetVaryHeader` ONLY when `metadata !== null && metadata.copyright !== true && isBookPublicDomainInJurisdiction(metadata, 'US').isAllowed && isBookPublicDomainInJurisdiction(metadata, 'MX').isAllowed` (universally public-domain clearance); otherwise emit `resolveVaryCountryHeader()`.
- **Design Rationale (`@rationale`)**:
  - Separating jurisdiction enforcement from Satori/Resvg rendering keeps `/api/books/content` free of the ~22 MB `next/og` bundle trace, while collapsing `Vary` on universally public-domain classics unifies ~200 country Edge cache keys into a single global CDN entry with zero Edge Middleware.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts), [`src/app/api/books/content/route.ts`](../../src/app/api/books/content/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/jurisdiction-gate.test.ts`](../../src/app/api/books/content/jurisdiction-gate.test.ts) (6 tests)

#### [`src/app/api/books/content/metadata-cache.ts`](../../src/app/api/books/content/metadata-cache.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-side shared LRU metadata (`MAX_METADATA_CACHE_ENTRIES` = `MAX_SHARED_BOOK_METADATA_ENTRIES` via `getSharedBookMetadataCache()`, `CACHE_TTL_MS = 5m`) powering `/api/books/content` copyright resolution and private Cloudflare R2 streaming across Supabase and curated fixtures.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse shared `globalThis.__bookariumMetadataCache` via `getSharedBookMetadataCache()` (`bounded-lru.ts`, `5m` isolate TTL so `--hard-delete` takedowns never re-poison Edge CDN), track confirmed missing volumes (`bookNotFoundLruCache`, fail-closed without `FEATURED_HERO_BOOKS` rescue when Supabase is configured) alongside transient configured Supabase errors (`unavailable`, fail-closed without fallback caching) via `resolveBookMetadataStatus()`, and coalesce concurrent cold misses via `coalesceInFlight` (`inFlightMetadataLookups`) backed by a per-ID 24h `createOptionalDataCache` (`['bookarium-content-metadata-v1', String(bookId)]`, tags `['books-metadata', 'book:<id>']`, throwing `MetadataNotFoundSentinel` / `MetadataUnavailableSentinel` so neither missing rows nor outages persist in Next.js Data Cache).
  - Preserve bundled `hero.translators` in `getFeaturedHeroFallback` for unconfigured Mode-0 previews (`!isSupabaseConfigured()`), enrich Supabase book metadata missing author lifespans from `FEATURED_HERO_BOOKS` (`enrichWithFeaturedLifespans`) after filtering malformed JSONB elements (`sanitizeMetadataContributors`), and distinguish `'found' | 'not_found' | 'unavailable' | 'unconfigured'` outcomes cleanly via `resolveBookMetadataStatus` / `resolveBookMetadata` without throwing.
- **Design Rationale (`@rationale`)**:
  - Sharing `BoundedLruCache` primitives and server metadata entries across routes keeps serverless cold/warm invocations predictable without risking OOM memory spikes on massive omnibus volumes.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-070](../decisions/adr-066-079.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/books/content/jurisdiction-gate.ts`](../../src/app/api/books/content/jurisdiction-gate.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/app/api/books/content/metadata-cache.test.ts`](../../src/app/api/books/content/metadata-cache.test.ts) (12 tests)

#### [`src/app/api/books/content/route.ts`](../../src/app/api/books/content/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Multi-purpose non-OG book asset endpoint streaming plain-text volumes (`type=''`), original EPUB/HTML-ZIP archives (`type=epub|html_zip`), and legacy R2-backed cover JPEGs (`type=cover`), strictly isolated from `next/og` / `@img/sharp` / `resvg.wasm` (`src/proxy.ts`-excluded, guarded directly via `guardContentAssetRequest`).
- **Behavioral Invariants (`@invariant`)**:
  - Reject disallowed query params (`ALLOWED_CONTENT_QUERY_KEYS`: `id`, `type` only — `?s=` and `?url=` rejected with `400 no-store`) and unsupported `type` values (`SUPPORTED_CONTENT_TYPES`: `''`, `'cover'`, `'epub'`, `'html_zip'` — legacy `type=card` returns `400 no-store`) ahead of rate limiting, enforce defense-in-depth Fetch Metadata isolation (`guardContentAssetRequest` returning `403 no-store` on browser deeplinks and `cross-site` hotlinks for text, `type=epub|html_zip`, and `type=cover`, plus disallowed bot UAs and non-`empty` destinations on text/archives, while exempting headerless crawlers/Node probes), enforce mode-scoped and stacked context-scoped rate limiters (checking `bookContentRateLimiter` first for all plain-text/archive requests plus `bookContentUnverifiedRateLimiter` when unverified, alongside `bookCoverRateLimiter`) partitioned by `/64`-normalized IP keys (`getRateLimitClientKey`), emit `resolveBookAssetVaryHeader(resolvedMetadata)` on `200` jurisdiction-filtered streams (`'Accept-Encoding'` for global `Life+100`-cleared volumes, `resolveVaryCountryHeader()` otherwise), reject HTTP `200` `text/html` outage/interstitial pages (`isHtmlPayload`), and bound payloads (`MAX_R2_BOOK_BYTES` text, `MAX_R2_ARCHIVE_BYTES` archive with `PK\x03\x04` magic-byte check, and `MAX_R2_COVER_BYTES` cover).
  - Enforce `HTTP 451` gatekeeping whenever resolved metadata restricts a volume in the caller's jurisdiction (including US `copyright === true` blocks) on plain-text and `type=epub|html_zip` requests via `enforceBookAssetJurisdictionGate` (`jurisdiction-gate.ts`), fail closed with `503` on transient configured DB outages across both US and international callers (`404` on confirmed missing rows) while bypassing `resolveBookMetadata` for `type=cover` requests; emit `Cross-Origin-Resource-Policy: same-origin` on all responses.
  - Serve `type=cover`, streamed decompressed UTF-8 text (`books/<id>.txt.gz` validated via `fetchR2BookTextStream` + `gunzipBounded` pre-header bomb check, coalesced behind an isolated internal `AbortController` in `acquireCoalescedR2TextStream` so a leader disconnect never aborts concurrent waiters, and always emitted in `64 KiB` `ReadableStream` chunks with zero warm-RAM text buffering so multi-byte volumes never exceed Vercel's 4.5 MB buffered limit or re-poison Edge CDN after takedowns), and fallback archives (`type=epub|html_zip` with `request.signal` abort forwarding, `Content-Disposition: attachment`, and sandboxed `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'none'`) strictly from private Cloudflare R2 (`404` short-circuit ahead of R2 `GET` and `HEAD` probes whenever projected `contentFormat` is incompatible—plain text skips R2 for `'epub' | 'html_zip' | 'none'`, archives skip R2 for `'none' | 'txt'` or mismatched archive types—enriching plain-text `404` payloads with `availableFormat` via `headR2AvailableArchiveFormat` only when format is unknown or `'txt'`, and `503` when R2 is unconfigured for plain text/archives or `404` for covers, zero Project Gutenberg or external mirror fallback), fail closed cleanly via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, decouple `Cache-Control: public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000` from `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000` on `200` text/archive responses (`maxDuration = 120`, `supportsCancellation: true`), and attach surgical `Vercel-Cache-Tag` (`covers,cover:<bookId>` on `200` and confirmed `404` cover responses, `book-content,book:<bookId>` on `200` plain-text and archive responses) while keeping `no-store` errors untagged.
- **Design Rationale (`@rationale`)**:
  - Keeping R2 credentials server-only eliminates browser/runtime Project Gutenberg requests and external cover hotlinking completely, isolating `/api/books/content` from `next/og` sheds ~22 MB of serverless trace per deployment, excluding it from `src/proxy.ts` removes duplicate Fluid Compute invocations on CDN hits, and collapsing `Vary` on `Life+100`-cleared classics eliminates ~200× country cache fragmentation.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/content/route.test.ts`](../../src/app/api/books/content/route.test.ts) (36 tests) + [`src/app/api/books/content/route.security.test.ts`](../../src/app/api/books/content/route.security.test.ts) (9)

#### [`src/app/api/books/route.ts`](../../src/app/api/books/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Read-only Edge/serverless catalog gateway serving paginated searches, ID lookups, and the 2-spread rotating quote pool (`?pool=quotes`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), strict parameter allowlisting (`ALLOWED_CATALOG_QUERY_KEYS`, dev-only `?country=`) and enum/boolean validation (`validateCatalogQueryParams` -> `400 no-store`), `booksApiRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses.
  - Fail closed with HTTP `504` on PostgreSQL statement timeouts (`57014`) and HTTP `503` with `Cache-Control: no-store, max-age=0` on transient Supabase outages or `pool=quotes` unavailability; never return static fixture fallback on live DB errors.
  - Differentiate CDN caching by query mode (`no-store, max-age=0` untagged for `result.source === 'cache'`; `s-maxage=43200` + `Vary: Accept-Encoding` + `Vercel-Cache-Tag: quotes` for `?pool=quotes`; `s-maxage=604800` + `Vary: Accept-Encoding` strictly for `include_restricted_metadata=true`; `s-maxage=86400` + `Vary: resolveVaryCountryHeader()` for country-filtered pages including plain `?ids=...&has_quotes=true`) while normalizing country-agnostic `?pool=quotes` and `include_restricted_metadata=true` metadata (`clientCountry: 'GLOBAL'`, `jurisdictionRule: 'US_PUBLIC_DOMAIN'`).
- **Design Rationale (`@rationale`)**:
  - Prevents Vercel Edge CDN cache poisoning during DB outages, stops query-cache busting abuse, and shields the 78k-row database via global CDN offloading.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/route.test.ts`](../../src/app/api/books/route.test.ts) (13 tests)

#### [`src/app/api/books/taxonomies/route.ts`](../../src/app/api/books/taxonomies/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Read-only Edge/serverless gateway serving weekly pre-aggregated Main Categories, Curated Reading Lists, Top Authors, and fixed Genre/Language/Era hub counts from `public.catalog_taxonomies`, plus on-demand single-row full-corpus author stats (`?author_slug=<slug>`), collection stats (`?collection_kind=<category|reading_list>&collection_slug=<slug>`), and global archive observatory stats (`?corpus_stats=1`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), strict query allowlisting and mutual exclusivity (`kind`: `'category' | 'reading_list' | 'author' | 'genre' | 'language' | 'era' | 'corpus'`, `author_slug` matching `/^[a-z0-9-]{1,80}$/`, paired `collection_kind` `'category' | 'reading_list'` + `collection_slug` matching `/^[a-z0-9-]{1,80}$/`, or `corpus_stats=1`), `catalogTaxonomiesRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses; keep standard directory projections excluding `stats` so payloads stay `< 150 KB`; shield `public.catalog_taxonomies` with separate 5-minute L4 `BoundedLruCache` instances (`__bookariumTaxonomiesCache` max `8`, `__bookariumAuthorStatsCache` max `64`, `__bookariumCollectionStatsCache` max `64`, and `__bookariumCorpusStatsCache` max `1`, isolating nonexistent slugs in `60s` `256`-entry negative-hit caches `__bookariumAuthorStatsNegativeCache` / `__bookariumCollectionStatsNegativeCache` so misses never evict hot entries) and `coalesceInFlightWithLeader` cold-miss coalescing (caching strictly non-empty live Supabase responses); serve populated live responses with `Cache-Control: public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000`, `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000`, `Vary: Accept-Encoding`, and `Vercel-Cache-Tag: catalog,taxonomies` (while pending `rowExists && stats === null` rows stay `max-age=60, s-maxage=300`); return `HTTP 503` with `Cache-Control: no-store, max-age=0` on live Supabase errors while returning curated/null fallbacks untagged with `no-store, max-age=0` only when Supabase is unconfigured or empty.
- **Design Rationale (`@rationale`)**:
  - Serving pre-aggregated taxonomies and single-row statistics via a dedicated cookie-free endpoint keeps Catalog filter drawers and `/compendium` views synchronized 1:1 with `public.books` without runtime `GROUP BY` full-table scans on 78k+ rows.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-091](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.catalog_taxonomies`
- **Test Contract**: [`src/app/api/books/taxonomies/route.test.ts`](../../src/app/api/books/taxonomies/route.test.ts) (10 tests)

#### [`src/app/api/books/translations/route.ts`](../../src/app/api/books/translations/route.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Stateless API route handler (`GET /api/books/translations`) serving FRBR-linked alternate language editions filtered by resolved client copyright jurisdiction.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), IP rate limiting (`booksApiRateLimiter`), reject unknown query keys outside `id` (plus dev-only `country`), and validate numeric `bookId` within `1..MAX_BOOK_ID` (`10_000_000`).
  - Emit `Cache-Control` with `Vary: isGloballyPublicDomain ? 'Accept-Encoding' : resolveVaryCountryHeader()` (`Accept-Encoding` when every readable non-copyrighted edition in the pre-country work cluster clears both `US` and `MX` `Life+100`, otherwise `x-vercel-ip-country, Accept-Encoding` default adding `cf-ipcountry` when `TRUST_CLOUDFLARE_HEADERS=true`) and `Vercel-Cache-Tag: translations` on `200` responses (disabling cookie-based jurisdiction fallback so cookies never poison Edge caches), and fail closed with `Cache-Control: no-store` (`createNoStoreErrorResponse`) on `400`/`503`/`504` outage or timeout errors (never poisoning Edge caches with `HTTP 200 []`).
- **Design Rationale (`@rationale`)**:
  - Varying Edge caches strictly by Geo-IP country prevents cross-jurisdiction public-domain leakage while pinning error responses to `no-store` prevents Edge caching transient failures.
- **Governing Decisions (`@adr`)**: [ADR-010](../decisions/adr-001-035.md), [ADR-016](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/books/translations/route.test.ts`](../../src/app/api/books/translations/route.test.ts) (6 tests)

#### [`src/app/api/client-errors/route.ts`](../../src/app/api/client-errors/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Same-origin, quota-bounded `POST /api/client-errors` ingestion endpoint forwarding sanitized browser Error Boundary, chunk-load skew, and runtime JS failure beacons to `reportServerError`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest`, `isSameOriginBrowserRequest`, isolated `clientErrorsRateLimiter` (`10 req/min/IP`), `application/json` or `text/plain` `Content-Type` allowlist (`415 no-store`), streamed `MAX_CLIENT_ERROR_BODY_BYTES` (`2 KiB`) body cap (`413 no-store`), strict enum/length schema validation, and `/auth` / `/auth/*` route suppression; emit zero PII and return `204 No Content` with `private, no-store, max-age=0`.
- **Design Rationale (`@rationale`)**:
  - A tiny first-party beacon endpoint gives real-browser crash observability with zero third-party CSP widening, zero new privacy sub-processors, and predictable compute bounds even under deploy errors or automated spam.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-073](../decisions/adr-066-079.md), [ADR-094](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/client-errors/route.test.ts`](../../src/app/api/client-errors/route.test.ts) (5 tests)

#### [`src/app/api/dictionary/route.ts`](../../src/app/api/dictionary/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Cookie-free read-only Edge/serverless gateway serving bounded 2-letter classic English dictionary prefix shards (`dict/en/<prefix>.json.gz`) from private Cloudflare R2 with 30-day shared CDN caching.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store`), strict query allowlisting (`prefix` only -> `400 no-store`), `dictionaryRateLimiter` (`60 req/min/IP` -> `429`), strict `/^[a-z]{1,2}$/` prefix validation (`400 no-store`, capping global CDN keys at `702`), bounded `64`-entry `5m` `BoundedLruCache` (`globalThis.__bookariumDictionaryShardCache`) + `coalesceInFlight`, `Vercel-Cache-Tag: dictionary`, `Vary: Accept-Encoding`, `CORP: same-origin`, `nosniff`, `404` (`s-maxage=86400`) on confirmed misses, and fail-closed `503 no-store` on unconfigured/error R2 states.
- **Design Rationale (`@rationale`)**:
  - Sharding Webster's 1913 lexicographical JSON into 2-letter prefixes caps CDN cardinality at 702 keys, eliminates third-party runtime API calls, and keeps reader lookups private and near-zero cost.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-095](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/dictionary/route.test.ts`](../../src/app/api/dictionary/route.test.ts) (4 tests)

#### [`src/app/api/profiles/card/profile-card-render.ts`](../../src/app/api/profiles/card/profile-card-render.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared server-side Satori OpenGraph PNG renderers for both the cached neutral ADR-033 Scholar Sanctuary fallback card and themed public scholar cards.
- **Behavioral Invariants (`@invariant`)**:
  - Cache the neutral fallback PNG strictly once on `globalThis.__bookariumNeutralScholarCardBytes` with per-key in-flight coalescing (`__bookariumNeutralScholarCardInFlightMap`), never interpolate unverified or private handle fields onto neutral fallback cards, and render public cards strictly from pre-filtered `PublicScholarCardPayload` fields and validated `?s=` tokens.
- **Design Rationale (`@rationale`)**:
  - Separating Satori card element trees and isolate-level byte caching from the `/api/profiles/card` route handler mirrors `asset-renders.ts` and keeps HTTP rate-limiting and ADR-033 dispatch crisp and easy to audit.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/profiles/card/route.ts`](../../src/app/api/profiles/card/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/profiles/card/profile-card-render.test.ts`](../../src/app/api/profiles/card/profile-card-render.test.ts) (3 tests)

#### [`src/app/api/profiles/card/route.ts`](../../src/app/api/profiles/card/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Stateless Next.js GET route orchestrating rate limits, handle validation (`isValidScholarHandle`), canonical `?s=` redirects (`createCanonicalShareCardRedirect`), and delegated Satori profile card rendering (`profile-card-render.ts`) with strict ADR-033 anti-enumeration fallback and isolate-cached neutral fallback bytes.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), `profileCardRateLimiter` via `getRateLimitClientKey` (`maxDuration = 15`), reject disallowed query keys outside `ALLOWED_PROFILE_CARD_QUERY_KEYS` with `createNoStoreErrorResponse` (`400 no-store`) and unexpected runtime failures with `503 no-store`, validate `?s=<token>` synchronously via `decodeProfileCardShareToken` ahead of Supabase queries (returning Edge-cached `307` canonical redirects via `createCanonicalShareCardRedirect` on invalid tokens), validate handles via `isValidScholarHandle` (`public-profile-queries.ts`), collapse invalid/malformed handles onto `INVALID_HANDLE_NEUTRAL_CARD_HEADERS` (`s-maxage=86400`, untagged), valid-syntax missing/private profiles onto `max-age=300, s-maxage=300, stale-while-revalidate=3600` tagged `scholar-card,scholar-card:<handle>`, and transient Supabase outages onto `UNAVAILABLE_NEUTRAL_CARD_HEADERS` (`no-store`) via `renderNeutralScholarCardResponse` while rendering public profiles via `renderPublicScholarCardResponse` with `max-age=300, s-maxage=300, stale-while-revalidate=3600` and `Vercel-Cache-Tag: scholar-card,scholar-card:<handle>`, and emit `Cross-Origin-Resource-Policy: cross-origin`.
- **Design Rationale (`@rationale`)**:
  - Separating Satori card rendering (`profile-card-render.ts`) and shared canonical redirect helpers (`og-card-renderer.ts`) keeps security headers and rate limits crystal-clear in `route.ts` while blocking Satori CPU amplification and profile enumeration.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/api/profiles/card/route.test.ts`](../../src/app/api/profiles/card/route.test.ts) (5 tests)

#### [`src/app/api/profiles/directory/route.ts`](../../src/app/api/profiles/directory/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Cookie-free, read-only GET route serving the double-opt-in Public Scholar Directory (`get_public_scholar_directory` RPC) capped at 10 Edge-cached pages (`24` scholars/page) with zero free-text search and zero free-text bio on grid cards.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store`), `ALLOWED_DIRECTORY_QUERY_KEYS = new Set(['page'])` (`400 no-store` on any unknown/search param), integer `page` strictly in `[1, 10]` (`400 no-store` out of range), `profileDirectoryRateLimiter` (`60 req/min/IP` -> `429`), bounded `12`-entry `5m` isolate `BoundedLruCache` (`globalThis.__bookariumScholarDirectoryCache`) + `coalesceInFlight`, Edge headers `s-maxage=600, stale-while-revalidate=3600`, `Vercel-Cache-Tag: scholar-directory`, `Vary: Accept-Encoding`, Mode 0 empty `200 no-store` when Supabase is unconfigured, and fail-closed `503 no-store` on RPC errors logged via `reportServerError`.
- **Design Rationale (`@rationale`)**:
  - Bounding cardinality strictly to 10 global cache keys with zero free-text search prevents abusive query explosions and guarantees near-zero Supabase egress and Vercel invocation usage while honoring ADR-033 double-opt-in scholar privacy.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-097](../decisions/adr-093-110.md)
- **AST Blast Radius**: 0 runtime, 1 type-only ([`src/hooks/queries/useScholarDirectory.ts`](../../src/hooks/queries/useScholarDirectory.ts) *(type)*)
- **Cross-Boundary Coupling**: RPCs: `public.get_public_scholar_directory()`
- **Test Contract**: [`src/app/api/profiles/directory/route.test.ts`](../../src/app/api/profiles/directory/route.test.ts) (6 tests)

#### [`src/app/api/profiles/revalidate/route.ts`](../../src/app/api/profiles/revalidate/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authenticated, same-origin POST route handler surgically evicting a scholar's own `/u/[username]` metadata LRU (`evictServerProfileCache`), Next.js Data Cache tags (`scholar-profile:<handle>`, `scholar-card:<handle>`), and layout path cache after public profile or visibility edits.
- **Behavioral Invariants (`@invariant`)**:
  - Reject disallowed query parameters (`400 no-store`), enforce `profileRevalidateRateLimiter` by IP and authenticated `user:<id>` (`429`, `maxDuration = 15`), require strict same-origin CSRF checks via `isSameOriginBrowserRequest` (rejecting `cross-site`, `same-site`, and headerless requests -> `403 no-store`) and `Content-Type: application/json` (`415 no-store`), reject oversized `Content-Length` or streamed request bodies exceeding `MAX_BODY_BYTES` (`2048`) with `413 no-store` before full buffering, return `503 no-store` when Supabase is unconfigured, require an authenticated Supabase session (`401 no-store`), derive the primary handle strictly from `supabase.rpc('get_own_profile')` (never trusting arbitrary client handles), allow at most one validated optional `previousUsername` only when `ownProfileExists` is true and either `previousUsername === ownHandle` or `supabase.rpc('get_public_profile_by_username')` confirms no active public scholar owns that handle (failing closed on RPC errors or live owners), purge at most 2 handles via `evictServerProfileCache`, `revalidateTag(tag, { expire: 0 })`, and `revalidatePath('/u/<handle>', 'layout')`, and always respond `no-store` with `same-origin` CORP headers.
- **Design Rationale (`@rationale`)**:
  - Surgical per-handle invalidation ensures public sanctuary visibility toggles (`is_public = false`), bio edits, and handle renames propagate immediately without flushing unrelated scholars' caches or introducing unauthenticated purge abuse.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: RPCs: `public.get_own_profile()`, `public.get_public_profile_by_username()`
- **Test Contract**: [`src/app/api/profiles/revalidate/route.test.ts`](../../src/app/api/profiles/revalidate/route.test.ts) (8 tests)

#### [`src/app/auth/callback/route.ts`](../../src/app/auth/callback/route.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: OAuth PKCE code exchange (`GET /auth/callback`) and Login-CSRF-protected email OTP verification callback route (`GET` -> `/auth/verify` interstitial + `POST /auth/callback`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `authCallbackRateLimiter` (`429 no-store`) and bounded auth token lengths (`MAX_AUTH_TOKEN_LENGTH = 512`) ahead of Supabase Auth exchanges; validate origins via `resolveCanonicalAuthOrigin`, constrain `?next=` targets via `sanitizeRedirectPath`, strip recovery query routes on non-recovery flows (`stripRecoveryFromRedirectPath`), and allowlist strictly known `VALID_OTP_TYPES`.
  - Redirect bare `GET` `token_hash` links (`307 no-store`) to `ROUTES.AUTH_VERIFY` without mutating auth state so email scanners and cross-site `<img src>`/`<a>` probes cannot consume single-use OTPs; require same-origin `Origin`/`Sec-Fetch-Site` validation on `POST /auth/callback` via shared `isSameOriginBrowserRequest` ahead of `verifyOtp` (treating privacy-forced `Origin: null` as absent only when `Sec-Fetch-Site === 'same-origin'` and matching rightmost trusted proxy origins via `resolveTrustedRequestOrigin` alongside `targetOrigin` and `requestOrigin`); wrap every redirect with `applyAuthRedirectHeaders` (`Cache-Control: no-store, max-age=0` + `Cross-Origin-Resource-Policy: same-origin`), propagate protocol-aware `secure: secureCookie` to `createClient()`, catch transient `createClient()`/`exchangeCodeForSession`/`verifyOtp` exceptions cleanly into `/?auth_error=verification_failed` redirects, map cross-device PKCE verifier failures cleanly, and stamp `AUTH_HINT` + conditional `CLIENT_IP_SYNC` cookies (omitting `CLIENT_IP_SYNC` on recovery and `/auth/confirm-deletion` flows).
- **Design Rationale (`@rationale`)**:
  - Prevents Login CSRF, email-scanner single-use token burning, open redirects, brute-force/DoS amplification against Supabase Auth, accidental recovery-mode entry via normal logins, and confusing error screens on secondary mobile mail clients.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-auth-hint`, `bookarium-client-ip-sync`
- **Test Contract**: [`src/app/auth/callback/route.test.ts`](../../src/app/auth/callback/route.test.ts) (17 tests)

#### [`src/app/covers/[file]/route.ts`](../../src/app/covers/[file]/route.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Crawler-accessible, same-origin JPEG cover route (`/covers/<id>.jpg`) streaming R2 artwork outside `/api/*` while enforcing browser anti-deeplink & hotlink Fetch Metadata isolation.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardContentAssetRequest(request)` (`403 no-store` on browser tab `navigate`/`document` deeplinks and `cross-site` subresource hotlinks while permitting headerless SEO crawlers and same-origin `<img>` requests), validate strict `<id>.jpg` digits, enforce `bookCoverRateLimiter`, reject unexpected query params, and serve `30d` CDN-cached JPEGs strictly from private R2 (`24h` tagged Edge cache on confirmed `not_found` `404`s; `404 no-store` on unconfigured; `502`/`503 no-store` on upstream failures).
- **Design Rationale (`@rationale`)**:
  - Separating clean `.jpg` URLs from `/api/*` enables Googlebot-Image & social crawlers to fetch verified book covers under `robots.ts` while keeping raw plain-text books and third-party browser hotlinking blocked.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/covers/[file]/route.test.ts`](../../src/app/covers/[file]/route.test.ts) (4 tests)

#### [`src/app/og/books/[file]/route.ts`](../../src/app/og/books/[file]/route.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Crawler-accessible stateless `1200x630` OpenGraph reading card endpoint (`/og/books/<id>.png`) operating outside `/api/*` for social unfurlers and fallback `Book.image` structured data.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), validate `<id>.png` pattern strictly, allow exclusively signed share tokens (`?s=`) while redirecting malformed `?s=` probes (`307` Edge-cached `24h`) to the clean canonical `/og/books/<id>.png` URL ahead of DB/Satori I/O, enforce `bookCardRateLimiter`, fail closed via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, apply unified US + non-US `HTTP 451` / `503` jurisdiction gatekeeping (`enforceBookAssetJurisdictionGate` with `{ cacheTagScope: 'book-og' }` so cached `451` responses stay purgeable via `book-og`), and emit `Cross-Origin-Resource-Policy: cross-origin` with `24h` CDN caching.
- **Design Rationale (`@rationale`)**:
  - Exposing clean `.png` OpenGraph card URLs outside `/api/*` satisfies `robots.txt`, prevents `?s=` cache-busting Satori CPU amplification without breaking truncated links, and guarantees zero `404` schema/social images even for volumes without R2 cover art.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/og/books/[file]/route.test.ts`](../../src/app/og/books/[file]/route.test.ts) (4 tests)

#### [`src/instrumentation.ts`](../../src/instrumentation.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Next.js 16 server instrumentation hooks (`register`, `onRequestError`) and sanitized structured JSON error formatting (`formatSanitizedRequestErrorLog`) for Vercel Runtime Logs.
- **Behavioral Invariants (`@invariant`)**:
  - Strip URL query strings and fragments (`stripQueryAndHash`) before logging `request.path`, never serialize cookies/headers/tokens, and emit single-line JSON via `console.error` so unhandled RSC, Route Handler, and Server Action failures are observable without PII or secret leakage.
- **Design Rationale (`@rationale`)**:
  - Adding Next.js's built-in `onRequestError` hook gives zero-dependency server error observability across App Router boundaries without shipping client telemetry SDKs or exposing auth callback parameters.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-085](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/instrumentation.test.ts`](../../src/instrumentation.test.ts) (3 tests)

#### [`src/proxy.ts`](../../src/proxy.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Edge middleware proxy coordinating scanner-probe fast-404 short-circuiting, early bulk-scraper `403` denial (`isDisallowedScraperBotUserAgent`), scoped RFC 9110 `Accept: text/markdown` negotiation on `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown `404` paths (`404 no-store`, `Vary: Accept`) via `src/lib/markdown-negotiation.ts`, untrusted internal header scrubbing (`x-nonce`, `x-bookarium-*`), per-request cryptographic CSP nonce attachment on `(app)` HTML document routes, jurisdiction resolution (`x-vercel-ip-country` / `bookarium-geo-country`), share token forwarding (`?s=`), and conditional Supabase SSR session refresh while excluding stateless CDN-cached `/covers/*`, `/og/*`, `/llms.txt`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, `/api/client-errors`, and zero-auth `(public)` static/ISR routes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) from proxy execution.
- **Behavioral Invariants (`@invariant`)**:
  - Fast-reject automated CMS/webshell/secret/repo scanner paths (`isScannerProbePathname`, excluding `/.well-known/*`) with a cacheable `404` (`s-maxage=86400`, `nosniff`, `CORP: same-origin`) and `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`isDisallowedScraperBotUserAgent`) with a non-cacheable `403` (`private, no-store, max-age=0`) ahead of Markdown negotiation, `updateSession`, and SSR; serve explicit `Accept: text/markdown` `GET`/`HEAD` requests (skipping `rsc: 1` and prefetches) strictly on `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app paths (`!isKnownAppPathname`, `404`, `no-store`, `Vary: Accept`) while appending `Accept` to `Vary` on normal `/` HTML responses without touching `(public)` `7d` ISR hubs; exclude stateless CDN routes (`/covers/*`, `/og/*`, `/llms.txt`, `/api/books` exact, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, `/api/client-errors`), `/.well-known/*`, and read-only `(public)` static/ISR routes (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages*`, `/privacy*`, `/terms*`, `/copyright*`, `/about*`, `/contact*`) in `config.matcher` (while keeping `guardContentAssetRequest` enforced directly inside `/api/books/content/route.ts` and `/covers/[file]/route.ts`); scrub incoming client-supplied `x-nonce`, `content-security-policy`, `content-security-policy-report-only`, `x-bookarium-share-token`, and `x-bookarium-country` headers before resolving trusted values; generate a fresh 128-bit CSP nonce (`generateCspNonce`) and enforce `'nonce-...' 'strict-dynamic'`, `worker-src 'self' blob:`, and HTTPS-gated `upgrade-insecure-requests` (`buildContentSecurityPolicy`) strictly on matched `(app)` HTML document navigations (`shouldAttachDocumentCspNonce`, skipping `/auth/callback`) without exposing `x-nonce` on `response.headers` or mutating stateless `/api/*`/`/covers/*`/`/og/*` CDN responses, while enforcing `Cache-Control: no-store, max-age=0` and `Referrer-Policy: origin` on `/auth/verify`; skip `updateSession` on public `/api/books*`, `/api/profiles*`, `/covers/*`, and `/og/*` paths, `/auth/*` routes, service-worker precaches, and Next.js router prefetches while only emitting `bookarium-geo-country` cookies on human interactive requests when missing or changed (`!isPublicStatelessApi && !isSwPrecache && !isAuthCallback && !isPrefetchRequest && !isBotRequest`), and omit response `x-bookarium-country` stamps on stateless `/covers/*`, `/api/books/taxonomies`, and `/api/profiles/*` routes; configure browser-readable geo/override cookies with `sameSite: 'lax'` and protocol-aware `secure: isHttpsRequest(request)`.
  - Bypass SSR token rotation on all App Router RSC navigations (`rsc: 1`); only set `x-middleware-override-headers` when `validShareToken` or scrubbed spoofed internal headers are present on content asset routes.
- **Design Rationale (`@rationale`)**:
  - Excluding `/api/books/content` and `(public)` ISR discovery hubs eliminates duplicate Fluid Compute invocations on Edge cache hits while retaining direct `guardContentAssetRequest` isolation inside content handlers and strict per-request CSP nonces across every authenticated/interactive `(app)` route.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-035](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-dev-country-override`, `bookarium-geo-country` · Env Vars: `NODE_ENV`
- **Test Contract**: [`src/proxy.test.ts`](../../src/proxy.test.ts) (18 tests)

### Layer: App Router Pages & Layouts (51 Contracted)

#### [`src/app/(app)/account/layout.tsx`](<../../src/app/(app)/account/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining canonical metadata and robots noindex directives for the Scholar Account Hub.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/account/layout.test.tsx`](<../../src/app/(app)/account/layout.test.tsx>) (2 tests)

#### [`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Authenticated Scholar Workspace page orchestrating Profile, Accolades, Preferences, and `<ConnectedAccountSecuritySection />` tabs while syncing header chrome via `useRegisterAppShellChrome`.
- **Behavioral Invariants (`@invariant`)**:
  - Gate mobile swipe transitions via `useTouchDevice()`, consume directional route slides via `consumePendingNavigationDirection()`, isolate store mutations inside connected section components (`ConnectedAccountSecuritySection`, `ConnectedAccountPreferencesSection`), and fall back gracefully to standalone `<Navbar />` when rendered outside `AppShellChromeProvider`.
- **Design Rationale (`@rationale`)**:
  - Keeps account settings navigation seamless with the persistent `(app)` navbar while isolating security/erasure logic inside modular connected sections.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/account/page.test.tsx`](<../../src/app/(app)/account/page.test.tsx>) (30 tests)

#### [`src/app/(app)/auth/confirm-deletion/layout.tsx`](<../../src/app/(app)/auth/confirm-deletion/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout enforcing `robots: { index: false, follow: false }` metadata on the account deletion confirmation route.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/auth/confirm-deletion/layout.test.tsx`](<../../src/app/(app)/auth/confirm-deletion/layout.test.tsx>) (2 tests)

#### [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Email-verified GDPR account deletion confirmation route enforcing fresh OTP JWT `amr` re-authentication ahead of irreversible erasure.
- **Behavioral Invariants (`@invariant`)**:
  - Require `verifyDeletionSession()` (fresh `<= 30 min` `'otp'`/`'magiclink'` JWT `amr` re-authentication) before unlocking `deleteAccount()`, offer a one-click re-request flow (`requestAccountDeletion`) when expired or unauthenticated, clear `profiles.deletion_requested_at` best-effort via `cancel_account_deletion_challenge()` when clicking `"Cancel & Keep Account"`, enumerate every erased cloud, telemetry, offline IndexedDB, and local browser cache category in confirmation and success disclosures, and never invoke partial client wipes if server erasure fails (`Rule 9`).
- **Design Rationale (`@rationale`)**:
  - Enforcing out-of-band email link re-authentication protects accounts against session hijacking and accidental permanent data erasure.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: RPCs: `public.cancel_account_deletion_challenge()`
- **Test Contract**: [`src/app/(app)/auth/confirm-deletion/page.test.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.test.tsx>) (9 tests)

#### [`src/app/(app)/auth/verify/layout.tsx`](<../../src/app/(app)/auth/verify/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout enforcing `robots: { index: false, follow: false }` metadata on the Login-CSRF-safe email verification interstitial (paired with `next.config.ts` `Cache-Control: no-store, max-age=0` & `Referrer-Policy: origin`).
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/auth/verify/layout.test.tsx`](<../../src/app/(app)/auth/verify/layout.test.tsx>) (2 tests)

#### [`src/app/(app)/auth/verify/page.tsx`](<../../src/app/(app)/auth/verify/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Login-CSRF-safe 1-click email link confirmation interstitial submitting a same-origin `POST /auth/callback` form with zero inline scripts.
- **Behavioral Invariants (`@invariant`)**:
  - Validate `token_hash` length (`<= 512`), allowlist strictly known email OTP types (`signup`, `email`, `recovery`, `magiclink`, `invite`, `email_change`), sanitize `next` via `sanitizeRedirectPath`, warn already-signed-in users (`SUPABASE_AUTH_COOKIE_PATTERN`) unconditionally before consuming `magiclink`/`email`/`signup`/`invite`/`recovery` links regardless of `?next=`, and never auto-consume tokens on `GET`.
- **Design Rationale (`@rationale`)**:
  - Requiring explicit user form submission blocks Login CSRF and stops corporate email link-scanners from burning single-use OTP links before the scholar opens them.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/auth/callback`
- **Test Contract**: [`src/app/(app)/auth/verify/page.test.tsx`](<../../src/app/(app)/auth/verify/page.test.tsx>) (4 tests)

#### [`src/app/(app)/compendium/layout.tsx`](<../../src/app/(app)/compendium/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining canonical `/compendium` SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the Literary Compendium Reference Atlas.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(app)/compendium/layout.test.tsx`](<../../src/app/(app)/compendium/layout.test.tsx>) (2 tests)

#### [`src/app/(app)/compendium/page.tsx`](<../../src/app/(app)/compendium/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Async Server Component entrypoint for `/compendium` hydrating 24h `unstable_cache`-backed `public.catalog_taxonomies` (`author`, `reading_list`, `category`, `genre`, `language`, `era`) into the interactive `<CompendiumClient />` Reference Atlas under strict per-request nonce CSP.
- **Behavioral Invariants (`@invariant`)**:
  - Skip redundant SSR taxonomy queries on client-side App Router RSC transitions (`isClientSideNavigation()`) and anonymous Service Worker shell precaches (`isServiceWorkerPrecacheRequest()`), wrap `<CompendiumClient />` in `<Suspense>` with a `150ms`-delayed in-content fallback beneath the persistent `<Navbar />` shell for `useSearchParams()`, inherit full `<Providers>` and SSR jurisdiction hydration from `(app)/layout.tsx`, and degrade gracefully to `initialTaxonomies={null}` whenever Supabase is unconfigured or unavailable.
- **Design Rationale (`@rationale`)**:
  - Placing `/compendium` under `(app)` keeps strict CSP nonces, React Query, `GlobalTitleTooltip`, and live country resolution active while 24h Data Caching keeps origin database load negligible.
- **Governing Decisions (`@adr`)**: [ADR-090](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/compendium/page.test.tsx`](<../../src/app/(app)/compendium/page.test.tsx>) (4 tests)

#### [`src/app/(app)/error.tsx`](<../../src/app/(app)/error.tsx>)

- **Intended Scope (`@scope`)**: Route-level React Error Boundary providing graceful `rounded-3xl` recovery UI, alert `AmbientSanctuaryGlow` wash, and diagnostic fallback.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/error.test.tsx`](<../../src/app/(app)/error.test.tsx>) (4 tests)

#### [`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Next.js App Router dynamic root HTML layout for interactive and authenticated routes (`(app)`), hydrating SSR jurisdiction (`resolveCountryFromHeaderAndCookieStore`), theme class (`light`/`dark`/`sepia`), auth hint state (`SUPABASE_AUTH_COOKIE_PATTERN`), JSON-LD structured metadata, and persistent `<AppShellChromeProvider />` wrapping route transitions without client flash.
- **Behavioral Invariants (`@invariant`)**:
  - Read SSR headers/cookies defensively inside `try/catch` (delegating country precedence to `resolveCountryFromHeaderAndCookieStore`, auth cookie checks to `SUPABASE_AUTH_COOKIE_PATTERN`, alongside `STORAGE_KEYS.THEME` and `STORAGE_KEYS.AUTH_HINT`) without requiring external secrets during build or offline rendering or serializing raw CSP nonces into the RSC payload, bind `HOME_TITLE`/`HOME_DESCRIPTION` and `/og/site.png` (`summary_large_image`), emit `Organization` + `WebSite` + `WebApplication` JSON-LD `@id` links, and forward hydrated props cleanly into `Providers` wrapping `AppShellChromeProvider`.
- **Design Rationale (`@rationale`)**:
  - Computing country, theme class, and optimistic auth hints on the server eliminates first-paint theme flicker and incorrect guest/jurisdiction states across interactive `(app)` routes while `src/proxy.ts` enforces per-request CSP headers and `(public)` discovery hubs and legal documents compile separately as 24h Edge-cached ISR or build-time static HTML.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-015](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-042](../decisions/adr-036-065.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png` · Storage/Cookies: `bookarium-auth-hint`, `bookarium-geo-country`, `bookarium-theme-preference` · Env Vars: `NEXT_PUBLIC_SUPABASE_URL`
- **Test Contract**: [`src/app/(app)/layout.test.tsx`](<../../src/app/(app)/layout.test.tsx>) (7 tests)

#### [`src/app/(app)/loading.tsx`](<../../src/app/(app)/loading.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: In-content App Router streaming loading boundary rendering a `150ms`-delayed `.animate-delayed-loading` branded pulse indicator beneath the persistent `<AppShellChromeProvider />` navbar.
- **Behavioral Invariants (`@invariant`)**:
  - Never mount a full-viewport splash screen or cover `<Navbar />` during `(app)` route transitions, and respect `motion-reduce:animate-none`.
- **Design Rationale (`@rationale`)**:
  - Suppresses visual flicker on fast cached RSC navigations while keeping the header underline glide uninterrupted on slow networks.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/loading.test.tsx`](<../../src/app/(app)/loading.test.tsx>) (1 test)

#### [`src/app/(app)/not-found.tsx`](<../../src/app/(app)/not-found.tsx>)

- **Intended Scope (`@scope`)**: Editorial `rounded-3xl` 404 Not Found boundary with warm `AmbientSanctuaryGlow` illumination and direct navigation back to the public domain catalog.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/not-found.test.tsx`](<../../src/app/(app)/not-found.test.tsx>) (1 test)

#### [`src/app/(app)/page.tsx`](<../../src/app/(app)/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Async Server Component root entry hydrating 24h-cached initial public-domain catalog cards (`fetchSsrHomeCatalogData`) into `HomeClient` while respecting regional copyright statutes (`resolveSsrRequestCountry`) and RSC navigation fast-paths (`isClientSideNavigation`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve client jurisdiction defensively via `resolveSsrRequestCountry`, skip redundant SSR Supabase lookups during App Router RSC client transitions (`isClientSideNavigation`), and degrade gracefully to `initialCatalogData={null}` when Supabase is unconfigured or unavailable so `/` always returns HTTP `200` and delegates seamlessly to `HomeClient`.
- **Design Rationale (`@rationale`)**:
  - Server-hydrating the default page-1 catalog grid puts crawlable `<Link href="/read/[id]">` volume cards and genre links directly into initial SSR HTML for search crawlers with zero client layout flicker or database egress amplification.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/page.test.tsx`](<../../src/app/(app)/page.test.tsx>) (2 tests)

#### [`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server layout generating canonical `/read/[id]` SEO metadata, OpenGraph/Twitter reading cards, Schema.org `Book` + 3-tier `BreadcrumbList` JSON-LD, and copyright/missing-ID `noindex` directives.
- **Behavioral Invariants (`@invariant`)**:
  - Delegate SSR metadata and cover probing to `resolveReaderLayoutContext(bookId)` (which skips DB, taxonomy, translation, and R2 cover probes on client-side App Router transitions via `isClientSideNavigation` and gates extended SSR queries strictly on confirmed public-domain books so missing-ID `notFound()` paths never trigger R2 `HEAD` egress), validate `?s=` share tokens via `decodeReadingCardShareToken`, emit `noindex` and suppress `Book`/`BreadcrumbList` JSON-LD and `hreflang` alternates on US-copyrighted, invalid, `content_format === 'none'`, or confirmed-missing volumes via `isReaderBookNoIndex`, emit verified `Person.url` on matching author hubs and deduplicated BCP-47 `alternates.languages`, map `openGraph.locale` dynamically via `seo.openGraphLocale`, emit `/og/books/<id>.png?s=<token>` (`summary_large_image`) strictly when a valid `?s=` share token is present while defaulting unshared `openGraph.images`/`twitter` to verified `/covers/<id>.jpg` (`twitter.card = 'summary'`) or static `/og/site.png` (`summary_large_image`), and fall back JSON-LD `Book.image`/`thumbnailUrl` to static `/og/site.png` when coverless.
- **Design Rationale (`@rationale`)**:
  - Sharing `React.cache(resolveReaderRequestBook)` and `React.cache(resolveReaderLayoutContext)` across `generateMetadata`, layout rendering, and `page.tsx` eliminates duplicate navigation/metadata work, avoids triggering Satori `/og/books/<id>.png` renders on unshared URL previews or `robots.ts`-disallowed JSON-LD fallbacks, and links volumes cleanly into author and language hubs.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/covers/[file]`, `/og/books/[file]`, `/og/site.png`
- **Test Contract**: [`src/app/(app)/read/[id]/layout.test.tsx`](<../../src/app/(app)/read/[id]/layout.test.tsx>) (13 tests)

#### [`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>)

- **Intended Scope (`@scope`)**: Async Server Component validating bounded positive numeric book IDs via `parseStrictReaderBookId`, returning true HTTP `404` (`notFound()`) on invalid IDs or confirmed-missing Supabase records via layered `React.cache` `resolveReaderRequestBook`, resolving normalized `subjects`, `openingHook`, `primaryGenreHub` (`resolvePrimaryGenreHubForBook`), verified `primaryAuthorHub` & `collectionLinks`, `ssrTranslations` (filtered synchronously per `requestCountry` from sibling `bookarium-translation-index-v2` + `bookarium-reader-translation-books-v1` lookups alongside `bookarium-reader-book-v4`), and non-transition indexable `relatedBooks` (`fetchRelatedBooksForReader`), and hydrating interactive reading + collapsible SSR "About This Edition" links via `<BookReaderClient />`.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/read/[id]/page.test.tsx`](<../../src/app/(app)/read/[id]/page.test.tsx>) (5 tests)

#### [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-side Reader route ID validation (`parseStrictReaderBookId`), layered request-scoped `React.cache` resolvers (`resolveReaderRequestBook`, `resolveReaderLayoutContext`), core volume+cover bundle (`bookarium-reader-book-v4` via `createOptionalDataCache`, throwing `NotFoundMetadataSentinel` so missing IDs never persist in Data Cache) paired with sibling top-level translation cluster lookups (`bookarium-translation-index-v2` + `bookarium-reader-translation-books-v1`), shared content-metadata LRU warming (`getSharedBookMetadataCache`), sentinel-filtered `quote0` excerpt projection (`filterValidBookPassages`), cached R2 cover `HEAD` verification (`checkBookCoverAvailable`), deduplicated BCP-47 `hreflang` alternates (`buildHreflangAlternates`), isolate-memoized verified author/collection taxonomy lookups (`clearReaderTaxonomyLookupCache`), 5-minute TTL bounded negative-lookup LRU (`confirmedNotFoundIds`), and structured SEO schema/hub/locale builder for `/read/[id]`.
- **Behavioral Invariants (`@invariant`)**:
  - Anchor `serverMetadataCache`, `confirmedNotFoundIds` (`CONFIRMED_NOT_FOUND_TTL_MS = 5m` TTL), and `readerTaxonomyLookupCache` (`SERVER_METADATA_TTL_MS` = `5m` TTL) on `globalThis` capped at `MAX_SERVER_METADATA_CACHE_ENTRIES` FIFO-LRU entries with synchronized bounded `serverMetadataExpiresAt` TTL eviction, warm `getSharedBookMetadataCache()` inside `setServerMetadataCache`, cache Supabase book metadata + R2 cover `HEAD` per ID inside `bookarium-reader-book-v4` (key `['bookarium-reader-book-v4', String(bookId)]`, tags `['books-metadata', 'book:<id>', 'cover:<id>']`, throwing `NotFoundMetadataSentinel` on `!data` so nonexistent IDs never consume ISR Writes or R2 `HEAD` calls and coarse `catalog`/`covers` purges never wipe 78k reader bundles), resolve raw translation cluster editions strictly as sibling top-level cached calls inside `fetchReaderBundle` (never nested inside `bookarium-reader-book-v4` so `bookarium-translation-index-v2` hits Next.js Data Cache normally, followed by cluster-shared `bookarium-reader-translation-books-v1` only when `editions.length > 0`), filter raw translation editions synchronously per caller `requestCountry` via `isBookPublicDomainInJurisdiction`, skip author/collection taxonomy fetches when `meta.authors` or `meta.bookshelves` are empty, gate `resolveReaderRequestBook` client-side transitions strictly behind `hasFreshServerMetadata(bookId)` so expired isolate entries never trigger live Supabase queries during RSC navigation, preserve `'free online'` across plain-text, quoted-hook, and EPUB/HTML-ZIP descriptions alongside `resolveOpenGraphLocale`, `resolvePrimaryGenreHubForBook`, `resolveVerifiedAuthorHub`, and deduplicated `alternates.languages` (`hreflang` + `x-default`, suppressed on `shouldNoIndex` or `isClientTransition`), filter `quote0` through `filterValidBookPassages` so sentinel passages never reach SSR metadata, only mark IDs confirmed missing when Supabase is configured and responded cleanly (`!supabaseUnavailable`), and preserve curated fallback lifespans before emitting `noindex` or metadata.
- **Design Rationale (`@rationale`)**:
  - Cross-isolate Data Caching prevents Supabase egress exhaustion during bot crawls, isolate-memory taxonomy `Map` memoization removes repeated `unstable_cache` deserialization and `O(N)` map rebuilds per `/read/[id]` SSR hit, `HEAD` verification stops `Book.image` from emitting `404` cover URLs, deduplicated `hreflang` + author/collection internal links connect international editions and curated hubs cleanly, and distinguishing upstream outages from confirmed missing IDs protects search rankings.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-070](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>))
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/app/(app)/read/[id]/reader-layout-utils.test.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.test.ts>) (30 tests)

#### [`src/app/(app)/u/[username]/layout.tsx`](<../../src/app/(app)/u/[username]/layout.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server layout generating opt-in public Scholar Sanctuary metadata, dynamic `/api/profiles/card` OpenGraph cards, and `ProfilePage` JSON-LD with strict anti-enumeration collapsing.
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit uncached DB queries on client-side App Router transitions (`isClientSideNavigation` + `!hasCachedScholarProfile`), verify visual-only `?s=` overrides via `decodeProfileCardShareToken`, emit `ProfilePage` JSON-LD strictly for `is_public = true` scholars, and collapse private, invalid, and nonexistent handles onto identical `noindex` fallback metadata with zero profile images or PII (`ADR-033`).
- **Design Rationale (`@rationale`)**:
  - Uniform fallback metadata across private and missing handles prevents username enumeration via OpenGraph scrapers while eliminating redundant SSR lookups on in-app profile navigations.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/api/profiles/card`
- **Test Contract**: [`src/app/(app)/u/[username]/layout.test.tsx`](<../../src/app/(app)/u/[username]/layout.test.tsx>) (5 tests)

#### [`src/app/(app)/u/[username]/page.tsx`](<../../src/app/(app)/u/[username]/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client UI sanctuary page composing `usePublicScholarProfile` to render opt-in public Scholar Sanctuaries (`is_public = true`), non-PII shelves, pinned accolades, and reading habit summaries.
- **Behavioral Invariants (`@invariant`)**:
  - Delegate handle validation, anti-enumeration lookups, shelf visibility checks, Edge-CDN-first hydration, and fellowship invitations cleanly to `usePublicScholarProfile`, and gate `<PublicProfileView />` vs. `<PrivateProfileNotice />` strictly on `Boolean(profile && profile.is_public)` so private, invalid, and nonexistent handles collapse onto an identical zero-PII fallback UI (`Scholar Sanctuary Not Found`).
- **Design Rationale (`@rationale`)**:
  - Keeping `u/[username]/page.tsx` a pure presentation shell over `usePublicScholarProfile` enforces ADR-033 anti-enumeration uniformly across SSR and client navigation without duplicating Supabase query logic.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(app)/u/[username]/page.test.tsx`](<../../src/app/(app)/u/[username]/page.test.tsx>) (13 tests)

#### [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.ts>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-side public handle resolution and `BoundedLruCache`-backed metadata cache (`serverProfileCache`, `evictServerProfileCache`) powering `/u/[username]` layout metadata, `/api/profiles/card`, `/api/profiles/revalidate`, and privacy gates.
- **Behavioral Invariants (`@invariant`)**:
  - Anchor `serverProfileCache` on `globalThis` via `BoundedLruCache` bounded by `MAX_PROFILE_CACHE_ENTRIES` and `PROFILE_CACHE_TTL_MS` (`15s`, keeping cross-function `revalidateTag` lag bounded), expose surgical single-handle `evictServerProfileCache(rawUsername)` without flushing unrelated scholars, coalesce concurrent cold `fetchPublicScholarProfileSummary` lookups via `coalesceInFlight` backed by a per-handle 300s `createOptionalDataCache` (`['bookarium-public-scholar-summary-v1', normalized]`, tags `['scholar-profile', 'scholar-profile:<handle>']`, throwing `PrivateOrMissingScholarSentinel` on missing/private handles so negative and unavailable outcomes never persist in Data Cache), delegate handle normalization/validation (`isValidScholarHandle`, `normalizeScholarHandle`) and ADR-033 anti-enumeration profile/habit queries (`fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`) to isomorphic `src/lib/public-profile-queries.ts`, never cache `'unavailable'` errors, and collapse private or missing accounts uniformly to `private_or_missing`.
  - Gate `fetchPublicScholarCardPayload` metric queries and pill formatting strictly behind `is_public = true` and `resolveShelfVisibilityFlags` (`show_streak`, `show_challenge`, `show_bookshelves`, `show_saved_books`, `show_custom_shelves`), scope its 300s `createOptionalDataCache` per handle (`['bookarium-public-scholar-card', normalized]`, tags `['scholar-card', 'scholar-card:<handle>']`), propagate `user_accolades` and `bookshelves` dependency errors inside `fetchPublicScholarCardPayloadUncached` so partial failures never enter `unstable_cache` / Edge CDN caches, throw `PrivateOrMissingScholarSentinel` on private/missing handles so `unstable_cache` never stores negative entries (catching it cleanly back to `{ status: 'private_or_missing' }`), and cap pinned bookplates at `MAX_PUBLIC_PINNED_BOOKPLATES`.
- **Design Rationale (`@rationale`)**:
  - Reusing isomorphic `public-profile-queries.ts` behind a bounded server LRU cache guarantees client/server query parity and ADR-033 anti-enumeration across SSR metadata and OpenGraph card routes.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 1 type-only ([`src/app/(app)/u/[username]/layout.tsx`](<../../src/app/(app)/u/[username]/layout.tsx>), [`src/app/api/profiles/card/route.ts`](../../src/app/api/profiles/card/route.ts), [`src/app/api/profiles/revalidate/route.ts`](../../src/app/api/profiles/revalidate/route.ts), [`src/app/api/profiles/card/profile-card-render.ts`](../../src/app/api/profiles/card/profile-card-render.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelves`, `public.user_accolades`
- **Test Contract**: [`src/app/(app)/u/[username]/profile-layout-utils.test.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.test.ts>) (14 tests)

#### [`src/app/(public)/about/layout.tsx`](<../../src/app/(public)/about/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) reader-oriented About Bookarium page.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/about/layout.test.tsx`](<../../src/app/(public)/about/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/about/page.tsx`](<../../src/app/(public)/about/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Reader-oriented build-time static About Bookarium page (`/about`, `revalidate = false`) presenting the free public-domain mission, reader features, Project Gutenberg & Wikidata provenance, territorial copyright respect, and MIT open-source transparency.
- **Behavioral Invariants (`@invariant`)**:
  - Compile cleanly as static zero-auth HTML under `src/app/(public)/` (`revalidate = false`), require zero runtime DB/API calls, disclose independent open-source status unaffiliated with PGLAF, and link cleanly to `/copyright`, `/privacy`, `/contact`, and `SITE_CONFIG.GITHUB_REPO`.
- **Design Rationale (`@rationale`)**:
  - Giving readers and AI discovery engines a clear, plain-language overview builds trust without turning `/about` into a developer manual or adding runtime compute cost.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-090](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/about/page.test.tsx`](<../../src/app/(public)/about/page.test.tsx>) (1 test)

#### [`src/app/(public)/authors/[slug]/page.tsx`](<../../src/app/(public)/authors/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR indexable Server Component author bibliography hub (`/authors/[slug]`) rendering popularity-ranked canonical `'US'` public-domain works for verified `catalog_taxonomies` contributors alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `resolveAuthorTaxonomyBySlug` (`notFound()` ahead of `public.books` search), query `fetchAuthorHubBooks(author.slug, displayName, 'US')` backed by `idx_books_search_vector` (`authors` tokens) + strict author slug filtering, and serve canonical `/authors/[slug]` metadata.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US bibliographies under 7d Edge-cached ISR captures author-specific search intent with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/authors/[slug]/page.test.tsx`](<../../src/app/(public)/authors/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/authors/page.tsx`](<../../src/app/(public)/authors/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR canonical SEO directory listing verified classic public-domain authors from `public.catalog_taxonomies` (`kind = 'author'`) alongside lifespan dates and readable book counts.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('author')` via 24h `unstable_cache` with deterministic Mode-0 `CURATED_AUTHOR_TAXONOMIES` fallback, expose crawlable `<Link href="/authors/[slug]">` cards in ISR HTML, and emit strict XSS-safe Schema.org `CollectionPage` + `BreadcrumbList` scripts.
- **Design Rationale (`@rationale`)**:
  - Providing an Edge-cached author index distributes PageRank across verified contributors (`>= 3` readable volumes) with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/authors/page.test.tsx`](<../../src/app/(public)/authors/page.test.tsx>) (1 test)

#### [`src/app/(public)/collections/[slug]/page.tsx`](<../../src/app/(public)/collections/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR indexable Server Component hub (`/collections/[slug]`) rendering popularity-ranked canonical `'US'` public-domain volumes for verified PG Reading Lists & Main Categories alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `resolveCollectionTaxonomyBySlug` (`notFound()` ahead of book queries), query `fetchCollectionHubBooks(item.raw_value, 'US', 1)` under 24h `unstable_cache`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, and link `/collections/[slug]/page/2` when additional titles exist.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US public-domain lists under 7d Edge-cached ISR captures long-tail list-intent queries with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/collections/[slug]/page.test.tsx`](<../../src/app/(public)/collections/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/collections/[slug]/page/[page]/page.tsx`](<../../src/app/(public)/collections/[slug]/page/[page]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR paginated collection discovery slice (`/collections/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`) enforcing clean canonical pagination while permanently redirecting `/page/1` and rejecting empty/out-of-range slices with `404`.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, redirect `page === '1'` permanently to `ROUTES.COLLECTION(taxonomy.slug)` (also handled at Edge via `next.config.ts` `308`), reject non-numeric pages, invalid slugs, or `page > MAX_HUB_PAGE` ahead of DB queries (`notFound()`), query canonical `'US'` catalog lists, and call `notFound()` when a trailing page returns zero books.
- **Design Rationale (`@rationale`)**:
  - Bounding pagination via Edge-cached path segments exposes deep collection titles cleanly to search crawlers with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/collections/[slug]/page/[page]/page.test.tsx`](<../../src/app/(public)/collections/[slug]/page/[page]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/collections/page.tsx`](<../../src/app/(public)/collections/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR canonical SEO directory listing Project Gutenberg Curated Reading Lists and Main Categories from `public.catalog_taxonomies` with live book counts and cross-links to `/genres`, `/authors`, `/eras`, and `/popular`.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('reading_list')` and `fetchCatalogTaxonomiesByKind('category')` cleanly through 24h `unstable_cache` with curated Mode-0 fallback, expose crawlable `<Link href="/collections/[slug]">` cards in ISR HTML, and serialize Schema.org `CollectionPage` + `BreadcrumbList` via `serializeJsonLd`.
- **Design Rationale (`@rationale`)**:
  - Giving Project Gutenberg's Reading Lists and Main Categories an Edge-cached indexable directory distributes authority evenly across curated collections with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/collections/page.test.tsx`](<../../src/app/(public)/collections/page.test.tsx>) (1 test)

#### [`src/app/(public)/contact/layout.tsx`](<../../src/app/(public)/contact/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Contact & Inquiries page.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/contact/layout.test.tsx`](<../../src/app/(public)/contact/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/contact/page.tsx`](<../../src/app/(public)/contact/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Build-time static Contact & Inquiries hub (`/contact`, `revalidate = false`) routing readers, rights holders, and researchers across Bookarium's confidential intake portal, GitHub Issues, and GitHub Security Advisories without exposing personal email addresses.
- **Behavioral Invariants (`@invariant`)**:
  - Compile cleanly as static zero-auth HTML under `src/app/(public)/` (`revalidate = false`), require zero runtime DB/API calls, expose `SITE_CONFIG.LEGAL_CONTACT_FORM` when configured (falling back cleanly to `${SITE_CONFIG.GITHUB_REPO}/issues`), never expose hardcoded personal email addresses, and cross-link `/copyright`, `/privacy`, and `/about`.
- **Design Rationale (`@rationale`)**:
  - Providing a dedicated, spam-resistant `/contact` page gives readers, estates, and AI trust evaluators a clear way to reach Bookarium while preserving maintainer privacy.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/contact/page.test.tsx`](<../../src/app/(public)/contact/page.test.tsx>) (2 tests)

#### [`src/app/(public)/copyright/layout.tsx`](<../../src/app/(public)/copyright/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Copyright & Public Domain Governance.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/copyright/layout.test.tsx`](<../../src/app/(public)/copyright/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/copyright/page.tsx`](<../../src/app/(public)/copyright/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Multi-jurisdictional public domain, Project Gutenberg compliance, HTTP 451 gatekeeping, and confidential notice/takedown governance page (`/copyright`).
- **Behavioral Invariants (`@invariant`)**:
  - Disclose global `copyright=false` exclusion, statutory cutoffs (`US <= 1930`, `Life+70`, `Life+80`, `Life+100`, Berne Art. 7bis & 2(3)), zero runtime Project Gutenberg HTTP traffic (`rsync`-only CLI mirrors `ftp.ibiblio.org` <-> `aleph.gutenberg.org` + private R2 edge delivery), dynamic `SITE_CONFIG.PUBLIC_USER_AGENT` & `Bookarium-Gatekeeper/1.0`, confidential intake portal / GitHub fallback links, and `100% Public Domain Governance`.
- **Design Rationale (`@rationale`)**:
  - Transparently documenting legal boundaries and takedown contacts keeps `/copyright` aligned with `copyright-engine.ts`, Pass 5 `auditLegalDocumentationParity`, and PGLAF trademark compliance.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/copyright/page.test.tsx`](<../../src/app/(public)/copyright/page.test.tsx>) (12 tests)

#### [`src/app/(public)/eras/[slug]/page.tsx`](<../../src/app/(public)/eras/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR indexable Server Component hub (`/eras/[slug]`) rendering popularity-ranked canonical `'US'` public-domain works across each of the `6` `ERA_HUBS` periods alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`ERA_HUBS`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `getEraHubBySlug` (`notFound()` ahead of database or cache I/O), query `fetchEraHubBooks(hub.slug, 'US')` aligned with `idx_books_author_birth_year`/`idx_books_author_death_year` under 24h `unstable_cache`, and project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US chronological hubs under 7d Edge-cached ISR removes per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/eras/[slug]/page.test.tsx`](<../../src/app/(public)/eras/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/eras/page.tsx`](<../../src/app/(public)/eras/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Build-time static canonical SEO directory listing all `6` historical `ERA_HUBS` spanning Classical Antiquity through the Early 20th Century with canonical links and Schema.org structured data.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, render every `ERA_HUBS` slice directly as crawlable `<Link href="/eras/[slug]">` cards in static HTML without dynamic runtime DB scans, linking cross-directory into `/genres`, `/collections`, `/authors`, and `/popular`.
- **Design Rationale (`@rationale`)**:
  - Edge-cached chronological hubs match educational/curriculum search queries cleanly with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/eras/page.test.tsx`](<../../src/app/(public)/eras/page.test.tsx>) (1 test)

#### [`src/app/(public)/error.tsx`](<../../src/app/(public)/error.tsx>)

- **Intended Scope (`@scope`)**: Route-level React Error Boundary for `(public)` ISR discovery hubs providing `rounded-3xl` recovery UI and catalog link.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/error.test.tsx`](<../../src/app/(public)/error.test.tsx>) (1 test)

#### [`src/app/(public)/genres/[slug]/page.tsx`](<../../src/app/(public)/genres/[slug]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR indexable Server Component hub (`/genres/[slug]`) rendering top popularity-ranked canonical `'US'` public-domain titles for each of the `32` `GENRE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`GENRE_HUBS`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `getGenreHubBySlug` (`notFound()` ahead of database or cache I/O), query `fetchGenreHubBooks(hub.slug, 'US', 1)` through 24h `unstable_cache`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, and emit canonical `/genres/<slug>` metadata with `/og/site.png` social previews.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US public-domain lists under 7d Edge-cached ISR bypasses `?topic=` crawler blocks and eliminates per-request Fluid CPU while `/read/[id]` and `/api/books/content` remain the strict per-country `HTTP 451` enforcement boundary.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/genres/[slug]/page.test.tsx`](<../../src/app/(public)/genres/[slug]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/genres/[slug]/page/[page]/page.tsx`](<../../src/app/(public)/genres/[slug]/page/[page]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR bounded paginated Genre Hub slice (`/genres/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`) extending genre discovery beyond the top 32 popularity-ranked works.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`GENRE_HUBS` × `2..MAX_HUB_PAGE`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` against `getGenreHubBySlug` and numeric `page <= MAX_HUB_PAGE` ahead of DB I/O (`notFound()`), permanently redirect `page === 1` to `ROUTES.GENRE(hub.slug)` (also handled at Edge via `next.config.ts` `308`), project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, query canonical `'US'` catalog lists, and reject empty trailing slices (`notFound()`).
- **Design Rationale (`@rationale`)**:
  - Bounded 24h Edge-cached path pagination deepens topical crawl coverage without opening `?page=` query strings or incurring per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/genres/[slug]/page/[page]/page.test.tsx`](<../../src/app/(public)/genres/[slug]/page/[page]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/genres/page.tsx`](<../../src/app/(public)/genres/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Build-time static canonical SEO directory listing all `32` public-domain literary genres (`GENRE_HUBS`) and `20` classic languages (`LANGUAGE_HUBS`) with `CollectionPage` + `BreadcrumbList` Schema.org JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, expose every curated genre slug and BCP-47 language code directly as crawlable `<Link>` elements inside static HTML, bind canonical `/genres` plus `/og/site.png` social metadata, and emit strict XSS-safe `serializeJsonLd` scripts via React text children.
- **Design Rationale (`@rationale`)**:
  - Providing a single Edge-cached indexable collection directory anchors internal PageRank distribution across all 52 topical hubs with zero per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-090](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/genres/page.test.tsx`](<../../src/app/(public)/genres/page.test.tsx>) (1 test)

#### [`src/app/(public)/languages/[code]/page.tsx`](<../../src/app/(public)/languages/[code]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR indexable Server Component hub (`/languages/[code]`) rendering popularity-ranked canonical `'US'` public-domain titles across `20` `LANGUAGE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`LANGUAGE_HUBS`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `code` strictly against `getLanguageHubByCode` (`notFound()` ahead of database or cache I/O), query `fetchLanguageHubBooks(hub.code, 'US')` through 24h `unstable_cache`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and emit canonical `/languages/<code>` metadata with `/og/site.png` previews.
- **Design Rationale (`@rationale`)**:
  - Serving canonical US multilingual hubs under 7d Edge-cached ISR unlocks non-English organic discovery with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/languages/[code]/page.test.tsx`](<../../src/app/(public)/languages/[code]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/layout.tsx`](<../../src/app/(public)/layout.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Static/ISR-compatible Next.js App Router root layout serving Bookarium's 13 zero-auth, cookie-free SEO discovery hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/*`) and 5 build-time static info/legal documents (`/about`, `/contact`, `/privacy`, `/terms`, `/copyright`).
- **Behavioral Invariants (`@invariant`)**:
  - Never export `dynamic = 'force-dynamic'`, never call `cookies()` or `headers()`, and never mount `<Providers>`, `<AuthModal>`, or Service Worker sync hooks so child discovery hubs compile cleanly to 7d Edge-cached ISR HTML (`revalidate = 604800`) and legal documents compile to static HTML (`revalidate = false`); emit the same fonts, metadata defaults (including `appleWebApp`), deterministic SHA-256-hashed `PUBLIC_PREPAINT_THEME_SCRIPT` (zero FOUC), and `Organization` + `WebSite` + `WebApplication` JSON-LD `@graph` via `serializeJsonLd` alongside `<PublicShellClient />`.
- **Design Rationale (`@rationale`)**:
  - Isolating cookie-free read-only SEO discovery hubs and statutory legal pages from the `(app)` nonce-CSP dynamic root layout unlocks Vercel Edge CDN HTML caching across public traffic without weakening per-request CSP nonces on authenticated or interactive routes.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/layout.test.tsx`](<../../src/app/(public)/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/not-found.tsx`](<../../src/app/(public)/not-found.tsx>)

- **Intended Scope (`@scope`)**: Editorial `rounded-3xl` 404 Not Found boundary for `(public)` discovery hubs linking back to `/genres` and `/`.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/not-found.test.tsx`](<../../src/app/(public)/not-found.test.tsx>) (1 test)

#### [`src/app/(public)/popular/page.tsx`](<../../src/app/(public)/popular/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR canonical SEO flagship hub (`/popular`) showcasing the most widely read canonical `'US'` public-domain books ordered by `download_count DESC` via `idx_books_readable_download_count` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
- **Behavioral Invariants (`@invariant`)**:
  - Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchPopularBooks('US', 1)` under 24h `unstable_cache`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, link sibling discovery hubs and `/popular/page/2`, and verify credited authors.
- **Design Rationale (`@rationale`)**:
  - Edge-caching the flagship `/popular` hub serves broad head queries at CDN speed with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/popular/page.test.tsx`](<../../src/app/(public)/popular/page.test.tsx>) (1 test)

#### [`src/app/(public)/popular/page/[page]/page.tsx`](<../../src/app/(public)/popular/page/[page]/page.tsx>) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7d ISR paginated slice (`/popular/page/[page]`, pages `2..MAX_HUB_PAGE`) extending most-popular canonical `'US'` public-domain rankings.
- **Behavioral Invariants (`@invariant`)**:
  - Export `dynamicParams = false`, `generateStaticParams` (`2..MAX_HUB_PAGE`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate numeric `page <= MAX_HUB_PAGE` ahead of DB I/O (`notFound()`), permanently redirect `/popular/page/1` to `/popular` (also handled at Edge via `next.config.ts` `308`), project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and return `notFound()` when a page is empty.
- **Design Rationale (`@rationale`)**:
  - Bounded Edge-cached paginated slices distribute crawl discovery cleanly without exposing `?page=` query strings or incurring per-hit Fluid CPU.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/popular/page/[page]/page.test.tsx`](<../../src/app/(public)/popular/page/[page]/page.test.tsx>) (2 tests)

#### [`src/app/(public)/privacy/layout.tsx`](<../../src/app/(public)/privacy/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Privacy Architecture manifesto.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/privacy/layout.test.tsx`](<../../src/app/(public)/privacy/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/privacy/page.tsx`](<../../src/app/(public)/privacy/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Statutory privacy, ePrivacy cookie exemption, local-first storage, Rule-9 3-tier erasure, and global framework compliance disclosure page (`/privacy`).
- **Behavioral Invariants (`@invariant`)**:
  - Disclose zero third-party ad/behavioral trackers, enumerate every first-party cookie (`sb-*-auth-token`, `bookarium-client-ip-sync`, `bookarium-auth-hint`, `bookarium-geo-country`, `bookarium-theme-preference`), disclose `tos_accepted_version` auth metadata and cross-link `ROUTES.TERMS`, align 3-tier deletion disclosures across all `12` user tables (including `deletion challenge & invite throttle telemetry`), `bookarium-app-shell-*` Cache Storage, IndexedDB `offline_books` (including local taxonomy `subjects`/`bookshelves`/`languages`), and `15 public tables (16 total including internal migrations)`, and keep Turnstile placement synchronized across sign-in, sign-up, magic-link, password reset/update, email verification resend, and account deletion request/confirmation resend forms.
- **Design Rationale (`@rationale`)**:
  - Keeping `/privacy` copy synchronized with live schemas, cookies, and teardown hooks maintains Rule-9 deletion parity and Pass 5 `auditLegalDocumentationParity` compliance.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-073](../decisions/adr-066-079.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/privacy/page.test.tsx`](<../../src/app/(public)/privacy/page.test.tsx>) (7 tests)

#### [`src/app/(public)/terms/layout.tsx`](<../../src/app/(public)/terms/layout.tsx>)

- **Intended Scope (`@scope`)**: Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Terms of Service.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/app/(public)/terms/layout.test.tsx`](<../../src/app/(public)/terms/layout.test.tsx>) (2 tests)

#### [`src/app/(public)/terms/page.tsx`](<../../src/app/(public)/terms/page.tsx>) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Terms of Service disclosure page (`/terms`) covering guest vs. optional account terms, PGLAF non-affiliation, 13+ eligibility, acceptable use, user content ownership, MIT software vs. public-domain licensing, and contact channels.
- **Behavioral Invariants (`@invariant`)**:
  - Display `SITE_CONFIG.TOS_VERSION`, cross-link `ROUTES.PRIVACY`, `ROUTES.COPYRIGHT`, and `ROUTES.ACCOUNT + '?tab=security'`, disclose Project Gutenberg / PGLAF non-affiliation and the 13+ digital age of consent requirement, keep card/pill borders aligned on `border-border` (never `border-primary/20`), and route private inquiries via `SITE_CONFIG.LEGAL_CONTACT_FORM` with `SITE_CONFIG.GITHUB_REPO` fallback.
- **Design Rationale (`@rationale`)**:
  - Providing clear, versioned Terms of Service alongside explicit sign-up clickwrap protects both readers and instance operators while separating MIT software rights from public-domain literary works.
- **Governing Decisions (`@adr`)**: [ADR-044](../decisions/adr-036-065.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/(public)/terms/page.test.tsx`](<../../src/app/(public)/terms/page.test.tsx>) (4 tests)

#### [`src/app/global-error.tsx`](../../src/app/global-error.tsx)

- **Intended Scope (`@scope`)**: Root document-level React Error Boundary catching fatal top-level layout exceptions inside a `rounded-3xl` sanctuary card.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/global-error.test.tsx`](../../src/app/global-error.test.tsx) (3 tests)

#### [`src/app/global-not-found.tsx`](../../src/app/global-not-found.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Next.js 16 top-level document 404 boundary (`experimental.globalNotFound`) rendered for totally unmatched URLs when Bookarium uses dual `(app)` and `(public)` root layouts.
- **Behavioral Invariants (`@invariant`)**:
  - Render its own complete `<html>` / `<body>` document importing `./globals.css`, executing the deterministic SHA-256-hashed `PUBLIC_PREPAINT_THEME_SCRIPT` pre-paint (zero FOUC), and loading the same font variables (`Playfair_Display`, `Inter`, `JetBrains_Mono`), exposing accessible `404` status copy and safe catalog recovery links without requiring request cookies, headers, or `Providers`.
- **Design Rationale (`@rationale`)**:
  - Splitting the former top-level root layout into `(app)` dynamic nonce-CSP and `(public)` ISR root layouts removes the single root layout, so `global-not-found.tsx` guarantees unmatched paths still receive Bookarium's styled 404 document.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/global-not-found.test.tsx`](../../src/app/global-not-found.test.tsx) (1 test)

#### [`src/app/manifest.ts`](../../src/app/manifest.ts)

- **Intended Scope (`@scope`)**: Progressive Web App (PWA) Web App Manifest configuring standalone display, theme colors, and multi-resolution icons.
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/manifest.test.ts`](../../src/app/manifest.test.ts) (2 tests)

#### [`src/app/providers.tsx`](../../src/app/providers.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client runtime provider orchestrating TanStack Query defaults, global Framer Motion `MotionConfig` accessibility, synchronous jurisdiction/theme initialization, auth notice consumption, online/focus/interval session validity polling, automation-filtered `@vercel/analytics/next` telemetry, and multi-store cloud sync triggers.
- **Behavioral Invariants (`@invariant`)**:
  - Hydrate `initializeJurisdiction` and `initializeTheme` synchronously during initial state setup, never accept or serialize raw SSR CSP nonces into client RSC payloads, short-circuit heavy client runtime effects (`initializeAuth`, `subscribeCrossTabPreferencesSync`, `syncAllStoresWithCloud`, reconnect/visibility/heartbeat listeners, `<ServiceWorkerRegister />`, `<GlobalTitleTooltip />`, `<Analytics />`, `<SpeedInsights />`) on the transient `/auth/verify` interstitial while suppressing `<Analytics />` and `<SpeedInsights />` across all `/auth` and `/auth/*` routes (preserving `<QueryClientProvider>` and `<MotionConfig>`), register `queryClient.clear()` with `registerQueryClientClearer` so auth teardowns purge cached React Query entries cleanly without circular imports, subscribe to read-only cross-tab preference sync via `subscribeCrossTabPreferencesSync()` and `STORAGE_QUOTA_EXCEEDED_EVENT` (rendering a dismissible `role="alert"` `storage-quota-warning-notice` banner when local storage stays full after emergency compaction), wrap rendered client overlays inside `<MotionConfig reducedMotion="user">` while latching `hasOpenedAuthModal` so lazy-loaded `AuthModal` completes exit animations, configure `QueryClient` with `refetchOnWindowFocus: false` and `refetchOnReconnect: false`, honor passive visibility sync cooldown (`VISIBILITY_SYNC_COOLDOWN_MS = 300_000ms` forwarded as `{ minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS }` on `lastSyncTimeRef`), sequence `online` reconnects through `verifyActiveSessionValidity({ minCooldownMs: ONLINE_SESSION_CHECK_COOLDOWN_MS })` (`15_000ms`) before invoking `syncAllStoresWithCloud`, gate `bookarium:auth-token-refreshed` syncs behind visible-tab and `VISIBILITY_SYNC_COOLDOWN_MS`, trigger `verifyActiveSessionValidity` on `visibilitychange` (`visible`) and visible-tab `SESSION_HEARTBEAT_INTERVAL_MS` (`600_000ms`) intervals while gating `syncAllStoresWithCloud` behind `hasActiveLocalStoreCleanup()` / `waitForActiveLocalStoreCleanup()` (passing `{ authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS }` on bootstrap mount vs. `{ minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS, authMinSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS }` on `bookarium:auth-token-refreshed`), sanitize `@vercel/analytics/next` and `@vercel/speed-insights/next` (`sampleRate={0.1}`) events via `sanitizeVercelTelemetryEvent` (dropping headless `navigator.webdriver` sessions and case-insensitive `/auth` / `/auth/*` routes while stripping sensitive auth query/hash tokens case-insensitively), and consume one-time `auth=sign_in` / `auth_notice` / `auth_error` (`verification_failed`, `oauth_failed`, `global_signout_partial`) / `account_deleted=true` URL params via `window.history.replaceState` without stacking `AuthModal` sign-in prompts over already signed-in sessions (surfacing dismissible `account-deleted-notice` and `global-signout-partial-notice` banners for unauthenticated redirects).
- **Design Rationale (`@rationale`)**:
  - Consolidating session lifecycle listeners, token-refresh events (`bookarium:auth-token-refreshed`), and reconnect outbox synchronization in a single client boundary keeps Zustand stores decoupled from DOM/window listeners while keeping per-request CSP nonces strictly server-side.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/components/presentation/Navbar.tsx`](../../src/components/presentation/Navbar.tsx))
- **Cross-Boundary Coupling**: Signals: listens `CustomEvent:bookarium:auth-token-refreshed`, `CustomEvent:bookarium:storage-quota-exceeded`
- **Test Contract**: [`src/app/providers.test.tsx`](../../src/app/providers.test.tsx) (23 tests)

#### [`src/app/robots.ts`](../../src/app/robots.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Search engine and crawler `robots.txt` directive generator partitioning legitimate Search/AI-Search bots from bulk AI training and SEO harvesting crawlers (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` from `@/lib/api-utils`).
- **Behavioral Invariants (`@invariant`)**:
  - Allow canonical public routes (`/`, `/about`, `/contact`, `/llms.txt`, `/privacy`, `/terms`, `/copyright`, `/genres/`, `/collections/`, `/authors/`, `/eras/`, `/popular`, `/languages/`, `/compendium`, `/read/`, `/u/`, `/covers/`, `/og/site.png`) and legitimate Search/AI-Search crawlers under `*`, move `/og/books/` to explicit social-unfurler allowlisting (`Twitterbot`, `facebookexternalhit`, `LinkedInBot`, `Discordbot`, `Slackbot`, `WhatsApp`, `TelegramBot`, `Applebot`) while disallowing `/og/books/` and `/*?*s=*` on general `*` crawlers, keep `Amzn-SearchBot` indexed on canonical public pages while disallowing `/covers/`, disallow faceted catalog & compendium query permutations (`/*?*bookshelf=*`, `/*?*topic=*`, `/*?*author=*`, `/*?*collection=*`, `/*?*tab=*`, `/*?*book=*`, etc.), private/personal SPA views (`/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`), `/api/*`, `/auth/*`, and `/account`, and explicitly disallow `/` for every agent in `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`25` entries).
- **Design Rationale (`@rationale`)**:
  - Blocking combinatorial search query permutations, duplicate share-token `?s=` URLs for general crawlers, `/covers/` crawling for `Amzn-SearchBot`, and bulk AI-training/SEO scrapers sourced from a single `DISALLOWED_SCRAPER_BOT_USER_AGENTS` registry shields serverless functions, Supabase PostgreSQL, and Cloudflare R2 egress without harming organic Search discoverability.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/app/robots.test.ts`](../../src/app/robots.test.ts) (3 tests)

#### [`src/app/sitemap.ts`](../../src/app/sitemap.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: 7-day ISR dynamic XML sitemap indexing core views, info/legal pages (`/about`, `/contact`, `/privacy`, `/terms`, `/copyright`), indexable Genre, Reading List (`book_count >= SITEMAP_MIN_COLLECTION_BOOKS`), Author (top `SITEMAP_MAX_AUTHORS`), Era, Popular, and Language discovery hubs, priority curated classics, and the top `SITEMAP_TOP_BOOKS_LIMIT` US public-domain volumes.
- **Behavioral Invariants (`@invariant`)**:
  - Query strictly US public-domain volumes (`copyright = false`, `content_format != 'none'`, validated via `isBookPublicDomainInJurisdiction(..., 'US')`, ordered by `download_count DESC` up to `SITEMAP_TOP_BOOKS_LIMIT`) inside `createOptionalDataCache` (`revalidate = 604800`, tags `['sitemap', 'catalog']`), deduplicate against `FEATURED_CLASSIC_BOOK_IDS` and `FEATURED_HERO_BOOKS`, include `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/compendium`, all `GENRE_HUBS`, `LANGUAGE_HUBS`, `ERA_HUBS`, collections with `book_count >= SITEMAP_MIN_COLLECTION_BOOKS`, and top `SITEMAP_MAX_AUTHORS` verified authors, emit authentic database `updated_at` timestamps only when available (zero synthetic rolling `new Date()` timestamps), and fall back gracefully to curated classics whenever Supabase is unconfigured or unavailable.
- **Design Rationale (`@rationale`)**:
  - Bounding the sitemap to top `SITEMAP_TOP_BOOKS_LIMIT` classics, high-density collections, and flagship authors concentrates crawl budget on highest-demand pages and executes a single Supabase query per 7d weekly refresh instead of daily rebuilds.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/app/sitemap.test.ts`](../../src/app/sitemap.test.ts) (2 tests)
