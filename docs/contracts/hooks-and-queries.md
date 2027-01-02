# System Contracts — Custom React Hooks & TanStack Queries

[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)

> **Auto-Generated Contract Slice**: Compiled by [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js) (`npm run docs:contracts` / `npm run docs:sync`). TanStack Query hooks, Focus Reader controllers, offline/network hooks, and collection orchestration hooks.

### Layer: React Hooks & Queries (62 Contracted)

#### [`src/hooks/queries/useBookContent.ts`](../../src/hooks/queries/useBookContent.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reader text fetcher and React Query hook (`useBookContent`) resolving IndexedDB offline storage, same-origin `/api/books/content?id=<bookId>` R2 streams, and typed `LegalRestrictionError` (`HTTP 451`) failures.
- **Behavioral Invariants (`@invariant`)**:
  - Configure `networkMode: 'always'` so locally persisted IndexedDB books resolve instantaneously when offline, and resolve authoritative local author & translator lifespans via `verifyLocalBookCopyrightAccess` (`evaluateLocalBookCopyright`) before serving offline volumes in non-US jurisdictions while online or offline.
  - Never dispatch legacy `?url=` proxy queries without a positive integer `bookId`, never retry `LegalRestrictionError` (`HTTP 451`) or requests while `!navigator.onLine`, reject corrupted binary network payloads and auto-heal corrupted cached IndexedDB entries via `isCorruptedBinaryBookText` (re-exported from `@/lib/book-metadata`), key React Query caches via shared 4-tuple `buildBookContentQueryKey` (`['book-content', canonicalUrlKey, bookId, normalizedCountry]`), align React Query `staleTime` and `gcTime` on `BOOK_CONTENT_CACHE_TTL_MS` (`60m`), and fall back to verified local IndexedDB text on network timeouts (`BOOK_CONTENT_TIMEOUT_MS`).
- **Design Rationale (`@rationale`)**:
  - Default React Query `online` mode pauses queries when the browser reports offline, breaking IndexedDB offline reading; `networkMode: 'always'` preserves local-first reading while enforcing territorial clearance and zero Project Gutenberg fallback.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-070](../decisions/adr-066-079.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderErrorView.tsx`](../../src/components/reader/ReaderErrorView.tsx), [`src/hooks/queries/useRichBookArchive.ts`](../../src/hooks/queries/useRichBookArchive.ts), [`src/hooks/useBookPassageShuffle.ts`](../../src/hooks/useBookPassageShuffle.ts), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/hooks/queries/useBookContent.test.ts`](../../src/hooks/queries/useBookContent.test.ts) (24 tests)

#### [`src/hooks/queries/useBookTranslations.ts`](../../src/hooks/queries/useBookTranslations.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Two-tier edition discovery hook (`useBookTranslations`) resolving alternate language editions via relational `/api/books/translations` links with root-title + author-surname fallback lookup.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize titles and author surnames (`extractRootTitle`, `extractAuthorSurname`) while ignoring placeholder authors (`isPlaceholderAuthor`) when constructing fallback search queries, partition Tier-1 & Tier-2 query keys by normalized `effectiveCountry` so jurisdiction changes never reuse stale regional edition lists, and hydrate SSR-resolved editions (`initialTranslations`) without firing client API calls while `enabled` is false.
  - Deduplicate Tier-1 relational DB translations and Tier-2 `/api/books` fallback candidates against `currentBookId`, throw on non-OK Tier-1 `/api/books/translations` HTTP responses so transient outages never cache empty `{ results: [] }` for 30 minutes (surfacing `isDbError` when `enableFallbackSearch: false` while allowing Tier-2 fallback when enabled), preserve `isOriginal` relational metadata on Tier-1 options, honor `enableFallbackSearch: false` opt-outs (e.g. `CompendiumBookDossier`) to skip noisy Tier-2 searches, and retain ISO-639-1 human-readable language labels via `resolveLanguageLabel`.
- **Design Rationale (`@rationale`)**:
  - Combines exact Wikidata FRBR links from Supabase with deterministic catalog search fallback so unseeded or locally tested books still surface sibling translations reliably.
- **Governing Decisions (`@adr`)**: [ADR-010](../decisions/adr-001-035.md), [ADR-038](../decisions/adr-036-065.md), [ADR-086](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 3 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderHeader.tsx`](../../src/components/reader/ReaderHeader.tsx) *(type)*, [`src/components/reader/ReaderLanguageDrawer.tsx`](../../src/components/reader/ReaderLanguageDrawer.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: API Calls: `/api/books`, `/api/books/translations`
- **Test Contract**: [`src/hooks/queries/useBookTranslations.test.ts`](../../src/hooks/queries/useBookTranslations.test.ts) (21 tests)

#### [`src/hooks/queries/useBooks.ts`](../../src/hooks/queries/useBooks.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: TanStack React Query hooks and fetchers for `/api/books` catalog search (`useBooks`), featured passage hydration (`useFeaturedQuotes`), popularity-ranked quote pools (`useQuoteEnrichedBooks`), and quote-pool cache teardown (`clearCachedQuotePool`).
- **Behavioral Invariants (`@invariant`)**:
  - Force `copyright=false` on every outbound `/api/books` request, canonicalize `useBooks` / `usePrefetchNextPage` query keys via `canonicalizeUseBooksParams` (sorting `ids`, dropping default `page: 1` and redundant `copyright: false`), forward TanStack Query `AbortSignal`s alongside a `15s` request controller on `fetchBooks` and `QUOTE_FETCH_TIMEOUT_MS` (`12s`) controllers on quote-pool / featured-quote fetches, never auto-retry `HTTP 504` / abort timeouts or `400`/`429` rejections, and re-filter returned books through `isBookPublicDomainInJurisdiction` unless `includeRestrictedMetadata` is requested.
  - Guard `useQuoteEnrichedBooks` with `bookarium-quote-enriched-books-v1` `localStorage` caching and `QUOTE_POOL_SETTLE_TIMEOUT_MS` (`1500ms`, skipped when warm cached books already exist) so UI quote consumers wait cleanly until `isPoolSettled` without swapping database text over fallback text in place; treat `>= 2` passages cached in `bookarium-quote-enriched-books-v1` as satisfied (`quotePoolSatisfiedIds`, matching `fetchQuoteEnrichedBooks`'s 2-spread cap) while still letting `bookarium-extracted-passages-v1` (`>= 3` locally extracted passages) upgrade read-only inside `fetchFeaturedQuotesMap` without writing server DB quotes back into `bookarium-extracted-passages-v1`, forward optional `includeQuotes` (`include_quotes=true`) in `fetchBooks` / `canonicalizeUseBooksParams` / `usePrefetchNextPage`, and expose `clearCachedQuotePool` for Rule 9 device teardown.
- **Design Rationale (`@rationale`)**:
  - Client-side copyright filtering, deterministic quote sorting, and non-retrying timeout errors prevent regional/visual flash regressions and retry storms against timed-out catalog scans, while read-only passage reuse avoids redundant deep-quote requests without suppressing dynamic text extraction.
- **Governing Decisions (`@adr`)**: [ADR-004](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 15 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/BookPreviewModal.tsx`](../../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/EditorialQuoteSection.tsx`](../../src/components/presentation/EditorialQuoteSection.tsx), …)
- **Cross-Boundary Coupling**: DB Tables: `public.books` · API Calls: `/api/books` · Storage/Cookies: `bookarium-extracted-passages-v1`, `bookarium-quote-enriched-books-v1`
- **Test Contract**: [`src/hooks/queries/useBooks.test.ts`](../../src/hooks/queries/useBooks.test.ts) (31 tests)

#### [`src/hooks/queries/useCatalogTaxonomies.ts`](../../src/hooks/queries/useCatalogTaxonomies.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: TanStack React Query hooks (`useCatalogTaxonomies`, `useAuthorStats`, `useCollectionStats`, `useCorpusStats`), shared query key (`CATALOG_TAXONOMIES_QUERY_KEY`), and hover/focus pre-warming helper (`prefetchCatalogTaxonomies`) fetching weekly pre-aggregated Project Gutenberg Main Categories, Reading Lists, Top Authors, fixed Genre/Language/Era hub counts, on-demand full-corpus author stats (`?author_slug=`), collection stats (`?collection_kind=&collection_slug=`), and global archive observatory stats (`?corpus_stats=1`) from `/api/books/taxonomies`.
- **Behavioral Invariants (`@invariant`)**:
  - Query `API_ENDPOINTS.INTERNAL_API_TAXONOMIES` cleanly while throwing on non-OK HTTP responses and malformed payloads (preventing outage error-cache poisoning while `useCatalogTaxonomies` keeps `placeholderData` / fallback resilience via `CURATED_CATEGORY_TAXONOMIES`, `CURATED_READING_LIST_TAXONOMIES`, `CURATED_AUTHOR_TAXONOMIES` even on error), accept optional SSR `initialData` to seed the shared `['catalog-taxonomies']` cache immediately as fresh for 1 hour (`staleTime`, aligned with `/api/books/taxonomies` HTTP `max-age=3600`, zero duplicate network fetches on mount), apply a `60s` `staleTime` (`STATS_PENDING_STALE_TIME_MS`) on pending `stats: null` `useAuthorStats` / `useCollectionStats` responses versus `1h` for populated snapshots, keep speculative hover/focus pre-warms (`prefetchCatalogTaxonomies`) non-retrying (`retry: 0`) with aligned `24h` `gcTime`, and apply non-blocking retry guards so `AdvancedFilterDrawer` and `/compendium` open instantaneously even offline or in Mode 0.
- **Design Rationale (`@rationale`)**:
  - Hydrating catalog drawer facets and on-demand author/collection analytics from `/api/books/taxonomies` keeps UI options and charts 100% synchronized with live `public.books` rows at zero runtime `GROUP BY` cost.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-091](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/compendium/CompendiumAuthorBibliographyView.tsx`](../../src/components/compendium/CompendiumAuthorBibliographyView.tsx), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/compendium/CompendiumCollectionView.tsx`](../../src/components/compendium/CompendiumCollectionView.tsx), [`src/components/presentation/AdvancedFilterDrawer.tsx`](../../src/components/presentation/AdvancedFilterDrawer.tsx), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/taxonomies`
