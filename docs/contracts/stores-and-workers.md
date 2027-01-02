# System Contracts — Zustand Stores, Web Workers & Config/Type Contracts

[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)

> **Auto-Generated Contract Slice**: Compiled by [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js) (`npm run docs:contracts` / `npm run docs:sync`). Client Zustand state stores, off-thread Gutenberg Web Worker, design/routing configs, and canonical TypeScript models.

### Layer: State Stores (Zustand) (10 Contracted)

#### [`src/stores/useAccoladesStore.ts`](../../src/stores/useAccoladesStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Literary accolades unlock ledger, pending celebration queue, personal Ex-Libris showcase pinning (`MAX_PINNED_ACCOLADES = 3`), offline pin outbox sync, and write-only pre-sign-out flushing (`flushPendingPinUpdates`).
- **Behavioral Invariants (`@invariant`)**:
  - Cap showcased bookplates strictly at `MAX_PINNED_ACCOLADES` (`3`), attach non-blocking error handlers to background `evaluateAndUnlock` upserts, select explicit slim `user_accolades` columns (`accolade_id, unlocked_at, is_pinned` — omitting unused `id` and `metadata JSONB`), gate `accoladesSyncController.markSynced()` strictly on zero-error cloud upserts while preserving pending offline pin mutations (`pendingPinUpdates`) until flush succeeds (`flushPendingPinUpdates(userId)`), and coalesce sync via `accoladesSyncController` (`createUserSyncController`).
  - Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown via `accoladesSyncController` on explicit unlocks/pins (`invalidateAccoladesSyncCooldown`).
