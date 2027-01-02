# System Contracts — Domain Engines, Adapters & Sync Libraries

[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)

> **Auto-Generated Contract Slice**: Compiled by [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js) (`npm run docs:contracts` / `npm run docs:sync`). Pure copyright, catalog, Gutenberg/EPUB, R2 client, CSP, offline IndexedDB, and cloud sync engines.

### Layer: Domain Engines & Adapters (93 Contracted)

#### [`src/lib/accolades-engine.ts`](../../src/lib/accolades-engine.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Deterministic literary accolades and Ex-Libris bookplate evaluation engine (`evaluateAccolades`, `buildAccoladeContext`, `determineBookEra`, `isAncientBook`, `getAccoladeById`, `formatAccoladeProgress`).
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate accolade criteria purely from sanitized `AccoladeEvaluationContext` inputs without side effects or network I/O, derive historical eras deterministically from contributor lifespans (`death_year` / `birth_year`) with subject/bookshelf/language fallbacks (`determineBookEra`), and never clamp progress fractions outside `[0, target]`.
- **Design Rationale (`@rationale`)**:
  - Keeping accolade criteria purely deterministic over local reading, shelf, streak, and annotation state lets guests and signed-in scholars unlock Ex-Libris honors identically offline and across devices.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-030](../decisions/adr-001-035.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/accolades/ExLibrisBookplate.tsx`](../../src/components/accolades/ExLibrisBookplate.tsx), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/symposium/ScholarDirectorySubTab.tsx`](../../src/components/account/symposium/ScholarDirectorySubTab.tsx), [`src/stores/useAccoladesStore.ts`](../../src/stores/useAccoladesStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/accolades-engine.test.ts`](../../src/lib/accolades-engine.test.ts) (14 tests)

#### [`src/lib/adapters/book.adapter.ts`](../../src/lib/adapters/book.adapter.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure bidirectional DTO adapters (`toCanonicalBook`, `toCatalogBook`, `toCatalogBookFromCloudRow`, `toCloudBookInsert`, `sanitizeCatalogBookCover`, `normalizeCloudCoverUrl`) reconciling catalog DTOs, lean relational rows, and domain `Book` entities.
- **Behavioral Invariants (`@invariant`)**:
  - Strip derivable R2 cover paths (`/covers/<id>.jpg` and legacy `/api/books/content`), Gutenberg mirror URLs (`GUTENBERG_COVER_HOSTS`), and transient `blob:`/`data:` URIs inside `normalizeCloudCoverUrl`, rewrite legacy mirror covers to same-origin R2 defaults via `sanitizeCatalogBookCover` and `resolveBookCoverUrl`, preserve `authorDetails` lifespans idempotently, and emit metadata-free `(user_id, book_id[, bookshelf_id])` inserts via `toCloudBookInsert`.
- **Design Rationale (`@rationale`)**:
  - Keeping cloud rows normalized to IDs while deriving uniform R2 covers and preserving verified author lifespans in memory prevents metadata bloat and external Gutenberg hotlinking across local and cloud collections.
- **Governing Decisions (`@adr`)**: [ADR-070](../decisions/adr-066-079.md), [ADR-084](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx), [`src/hooks/reader/useContinueReadingLedger.ts`](../../src/hooks/reader/useContinueReadingLedger.ts), [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/lib/adapters/book.adapter.test.ts`](../../src/lib/adapters/book.adapter.test.ts) (25 tests)

#### [`src/lib/annotation-cloud-sync.ts`](../../src/lib/annotation-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Personal `user_annotations` cloud synchronization, outbox queueing/flushing, RFC 4122 UUID generation, and facade re-exports for `fellow-marginalia-sync`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `MAX_ANNOTATION_TEXT_LENGTH` (`5000`) and `MAX_ANNOTATION_NOTE_LENGTH` (`2000`) bounds, generate valid v4 UUIDs even over non-HTTPS LAN contexts, select explicit slim `user_annotations` columns (no `select('*')`), project explicit allowlisted columns in `ANNOTATION_OUTBOX_DISPATCHERS.UPSERT_ANNOTATION`, pre-fetch `user_annotations` before `flushOutbox` when timestamped `UPSERT_ANNOTATION` actions exist so stale offline edits never clobber newer remote rows, paginate with duck-typed secondary `.order('id', { ascending: true })` tie-breaking, prune flushed deletion `tombstones` once cloud deletes confirm, advance `lastAnnotationSyncAt` only after guest `user_annotations` uploads succeed or fail cleanly over to `outbox`, coalesce syncs via `annotationSyncController`/`annotationOutboxController`, and gate trailing `fetchAllFellowAnnotations` calls inside `executeAnnotationCloudSync` behind `skipFellowAnnotations` / `hasSyncedFellowshipForUser` / `hasReadableSymposiums`.
- **Design Rationale (`@rationale`)**:
  - Isolating personal annotation outbox/sync mechanics and fellow marginalia orchestration keeps `useAnnotationStore.ts` concise while preserving all existing public imports and spy boundaries.
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/stores/useAnnotationStore.ts`](../../src/stores/useAnnotationStore.ts), [`src/lib/fellow-marginalia-sync.ts`](../../src/lib/fellow-marginalia-sync.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.user_annotations`
- **Test Contract**: [`src/lib/annotation-cloud-sync.test.ts`](../../src/lib/annotation-cloud-sync.test.ts) (11 tests)

#### [`src/lib/api-utils.ts`](../../src/lib/api-utils.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared HTTP security utilities enforcing API query allowlists, Fetch Metadata & programmatic scraper isolation (`guardContentAssetRequest`, `guardScraperBotRequest`, shared `DISALLOWED_SCRAPER_BOT_USER_AGENTS`), `nosniff`/`CORP` response headers, unified HTTPS proxy detection (`resolveForwardedProtoIsHttps`, `isHttpsRequest`), trusted same-origin CSRF checks (`resolveTrustedRequestOrigin`, `isSameOriginBrowserRequest`), and `TRUSTED_PROXY_HOPS`-aware client IP + IPv6 `/64` rate-limit key normalization.
- **Behavioral Invariants (`@invariant`)**:
  - Reject unexpected query keys (`hasUnexpectedQueryParams`, restricting dev diagnostic params to `NODE_ENV !== 'production'`), block browser deeplinks (`document|iframe|frame|embed|object|fencedframe`, `mode: navigate`), `cross-site` subresource hotlinks, and `DISALLOWED_SCRAPER_BOT_USER_AGENTS` across `/api/books/content`, `/covers/*`, and proxy-excluded API/OG routes (`isBlockedContentAssetRequest`, `guardScraperBotRequest`, returning `403` `private, no-store, max-age=0` or `no-store` while failing open on headerless crawlers/Node probes) plus disallowed raw-text destinations (`isDisallowedRawTextBotUserAgent`), trust non-Vercel `cf-connecting-ip` / `x-real-ip` proxy headers only behind explicit opt-in flags (`TRUST_CLOUDFLARE_HEADERS` / `TRUST_X_REAL_IP`), support bounded `TRUSTED_PROXY_HOPS` (`1..10`, default `1`) for rightmost non-Vercel `x-forwarded-for` / `x-forwarded-host` / `x-forwarded-proto` selection across both `resolveTrustedRequestOrigin` and `parseContentAssetTarget` (including canonical `NEXT_PUBLIC_SITE_URL` host matching and rejecting client-spoofed leftmost forwarded headers), require exact same-origin `Origin` or `Sec-Fetch-Site: same-origin` (blocking both `cross-site` and `same-site` in `isSameOriginBrowserRequest`), prevent distinct malformed non-empty IP tokens from collapsing into `'unknown'` in `getRateLimitClientKey`, normalize IPv6 addresses to `/64` prefixes, and emit `Cache-Control: no-store, max-age=0` + `Cross-Origin-Resource-Policy` (`same-origin` default) on all error and rate-limit responses.
- **Design Rationale (`@rationale`)**:
  - Centralizing Fetch Metadata, proxy HTTPS detection (`resolveForwardedProtoIsHttps` shared with Supabase SSR & callback routes), bot blocklists (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` shared with `robots.ts`), and `no-store` error headers prevents security-header drift, cache poisoning, and subnet-rotation rate-limit bypasses across API routes.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 23 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts), [`src/app/api/books/content/cover-asset.ts`](../../src/app/api/books/content/cover-asset.ts), [`src/app/api/books/content/jurisdiction-gate.ts`](../../src/app/api/books/content/jurisdiction-gate.ts), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SITE_URL`, `NODE_ENV`, `TRUSTED_PROXY_HOPS`, `TRUST_CLOUDFLARE_HEADERS`, `TRUST_X_REAL_IP`
- **Test Contract**: [`src/lib/api-utils.test.ts`](../../src/lib/api-utils.test.ts) (30 tests)

#### [`src/lib/auth-credentials-actions.ts`](../../src/lib/auth-credentials-actions.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Credential sign-in/sign-up, OTP, OAuth sign-in & identity linking, password reset/update, device listing, other-device sign-out, session revocation RPC (`revokeSession`), recovery/deletion `amr` verification (`verifyPasswordRecoverySession`, `verifyDeletionSession`), and deletion challenge initiation (`requestAccountDeletion`) actions for `useAuthStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce safe redirect URL building via `buildAuthRedirectUrl` and `sanitizeRedirectPath`, await cross-account cleanup barriers (`prepareStoreForAuthenticatedUser`) before mutating active user state in `signInWithPassword` and `signUpWithPassword`, record `tos_accepted_version: SITE_CONFIG.TOS_VERSION` in Supabase Auth `options.data` during `signUpWithPassword`, support progressive Supabase nonce re-authentication (`requestPasswordReauthentication` + optional `reauthNonce` in `updatePassword`), invoke best-effort `supabase.auth.signOut({ scope: 'others' })` after `updatePassword` commits (clearing `accountSessionsCache`, broadcasting `'sessions-changed'`, and returning `otherSessionsRevoked` without failing the password change), stamp server-side deletion challenges via `request_account_deletion_challenge` before OTP dispatch in `requestAccountDeletion`, wrap every Supabase Auth/RPC credential, OAuth, password, and session action in fail-safe `toAuthError` `try/catch` handlers, prevent last-auth-method lockout in `unlinkOAuthIdentity` with provider-specific guidance, consume password recovery markers via `markRecoveryConsumed`, and verify current session validity after global-other sign-outs or empty active-session responses.
- **Design Rationale (`@rationale`)**:
  - Separating stateless credential, identity, and non-erasure session/challenge flows from `useAuthStore` keeps Rule-9 account deletion (`deleteAccount`), guest device wiping (`clearGuestDeviceData`), and store teardown isolated and auditable in `useAuthStore.ts`.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: RPCs: `public.get_active_sessions()`, `public.request_account_deletion_challenge()`, `public.revoke_user_session()` · API Calls: `/auth/callback` · Signals: emits `BroadcastChannel:bookarium-sessions-sync`
- **Test Contract**: [`src/lib/auth-credentials-actions.test.ts`](../../src/lib/auth-credentials-actions.test.ts) (8 tests)

#### [`src/lib/auth-payload-utils.ts`](../../src/lib/auth-payload-utils.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure auth payload sanitization, username validation, Supabase error classification, and persisted session-slice projection helpers for `useAuthStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Strip sensitive identity/provider metadata (`identities`, `phone`, `factors`, `recovery_sent_at`, raw OAuth metadata) via `sanitizePersistedAuthUser` and strip server-only `deletion_requested_at` / unknown columns via `sanitizePersistedAuthProfile` before writing to `localStorage`, enforce the explicit 15-column `WRITABLE_PROFILE_COLUMNS` allowlist (`sanitizeProfileUpdatePayload`, rejecting arrays/non-objects and dropping immutable, retired, or unknown columns), and enforce user-scoped `pendingProfileUpdates` entries (`{ userId, patch }`) via `extractPendingProfileEntry`.
  - Classify Supabase Auth HTTP `400`/`401`/`403` and `DEFINITIVE_AUTH_ERROR_CODES` strictly via `isDefinitiveAuthInvalidError` so transient offline aborts never trigger false client sign-outs.
- **Design Rationale (`@rationale`)**:
  - Keeping pure serialization and error-classification helpers free of Supabase SDK side effects allows exhaustive unit testing and clean module composition inside `useAuthStore`, `auth-profile-sync`, and `auth-credentials-actions`.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/auth-credentials-actions.ts`](../../src/lib/auth-credentials-actions.ts), [`src/lib/auth-profile-sync.ts`](../../src/lib/auth-profile-sync.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/auth-payload-utils.test.ts`](../../src/lib/auth-payload-utils.test.ts) (7 tests)

#### [`src/lib/auth-profile-sync.ts`](../../src/lib/auth-profile-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Cloud profile hydration, passive sync reconciliation, profile mutations, and write-only pre-sign-out profile queue flushing for `useAuthStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Hydrate owner profiles via `get_own_profile()` RPC first (falling back to explicit non-sensitive column projection only when RPC is unavailable), validate/normalize usernames before DB writes and route every `username` mutation through rate-limited `update_scholar_username(TEXT)` RPC via `applyProfilePatch` (omitting `username` from `.from('profiles').update(...)` except on `PGRST202`/`42883` legacy fallback), enforce explicit writable-column allowlisting via `sanitizeProfileUpdatePayload`, pre-read remote profile state before flushing pending offline `preferences` patches so stale `preferences.updatedAt` values never clobber newer cloud settings, and scope every `pendingProfileUpdates` flush strictly to `{ userId, patch }` matching `user.id`.
  - `flushPendingProfileUpdates(userId)` performs a write-only `applyProfilePatch(...)` flush without triggering a redundant `get_own_profile()` read and short-circuits immediately when `pendingProfileUpdates` has no valid entry for `userId` or when offline; username/display-name edits skip `fetchFellowshipData` when fellowship is already synced with zero circles and zero symposiums; successful public profile or visibility mutations clear `clearPublicScholarProfileCache()` and trigger non-blocking same-origin `POST /api/profiles/revalidate` (`ROUTES.API_PROFILE_REVALIDATE`, passing optional `previousUsername`); transient online write errors for preferences-only payloads (`isPreferencesOnlyPayload`, ignoring auto-stamped `updated_at`) enqueue `pendingProfileUpdates`, merge optimistically into `profile`, and call `profileSyncController.invalidateCooldown(user.id)` so reconnect/visibility syncs recover cleanly.