- **Test Contract**: [`src/hooks/queries/useCatalogTaxonomies.test.ts`](../../src/hooks/queries/useCatalogTaxonomies.test.ts) (8 tests)

#### [`src/hooks/queries/useDictionaryLookup.ts`](../../src/hooks/queries/useDictionaryLookup.ts)

- **Intended Scope (`@scope`)**: Lazy TanStack React Query hook resolving classic English definitions from `/api/dictionary?prefix=` private R2 shards with graceful `CLASSIC_ARCHAIC_GLOSSARY` fallback offline or pre-upload.
- **Behavioral Invariants (`@invariant`)**:
  - Query strictly when `enabled && !isOffline && Boolean(prefix) && isEnglish` and a `QueryClientProvider` exists (`useContext(QueryClientContext)` fallback so standalone components never throw); keep `staleTime: Infinity` and `retry: false` so fetched 2-letter shards stay warm in memory for the session; and resolve through `resolveDefinitionFromShard` for archaic stemming and offline glossary continuity.
- **Design Rationale (`@rationale`)**:
  - Prefix-shard caching in React Query pairs with 30-day Edge CDN caching so looking up dozens of words in a reading session typically triggers only a handful of tiny same-origin requests.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-095](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/TextHighlightPopover.tsx`](../../src/components/reader/TextHighlightPopover.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/queries/useDictionaryLookup.test.ts`](../../src/hooks/queries/useDictionaryLookup.test.ts) (3 tests)

#### [`src/hooks/queries/useRichBookArchive.ts`](../../src/hooks/queries/useRichBookArchive.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client React Query hook (`useRichBookArchive`) fetching, unpacking, and lifecycle-managing sanitized `.epub` and `.html.zip` `ParsedRichArchive` payloads from IndexedDB `archiveBlob` or `/api/books/content`.
- **Behavioral Invariants (`@invariant`)**:
  - Read IndexedDB `record.archiveBlob` directly via `Blob.arrayBuffer()` (never `fetch(blobUrl)` to honor CSP `connect-src`), fall back to `/api/books/content?id=<bookId>&type=<epub|html_zip>` with `LegalRestrictionError` on `HTTP 451`, keep `parseRichArchive` one-time per volume (leaving font-size re-pagination pure in `useMemo`), and revoke generated `blob:` image URLs strictly on `QueryCache` eviction (`removed`) or data replacement (`updated` when `prev !== next`) rather than on component unmount so cached archives stay intact across remounts and React StrictMode.
- **Design Rationale (`@rationale`)**:
  - Separating one-time archive unpacking from synchronous font-size pagination prevents `blob:` URL thrashing and memory leaks across typography adjustments and translation switches.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-084](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/hooks/queries/useRichBookArchive.test.tsx`](../../src/hooks/queries/useRichBookArchive.test.tsx) (6 tests)

#### [`src/hooks/queries/useScholarDirectory.ts`](../../src/hooks/queries/useScholarDirectory.ts)

- **Intended Scope (`@scope`)**: Lazy TanStack React Query hook fetching paginated double-opt-in scholar profiles from `/api/profiles/directory?page=N`.
- **Behavioral Invariants (`@invariant`)**:
  - Never execute requests until `enabled && !isOffline` and a `QueryClientProvider` exists (`useContext(QueryClientContext)` guard so standalone components never throw), clamp `page` strictly to `[1, 10]`, and cache responses for 5 minutes (`staleTime: 5 * 60 * 1000`, `gcTime: 30 * 60 * 1000`).
- **Design Rationale (`@rationale`)**:
  - Keeping the directory fetch strictly lazy guarantees zero cold Account Hub API invocations while sharing the Edge-cached 10-page cardinality ceiling.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-097](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/symposium/ScholarDirectorySubTab.tsx`](../../src/components/account/symposium/ScholarDirectorySubTab.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/queries/useScholarDirectory.test.ts`](../../src/hooks/queries/useScholarDirectory.test.ts) (2 tests)

#### [`src/hooks/reader/useContinueReadingLedger.ts`](../../src/hooks/reader/useContinueReadingLedger.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Headless Continue Reading ledger hook merging multi-store book metadata (`favorites -> saved -> recent -> offline -> currentBook -> API`), reading coordinates, and offline/status filtering for `/bookmarks`.
- **Behavioral Invariants (`@invariant`)**:
  - Merge metadata non-regressively inside `setOrMergeBook` using `isPlaceholderTitle`, `hasAuthenticAuthors`, and `hasLifespan` checks so offline or partial records never replace verified titles or author lifespans with fallback placeholders.
  - Hydrate remaining incomplete IDs only once mounted (`hasMounted`) via session-tracked `attemptedMissingIds` deduplication, support exact `#ID` volume matching alongside metadata filtering, and expose accurate tab counts (`all`, `in_progress`, `completed`, `on_hold`, `downloaded`).
- **Design Rationale (`@rationale`)**:
  - Reading ledgers combine data stored before and after metadata healing; prioritizing verified author lifespans preserves offline reading accuracy and non-US copyright clearance.
- **Governing Decisions (`@adr`)**: [ADR-008](../decisions/adr-001-035.md), [ADR-013](../decisions/adr-001-035.md), [ADR-070](../decisions/adr-066-079.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useContinueReadingLedger.test.ts`](../../src/hooks/reader/useContinueReadingLedger.test.ts) (34 tests)

#### [`src/hooks/reader/useGutenbergParserWorker.ts`](../../src/hooks/reader/useGutenbergParserWorker.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Reader AST segmentation and pagination hook offloading `gutenberg.worker.ts` parsing off the main thread with two-stage memoized synchronous fallback.
- **Behavioral Invariants (`@invariant`)**:
  - Dispatch `{ id, bookIdentity, contentText?, fontSize }` payloads to `gutenberg.worker.ts` (omitting `contentText` on subsequent `fontSize` ticks once the persistent worker confirms caching `bookIdentity`), retain stale same-book pagination with `isProcessing: true` while re-paginating so font-size sliders never flash empty sections, derive `rawChapters` locally from `chaptersWithPagination` to eliminate duplicate structured cloning, discard stale out-of-order responses whose `id` mismatches the latest request, terminate workers cleanly on unmount, and fall back synchronously via two decoupled `useMemo` stages (`syncRawChapters` keyed on `[contentText, workerFailed]` feeding `calculateVolumePageSpread` keyed on `[syncRawChapters, fontSize]`).
- **Design Rationale (`@rationale`)**:
  - Request-ID gating, `bookIdentity`-keyed worker caching, and stale same-book retention eliminate multi-MB cloning churn and blank-page flicker across rapid font-size adjustments while preserving safe synchronous degradation in restricted/jsdom environments.
- **Governing Decisions (`@adr`)**: [ADR-014](../decisions/adr-001-035.md), [ADR-017](../decisions/adr-001-035.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useGutenbergParserWorker.test.ts`](../../src/hooks/reader/useGutenbergParserWorker.test.ts) (9 tests)

#### [`src/hooks/reader/useHighlightAdjustSession.ts`](../../src/hooks/reader/useHighlightAdjustSession.ts)

- **Intended Scope (`@scope`)**: Live interactive highlight boundary cropping session hook (draft word/row/sentence/paragraph stepping, DOM endpoint rect synchronization, and `attachWindowDragListeners` handle dragging) extracted from `ReaderSurface.tsx`.
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useHighlightAdjustSession.test.ts`](../../src/hooks/reader/useHighlightAdjustSession.test.ts) (2 tests)

#### [`src/hooks/reader/useReaderAnnotationActions.ts`](../../src/hooks/reader/useReaderAnnotationActions.ts)

- **Intended Scope (`@scope`)**: Encapsulated Focus Reader text-selection popover state (`selectionPopover` tracking `activeAnnotation`, `fellowAnnotation`, `isFellowOnly`, and owning spread leaf `targetChapterPage`), Save-gated interactive highlight selection boundary editing (`adjustingAnnotation`, `startAdjustingSelection`, `cancelAdjustingSelection`, `commitAdjustedSelection`), and highlight/note CRUD handlers (`src/components/reader/BookReaderClient.tsx`).
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderAnnotationActions.test.ts`](../../src/hooks/reader/useReaderAnnotationActions.test.ts) (3 tests)

#### [`src/hooks/reader/useReaderBookIdentity.ts`](../../src/hooks/reader/useReaderBookIdentity.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader multi-pool book identity, author lifespan, position-metadata, and `content_format` resolver (`useReaderBookIdentity`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve book titles, contributor lifespans, and `contentFormat` across live catalog queries (`includeRestrictedMetadata: true`), authoritative SSR `initialBook` (treated as complete without requiring non-null author lifespans), local shelf pools (`hasCompleteLocalShelfBook`), raw Gutenberg text headers, and IndexedDB `getOfflineBookRecord` fallback (including `activeOfflineRecord?.contentFormat` ahead of `'txt'` and `isOfflineFormatPending` while an offline format probe is unsettled) so offline/direct links never revert to placeholder `"Anonymous"` or `"Volume #<id>"` labels, refetch undated works unnecessarily, or misroute unshelved offline `.epub`/`.html.zip` archives to plain-text mode.
- **Design Rationale (`@rationale`)**:
  - Centralizing identity healing across all reader data pools preserves Core Principle 2 contributor lifespan accuracy and prevents format-routing regressions.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderBookIdentity.test.ts`](../../src/hooks/reader/useReaderBookIdentity.test.ts) (4 tests)

#### [`src/hooks/reader/useReaderCloudSync.ts`](../../src/hooks/reader/useReaderCloudSync.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Authenticated online Focus Reader cloud synchronization coordinator for `useAnnotationStore`, `useReaderStore`, `useFellowshipStore`, readable symposium marginalia (`hasReadableSymposiums`), visible-tab active Symposium polling (`ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS`), and `fellowAnnotationsCount` self-healing identity enrichment.
- **Behavioral Invariants (`@invariant`)**:
  - Pass `{ minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS, skipFellowAnnotations: true }` on mount and drawer open so passive reads honor the 2-minute view-navigation cooldown and avoid scanning `user_annotations` for fellow notes unless `hasReadableSymposiums` holds, run visible-tab `ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS` (`60_000 ms`) companion polling (with `visibilitychange` resume) strictly when authenticated, online, and viewing a book with an active/completed Symposium, and skip all cloud calls when offline or unauthenticated.
- **Design Rationale (`@rationale`)**:
  - Isolating Focus Reader cloud orchestration into a dedicated hook prevents overlapping all-books and per-book marginalia queries inside `BookReaderClient.tsx`.
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderCloudSync.test.ts`](../../src/hooks/reader/useReaderCloudSync.test.ts) (3 tests)