- **Design Rationale (`@rationale`)**:
  - Coalescing sync flights via `accoladesSyncController` and flushing `pendingPinUpdates` before sign-out prevents celebration loops or un-pinned showcase regressions when switching devices after offline milestones.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-030](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 5 runtime, 0 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/hooks/usePublicScholarProfile.ts`](../../src/hooks/usePublicScholarProfile.ts), [`src/lib/sync-utils.ts`](../../src/lib/sync-utils.ts), …)
- **Cross-Boundary Coupling**: DB Tables: `public.user_accolades` · Storage/Cookies: `bookarium-accolades-storage`
- **Test Contract**: [`src/stores/useAccoladesStore.test.ts`](../../src/stores/useAccoladesStore.test.ts) (13 tests)

#### [`src/stores/useAnnotationStore.ts`](../../src/stores/useAnnotationStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Personal Commonplace highlights/notes, Fellow Marginalia feed, chapter Spoiler Shield state, and delegated `user_annotations` outbox sync (`annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Prune flushed deletion `tombstones` after cloud delete confirmation while advancing `lastAnnotationSyncAt` so stale local tombstones never block restored annotations or resurrect remotely deleted highlights; persist strictly `{ annotations, outbox, tombstones (capped at MAX_PERSISTED_ANNOTATION_TOMBSTONES = 500), spoilerShieldEnabled }` via `partialize` and clear transient `fellowAnnotations`, `isFellowMarginaliaTruncated`, and `isSyncing` in `onRehydrateStorage` so synchronous `localStorage` never bloats past browser quota.
  - Enforce `MAX_ANNOTATION_TEXT_LENGTH` / `MAX_ANNOTATION_NOTE_LENGTH` bounds (plus `>= 2`-char trimmed selection minimum and no-op parity on `updateAnnotationSelection`), and delegate coalesced sync (`annotationSyncController` / `executeAnnotationCloudSync`), cross-account-safe outbox flushing (`annotationOutboxController` / `executeFlushAnnotationOutbox`), and `hasReadableSymposiums`-gated fellow marginalia fetches (`fellow-marginalia-sync.ts`) cleanly without circular dependencies.
- **Design Rationale (`@rationale`)**:
  - Separating persisted LWW `lastAnnotationSyncAt` anchors and delegating cloud/marginalia engines to dedicated modules prevents multi-device highlight divergence and redundant queries without bloating store code.
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 16 runtime, 21 type-only ([`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx), [`src/components/presentation/NotebookQuoteCard.tsx`](../../src/components/presentation/NotebookQuoteCard.tsx) *(type)*, [`src/components/presentation/NotebookView.tsx`](../../src/components/presentation/NotebookView.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: DB Tables: `public.user_annotations` · Storage/Cookies: `bookarium-annotations-storage`
- **Test Contract**: [`src/stores/useAnnotationStore.test.ts`](../../src/stores/useAnnotationStore.test.ts) (42 tests)

#### [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Authentication lifecycle, Cloudflare Turnstile forwarding, delegated profile/credential/session-challenge actions (`auth-profile-sync.ts`, `auth-credentials-actions.ts`), best-effort pre-sign-out write flush (`flushAllPendingWritesBeforeSignOut`), active session verification (`hasVerifiedCloudSyncSession`, `shouldVerifyCloudSession`, `verifyActiveCloudSession`), atomic fail-closed GDPR account deletion, minimized offline auth persistence, guest device wipe, and 4-layer Rule 9 parity.
- **Behavioral Invariants (`@invariant`)**:
  - Non-wipe `resetClientAuthState` teardown must clear all user collections (`customDefaults`, `customDefaultsUpdatedAt`, `speechVoiceURI`, `preferencesUpdatedAt`, plus `useThemeStore`/`useReaderStore` light baseline when `hadAuthenticatedUser` is true while leaving unauthenticated guest themes untouched), transient `sessionStorage` recovery keys (`bookarium_auto_heal_attempted`, `bookarium-chunk-reload-path`), and in-memory reader/catalog/palette LRU caches (`clearCanonicalIndexMapCache`, `clearClientCatalogHydrationCache`, `clearCoverPaletteCache`) BEFORE setting `user: null` while preserving IndexedDB `offline_books` and anonymous root `'/'` HTML (non-`_rsc` / non-`RSC: 1`) inside `bookarium-app-shell-*` Cache Storage, resetting reader and route shell warmups (`resetReaderShellWarmup`, `resetWarmedRouteShells`), clearing in-memory active session caches (`clearAccountSessionsCache`), and pruning sensitive/dynamic HTML/RSC (`/account*`, `/u/*`, `_rsc`, `RSC: 1`) entries; voluntary `signOut()` invokes best-effort `flushAllPendingWritesBeforeSignOut(user.id)` prior to auth session termination, inspects `{ error }` on `supabase.auth.signOut({ scope })`, and always falls back to `supabase.auth.signOut({ scope: 'local' })` when `{ scope: 'global' }` fails or throws so local `sb-*-auth-token` cookies are purged before `resetClientAuthState` runs in `finally` (and rethrows a descriptive error explaining whether local sign-out succeeded while remote revocation failed), whereas `deleteAccount()` invokes atomic `supabase.rpc('delete_current_user')` first without flushing writes and fails closed on any server error before canceling pending cloud debounce timers (`cancelAllPendingCloudDebounceTimers`), executing best-effort global revocation with a `{ scope: 'local' }` cookie-clearing fallback on failure, and invoking `resetClientAuthState({ wipeDeviceStorage: true })` (shared directly with zero server calls by guest `clearGuestDeviceData`, and broadcast to sibling open tabs via `BroadcastChannel('bookarium-sessions-sync')` `'device-wipe'`), resetting auth session/profile state alongside all 8 user/preference Zustand stores (`useJurisdictionStore` preserved), all consumed-recovery markers (`clearConsumedRecoveryMarker(null)`), registered TanStack Query caches (`registerQueryClientClearer`), localStorage keys/quote caches, cookies, `bookarium-app-shell-*` and legacy `'bookarium-covers-v1'` Cache Storage (`clearServiceWorkerAppShellCaches`), shell warmups (`resetReaderShellWarmup`, `resetWarmedRouteShells`), and IndexedDB in lockstep (`Rule 9`).
  - Persist `STORAGE_KEYS.PENDING_STORE_CLEANUP` synchronously across teardowns so interrupted reloads finish cleanup in `initializeAuth()` without affecting offline signed-in sessions or guest users, scope `pendingProfileUpdates` to `{ userId, patch }` so account switches never flush another user's offline edits, sanitize persisted `bookarium-auth-profile` user and profile payloads via `sanitizePersistedAuthUser` and `sanitizePersistedAuthProfile` (`auth-payload-utils.ts`, stripping `deletion_requested_at`), and await module-scoped `waitForActiveLocalStoreCleanup()` / `prepareStoreForAuthenticatedUser()` barriers across interactive sign-in, sign-up, `onAuthStateChange`, and cloud sync transitions so rapid account switches never overwrite fresh sessions or overlap stores.
  - Delegate profile sync (`get_own_profile()`, `profileSyncController = createUserSyncController()`, write-only `flushPendingProfileUpdates`, `sanitizeProfileUpdatePayload`) via `createAuthProfileActions` and credential/OTP/session/reauthentication actions (`requestPasswordReauthentication()`, progressive `nonce` forwarding in `updatePassword()`, `request_account_deletion_challenge()`, `verifyDeletionSession()`, Turnstile forwarding, `try/catch` error normalization in `requestAccountDeletion`) via `createAuthCredentialsActions`, sequence `onAuthStateChange` store cleanups with monotonic `authTransitionSeq` guards alongside active module cleanup awaits so stale sign-outs never clobber rapid sign-ins, skip redundant `fetchProfile()` on `TOKEN_REFRESHED` when `profile.id === user.id` and throttle other auth-event profile syncs via `AUTH_EVENT_PROFILE_COOLDOWN_MS` (`15_000ms`), seed `lastSessionCheckAtMs` and broadcast `'session-verified'` on clean `checkInitialUser()` resolution, coordinate live session validity checks (supporting optional `minCooldownMs`) across open tabs via `BroadcastChannel('bookarium-sessions-sync')` `'session-verified'` timestamps (`SESSION_VALIDITY_CHECK_COOLDOWN_MS = 300_000`), match auth cookies strictly against `SUPABASE_AUTH_COOKIE_PATTERN` (excluding PKCE `*-code-verifier` cookies), skip redundant `document.cookie` writes inside `syncAuthCookieHint`, and verify `verifyActiveCloudSession` strictly read-only/coalesced via `coalesceInFlight`.
- **Design Rationale (`@rationale`)**:
  - Ordering atomic `delete_current_user()` ahead of teardown eliminates partial-data wipes, pre-sign-out best-effort flushing preserves offline edits during clean logouts, minimizing `localStorage` payloads reduces PII exposure, and hydrating own preferences through `get_own_profile()` pairs with PostgreSQL column-level `profiles.preferences` locking.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 34 runtime, 4 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/components/account/AccountPublicProfileSection.tsx`](../../src/components/account/AccountPublicProfileSection.tsx), [`src/components/auth/AuthModal.tsx`](../../src/components/auth/AuthModal.tsx) *(type)*, [`src/components/auth/AuthPasswordFields.tsx`](../../src/components/auth/AuthPasswordFields.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: RPCs: `public.delete_current_user()` · Signals: emits `BroadcastChannel:bookarium-sessions-sync`, `CustomEvent:bookarium:auth-token-refreshed`; listens `BroadcastChannel:bookarium-sessions-sync` · Storage/Cookies: `bookarium-auth-hint`, `bookarium-auth-profile`, `bookarium-chunk-reload-path`, `bookarium-client-ip-sync`, `bookarium-extracted-passages-v1`, `bookarium-pending-store-cleanup`, `bookarium-quote-enriched-books-v1`, `bookarium_auto_heal_attempted` · Env Vars: `NODE_ENV`
- **Test Contract**: [`src/stores/useAuthStore.test.ts`](../../src/stores/useAuthStore.test.ts) (72 tests)

#### [`src/stores/useBookshelfStore.ts`](../../src/stores/useBookshelfStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Personal library state (saved volumes, queue, favorites, custom named shelves, ratings, statuses), tombstone tracking, and offline outbox orchestration.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve authentic contributor lifespans (`isPlaceholderAuthor`) and heal placeholder titles (`isPlaceholderTitle`, `"Volume #<id>"`) during `enrichSavedBooks` and `syncFavoriteBooks`, register the cycle-free in-memory lookup pool (`registerLocalBookPoolResolver`) for Reader cloud sync, sanitize persisted legacy Gutenberg covers to same-origin R2 routes locally (`sanitizeCatalogBookCover`), scrub retired bibliographic fields from persisted `outbox` and `cloudBookshelfItems` entries on rehydration (`sanitizeBookshelfOutboxAction`), strip transient `isSyncing` and multi-KB `quotes` (`stripPersistedCatalogBook`, preserving `subjects` and `bookshelves`) while capping tombstones at `MAX_PERSISTED_BOOKSHELF_TOMBSTONES` (`500`) in `partialize` / `onRehydrateStorage`, and retain IndexedDB `offline_books` whenever a removed book still exists on another shelf, in `favoriteBookIds`, or in active reading progress.
  - Route all Supabase persistence through `bookshelf-cloud-sync.ts` lean relational outbox queues (queueing `DELETE_BOOK` with `user_id` on failed `clearCustomShelfBooks` / `clearSavedBooks` / `toggleSaveBook` deletes and `DELETE_FAVORITE` on failed `clearFavoriteBooks` deletes, plus supporting numeric `toggleFavoriteBook` cloud/outbox upserts), prune confirmed deletion tombstones immediately on successful online deletes when `!bookshelfSyncController.isInFlight`, track `lastCurationSyncAt`, and invalidate passive mount cooldowns (`invalidateBookshelfSyncCooldown`, `PASSIVE_SYNC_COOLDOWN_MS`).
- **Design Rationale (`@rationale`)**:
  - Scoped IndexedDB retention prevents losing downloaded chapters while organizing multiple shelves, outbox + tombstone separation keeps offline edits deterministic across multi-device syncs, and stripping retired metadata columns from persisted outboxes keeps returning offline PWAs 100% compatible.
- **Governing Decisions (`@adr`)**: [ADR-003](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 30 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/account/SeasonalChallengesCard.tsx`](../../src/components/account/SeasonalChallengesCard.tsx), …)
- **Cross-Boundary Coupling**: DB Tables: `public.bookshelf_items`, `public.user_favorites` · Storage/Cookies: `bookarium-bookshelf-storage`
- **Test Contract**: [`src/stores/useBookshelfStore.test.ts`](../../src/stores/useBookshelfStore.test.ts) (57 tests)

#### [`src/stores/useFellowshipStore.ts`](../../src/stores/useFellowshipStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Reader Circle 1-on-1 fellowship state, per-volume Literary Symposium dual-reading sessions, persisted milestone dismissals (`MAX_DISMISSED_SYMPOSIUM_MILESTONES`), delegated CRUD mutations (`fellowship-mutations.ts`), and delegated offline/debounced symposium progress sync (`fellowship-cloud-sync.ts`).
- **Behavioral Invariants (`@invariant`)**:
  - Delegate cloud reconciliation (`executeFetchFellowshipData`), debounced progress uploads (`executeSyncSymposiumProgress`), write-only pre-sign-out flushes (`flushPendingSymposiumProgress` -> `executeFlushPendingSymposiumProgress`) cleanly to `src/lib/fellowship-cloud-sync.ts`, and Circle/Symposium CRUD mutations (`createFellowshipMutations`) cleanly to `src/lib/fellowship-mutations.ts`, incrementing `fellowshipStateEpoch` and clearing `dismissedSymposiumMilestones` inside `clearFellowshipState()` so stale optimistic rollbacks never clobber post-teardown state.
  - Write strictly normalized relational participant IDs to `reader_circles` and `symposium_sessions` (zero duplicated username/display_name columns), validate all participant IDs via `isSafePostgrestFilterId()` before `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit and network error surfacing, return `{ error }` and apply surgical entity-scoped `fellowshipStateEpoch`-guarded functional rollbacks on DB write or transport failures, hydrate live scholar handles and `isPublic` visibility via `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow` (`AcceptedFellowSummary.isPublic`), keep `getPendingInviteCount` strictly incoming-only for notification dots, persist monotonic 25%-bucket `dismissedSymposiumMilestones` FIFO-capped at `MAX_DISMISSED_SYMPOSIUM_MILESTONES` (`100`) inside `bookarium-fellowship-storage`, and derive consistent active/pending book companion labels via `resolveBookSymposiumState`.
- **Design Rationale (`@rationale`)**:
  - Delegating coalesced RPC sync, debounced symposium uploads, and CRUD mutations keeps `useFellowshipStore.ts` lean and auditable around persisted state, selectors, and epoch ownership.
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-069](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 29 runtime, 1 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/AccountSymposiumSection.tsx`](../../src/components/account/AccountSymposiumSection.tsx), [`src/components/account/symposium/FellowshipInvitationsSubTab.tsx`](../../src/components/account/symposium/FellowshipInvitationsSubTab.tsx), [`src/lib/fellowship-mutations.ts`](../../src/lib/fellowship-mutations.ts) *(type)*, …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-fellowship-storage`
- **Test Contract**: [`src/stores/useFellowshipStore.test.ts`](../../src/stores/useFellowshipStore.test.ts) (24 tests)

#### [`src/stores/useHabitsStore.ts`](../../src/stores/useHabitsStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Reading streak telemetry (`MIN_STREAK_DURATION_SECONDS = 300`), daily activity calendar, annual reading goal tracking, unified immersion counters (`recordImmersionDuration`), and write-only pre-sign-out sync flushing (`flushPendingSync`).
- **Behavioral Invariants (`@invariant`)**:
  - Require `>= 300` active daily immersion seconds to unlock a streak day, validate and clamp calendar entries as strict `YYYY-MM-DD` strings bounded to `MAX_ACTIVE_STREAK_DATES` (`5000`, matching `chk_habits_active_dates_bounds`) via `filterValidIsoDates` before native PostgreSQL `DATE[]` upserts, track un-synced `pendingReadingSeconds` / `pendingListeningSeconds` deltas and `lastHabitsSyncAt` so initial guest syncs use `Math.max(local, remote)` while post-sync multi-device immersion totals merge additively without double-counting, reconcile `(annualGoal, annualGoalYear)` together via LWW (`goalUpdatedAt`) clamped to `[MIN_ANNUAL_GOAL_YEAR, MAX_ANNUAL_GOAL_YEAR]` (`1970..2100`), coalesce syncs via `habitsSyncController` (`createUserSyncController`), and skip redundant `user_reading_habits` upserts when `isRemoteAlreadyConverged` or `isPassiveDefaultRow` holds.
  - Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown via `habitsSyncController` whenever debounce timers or dirty updates are pending, batch routine immersion duration cloud flushes on a leading `HABITS_CLOUD_SYNC_DEBOUNCE_MS` (`300_000ms`) window while flushing streak-day unlocks quickly (`HABITS_STREAK_UNLOCK_DEBOUNCE_MS = 2_000ms`), select explicit slim `user_reading_habits` columns (no `select('*')`), flush pending edits cleanly on voluntary sign-out or exit via `flushPendingSync(userId)`, and reset timers cleanly on factory resets.
- **Design Rationale (`@rationale`)**:
  - Skipping converged no-op upserts cuts redundant Postgres writes across navigation/account mounts while `habitsSyncController` coalescing, pre-sign-out flushing, and strict ISO date filtering protect native `DATE[]` storage against malformed or lost telemetry.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 7 runtime, 1 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/AccountHabitsCard.tsx`](../../src/components/account/AccountHabitsCard.tsx), [`src/hooks/usePublicScholarProfile.ts`](../../src/hooks/usePublicScholarProfile.ts), [`src/lib/accolades-engine.ts`](../../src/lib/accolades-engine.ts) *(type)*, …)
- **Cross-Boundary Coupling**: DB Tables: `public.user_reading_habits` · Storage/Cookies: `bookarium-habits-storage`
- **Test Contract**: [`src/stores/useHabitsStore.test.ts`](../../src/stores/useHabitsStore.test.ts) (23 tests)

#### [`src/stores/useJurisdictionStore.ts`](../../src/stores/useJurisdictionStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Client-side regional copyright jurisdiction state (`country`, `rule`, `overrideCountry`) synchronized with `bookarium-geo-country` cookie context.
- **Behavioral Invariants (`@invariant`)**:
  - Normalize every ISO country code through `normalizeCountryCode`, resolve initial territory synchronously from `GEO_COOKIE_NAME` (or dev timezone / `'US'` default), and recompute `rule` via `getJurisdictionRule`.
  - Never persist `overrideCountry` across reloads or allow stale cookie drift to bypass copyright gating.
- **Design Rationale (`@rationale`)**:
  - Synchronous initial country resolution avoids client hydration flicker on regional availability badges while matching server edge-proxy `bookarium-geo-country` headers.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-042](../decisions/adr-036-065.md), [ADR-044](../decisions/adr-036-065.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/BookshelfRack.tsx`](../../src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/EditorialQuoteSection.tsx`](../../src/components/presentation/EditorialQuoteSection.tsx), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-geo-country` · Env Vars: `NODE_ENV`
- **Test Contract**: [`src/stores/useJurisdictionStore.test.ts`](../../src/stores/useJurisdictionStore.test.ts) (9 tests)

#### [`src/stores/usePreferencesStore.ts`](../../src/stores/usePreferencesStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Persisted UI/accessibility preferences (`stickyScrollEnabled`, `exitBookmarkReminderEnabled`, Web Speech narration voice/rate settings, device-local `offlineStorageLimitMb`, library browsing defaults `bookshelfViewMode`/`catalogViewMode`/`catalogPageSize`/`compendiumBrowseMode`/`compendiumPageSize`), saved user `customDefaults` snapshot, `customDefaultsUpdatedAt`, and `preferencesUpdatedAt` watermarks.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `FACTORY_PREFERENCES` alignment for sticky scroll, exit bookmark reminder, TTS settings (`speechVoiceURI` kept strictly device-local so OS Web Speech URIs never collide across devices), device-local `singleKeyShortcutsEnabled` (default `true`, WCAG 2.1.4 opt-out for single-key `/`), library browsing defaults (`bookshelfViewMode`, `catalogViewMode`, `catalogPageSize`, `compendiumBrowseMode`, `compendiumPageSize`), and device-local `DEFAULT_OFFLINE_STORAGE_LIMIT_MB` (`250` MiB; presets `100 | 250 | 500 | 1024 | 2048 | null`, legacy `50` preserved in union), and reset every field to factory defaults on `resetAllPreferencesStore()` during account deletion (`Rule 9`).
  - Coordinate cross-store preset capture/restore and Supabase `profiles.preferences` JSONB sync exclusively through `src/lib/preferences-sync.ts` (keeping `offlineStorageLimitMb`, `speechVoiceURI`, and `singleKeyShortcutsEnabled` strictly device-local and excluded from `ScholarPreferencesSnapshot`).
- **Design Rationale (`@rationale`)**:
  - Separating durable user presets and audio settings from volatile reader positions ensures full `clearLocalUserStores({ wipeDeviceStorage: true })` local erasure parity across all 8 user/preference stores plus auth session state (preserving `useJurisdictionStore`) without cross-store cycles.
- **Governing Decisions (`@adr`)**: [ADR-009](../decisions/adr-001-035.md), [ADR-018](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 13 runtime, 1 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/OfflineStorageLimitCard.tsx`](../../src/components/account/OfflineStorageLimitCard.tsx), [`src/components/account/AccountLibraryDefaultsSubPanel.tsx`](../../src/components/account/AccountLibraryDefaultsSubPanel.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-navigation-preferences`
- **Test Contract**: [`src/stores/usePreferencesStore.test.ts`](../../src/stores/usePreferencesStore.test.ts) (10 tests)

#### [`src/stores/useReaderStore.ts`](../../src/stores/useReaderStore.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader persisted typography/theme/page-turn/layout state (`pageTransition`, `isPageTransitionCustomized`, `pageLayout`), reflow-safe reading positions, silk row-bookmark persistence, and delegated `reading_progress` cloud reconciliation (`reader-cloud-sync.ts`) with pre-sign-out write flushing (`flushPendingPositions`).
- **Behavioral Invariants (`@invariant`)**:
  - Suppress and scrub synthetic `0%` Page-1 ghost coordinates (`isGhostReadingPosition`) from local dirty tracking and cloud writes while preserving explicit user `'finished'` statuses, resolve hardware-tier baseline transitions cleanly inside `useHydratedReader()` / `useHydratedReaderAppearance()` (`resolveDefaultPageTransition` when uncustomized), validate `pageLayout` strictly to `'single' | 'spread'` (defaulting to `'single'`), exclude transient `isOpen` / `isMobileTrayOpen` flags and multi-KB `currentBook.quotes` while capping `deletedPositionBookIds` at `MAX_PERSISTED_POSITION_TOMBSTONES` (`500`) in `partialize` / `onRehydrateStorage`, and normalize persisted `readingPositions[*].coverUrl` away from legacy Gutenberg URLs (`resolveBookCoverUrl`) during save, enrichment, and rehydration.
  - Track dirty edits via `dirtyPositionBookIds`, forward cloud sync (`executeReaderCloudSync`), debounced position uploads (`scheduleDebouncedPositionSync`), write-only pre-sign-out flushes (`flushPendingPositions` -> `executeFlushPendingPositions`), cloud clearing (`executeClearCloudReadingPosition`, `executeClearAllCloudVolumes`), and cold-device `fetchCatalogBooksByIds` hydration cleanly to `src/lib/reader-cloud-sync.ts`, and never erase authentic contributor lifespans (`hasEmbeddedLifespans` / `isPlaceholderAuthor`) or replace authentic titles with placeholders.
  - Cancel pending debounce timers (`clearPositionDebounceTimer`, `clearAllPositionDebounceTimers`) whenever newer cloud bookmarks are adopted or stores reset so stale tabs cannot overwrite or resurrect cleared positions.
- **Design Rationale (`@rationale`)**:
  - Delegating multi-volume batching and conflict resolution to `reader-cloud-sync.ts` keeps `useReaderStore` concise while eliminating mount-reflow bookmark overwrites, runtime Gutenberg cover hotlinks, and sign-out position loss.
- **Governing Decisions (`@adr`)**: [ADR-003](../decisions/adr-001-035.md), [ADR-014](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-087](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 34 runtime, 35 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/account/SeasonalChallengesCard.tsx`](../../src/components/account/SeasonalChallengesCard.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx) *(type)*, [`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-reader-preferences`
- **Test Contract**: [`src/stores/useReaderStore.test.ts`](../../src/stores/useReaderStore.test.ts) (43 tests)

#### [`src/stores/useThemeStore.ts`](../../src/stores/useThemeStore.ts) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Global visual theme state (`light` Day Paper, `sepia` Cozy Coffee, `dark` Obsidian) with zero-flash SSR cookie synchronization (`STORAGE_KEYS.THEME`).
- **Behavioral Invariants (`@invariant`)**:
  - Mirror every local theme transition synchronously to `document.documentElement` classes (`dark` / `sepia`), `<meta name="theme-color">` (`#f9f8f6` light, `#0e1117` dark, `#2b1d16` sepia), and the protocol-aware `bookarium-theme-preference` cookie (with `{ writeCookie: false }` opt-out for cross-tab mirror updates) alongside Zustand `persist` storage.
  - Resolve client-persisted `dark`/`sepia` overrides inside `initializeTheme` without reverting explicit SSR non-light initializations.
- **Design Rationale (`@rationale`)**:
  - Synchronizing the theme cookie lets `src/app/(app)/layout.tsx` server-render the exact theme class on initial HTML response, guaranteeing 0.00 CLS and zero white-flash on dark/sepia loads.
- **Governing Decisions (`@adr`)**: [ADR-001](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md), [ADR-079](../decisions/adr-066-079.md)
- **AST Blast Radius**: 15 runtime, 8 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/auth/TurnstileWidget.tsx`](../../src/components/auth/TurnstileWidget.tsx), [`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>) *(type)*, [`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-theme-preference`
- **Test Contract**: [`src/stores/useThemeStore.test.ts`](../../src/stores/useThemeStore.test.ts) (8 tests)

### Layer: Web Workers (2 Contracted)

#### [`public/sw.js`](../../public/sw.js) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Offline App Shell Service Worker managing `CACHE_NAME` precaching, bounded `CACHE_URLS` warmups, and network/cache routing strategies.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce strict same-origin (`url.origin === self.location.origin`) and non-`/auth`, non-`/api`, non-`/covers`, non-`/og` path-only sanitization with zero query/hash strings (`sanitizePrecacheUrl`, bounded by `MAX_MESSAGE_PRECACHE_URLS`), fail closed on `message` events where `event.origin !== self.location.origin`, fetch precache assets with `credentials: 'omit'` (`fetchPrecacheAsset`), write general/navigation entries strictly for `200` `type === 'basic'` responses lacking `no-store`/`no-cache`/`private` `Cache-Control`, wildcard `Vary: *`, or `text/markdown` `Content-Type` headers (`isCacheableSameOriginResponse`) while explicitly permitting anonymous unauthenticated `text/html` shells (`'/'`, `'/compendium'`, `'/account'`, and `/read/<id>`) fetched via `fetchPrecacheAsset` (`isCacheableAnonymousShellPrecache`), protecting cached anonymous route shells inside `isProtectedStaticCacheUrl()` against dynamic FIFO eviction, and deduplicating `/read/` warming across `CACHE_URLS` messages, refresh cached anonymous shells and prune unreferenced `/_next/static/*` chunks (retaining all sanitized shell chunks via `collectAllStaticAssetUrlsFromHtml`) when `refreshAnonymousShellsOnBuildSkew()` detects CSS skew, cached-shell JS skew, or core runtime chunk hash skew (`webpack-*.js`, `framework-*.js`, `main-app-*.js`, `polyfills-*.js`) across root and off-root landings, serve `.svg`/`.ico` alongside static chunks/icons/fonts/images cache-first with `{ ignoreSearch: true }` fallback for precached/versioned icons (`STATIC_PRECACHE_SET` or `/icons/`), lean core install precaching (`STATIC_PRECACHE` keeping icons `< 120 KB`, caching larger icons on demand), track background cache writes inside `trackCacheBackgroundTask` (`event.waitUntil` + fail-safe rejection suppression) and fall back cleanly on static `caches.match()` errors, cap dynamic HTML/RSC/mutable asset/warmed `CACHE_URLS` cache growth at `MAX_DYNAMIC_CACHE_ENTRIES` (`50`) via error-isolated FIFO eviction (`putDynamicCacheEntry`), constrain HTML-extracted chunk warmups strictly to `MAX_EXTRACTED_HTML_ASSETS` (`40`) attribute/flight-quoted `/_next/static/` paths without `..`, query strings, or hash fragments (`sanitizeStaticAssetUrl`), never intercept cross-origin, `/auth` or `/auth/*` requests, or non-navigation `Accept: text/markdown` requests, bypass App Shell caching for `/covers`, `/covers/*`, `/og`, and `/og/*` crawler image routes alongside `/api` and `/api/*`, never return HTML documents for `_rsc`/`RSC: 1` requests, and return `503` JSON for offline `/api/*` fetches.
- **Design Rationale (`@rationale`)**:
  - Bounding message-driven precaching and bypassing `/auth/*`, `/api/*`, `/covers/*`, `/og/*`, and cross-origin origins prevents CSWSH/cache poisoning, stale OAuth loops, and image-cache bloat while allowing anonymous precache shells (`/` and one `/read/<id>`) to store without triggering repeat SSR fetches on every navigation.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-020](../decisions/adr-001-035.md), [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/test/service-worker.test.ts`](../../src/test/service-worker.test.ts) (6 tests)

#### [`src/workers/gutenberg.worker.ts`](../../src/workers/gutenberg.worker.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Background Web Worker off-loading `parseGutenbergChapters` and `calculateVolumePageSpread` off the UI main thread.
- **Behavioral Invariants (`@invariant`)**:
  - Guard `typeof self !== 'undefined'` cleanly for SSR/test compatibility, ignore malformed messages missing `id` or missing both `contentText` and `bookIdentity`, cache the latest parsed `rawChapters` by `bookIdentity` and exact `contentText` so font-size ticks omit re-cloning multi-MB `contentText` and only recalculate `calculateVolumePageSpread`, omit redundant `rawChapters` from `GutenbergWorkerOutput` replies, and post `{ id, error: true }` on cache misses or non-fatal parse exceptions rather than crashing the worker loop or deadlocking the main thread.
- **Design Rationale (`@rationale`)**:
  - Parsing multi-megabyte classics like War and Peace off-thread without cloning raw chapter arrays across every `fontSize` tick preserves 60fps scrolling and minimizes peak memory pressure.
- **Governing Decisions (`@adr`)**: [ADR-014](../decisions/adr-001-035.md), [ADR-017](../decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/hooks/reader/useGutenbergParserWorker.ts`](../../src/hooks/reader/useGutenbergParserWorker.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/workers/gutenberg.worker.test.ts`](../../src/workers/gutenberg.worker.test.ts) (4 tests)

### Layer: Config & Type Contracts (13 Contracted)

#### [`next.config.ts`](../../next.config.ts) *(Tier-1 Protected)*

- **Intended Scope (`@scope`)**: Next.js application security headers, strict fallback Content-Security-Policy (paired with per-request nonces in `src/proxy.ts`), zero-remote image allowlist, and collection view rewrites.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `poweredByHeader: false`, `X-Frame-Options: DENY`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`, `worker-src 'self' blob:`, `img-src 'self' data: blob:`, zero `'unsafe-inline'` in `script-src` on `/(.*)` (authorizing `PUBLIC_PREPAINT_THEME_SCRIPT` strictly via its deterministic SHA-256 hash), path-scoped `publicIsrCspHeader` (`script-src 'self' 'unsafe-inline'`) strictly on the 11 zero-auth read-only `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`), strip `'unsafe-eval'` outside `isDev`, emit `Cross-Origin-Resource-Policy: cross-origin` + `s-maxage=604800` on static `/og/site.png`, emit `no-store` and `Referrer-Policy: origin` headers on `/auth/verify`, permanently redirect `/page/1` discovery hub routes at the Edge (`308`), and emit HSTS (`max-age=63072000`) in production builds while locking `images.remotePatterns` to `[]` and setting `experimental.globalNotFound`, `staticGenerationMaxConcurrency: 4`, `staticGenerationMinPagesPerWorker: 250`, and `staticGenerationRetryCount: 2` for dual root layouts and single-worker build-time Supabase pool pacing.
- **Design Rationale (`@rationale`)**:
  - Enforcing strict security headers and a zero-`'unsafe-inline'` fallback CSP on `/(.*)` blocks XSS, clickjacking, MIME sniffing, and external cover hotlinking across all authenticated/interactive routes (`(app)` layered with per-request `'nonce-...' 'strict-dynamic'` via `src/proxy.ts`), while narrowly scoping `publicIsrCspHeader` to cookie-free read-only `(public)` discovery hubs and static legal/info pages unlocks 7d Vercel Edge ISR / build-time static HTML caching.
- **Governing Decisions (`@adr`)**: [ADR-021](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-073](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: Entrypoint / zero static importers
- **Cross-Boundary Coupling**: Env Vars: `BOOKARIUM_REPO_URL`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_SUPABASE_URL`, `NODE_ENV`
- **Test Contract**: [`scripts/lib/sast-validators.test.ts`](../../scripts/lib/sast-validators.test.ts) (31 tests)

#### [`src/config/annotation-tokens.ts`](../../src/config/annotation-tokens.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Authoritative 7-color archival highlight token registry (`ANNOTATION_COLOR_CONFIG`, `ANNOTATION_COLOR_LIST`), multi-color filter badge styling (`ALL_COLORS_FILTER_BADGE`), pinned bookmark theme tokens (`BOOKMARK_DRAWER_TOKEN`), and Symposium Fellow notebook card tokens (`FELLOW_NOTEBOOK_CARD_TOKEN`).
- **Behavioral Invariants (`@invariant`)**:
  - Derive `ANNOTATION_COLOR_LIST` directly from `ANNOTATION_COLOR_CONFIG` across every `HighlightColor` key, keep each `cardTintHex` `#rrggbb` color synchronized with `.notebook-card-tint` Light/Sepia/Dark `color-mix()` gradients in `src/app/globals.css`, and keep all 7 Light/Sepia/Dark highlighter surfaces distinct from `BOOKMARK_DRAWER_TOKEN` primary leather tones and `FELLOW_NOTEBOOK_CARD_TOKEN` outside `ANNOTATION_COLOR_CONFIG`.
- **Design Rationale (`@rationale`)**:
  - Single-source token configuration keeps reader `<mark>` styles, hover selections, adjust-handle overlap rings, notebook card corner washes, and notebook color swatches synchronized without hardcoding color lists in components.
- **Governing Decisions (`@adr`)**: [ADR-019](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/components/presentation/NotebookQuoteCard.tsx`](../../src/components/presentation/NotebookQuoteCard.tsx), [`src/components/presentation/notebook/NotebookFilterStrip.tsx`](../../src/components/presentation/notebook/NotebookFilterStrip.tsx), [`src/components/presentation/notebook/QuickColorSwatchPopover.tsx`](../../src/components/presentation/notebook/QuickColorSwatchPopover.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../../src/components/reader/EpubContentRenderer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/annotation-tokens.test.ts`](../../src/config/annotation-tokens.test.ts) (6 tests)

#### [`src/config/api-endpoints.ts`](../../src/config/api-endpoints.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Single-source internal Next.js App Router API route path registry (`API_ENDPOINTS`).
- **Behavioral Invariants (`@invariant`)**:
  - Expose immutable `as const` relative `/api/*` endpoint paths (`INTERNAL_API_BOOKS`, `INTERNAL_API_TAXONOMIES`, `INTERNAL_API_CONTENT`, `INTERNAL_API_DICTIONARY`) with zero external Project Gutenberg or third-party host URLs.
- **Design Rationale (`@rationale`)**:
  - Centralizing internal API proxy paths guarantees consistent client fetches and strictly routes text/cover delivery through self-hosted `/api/books/content` Cloudflare R2 handlers.
- **Governing Decisions (`@adr`)**: [ADR-007](../decisions/adr-001-035.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-091](../decisions/adr-085-092.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/reader/ReaderErrorView.tsx`](../../src/components/reader/ReaderErrorView.tsx), [`src/hooks/queries/useBookContent.ts`](../../src/hooks/queries/useBookContent.ts), [`src/hooks/queries/useBooks.ts`](../../src/hooks/queries/useBooks.ts), [`src/hooks/queries/useCatalogTaxonomies.ts`](../../src/hooks/queries/useCatalogTaxonomies.ts), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/api-endpoints.test.ts`](../../src/config/api-endpoints.test.ts) (1 test)

#### [`src/config/challenges-config.ts`](../../src/config/challenges-config.ts)

- **Intended Scope (`@scope`)**: Curated, zero-UGC quarterly seasonal reading anthology definitions (`SEASONAL_CHALLENGES`), calendar season resolver (`resolveActiveSeason`), and lookup helper (`getSeasonalChallengeById`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep all 4 seasonal anthologies strictly grounded in verified public-domain classics (`targetCount: 3` per season) with deterministic month-to-season mapping (`resolveActiveSeason`) and zero remote fetch or user-generated content dependencies.
- **Design Rationale (`@rationale`)**:
  - Static curated anthologies deliver Milestone 13 reading challenges offline and at zero database/Edge quota while honoring ADR-033 zero-UGC moderation hygiene.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-097](../decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/account/SeasonalChallengesCard.tsx`](../../src/components/account/SeasonalChallengesCard.tsx), [`src/lib/challenges-engine.ts`](../../src/lib/challenges-engine.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/challenges-config.test.ts`](../../src/config/challenges-config.test.ts) (3 tests)

#### [`src/config/featured-books.ts`](../../src/config/featured-books.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Bundled 27-classic masterwork anthology (`FEATURED_HERO_BOOKS`, `FEATURED_HERO_ID_SET`), hourly/daily spotlight selectors (`selectHourlyHeroFromPool`, `selectDailyClassicFromPool`), and cold fallback lifespan/passage helpers.
- **Behavioral Invariants (`@invariant`)**:
  - Filter every pool selection strictly through `isBookPublicDomainInJurisdiction` and `quotes.length > 0`, preserve deterministic `ssrMatch` -> `FEATURED_HERO_ID_SET` 12-hour sliding-cache guardrails without colliding `heroBookId` against `selectDailyClassicFromPool`, and wrap fallback items via `toFallbackHeroWithRawBook`.
- **Design Rationale (`@rationale`)**:
  - Bundling curated fallback classics with verified contributor lifespans enables zero-network offline previews, avoids SSR-to-client quote swaps, and heals missing database author dates deterministically.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-070](../decisions/adr-066-079.md), [ADR-074](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 18 runtime, 2 type-only ([`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>), [`src/app/api/books/content/metadata-cache.ts`](../../src/app/api/books/content/metadata-cache.ts), [`src/app/sitemap.ts`](../../src/app/sitemap.ts), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../../src/components/presentation/HeroFeaturedBook2DCard.tsx) *(type)*, [`src/components/presentation/HeroFeaturedBook3D.tsx`](../../src/components/presentation/HeroFeaturedBook3D.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/featured-books.test.ts`](../../src/config/featured-books.test.ts) (14 tests)

#### [`src/config/reader-config.ts`](../../src/config/reader-config.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Immutable Focus Reader typography/brightness limits (`READER_FONT_CONFIG`), tactile swipe/pinch/curl/tap thresholds (`READER_GESTURE_CONFIG`), page-turn animation timings/options (`READER_PAGE_TRANSITION_CONFIG`), dual-page spread eligibility config (`READER_PAGE_LAYOUT_CONFIG`, `isSpreadLayoutEligible`), adaptive baseline resolvers (`resolveDefaultReaderFontSize`, `resolveDefaultPageTransition`), and interactive curl math (`resolveInteractiveCurlSpanPx`, `shouldCommitInteractiveCurl`, `resolveCurlSettleDurationSec`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `READER_FONT_CONFIG`, `READER_GESTURE_CONFIG`, `READER_PAGE_TRANSITION_CONFIG`, and `READER_PAGE_LAYOUT_CONFIG` authoritative across stores, gestures, and surfaces, evaluate tactile curl commit/snap-back thresholds consistently through shared pure helpers, fail closed to `false` in `isSpreadLayoutEligible` during SSR when `viewportWidth` is omitted, and fall back safely to `DEFAULT_SIZE`, `DEFAULT_TRANSITION`, and `DEFAULT_LAYOUT` during SSR or unrecognized hardware tiers.
- **Design Rationale (`@rationale`)**:
  - Concentrating typography bounds, gesture ergonomics, page-turn defaults, spread breakpoint eligibility, and tactile scrub math in one pure config prevents store presets, gesture hooks, and reader surfaces from diverging.
- **Governing Decisions (`@adr`)**: [ADR-001](../decisions/adr-001-035.md), [ADR-009](../decisions/adr-001-035.md), [ADR-018](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx), [`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx), [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx), [`src/components/reader/ReaderControls.tsx`](../../src/components/reader/ReaderControls.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/reader-config.test.ts`](../../src/config/reader-config.test.ts) (6 tests)

#### [`src/config/reader-themes.ts`](../../src/config/reader-themes.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader surface, chrome, drawer, scrollbar, font-family utility classes, and TTS highlight palettes (`READER_THEMES`, `NEXT_READER_THEME`, `READER_FONT_FAMILY_CLASS`, `getReaderTheme`) across `light`, `sepia`, and `dark` themes.
- **Behavioral Invariants (`@invariant`)**:
  - Maintain complete `ReaderThemeConfig` token sets for all three themes (`light`, `sepia`, `dark`) and degrade cleanly to `READER_THEMES.light` inside `getReaderTheme` for null or unrecognized values.
- **Design Rationale (`@rationale`)**:
  - Centralizing reader theme Tailwind class tokens keeps contrast ratios and high-contrast popovers consistent across all drawers, surfaces, and audio narration states.
- **Governing Decisions (`@adr`)**: [ADR-001](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md)
- **AST Blast Radius**: 27 runtime, 3 type-only ([`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx), [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx), [`src/components/reader/DeleteAnnotationModal.tsx`](../../src/components/reader/DeleteAnnotationModal.tsx), [`src/components/reader/EpubContentRenderer.tsx`](../../src/components/reader/EpubContentRenderer.tsx), [`src/components/reader/ReaderErrorView.tsx`](../../src/components/reader/ReaderErrorView.tsx) *(type)*, [`src/components/reader/ReaderLoadingView.tsx`](../../src/components/reader/ReaderLoadingView.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/reader-themes.test.ts`](../../src/config/reader-themes.test.ts) (4 tests)

#### [`src/config/routes.ts`](../../src/config/routes.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Single source of truth (`ROUTES`) for static navigation views, info & legal pages (`ABOUT`, `CONTACT`, `PRIVACY`, `TERMS`, `COPYRIGHT`), indexable discovery hubs (`GENRES`, `GENRE`, `GENRE_PAGE`, `COLLECTIONS`, `COLLECTION`, `COLLECTION_PAGE`, `AUTHORS`, `AUTHOR`, `ERAS`, `ERA`, `POPULAR`, `POPULAR_PAGE`, `LANGUAGE`, `COMPENDIUM`, `COMPENDIUM_AUTHOR`, `COMPENDIUM_COLLECTION`, `COMPENDIUM_BOOK`), parameterized reader/sanctuary builders (`READ`, `PUBLIC_PROFILE`), clean image gateways (`COVER_ASSET`, `OG_BOOK_CARD`, `OG_SITE_CARD`), and internal API routes (`API_BOOKS`, `API_TAXONOMIES`, `API_CONTENT`, `API_DICTIONARY`, `API_PROFILE_CARD`, `API_PROFILE_DIRECTORY`, `API_PROFILE_REVALIDATE`, `API_CLIENT_ERRORS`).
- **Behavioral Invariants (`@invariant`)**:
  - Normalize and URL-encode handles and hub params in `PUBLIC_PROFILE`, `GENRE`, `COLLECTION`, `AUTHOR`, `ERA`, `LANGUAGE`, `COMPENDIUM_AUTHOR`, `COMPENDIUM_COLLECTION`, and `COMPENDIUM_BOOK`, bound paginated route builders cleanly, keep `/covers/<id>.jpg`, `/og/books/<id>.png`, and `/og/site.png` synchronized with root crawler handlers, and map `'catalog'` cleanly to `'/'` inside `VIEW`.
- **Design Rationale (`@rationale`)**:
  - Centralizing route templates prevents broken internal links across App Router transitions, crawlers, discovery hubs, share cards, and ESLint open-redirect exemptions (`no-tainted-request-sink`).
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-082](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 100 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/auth/verify/page.tsx`](<../../src/app/(app)/auth/verify/page.tsx>), [`src/app/(app)/compendium/layout.tsx`](<../../src/app/(app)/compendium/layout.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/routes.test.ts`](../../src/config/routes.test.ts) (5 tests)

#### [`src/config/site-config.ts`](../../src/config/site-config.ts) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Canonical site identity constants (`SITE_CONFIG`), origin/repository/User-Agent resolvers, scholar bio length bounds (`SCHOLAR_BIO_MAX_LENGTH`), and `STORAGE_KEYS` registry.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `http:`/`https:` scheme allowlists inside `normalizeSiteOrigin`, resolve canonical origins deterministically without exposing server-only `VERCEL_PROJECT_PRODUCTION_URL` in browser execution inside `resolveSiteUrl`, and construct descriptive `buildDescriptiveUserAgent` headers without hardcoding personal secrets or leaking `GUTENBERG_CONTACT_EMAIL` when omitted.
  - Keep `STORAGE_KEYS` entries authoritative across persisted stores, SSR cookies (`AUTH_HINT`, `THEME`, `CLIENT_IP_SYNC`), and Rule 9 device cleanup markers (`PENDING_STORE_CLEANUP`).
- **Design Rationale (`@rationale`)**:
  - Centralizing canonical URLs, User-Agent construction, and storage keys prevents split-brain SSR/CSR origin drift, unencrypted scheme leaks, and broken localStorage key references across stores and layouts.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-016](../decisions/adr-001-035.md), [ADR-042](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md)
- **AST Blast Radius**: 68 runtime, 0 type-only ([`src/app/(app)/compendium/layout.tsx`](<../../src/app/(app)/compendium/layout.tsx>), [`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/app/(app)/loading.tsx`](<../../src/app/(app)/loading.tsx>), [`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>), …)
- **Cross-Boundary Coupling**: Env Vars: `BOOKARIUM_REPO_URL`, `GUTENBERG_CONTACT_EMAIL`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `NEXT_PUBLIC_LEGAL_CONTACT_FORM`, `NEXT_PUBLIC_SITE_URL`
- **Test Contract**: [`src/config/site-config.test.ts`](../../src/config/site-config.test.ts) (6 tests)

#### [`src/config/views.config.ts`](../../src/config/views.config.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Primary view navigation config (`NAV_ITEMS`, `NAVBAR_VIEW_CONFIG`, `HEADER_VIEW_ORDER`), collection view strategies (`VIEW_CONTENT_CONFIG`), and search bar typewriter presets (`TypewriterPlaceholderConfig`, `CATALOG_SEARCH_TYPEWRITER`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`, `READER_SEARCH_TYPEWRITER`, `READER_TOC_TYPEWRITER`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `NAV_ITEMS` view keys and `VIEW_CONTENT_CONFIG` strategies declarative without hardcoded dynamic counts, include `#ID` as a cycling keyword across every global and personal collection typewriter preset (`CATALOG_SEARCH_TYPEWRITER`, `bookshelf`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`), and supply compact mobile prefixes where desktop prefixes exceed small-screen widths.
- **Design Rationale (`@rationale`)**:
  - Centralizing navigation metadata, view copy strategies, and typewriter placeholder specs eliminates divergent placeholder copy and hardcoded conditional ternaries across pages, toolbars, and mobile drawers.
- **Governing Decisions (`@adr`)**: [ADR-008](../decisions/adr-001-035.md), [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 11 runtime, 4 type-only ([`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/presentation/AppShellChromeProvider.tsx`](../../src/components/presentation/AppShellChromeProvider.tsx), [`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/HeroSearch.tsx`](../../src/components/presentation/HeroSearch.tsx), [`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>) *(type)*, [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/config/views.config.test.ts`](../../src/config/views.config.test.ts) (6 tests)

#### [`src/types/accolades.types.ts`](../../src/types/accolades.types.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Canonical TypeScript contracts (`AccoladeId`, `AccoladeTier`, `AccoladeCategory`, `AccoladeDefinition`, `UnlockedAccolade`, `AccoladeProgress`, `AccoladeEvaluationResult`) for literary accolades and Ex-Libris bookplates.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `AccoladeId`, `AccoladeTier`, and `AccoladeCategory` unions synchronized with `ACCOLADES_CATALOG` and `evaluate` context shapes (`AccoladeEvaluationContext`) across client engines, Supabase serialization, and Account UI views.
- **Design Rationale (`@rationale`)**:
  - Isolating accolade domain types in a pure dependency-free contract module prevents circular dependencies between store persistence, evaluation math, and 3D bookplate components.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-030](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 6 runtime, 6 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/accolades/ExLibrisBookplate.tsx`](../../src/components/accolades/ExLibrisBookplate.tsx), [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx), [`src/config/accolades-config.ts`](../../src/config/accolades-config.ts), [`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>) *(type)*, [`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`src/types/book.types.ts`](../../src/types/book.types.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Core domain TypeScript contracts (`Author`, `BookContentFormat`, `BookPassage`, `CatalogBook`, `CatalogResponse`, `ReadingStatus`, `BookCuration`, `Book`, `LedgerFilter`, `ActiveReadingVolume`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve optional contributor lifespan bounds (`birth_year`, `death_year`) on `Author`, nullable PostgreSQL `copyright` flags and `BookContentFormat` format discriminators on `CatalogBook` and `Book`, and finite progress/bookmark coordinates on `ActiveReadingVolume`.
- **Design Rationale (`@rationale`)**:
  - Keeping provider DTOs (`CatalogBook`) and UI entities (`Book`) strictly typed in one dependency-free contract file enables bidirectional adapters and multi-jurisdictional evaluation without circular imports.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 0 runtime, 85 type-only ([`src/app/(app)/read/[id]/layout.tsx`](<../../src/app/(app)/read/[id]/layout.tsx>) *(type)*, [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_

#### [`src/types/database.types.ts`](../../src/types/database.types.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: TypeScript mirror (`Database`, `Json`) of all Supabase PostgreSQL `public` tables, composite PKs, lean JSONB payloads, and `Functions` RPC signatures.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `Database['public']['Tables']` 1:1 with `supabase/schema.sql` (omitting retired `books.{content, media_type, formats}`, duplicated user snapshot columns, and `active_dates` JSONB in favor of `string[]` `DATE[]`) and match all RPC arg/return signatures.
- **Design Rationale (`@rationale`)**:
  - Enforcing compile-time parity between `supabase/schema.sql` (`Pass 5`) and Supabase client queries prevents accidental writes to retired columns from returning PostgREST errors in production.
- **Governing Decisions (`@adr`)**: [ADR-073](../decisions/adr-066-079.md), [ADR-084](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md)
- **AST Blast Radius**: 0 runtime, 37 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>) *(type)*, [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<../../src/app/(app)/read/[id]/reader-layout-utils.ts>) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: _Covered via runtime/verification harness_