- **Design Rationale (`@rationale`)**:
  - Decoupling profile cloud RPC/reconciliation from `useAuthStore` shrinks store surface area while preserving injected `profileSyncController` cooldowns and dynamic circularity-safe preference reconciliation.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles` · RPCs: `public.get_own_profile()`, `public.update_scholar_username()` · API Calls: `/api/profiles/revalidate`
- **Test Contract**: [`src/lib/auth-profile-sync.test.ts`](../../src/lib/auth-profile-sync.test.ts) (8 tests)

#### [`src/lib/auth-recovery.ts`](../../src/lib/auth-recovery.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Fail-closed Supabase JWT `amr` claim verifier for password recovery (`isRecoverySessionAmrVerified`), email-verified account deletion (`isDeletionSessionAmrVerified`), and single-use recovery consumption markers (`bookarium-consumed-recovery`).
- **Behavioral Invariants (`@invariant`)**:
  - Authorize password-recovery reset flows ONLY when signed JWT `amr` claims prove a fresh (`<= RECOVERY_LINK_TTL_SECONDS = 3600`s) unconsumed `'recovery'` or post-request `'otp'` event matching `recoverySentAt`, and authorize account deletion ONLY when signed JWT `amr` claims prove a fresh (`<= DELETION_REAUTH_TTL_SECONDS = 1800`s) `'otp'` or `'magiclink'` event with a valid numeric timestamp.
  - Persist consumed `recoverySentAt` timestamps per user (`markRecoveryConsumed`) so `?recovery=true` URLs or back-button reloads cannot replay recovery privileges.
- **Design Rationale (`@rationale`)**:
  - Treating client URL routes (`/auth/confirm-deletion`, `?recovery=true`) as untrusted hints closes password-reset and unattended-browser account-deletion hijacking.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/auth-credentials-actions.ts`](../../src/lib/auth-credentials-actions.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-consumed-recovery`
- **Test Contract**: [`src/lib/auth-recovery.test.ts`](../../src/lib/auth-recovery.test.ts) (10 tests)

#### [`src/lib/book-export-runner.ts`](../../src/lib/book-export-runner.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Client-side book export orchestration resolving IndexedDB, React Query, or same-origin R2 payloads and executing plain-text, HTML, EPUB, and EPUB<->HTML cross-conversion downloads with cancellation safety.
- **Behavioral Invariants (`@invariant`)**:
  - Read cached offline text, `archiveBlob`, and cover blobs from IndexedDB (`offline-storage.ts`) ahead of same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` fetches, read/write plain-text React Query entries via canonical 4-tuple `buildBookContentQueryKey` while rejecting corrupted binary text via `isCorruptedBinaryBookText`, evaluate `evaluateLocalBookCopyright` across author and translator lifespans ahead of exporting local or streamed volumes, validate cover JPEG/PNG magic-byte signatures and size (`MAX_EXPORT_COVER_BYTES`, `COVER_FETCH_TIMEOUT_MS`), abort cleanly via `isAborted()` before triggering Blob downloads, and defer `URL.revokeObjectURL` after `link.click()`.
- **Design Rationale (`@rationale`)**:
  - Decoupling pure export resolution and Blob dispatch from `DownloadDrawer.tsx` removes 350+ lines of imperative I/O from the React modal while keeping it directly unit-testable without store or UI framework coupling.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx), [`src/lib/notebook-export.ts`](../../src/lib/notebook-export.ts))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/lib/book-export-runner.test.ts`](../../src/lib/book-export-runner.test.ts) (8 tests)

#### [`src/lib/book-metadata.ts`](../../src/lib/book-metadata.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Canonical bibliographic identity normalization, placeholder guard predicates (`isPlaceholderAuthor`, `isPlaceholderTitle`), canonical SERP title/excerpt formatters (`formatReaderDocumentTitle`, `truncateTextAtWordBoundary`, `resolveBookOpeningSnippet`), multi-pool book & author-lifespan resolution utilities, and local copyright evaluation (`evaluateLocalBookCopyright`), plus UI lifespan formatting (`formatAuthorLifespan`), hero-to-catalog normalization (`resolveFeaturedBookPayload`), and shared `book-content` cache helpers (`buildBookContentQueryKey`, `isCorruptedBinaryBookText`).
- **Behavioral Invariants (`@invariant`)**:
  - Identify generic fallback strings (`"Anonymous"`, `"Unknown Author"`, `"Classic Literature"`, `"Classic Masterwork"`, `"Volume #N"`, `"Gutenberg Volume #N"`) consistently so storage, sync, and ledger layers never overwrite authentic author metadata or titles with placeholders.
  - Resolve authentic title/author identity in priority order `FEATURED_HERO_BOOKS` / `currentBook` -> `booksData` -> `localBook` -> `extractedMeta` while cleaning raw Project Gutenberg title preambles (`cleanBookTitle`), preserve `' — Read Free Online | <siteName>'` within `MAX_READER_TITLE_LENGTH` inside `formatReaderDocumentTitle`, prioritize verified lifespan-bearing or non-placeholder records cleanly in `findBestBookInPools`, `deduplicateRichestBooksById`, and `resolveBestAuthorListFromPools`, build canonical jurisdiction-partitioned 4-tuple React Query keys via `buildBookContentQueryKey` alongside binary corruption detection via `isCorruptedBinaryBookText`, and enforce fail-closed local jurisdiction evaluation (`evaluateLocalBookCopyright`) across both authors and translators ahead of local text/archive playback or client export.
- **Design Rationale (`@rationale`)**:
  - Consistent placeholder detection, SERP title-budget preservation, and shared local copyright verification across Reader, rich archives, Bookshelf, Exports, Cloud Sync, and IndexedDB prevent metadata loss, title truncation, and jurisdiction-bypass regressions without layer violations.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-070](../decisions/adr-066-079.md), [ADR-074](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md)
- **AST Blast Radius**: 36 runtime, 0 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(public)/authors/[slug]/page.tsx`](<../../src/app/(public)/authors/[slug]/page.tsx>), [`src/app/(public)/authors/page.tsx`](<../../src/app/(public)/authors/page.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/book-metadata.test.ts`](../../src/lib/book-metadata.test.ts) (27 tests)

#### [`src/lib/book-sorting.ts`](../../src/lib/book-sorting.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared virtual-shelf identifiers (`FAVORITES_SHELF_ID`, `DOWNLOADED_SHELF_ID`), unified Bookshelf sorting/filtering utilities (`BOOKSHELF_BASE_SORT_OPTIONS`), virtual/custom shelf view resolution (`resolveBookshelfViewState`), and downloaded offline blob overlay merging.
- **Behavioral Invariants (`@invariant`)**:
  - Expose unified `BOOKSHELF_BASE_SORT_OPTIONS` (`Date Added`, `Title`, `Author`, `Progress`, `Popularity`, `Downloaded`) across all shelves (`General`, `Favorites`, `Downloaded`, custom shelves), and fall back to Date Added order when `readingProgress` entries tie or are unread (`0%`).
  - Overlay locally cached IndexedDB `blob:` cover URLs onto `formats['image/jpeg']` via `mergeDownloadedShelfBooks`, preserving `savedBooks` order first (filtered by `isBookOffline`) followed by any additional offline volumes.
- **Design Rationale (`@rationale`)**:
  - Consolidating `Favorites` into an always-visible virtual shelf (`FAVORITES_SHELF_ID`) and housing virtual-shelf IDs in Layer 3 keeps sorting consistent across Shelf/Card modes while preventing Layer 3/4 stores and hooks from importing Layer 5 components.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/components/presentation/BookshelfRack.tsx`](../../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx), [`src/components/presentation/bookshelf/BookshelfShelfControls.tsx`](../../src/components/presentation/bookshelf/BookshelfShelfControls.tsx), [`src/hooks/useCatalogFilters.ts`](../../src/hooks/useCatalogFilters.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/book-sorting.test.ts`](../../src/lib/book-sorting.test.ts) (18 tests)

#### [`src/lib/book-tags.ts`](../../src/lib/book-tags.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Library of Congress Subject Heading and Gutenberg bookshelf semantic normalizer (`resolveBookTags`).
- **Behavioral Invariants (`@invariant`)**:
  - Prioritize curated bookshelves ahead of raw subjects, filter administrative `NOISE_PATTERNS`, normalize card badges via canonical mappings with `'Classics'` fallback, and cap card badge slots (`1` mobile / `2` desktop) without truncation while exposing deduplicated `allTags` and overflow counts.
- **Design Rationale (`@rationale`)**:
  - Raw bibliographic headings contain long library subdivisions and noise tokens that overflow compact catalog cards unless mapped deterministically into concise genre pills.
- **Governing Decisions (`@adr`)**: [ADR-053](../decisions/adr-036-065.md)
- **AST Blast Radius**: 7 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/components/presentation/BookCardTopicPills.tsx`](../../src/components/presentation/BookCardTopicPills.tsx), [`src/components/presentation/DiscoveryHubView.tsx`](../../src/components/presentation/DiscoveryHubView.tsx), [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/book-tags.test.ts`](../../src/lib/book-tags.test.ts) (8 tests)

#### [`src/lib/bookshelf-cloud-sync.ts`](../../src/lib/bookshelf-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Supabase bi-directional synchronization facade for `bookshelves`, `bookshelf_items`, `user_favorites`, and `user_book_curation`.
- **Behavioral Invariants (`@invariant`)**:
  - Coalesce outbox flushes via `bookshelf-outbox` (`executeFlushOutbox`), select explicit slim column projections per user table (no `select('*')`), guard reads/writes behind `verifyActiveCloudSession`, reconcile initial guest shelf uploads in `BOOKSHELF_WRITE_CHUNK_SIZE` (`500`) chunks (`upsertBookshelfItemsAndReconcile`), gate `lastBookshelfSyncAt`, `lastFavoritesSyncAt`, `lastCurationSyncAt`, and `bookshelfSyncController.markSynced()` strictly on zero-error uploads, and honor caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) unless dirty outboxes exist.
  - Hydrate missing or placeholder-titled (`isPlaceholderTitle`) cold-device book metadata from `public.books` in one batched primary-key query (`fetchCatalogBooksByIds`) while preserving authentic local `CatalogBook` titles, lifespans, and subjects non-regressively on warm syncs (`mergeCloudBookWithLocal`, `sanitizeCatalogBookCover`), delete tombstoned shelf items via composite `(bookshelf_id, book_id)` keys using timestamp-aware LWW comparison (`shouldTombstoneDeleteRemoteRow`) so newer remote re-saves win and confirmed tombstones prune cleanly, pre-fetch `user_book_curation` before `flushOutbox` when timestamped `UPSERT_CURATION` actions exist so stale offline edits never clobber newer remote rows, and prevent cleared-curation resurrection using `lastCurationSyncAt` (`lastCurationSyncAt ?? lastBookshelfSyncAt`).
- **Design Rationale (`@rationale`)**:
  - Single-commit atomic state reconciliation, batched `public.books` hydration, shared tombstone collection merging, and modular outbox/CRUD submodules keep multi-device shelf sync maintainable without breaking public facade imports.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useBookshelfStore.ts`](../../src/stores/useBookshelfStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_book_curation`, `public.user_favorites`
- **Test Contract**: [`src/lib/bookshelf-cloud-sync.test.ts`](../../src/lib/bookshelf-cloud-sync.test.ts) (25 tests)

#### [`src/lib/bookshelf-outbox.ts`](../../src/lib/bookshelf-outbox.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Offline bookshelf outbox queue types, legacy payload sanitization, PostgREST action dispatchers, and per-user sync controllers.
- **Behavioral Invariants (`@invariant`)**:
  - Sanitize every persisted outbox action payload through an explicit per-action column allowlist via `sanitizeBookshelfOutboxAction` before PostgREST `.upsert()`, project explicit allowlisted columns in `OUTBOX_DISPATCHERS.UPSERT_CURATION`, flush mutations coalesced per `userId` via `outboxFlushController` and `flushTypedOutbox` (scoping `DELETE_BOOK` by optional `user_id` when present while preserving legacy queued items), and invalidate passive mount cooldowns on local writes (`invalidateBookshelfSyncCooldown`, `markBookshelfOutboxDirty`).
- **Design Rationale (`@rationale`)**:
  - Isolating the relational outbox mechanics from multi-table cloud reconciliation keeps returning offline PWAs compatible with slim normalized schemas without bloating `bookshelf-cloud-sync.ts`.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/lib/bookshelf-cloud-sync.ts`](../../src/lib/bookshelf-cloud-sync.ts), [`src/lib/bookshelf-shelf-crud.ts`](../../src/lib/bookshelf-shelf-crud.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_book_curation`, `public.user_favorites`
- **Test Contract**: [`src/lib/bookshelf-outbox.test.ts`](../../src/lib/bookshelf-outbox.test.ts) (4 tests)

#### [`src/lib/bookshelf-shelf-crud.ts`](../../src/lib/bookshelf-shelf-crud.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Cloud custom-shelf CRUD executors, shelf-to-shelf moves, guest library migration, and unified `user_book_curation` upsert/delete synchronization.
- **Behavioral Invariants (`@invariant`)**:
  - Protect reserved default shelf names (`"general"` case-insensitive), fall back to `UPDATE_SHELF`/`MOVE_BOOK` outbox queueing when offline or on upload failure/0-row update misses (`executeMoveBookToShelf`), paginate `defaultShelf` and custom shelf `book_id` reads (`fetchPaginatedUserRows`, duck-typed `book_id ASC`) and chunk overlapping `.in('book_id', ...)` deletes and guest migration upserts in `500`-row batches (`SHELF_CRUD_CHUNK_SIZE`) before reassigning items and checking `{ error }` ahead of `ON DELETE CASCADE` shelf deletion (`executeDeleteCloudBookshelf`), gate `lastFavoritesSyncAt` on successful guest migration upserts (`executeMigrateLocalBooksToCloud`), and delete/upsert `user_book_curation` uniformly when rating/status mutate.
- **Design Rationale (`@rationale`)**:
  - Separating shelf CRUD and curation RPC/outbox dispatchers from multi-table full sync keeps `useBookshelfStore.ts` and `bookshelf-cloud-sync.ts` focused and free of duplicate curation persistence branches.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/bookshelf-cloud-sync.ts`](../../src/lib/bookshelf-cloud-sync.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.bookshelves`, `public.user_book_curation`, `public.user_favorites`
- **Test Contract**: [`src/lib/bookshelf-shelf-crud.test.ts`](../../src/lib/bookshelf-shelf-crud.test.ts) (9 tests)

#### [`src/lib/bounded-lru.ts`](../../src/lib/bounded-lru.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared bounded FIFO-LRU cache (`BoundedLruCache`), bounded Set eviction (`addBoundedSetEntry`), in-flight promise coalescers (`coalesceInFlight`, `coalesceInFlightWithLeader`), and typed `globalThis.__bookariumMetadataCache` accessor (`getSharedBookMetadataCache`).
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict `maxEntries` eviction on every `set()`, promote live hits to MRU tail on `get()`, evict expired entries deterministically via `isExpired`, anchor shared Maps/Sets directly as plain `Map`/`Set` instances on `globalThis` when `globalKey` is provided, and remove coalesced promises inside `.finally()` only when the stored promise still matches identity (`map.get(key) === promise`).
- **Design Rationale (`@rationale`)**:
  - Consolidating 10 hand-rolled FIFO-LRU caches and ad-hoc in-flight coalescers into one zero-dependency module eliminates subtle eviction/identity-guard drift and removes untyped dual-interface `globalThis.__bookariumMetadataCache` coupling between catalog and content routes.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 21 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts), [`src/app/api/books/content/cover-asset.ts`](../../src/app/api/books/content/cover-asset.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/bounded-lru.test.ts`](../../src/lib/bounded-lru.test.ts) (5 tests)

#### [`src/lib/catalog/book-hydrator.ts`](../../src/lib/catalog/book-hydrator.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client & server primary-key and Edge-CDN-first batch catalog book metadata hydrators (`fetchCatalogBooksByIds`, `fetchCatalogBooksByIdsEdgeFirst`) with shared server metadata cache warming.
- **Behavioral Invariants (`@invariant`)**:
  - Deduplicate positive integer book IDs, check caller `localBookMap` and bounded `500`-entry / `10m` `clientBookHydrationCache` ahead of Edge CDN `/api/books?ids=...&include_restricted_metadata=true` fetches (`100`-ID canonical ascending chunks), fall back cleanly to batched `.in('id', chunk)` Supabase primary-key reads (`warmBookMetadataCache`) and bundled `FEATURED_HERO_BOOKS`, and expose `clearClientCatalogHydrationCache()` for deterministic test isolation.
- **Design Rationale (`@rationale`)**:
  - Separating primary-key/Edge hydration from `SupabaseCatalogProvider` lets client stores (`useBookshelfStore`, `useReaderStore`, `bookshelf-cloud-sync`) hydrate lean metadata rows without pulling server-side catalog search classes or quote fixtures into client bundles.
- **Governing Decisions (`@adr`)**: [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/hooks/usePublicScholarProfile.ts`](../../src/hooks/usePublicScholarProfile.ts), [`src/lib/bookshelf-cloud-sync.ts`](../../src/lib/bookshelf-cloud-sync.ts), [`src/lib/catalog/supabase-provider.ts`](../../src/lib/catalog/supabase-provider.ts), [`src/lib/reader-cloud-sync.ts`](../../src/lib/reader-cloud-sync.ts), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books`
- **Test Contract**: [`src/lib/catalog/book-hydrator.test.ts`](../../src/lib/catalog/book-hydrator.test.ts) (2 tests)

#### [`src/lib/catalog/catalog-mappers.ts`](../../src/lib/catalog/catalog-mappers.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server catalog projection constants, `CatalogMetadataRow` slim-row contract, `parseAuthorJsonArray` runtime narrowing guard, `QUOTE_POOL_ID_SCAN_SPECS` & `mapQuotePoolRowsToCatalogBooks` quote-pool helpers, R2 MIME filter predicates, statement-timeout detection, bibliographic sentinel filtering, and deterministic Quote Pool windowing & sorting helpers.
- **Behavioral Invariants (`@invariant`)**:
  - Never execute network/Supabase queries inside `catalog-mappers.ts`; always synthesize deterministic R2 `formats` and `'Text'` `media_type` via `buildR2BookFormats(row.id, row.content_format ?? 'txt')`, strip 1-item bibliographic sentinel records cleanly, and enforce deterministic `(download_count DESC, id ASC)` tie-breaking in JS.
- **Design Rationale (`@rationale`)**:
  - Isolating pure catalog mappers and column constants from `SupabaseCatalogProvider` prevents client hooks (`useBooks`) and stores from bundling server provider singletons or heavyweight static quote fixtures.
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/hooks/queries/useBooks.ts`](../../src/hooks/queries/useBooks.ts), [`src/lib/catalog/book-hydrator.ts`](../../src/lib/catalog/book-hydrator.ts), [`src/lib/catalog/curated-fallback.ts`](../../src/lib/catalog/curated-fallback.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/catalog/catalog-mappers.test.ts`](../../src/lib/catalog/catalog-mappers.test.ts) (6 tests)

#### [`src/lib/catalog/curated-fallback.ts`](../../src/lib/catalog/curated-fallback.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Keyless Mode 0/offline catalog search fallback (`searchCuratedCatalogFallback`) backed by bundled `FEATURED_HERO_BOOKS` fixtures.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `isBookPublicDomainInJurisdiction` filtering before applying `ids`, `search` (`length >= 2`, matched via diacritic/ligature/transliteration-aware `matchesSmartSearch` + `getBookSearchHaystack` covering `translators`), `topic`, `languages`, author era, MIME, or quote-pool predicates unless `includeRestrictedMetadata` is explicitly enabled, never performing network or Supabase I/O.
- **Design Rationale (`@rationale`)**:
  - Keeps fresh developer sandboxes, CI smoke tests, and unconfigured previews functional and legally compliant in every Berne/US jurisdiction without upstream DB credentials.
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-040](../decisions/adr-036-065.md), [ADR-084](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/books/route.ts`](../../src/app/api/books/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/catalog/curated-fallback.test.ts`](../../src/lib/catalog/curated-fallback.test.ts) (3 tests)

#### [`src/lib/catalog/query-parser.ts`](../../src/lib/catalog/query-parser.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authoritative input parser and sanitizer (`parseCatalogQuery`) normalizing `/api/books` search parameters and resolving active client copyright jurisdiction.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict upper bounds (`MAX_CATALOG_PAGE`, `MAX_SEARCH_LENGTH`, `MAX_TOPIC_LENGTH`, `MAX_BOOKSHELF_LENGTH`, `MAX_IDS_BATCH`, `MAX_LANGUAGES`, `MAX_MIME_TYPE_LENGTH`, `MIN_ERA_YEAR`..`MAX_ERA_YEAR`, and `DEFAULT_QUOTE_POOL_LIMIT` when `pool === 'quotes'`), export `validateCatalogQueryParams` to fail-fast malformed `copyright`/`sort`/`pool`/boolean params with HTTP `400`, gate both `includeRestrictedMetadata` and `includeQuotes` strictly on `Boolean(ids)`, validate regex patterns for ISO languages/IDs/MIME types, promote pure `#ID` `?search=` tokens via `parseBookIdSearchQuery` into bounded `ids`, and delegate jurisdiction resolution exclusively to `resolveClientCountry`.
- **Design Rationale (`@rationale`)**:
  - Bounding page offsets, ID batch counts, string lengths, and quote pool limits upfront shields the 78k-row PostgreSQL database and Vercel Edge cache keys from unconstrained offset scans and cache-busting payloads, while `#ID` promotion routes exact volume lookups to `books_pkey`.
- **Governing Decisions (`@adr`)**: [ADR-008](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/api/books/route.ts`](../../src/app/api/books/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/catalog/query-parser.test.ts`](../../src/lib/catalog/query-parser.test.ts) (14 tests)

#### [`src/lib/catalog/seo-hub-data.ts`](../../src/lib/catalog/seo-hub-data.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-only SEO discovery data gateway (`fetchSsrHomeCatalogData`, `fetchGenreHubBooks`, `fetchLanguageHubBooks`, `fetchCatalogTaxonomiesByKind`, `resolveCollectionTaxonomyBySlug`, `fetchCollectionHubBooks`, `fetchAuthorHubBooks`, `fetchEraHubBooks`, `fetchPopularBooks`, `fetchRelatedBooksForReader`) backed by 24h cross-isolate Next.js Data Caching (`createOptionalDataCache`) and 78k-row `public.books` / `public.catalog_taxonomies` B-Tree / GIN indexes.
- **Behavioral Invariants (`@invariant`)**:
  - Strictly filter every PostgreSQL catalog query with `.eq('copyright', false).neq('content_format', 'none')` plus indexed `max_author_death_year <= cutoffYear` when `jurisdictionRule !== 'US_PUBLIC_DOMAIN'`, align queries with `idx_books_readable_id` (home `id DESC`), `idx_books_search_vector` (genre `websearch` OR tokens & author `plain` search + `download_count DESC`), `idx_books_bookshelves` (collection hubs routed via GIN-first `public.query_books_by_facet`), `idx_books_languages` (non-English language hubs routed via GIN-first `public.query_books_by_facet` with transparent `PGRST202` fallback), `idx_books_author_birth_year`/`death_year` (eras), `idx_books_readable_download_count` (popular & English hub), and `idx_catalog_taxonomies_kind_count` without ever chaining `.order('id')` in SQL, request `{ count: 'estimated' }` inside `fetchSsrHomeCatalogData` (`bookarium-ssr-home-catalog-v4`) and derive `next` from `rawRows.length >= SSR_HUB_BOOK_LIMIT` so Page 1 matches `/api/books` total counts, enforce `1 <= page <= MAX_HUB_PAGE` and allowlisted hubs ahead of cache/DB I/O, key 24h caches strictly by bounded `jurisdictionRule` buckets (`4` max), coalesce and memoize `fetchCatalogTaxonomiesByKind` inside `catalogTaxonomiesLruCache` (`__bookariumSsrTaxonomiesCache`, 24h TTL, non-empty results only, `clearSsrTaxonomyCache`), re-throw transient timeout/`57014` errors strictly during Next.js static export (`NEXT_IS_EXPORT_WORKER === 'true'` with Supabase configured) so `staticGenerationRetryCount: 2` retries cleanly, re-verify results via `isBookPublicDomainInJurisdiction`, and degrade gracefully to curated/null fallbacks at runtime whenever Supabase is unconfigured or unavailable.
- **Design Rationale (`@rationale`)**:
  - Bounding SSR queries to 24-row, index-aligned slices and pre-aggregated taxonomy counts under 24h `unstable_cache` enables crawlable SSR HTML across `/`, `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, and `/read/[id]` without exceeding Supabase Free Tier egress or PostgreSQL planner limits.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: 16 runtime, 0 type-only ([`src/app/(app)/compendium/page.tsx`](<../../src/app/(app)/compendium/page.tsx>), [`src/app/(app)/page.tsx`](<../../src/app/(app)/page.tsx>), [`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), …)
- **Cross-Boundary Coupling**: DB Tables: `public.books`, `public.catalog_taxonomies` · RPCs: `public.query_books_by_facet()` · Storage/Cookies: `bookarium-geo-country`
- **Test Contract**: [`src/lib/catalog/seo-hub-data.test.ts`](../../src/lib/catalog/seo-hub-data.test.ts) (8 tests)

#### [`src/lib/catalog/supabase-provider.ts`](../../src/lib/catalog/supabase-provider.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authoritative Supabase PostgreSQL catalog facade delegating pure mappers (`catalog-mappers.ts`), batched PK/Edge hydrators (`book-hydrator.ts`), query builders (`supabase-query-builder.ts`), and the FRBR translation cluster index (`translation-cluster-index.ts`) alongside bounded `BoundedLruCache` L4 caches (`__bookariumCatalogQueryCache`, `__bookariumTranslationCache`) and `coalesceInFlightWithLeader` cold-miss coalescing.
- **Behavioral Invariants (`@invariant`)**:
  - Never chain `.order('id', { ascending: true })` onto `.order('download_count', { ascending: false })` in SQL across the 78k-row `public.books` table; perform deterministic `id ASC` tie-breaking in memory in JS via `catalog-mappers.ts`.
  - Never combine `.neq('quotes', '[]')` with `ORDER BY download_count DESC` without a Primary Key `.in('id', chunk)` bound (`books_pkey`); cap quote pool transfers at `DEFAULT_QUOTE_POOL_LIMIT` (`48`) using `quote0:quotes->0, quote1:quotes->1`, preserve `content_format` in `fetchQuoteEnrichedPool` (`buildR2BookFormats`), strip 1-item bibliographic sentinel rows, short-circuit unsupported `?mime_type=` requests (`isSupportedR2MimeTypeFilter`) before touching PostgreSQL, share `fetchQuoteEnrichedPool` across countries while normalizing `searchBooks` (including deduplicated ascending-sorted `ids`) and `getBookTranslations` L4 `BoundedLruCache` keys by `jurisdictionRule` (re-exporting `resolveBookTranslationClusterEditions`, `clearBookTranslationIndexCache`, and `MAX_IN_MEMORY_TRANSLATION_ROWS` from `translation-cluster-index.ts`), and coalesce concurrent cold misses via `coalesceInFlightWithLeader` / `coalesceInFlight` (`bounded-lru.ts`).
  - Use `{ count: 'planned' }` inside `buildCatalogSearchQuery` (`supabase-query-builder.ts`) on multi-predicate filtered initial queries (`search`/`topic`/`bookshelf`/`languages`/`era`), run a single GIN prefix-rescue query (`usePrefixFallback: true`) only when `from === 0` returns zero search rows, route pure bookshelf and non-English language facet probes through `public.query_books_by_facet(...)` (transparently falling back on `PGRST202`), omit count options during `backfillQuery` chunks, fail fast with `HTTP 504` without retrying SQLSTATE `57014` (`isStatementTimeoutError`), short-circuit deep pagination past `MAX_CATALOG_OFFSET` (`48_000`), and enforce `limit + 1` dynamic backfill under non-US copyright filters while re-exporting all submodules for zero-break facade compatibility.