#### [`src/hooks/reader/useReaderDrawers.ts`](../../src/hooks/reader/useReaderDrawers.ts)

- **Intended Scope (`@scope`)**: Mutual exclusivity coordination for in-reader tool drawers and modals.
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderDrawers.test.ts`](../../src/hooks/reader/useReaderDrawers.test.ts) (6 tests)

#### [`src/hooks/reader/useReaderExitBookmark.ts`](../../src/hooks/reader/useReaderExitBookmark.ts)

- **Intended Scope (`@scope`)**: Encapsulated reader exit interception, cross-device `resolveReflowedChapterPage` bookmark-ahead reflow resolution (`hasBookmarkAhead`) + `formatReaderDisplayContent` quote extraction, layered drawer-first & `Escape` key dismissal, Page-3+ engagement gating, and line-1 bookmark placement with explicit `bookMetadata` persistence (`src/components/reader/BookReaderClient.tsx`).
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderExitBookmark.test.ts`](../../src/hooks/reader/useReaderExitBookmark.test.ts) (22 tests)

#### [`src/hooks/reader/useReaderGestures.ts`](../../src/hooks/reader/useReaderGestures.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Headless focus reader touch gesture controller encapsulating 2-finger pinch-to-zoom font scaling, tactile single-tap chrome toggling, live horizontal interactive curl scrubbing (`3D Flip`), velocity-based flick/snap-back evaluation, and selection/bookmark conflict suppression.
- **Behavioral Invariants (`@invariant`)**:
  - Suppress native canvas magnification via non-passive `{ passive: false }` `touchmove`/`gesturestart` listeners on 2-finger pinch and while a horizontal curl is actively locked (`isInteractiveCurlActiveRef`), keep `'fade'` / `'off'` / `'scroll'` modes free of `touchmove` curl work (`enableInteractiveCurl`), permit horizontal drag/curl initiation across `<mark>` highlight spans while reserving stationary `<mark>` taps for highlight popover activation (`BLOCKED_TAP_TARGET_SELECTOR` excludes `mark` from `onTapSurface`), notify `onTouchSwipeTriggered` on curl/swipe engagement so trailing synthetic clicks never open popovers, and abort active curls immediately when DOM text selection starts (`hasActiveTextSelection()`), a 2-finger pinch engages, `touchcancel` fires, or a `[data-prevent-swipe]` / bookmark control target is touched.
- **Design Rationale (`@rationale`)**:
  - Driving horizontal curl progress (`0 -> 1`) and normalized vertical touch anchor (`anchorYRatio`) directly from `touchmove` lets `ReaderPageCurlOverlay` update Framer Motion `MotionValue`s at zero React re-renders per frame while preserving smooth vertical reading scroll, highlight popover taps, OS long-press text selection, and bookmark dragging.
- **Governing Decisions (`@adr`)**: [ADR-009](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx), [`src/hooks/reader/useReaderPageCurlController.ts`](../../src/hooks/reader/useReaderPageCurlController.ts) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderGestures.test.ts`](../../src/hooks/reader/useReaderGestures.test.ts) (14 tests)

#### [`src/hooks/reader/useReaderHabitTelemetry.ts`](../../src/hooks/reader/useReaderHabitTelemetry.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader lifecycle telemetry hook coordinating book identity healing, canonical tab titles, reading status transitions, symposium progress sync, and immersion timing.
- **Behavioral Invariants (`@invariant`)**:
  - Self-heal sparse `readingPositions` unconditionally on metadata arrival (`enrichReadingPositions`), format client tab titles via `formatReaderDocumentTitle`, promote volumes to `'currently_reading'` only on genuine engagement (`>= page 3`, `chapter > 0`, bookmark, or saved position) and to `'finished'` on `isAtEnd`, persist dismissed Symposium companion milestone 25%-buckets (`25 | 50 | 75 | 100`) per session inside `useFellowshipStore.dismissedSymposiumMilestones` so dismissed notices stay quiet across remounts until the next bucket is crossed, flush pending debounced symposium progress via `flushPendingSymposiumProgress` on `pagehide` and unmount, and delegate immersion tracking to `useReadingTimer`.
- **Design Rationale (`@rationale`)**:
  - Centralizing reader side-effects prevents phantom page-1 `'currently_reading'` pollution and ensures debounced symposium coordinates persist cleanly when leaving a volume.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderHabitTelemetry.test.ts`](../../src/hooks/reader/useReaderHabitTelemetry.test.ts) (7 tests)

#### [`src/hooks/reader/useReaderKeyboardShortcuts.ts`](../../src/hooks/reader/useReaderKeyboardShortcuts.ts)

- **Intended Scope (`@scope`)**: Focus Reader keyboard shortcut coordinator handling `Ctrl/Cmd+F`/`/` in-book search toggles and `ArrowLeft`/`ArrowRight`/`PageUp`/`PageDown` pagination for `BookReaderClient.tsx` with modifier, `contentEditable`, active-overlay, live `[role="dialog"][aria-modal="true"]` modal, single-key `/` opt-out (`WCAG 2.1.4`), and scroll-mode guards.
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderKeyboardShortcuts.test.ts`](../../src/hooks/reader/useReaderKeyboardShortcuts.test.ts) (3 tests)

#### [`src/hooks/reader/useReaderPageCurlController.ts`](../../src/hooks/reader/useReaderPageCurlController.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader 3D page-curl transition and tactile finger-scrub state controller managing `PageRenderSnapshot` render-phase reconciliation, interactive curl velocity settlement (`framer-motion` `animate`), LRU scroll-top snapshot recording (`MAX_SCROLL_TOP_CACHE_ENTRIES = 100`), curl stage box/offset layout synchronization, and safe cancellation/unmount cleanup.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `mainRef`, `pageScrollTopCacheRef`, and `capturedScrollRef` owned by `ReaderSurface` so pre-paint scroll restoration and curl snapshots share one source of truth; gate `hasRenderVisualsChanged` strictly to `effectiveTransition === '3d' && readingMode === 'paginated'` to avoid double-renders on spoken TTS sentences; suppress duplicate post-commit flips after interactive settlement; isolate forward underlay previews with `underlayHighlightedSentence: undefined`; and clear all pending animation controls/timers deterministically on cancel, bookmark interaction, or unmount.
- **Design Rationale (`@rationale`)**:
  - Separating ~410 lines of 3D curl physics, snapshot diffing, and velocity settlement from `ReaderSurface` isolates animation orchestration while preserving untransformed live `<article>` geometry and 1:1 bookmark parity.
- **Governing Decisions (`@adr`)**: [ADR-001](../decisions/adr-001-035.md), [ADR-018](../decisions/adr-001-035.md), [ADR-019](../decisions/adr-001-035.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderPageCurlController.test.ts`](../../src/hooks/reader/useReaderPageCurlController.test.ts) (3 tests)

#### [`src/hooks/reader/useReaderSession.ts`](../../src/hooks/reader/useReaderSession.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Headless Reader session controller managing chapter pagination state, chapter-aligned odd/even dual-page spread coordinates (`spreadLeftPage`, `spreadRightPage`, `maxVisibleChapterPage`, `currentGlobalRightPage`, `maxVisibleGlobalPage`, `rightPageText`, `bookmarkSide`), `bookmarkText`-first reflow-resilient auto-resume, Page-2+ resume vs. Page-3+ engagement thresholds (`hasMeaningfulReadingPosition`, `isEngagedReadingPosition`), bidirectional page navigation (`pageTurnDirection`, `pageTurnCount`), monotonic session `furthestReadPosition` high-water tracking, read-only adjacent page previews (`prevPagePreview`, `nextPagePreview`), active `pinnedBookmark` inspection, unified auto-dismissed resume notices, and cancellation-safe coordinate persistence — delegating pure coordinate math and persistence dedup to `src/lib/reader-session-coordinates.ts`.
- **Behavioral Invariants (`@invariant`)**:
  - Restore saved positions via `resolveSavedCoordinateForChapters` (`resolveReflowedChapterPage`) when `bookmarkText` shifts pages across font/viewport reflows, guard async `restoreReadingPositionFromCloud` resolutions and restore microtasks behind unmount `isMountedRef` and `hasUserModifiedSessionRef` (plus `.catch(() => {})`) while cleaning unified `resumeNoticeTimerRef` timers on dismissal/unmount, step chapter-aligned `±2` spreads in dual-page mode without altering underlying chapter pagination, credit `maxVisibleChapterPage` / `maxVisibleGlobalPage` to `furthestReadPosition` and `volumeProgress`, expose immutable `pinnedBookmark` coordinates (`PinnedBookmarkCoordinate`) visible on either spread leaf while preserving them across passive page turns, derive read-only `prevPagePreview`/`nextPagePreview` slices purely in memory via `resolveAdjacentPagePreviews` without mutating `readingPositions` or `pageTurnCount`, clamp out-of-bounds chapter/page indices safely, increment navigation-only `pageTurnCount` cleanly across forward/backward jumps without firing on mount restore or layout reflow healing, and separate layout adjustments (`isLayoutSync`) from user navigation/bookmark mutations (`hasUserModifiedSessionRef`, including `jumpTo`).
- **Design Rationale (`@rationale`)**:
  - Delegating pure phrase-anchored coordinate resolution, spread alignment, preview slicing, and persistence dedup to `src/lib/reader-session-coordinates.ts` keeps React hook state, timer lifecycles, and Zustand synchronization concise while preserving race-free cloud restores and Spoiler Shield tracking.
- **Governing Decisions (`@adr`)**: [ADR-003](../decisions/adr-001-035.md), [ADR-014](../decisions/adr-001-035.md), [ADR-058](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 3 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx) *(type)*, [`src/hooks/reader/useReaderPageCurlController.ts`](../../src/hooks/reader/useReaderPageCurlController.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderSession.test.ts`](../../src/hooks/reader/useReaderSession.test.ts) (24 tests)

#### [`src/hooks/reader/useReaderSpeech.ts`](../../src/hooks/reader/useReaderSpeech.ts)

- **Intended Scope (`@scope`)**: Browser-native Web Speech synthesis (`speechSynthesis`) synchronized with `BookReaderClient.tsx` (`formatReaderDisplayContent` / active `richPagination` prose alignment), keeping live sentence/callback/page-text refs commit-synchronized via `useLayoutEffect` (`prevTextRef` page/text-change reconciliation, defensive `prevTextRef.current = textRef.current` in `play()`, synchronous `isPausedRef`/`isPlayingRef` updates inside `resume()`, async `defaultRate` override guard, memoized return object, and `useLayoutEffect` viewport metrics registration in `ReaderSurface.tsx`) while pinning `activeUtteranceRef` against GC, sub-splitting `> 240`-char Victorian clauses along natural punctuation (`MAX_SPEECH_UTTERANCE_CHARS`), skipping `cancel()` on natural `onend` transitions, retrying once with `selectBestLocalFallbackVoice` on `network`/`synthesis-failed` errors, applying late-hydrated `preferredVoiceURI` until explicit user override, reconciling background stalls on `visibilitychange`, using `addEventListener('voiceschanged')` with fallback, deduplicating unchanged `populateVoices` updates, and exposing memoized `sentenceSpans`, `currentSentenceSpan`, and `currentSentenceOffsetRatio` for canonical highlight tracking with auto-page advance.
- **AST Blast Radius**: 1 runtime, 2 type-only ([`src/hooks/reader/useReaderSpeechOrchestrator.ts`](../../src/hooks/reader/useReaderSpeechOrchestrator.ts), [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) *(type)*, [`src/components/reader/ReaderSpeechBar.tsx`](../../src/components/reader/ReaderSpeechBar.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderSpeech.test.ts`](../../src/hooks/reader/useReaderSpeech.test.ts) (32 tests)

#### [`src/hooks/reader/useReaderSpeechOrchestrator.ts`](../../src/hooks/reader/useReaderSpeechOrchestrator.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader Read Aloud orchestration hook wrapping `useReaderSpeech`, open/close bar state, lazy viewport-metrics ref registration (`handleRegisterViewportMetricsGetter`), silk-bookmark-aware start sentence resolution (`resolveSpeechStartSentenceIndex`), remote `"Bookmark p. X"` jump-and-speak handoff (`pendingBookmarkSpeechRef`), and active highlight sentence derivation.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `viewportMetricsGetterRef` and `pendingBookmarkSpeechRef` strictly inside callbacks/effects (zero render-phase `.current` reads/writes), treat pinned bookmarks on either visible spread leaf (`currentChapterPage` or `visibleRightChapterPage`) as local, trigger auto-start from `pendingBookmarkSpeechRef` only once the active chapter and visible page pair match the target bookmark coordinates, and retain `highlightedSentence` while paused whenever `speechHighlightEnabled` is active.
- **Design Rationale (`@rationale`)**:
  - Consolidating Read Aloud state, viewport-offset bridging, and remote bookmark jump sequencing in a focused hook removes ~160 lines of speech orchestration from `BookReaderClient` without altering Web Speech lifecycle guarantees.
- **Governing Decisions (`@adr`)**: [ADR-012](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderSpeechOrchestrator.test.ts`](../../src/hooks/reader/useReaderSpeechOrchestrator.test.ts) (4 tests)

#### [`src/hooks/reader/useReaderSurfaceAnnotations.ts`](../../src/hooks/reader/useReaderSurfaceAnnotations.ts)

- **Intended Scope (`@scope`)**: Monotonic Spoiler Shield filtering (`resolveSpoilerShieldBoundary` + `isFellowAnnotationVisibleUnderShield`) across active single/dual-page spreads and adjacent curl sheets, one-shot `appliedUrlAnnotationIdRef` + `jumpToRef` URL annotation deep-linking dismissed cleanly on page turns (`dismissAnnotationTarget`), pinned bookmark reflow resolution across left or right spread leaves, and unified jump handling for `BookReaderClient.tsx`.
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderSurfaceAnnotations.test.ts`](../../src/hooks/reader/useReaderSurfaceAnnotations.test.ts) (4 tests)

#### [`src/hooks/reader/useReaderTextSelection.ts`](../../src/hooks/reader/useReaderTextSelection.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader DOM highlight selection listener (`useReaderTextSelection`) capturing quote text, owning spread leaf `chapterPage`, and multi-line popover anchor bounds across mouse and touch gestures.
- **Behavioral Invariants (`@invariant`)**:
  - Scope selections strictly inside `containerRef.current`, resolve optional `chapterPage` from the closest `[data-chapter-page]` ancestor inside `containerRef.current`, clone and strip `[data-testid="fellow-highlight-badge"]` and `[data-epub-nonprose="true"]` subtrees (plus trailing `@username` handle tokens) before emitting `onTextSelected`, and debounce mobile `selectionchange` capture cleanly with timer cleanup.
- **Design Rationale (`@rationale`)**:
  - Excluding inline marginalia badges and non-prose SVG/MathML/image nodes keeps saved annotation quotes 1:1 aligned with canonical plain-text and EPUB DOM prose offsets, while capturing `[data-chapter-page]` guarantees right-leaf spread highlights persist accurate coordinates.
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useReaderTextSelection.test.ts`](../../src/hooks/reader/useReaderTextSelection.test.ts) (4 tests)

#### [`src/hooks/reader/useRowBookmarkController.ts`](../../src/hooks/reader/useRowBookmarkController.ts)

- **Intended Scope (`@scope`)**: Silk margin row-bookmark geometry, reflow-resilient phrase span syncing, `attachWindowDragListeners` drag tracking, viewport centering, and jump pulse animation controller extracted from `ReaderSurface.tsx`.
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useRowBookmarkController.test.ts`](../../src/hooks/reader/useRowBookmarkController.test.ts) (2 tests)

#### [`src/hooks/reader/useSpeechSafeBandAutoscroll.ts`](../../src/hooks/reader/useSpeechSafeBandAutoscroll.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader Read Aloud viewport-metrics registration (`useLayoutEffect` commit bridge for `resolveFirstVisibleSourceOffset` and `maxBookmarkRows`) and safe-band `[top + 88, bottom - 180]` auto-scroll coordinator keeping `[data-testid="speech-highlight"]` comfortably visible above `ReaderSpeechBar`.
- **Behavioral Invariants (`@invariant`)**:
  - Register and tear down `onRegisterViewportMetricsGetter` synchronously at commit phase (`useLayoutEffect`), query `[data-testid="speech-highlight"]` across `mainEl` so both left and right dual-page spread leaves stay visible inside the safe band, skip auto-scrolling when `isFlipping3d`, `isDraggingBookmark`, `targetAnnotationId`, `adjustingAnnotation`, or zero-height rects apply, and honor `prefersReducedMotion` via `'instant'` scroll behavior.
- **Design Rationale (`@rationale`)**:
  - Extracting Read Aloud viewport tracking and safe-band scroll math from `ReaderSurface` keeps scroll-geometry side effects isolated and directly unit-testable without mounting the full reading surface.
- **Governing Decisions (`@adr`)**: [ADR-068](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useSpeechSafeBandAutoscroll.test.ts`](../../src/hooks/reader/useSpeechSafeBandAutoscroll.test.ts) (2 tests)

#### [`src/hooks/reader/useSpreadViewport.ts`](../../src/hooks/reader/useSpreadViewport.ts)

- **Intended Scope (`@scope`)**: SSR-safe responsive viewport eligibility hook (`useSpreadViewport`) tracking whether the active screen meets `READER_PAGE_LAYOUT_CONFIG.SPREAD_MIN_VIEWPORT_WIDTH` (`>= 1024px`) for Dual-Page Open-Book Spread rendering.
- **Behavioral Invariants (`@invariant`)**:
  - Use `useSyncExternalStore` with `getServerSnapshot = () => false` for zero SSR hydration mismatch and zero synchronous `setState`-in-effect warnings; subscribe to `window.matchMedia('(min-width: 1024px)')` (`addEventListener('change')` with legacy `addListener` fallback) plus `window` `resize`, fall back to `isSpreadLayoutEligible(window.innerWidth)` when `matchMedia` is unavailable, and remove all listeners cleanly on unmount.
- **Design Rationale (`@rationale`)**:
  - Driving spread breakpoint detection through `useSyncExternalStore` lets narrow viewports automatically fall back to single-page reading without mutating the scholar's persisted `pageLayout` preference.
- **Governing Decisions (`@adr`)**: [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/reader/useSpreadViewport.test.ts`](../../src/hooks/reader/useSpreadViewport.test.ts) (3 tests)

#### [`src/hooks/useAccountSecurityActions.ts`](../../src/hooks/useAccountSecurityActions.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Headless Account Security controller managing current-password verified updates, reusable `useEmailVerificationResend`, OAuth identity linking/unlinking, and deletion requests while delegating multi-device sessions to `useAccountSessionsManager`.
- **Behavioral Invariants (`@invariant`)**:
  - Guard OAuth unlinking behind `canUnlinkGoogle` (`hasGoogleIdentity && hasPasswordIdentity`), enforce `MIN_PASSWORD_LENGTH` (`8` chars) plus `currentPassword` and progressive Supabase `reauthenticate()` nonce verification (`reauthNonce` when `reauthentication_needed` occurs) on password updates while surfacing `otherSessionsRevoked` feedback (`passwordSuccessMessage`), and delegate multi-device session loading, cross-tab synchronization (`BroadcastChannel('bookarium-sessions-sync')`, `bookarium:auth-token-refreshed`), and revocation cleanly to `useAccountSessionsManager`.
  - Clean up feedback-dismiss timers (`resendSuccessTimerRef`, `passwordSuccessTimerRef`, `identitySuccessTimerRef`) alongside cooldown intervals on unmount, guard post-await updates inside `useEmailVerificationResend`, password-update/reauth, and unlink-identity handlers via `isMountedRef`, and forward optional `onGlobalSignOutError` cleanly to `useAccountSessionsManager`.