- **Design Rationale (`@rationale`)**:
  - Keeping SQL query builders, mappers, hydrators, and the translation cluster index modular behind a full facade decouples client callers from server singletons while preserving 78k-row B-Tree index bounds, low Supabase catalog egress, and thundering-herd protection.
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 1 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/route.ts`](../../src/app/api/books/route.ts), [`src/app/api/books/translations/route.ts`](../../src/app/api/books/translations/route.ts), [`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.books` · RPCs: `public.query_books_by_facet()`
- **Test Contract**: [`src/lib/catalog/supabase-provider.test.ts`](../../src/lib/catalog/supabase-provider.test.ts) (53 tests)

#### [`src/lib/catalog/supabase-query-builder.ts`](../../src/lib/catalog/supabase-query-builder.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Server-side PostgREST query builder (`buildCatalogSearchQuery`, `buildCatalogSearchTsQuery`), GIN-first facet RPC parameter builder (`buildCatalogFacetRpcParams`), and multi-jurisdictional runtime batch filter (`filterCatalogBatch`) for `SupabaseCatalogProvider`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `.eq('copyright', false)`, exclude `content_format = 'none'` on public catalog queries (`!options.ids && !options.includeRestrictedMetadata`), fold diacritics/ligatures (`foldSearchDiacritics`), expand classical author transliterations (`expandSearchTokenVariants`) and opt-in prefix rescue (`prefixFallback`) via `buildCatalogSearchTsQuery` while preserving `websearch` for quoted/negated/`or` queries, expand multi-term `topic` filters via `expandTopicTokens` with separate `.textSearch('search_vector', ...)` chaining for `search` + `topic`, filter `options.bookshelf` via `overlaps('bookshelves', ...)` on `idx_books_bookshelves`, route pure bookshelf and non-English language facet queries through `buildCatalogFacetRpcParams` (`public.query_books_by_facet`), push down `options.mimeType` to `content_format` (`'txt'`, `'epub'`, `'html_zip'`), select `CATALOG_WITH_QUOTES_COLUMNS` only when `options.hasQuotes || options.includeQuotes` (keeping `.neq('quotes', '[]')` and batch quote filtering strictly on `options.hasQuotes`), apply `{ count: hasSelectiveFilters ? 'planned' : 'estimated' }` on initial queries while omitting count during backfill (`queryConfig.includeCount === false`), apply indexed `max_author_death_year` SQL cutoffs via `getJurisdictionTermYears` for non-US rules, and never chain `.order('id')` onto `.order('download_count')`.
- **Design Rationale (`@rationale`)**:
  - Extracting query assembly and batch verification isolates PostgREST planner and index contracts from caching/coalescing state inside `SupabaseCatalogProvider`.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/lib/catalog/supabase-provider.ts`](../../src/lib/catalog/supabase-provider.ts), [`src/lib/catalog/seo-hub-data.ts`](../../src/lib/catalog/seo-hub-data.ts) *(type)*)
- **Cross-Boundary Coupling**: DB Tables: `public.books`
- **Test Contract**: [`src/lib/catalog/supabase-query-builder.test.ts`](../../src/lib/catalog/supabase-query-builder.test.ts) (7 tests)

#### [`src/lib/catalog/translation-cluster-index.ts`](../../src/lib/catalog/translation-cluster-index.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Server/client FRBR translation cluster index backed by a 24h `createOptionalDataCache` (`bookarium-translation-index-v2`, `tags: ['translations']`) using compact 4-tuples (`tuples`) and a `5m` isolate-level `__bookariumTranslationIndexCache` capped at `MAX_IN_MEMORY_TRANSLATION_ROWS` (`50_000`) and `MAX_IN_MEMORY_TRANSLATION_BYTES` (`1_800_000` UTF-8 bytes under Next.js's `2 MB` Data Cache cliff), with deterministic `work_id, book_id` paging, estimated-count overflow pre-check, automatic 2-step indexed Supabase fallback (`eq('book_id')` -> `in('work_id')`), and abort/timeout guards (`TRANSLATIONS_QUERY_TIMEOUT_MS`, `applyOptionalAbortTimeout`, `isAbortOrTimeoutFailure`).
- **Behavioral Invariants (`@invariant`)**:
  - Deduplicate multi-`work_id` cluster editions with `is_original` OR-merge; serialize cached index payloads as compact 4-tuples (`[workId, bookId, language, isOriginalBit]`, keeping legacy `rows` hydration backwards-compatible); enforce deterministic `.order('work_id').order('book_id')` paging, `MAX_IN_MEMORY_TRANSLATION_BYTES` serialized JSON byte guarding, and `TRANSLATIONS_QUERY_TIMEOUT_MS` `AbortSignal.timeout` on every query; fall back transparently to 2-step indexed lookups on index overflow, injected test clients, or mocks lacking `.range()`; coalesce concurrent cold index builds via `coalesceInFlight`; and propagate errors as `CatalogProviderError` `503`/`504` so callers never cache empty `[]` on outage.
- **Design Rationale (`@rationale`)**:
  - Isolating the FRBR translation cluster cache and timeout primitives from `supabase-provider.ts` cuts module coupling while preserving exact 24h cache reuse, zero circular imports, and fail-closed outage semantics.
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/catalog/supabase-provider.ts`](../../src/lib/catalog/supabase-provider.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.book_translations`
- **Test Contract**: [`src/lib/catalog/translation-cluster-index.test.ts`](../../src/lib/catalog/translation-cluster-index.test.ts) (9 tests)

#### [`src/lib/challenges-engine.ts`](../../src/lib/challenges-engine.ts)

- **Intended Scope (`@scope`)**: Pure deterministic evaluator (`doesBookMatchChallenge`, `evaluateSeasonalChallenges`) scoring user progress across the 4 zero-UGC seasonal reading anthologies.
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate strictly against in-memory `savedBooks`, `bookStatuses`, and `readingProgress` with zero network I/O, deduplicating completed and in-progress book IDs per challenge and ignoring books outside curated picks, `matchKeywords`, or `matchEras`.
- **Design Rationale (`@rationale`)**:
  - Sharing one pure evaluator between `SeasonalChallengesCard` and `buildAccoladeContext` keeps seasonal anthology progress and `'seasonal-anthologist'` accolade unlocks identical offline and across devices.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-097](../decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/account/SeasonalChallengesCard.tsx`](../../src/components/account/SeasonalChallengesCard.tsx), [`src/lib/accolades-engine.ts`](../../src/lib/accolades-engine.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/challenges-engine.test.ts`](../../src/lib/challenges-engine.test.ts) (3 tests)

#### [`src/lib/client-error-reporter.ts`](../../src/lib/client-error-reporter.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client-safe, zero-dependency crash reporter (`reportClientError`, `installGlobalClientErrorHandlers`) and shared chunk-load recovery helpers (`CHUNK_RELOAD_STORAGE_KEY`, `isChunkLoadError`, `attemptOneTimeChunkReload`) posting sanitized diagnostics strictly to same-origin `POST /api/client-errors`.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce hard client quota ceilings (`<= 3` beacons per browser session via `sessionStorage` + in-memory fallback, fingerprint deduplication, `100%` sampling on fatal `'boundary'`/`'chunk_load'` vs `10%` sampling on minor `'window_error'`/`'unhandled_rejection'`); suppress reporting when offline, on `navigator.webdriver`, or on `/auth` and `/auth/*` routes; ignore cross-origin script errors in `window.onerror` to block browser-extension noise; strip URL query strings/hashes and transmit zero cookies, user IDs, or reading content.
- **Design Rationale (`@rationale`)**:
  - Providing a tiny, same-origin first-party crash beacon surfaces real-browser Error Boundary, chunk-load skew, and runtime JS faults without widening CSP `connect-src`, adding third-party processors to `/privacy`, or shipping heavy telemetry SDKs.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-092](../decisions/adr-085-092.md), [ADR-094](../decisions/adr-093-110.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/app/(app)/error.tsx`](<../../src/app/(app)/error.tsx>), [`src/app/(public)/error.tsx`](<../../src/app/(public)/error.tsx>), [`src/app/global-error.tsx`](../../src/app/global-error.tsx), [`src/app/providers.tsx`](../../src/app/providers.tsx), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-chunk-reload-path`, `bookarium-client-error-count`
- **Test Contract**: [`src/lib/client-error-reporter.test.ts`](../../src/lib/client-error-reporter.test.ts) (4 tests)

#### [`src/lib/compendium-author-stats.ts`](../../src/lib/compendium-author-stats.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server author statistics aggregation engine (`buildAuthorStatsSnapshot`, `PASSPORT_REPRESENTATIVES`) and `AuthorStats*` snapshot contracts for `/compendium` author dossiers, synthesizing popularity bars, ranked subject/bookshelf lists, language/format proportion slices, authorship splits, 4-statute clearance meters, and lifespan Gantt timelines purely in memory.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, component, hook, network, or `compendium-utils.ts` imports; delegate shared rollup primitives to `src/lib/compendium-stats-helpers.ts`; prefer weekly pre-aggregated `AuthorFullStats` when `version === 1 && totalVolumes > 0` (including uncapped `distinctLanguages` when present) and fall back seamlessly to already-loaded `worksByAuthor` (`limit: 48`) with explicit `isSampled` flagging; evaluate all four statutory regimes via `PASSPORT_REPRESENTATIVES` and `isBookPublicDomainInJurisdiction`; and clamp cleared/restricted percentages deterministically within `[0, 100]`.
- **Design Rationale (`@rationale`)**:
  - Extracting author statistics rollup and delegating shared math to `compendium-stats-helpers.ts` keeps `compendium-utils.ts` lean with strictly unidirectional imports (`compendium-utils.ts -> compendium-author-stats.ts -> compendium-stats-helpers.ts`).
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/compendium-utils.ts`](../../src/lib/compendium-utils.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/compendium-author-stats.test.ts`](../../src/lib/compendium-author-stats.test.ts) (3 tests)

#### [`src/lib/compendium-collection-stats.ts`](../../src/lib/compendium-collection-stats.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server collection statistics aggregation engine (`buildCollectionStatsSnapshot`) and snapshot contracts for `/compendium?collection=<slug>` inline Reading Lists and Archive Categories, synthesizing popularity bars, linked top-author rankings, subject distributions, chronological era spreads, format/language donuts, and 4-statute clearance meters purely in memory.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, component, hook, network, or `compendium-utils.ts` imports; prefer weekly pre-aggregated `CollectionFullStats` when `version === 1 && totalVolumes > 0` and fall back gracefully to loaded `books` (`limit: 48`) with explicit `isSampled` flagging; link verified `topAuthors` against `allAuthors` using `normalizeAuthorSlug` so clicking verified contributors navigates in-SPA; and delegate shared rollup math to `src/lib/compendium-stats-helpers.ts`.
- **Design Rationale (`@rationale`)**:
  - Mirroring `compendium-author-stats.ts` as a focused leaf module enables zero-schema Reading List & Category analytics with clean unidirectional dependencies and targeted unit testing.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumCollectionStats.tsx`](../../src/components/compendium/CompendiumCollectionStats.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/compendium-collection-stats.test.ts`](../../src/lib/compendium-collection-stats.test.ts) (3 tests)

#### [`src/lib/compendium-corpus-stats.ts`](../../src/lib/compendium-corpus-stats.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server macro archive observatory rollup engine (`buildCorpusStatsSnapshot`) and snapshot contracts for `/compendium?tab=observatory`, combining weekly full-corpus `CorpusFullStats` (`kind = 'corpus', slug = 'global'`) with an instant in-memory directory-index fallback synthesized from `CatalogTaxonomiesResponse`.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, component, hook, network, or `compendium-utils.ts` imports; prefer weekly pre-aggregated `CorpusFullStats` when `version === 1 && totalVolumes > 0` and fall back deterministically to `taxonomies` (`sourceMode: 'directory_fallback'`) without fabricating zero clearances; link verified `topAuthors` against `allAuthors` using `normalizeAuthorSlug`; order centuries chronologically via `buildEraBars`; and delegate shared rollup math to `src/lib/compendium-stats-helpers.ts`.
- **Design Rationale (`@rationale`)**:
  - Keeping macro archive statistics pure and leaf-scoped isolates `/compendium`'s Archive Observatory from runtime `GROUP BY` scans and lets offline or pre-sync visitors explore instant catalog insights.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumArchiveObservatory.tsx`](../../src/components/compendium/CompendiumArchiveObservatory.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/compendium-corpus-stats.test.ts`](../../src/lib/compendium-corpus-stats.test.ts) (2 tests)