- **Design Rationale (`@rationale`)**:
  - Centralizing OWASP re-authentication, cooldowns, feedback timers, and identity invariants while isolating session orchestration in `useAccountSessionsManager` keeps security components purely presentational.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-073](../decisions/adr-066-079.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/ConnectedAccountSecuritySection.tsx`](../../src/components/account/ConnectedAccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useAccountSecurityActions.test.ts`](../../src/hooks/useAccountSecurityActions.test.ts) (12 tests)

#### [`src/hooks/useAccountSessionsManager.ts`](../../src/hooks/useAccountSessionsManager.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Headless active-device session manager handling initial Security-tab loading, cross-tab `BroadcastChannel('bookarium-sessions-sync')` + `bookarium:auth-token-refreshed` synchronization, sequence-guarded session refreshes, and local/other/global/single-session revocation.
- **Behavioral Invariants (`@invariant`)**:
  - Reset all transient session lists and error/success state synchronously on account switches (`currentUserId !== prevSessionUserId`), cache loaded sessions in a bounded 60-second `BoundedLruCache` (`SESSIONS_CACHE_TTL_MS`, `clearAccountSessionsCache`) invalidated on explicit refresh/revoke/sign-out/`sessions-changed` broadcasts, throttle `bookarium:auth-token-refreshed` reloads via `TOKEN_REFRESH_SESSIONS_COOLDOWN_MS` (`5_000ms`), sequence async reloads behind `sessionsRequestIdRef` + `latestUserIdRef` + `isMountedRef` (bumping `sessionsRequestIdRef` cleanly when `currentUserId` changes so post-sign-out responses are discarded), suppress fetches and mutations when `isOffline` or `isPreviewMode`, and clean up `BroadcastChannel` and window listeners cleanly on unmount or tab change.
- **Design Rationale (`@rationale`)**:
  - Separating session lifecycle orchestration from password, identity, and deletion controls keeps both `useAccountSecurityActions` and `useAccountSessionsManager` focused, readable, and independently testable.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-073](../decisions/adr-066-079.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/hooks/useAccountSecurityActions.ts`](../../src/hooks/useAccountSecurityActions.ts), [`src/lib/auth-credentials-actions.ts`](../../src/lib/auth-credentials-actions.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: Signals: emits `BroadcastChannel:bookarium-sessions-sync`; listens `BroadcastChannel:bookarium-sessions-sync`, `CustomEvent:bookarium:auth-token-refreshed`
- **Test Contract**: [`src/hooks/useAccountSessionsManager.test.ts`](../../src/hooks/useAccountSessionsManager.test.ts) (5 tests)

#### [`src/hooks/useAmbientDockScrollState.ts`](../../src/hooks/useAmbientDockScrollState.ts)

- **Intended Scope (`@scope`)**: Shared scroll-idle dimming (`opacity-30`), top-threshold (`isAtTop`), and pointer wake (`onPointerEnter` / `onPointerLeave`) state machine for floating bottom capsule docks (`CatalogMobileBottomDock`, `CollectionBottomDock`, `CompendiumBottomDock`, `AccountBottomDock`).
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx), [`src/components/compendium/CompendiumBottomDock.tsx`](../../src/components/compendium/CompendiumBottomDock.tsx), [`src/components/presentation/CatalogMobileBottomDock.tsx`](../../src/components/presentation/CatalogMobileBottomDock.tsx), [`src/components/presentation/CollectionBottomDock.tsx`](../../src/components/presentation/CollectionBottomDock.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useAmbientDockScrollState.test.ts`](../../src/hooks/useAmbientDockScrollState.test.ts) (1 test)

#### [`src/hooks/useAuthModalController.ts`](../../src/hooks/useAuthModalController.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Headless authentication modal controller managing `useAuthStore` bindings, form & transient state resets, Turnstile widget token handling, email verification resend cooldowns, strong password generation, strength scoring, password/magic-link/recovery/OAuth submission flows, and `authContentKey` transitions.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all client-side validation early returns (honeypot, missing Turnstile token, password length/mismatch, unchecked ToS) strictly OUTSIDE `try/finally` so `resetTurnstileWidget()` is NOT invoked on validation errors; clean up `resendSuccessTimerRef` on modal close and unmount; and accept `turnstileRef` owned by `AuthModal`.
- **Design Rationale (`@rationale`)**:
  - Moving ~260 lines of auth modal orchestration into a dedicated controller hook isolates submission state machines from modal chrome, focus trapping, and animation markup.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-008](../decisions/adr-001-035.md), [ADR-053](../decisions/adr-036-065.md), [ADR-055](../decisions/adr-036-065.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/auth/AuthModal.tsx`](../../src/components/auth/AuthModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useAuthModalController.test.ts`](../../src/hooks/useAuthModalController.test.ts) (2 tests)

#### [`src/hooks/useBookCopyright.ts`](../../src/hooks/useBookCopyright.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reactive React copyright facade (`useBookCopyright`) combining active `useJurisdiction` country/rule state with `isBookPublicDomainInJurisdiction` evaluations and accessible restricted ARIA copy.
- **Behavioral Invariants (`@invariant`)**:
  - Recompute `isAllowed`/`isRestricted`, `badgeLabel`, `ruleDescription`, and `formatActionAriaLabel` memoized against `[book, country, rule]` so regional switches immediately lock or unlock download/read actions cleanly.
- **Design Rationale (`@rationale`)**:
  - Centralizing territorial evaluation and accessible restricted-action labels prevents individual cards, spines, and drawers from drifting on badge strings or jurisdiction checks.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-044](../decisions/adr-036-065.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookPreviewModal.tsx`](../../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useBookCopyright.test.ts`](../../src/hooks/useBookCopyright.test.ts) (3 tests)

#### [`src/hooks/useBookPassageShuffle.ts`](../../src/hooks/useBookPassageShuffle.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Interactive book preview passage coordinator managing three-tier quote sourcing, bounded `EXTRACTED_PASSAGES_CACHE_KEY` caching, and reduced-motion-safe 3D leaf-turn resets.
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit non-plain-text volumes (`!isPlainTextBook`, i.e. `contentFormat` `'epub' | 'html_zip' | 'none'`) to empty `passages` without reading caches or fetching content, gate `readCachedBookPassages` (memoized in memory by raw `localStorage` string and invalidated on writes/clears) and `shouldFetchFullContent` behind `useHasMounted()` so SSR and initial client hydration renders match identically without pre-mount network fetches, and prioritize pre-seeded `supabaseQuotes` (skipping redundant full-text fetches whenever `>= 2` passages are present) before falling back to bounded `EXTRACTED_PASSAGES_CACHE_KEY` (`MAX_EXTRACTED_PASSAGES_ENTRIES`, `EXTRACTED_PASSAGES_TTL_MS`) or `curatedPassages`.
  - Reset `isTurningLeaf` via timeout safety fallback so page-turn interactions never lock under `prefers-reduced-motion` or 2D mobile mode.
- **Design Rationale (`@rationale`)**:
  - Avoiding unnecessary full-text fetches on quote-enriched Hero and Catalog volumes honors zero-pull homepage protection while preserving instant passage shuffling everywhere.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/presentation/BookPreviewModal.tsx`](../../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../../src/components/presentation/HeroFeaturedBook3D.tsx), [`src/hooks/queries/useBooks.ts`](../../src/hooks/queries/useBooks.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-extracted-passages-v1`
- **Test Contract**: [`src/hooks/useBookPassageShuffle.test.ts`](../../src/hooks/useBookPassageShuffle.test.ts) (8 tests)

#### [`src/hooks/useBookshelfCapacity.ts`](../../src/hooks/useBookshelfCapacity.ts)

- **Intended Scope (`@scope`)**: Hydration-safe physical shelf spine capacity hook (`useSyncExternalStore`) dynamically coupling Bookshelf page size (2 shelves x capacity) and row limits across mobile (6), tablet (10), laptop (14), and desktop (18).
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/usePersonalCollectionsController.ts`](../../src/hooks/usePersonalCollectionsController.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useBookshelfCapacity.test.ts`](../../src/hooks/useBookshelfCapacity.test.ts) (6 tests)

#### [`src/hooks/useCatalogFilters.ts`](../../src/hooks/useCatalogFilters.ts)

- **Intended Scope (`@scope`)**: Hydration-safe catalog filter & pagination URL state binding (`parseFiltersFromUrl`), `pushState` virtual SPA Back history for view/page transitions (keeping `replaceState` for high-frequency search/filter edits), `!prevHasMounted && hasMounted` SSR-to-mobile page preservation, persisted cloud-synced `catalogViewMode`/`catalogPageSize` defaults (`usePreferencesStore`), default Recently Added (descending) sort, atomic filter staging (including `bookshelf` category/reading-list filters), pure `#ID` (`parseBookIdSearchQuery`) routing onto `queryParams.ids`, multi-era bounding calculation, and multi-filter query synchronization.
- **AST Blast Radius**: 1 runtime, 3 type-only ([`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx), [`src/components/presentation/CatalogOfflineView.tsx`](../../src/components/presentation/CatalogOfflineView.tsx) *(type)*, [`src/components/presentation/HomeOverlays.tsx`](../../src/components/presentation/HomeOverlays.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCatalogFilters.test.ts`](../../src/hooks/useCatalogFilters.test.ts) (32 tests)

#### [`src/hooks/useCatalogWindowedPagination.ts`](../../src/hooks/useCatalogWindowedPagination.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Windowed 24-batch sub-pagination, predictive next-page prefetching (`usePrefetchNextPage`), defensive partial-batch auto-clamping, smooth `#catalog-section` scrolling, and sort scroll-lock RAF restoration for `HomeClient`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `pendingPageScrollRef` and `pendingSortScrollLockRef` strictly inside callbacks/effects (zero render-phase `.current` reads/writes), skip unpopulated trailing slices when advancing past a partial upstream batch, and auto-clamp deep-linked out-of-range sub-pages cleanly once loaded.
- **Design Rationale (`@rationale`)**:
  - Extracting ~165 lines of windowed batch slicing and scroll choreography keeps `HomeClient` focused on view switching, offline fallback orchestration, and overlay wiring.
- **Governing Decisions (`@adr`)**: [ADR-010](../decisions/adr-001-035.md), [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCatalogWindowedPagination.test.ts`](../../src/hooks/useCatalogWindowedPagination.test.ts) (2 tests)

#### [`src/hooks/useCollectionAutoHeal.ts`](../../src/hooks/useCollectionAutoHeal.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Background metadata recovery hook (`useCollectionAutoHeal`) healing missing author lifespans and titles across Bookshelf, Favorites, Reading Positions, Annotations, and IndexedDB offline books.
- **Behavioral Invariants (`@invariant`)**:
  - Synchronously enrich matching `FEATURED_HERO_BOOKS` and sparse `readingPositions` from local collections (`savedBooks`, `favoriteBooks`, `recentBooks`) first, then batch remaining incomplete owned IDs (excluding unowned symposium IDs; including `"Volume #<id>"` placeholder titles via `isBookIncomplete` and `!hasAuthenticPositionTitle(pos?.bookTitle) || !hasAuthorLifespans(pos?.bookAuthors)`) into a single canonical ascending-sorted `/api/books?ids=...` request (bounded to `MAX_AUTO_HEAL_IDS_BATCH`) gated by `hasMounted` and `!isOffline`.
  - Record queried book IDs inside `sessionStorage` (`bookarium_auto_heal_attempted`) and guard store/offline patching behind `patchOfflineBookAuthors` so un-annotated works never trigger infinite refetch loops or metadata regressions.
- **Design Rationale (`@rationale`)**:
  - Older localStorage snapshots or sparse mobile sync records may omit author lifespan bounds needed for non-US copyright evaluation or lose titles/authors on direct client navigation; session-bounded batch healing repairs them silently without UI blocking or redundant DB reads.
- **Governing Decisions (`@adr`)**: [ADR-070](../decisions/adr-066-079.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium_auto_heal_attempted`
- **Test Contract**: [`src/hooks/useCollectionAutoHeal.test.tsx`](../../src/hooks/useCollectionAutoHeal.test.tsx) (16 tests)

#### [`src/hooks/useCooldownTimer.ts`](../../src/hooks/useCooldownTimer.ts)

- **Intended Scope (`@scope`)**: Shared 1-second resend/action countdown timer hook (`secondsLeft`, `startCooldown`, `resetCooldown`) with automatic interval cleanup on completion or unmount (`AuthModal`, `useAccountSecurityActions`).
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/hooks/useAccountSecurityActions.ts`](../../src/hooks/useAccountSecurityActions.ts), [`src/hooks/useAuthModalController.ts`](../../src/hooks/useAuthModalController.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCooldownTimer.test.ts`](../../src/hooks/useCooldownTimer.test.ts) (1 test)

#### [`src/hooks/useCopyFeedback.ts`](../../src/hooks/useCopyFeedback.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Timed clipboard copy-confirmation hook (`useCopyFeedback`) exposing `copiedKey`, `setCopiedKey`, `triggerCopied`, and `copyWithFeedback`.
- **Behavioral Invariants (`@invariant`)**:
  - Clear pending confirmation reset timers on repeated triggers or unmount so transient `"Copied"` feedback never leaks stale state across modal lifecycles.
- **Design Rationale (`@rationale`)**:
  - Centralizing clipboard write and temporary visual acknowledgment prevents orphaned timeouts across citation, passage, and link share controls.
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-058](../decisions/adr-036-065.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/account/AccountPublicProfileSection.tsx`](../../src/components/account/AccountPublicProfileSection.tsx), [`src/components/account/symposium/ReaderCircleSubTab.tsx`](../../src/components/account/symposium/ReaderCircleSubTab.tsx), [`src/components/compendium/CompendiumAcademicCitations.tsx`](../../src/components/compendium/CompendiumAcademicCitations.tsx), [`src/components/presentation/BookIdCopyChip.tsx`](../../src/components/presentation/BookIdCopyChip.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCopyFeedback.test.ts`](../../src/hooks/useCopyFeedback.test.ts) (1 test)

#### [`src/hooks/useCoverPalette.ts`](../../src/hooks/useCoverPalette.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared client-side React hook (`useCoverPalette`) binding `cover-palette.ts` offscreen `16x16` pixel extraction, synchronous `BoundedLruCache` hits, cached-image `requestAnimationFrame` extraction, restriction/offline/error suppression, and theme-adaptive `--bookmark-cover-{light,dark}-{primary,secondary}` CSS variables across `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview`.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize cache keys cleanly across `blob:` and same-origin URLs (`${bookId}:blob|url`), always invoke `onImageLoadComplete` synchronously inside `handleCoverImageLoad`, defer already-complete cached `<img>` scans via cancelable `requestAnimationFrame`, and clear emitted palette tokens to `transparent` whenever `imageError`, `isRestricted`, or `isUnavailableOffline` is active.
- **Design Rationale (`@rationale`)**:
  - Centralizing cover-aura extraction state eliminates duplicated `requestAnimationFrame`/LRU plumbing between `BookmarkCard`, `BookCard`, and lazy shelf cover previews while sharing one bounded `200`-entry memory cache across Catalog, Favorites, Bookshelf, Bookmarks, and `BookPreviewModal`.
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCoverPalette.test.ts`](../../src/hooks/useCoverPalette.test.ts) (3 tests)

#### [`src/hooks/useCursorTooltip.ts`](../../src/hooks/useCursorTooltip.ts)

- **Intended Scope (`@scope`)**: Adaptive cursor tooltip hook (`300ms` default delay, `0ms` action buttons, opt-in imperative zero-re-render DOM tracking via `applyCursorTooltipPosition`, viewport boundary clamping) powering `CursorTooltip`, `BookCard`, `BookshelfSpineHoverCard`, and `GlobalTitleTooltip`.
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx`](../../src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx), [`src/components/ui/CursorTooltip.tsx`](../../src/components/ui/CursorTooltip.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useCursorTooltip.test.ts`](../../src/hooks/useCursorTooltip.test.ts) (5 tests)

#### [`src/hooks/useDialogFocusTrap.ts`](../../src/hooks/useDialogFocusTrap.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible modal/drawer focus containment and keyboard dismissal hook (`useDialogFocusTrap`).
- **Behavioral Invariants (`@invariant`)**:
  - Maintain a module-level topmost-dialog stack (`activeDialogStack`) so only the topmost open trap handles `Escape` (calling `preventDefault()` and `stopPropagation()`) and `Tab`/`Shift+Tab`; filter out disabled, `aria-hidden`, `[inert]`, `[hidden]`, and `display: none`/`visibility: hidden` ancestors via JSDOM-safe `getComputedStyle`; support `autoFocus: true | false | 'container'`; ref-count `document.documentElement` scroll locking when `lockBodyScroll` is true; optionally ref-count background `inert` on non-dialog `document.body` siblings (`inertBackground`, skipping tooltips and live alerts) and restore them cleanly before returning focus to `previousFocusRef` on teardown.
- **Design Rationale (`@rationale`)**:
  - Enforces WCAG 2.2 AA dialog focus containment cleanly across nested modals/drawers without double-closing on Escape, stealing focus off-screen, or re-binding keyboard listeners across parent re-renders.
- **Governing Decisions (`@adr`)**: [ADR-058](../decisions/adr-036-065.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/auth/AuthModal.tsx`](../../src/components/auth/AuthModal.tsx), [`src/components/presentation/BookPreviewModal.tsx`](../../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/bookshelf/BookshelfMobileModal.tsx`](../../src/components/presentation/bookshelf/BookshelfMobileModal.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useDialogFocusTrap.test.ts`](../../src/hooks/useDialogFocusTrap.test.ts) (6 tests)

#### [`src/hooks/useHasMounted.ts`](../../src/hooks/useHasMounted.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Hydration barrier hook (`useHasMounted`) distinguishing SSR/first-paint renders from mounted browser frames via React `useSyncExternalStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Return `false` on every server and initial hydration snapshot (`() => false`) and switch synchronously to `true` only after client mount (`emptySubscribe` no-op subscription) without triggering cascading `useEffect` state updates.
- **Design Rationale (`@rationale`)**:
  - Guaranteeing identical SSR and initial client HTML prevents React hydration mismatch errors across persisted Zustand stores, localStorage caches, and responsive layout hooks.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 24 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useHasMounted.test.ts`](../../src/hooks/useHasMounted.test.ts) (1 test)

#### [`src/hooks/useHourlyClock.ts`](../../src/hooks/useHourlyClock.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared reference-counted hourly clock hook (`useHourlyIndex`, `useHourlyTimestamp`) consolidating spotlight and quote rotation timers into a single module-level interval.
- **Behavioral Invariants (`@invariant`)**:
  - Maintain at most one `60_000ms` interval while active subscribers exist (`0 -> 1` start, `1 -> 0` teardown), notify listeners only when the integer UTC hour rolls over, and return a deterministic `0` server snapshot during SSR so Next.js prerenders never drift across hydration boundaries.
- **Design Rationale (`@rationale`)**:
  - Sharing one reference-counted hourly ticker prevents duplicate per-component timers and SSR/client `Date.now()` hydration divergence while rotating featured books and literary quotes cleanly on hourly boundaries.
- **Governing Decisions (`@adr`)**: [ADR-069](../decisions/adr-066-079.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/EditorialQuoteSection.tsx`](../../src/components/presentation/EditorialQuoteSection.tsx), [`src/components/presentation/HeroSearch.tsx`](../../src/components/presentation/HeroSearch.tsx), [`src/components/presentation/LiteraryQuotes.tsx`](../../src/components/presentation/LiteraryQuotes.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useHourlyClock.test.ts`](../../src/hooks/useHourlyClock.test.ts) (2 tests)

#### [`src/hooks/useMobileViewSwipe.ts`](../../src/hooks/useMobileViewSwipe.ts)

- **Intended Scope (`@scope`)**: Tactile touch gesture navigation hook enabling horizontal view swiping across primary views strictly on mobile and tactile tablets (`isSwipeEnabled = (isMobile || isTouchDevice) && !isAnyModalActive`; disabled on `> 1366px` non-tactile desktop PCs), with `isSwipeSuppressedTarget` permitting horizontal swipes over native `<select>` and unfocused `<input>`/`<textarea>` controls while protecting actively focused text inputs.
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useMobileViewSwipe.test.ts`](../../src/hooks/useMobileViewSwipe.test.ts) (17 tests)

#### [`src/hooks/useMobileViewportCardFocus.ts`](../../src/hooks/useMobileViewportCardFocus.ts)