#### [`src/lib/compendium-stats-helpers.ts`](../../src/lib/compendium-stats-helpers.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure leaf statistical helper primitives shared by `/compendium` author and collection analytics engines (`PASSPORT_REPRESENTATIVES`, `FORMAT_DISPLAY_NAMES`, `getLanguageDisplayLabel`, `buildLanguageSlices`, `buildFormatSlices`, `buildRankedBars`, `buildPopularityBars`, `buildClearanceMeter`, `buildClearanceMetersFromFullStats`, `buildClearanceMetersFromBooks`, `resolveCollectionEraLabel`, `buildEraBars`).
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, component, hook, network, or sibling compendium-utils imports; evaluate copyright regimes exclusively via `PASSPORT_REPRESENTATIVES` and `isBookPublicDomainInJurisdiction`; clamp cleared/restricted percentages deterministically within `[0, 100]`; cap language donuts at 5 named entries plus an `Other (N)` rollup while returning the uncapped `distinctCount`; and order era bars chronologically from `antiquity` through `c20`.
- **Design Rationale (`@rationale`)**:
  - Centralizing shared rollup math and statutory representative constants eliminates drift between `compendium-author-stats.ts` and `compendium-collection-stats.ts` with a strictly unidirectional leaf dependency graph.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 3 runtime, 1 type-only ([`src/lib/compendium-author-stats.ts`](../../src/lib/compendium-author-stats.ts), [`src/lib/compendium-collection-stats.ts`](../../src/lib/compendium-collection-stats.ts), [`src/lib/compendium-corpus-stats.ts`](../../src/lib/compendium-corpus-stats.ts), [`src/components/compendium/CompendiumChartPrimitives.tsx`](../../src/components/compendium/CompendiumChartPrimitives.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/compendium-stats-helpers.test.ts`](../../src/lib/compendium-stats-helpers.test.ts) (5 tests)

#### [`src/lib/compendium-utils.ts`](../../src/lib/compendium-utils.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server reference utilities for `/compendium`: author bibliography partitioning (`partitionAuthorBibliography`), in-memory lifespan contemporaries matching (`findAuthorContemporaries`), directory filtering & sorting (`filterAndSortCompendiumAuthors`, `filterAndSortTaxonomies`), chronological century bucketing (`buildAuthorTimelineBuckets`), 4-rule regional-conglomerate Public Domain Passport evaluation (`buildPublicDomainPassport`), and academic citation formatting (`buildAcademicCitations`) — re-exporting pure author statistics aggregation (`buildAuthorStatsSnapshot` and `AuthorStats*` types) from `src/lib/compendium-author-stats.ts`.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, component, hook, network, or server-only imports; canonicalize contributor names strictly via `normalizeAuthorSlug` (`src/lib/seo-hubs.ts`) so nobility/parenthetical variants match `public.catalog_taxonomies.slug`; evaluate all four copyright statutes (`US_PUBLIC_DOMAIN`, `LIFE_70`, `LIFE_80`, `LIFE_100`) and regional conglomerate membership exclusively via `src/lib/copyright-engine.ts` (`getCountryMembershipContext`, preserving conglomerate labels alongside `userMembershipLabel`); delegate author statistics aggregation and `PASSPORT_REPRESENTATIVES` to `src/lib/compendium-author-stats.ts`; and emit deterministic non-empty citation strings across `mla`, `apa`, `chicago`, and `bibtex`.
- **Design Rationale (`@rationale`)**:
  - Keeping bibliography partitioning, lifespan overlap calculations, statutory passport generation, and citation synthesis pure and testable in isolation — with author statistics rolled up in `compendium-author-stats.ts` — lets `/compendium` run directory exploration, author charts, and Book Dossier rendering with zero redundant database queries.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 4 runtime, 3 type-only ([`src/components/compendium/CompendiumAcademicCitations.tsx`](../../src/components/compendium/CompendiumAcademicCitations.tsx), [`src/components/compendium/CompendiumAuthorStats.tsx`](../../src/components/compendium/CompendiumAuthorStats.tsx), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/compendium/CompendiumPublicDomainPassport.tsx`](../../src/components/compendium/CompendiumPublicDomainPassport.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../../src/components/compendium/CompendiumArchivePanels.tsx) *(type)*, [`src/components/compendium/CompendiumDirectoryFilterBar.tsx`](../../src/components/compendium/CompendiumDirectoryFilterBar.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/compendium-utils.test.ts`](../../src/lib/compendium-utils.test.ts) (7 tests)

#### [`src/lib/content-advisory.ts`](../../src/lib/content-advisory.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Non-blocking historical content advisory classifier (`evaluateContentAdvisory`) inspecting Library of Congress subjects and Project Gutenberg bookshelves against `MATURE_CONTENT_KEYWORDS`.
- **Behavioral Invariants (`@invariant`)**:
  - Match whole-word case-insensitive leading keyword stems deterministically from `subjects` and `bookshelves` without mutating, filtering, or censoring catalog availability, returning neutral defaults (`isMature: false`) on clean metadata.
- **Design Rationale (`@rationale`)**:
  - Providing contextual cultural-preservation notices lets scholars access unexpurgated historical works responsibly under EU DSA / UK Online Safety expectations without silent censorship.
- **Governing Decisions (`@adr`)**: [ADR-044](../decisions/adr-036-065.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/components/presentation/BookPreviewModal.tsx`](../../src/components/presentation/BookPreviewModal.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx), [`src/components/reader/GutenbergInfoModal.tsx`](../../src/components/reader/GutenbergInfoModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/content-advisory.test.ts`](../../src/lib/content-advisory.test.ts) (6 tests)

#### [`src/lib/copyright-engine.ts`](../../src/lib/copyright-engine.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authoritative pure-domain evaluator (`getJurisdictionTermYears`, `isBookPublicDomainInJurisdiction`, `getCountryMembershipContext`, `getPassportRegionGroups`, `LegalRestrictionError`) computing regional public domain eligibility and conglomerate membership across US, Life+70, Life+80, and Life+100 statutes.
- **Behavioral Invariants (`@invariant`)**:
  - US jurisdictions allow works published `<= 1930` or cleared with `copyright === false`; non-US jurisdictions apply strict post-mortem terms resolved via `getJurisdictionTermYears(rule)` from the last surviving contributor (`max_author_death_year` across authors + translators).
  - Missing author death years apply a conservative 100-year longevity heuristic rather than defaulting to allowed; placeholder names (`"Anonymous"`) must never overwrite authentic lifespans upstream; typed `LegalRestrictionError` carries canonical `HTTP 451` restriction metadata shared across client hooks and export pipelines.
- **Design Rationale (`@rationale`)**:
  - Centralizing legal rules, typed `HTTP 451` errors, and term-year lookups (`getJurisdictionTermYears` shared with SQL query cutoff builders) in a pure zero-network module guarantees SSR, Edge routes, catalog queries, offline archives, exports, and Reader `HTTP 451` checks produce identical deterministic decisions without layer violations.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-044](../decisions/adr-036-065.md), [ADR-070](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 31 runtime, 4 type-only ([`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/jurisdiction-gate.ts`](../../src/app/api/books/content/jurisdiction-gate.ts), [`src/app/api/books/content/metadata-cache.ts`](../../src/app/api/books/content/metadata-cache.ts), [`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts) *(type)*, [`src/components/presentation/NotablePassagesSpread.tsx`](../../src/components/presentation/NotablePassagesSpread.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/copyright-engine.test.ts`](../../src/lib/copyright-engine.test.ts) (39 tests)

#### [`src/lib/country-resolver.ts`](../../src/lib/country-resolver.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Deterministic 8-tier jurisdiction resolver (`resolveClientCountry`, `resolveCountryFromHeaderAndCookieStore`) mapping Edge Geo-IP headers, proxy stamps, session cookies, and dev-only overrides to ISO 3166-1 alpha-2 country codes.
- **Behavioral Invariants (`@invariant`)**:
  - Restrict `?country=`, `DEV_COUNTRY`, `bookarium-dev-country-override`, and timezone inference strictly to `process.env.NODE_ENV === 'development'` so production users cannot bypass territorial copyright gates via query/env spoofing.
  - Evaluate production requests strictly in precedence `Edge IP Headers (`x-vercel-ip-country` [when `VERCEL === '1'` in production or non-prod without Cloudflare opt-in] | `cf-ipcountry` [only when `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel] | `request.geo`)` -> `x-bookarium-country` (only when `allowProxyHeader !== false`, which defaults to `allowCookieFallback`) -> `bookarium-geo-country` cookie (when `allowCookieFallback !== false`) -> `'US'`, mapping anonymous/Tor proxy codes (`T1`, `A1`, `A2`) explicitly to `'XX'` (`LIFE_70`) via `normalizeEdgeGeoCountry` so they never fail open to `'US'`, enforcing 2-letter uppercase ISO format (`^[A-Z]{2}$`) across both `NextRequest` and SSR `headers()`/`cookies()` callers (`resolveCountryFromHeaderAndCookieStore`), and keep `cf-ipcountry` out of `Vary` headers via `resolveVaryCountryHeader()` unless `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel.
- **Design Rationale (`@rationale`)**:
  - Isolating dev overrides behind `NODE_ENV === 'development'` and sharing SSR header/cookie precedence prevents HTTP 451 copyright circumvention while allowing zero-network local jurisdiction testing.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-042](../decisions/adr-036-065.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/app/api/books/content/jurisdiction-gate.ts`](../../src/app/api/books/content/jurisdiction-gate.ts), [`src/app/api/books/route.ts`](../../src/app/api/books/route.ts), [`src/app/api/books/translations/route.ts`](../../src/app/api/books/translations/route.ts), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-dev-country-override`, `bookarium-geo-country` · Env Vars: `DEV_COUNTRY`, `NODE_ENV`, `TRUST_CLOUDFLARE_HEADERS`
- **Test Contract**: [`src/lib/country-resolver.test.ts`](../../src/lib/country-resolver.test.ts) (19 tests)

#### [`src/lib/cover-palette.ts`](../../src/lib/cover-palette.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Client-side offscreen 2D canvas cover color extraction (`extractCoverPaletteFromImage`), chroma-weighted pixel quantization (`extractCoverPaletteFromPixels`), perceptual WCAG relative-luminance targeting (`getRelativeLuminance`, `hslToHexAtTargetLuminance`), band-pass saturation compression & inverse vividness scaling (`rgbToHsl`, `hslToHex`), and bounded in-memory LRU caching (`getCachedCoverPalette`, `clearCoverPaletteCache`) powering theme-adaptive auras on `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview`.
- **Behavioral Invariants (`@invariant`)**:
  - Sample only already-loaded same-origin or IndexedDB `blob:` cover `<img>` elements at `SAMPLE_GRID_SIZE` with zero network requests and zero persistent disk storage (`BoundedLruCache` bounded to `MAX_COVER_PALETTE_CACHE_ENTRIES`); normalize extracted hues into separate Light-card ink targets (`Y = 0.24/0.28`) and Dark/Sepia-card glow targets (`Y = 0.31/0.25`) with `[0.52, 0.82]` / `[0.46, 0.74]` saturation compression and `[0.78, 1.0]` inverse vividness `intensity`; suppress monochrome/low-saturation covers cleanly (`null`); and fail closed inside `try/catch` when `getContext('2d')` is unavailable or `getImageData` fails.
- **Design Rationale (`@rationale`)**:
  - Targeting WCAG relative luminance separately for Light (`#ffffff`) and Dark/Sepia (`#1c1917`/`#3c281e`) surfaces prevents pale gold covers from vanishing on light paper and deep navy/crimson covers from vanishing on dark surfaces while band-pass chroma compression keeps ultra-vivid artwork from blowing out cards.
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/hooks/useCoverPalette.ts`](../../src/hooks/useCoverPalette.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/cover-palette.test.ts`](../../src/lib/cover-palette.test.ts) (6 tests)

#### [`src/lib/csp.ts`](../../src/lib/csp.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Per-request cryptographic CSP nonce generation, HTML document route gating, origin-safe JSON-LD escaping (`serializeJsonLd`), dynamic Supabase `connect-src` resolution (`resolveSupabaseConnectOrigin`), and strict Content-Security-Policy header assembly shared across `src/proxy.ts` and root/route layouts.
- **Behavioral Invariants (`@invariant`)**:
  - Generate 128-bit Base64 nonces strictly via Web Crypto CSPRNG (`generateCspNonce`), attach per-request `'nonce-<value>' 'strict-dynamic'` CSP only on HTML document routes while skipping `/api/*`, `/covers/*`, `/og/*`, `/auth/callback` redirect handlers, prefetches, and App Router RSC payloads (`shouldAttachDocumentCspNonce`), emit explicit `worker-src 'self' blob:` so `'strict-dynamic'` never blocks `public/sw.js` or `gutenberg.worker.ts`, emit `upgrade-insecure-requests` whenever `!isDev && isHttps`, never include `'unsafe-inline'` in `script-src` (authorizing `PUBLIC_PREPAINT_THEME_SCRIPT` strictly via its deterministic SHA-256 hash `PUBLIC_PREPAINT_THEME_SCRIPT_HASH`), gate `'unsafe-eval'` strictly behind `isDev`, and escape `<`, `>`, `&`, `\u2028`, `\u2029` inside `serializeJsonLd()` ahead of `<script type="application/ld+json">` injection.
- **Design Rationale (`@rationale`)**:
  - Centralizing CSP construction and document-only nonce gating eliminates `'unsafe-inline'` script execution in production without mutating headers or fragmenting Edge CDN cache keys on stateless API, cover, and OpenGraph routes.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 16 runtime, 0 type-only ([`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/u/[username]/layout.tsx`](<../../src/app/(app)/u/[username]/layout.tsx>), [`src/app/(public)/authors/[slug]/page.tsx`](<../../src/app/(public)/authors/[slug]/page.tsx>), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_URL`
- **Test Contract**: [`src/lib/csp.test.ts`](../../src/lib/csp.test.ts) (6 tests)

#### [`src/lib/dictionary-lookup.ts`](../../src/lib/dictionary-lookup.ts)

- **Intended Scope (`@scope`)**: Pure client+server classic English dictionary helpers (`CLASSIC_ARCHAIC_GLOSSARY`, `isEnglishBookLanguage`, `extractSingleLookupWord`, `resolveDictionaryShardPrefix`, `buildEnglishLemmaCandidates`, `resolveDefinitionFromShard`) supporting 2-letter private R2 Webster's 1913 shard lookups and archaic/inflected English stemming.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero React, DOM, network, or store imports; normalize single-word lookups strictly to ASCII/Unicode letter tokens (`2..40` chars); derive 1–2 lowercase ASCII shard prefixes matching `/^[a-z]{1,2}$/`; cap returned definitions cleanly to at most 3 entries per headword; and serve built-in `CLASSIC_ARCHAIC_GLOSSARY` offline or before full R2 shard upload.
- **Design Rationale (`@rationale`)**:
  - Keeping extraction, prefix sharding, archaic stemming, and offline fallback pure lets the API route, React Query hook, popover UI, and unit tests share one deterministic lexical contract without external API keys.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-095](../decisions/adr-093-110.md)
- **AST Blast Radius**: 3 runtime, 1 type-only ([`src/app/api/dictionary/route.ts`](../../src/app/api/dictionary/route.ts), [`src/components/reader/TextHighlightPopover.tsx`](../../src/components/reader/TextHighlightPopover.tsx), [`src/hooks/queries/useDictionaryLookup.ts`](../../src/hooks/queries/useDictionaryLookup.ts), [`src/lib/r2-client.ts`](../../src/lib/r2-client.ts) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/dictionary-lookup.test.ts`](../../src/lib/dictionary-lookup.test.ts) (4 tests)

#### [`src/lib/epub/epub-pagination.ts`](../../src/lib/epub/epub-pagination.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Pure zero-DOM EPUB/HTML-ZIP AST block collector, single-file heading splitter, prose extractor, and character-budget paginator (`extractProseTextFromNodes`, `collectBlocksFromNodes`, `deriveChapterHeadingFromBlocks`, `splitSingleHtmlBlocksIntoChapters`, `paginateRichChapterBlocks`, `buildPaginatedRichChapters`) plus canonical AST node/block/chapter interfaces.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero `DOMParser`, DOM, `fflate`, or `epub-reader.ts` imports; exclude `nonProse` subtrees (`svg`, `math`, `img`) when extracting `proseText` so annotation and Read Aloud character offsets stay 1:1 with rendered text; split single-file HTML-ZIP editions cleanly on top-level `h1`/`h2` headings (`<= 180` chars); index `epub-*` element IDs and `sourceDocPath` entries inside `fragmentLocations` for cross-page/cross-spine link jumps; and compute global cumulative `startPageNumber` coordinates via `getCharsPerPage`.
- **Design Rationale (`@rationale`)**:
  - Keeping pure AST block slicing and pagination separate from `DOMParser` sanitization in `epub-reader.ts` ensures zero `DOMParser` surface outside the allowlisted sanitizer module and makes rich pagination independently unit-testable.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/epub/epub-reader.ts`](../../src/lib/epub/epub-reader.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/epub/epub-pagination.test.ts`](../../src/lib/epub/epub-pagination.test.ts) (5 tests)

#### [`src/lib/epub/epub-reader.ts`](../../src/lib/epub/epub-reader.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Client-side bounded ZIP unpacker and DOMParser AST sanitizer (`parseRichArchive`, re-exporting pure AST types, `extractProseTextFromNodes`, `paginateRichChapterBlocks`, and `buildPaginatedRichChapters` from `src/lib/epub/epub-pagination.ts`) converting `.epub` and `-h.zip` packages into pure React-renderable `EpubNode` trees and aligned `ChapterSection[]` pagination slices.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`), `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), `MAX_ARCHIVE_DEFLATE_RATIO` (`100` for entries `> 1 MiB` unpacked), `MAX_ARCHIVE_ENTRY_COUNT`, `MAX_ARCHIVE_SPINE_ITEMS` (`500`, including OPF-less fallback), `MAX_ARCHIVE_DOM_DEPTH` (`64`), Windows drive-letter/`..`/absolute/duplicate ZIP path rejection, streaming `fflate.Unzip` (`UnzipInflate` / `UnzipPassThrough`, `256 KiB` slices) enforcing live cumulative unpacked byte, ratio, STORE, and exact DEFLATE size integrity, decoded HTML cumulative size ceilings, raster magic-byte validation (`detectRasterImageMimeType`), strict `el.namespaceURI` HTML/SVG/MathML namespace isolation, SVG `fill`/`stroke` `url(...)` rejection, and `epub-`-prefixed fragment IDs plus safe intra-archive document `href` resolution (`data-epub-target-doc` strictly matching `knownDocPaths`, rejecting external schemes/`//`); support `AbortSignal` cancellation and periodic `yieldIntervalMs` (`12ms` default) macrotask yielding across spine documents; parse HTML/XHTML strictly through `DOMParser` with an explicit element/attribute allowlist (stripping `<script>`, `<style>`, `<iframe>`, `on*`, `javascript:`, `@font-face`, external `http(s):` images, and `image/svg+xml` blobs); tag `<svg>`, `<math>`, and `<img>` nodes as `nonProse: true`; and keep `fflate` dynamically imported so initial bundles carry zero archive overhead.
- **Design Rationale (`@rationale`)**:
  - Keeping EPUB/HTML parsing AST-only and isolating `DOMParser` + `blob:` asset management on the client main thread (with pure block splitting & pagination delegated to `epub-pagination.ts`) eliminates XSS sinks, namespace-confusion `<title>`/vector injection, ZIP bomb exhaustion, and Web Worker `DOMParser` unavailability while enabling 1:1 highlights, silk bookmarks, cross-page/cross-spine footnote jumps, and TTS over non-`.txt` editions.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 1 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../../src/components/reader/EpubContentRenderer.tsx), [`src/hooks/queries/useRichBookArchive.ts`](../../src/hooks/queries/useRichBookArchive.ts), [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts), [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/epub/epub-reader.test.ts`](../../src/lib/epub/epub-reader.test.ts) (13 tests)

#### [`src/lib/epub/export-rich-formats.ts`](../../src/lib/epub/export-rich-formats.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Client-side cross-format converter (`buildRichHtmlFromArchive`, `buildEpubFromHtmlZipArchive`) transforming sanitized `.epub` and `.html.zip` archives into standalone themed `.html` documents or spec-compliant EPUB 3 `.epub` packages with zero server involvement.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse `parseRichArchive` (`epub-reader.ts`) strictly under `MAX_ARCHIVE_COMPRESSED_BYTES` (`25 MiB`) and `MAX_ARCHIVE_UNPACKED_BYTES` (`64 MiB`), escape every text node and attribute via single-pass `escapeXmlText`, strip internal `data-archive-path` and `data-epub-target-doc` attributes on export, restrict inline `data:` images to validated raster MIME types (`image/jpeg|png|gif|webp`) encoded in chunked Base64, emit an explicit sandbox `<meta http-equiv="Content-Security-Policy" ... />` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';`) on `.html` output, store EPUB `mimetype` uncompressed (`level: 0`), emit zero inline `<script>` tags, and include the Bookarium closing attribution colophon.
- **Design Rationale (`@rationale`)**:
  - Converting between `.epub` and `.html.zip` directly in-browser via `fflate` and sanitized AST serialization preserves diagrams, MathML equations, SVG vector art, and tables without inflating R2 storage or server compute.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/book-export-runner.ts`](../../src/lib/book-export-runner.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/epub/export-rich-formats.test.ts`](../../src/lib/epub/export-rich-formats.test.ts) (5 tests)

#### [`src/lib/fellow-marginalia-sync.ts`](../../src/lib/fellow-marginalia-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Symposium fellow identity resolution, batched scholar profile lookup hydration, passive cooldown caches, and fellow marginalia query/prune executors for `useAnnotationStore`.
- **Behavioral Invariants (`@invariant`)**:
  - Never overwrite verified companion handles with placeholder usernames (`isPlaceholderUsername`) in `setOrUpdateFellowMapEntry`, propagate `fellowIsPublic` cleanly from `get_fellow_profiles` / hydrated circle & symposium rows, verify active cloud sessions (`verifyActiveCloudSession`) ahead of remote reads so expired cookies never wipe cached marginalia, preserve `bookMetaMap` titles/authors across both `executeFetchAllFellowAnnotations` and `executeFetchFellowAnnotationsForBook`, select explicit slim `user_annotations` columns (no `select('*')`), scope queries to active/completed symposium `(book_id, user_id)` pairs via `.in()` when `options.scope` is supplied (short-circuiting to `[]` with zero queries when empty) with bounded `.range()` pagination (`PAGE_SIZE = 1000`, cap `FELLOW_MARGINALIA_MAX_ROWS = 5000`, duck-typed secondary `.order('id', { ascending: true })` tie-breaker, and transient `isFellowMarginaliaTruncated` flagging), gate fellow cooldowns strictly on independent per-user and per-book fellow maps (`lastAllFellowSyncByUser`, `lastFellowBookSyncByKey`) rather than personal `lastUserSyncAt` so Wave-1 personal syncs (`skipFellowAnnotations: true`) never silently skip Wave-2 fellow refreshes, and coalesce full-feed and per-book fetches via `coalesceInFlight`.
- **Design Rationale (`@rationale`)**:
  - Separating fellow marginalia feed/resolution logic from personal highlight mutations keeps `useAnnotationStore` and `annotation-cloud-sync` modular with zero static circularity between `@/lib/annotation-cloud-sync` and `@/lib/fellow-marginalia-sync`.
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/annotation-cloud-sync.ts`](../../src/lib/annotation-cloud-sync.ts), [`src/lib/sync-utils.ts`](../../src/lib/sync-utils.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.user_annotations`
- **Test Contract**: [`src/lib/fellow-marginalia-sync.test.ts`](../../src/lib/fellow-marginalia-sync.test.ts) (8 tests)

#### [`src/lib/fellowship-cloud-sync.ts`](../../src/lib/fellowship-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Privacy-safe scholar identity resolution, `public.get_fellow_profiles()` hydration, coalesced `reader_circles` / `symposium_sessions` synchronization (`executeFetchFellowshipData`, `fellowshipSyncController` via `createUserSyncController`), debounced symposium progress uploads (`executeSyncSymposiumProgress`, `SYMPOSIUM_PROGRESS_DEBOUNCE_MS`), and write-only pre-sign-out flushing (`executeFlushPendingSymposiumProgress`).
- **Behavioral Invariants (`@invariant`)**:
  - Treat blank, `'scholar'`, and `'fellow_scholar'` strings as replaceable placeholders (`isPlaceholderUsername`), cache resolved non-placeholder fellow profile identities in a bounded 15-minute `BoundedLruCache` (`FELLOW_PROFILE_CACHE_TTL_MS`, `clearFellowProfileCache`), chunk `get_fellow_profiles(target_user_ids)` RPC lookups into `FELLOW_PROFILE_RPC_BATCH_SIZE` (`200`) batches matching SQL's slice cap, paginate `reader_circles` and `symposium_sessions` pulls via `fetchPaginatedUserRows` (`FELLOWSHIP_SYNC_MAX_ROWS = 5000`) with duck-typed secondary `.order('id', { ascending: true })` tie-breaking, select explicit slim column lists (no `select('*')`), hydrate lean DB rows via `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow`, gate fellow marginalia queries via `hasReadableSymposiums` (`status IN ('active', 'completed')`), and validate all participant UUIDs via `isSafePostgrestFilterId()` before `.or()` filter assembly.
  - Guard `executeFetchFellowshipData` and `executeFlushPendingSymposiumProgress` behind `verifyActiveCloudSession` and `fellowshipSyncController` (`invalidateFellowshipAndAnnotationCooldowns`), reset timers cleanly on store resets (`clearSymposiumDebounceTimer`, `clearAllSymposiumDebounceTimers`, `resetFellowshipSyncState`, `isFellowshipSyncedForUser`), and debounce mid-book online `executeSyncSymposiumProgress` writes via `SYMPOSIUM_PROGRESS_DEBOUNCE_MS` while flushing `>= 100%` completions, offline entries, and pending updates cleanly inside `executeFlushPendingSymposiumProgress` (re-queueing when offline or transiently failing, aborting without re-populating `pendingSymposiumProgress` if `verifyActiveCloudSession` triggers sign-out teardown / account switch, and duck-typing `.select(...).maybeSingle()` on `symposium_sessions` updates to merge server-promoted `'completed'` status and fresh companion progress immediately).
- **Design Rationale (`@rationale`)**:
  - Keeping `public.profiles` as the single source of truth alongside coalesced RPC hydration and PostgREST filter validation eliminates profile cascade triggers while protecting companion progress across debounced page turns and voluntary sign-out.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/profile/ScholarIdentityLink.tsx`](../../src/components/profile/ScholarIdentityLink.tsx), [`src/lib/fellowship-mutations.ts`](../../src/lib/fellowship-mutations.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts), [`src/stores/useFellowshipStore.ts`](../../src/stores/useFellowshipStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles`, `public.reader_circles`, `public.symposium_sessions` · RPCs: `public.get_fellow_profiles()`
- **Test Contract**: [`src/lib/fellowship-cloud-sync.test.ts`](../../src/lib/fellowship-cloud-sync.test.ts) (11 tests)