- **Intended Scope (`@scope`)**: Shared single-column (`< 1024px`) viewport scroll focus band (`focusBandRatio` + `32px` top/bottom edge overrides), outside-tap dismissal, and scalar `reevaluateKey` hook with clean ref syncing for `BookmarkCard` and `NotebookQuoteCard`.
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/NotebookView.tsx`](../../src/components/presentation/NotebookView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useMobileViewportCardFocus.test.ts`](../../src/hooks/useMobileViewportCardFocus.test.ts) (1 test)

#### [`src/hooks/useNetworkStatus.ts`](../../src/hooks/useNetworkStatus.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Hydration-safe shared React connectivity hook (`useNetworkStatus`) tracking browser `online` and `offline` events through one module-level listener `Set`.
- **Behavioral Invariants (`@invariant`)**:
  - Use `useSyncExternalStore` with a constant `true` server snapshot (`getServerNetworkSnapshot`) and frozen referentially stable return objects (`ONLINE_STATUS` / `OFFLINE_STATUS`) while managing at most one pair of `window` `online`/`offline` listeners across all mounted callers (`0 -> 1` attach, `1 -> 0` detach).
- **Design Rationale (`@rationale`)**:
  - Prevents React hydration mismatch warnings and eliminates N× global `window` listener churn across catalog/shelf cards while keeping connectivity indicators synchronized cleanly.
- **Governing Decisions (`@adr`)**: [ADR-069](../decisions/adr-066-079.md)
- **AST Blast Radius**: 29 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountPublicProfileSection.tsx`](../../src/components/account/AccountPublicProfileSection.tsx), [`src/components/account/AccountSecuritySection.tsx`](../../src/components/account/AccountSecuritySection.tsx), [`src/components/account/AccountSymposiumSection.tsx`](../../src/components/account/AccountSymposiumSection.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useNetworkStatus.test.ts`](../../src/hooks/useNetworkStatus.test.ts) (5 tests)

#### [`src/hooks/useNotebookMetadataResolver.ts`](../../src/hooks/useNotebookMetadataResolver.ts)

- **Intended Scope (`@scope`)**: Multi-source volume metadata resolver (`resolveBookDetails`, `primeReaderForBook`, `isBookOffline`, `isOffline`, internal `missingMetadataBookIds`) healing missing titles, authors, and languages across Personal and Fellow Marginalia.
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/hooks/useNotebookViewController.ts`](../../src/hooks/useNotebookViewController.ts), [`src/components/presentation/notebook/NotebookExportModal.tsx`](../../src/components/presentation/notebook/NotebookExportModal.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useNotebookMetadataResolver.test.ts`](../../src/hooks/useNotebookMetadataResolver.test.ts) (3 tests)

#### [`src/hooks/useNotebookViewController.ts`](../../src/hooks/useNotebookViewController.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Headless Literary Notebook controller managing annotation/fellow cloud sync, search/color/source/group/sort/pagination/modal state, render-phase `filterKey` page-1 reset, memoized pairing/filtering/grouping/sorting/pagination pipelines, and highlight/reflection CRUD and reader deep-link handlers.
- **Behavioral Invariants (`@invariant`)**:
  - Reset `currentPage` to `1` during render whenever `filterKey` changes (zero `setState`-in-`useEffect`), keep `resolveBookDetails` / `isBookOffline` checks enforced ahead of reader deep-links, and keep `useMobileViewportCardFocus` colocated inside `NotebookView` beside `#notebook-content-anchor`.
- **Design Rationale (`@rationale`)**:
  - Separating ~260 lines of filtering, grouping, sorting, and CRUD orchestration keeps `NotebookView` focused on toolbar/grid presentation while preserving active barrel re-exports from `@/lib/notebook-sorting`.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/NotebookView.tsx`](../../src/components/presentation/NotebookView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useNotebookViewController.test.ts`](../../src/hooks/useNotebookViewController.test.ts) (3 tests)

#### [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client hook orchestrating IndexedDB offline book downloads (`.txt` prose and binary `.epub`/`.html.zip` `archiveBlob` bundles), device-local `offlineStorageLimitMb` quota checks (`offlineError` / `clearOfflineError`), background idle cover backfill, Rule-9 cache teardown (`registerOfflineCacheResetListener`), shared module-level external store synchronization, and lazy drawer pre-warming (`preloadReaderDrawers`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve and normalize offline authors across Bookshelf state and `FEATURED_HERO_BOOKS` via `resolveBestAuthorListFromPools` and `normalizeAuthorWithLifespans` (`book-metadata.ts`) before `saveOfflineBook` so offline records never regress to `"Anonymous"` or trigger false `HTTP 451` blocks; reject `contentFormat === 'none'` cleanly, read/write plain-text React Query entries via canonical 4-tuple `buildBookContentQueryKey` while rejecting corrupted binary text via `isCorruptedBinaryBookText`, fetch `.epub`/`.html.zip` binary blobs via same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` (`?type=epub|html_zip`), enforce `offlineStorageLimitMb` (`OfflineStorageLimitError` surfaced via `offlineError`/`useCallback`-stable `clearOfflineError`), and register `resetOfflineBooksCache` at module load via `registerOfflineCacheResetListener` so Rule-9 `clearAllOfflineBooks()` resets module-level snapshots cleanly while detaching `window` listeners only when `storeSubscribers.size === 0`.
  - Back all mounted `useOfflineBooks` consumers with one single module-level `useSyncExternalStore` snapshot (`offlineStoreSnapshot`, including exact `offlineBooksBytes` computed via single-pass `getAllOfflineBookMetasAndUsage()`), `O(1)` `Set<number>` lookup (`idSet.has`), coalesced initial `syncFromStorage` reads (skipping redundant mount rescans when `offlineStoreSnapshot.isLoaded` is already true for existing subscribers), cached-cover-first `getOfflineBookCover()` + `{ cache: 'force-cache' }` lookup in `prefetchValidatedCoverBlob`, reference-counted `0 -> 1` / `1 -> 0` `window` listeners (`OFFLINE_BOOKS_UPDATED_EVENT`, `OFFLINE_DOWNLOADING_EVENT`, re-attached defensively on subscription whenever unattached), and a once-per-session idle `getAllOfflineBooks()` cover backfill plus once-per-session conditional `/read/<id>` Service Worker shell warming (`warmReaderShellInServiceWorker`) when online with existing offline books; expose `requestPersistentStorage` and opportunistically invoke it after `saveOfflineBook` succeeds in `downloadBook`, pre-warm `BookReaderClient` + `preloadReaderDrawers()` and modal/archive JS chunks dynamically after `downloadBook`, coalesce bulk IndexedDB notifications via `withBatchedOfflineStorageNotifications`, and ignore stale epoch snapshots atomically.
- **Design Rationale (`@rationale`)**:
  - Consolidating subscriptions into one reference-counted module store eliminates N× IndexedDB full-blob scans, duplicate `window` listeners, and Frame-1 pill/shelf flicker across view switches while preserving stale-epoch rejection and Rule-9 device-storage teardown.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/components/account/AccountSymposiumSection.tsx`](../../src/components/account/AccountSymposiumSection.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content` · Signals: emits `CustomEvent:bookarium:offline-downloading`; listens `CustomEvent:bookarium:offline-downloading`, `CustomEvent:bookarium:offline-updated`
- **Test Contract**: [`src/hooks/useOfflineBooks.test.ts`](../../src/hooks/useOfflineBooks.test.ts) (28 tests)

#### [`src/hooks/useOfflineCatalogFallback.ts`](../../src/hooks/useOfflineCatalogFallback.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Adaptive offline catalog query, smart-search, topic/language/author-era filtering, sorting, and pagination hook over local IndexedDB books (`useOfflineCatalogFallback`).
- **Behavioral Invariants (`@invariant`)**:
  - Activate filtering solely when `isOffline` is true (returning an empty list when online), mirror catalog `filterBooksSmart`, multi-topic, multi-language, author era, and `sort` semantics over `resolvedOfflineBooks`, and slice deterministic `(page - 1) * pageSize` pages locally without network traffic.
- **Design Rationale (`@rationale`)**:
  - Maintaining search, filter, and pagination parity for offline IndexedDB volumes preserves Core Principle 3 offline-first browsing resilience when connectivity drops.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useOfflineCatalogFallback.test.ts`](../../src/hooks/useOfflineCatalogFallback.test.ts) (1 test)

#### [`src/hooks/useOfflineCoverImage.ts`](../../src/hooks/useOfflineCoverImage.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Local-first book cover image resolution (`coverObjectUrlCache` -> IndexedDB `offline_books`/`cover_cache` -> same-origin `/covers/<bookId>.jpg`) and background cache warming.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve SSR/client hydration parity via `useSyncExternalStore` (`isHydrated`) and `ssrInitialSourceKey` so SSR HTML and initial hydration render matching cover markup without post-hydration skeleton flicker while still checking IndexedDB (`getOfflineBookCover`) in the background and pre-checking IndexedDB (`coverObjectUrlCache` -> `getOfflineBookCover`) before network cover fetches on client-mounted cards; delegate cover URL resolution to `resolveBookCoverUrl` so both Project Gutenberg / mirror URLs (`GUTENBERG_COVER_HOSTS`) and empty/`null` inputs (`bookId > 0`) map strictly to same-origin `/covers/<bookId>.jpg` without client-side mirror hotlinking.
  - Trigger `warmCoverCache` on successful online `handleImageLoad` (`!blob:`), self-heal failed/revoked `blob:` cover URLs via `getOfflineBookCover(bookId)` or non-blob `buildR2CoverUrl(bookId)` fallback before collapsing to `imageError: true`, and revoke only `isOwned` fallback `blob:` URLs via `URL.revokeObjectURL` on unmount while leaving shared pooled `getOrCreateMemoryCoverUrl` URLs intact.
- **Design Rationale (`@rationale`)**:
  - Routing all online cover reads through the same-origin R2-backed endpoint eliminates external Gutenberg `<img>` hotlinking, fixes empty `cover_url: null` synced `BookmarkCard` gaps, tightens CSP `img-src` to `'self' data: blob:`, and makes missing R2 covers visibly fall back to typographic card artwork.
- **Governing Decisions (`@adr`)**: [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useOfflineCoverImage.test.ts`](../../src/hooks/useOfflineCoverImage.test.ts) (8 tests)

#### [`src/hooks/useOfflineToggleConfirm.ts`](../../src/hooks/useOfflineToggleConfirm.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Dependency-injected offline download trigger and `RemoveOfflineBookModal` confirmation state controller (`bookToRemoveOffline`, `isRemoveOfflineModalOpen`, `requestRemoveOfflineBook`, `handleToggleOfflineBook`, `closeRemoveOfflineModal`, `confirmRemoveOfflineBook`) shared across card, drawer, rack, bookmark, and Home surfaces.
- **Behavioral Invariants (`@invariant`)**:
  - Gate every offline book deletion behind explicit user confirmation state before calling injected `removeBook(bookId)`, trigger individual volume downloads via `downloadBook(book)`, and keep zero direct IndexedDB singleton hooks inside reusable UI cards.
- **Design Rationale (`@rationale`)**:
  - Centralizing offline removal confirmation prevents duplicate modal state machines across 7 presentation surfaces without violating Project Gutenberg individual-only download policy.
- **Governing Decisions (`@adr`)**: [ADR-069](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/BookshelfRack.tsx`](../../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useOfflineToggleConfirm.test.ts`](../../src/hooks/useOfflineToggleConfirm.test.ts) (2 tests)

#### [`src/hooks/usePerformanceTier.ts`](../../src/hooks/usePerformanceTier.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client hardware-capability and shared reduced-motion detection hooks (`usePerformanceTier`, `usePrefersReducedMotion`) powering adaptive animation complexity and prefetching budgets.
- **Behavioral Invariants (`@invariant`)**:
  - Return referentially stable frozen `PerformanceInfo` snapshots (`defaultServerInfo` during SSR, `snapshotCache` on client) classifying `tier: 'low'` strictly on hardware capability (`cores <= 2 || memory <= 2`), while `prefers-reduced-motion: reduce` disables `allowHeavyMotion` without downgrading hardware `tier` or `enablePrefetching`, and share one reference-counted `window.matchMedia` listener across all subscribers (`0 -> 1` attach, `1 -> 0` teardown) guarded against throwing `matchMedia` implementations.
- **Design Rationale (`@rationale`)**:
  - Keeping SSR and client snapshots referentially stable satisfies `useSyncExternalStore` without hydration loops, while consolidating reduced-motion subscriptions eliminates duplicate `MediaQueryList` listeners across presentation and reader surfaces.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 11 runtime, 1 type-only ([`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../../src/components/presentation/HeroFeaturedBook3D.tsx), [`src/components/presentation/HeroSearch.tsx`](../../src/components/presentation/HeroSearch.tsx), [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/usePerformanceTier.test.ts`](../../src/hooks/usePerformanceTier.test.ts) (4 tests)

#### [`src/hooks/usePersonalCollectionsController.ts`](../../src/hooks/usePersonalCollectionsController.ts)

- **Intended Scope (`@scope`)**: Centralized unified Bookshelf controller (`FAVORITES_SHELF_ID` virtual shelf, conditional `DOWNLOADED_SHELF_ID`, `!is_default` drawer shelf deduplication, derived `categoryOptions`/`selectedCategory` subject/bookshelf chips, dynamic Shelf (`shelfCapacity * 2`) vs. Book Cards (`12`/`24`) pagination, unified sort options w/ `Popularity` & `Progress` `0%` Date Added fallback, lifted `DOWNLOADED_SHELF_ID` auto-fallback, non-regressive placeholder-title deduplication across `uniqueKnownFavoriteBooks`, contextual empty states, active-shelf Clear confirmation incl. `Clear Favorites`, and unified `activeCollectionView` bindings for `HomeClient.tsx`).
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/usePersonalCollectionsController.test.ts`](../../src/hooks/usePersonalCollectionsController.test.ts) (7 tests)

#### [`src/hooks/usePublicProfileFellowshipActions.ts`](../../src/hooks/usePublicProfileFellowshipActions.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reader Circle & Literary Symposium action controller for `PublicProfileView` managing `useFellowshipStore` mutations, invite/accept/decline/cancel states, symposium invite modal open/book selection state, and confirmation modal copy/execution.
- **Behavioral Invariants (`@invariant`)**:
  - Call unconditionally before `PublicProfileView`'s `!profile.is_public` early return (Rules of Hooks), disable network mutations when `isOffline` is true, and clear `circleActionError` before each new action.
- **Design Rationale (`@rationale`)**:
  - Separating ~170 lines of Fellowship mutation state from `PublicProfileView` keeps the profile sanctuary layout concise and directly unit-testable.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/profile/PublicProfileView.tsx`](../../src/components/profile/PublicProfileView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/usePublicProfileFellowshipActions.test.ts`](../../src/hooks/usePublicProfileFellowshipActions.test.ts) (1 test)

#### [`src/hooks/usePublicScholarProfile.ts`](../../src/hooks/usePublicScholarProfile.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client data loader, own-profile local store fast-path, Edge-CDN-first public shelf hydration (`fetchCatalogBooksByIdsEdgeFirst`), anti-enumeration collapsing, and coalesced fellowship synchronization (`useFellowshipStore.fetchFellowshipData`) for `/u/[username]`.
- **Behavioral Invariants (`@invariant`)**:
  - Collapse private or nonexistent profiles into identical unauthenticated notice states via `isValidScholarHandle` and `fetchPublicProfileRowByUsername` (`is_public = true`), cache non-own public profiles in a bounded 2-minute `BoundedLruCache` (`PUBLIC_PROFILE_CACHE_TTL_MS`, `clearPublicScholarProfileCache`), skip redundant direct `bookshelves`/`bookshelf_items` queries on own-profile visits when `useBookshelfStore.cloudBookshelves` is already hydrated, gate habit stats and shelves strictly on granular visibility flags (`resolveShelfVisibilityFlags`, `isPublicShelfEligible`), trigger coalesced `fetchFellowshipData` refresh (`PASSIVE_VIEW_SYNC_COOLDOWN_MS`) when an authenticated visitor views another scholar's sanctuary online, hydrate shelves via 7-day Edge-cached `fetchCatalogBooksByIdsEdgeFirst` with own-profile local store bypass, and cap pinned accolades at `MAX_PUBLIC_PINNED_BOOKPLATES`.
- **Design Rationale (`@rationale`)**:
  - Extracting stateful sanctuary hydration and fellowship invite actions out of `src/app/(app)/u/[username]/page.tsx` keeps the page component focused purely on accessible rendering while enforcing ADR-033 privacy parity.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/u/[username]/page.tsx`](<../../src/app/(app)/u/[username]/page.tsx>), [`src/lib/auth-profile-sync.ts`](../../src/lib/auth-profile-sync.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_accolades`
- **Test Contract**: [`src/hooks/usePublicScholarProfile.test.ts`](../../src/hooks/usePublicScholarProfile.test.ts) (5 tests)

#### [`src/hooks/useReadingTimer.ts`](../../src/hooks/useReadingTimer.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Idle-aware visual reading and hands-free Web Speech TTS immersion timer feeding daily streak and habit telemetry (`useHabitsStore`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce the `idleTimeoutMs` (`120_000ms`) visual inactivity cutoff (bypassed while `isPlayingTTS` is true), read the latest authenticated account ID via `userIdRef` inside `flushTime` so mid-read sign-ins never flush under a stale `undefined` ID, persist duration locally on `flushIntervalMs` (`60_000ms`) while triggering immediate `useHabitsStore.flushPendingSync` on `pagehide` and unmount exit flushes, and treat `visibilitychange` (hidden) as pause-only for visual reading without emitting tab-switch DB write bursts.
- **Design Rationale (`@rationale`)**:
  - Separating visual pause events from periodic `60s` + exit flushes preserves exact reading streak accuracy while cutting `user_reading_habits` write amplification across frequent tab switches.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/reader/useReaderHabitTelemetry.ts`](../../src/hooks/reader/useReaderHabitTelemetry.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useReadingTimer.test.ts`](../../src/hooks/useReadingTimer.test.ts) (11 tests)

#### [`src/hooks/useScrollDirection.ts`](../../src/hooks/useScrollDirection.ts)

- **Intended Scope (`@scope`)**: Stepped directional scroll detection with hero dock tracking (`isDocked`), 3-state navigation visibility (`isHeaderVisible`, `isToolbarVisible`), and user auto-hide preference persistence.
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useScrollDirection.test.ts`](../../src/hooks/useScrollDirection.test.ts) (11 tests)

#### [`src/hooks/useTouchDevice.ts`](../../src/hooks/useTouchDevice.ts)

- **Intended Scope (`@scope`)**: SSR-safe tactile capability and viewport boundary detection (`(pointer: coarse)` or `maxTouchPoints > 0` within `<= 1366px`) gating horizontal view swiping on tablets and mobile while excluding `> 1366px` desktop viewports.
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/BookshelfRack.tsx`](../../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../../src/components/presentation/HeroFeaturedBook3D.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useTouchDevice.test.ts`](../../src/hooks/useTouchDevice.test.ts) (8 tests)

#### [`src/hooks/useViewSwipeTransition.ts`](../../src/hooks/useViewSwipeTransition.ts)

- **Intended Scope (`@scope`)**: Shared horizontal `?dir=` query parameter reader, `history.replaceState` URL stripper, and bounded CSS slide-class animator (`animate-view-slide-left` / `animate-view-slide-right`) unifying view-swipe transitions across `HomeClient.tsx`, `CompendiumClient.tsx`, and `src/app/(app)/account/page.tsx`.
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useViewSwipeTransition.test.ts`](../../src/hooks/useViewSwipeTransition.test.ts) (2 tests)

#### [`src/hooks/useVisualViewportKeyboard.ts`](../../src/hooks/useVisualViewportKeyboard.ts)

- **Intended Scope (`@scope`)**: Mobile software virtual keyboard elevation hook leveraging the Visual Viewport API (`window.visualViewport`) to dynamically elevate floating inputs above tactile on-screen keyboards.
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/presentation/CollectionFloatingSearch.tsx`](../../src/components/presentation/CollectionFloatingSearch.tsx), [`src/components/reader/TextHighlightPopover.tsx`](../../src/components/reader/TextHighlightPopover.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/hooks/useVisualViewportKeyboard.test.ts`](../../src/hooks/useVisualViewportKeyboard.test.ts) (3 tests)