#### [`src/lib/fellowship-mutations.ts`](../../src/lib/fellowship-mutations.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Reader Circle & Literary Symposium CRUD mutation factory (`createFellowshipMutations`) composed into `useFellowshipStore`: handle/profile invitations, circle accept/decline/removal, symposium creation/response/leave, and epoch-guarded optimistic rollbacks.
- **Behavioral Invariants (`@invariant`)**:
  - Validate every participant ID via `isSafePostgrestFilterId()` before `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit, 24h post-decline cooldown (`P0001`), and network error surfacing across both Reader Circle and Symposium invitations, guard every optimistic rollback strictly behind `getEpoch() === mutationEpoch`, track `circleDeleted` so partial `removeFellow` failures never resurrect an already-deleted circle, and invalidate fellowship/annotation cooldowns cleanly on mutations.
- **Design Rationale (`@rationale`)**:
  - Extracting ~700 lines of CRUD mutation logic keeps `useFellowshipStore.ts` focused on persisted state, selectors, and epoch ownership while maintaining zero circular runtime imports (`import type` only).
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/stores/useFellowshipStore.ts`](../../src/stores/useFellowshipStore.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles`, `public.reader_circles`, `public.symposium_sessions` · RPCs: `public.get_public_profile_by_username()`, `public.invite_scholar_by_username()`
- **Test Contract**: [`src/lib/fellowship-mutations.test.ts`](../../src/lib/fellowship-mutations.test.ts) (6 tests)

#### [`src/lib/gutenberg-parser.ts`](../../src/lib/gutenberg-parser.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Public TypeScript barrel re-exporting all Gutenberg parsing, pagination, passage extraction, and typography normalization helpers from `./gutenberg`.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve every public export from `./gutenberg` unchanged so client hooks, Web Workers, tests, and doc generators keep backward-compatible `@/lib/gutenberg-parser` imports.
- **Design Rationale (`@rationale`)**:
  - Allows incremental internal decomposition of `src/lib/gutenberg/*` without churning consumer imports across reader pages, workers, or test suites.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md)
- **AST Blast Radius**: 10 runtime, 4 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx), [`src/components/reader/ReaderTocDrawer.tsx`](../../src/components/reader/ReaderTocDrawer.tsx), [`src/hooks/reader/useGutenbergParserWorker.ts`](../../src/hooks/reader/useGutenbergParserWorker.ts), [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) *(type)*, [`src/components/reader/ReaderSearchDrawer.tsx`](../../src/components/reader/ReaderSearchDrawer.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg-parser.test.ts`](../../src/lib/gutenberg-parser.test.ts) (2 tests)

#### [`src/lib/gutenberg/export-epub.ts`](../../src/lib/gutenberg/export-epub.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Client-side EPUB 3 (+ EPUB 2 `toc.ncx` compatibility) archive generator (`buildBookEpubArchive`) packaging structured XHTML chapters, Bookarium Dublin Core metadata (`OEBPS/content.opf`), EPUB 3 `nav.xhtml`, optional binary cover artwork, intact Project Gutenberg license sections, and the closing Bookarium edition page via `fflate`.
- **Behavioral Invariants (`@invariant`)**:
  - Store `mimetype` (`application/epub+zip`) strictly as the first ZIP entry uncompressed (`level: 0`), escape all XML/XHTML strings via single-pass `escapeXmlText`, keep global stylesheet theme colors neutral so hardware e-readers preserve Light/Sepia/Night modes, preserve verbatim Project Gutenberg license matter before `OEBPS/bookarium-colophon.xhtml` while gating OPF `<dc:rights>` intact-license wording strictly on `prepared.hasLicenseSection`, and keep `fflate` dynamically imported by UI triggers to avoid initial route bundle bloat.
- **Design Rationale (`@rationale`)**:
  - Building standards-compliant `.epub` containers directly in-browser from existing plain-text + cover streams unlocks Apple Books, Kobo, and Kindle (Send to Kindle) offline reading with zero server storage multiplication and zero external Gutenberg hotlinking.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/book-export-runner.ts`](../../src/lib/book-export-runner.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/export-epub.test.ts`](../../src/lib/gutenberg/export-epub.test.ts) (2 tests)

#### [`src/lib/gutenberg/export-html.ts`](../../src/lib/gutenberg/export-html.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Standalone UTF-8 HTML5 book exporter (`buildBookHtmlDocument`) wrapping prepared Gutenberg chapters, Bookarium `<head>` metadata, website-seeded Day/Sepia/Dark theming with a zero-JS pure-CSS switcher pill, linked TOC, optional inline Base64 cover artwork, and the conversion-only Bookarium closing edition page.
- **Behavioral Invariants (`@invariant`)**:
  - Escape every dynamic string via `escapeXmlText`, restrict inline `data:` image URIs strictly to allowlisted `image/jpeg` and `image/png` MIME types encoded in chunked Base64 without stack overflow, emit an explicit sandbox `<meta http-equiv="Content-Security-Policy" ... />` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none';`), seed initial theme styling strictly from the caller's normalized `HtmlExportTheme` (`light` | `sepia` | `dark`) with zero `@media (prefers-color-scheme: dark)` OS overrides and zero inline `<script>` tags, preserve all Project Gutenberg license matter verbatim ahead of the Bookarium closing section, and execute zero network calls.
- **Design Rationale (`@rationale`)**:
  - Producing a self-contained single-file `.html` archive directly from plain-text + cached cover bytes enables offline browser reading across any OS in Bookarium's Day/Sepia/Dark palettes without external stylesheets, third-party trackers, inline scripts, or companion asset files.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/book-export-runner.ts`](../../src/lib/book-export-runner.ts), [`src/lib/epub/export-rich-formats.ts`](../../src/lib/epub/export-rich-formats.ts), [`src/lib/notebook-export.ts`](../../src/lib/notebook-export.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/export-html.test.ts`](../../src/lib/gutenberg/export-html.test.ts) (4 tests)

#### [`src/lib/gutenberg/export-shared.ts`](../../src/lib/gutenberg/export-shared.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared client-side book export pipeline converting raw Gutenberg plain text and `CatalogBook` metadata into well-formed XHTML chapter sections, shared title/chapter header markup, Bookarium closing edition pages, and canonical filenames (`buildExportFilename`, `escapeXmlText`, `prepareBookExportDocument`, `renderGutenbergSectionBodyToXhtml`, `renderExportChapterHeaderXhtml`, `renderBookTitlePageXhtml`, `isValidExportCoverAsset`, `renderBookariumColophonXhtml`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `parseGutenbergChapters` calls opted into `{ preserveItalicMarkers: true }` strictly inside this export pipeline without altering ReaderSurface pagination offsets, escape all untrusted book/author metadata and `renderBookTitlePageXhtml` `coverSrc` via single-pass `XML_ESCAPE_MAP` (`CWE-116` safe), enforce magic-byte JPEG/PNG validation in `isValidExportCoverAsset` (`detectRasterImageMimeType`), emit strictly XML-well-formed XHTML fragments (`&#39;`, `<hr />`, `<br />`), escape Project Gutenberg license sections strictly verbatim (`verbatim: true` without `_italic_` -> `<em>` conversion), preserve `Title & Preamble` (`1.E.1`) and closing `Colophon & License` sections ahead of the conversion-only Bookarium attribution page (including the PGLAF non-affiliation disclaimer), and track `hasLicenseSection` accurately so exports without an embedded license section never claim one is shown above.
- **Design Rationale (`@rationale`)**:
  - Sharing one XHTML serializer and metadata resolver across both standalone `.html` downloads and `.epub` chapter archives eliminates typography drift, protects EPUB XML strictness, rejects forged non-raster cover payloads, and preserves 100% Project Gutenberg Section `1.E.6` license compliance without touching the runtime Web Reader or plain-text downloads.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-081](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 1 type-only ([`src/lib/book-export-runner.ts`](../../src/lib/book-export-runner.ts), [`src/lib/epub/export-rich-formats.ts`](../../src/lib/epub/export-rich-formats.ts), [`src/lib/gutenberg/export-epub.ts`](../../src/lib/gutenberg/export-epub.ts), [`src/lib/gutenberg/export-html.ts`](../../src/lib/gutenberg/export-html.ts), [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/export-shared.test.ts`](../../src/lib/gutenberg/export-shared.test.ts) (10 tests)

#### [`src/lib/gutenberg/metadata.ts`](../../src/lib/gutenberg/metadata.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Project Gutenberg plain-text preamble header extractor (`extractGutenbergHeaderMetadata`) and ISO 639-1 language normalizer (`normalizeLanguageToCode`).
- **Behavioral Invariants (`@invariant`)**:
  - Scan at most `GUTENBERG_PARSER_CONFIG.HEADER_SCAN_BYTES` of leading preamble text and normalize both full language names and 2–3 letter ISO tags case-insensitively without throwing on null/malformed input.
- **Design Rationale (`@rationale`)**:
  - Bounding header inspection strictly to preamble bytes prevents expensive full-book regex scans while extracting authentic Title, Author, and Language metadata for offline/uploaded editions.
- **Governing Decisions (`@adr`)**: [ADR-014](../decisions/adr-001-035.md), [ADR-017](../decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/gutenberg/index.ts`](../../src/lib/gutenberg/index.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/metadata.test.ts`](../../src/lib/gutenberg/metadata.test.ts) (2 tests)

#### [`src/lib/gutenberg/pagination.ts`](../../src/lib/gutenberg/pagination.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Virtual page-spread slicer (`paginateChapterContent`, `calculateVolumePageSpread`) and reading-time estimator (`calculateReadingTime`).
- **Behavioral Invariants (`@invariant`)**:
  - Snap page splits strictly to paragraph (`\n\n`), sentence (`[.!?]`), or whole-word whitespace boundaries (`>= 75%` window) so words are never torn across pages.
  - Bound `paginationCache` via `MAX_PAGINATION_CACHE_ENTRIES` (`500`) FIFO eviction keyed on length, `charsPerPage`, head, and tail samples.
- **Design Rationale (`@rationale`)**:
  - Bounded memoization eliminates redundant O(N) text re-slicing during rapid chapter/font-size adjustments while keeping browser memory flat on omnibus editions.
- **Governing Decisions (`@adr`)**: [ADR-001](../decisions/adr-001-035.md), [ADR-017](../decisions/adr-001-035.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/lib/epub/epub-pagination.ts`](../../src/lib/epub/epub-pagination.ts), [`src/lib/gutenberg/index.ts`](../../src/lib/gutenberg/index.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/pagination.test.ts`](../../src/lib/gutenberg/pagination.test.ts) (5 tests)

#### [`src/lib/gutenberg/passages.ts`](../../src/lib/gutenberg/passages.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Dynamic literary passage and dialogue extractor (`extractDynamicBookPassages`) filtering raw Gutenberg texts into clean spreads.
- **Behavioral Invariants (`@invariant`)**:
  - Bound scan windows via `PASSAGE_SCAN_BYTES` (or `900 KB` when `maxPassages > 5`) with non-backtracking linear quote character classes (`/["'“][^"'“”]{15,}["'”]/g`), exclude preamble/license/Distributed Proofreading/ASCII dividers/copyright colophons, and enforce `MIN_PASSAGE_LETTERS` (`25`) + `MIN_ALPHABETIC_DENSITY` (`50%`).
  - Truncate long quotes inside `safeCleanQuote` strictly at sentence endings or whole-word whitespace boundaries without mid-word clipping.
- **Design Rationale (`@rationale`)**:
  - Bounded linear-time scanning keeps extraction instantaneous in browser modals and CLI quote ingestion alike while blocking ReDoS backtracking, proofreader banners, and separator art from appearing as literary excerpts.
- **Governing Decisions (`@adr`)**: [ADR-074](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 6 runtime, 0 type-only ([`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../../src/components/presentation/HeroFeaturedBook2DCard.tsx), [`src/components/presentation/HeroFeaturedBook3D.tsx`](../../src/components/presentation/HeroFeaturedBook3D.tsx), [`src/components/presentation/NotablePassagesSpread.tsx`](../../src/components/presentation/NotablePassagesSpread.tsx), [`src/components/presentation/OpenBookLeftPageSpread.tsx`](../../src/components/presentation/OpenBookLeftPageSpread.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/passages.test.ts`](../../src/lib/gutenberg/passages.test.ts) (15 tests)

#### [`src/lib/gutenberg/reflow.ts`](../../src/lib/gutenberg/reflow.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Plain-text Gutenberg typography normalizer (`formatGutenbergTypography`), italic token splitter (`splitGutenbergItalicSegments`), and hard-wrap paragraph reflow engine (`reflowGutenbergParagraphs`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve divider rules, `4+`-space indented verse/blockquotes, alternating-indent short poetry (`maxTrimmedLen <= 62`, `avgTrimmedLen <= 52`), and unindented short-line verse (`isShortVerse`: `lines.length >= 3 && maxTrimmedLen < 45`), while unwrapping hard 70-column prose lines into fluid browser paragraphs.
  - Convert prose double-hyphens (`--`) to em-dashes (`—`) without mutating ASCII table borders (`+--+`, `|--|`), `---` rules, or `-->` arrows, strip `_italic_` underscores (unless `preserveItalicMarkers` is enabled for XHTML/EPUB export conversion) while keeping redacted `____` blanks and `snake_case` intact, and bypass `formatGutenbergTypography` entirely when `preserveVerbatimTypography` is enabled so Project Gutenberg license/header notices stay punctuation-verbatim.
- **Design Rationale (`@rationale`)**:
  - Project Gutenberg texts mix hard-wrapped prose, poetry, and tabular illustrations; geometry-aware reflow adapts prose cleanly to responsive columns without mangling verse stanzas or typographic artifacts.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-074](../decisions/adr-066-079.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/gutenberg/export-shared.ts`](../../src/lib/gutenberg/export-shared.ts), [`src/lib/gutenberg/index.ts`](../../src/lib/gutenberg/index.ts), [`src/lib/gutenberg/segmentation.ts`](../../src/lib/gutenberg/segmentation.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/reflow.test.ts`](../../src/lib/gutenberg/reflow.test.ts) (6 tests)

#### [`src/lib/gutenberg/segmentation.ts`](../../src/lib/gutenberg/segmentation.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Project Gutenberg structural chapter parser (`parseGutenbergChapters`), duplicate heading suppression (`stripDuplicateLeadingChapterHeading`), and surface display formatting (`formatReaderDisplayContent`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve Project Gutenberg `preBody` (`1.E.1` opening header) and `postBody` (`Colophon & License` closing notice) with `preserveVerbatimTypography: true` (preventing `--` or `_` mutations inside legal text) — keeping `preBody` prominently at the start of Section `0` (`Title & Preamble` on segmented books and `Complete Volume` on single-section books without shifting `chapterIndex: 0`) and `postBody` in `Colophon & License` — while suppressing front-matter TOC false chapter splits via linear non-backtracking heading/TOC regexes.
  - Keep `chapter.content` unmodified while stripping duplicate top headings inside `stripDuplicateLeadingChapterHeading` so virtual page boundaries and canonical text offsets never shift.
- **Design Rationale (`@rationale`)**:
  - Project Gutenberg terms require retaining license notices in distributed e-texts, while display-only heading stripping and non-overlapping blank-line regex anchors prevent redundant stacked chapter banners and ReDoS backtracking without invalidating saved page coordinates or annotations.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/lib/gutenberg/export-shared.ts`](../../src/lib/gutenberg/export-shared.ts), [`src/lib/gutenberg/index.ts`](../../src/lib/gutenberg/index.ts), [`src/lib/gutenberg/passages.ts`](../../src/lib/gutenberg/passages.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/gutenberg/segmentation.test.ts`](../../src/lib/gutenberg/segmentation.test.ts) (23 tests)

#### [`src/lib/gutenberg/types.ts`](../../src/lib/gutenberg/types.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared TypeScript interfaces (`ChapterSection`, `DynamicBookPassage`) and AST-parsed heuristic thresholds (`GUTENBERG_PARSER_CONFIG`) for Gutenberg parsing, pagination, and quote extraction.
- **Behavioral Invariants (`@invariant`)**:
  - Export `GUTENBERG_PARSER_CONFIG` as a frozen `as const` literal dictionary so `ast-parser.js` and `generate-parser-docs.js` extract single-source parser/pagination/quote bounds without hardcoded drift.
- **Design Rationale (`@rationale`)**:
  - Keeping structural types and numeric parser bounds isolated in a zero-dependency module prevents circular imports across worker, passage, reflow, and segmentation engines.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-074](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 5 runtime, 2 type-only ([`src/lib/gutenberg/index.ts`](../../src/lib/gutenberg/index.ts), [`src/lib/gutenberg/metadata.ts`](../../src/lib/gutenberg/metadata.ts), [`src/lib/gutenberg/pagination.ts`](../../src/lib/gutenberg/pagination.ts), [`src/lib/gutenberg/passages.ts`](../../src/lib/gutenberg/passages.ts), [`src/lib/epub/epub-pagination.ts`](../../src/lib/epub/epub-pagination.ts) *(type)*, [`src/lib/gutenberg/export-shared.ts`](../../src/lib/gutenberg/export-shared.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`src/lib/in-book-search.ts`](../../src/lib/in-book-search.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Paginated full-book text search engine (`searchInBook`) supporting exact regex phrase matches, `WeakMap`-cached per-page normalized indexes, and canonical typography/diacritic-insensitive fallback (`findAllCanonicalTextSpans`).
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit queries shorter than 2 trimmed characters to empty results, cache per-chapter lowercased and lazy-normalized page strings in a `WeakMap<ChapterSection[], ...>` keyed by `chapters` reference so repeated keystrokes skip full-volume string normalization while GC frees closed books cleanly, evaluate exact regex matches on each page before canonical fallback without zero-width infinite loops, and stop immediately once `maxResults` is reached while preserving `chapterPage` and `globalPage` coordinates.
- **Design Rationale (`@rationale`)**:
  - Separating primary regex hits from normalized curly-quote/diacritic fallback and caching normalized page indexes prevents duplicate per-page results and keeps reader search responsive across multi-hundred-page volumes.
- **Governing Decisions (`@adr`)**: [ADR-017](../decisions/adr-001-035.md), [ADR-019](../decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 2 type-only ([`src/components/reader/ReaderSearchDrawer.tsx`](../../src/components/reader/ReaderSearchDrawer.tsx), [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx) *(type)*, [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/in-book-search.test.ts`](../../src/lib/in-book-search.test.ts) (11 tests)

#### [`src/lib/markdown-negotiation.ts`](../../src/lib/markdown-negotiation.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure RFC 9110 `Accept: text/markdown` content-negotiation helpers, closed `(app)` pathname allowlist (`isKnownAppPathname`), deduplicated `Vary` header mutation (`appendVaryToken`), and static non-reflecting Markdown responses (`buildHomeMarkdownDocument`, `buildNotFoundMarkdownDocument`) scoped strictly to `/` and unknown `404` paths inside `src/proxy.ts`.
- **Behavioral Invariants (`@invariant`)**:
  - Require an explicit `text/markdown` media range (never global or text-subtype wildcards) with clamped quality `q > 0` and `markdownQ >= htmlQ` (max of `text/html` and `application/xhtml+xml`); keep `isKnownAppPathname` strictly aligned with live `(app)` routes and `/api` prefixes so valid app/reader/profile/API routes are never intercepted as Markdown `404`s; never reflect raw request paths or query strings inside generated Markdown documents; and preserve existing `Vary` tokens case-insensitively inside `appendVaryToken`.
- **Design Rationale (`@rationale`)**:
  - Keeping Markdown negotiation pure, zero-dependency, and strictly scoped to dynamic `/` and unknown `404` paths serves AI agents clean structured context at zero database or R2 cost while avoiding Edge CDN `Vary: Accept` cache-key fragmentation on `(public)` `7d` ISR discovery hubs.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/proxy.ts`](../../src/proxy.ts))
- **Cross-Boundary Coupling**: API Calls: `/auth/callback`
- **Test Contract**: [`src/lib/markdown-negotiation.test.ts`](../../src/lib/markdown-negotiation.test.ts) (8 tests)

#### [`src/lib/notebook-export.ts`](../../src/lib/notebook-export.ts)

- **Intended Scope (`@scope`)**: Pure one-way read-only Commonplace Notebook exporter (`buildNotebookExportFilename`, `buildNotebookExportDocument`, `exportNotebookFile`) generating portable Markdown (`.md`), sandboxed standalone HTML5 (`.html`), and plain-text (`.txt`) archives grouped by literary volume.
- **Behavioral Invariants (`@invariant`)**:
  - Never execute network calls or import stores; strip XML 1.0 disallowed control chars and normalize CRLF to LF; default `includeFellows` to `false` so Fellow Symposium marginalia is excluded unless explicitly opted in; emit canonical `buildBookShareUrl(bookId)` links only; prefix every Markdown quote line with `> ` and escape raw `<`/`>` in Markdown user notes and titles; and emit zero `<script>` tags alongside a strict sandbox `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none';" />` and zero-JS Day/Sepia/Dark pure-CSS switcher in `.html`.
- **Design Rationale (`@rationale`)**:
  - Providing one-way read-only exports gives scholars offline portability across Markdown tools, browsers, and archives without reintroducing the bidirectional JSON/CSV import vulnerabilities retired under ADR-072.
- **Governing Decisions (`@adr`)**: [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/notebook/NotebookExportModal.tsx`](../../src/components/presentation/notebook/NotebookExportModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/notebook-export.test.ts`](../../src/lib/notebook-export.test.ts) (5 tests)

#### [`src/lib/notebook-sorting.ts`](../../src/lib/notebook-sorting.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Bidirectional sort-option decomposition, resolution, and deterministic comparators for Scholar Notebook views (`decomposeVolumeSort`, `resolveVolumeSort`, `decomposeChronoSort`).
- **Behavioral Invariants (`@invariant`)**:
  - Treat `'downloaded'` as a directionless (`isDirectionDisabled: true`) primary sort bucket while mapping `title`, `author`, `count`, `recent`, and `date` cleanly between ascending and descending tokens.
- **Design Rationale (`@rationale`)**:
  - Decoupling base sort dimensions from toggleable direction arrows keeps tablet and desktop collection toolbars synchronized across highlight, quote, and bookmark tabs.
- **Governing Decisions (`@adr`)**: [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/presentation/NotebookView.tsx`](../../src/components/presentation/NotebookView.tsx), [`src/hooks/useNotebookViewController.ts`](../../src/hooks/useNotebookViewController.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/notebook-sorting.test.ts`](../../src/lib/notebook-sorting.test.ts) (3 tests)

#### [`src/lib/offline-cover-cache.ts`](../../src/lib/offline-cover-cache.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Dependency-injected browser cover cache engine (`createOfflineCoverCache`) managing the in-memory `coverObjectUrlCache` MRU map, pinned offline cover protection (`pinnedOfflineCoverIds`), concurrency-bounded background cover warming (`warmCoverCache`, `resetCoverWarmState`), magic-byte raster validation, and bounded IndexedDB `cover_cache` LRU persistence, `clearCoverCache()`, and dual-store reads.
- **Behavioral Invariants (`@invariant`)**:
  - Validate raster cover image magic bytes (`isValidRasterImageBlob`) before persisting cover blobs; lookup cover art in-memory with MRU promotion and across IndexedDB via a single-transaction dual-store read (`[storeName, coverCacheStoreName]`, returning `offline_books.coverBlob` before non-expired `cover_cache.blob` capped at `maxCachedCovers` and `coverCacheTtlMs` with throttled `cachedAt` LRU touch past `COVER_LRU_TOUCH_THRESHOLD_MS`); guard overflow `store.getAll()` reads behind `store.count()` when supported, settle overflow deletes on `transaction.oncomplete`/`onerror`/`onabort`, and bound `warmedCoverIds` at `MAX_WARMED_COVER_IDS`; protect `drainCoverWarmQueue` and `fetchAndPatchOfflineCover` with a monotonic reset epoch (`coverWarmEpoch`) and `AbortController` cancellation inside `resetCoverWarmState()` so wiped sessions never receive stale cover blobs; expose `clearCoverCache()` freeing transient covers while keeping pinned offline shelf artwork; populate via same-origin `/covers/<id>.jpg` (`buildR2CoverUrl`) with `{ cache: 'force-cache' }`; pin downloaded `offline_books` cover `blob:` URLs so LRU eviction never revokes live offline shelf artwork; honor HTTP `429 Retry-After` cooldowns on background warming; and maintain zero imports from `offline-storage.ts`.
- **Design Rationale (`@rationale`)**:
  - Isolating cover LRU caching, `blob:` lifecycle management, and background warming behind a dependency-injected factory decouples `offline-storage.ts` with zero circular imports and enables fast deterministic unit testing.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/offline-storage.ts`](../../src/lib/offline-storage.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/offline-cover-cache.test.ts`](../../src/lib/offline-cover-cache.test.ts) (12 tests)

#### [`src/lib/offline-storage.ts`](../../src/lib/offline-storage.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Browser IndexedDB persistence (`BookariumOfflineDB` / `offline_books` for both `.txt` prose and binary `epub`/`html_zip` `archiveBlob` payloads + bounded `cover_cache` LRU delegated via `createOfflineCoverCache` in `src/lib/offline-cover-cache.ts`), `OfflineStorageLimitError` device quota enforcement, batched change notifications (`withBatchedOfflineStorageNotifications`), Rule-9 cache reset listeners (`registerOfflineCacheResetListener`), and non-regressive author metadata healing.
- **Behavioral Invariants (`@invariant`)**:
  - Never overwrite authentic author metadata with placeholder names (`isPlaceholderAuthor`, e.g., `"Anonymous"`); heal missing contributor lifespans via `patchOfflineBookAuthors` and persist optional contributor `translators?: Author[]` alongside `authors`.
  - Store optional binary `archiveBlob?: Blob` alongside `contentFormat?: 'txt' | 'epub' | 'html_zip'` and optional catalog taxonomy metadata (`subjects?: string[]`, `bookshelves?: string[]`, `languages?: string[]`) cleanly in `offline_books`, enumerate metadata via `openCursor()` (`O(1)` peak text/archive RAM, falling back cleanly when `openCursor` is unavailable in mocks), propagate `contentFormat`, `translators`, `subjects`, `bookshelves`, `languages`, plus exact `usageBytes` across `getAllOfflineBooks()`, `getAllOfflineBookMetasAndUsage()`, and `getAllOfflineBookMetas()`, surface `isPersisted` and deduplicated `requestPersistentOfflineStorage()` (`navigator.storage.persist()`), and enforce explicit `maxStorageBytes` device limits (`OfflineStorageLimitError`) plus origin storage quota checks in `saveOfflineBook()` ahead of committing writes.
  - Delegate raster cover validation, `coverObjectUrlCache` MRU pinning, `cover_cache` LRU persistence capped at `MAX_CACHED_COVERS` and `COVER_CACHE_TTL_MS`, `clearCoverCache()`, single-transaction dual-store reads, and background cover warming to `src/lib/offline-cover-cache.ts` via explicit named facade exports; reuse a test-safe singleton `openDB()` connection (invalidated on `onversionchange`/`onclose`/swapped `window.indexedDB`); clear transient `cover_cache` before evicting user-downloaded `offline_books` inside `evictOldestBooksToFreeSpace()`; coalesce multi-book updates via `withBatchedOfflineStorageNotifications`, clear both stores (settling strictly on `transaction.oncomplete` and rejecting on `request.onerror`/`transaction.onerror`/`transaction.onabort`, propagating `cover_cache` errors so `PENDING_STORE_CLEANUP` stays armed) plus all registered module-level reset listeners (`registerOfflineCacheResetListener`) and revoke all cover `blob:` URLs inside `clearAllOfflineBooks()`, and broadcast changes through `OFFLINE_BOOKS_UPDATED_EVENT` (`bookarium:offline-updated`).
- **Design Rationale (`@rationale`)**:
  - Keeping `offline_books` schema/quota lifecycle separate from dependency-injected cover LRU caching (`offline-cover-cache.ts`) preserves single-transaction IndexedDB reads, prevents circular imports, and guarantees unmounted hook caches wipe cleanly on Rule-9 account deletion or guest teardown.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/hooks/queries/useBookContent.ts`](../../src/hooks/queries/useBookContent.ts), [`src/hooks/queries/useRichBookArchive.ts`](../../src/hooks/queries/useRichBookArchive.ts), …)
- **Cross-Boundary Coupling**: Signals: emits `CustomEvent:bookarium:offline-updated`
- **Test Contract**: [`src/lib/offline-storage.test.ts`](../../src/lib/offline-storage.test.ts) (30 tests)

#### [`src/lib/og-card-renderer.ts`](../../src/lib/og-card-renderer.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared server-side OpenGraph 1200x630 archival card layout primitives, cached/coalesced `ImageResponse` PNG renderer, and canonical `307` share-card redirect builder.
- **Behavioral Invariants (`@invariant`)**:
  - Construct Satori elements via `React.createElement` using `CARD_DIMENSIONS` and `ReadingCardPalette`, render `ImageResponse` lazily only on cache/in-flight miss while coalescing concurrent renders cleanly, and sanitize canonical `307` share-card redirects via `resolveCanonicalAuthOrigin` + `sanitizeRedirectPath` with `CORP: cross-origin`.
- **Design Rationale (`@rationale`)**:
  - Centralizing archival Satori card chrome, isolate PNG buffering, and `?s=` token canonicalization removes duplication across book reading cards and scholar profile cards without shifting visual layout, security headers, or rate-limit boundaries.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts), [`src/app/api/profiles/card/profile-card-render.ts`](../../src/app/api/profiles/card/profile-card-render.ts), [`src/app/api/profiles/card/route.ts`](../../src/app/api/profiles/card/route.ts), [`src/app/og/books/[file]/route.ts`](../../src/app/og/books/[file]/route.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/og-card-renderer.test.ts`](../../src/lib/og-card-renderer.test.ts) (4 tests)

#### [`src/lib/password.ts`](../../src/lib/password.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Client-safe password generation (`generateStrongPassword`) and heuristic strength scoring (`evaluatePasswordStrength`) shared across registration and account security forms.
- **Behavioral Invariants (`@invariant`)**:
  - Use Web Crypto `window.crypto.getRandomValues` whenever available in browser contexts, enforce `MIN_PASSWORD_LENGTH = 8` across sign-up and account password updates, and score empty or sub-`MIN_PASSWORD_LENGTH` passwords deterministically at `score: 0` without blocking sign-in with legacy credentials.
- **Design Rationale (`@rationale`)**:
  - Centralizing CSPRNG password generation and complexity feedback keeps AuthModal and AccountSecuritySection aligned without adding third-party zxcvbn bundle weight.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md)
- **AST Blast Radius**: 4 runtime, 1 type-only ([`src/components/account/AccountPasswordFormCard.tsx`](../../src/components/account/AccountPasswordFormCard.tsx), [`src/components/auth/AuthPasswordFields.tsx`](../../src/components/auth/AuthPasswordFields.tsx), [`src/hooks/useAccountSecurityActions.ts`](../../src/hooks/useAccountSecurityActions.ts), [`src/hooks/useAuthModalController.ts`](../../src/hooks/useAuthModalController.ts), [`src/components/ui/PasswordStrengthMeter.tsx`](../../src/components/ui/PasswordStrengthMeter.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/password.test.ts`](../../src/lib/password.test.ts) (8 tests)

#### [`src/lib/preferences-cross-tab.ts`](../../src/lib/preferences-cross-tab.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-network cross-tab preference synchronization via `window` `storage` events for theme, navigation/library, reader typography, and annotation privacy stores.
- **Behavioral Invariants (`@invariant`)**:
  - Listen strictly to `event.storageArea === window.localStorage` matching `CROSS_TAB_PREFERENCE_STORAGE_KEYS` (or `event.key === null` on storage clear), ignore no-op events where `event.newValue !== null && event.newValue === event.oldValue`, rehydrate affected persisted Zustand stores via `persist.rehydrate()`, mirror hydrated theme changes to `document.documentElement` (`applyThemeToDocument(nextTheme, { writeCookie: false })` to avoid ping-pong writes) and `useReaderStore.setState({ theme })` strictly when changed, and never invoke `schedulePreferencesCloudSync()` from sibling-tab storage events so zero duplicate Supabase writes occur.
- **Design Rationale (`@rationale`)**:
  - Keeping sibling tabs visually synchronized in memory prevents jarring stale theme or typography overrides without incurring any network or BroadcastChannel overhead.
- **Governing Decisions (`@adr`)**: [ADR-009](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/providers.tsx`](../../src/app/providers.tsx))
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-annotations-storage`, `bookarium-navigation-preferences`, `bookarium-reader-preferences`, `bookarium-theme-preference`
- **Test Contract**: [`src/lib/preferences-cross-tab.test.ts`](../../src/lib/preferences-cross-tab.test.ts) (3 tests)

#### [`src/lib/preferences-sync.ts`](../../src/lib/preferences-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Cross-store scholar preferences coordinator bundling active display/narration/library-browsing settings (20-key cloud snapshot; keeping `speechVoiceURI` and `offlineStorageLimitMb` strictly device-local), `customDefaults` presets, write-only pre-sign-out flushing (`flushPendingPreferencesCloudSync`), and LWW `public.profiles.preferences` cloud sync.
- **Behavioral Invariants (`@invariant`)**:
  - Sanitize every untrusted local or cloud field through `sanitizePreferencesSnapshot` with clamped numeric bounds and strict enum allowlists (including `pageLayout` defaulting to `'single'` for legacy 19-key cloud payloads, and safely ignoring legacy `speechVoiceURI` keys so OS Web Speech URIs never overwrite across devices), and resolve adaptive baseline font sizing (`resolveDefaultReaderFontSize`) and hardware-tier page transitions (`resolveDefaultPageTransition`) via `getFactoryPreferences`.
  - Perform Last-Write-Wins reconciliation independently on `updatedAt` (active snapshot) and `customDefaultsUpdatedAt` (saved `"My Default"` preset) in `public.profiles.preferences` JSONB (writing only `preferences`, with non-writing fallback read compatibility for pre-migration legacy payloads), heal unsynced local `useThemeStore` vs. `useReaderStore` theme drift without aborting cloud `customDefaults` / LWW reconciliation, flush any queued debounce edits cleanly via `flushPendingPreferencesCloudSync()` on sign-out without emitting requests when clean or offline, and preserve unauthenticated local customization on sign-out unless explicitly wiped.
- **Design Rationale (`@rationale`)**:
  - Centralizing cross-store capture/application breaks circular dependencies between `useThemeStore`, `useReaderStore`, `usePreferencesStore`, and `useAnnotationStore`, while consolidating settings into `profiles.preferences` removes split-brain legacy column dual-writes.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/preferences-sync.test.ts`](../../src/lib/preferences-sync.test.ts) (13 tests)

#### [`src/lib/profile-card-export.ts`](../../src/lib/profile-card-export.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client 1200x630 Scholar Sanctuary Canvas card renderer, human-readable share copy formatter, and handle-salted visual-only `?s=<token>` integrity codec.
- **Behavioral Invariants (`@invariant`)**:
  - Bind `?s=` FNV-1a signatures strictly to the normalized lowercase handle via `'bookarium-profile-card-v1'`, enforce unpadded canonical Base64URL syntax without surrounding whitespace inside `decodeProfileCardShareToken`, and encode ONLY visual display flags (`theme`, `includeStats`) — never embedding client-supplied bio text or reading counts inside URL tokens.
- **Design Rationale (`@rationale`)**:
  - Keeping profile card share URLs free of serialized user claims allows stateless server `/api/profiles/card` renders to verify visibility toggles and live scholar metadata directly against public Supabase rows (ADR-033).
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/u/[username]/layout.tsx`](<../../src/app/(app)/u/[username]/layout.tsx>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/profiles/card/profile-card-render.ts`](../../src/app/api/profiles/card/profile-card-render.ts), [`src/app/api/profiles/card/route.ts`](../../src/app/api/profiles/card/route.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/profile-card-export.test.ts`](../../src/lib/profile-card-export.test.ts) (6 tests)

#### [`src/lib/public-profile-queries.ts`](../../src/lib/public-profile-queries.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Strictly isomorphic Supabase public scholar profile, reading habit RPC (`get_public_profile_by_username`, `get_public_reading_habits`), handle regex/normalization (`VALID_HANDLE_REGEX`, `normalizeScholarHandle`, `isValidScholarHandle`), and shelf visibility helpers (`PUBLIC_PROFILE_SUMMARY_COLUMNS`, `PUBLIC_PROFILE_FULL_COLUMNS`, `MAX_PUBLIC_PINNED_BOOKPLATES`, `resolveShelfVisibilityFlags`, `isPublicShelfEligible`, `fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep zero `next/cache` or server-only LRU imports so browser and Edge/SSR callers share identical validation, use `get_public_profile_by_username` RPC-first with escaped `.ilike()` (`escapePostgrestIlikePattern`) and exact lowercase equality checks (`ADR-033` anti-enumeration), clamp public bookplate queries cleanly to `MAX_PUBLIC_PINNED_BOOKPLATES`, and enforce optional `timeoutMs` `AbortSignal` bounds across both profile and reading-habit (`get_public_reading_habits`) RPCs as well as table fallbacks.
- **Design Rationale (`@rationale`)**:
  - Sharing one dependency-free query and handle-validation module prevents SSR vs. client drift on `/u/[username]` and `/api/profiles/card` without triggering client-to-server Next.js bundle violations.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/profiles/card/route.ts`](../../src/app/api/profiles/card/route.ts), [`src/app/api/profiles/revalidate/route.ts`](../../src/app/api/profiles/revalidate/route.ts), [`src/hooks/usePublicScholarProfile.ts`](../../src/hooks/usePublicScholarProfile.ts))
- **Cross-Boundary Coupling**: DB Tables: `public.profiles`, `public.user_reading_habits` · RPCs: `public.get_public_profile_by_username()`, `public.get_public_reading_habits()`
- **Test Contract**: [`src/lib/public-profile-queries.test.ts`](../../src/lib/public-profile-queries.test.ts) (4 tests)

#### [`src/lib/r2-client.ts`](../../src/lib/r2-client.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Server-only Cloudflare R2 S3-compatible AWS SigV4 fetch, HEAD existence check, bounded archive stream (`books/<id>.epub`, `books/<id>.html.zip`), and gzip decompression client for private book texts (`books/<id>.txt.gz`) and cover artwork (`covers/<id>.jpg`).
- **Behavioral Invariants (`@invariant`)**:
  - Never expose `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, or `R2_SECRET_ACCESS_KEY` to client bundles, validate `accountId` and `bucket` identifiers before URL construction, enforce `isAllowedR2EndpointUrl()` and `redirect: 'manual'` on all outbound R2 requests, cancel unconsumed `GET` response bodies (`cancelUnreadBody`) on rejected status/HTML/size exits to prevent Undici socket leaks, keep `externalSignal` active alongside per-chunk `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS` (`20s`) / `R2_STREAM_IDLE_TIMEOUT_MS` (`15s`) guards inside `fetchR2BookArchiveStream` and `fetchR2BookTextStream` (releasing `payloadRef`, timers, and abort listeners on close, error, or cancel), and bound streamed cover payloads (`MAX_R2_COVER_BYTES` with `0xFF 0xD8 0xFF` JPEG magic-byte verification), gzip decompression output (`MAX_R2_BOOK_BYTES` via `gunzipBounded` pre-header validation before chunked `64 KiB` `ReadableStream` output in `fetchR2BookTextStream`), dictionary prefix shards (`MAX_R2_DICTIONARY_SHARD_BYTES` with strict `/^[a-z]{1,2}$/` prefix validation and plain-object JSON checking in `fetchR2DictionaryShard`), and streamed EPUB/HTML-ZIP archives (`MAX_R2_ARCHIVE_BYTES` with `PK\x03\x04` magic-byte pre-validation).
  - Return explicit `'unconfigured'` status when `R2_*` credentials are absent so local unconfigured environments fail closed predictably (`404`/`503`) without unhandled configuration errors or Project Gutenberg fallbacks, and emit sanitized structured JSON error diagnostics (`reason`, `upstreamStatus`) without logging signed URLs or credentials.
- **Design Rationale (`@rationale`)**:
  - Using built-in `node:crypto` AWS Signature V4 signing and bounded `node:zlib` `gunzip` keeps R2 reads completely dependency-free, fast on serverless Node runtimes, and resilient against decompression bombs or open redirects.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/cover-asset.ts`](../../src/app/api/books/content/cover-asset.ts), [`src/app/api/books/content/route.ts`](../../src/app/api/books/content/route.ts), [`src/app/api/dictionary/route.ts`](../../src/app/api/dictionary/route.ts))
- **Cross-Boundary Coupling**: Env Vars: `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_SECRET_ACCESS_KEY`
- **Test Contract**: [`src/lib/r2-client.test.ts`](../../src/lib/r2-client.test.ts) (20 tests)

#### [`src/lib/rate-limiter.ts`](../../src/lib/rate-limiter.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Route-mode-scoped sliding-window rate limiters (`booksApiRateLimiter`, `catalogTaxonomiesRateLimiter`, `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `dictionaryRateLimiter`, `profileCardRateLimiter`, `profileDirectoryRateLimiter`, `profileRevalidateRateLimiter`, `authCallbackRateLimiter`, `clientErrorsRateLimiter`) anchored on `globalThis`.
- **Behavioral Invariants (`@invariant`)**:
  - Anchor singleton limiters (`booksApiRateLimiter`, `catalogTaxonomiesRateLimiter`, `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `dictionaryRateLimiter`, `profileCardRateLimiter`, `profileDirectoryRateLimiter`, `profileRevalidateRateLimiter`, `authCallbackRateLimiter`, `clientErrorsRateLimiter`) on `globalThis` with bounded `maxKeys` capacity, MRU retention for active keys, and throttled `pruneStaleRecords` eviction (`>= 10_000ms` at capacity before O(1) oldest-key fallback) to prevent unbounded memory growth.
  - Keep `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `dictionaryRateLimiter`, `booksApiRateLimiter`, `catalogTaxonomiesRateLimiter`, `profileCardRateLimiter`, `profileDirectoryRateLimiter`, `profileRevalidateRateLimiter`, `authCallbackRateLimiter`, and `clientErrorsRateLimiter` buckets isolated so taxonomy, cover, card, dictionary, contextless probe, profile-directory, profile-revalidation, auth-callback, or client-error bursts never starve verified reader text or catalog search requests.
- **Design Rationale (`@rationale`)**:
  - Zero-dependency `globalThis` persistence preserves quota tracking across hot reloads and warm serverless invocations without requiring external Redis infrastructure.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 12 runtime, 0 type-only ([`src/app/api/books/content/route.ts`](../../src/app/api/books/content/route.ts), [`src/app/api/books/route.ts`](../../src/app/api/books/route.ts), [`src/app/api/books/taxonomies/route.ts`](../../src/app/api/books/taxonomies/route.ts), [`src/app/api/books/translations/route.ts`](../../src/app/api/books/translations/route.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/rate-limiter.test.ts`](../../src/lib/rate-limiter.test.ts) (11 tests)

#### [`src/lib/reader-annotator.ts`](../../src/lib/reader-annotator.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Canonical text span matching (`findAllCanonicalTextSpans`), canonical speech-sentence matching & slice splitting (`resolveHighlightedSentenceSpan`, `splitSliceWithSpeechRange`), reflow page lookup (`resolveReflowedChapterPage`), Spoiler Shield visibility predicates (`resolveSpoilerShieldBoundary`, `isFellowAnnotationVisibleUnderShield`), dual-band self+fellow overlap interval slicing, and highlight reconciliation utilities (re-exporting pure word/sentence/paragraph boundary helpers from `src/lib/reader-selection-bounds.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Execute an `O(N)` exact `indexOf` fast path first before falling back to `buildCanonicalIndexMap` (`--` <-> `—`, `_italic_`, whitespace, curly <-> straight quote equivalence, backed by `Int32Array` index buffers and a bounded `6`-entry FIFO cache for inputs `<= 2,000,000` chars cleared via `clearCanonicalIndexMapCache()`) so saved annotations, bookmarks, and spoken sentence spans remain resilient across typography updates.
  - Slice overlapping personal and fellow marginalia into non-overlapping `AnnotationSpan` segments while filtering PII (`isFellowAnnotation`) cleanly, honoring `priorityAnnotationId` precedence during live crop previews, and delegating word-aligned selection clamping within `[MIN_ADJUSTED_SELECTION_LENGTH, MAX_ADJUSTED_SELECTION_LENGTH]` to `src/lib/reader-selection-bounds.ts`.
- **Design Rationale (`@rationale`)**:
  - Character-index-mapped canonical search prevents annotation orphaning across reflow changes while delegating pure boundary snapping to a zero-import leaf module keeps interactive highlight resizing and Read Aloud spans deterministic, acyclic, and zero-DOM.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md), [ADR-019](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 20 runtime, 2 type-only ([`src/components/presentation/NotebookQuoteCard.tsx`](../../src/components/presentation/NotebookQuoteCard.tsx), [`src/components/presentation/notebook/NotebookExportModal.tsx`](../../src/components/presentation/notebook/NotebookExportModal.tsx), [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../../src/components/reader/EpubContentRenderer.tsx), [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx) *(type)*, [`src/hooks/reader/useReaderPageCurlController.ts`](../../src/hooks/reader/useReaderPageCurlController.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reader-annotator.test.ts`](../../src/lib/reader-annotator.test.ts) (34 tests)

#### [`src/lib/reader-bookmark-geometry.ts`](../../src/lib/reader-bookmark-geometry.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: DOM `Range` row-geometry engine measuring per-line bookmark placement (`extractRowTextFromElement`), duplicate-line reflow resolution (`resolveTextRowSpanInElement`), visible scroll-viewport source offset resolution (`resolveFirstVisibleSourceOffset`), and interactive highlight crop handle hit-testing (`resolveTextOffsetFromClientPoint`, `measureSelectionEndpointRects`).
- **Behavioral Invariants (`@invariant`)**:
  - Exclude injected `[data-testid="fellow-highlight-badge"]` DOM superscripts and `[data-epub-nonprose="true"]` SVG/MathML/image subtrees inside `collectContentTextSegments` (`TreeWalker`) so character offsets stay aligned with pure canonical page text (`buildSourceToDomOffsetMap`).
  - Binary-search rendered character bounding rectangles (`measureCharRect`), resolve vertical row-snapped drag points via visual line grouping (`DEFAULT_ROW_Y_TOLERANCE_PX`), resolve top-visible scroll offsets with a proportional layoutless fallback (`resolveFirstVisibleSourceOffset`), and disambiguate duplicate phrases on the same page by shortest row distance to `fallbackRow` with relative ratio tiebreaking.
- **Design Rationale (`@rationale`)**:
  - Separating pure DOM `Range` geometry from React components allows reflow-resilient multi-row bookmark snapping, scroll-aware Read Aloud anchors, and row-snapping crop handles to remain fast and deterministically unit-tested.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx), [`src/hooks/reader/useHighlightAdjustSession.ts`](../../src/hooks/reader/useHighlightAdjustSession.ts), [`src/hooks/reader/useReaderExitBookmark.ts`](../../src/hooks/reader/useReaderExitBookmark.ts), [`src/hooks/reader/useRowBookmarkController.ts`](../../src/hooks/reader/useRowBookmarkController.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reader-bookmark-geometry.test.ts`](../../src/lib/reader-bookmark-geometry.test.ts) (13 tests)

#### [`src/lib/reader-cloud-sync.ts`](../../src/lib/reader-cloud-sync.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Complete Supabase `reading_progress` synchronization, coalescing (`readerSyncController` via `createUserSyncController`), debounce scheduler (`scheduleDebouncedPositionSync`), write-only pre-sign-out batch flush (`executeFlushPendingPositions`), cloud clearing (`executeClearCloudReadingPosition`, `executeClearAllCloudVolumes`), fractional row-bookmark decoding, synthetic Page-1 ghost detection (`isGhostReadingPosition`, `isGhostCloudRow`), stored-resume (`hasMeaningfulReadingPosition`) vs. session-engagement (`isEngagedReadingPosition`) thresholds, cycle-free local pool lookup (`registerLocalBookPoolResolver`, `resolveLocalCachedBook`), and lifespan-preserving reconciliation for `public.reading_progress`.
- **Behavioral Invariants (`@invariant`)**:
  - Encode row bookmark offsets fractionally on `scroll_offset` (`page + row / 1000`) alongside reflow-anchored `bookmark_text`, coerce malformed numeric fields safely via `toFiniteNumber`, identify and purge empty Page-1 ghost rows cleanly via `isGhostReadingPosition` / `isGhostCloudRow` (preserving non-null `bookmark_text` rows via `.is('bookmark_text', null)`), paginate `reading_progress` pulls up to `READING_PROGRESS_MAX_ROWS` (`5000`) with duck-typed secondary `.order('book_id', { ascending: true })` tie-breaking while skipping destructive local-only pruning whenever the `5,000`-row cap truncates results, cancel pending `progressDebounceTimers` when a newer cloud bookmark is adopted (`clearPositionDebounceTimer`, `clearAllPositionDebounceTimers`), debounce routine position writes by `POSITION_SYNC_DEBOUNCE_MS` (`12_000ms`), select explicit slim `reading_progress` columns (no `select('*')`), clear uploaded IDs cleanly via `clearUploadedDirtyPositions`, record `deletedPositionBookIds` tombstones when `executeClearAllCloudVolumes` fails or runs offline, and flush pending dirty/debounced coordinates in one batch (`upsertReadingProgressBatch`) inside `executeFlushPendingPositions` without emitting writes when clean or offline.
  - Reject placeholder titles/authors (`hasAuthenticPositionTitle`, `hasAuthenticPositionAuthors`), coalesce reads via `readerSyncController` (`invalidateReaderSyncCooldown`), coalesce and guard single-book `executeRestoreReadingPositionFromCloud` behind offline/session/warm-controller checks (`PASSIVE_VIEW_SYNC_COOLDOWN_MS`), verify active cloud sessions ahead of mutations, reuse authentic local bookshelf/favorite/recent or `FEATURED_HERO_BOOKS` metadata in memory (`resolveLocalCachedBook`) before hydrating lean `public.reading_progress` rows from `public.books` (`fetchCatalogBooksByIds`), and keep embedded contributor lifespans (`hasEmbeddedLifespans`) during cloud merges (`extractVerifiedAuthors`).
- **Design Rationale (`@rationale`)**:
  - Extracting batched cloud sync, debounce timers, and zero-cycle metadata hydration into `reader-cloud-sync.ts` protects reading coordinates across reloads and clean logouts while preventing `HTTP 451` lifespan regressions and redundant metadata writes.
- **Governing Decisions (`@adr`)**: [ADR-014](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 8 runtime, 2 type-only ([`src/hooks/reader/useContinueReadingLedger.ts`](../../src/hooks/reader/useContinueReadingLedger.ts), [`src/hooks/reader/useReaderBookIdentity.ts`](../../src/hooks/reader/useReaderBookIdentity.ts), [`src/hooks/reader/useReaderHabitTelemetry.ts`](../../src/hooks/reader/useReaderHabitTelemetry.ts), [`src/hooks/reader/useReaderSession.ts`](../../src/hooks/reader/useReaderSession.ts), [`src/hooks/reader/useReaderExitBookmark.ts`](../../src/hooks/reader/useReaderExitBookmark.ts) *(type)*, [`src/lib/reader-session-coordinates.ts`](../../src/lib/reader-session-coordinates.ts) *(type)*, …)
- **Cross-Boundary Coupling**: DB Tables: `public.reading_progress`
- **Test Contract**: [`src/lib/reader-cloud-sync.test.ts`](../../src/lib/reader-cloud-sync.test.ts) (8 tests)

#### [`src/lib/reader-selection-bounds.ts`](../../src/lib/reader-selection-bounds.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure zero-DOM, zero-import text selection boundary engine (`snapOffsetToWordBoundary`, `stepSelectionBoundaryByWord`, `expandSpanToSentenceBounds`, `expandSpanToParagraphBounds`) and canonical length limits (`MIN_ADJUSTED_SELECTION_LENGTH`, `MAX_ADJUSTED_SELECTION_LENGTH`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep adjusted selection ranges word-aligned without slicing words mid-syllable, honor literary abbreviations (`Mr.`, `Dr.`, `U.S.`, ellipses `...`) and closing quote/parenthetical wrappers during sentence scans, break cleanly on `\n\n` paragraph boundaries, and clamp every stepped or expanded span strictly within `[MIN_ADJUSTED_SELECTION_LENGTH, maxLength]`.
- **Design Rationale (`@rationale`)**:
  - Separating pure character-offset boundary math into a zero-import leaf module prevents circular imports with canonical span search in `reader-annotator.ts` and lets highlight resizing UI and unit tests share deterministic rules with zero DOM coupling.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md), [ADR-019](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/lib/reader-annotator.ts`](../../src/lib/reader-annotator.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reader-selection-bounds.test.ts`](../../src/lib/reader-selection-bounds.test.ts) (10 tests)

#### [`src/lib/reader-session-coordinates.ts`](../../src/lib/reader-session-coordinates.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure zero-React, zero-Zustand Reader coordinate resolution and persistence-decision helpers (`maxReadingCoordinate`, `resolveSavedCoordinateForChapters`, `buildResumeNoticeFromResolved`, `shouldAdoptIncomingReadingPosition`, `resolveChapterPages`, `resolveAdjacentPagePreviews`, `alignPageToSpreadStart`, `resolveSpreadPair`, `computeVolumeProgress`, `computeNextPinnedBookmark`, `computePageTurnDirection`, `resolvePageJumpTarget`, `evaluateReadingPositionPersistence`) plus shared session coordinate types (`ResumeNotice`, `ReaderAdjacentPagePreview`, `ReadingCoordinate`, `PinnedBookmarkCoordinate`, `SpreadPair`).
- **Behavioral Invariants (`@invariant`)**:
  - Resolve saved positions via `resolveReflowedChapterPage` when `bookmarkText` shifts pages across font/viewport reflows; clamp out-of-bounds chapter/page indices cleanly; snap chapter-aligned odd/even spread coordinates deterministically (`alignPageToSpreadStart`, `resolveSpreadPair`) without altering virtual page boundaries; evaluate timestamp + `bookmarkText`-enrichment adoption deterministically without mutating refs; derive read-only `prevPagePreview`/`nextPagePreview` slices purely in memory; and compute exact persistence dedup payloads preserving `lastReadAt` on unchanged restores so `useReaderSession.ts` remains a thin React effect/store adapter.
- **Design Rationale (`@rationale`)**:
  - Moving pure coordinate math, spread alignment, preview slicing, bookmark state transitions, and persistence deduplication out of `useReaderSession.ts` decouples business rules from React hooks/Zustand stores and enables comprehensive unit testing with zero hook rendering overhead.
- **Governing Decisions (`@adr`)**: [ADR-003](../decisions/adr-001-035.md), [ADR-014](../decisions/adr-001-035.md), [ADR-058](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/reader/useReaderSession.ts`](../../src/hooks/reader/useReaderSession.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reader-session-coordinates.test.ts`](../../src/lib/reader-session-coordinates.test.ts) (8 tests)

#### [`src/lib/reading-analytics.ts`](../../src/lib/reading-analytics.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure domain calculators for consecutive streaks (`calculateStreak`), duration formatting (`formatReadingDuration`), deduplicated completed counts (`calculateCompletedBooksCount`), and public sanctuary habit telemetry (`resolvePublicReadingHabits`).
- **Behavioral Invariants (`@invariant`)**:
  - Validate strictly `YYYY-MM-DD` local dates via `formatLocalDate`, honor yesterday's grace period before zeroing `currentStreak` while keeping `longestStreak >= currentStreak`, deduplicate finished + `>= 100%` progress IDs in `calculateCompletedBooksCount`, and never fabricate unconfigured goals (`annual_goal` <= 0) inside `resolvePublicReadingHabits`.
- **Design Rationale (`@rationale`)**:
  - Keeping streak math, completion deduplication, and public stats projection pure and timezone-local prevents UTC midnight off-by-one streak breaks and client/SSR sanctuary stat discrepancies.
- **Governing Decisions (`@adr`)**: [ADR-013](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 6 runtime, 1 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/hooks/usePublicScholarProfile.ts`](../../src/hooks/usePublicScholarProfile.ts), [`src/lib/public-profile-queries.ts`](../../src/lib/public-profile-queries.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reading-analytics.test.ts`](../../src/lib/reading-analytics.test.ts) (25 tests)

#### [`src/lib/reading-card-export.ts`](../../src/lib/reading-card-export.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client-side `1200x630` HTML5 Canvas reading card exporter, book-bound FNV-1a `?s=` share token codec (`encodeReadingCardShareToken`, `decodeReadingCardShareToken`, `buildReadingCardShareUrl`), and literary share copy builder.
- **Behavioral Invariants (`@invariant`)**:
  - Bind every `?s=` share token signature (`computeShareTokenSignature`) to the target `bookId` via `computeSaltedShareSignature` and enforce canonical unpadded Base64URL syntax without whitespace, quantized 5% `progress` buckets, and `1.1` section bounds when `incCode === '1'` during `decodeReadingCardShareToken`, render Canvas bookplates using neutral `ARCHIVE #<bookId>` badges (avoiding unlinked Project Gutenberg trademark stamps on standalone quote PNGs per `1.E.5`) and `SITE_CONFIG.SITE_HOST` in the footer, and emit canonical relative/origin-validated URLs via `buildReadingCardShareUrl`.
- **Design Rationale (`@rationale`)**:
  - Signing visual-only `?s=` reading card tokens to `bookId` prevents arbitrary OpenGraph spoofing across volumes while keeping share previews 100% stateless and cacheable.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>), [`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts), [`src/app/og/books/[file]/route.ts`](../../src/app/og/books/[file]/route.ts), [`src/components/reader/ReaderShareModal.tsx`](../../src/components/reader/ReaderShareModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/reading-card-export.test.ts`](../../src/lib/reading-card-export.test.ts) (10 tests)

#### [`src/lib/redirect-sanitizer.ts`](../../src/lib/redirect-sanitizer.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Open-redirect validator, canonical auth/share origin resolver, recovery/deletion callback classifiers, recovery query scrubber, and `/read/<id>` book share URL builder.
- **Behavioral Invariants (`@invariant`)**:
  - Force relative redirects through `sanitizeRedirectPath` (single leading `/`, rejecting control chars `[\u0000-\u001f\u007f]`, backslashes `\`, protocol-relative `//`, and WHATWG URL origin escapes), detect `recovery` / `confirm-deletion` routes cleanly via `isRecoveryRedirectPath` / `isConfirmDeletionRedirectPath`, and strip `recovery` params after consumption.
  - Normalize ephemeral Vercel preview hosts (`bookarium-*.vercel.app`) to canonical `SITE_CONFIG.SITE_URL` inside `resolveCanonicalAuthOrigin` / `resolveCanonicalShareOrigin` while allowing `localhost` / `127.0.0.1` only outside Vercel when running in non-production environments or with an unconfigured/local site URL.
- **Design Rationale (`@rationale`)**:
  - Prevents Open Redirect (`CWE-601`) including WHATWG tab/CR/LF stripping (`/%09/evil.com`) and stops Vercel Deployment Protection URLs from leaking into OAuth confirmation emails or public OpenGraph share links.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-035](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/app/(app)/auth/verify/page.tsx`](<../../src/app/(app)/auth/verify/page.tsx>), [`src/app/(public)/collections/[slug]/page/[page]/page.tsx`](<../../src/app/(public)/collections/[slug]/page/[page]/page.tsx>), [`src/app/(public)/genres/[slug]/page/[page]/page.tsx`](<../../src/app/(public)/genres/[slug]/page/[page]/page.tsx>), [`src/app/(public)/popular/page/[page]/page.tsx`](<../../src/app/(public)/popular/page/[page]/page.tsx>), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SITE_URL`, `NODE_ENV`
- **Test Contract**: [`src/lib/redirect-sanitizer.test.ts`](../../src/lib/redirect-sanitizer.test.ts) (15 tests)

#### [`src/lib/safe-storage.ts`](../../src/lib/safe-storage.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: SSR-safe, quota-resilient Zustand `StateStorage` wrapper (`safeLocalStorage`) around `window.localStorage`, quota-error emergency transient cache compaction + throttled `STORAGE_QUOTA_EXCEEDED_EVENT` warning dispatch, and client cookie HTTPS attribute helper (`resolveClientCookieSecureAttribute`).
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit to `null`/no-op whenever `typeof window === 'undefined'` and catch all `QuotaExceededError` / `SecurityError` browser exceptions cleanly without rethrowing; on quota errors run one non-destructive emergency compaction of rebuildable transient caches (`bookarium-extracted-passages-v1`, `bookarium-quote-enriched-books-v1`, legacy persisted `fellowAnnotations`) and retry `setItem` once before emitting a throttled (`60s`) `STORAGE_QUOTA_EXCEEDED_EVENT`; emit `; Secure` only on active `https:` browser origins so local HTTP development keeps functional cookies working.
- **Design Rationale (`@rationale`)**:
  - Node 22+ / Node 24 LTS emits warnings or `TypeError`s on bare `localStorage` access during SSR, while private browsing modes can throw synchronously on `getItem`/`setItem`.
- **Governing Decisions (`@adr`)**: [ADR-003](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/stores/useAccoladesStore.ts`](../../src/stores/useAccoladesStore.ts), [`src/stores/useAnnotationStore.ts`](../../src/stores/useAnnotationStore.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts), …)
- **Cross-Boundary Coupling**: Signals: emits `CustomEvent:bookarium:storage-quota-exceeded` · Storage/Cookies: `bookarium-annotations-storage`
- **Test Contract**: [`src/lib/safe-storage.test.ts`](../../src/lib/safe-storage.test.ts) (10 tests)

#### [`src/lib/scroll-utils.ts`](../../src/lib/scroll-utils.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Viewport-aware smooth scrolling (`smartScrollToContent`), grab/wheel horizontal scrolling (`attachHorizontalDragAndWheelScroll`), window drag listener lifecycle (`attachWindowDragListeners`), facade re-exports for reduced-motion scroll helpers and touch/pointer tab scrubbing (`tab-scrubber.ts`), and zero-drift `runPreservingScrollPosition`.
- **Behavioral Invariants (`@invariant`)**:
  - Guard all DOM APIs cleanly against SSR (`typeof window === 'undefined'`), downgrade `'smooth'` scrolling via `resolveAccessibleScrollBehavior` under `prefers-reduced-motion: reduce`, suppress trailing synthetic clicks after horizontal drag gestures via `hasDragged` inside `handleClickCapture` (while delegating touch/pointer tab scrubbing to `tab-scrubber.ts`), and restore pre-mutation vertical scroll synchronously and on `requestAnimationFrame` inside `runPreservingScrollPosition`.
- **Design Rationale (`@rationale`)**:
  - Standard `scrollIntoView` overshoots collection headers while dynamic card re-sorts trigger browser scroll jumps; preserving exact viewport coordinates keeps browsing and tab scrubbing jitter-free.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 22 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/accolades/ExLibrisBookplate.tsx`](../../src/components/accolades/ExLibrisBookplate.tsx), [`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx), [`src/components/compendium/CompendiumBottomDock.tsx`](../../src/components/compendium/CompendiumBottomDock.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/scroll-utils.test.ts`](../../src/lib/scroll-utils.test.ts) (19 tests)

#### [`src/lib/seo-hubs.ts`](../../src/lib/seo-hubs.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure client+server SEO discovery registry projecting `GENRE_FACETS` (`32` genres), `CATALOG_LANGUAGES` (`20` languages), `ERA_HUBS` (`6` historical eras), `POPULAR_HUB`, and verified `AuthorHubMatch` helpers into canonical URL slugs, page metadata templates, Footer collection anchors, primary book genre resolution, and BCP-47 OpenGraph locale mappings.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero network, database, or server-only imports so both client components (`Footer`, reader attribution) and Server Components (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/read/[id]`) share deterministic `slug`/`code` allowlists and bounded `MAX_HUB_PAGE` pagination; normalize unknown hub parameters safely to `null`.
- **Design Rationale (`@rationale`)**:
  - Centralizing indexable genre, reading-list, author, era, popular, and language hub definitions guarantees `sitemap.xml`, `robots.txt`, `BreadcrumbList` structured data, Footer links, and App Router pages stay 100% synchronized with `catalog-filters.ts` without cache-key or URL drift.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 31 runtime, 0 type-only ([`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(public)/authors/[slug]/page.tsx`](<../../src/app/(public)/authors/[slug]/page.tsx>), [`src/app/(public)/authors/page.tsx`](<../../src/app/(public)/authors/page.tsx>), …)
- **Cross-Boundary Coupling**: API Calls: `/og/site.png`
- **Test Contract**: [`src/lib/seo-hubs.test.ts`](../../src/lib/seo-hubs.test.ts) (8 tests)

#### [`src/lib/server-data-cache.ts`](../../src/lib/server-data-cache.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Reusable Next.js App Router `unstable_cache` helper providing cross-isolate server Data Caching with safe fallback when executing outside Next.js request/cache runtimes.
- **Behavioral Invariants (`@invariant`)**:
  - Never catch or suppress upstream data/network errors thrown inside the cached callback so transient DB or R2 outages are never cached cleanly across revalidation windows; only fall back to direct execution when Next.js `incrementalCache` runtime store is absent.
- **Design Rationale (`@rationale`)**:
  - Centralizing `unstable_cache` fallback handling prevents stale outage caching and avoids duplicating runtime guards across `/read/[id]` metadata lookups and dynamic `sitemap.xml` queries.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 6 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<../../src/app/(app)/u/[username]/profile-layout-utils.ts>), [`src/app/api/books/content/metadata-cache.ts`](../../src/app/api/books/content/metadata-cache.ts), [`src/app/sitemap.ts`](../../src/app/sitemap.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/server-data-cache.test.ts`](../../src/lib/server-data-cache.test.ts) (2 tests)

#### [`src/lib/server-error-reporter.ts`](../../src/lib/server-error-reporter.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Server-only, zero-dependency, Edge-compatible structured error logger (`reportServerError`), SSRF-safe webhook validator (`parseSafeAlertWebhookUrl`), path sanitizer (`stripPathQueryAndHash`), and per-isolate throttled webhook alert dispatcher anchored on `globalThis`.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero `node:*` imports so `src/proxy.ts`, `src/instrumentation.ts`, and all API Route Handlers share one runtime-safe reporter; strip query strings and fragments before logging paths; never serialize cookies, headers, user IDs, emails, or client IPs; validate `ERROR_ALERT_WEBHOOK_URL` strictly to HTTPS public hosts without embedded credentials (`parseSafeAlertWebhookUrl`); enforce hard per-isolate throttling (`<= 1` alert per `(event, route, reason)` per `15m`, `<= 3` alerts per `15m` globally, bounded `256`-entry `Map`, `1,500ms` timeout) scheduled via Next.js `after()` when inside a request scope.
- **Design Rationale (`@rationale`)**:
  - Centralizing sanitized server error logging and quota-proof webhook alerting eliminates silent `catch` blindness across Route Handlers, Proxy, and R2 streams on Vercel Hobby without introducing third-party SDKs, client bundle weight, or alert-storm CPU burn.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-085](../decisions/adr-085-092.md), [ADR-094](../decisions/adr-093-110.md)
- **AST Blast Radius**: 17 runtime, 0 type-only ([`src/app/api/books/content/cover-asset.ts`](../../src/app/api/books/content/cover-asset.ts), [`src/app/api/books/content/metadata-cache.ts`](../../src/app/api/books/content/metadata-cache.ts), [`src/app/api/books/content/route.ts`](../../src/app/api/books/content/route.ts), [`src/app/api/books/route.ts`](../../src/app/api/books/route.ts), …)
- **Cross-Boundary Coupling**: Env Vars: `ERROR_ALERT_WEBHOOK_URL`
- **Test Contract**: [`src/lib/server-error-reporter.test.ts`](../../src/lib/server-error-reporter.test.ts) (4 tests)

#### [`src/lib/server-rsc-nav.ts`](../../src/lib/server-rsc-nav.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Server-only App Router navigation header inspector isolating `next/headers` checks (`isClientSideNavigation`, `isServiceWorkerPrecacheRequest`) from client component bundles.
- **Behavioral Invariants (`@invariant`)**:
  - Read Next.js internal flight/prefetch headers (`rsc`, `next-router-state-tree`, `next-router-prefetch`, `accept`) and Service Worker precache marker (`x-bookarium-sw-precache: 1`) defensively inside `try/catch`, returning `false` outside active request scopes and never importing client-side modules.
- **Design Rationale (`@rationale`)**:
  - Keeping `next/headers` inside a dedicated server leaf lets layout and page utilities detect RSC transitions and lean SW shell warmups cleanly without failing `Pass 0.5` transitive client-to-server AST isolation checks.
- **Governing Decisions (`@adr`)**: [ADR-035](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/compendium/page.tsx`](<../../src/app/(app)/compendium/page.tsx>), [`src/app/(app)/page.tsx`](<../../src/app/(app)/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/(app)/u/[username]/layout.tsx`](<../../src/app/(app)/u/[username]/layout.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/server-rsc-nav.test.ts`](../../src/lib/server-rsc-nav.test.ts) (3 tests)

#### [`src/lib/session-device-parser.ts`](../../src/lib/session-device-parser.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: User-Agent browser/OS/device classifier and session payload normalizer supporting `get_active_sessions` device security cards.
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate ordered browser signatures (`Edge` / `Opera` / `Chrome` / `Safari` precedence) safely without throwing on malformed or null `User-Agent` strings, falling back cleanly to `'Browser session'` / `'unknown'`.
- **Design Rationale (`@rationale`)**:
  - Parsing UA strings purely from `userAgent` tokens lets `/account` display recognizable active-device rows without storing invasive fingerprinting metadata.
- **Governing Decisions (`@adr`)**: [ADR-072](../decisions/adr-066-079.md)
- **AST Blast Radius**: 1 runtime, 5 type-only ([`src/components/account/AccountActiveSessionsCard.tsx`](../../src/components/account/AccountActiveSessionsCard.tsx), [`src/components/account/AccountSecuritySection.tsx`](../../src/components/account/AccountSecuritySection.tsx) *(type)*, [`src/hooks/useAccountSecurityActions.ts`](../../src/hooks/useAccountSecurityActions.ts) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/session-device-parser.test.ts`](../../src/lib/session-device-parser.test.ts) (6 tests)

#### [`src/lib/share-card-primitives.ts`](../../src/lib/share-card-primitives.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Shared 1200x630 HTML5 canvas bookplate primitives, Light/Sepia/Dark archival color palettes, privacy-preserving Web Intent builders, and handle/book-salted Base64URL FNV-1a token codecs.
- **Behavioral Invariants (`@invariant`)**:
  - Constrain all client and server canvas geometry to `CARD_DIMENSIONS` (`1200x630`), validate Base64URL token envelopes strictly against `^[A-Za-z0-9_-]{8,64}$`, and bind FNV-1a integrity signatures to an explicit caller namespace (`computeSaltedShareSignature`).
- **Design Rationale (`@rationale`)**:
  - Centralizing palette definitions, word wrapping, archival border ornaments, Web Intent URL formatting, and Base64URL codecs prevents UI or cryptographic drift between book Reading Cards and Scholar Sanctuary Profile Cards.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 17 runtime, 0 type-only ([`src/app/(app)/compendium/layout.tsx`](<../../src/app/(app)/compendium/layout.tsx>), [`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/u/[username]/layout.tsx`](<../../src/app/(app)/u/[username]/layout.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/share-card-primitives.test.ts`](../../src/lib/share-card-primitives.test.ts) (5 tests)

#### [`src/lib/shelf-recommendations.ts`](../../src/lib/shelf-recommendations.ts)

- **Intended Scope (`@scope`)**: Pure keyless bookshelf taste-profile and client-side re-ranking engine (`deriveShelfTasteProfile`, `rankShelfRecommendations`, `MAX_SHELF_RECOMMENDATIONS`) mapping saved, favorite, rated, and read volumes to at most 2 canonical `GENRE_HUBS` `topicId`s and excluding already-known books locally.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero network, database, or store imports; map genre facets strictly through `resolvePrimaryGenreHubForBook` so outbound catalog fetches remain confined to the 32 canonical single-facet `topic=` keys (`32 × 4 = 128` global Edge CDN keys); dampen affinity for `<= 2★` ratings; exclude every saved, favorite, rated, finished, and currently-reading book ID client-side; cap same-author results at 2 per strip; and break score ties deterministically by `book.id ASC`.
- **Design Rationale (`@rationale`)**:
  - Computing affinity weights and exclusions strictly in the browser unlocks personalized "What to Read Next?" suggestions with zero AI API keys, zero new database tables, and near-100% shared Edge CDN cache hits.
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/bookshelf/BookshelfRecommendationsStrip.tsx`](../../src/components/presentation/bookshelf/BookshelfRecommendationsStrip.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/shelf-recommendations.test.ts`](../../src/lib/shelf-recommendations.test.ts) (3 tests)

#### [`src/lib/smart-search.ts`](../../src/lib/smart-search.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Order-independent multi-token fuzzy search (`foldSearchDiacritics`, `normalizeSearchText`, `extractSearchTokens`, `CLASSICAL_AUTHOR_TRANSLITERATION_GROUPS`, `expandSearchTokenVariants`, `matchesSmartSearch`, `filterBooksSmart`) paired with exact `#ID` volume query parsing (`parseBookIdSearchQuery`, `resolvePureBookIdSet`).
- **Behavioral Invariants (`@invariant`)**:
  - Treat only `#`-prefixed positive integer tokens capped at `MAX_ID_SEARCH_BATCH` as pure `#ID` queries in `parseBookIdSearchQuery` so unprefixed years (e.g. `"1984"`), mixed keyword queries, and invalid tokens fall back to Latin-ligature/diacritic-folded, transliteration-expanded multi-token text matching without partial-ID substring collisions.
- **Design Rationale (`@rationale`)**:
  - Sharing one client/URL `#ID` parser and NFD-normalized AND-matcher across Catalog API query promotion, Offline Catalog fallback, Bookshelf, Favorites, Bookmarks, Notebook, and Profile bio highlight pickers prevents divergent search semantics or numeric-title regressions.
- **Governing Decisions (`@adr`)**: [ADR-008](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/hooks/reader/useContinueReadingLedger.ts`](../../src/hooks/reader/useContinueReadingLedger.ts), [`src/hooks/useCatalogFilters.ts`](../../src/hooks/useCatalogFilters.ts), [`src/hooks/useOfflineCatalogFallback.ts`](../../src/hooks/useOfflineCatalogFallback.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/smart-search.test.ts`](../../src/lib/smart-search.test.ts) (25 tests)

#### [`src/lib/speech-utils.ts`](../../src/lib/speech-utils.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Pure Web Speech API voice ranking (`getVoiceQualityScore`, `sortVoicesByQuality`, `resolveBestVoice`, `selectBestLocalFallbackVoice`), clause-safe sentence-span segmentation (`MAX_SPEECH_UTTERANCE_CHARS`, `segmentTextIntoSentenceSpans`), and bookmark/scroll-aware Read Aloud start resolution (`resolveSpeechStartSentenceIndex`).
- **Behavioral Invariants (`@invariant`)**:
  - Never mutate the caller's `voices` array; prioritize voices passing language compatibility before engine quality tiers, demote `localService === false` cloud voices whenever offline, and honor `preferredVoiceURI` across compatible/sorted pools.
  - Segment raw prose into trimmed non-empty `SpeechSentenceSpan` records preserving canonical text + raw `{ start, end }` bounds, sub-splitting utterances exceeding `MAX_SPEECH_UTTERANCE_CHARS` (`240`) along natural clause boundaries to avoid Chromium's ~15s silent cutoff, and resolve start indices deterministically in strict priority order (active silk bookmark -> scroll viewport offset -> page start `0`).
- **Design Rationale (`@rationale`)**:
  - Deterministic voice scoring, raw offset preservation, and pure start-index resolution prevent robotic default narrators and keep Read Aloud anchored to bookmarks or visible lines without DOM coupling.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/account/AccountNarrationSubPanel.tsx`](../../src/components/account/AccountNarrationSubPanel.tsx), [`src/components/reader/SpeechVoiceAndSpeedControls.tsx`](../../src/components/reader/SpeechVoiceAndSpeedControls.tsx), [`src/hooks/reader/useReaderSpeech.ts`](../../src/hooks/reader/useReaderSpeech.ts), [`src/hooks/reader/useReaderSpeechOrchestrator.ts`](../../src/hooks/reader/useReaderSpeechOrchestrator.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/speech-utils.test.ts`](../../src/lib/speech-utils.test.ts) (12 tests)

#### [`src/lib/supabase/client.ts`](../../src/lib/supabase/client.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Browser Supabase SSR client factory plus shared Supabase config/cookie predicates and URL/User-Agent sanitization helpers consumed across browser, server, and Edge middleware Supabase clients.
- **Behavioral Invariants (`@invariant`)**:
  - Strip trailing `/rest/v*` suffixes and trailing slashes inside `sanitizeSupabaseUrl`, falling back to `https://placeholder.supabase.co` and `'placeholder-anon-key'` when env vars are unset so zero-API-key builds succeed.
  - Strip non-printable ASCII (`[^\x20-\x7e]`) and cap `sanitizeForwardedUserAgent` at `512` characters before forwarding client User-Agent headers in server-side Supabase Auth requests, and configure protocol-aware `cookieOptions.secure` on `createBrowserClient`.
- **Design Rationale (`@rationale`)**:
  - Header injection sanitization prevents malformed Auth session telemetry, while keyless placeholders maintain strict local offline parity without mandatory `.env` setup.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md)
- **AST Blast Radius**: 32 runtime, 1 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/auth/verify/page.tsx`](<../../src/app/(app)/auth/verify/page.tsx>), [`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/lib/catalog/book-hydrator.ts`](../../src/lib/catalog/book-hydrator.ts) *(type)*, …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NODE_ENV`
- **Test Contract**: [`src/lib/supabase/client.test.ts`](../../src/lib/supabase/client.test.ts) (5 tests)

#### [`src/lib/supabase/middleware.ts`](../../src/lib/supabase/middleware.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Edge Proxy session refresh helper (`updateSession`) synchronizing Supabase Auth cookies across SSR navigations without triggering redundant hourly `CLIENT_IP_SYNC` refreshes.
- **Behavioral Invariants (`@invariant`)**:
  - Short-circuit immediately when Supabase env vars or `SUPABASE_AUTH_COOKIE_PATTERN` cookies are absent, or when the local session cookie's expiration (`Math.min(expires_at, jwt.exp)` via `extractSupabaseSessionExpiresAtMs` so an unsigned `expires_at` cannot outlive the JWT `exp`) still has more than `SESSION_REFRESH_MARGIN_MS` (`90_000ms`) remaining; when near expiry, expired, or unparseable, call `supabase.auth.getSession()` instead of `getUser()` to perform a single refresh without a trailing discarded `/auth/v1/user` call, and ignore `setAll` calls containing solely empty cookie values (`Max-Age=0` deletion protection) so raced server refreshes never wipe active sessions.
  - Propagate rotated auth cookies with protocol-aware `secure` flags (`isHttpsRequest(request)`) without stamping `CLIENT_IP_SYNC` (which is reserved strictly for initial sign-in exchanges in `/auth/callback`), and swallow transient `supabase.auth.getSession()` network errors without blocking navigation.
- **Design Rationale (`@rationale`)**:
  - Concurrent SSR requests can race single-use Supabase refresh tokens; refusing empty cookie deletions preserves valid browser sessions while allowing explicit client sign-out to clear credentials deterministically.
- **Governing Decisions (`@adr`)**: [ADR-035](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/proxy.ts`](../../src/proxy.ts))
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`
- **Test Contract**: [`src/lib/supabase/middleware.test.ts`](../../src/lib/supabase/middleware.test.ts) (8 tests)

#### [`src/lib/supabase/server.ts`](../../src/lib/supabase/server.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Request-scoped Next.js Server Component & Route Handler Supabase SSR client factory.
- **Behavioral Invariants (`@invariant`)**:
  - Bind per-request `cookies()` getters/setters while enforcing protocol-aware `secure` cookie flags, catching `cookieStore.set` read-only throws inside Server Components, and forwarding only sanitized User-Agent headers (`sanitizeForwardedUserAgent`).
- **Design Rationale (`@rationale`)**:
  - Allows Server Components and `/auth/callback` route handlers to read authenticated Supabase sessions cleanly while preserving accurate multi-device session logs without crashing RSC renders.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/api/profiles/revalidate/route.ts`](../../src/app/api/profiles/revalidate/route.ts), [`src/app/auth/callback/route.ts`](../../src/app/auth/callback/route.ts))
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NODE_ENV`
- **Test Contract**: [`src/lib/supabase/server.test.ts`](../../src/lib/supabase/server.test.ts) (4 tests)

#### [`src/lib/sync-primitives.ts`](../../src/lib/sync-primitives.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Shared per-user cloud-sync coalescing (`coalesceInFlightByUser`), passive cooldown + dirty-rerun controller (`createUserSyncController`), bounded PostgREST pagination helper (`fetchPaginatedUserRows`), and cross-account-safe outbox flush engine (`flushTypedOutbox`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve identical Promise identity (`p1 === p2`) across overlapping per-user calls via `coalesceInFlightByUser`, export shared cycle-free `PASSIVE_VIEW_SYNC_COOLDOWN_MS` (`120_000ms`), bound trailing reruns via `MAX_DIRTY_RERUNS` when mutations arrive mid-flight (`dirtyUsers`) while notifying `onDirtyCapped` / invalidating passive cooldown whenever the cap interrupts pending work, bypass passive `minSyncIntervalMs` whenever pending local work exists, evict permanently failing SQLSTATE `22*`/`23*` poison-pill entries cleanly alongside cross-account outbox entries (`payload.user_id !== userId`) inside `flushTypedOutbox`, and retain transient/network failures for retry.
- **Design Rationale (`@rationale`)**:
  - Consolidating the 7 identical store sync cooldown/in-flight controllers and 2 outbox flushers eliminates duplicated state machines, closes cross-account/concurrency gaps in `useAnnotationStore.flushOutbox`, and decouples sibling stores from importing `useAuthStore.ts` purely for coalescing primitives.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 18 runtime, 0 type-only ([`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/AccountHabitsCard.tsx`](../../src/components/account/AccountHabitsCard.tsx), [`src/components/account/AccountSymposiumSection.tsx`](../../src/components/account/AccountSymposiumSection.tsx), [`src/hooks/reader/useReaderCloudSync.ts`](../../src/hooks/reader/useReaderCloudSync.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/sync-primitives.test.ts`](../../src/lib/sync-primitives.test.ts) (8 tests)

#### [`src/lib/sync-utils.ts`](../../src/lib/sync-utils.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Cross-store Supabase cloud synchronization coordinator (`syncAllStoresWithCloud`), pre-sign-out write flush coordinator (`flushAllPendingWritesBeforeSignOut`), and session-validity re-export hub.
- **Behavioral Invariants (`@invariant`)**:
  - Reject empty `userId` and coalesce overlapping pull/reconcile calls per `userId` via `coalesceInFlightByUser` so concurrent mount/focus events share one Promise identity (`p1 === p2`), and execute `flushAllPendingWritesBeforeSignOut(userId)` across all 7 synced stores (`useBookshelfStore.flushOutbox`, `useAnnotationStore.flushOutbox`, `useReaderStore.flushPendingPositions`, `useHabitsStore.flushPendingSync`, `useFellowshipStore.flushPendingSymposiumProgress`, `useAccoladesStore.flushPendingPinUpdates`, and `flushPendingPreferencesCloudSync` -> `useAuthStore.flushPendingProfileUpdates`) under `Promise.allSettled` while short-circuiting cleanly when clean or offline.
  - Verify an active authenticated cookie/session via `verifyActiveCloudSession` after awaiting `waitForActiveLocalStoreCleanup()` before dispatching PostgREST queries across the 7 syncable stores, gating post-settlement `fetchAllFellowAnnotations` on `hasReadableSymposiums` (`skipFellowAnnotations: true` during the parallel wave), and forwarding optional `PASSIVE_SYNC_COOLDOWN_MS` (`authMinSyncIntervalMs` / `minSyncIntervalMs`) cleanly when supplied.
- **Design Rationale (`@rationale`)**:
  - Without pre-sync token verification, stale tabs whose `sb-*-auth-token` cookies were cleared emit bursts of PostgreSQL `42501` RLS write violations and overwrite state with false empty `SELECT` arrays, while flushing debounced/queued writes strictly before voluntary `signOut()` prevents cross-device data loss without slowing clean logouts.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-035](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/sync-utils.test.ts`](../../src/lib/sync-utils.test.ts) (8 tests)

**Exported & Symbol-Level Contracts:**

| Symbol | Signature | Scope / Invariants / Rationale |
| :--- | :--- | :--- |
| `syncAllStoresWithCloud` | `(userId, options)` | **Scope**: Fans out unified 7-store cloud synchronization for a verified `userId`. **Invariants**: Must execute `waitForActiveLocalStoreCleanup()` and `verifyActiveCloudSession` inside the coalesced per-user flight before calling `syncWithCloud` / `fetchFellowshipData`. |

#### [`src/lib/tab-scrubber.ts`](../../src/lib/tab-scrubber.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Zero-dependency reduced-motion scroll helpers (`prefersReducedMotion`, `resolveAccessibleScrollBehavior`), pure touch-swipe and pointer-drag tab bar scrubber (`resolveScrubbedTabId`, `createTabScrubberHandlers`), and distance-graded responsive accordion tab sizing utilities (`getAccordionTabLabelClass`, `getAccordionTabFlexClass`) backing `EditorialUnderlineTabs` and re-exported by `src/lib/scroll-utils.ts`.
- **Behavioral Invariants (`@invariant`)**:
  - Guard all DOM and `matchMedia` APIs cleanly against SSR (`typeof window === 'undefined'`), resolve smooth scrolling to `'instant'` whenever `prefers-reduced-motion: reduce` matches (`resolveAccessibleScrollBehavior`), suppress trailing synthetic clicks after drag/scrub gestures (`onClickCapture`), preserve mobile (`< 640px`) 14px activation deadzone and 8px directional hysteresis without duplicate `document.body` overlays, and maintain backward-compatible facade exports in `scroll-utils.ts`.
- **Design Rationale (`@rationale`)**:
  - Extracting zero-dependency tab-scrubber physics lets `EditorialUnderlineTabs` drop general scroll helpers while retaining 1:1 API compatibility for existing facade consumers.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-081](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/ui/EditorialUnderlineTabs.tsx`](../../src/components/ui/EditorialUnderlineTabs.tsx), [`src/lib/scroll-utils.ts`](../../src/lib/scroll-utils.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/lib/tab-scrubber.test.ts`](../../src/lib/tab-scrubber.test.ts) (14 tests)

#### [`src/lib/utils.ts`](../../src/lib/utils.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Core presentation, R2 asset URL derivation, protocol sanitization, raster image magic-byte inspection, author/LCSH normalization, and Tailwind class-merge utilities.
- **Behavioral Invariants (`@invariant`)**:
  - Map missing and legacy Project Gutenberg cover hosts (`GUTENBERG_COVER_HOSTS`) to same-origin R2 endpoints (`buildR2CoverUrl`, `buildR2TextUrl`, `buildR2BookFormats`, `resolveBookCoverUrl`) for positive integer book IDs, restrict `resolveBookCoverUrl` to allowlisted relative asset paths (`/covers/<id>.<ext>`, `/icons/*`, `/images/*` without `..`), `https:` URLs, same-origin browser `blob:` URLs (`window.location.origin`), and raster base64 `data:` images (upgrading/falling back invalid paths, cross-origin/SSR `blob:`, SVG/HTML/cleartext/script URIs to R2 defaults), and fall back safely to R2 defaults inside `extractBookFormats`.
  - Detect authentic raster images (`JPEG`, `PNG`, `GIF`, `WebP`) via `detectRasterImageMimeType` and `isValidRasterImageBlob`; enforce strict protocol allowlisting inside `sanitizeBookFormatUrl` (permitting only `https:`, optional `blob:`, and same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` or `/covers/<id>.jpg` paths when `allowInternalContentPath` is set) while rejecting `javascript:`, `data:`, `vbscript:`, `//`, and unencrypted `http:` URLs; unify lineage/nobility suffix and lifespan handling in `formatAuthorName` and cover visual states in `getBookCoverStateClasses`.
- **Design Rationale (`@rationale`)**:
  - Eliminating runtime Gutenberg cover URLs, unverified non-raster cover payloads, and unsafe data/script URIs at the normalization boundary prevents browser mirror hotlinking, SVG/HTML content spoofing, and mixed-content/XSS URI injection across cards, shelves, bookmarks, and reader adapters.
- **Governing Decisions (`@adr`)**: [ADR-070](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 69 runtime, 0 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/asset-renders.ts`](../../src/app/api/books/content/asset-renders.ts), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/auth/TurnstileChallengePanel.tsx`](../../src/components/auth/TurnstileChallengePanel.tsx), …)
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`, `/covers/[file]`
- **Test Contract**: [`src/lib/utils.test.ts`](../../src/lib/utils.test.ts) (34 tests)
