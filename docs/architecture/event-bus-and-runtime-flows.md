# Event Bus, Reactive Signals & Runtime Execution Workflows — Bookarium

> **Auto-Generated Living Architecture Slice** • [← Back to Architecture Hub](../ARCHITECTURE.md)  
> **Last Synchronized**: `2027-01-01`  
> **Topology Health**: `443` Modules Analyzed • `2234` Static Linkages • `0` Circular Dependencies • `0` Layer Violations • `0` Orphaned Modules

---

## 🔄 Event Bus, Cross-Store Reactivity & State-Flow Topology

Bookarium coordinates state transitions across 10 Zustand stores, IndexedDB, off-thread Web Workers, the PWA Service Worker, and Supabase Cloud via a deterministic reactive event bus:

### 1. Cross-Store, Worker & DOM Event Bus Diagram (Diagram 4)

```mermaid
flowchart TD
    subgraph BrowserEvents ["Browser, DOM & Auth Event Emitters"]
        EvtAuth["🔐 supabase.auth.onAuthStateChange\n(SIGNED_IN, TOKEN_REFRESHED, SIGNED_OUT)"]
        EvtOnline["📡 window online / offline Events\n(useNetworkStatus • useSyncExternalStore)"]
        EvtIDB["📦 CustomEvent: bookarium:offline-updated\n& bookarium:offline-downloading"]
        EvtCopyLink["📋 CustomEvent: bookarium:book-link-copied\n(CursorTooltip Copy Feedback Sync)"]
        EvtSessionSync["🔄 BroadcastChannel: bookarium-sessions-sync\n& CustomEvent: bookarium:auth-token-refreshed"]
        EvtQuota["⚠️ CustomEvent: bookarium:storage-quota-exceeded\n(safe-storage.ts -> providers.tsx Alert)"]
        EvtVis["👁️ document.visibilitychange & window focus/blur\n(2-Minute Active Immersion Guard & Visible Poll)"]
        EvtSpeech["🔊 speechSynthesis.onvoiceschanged & utterance onstart/onend/onerror\n(Web Speech Neural Voice & Sentence Sync)"]
    end

    subgraph Coordinators ["Cross-Store Coordinators & Bridges"]
        SyncCoord["🔄 syncAllStoresWithCloud & flushAllPendingWritesBeforeSignOut (src/lib/sync-utils.ts • sync-primitives.ts)\n• Per-user in-flight mutex coalescing (coalesceInFlightByUser) + Pre-Sign-Out 7-Store Flush\n• 15s mount authMinSyncIntervalMs, 120s view cooldown & 5m visible/token cooldown (lastSyncTimeRef)\n• Conditional pre-flush LWW check -> Outbox flush -> Deterministic paginated Select -> Additive habits delta merge"]
        SessionGuard["🛡️ verifyActiveSessionValidity & reconcileClientSessionOrigin\n• online (15s cooldown) / visiblechange (5m cooldown) / 10m visible poll\n• Teardown on 400/401/403 session_not_found"]
        PrefsBridge["⚙️ Scholar Preferences Bridge (src/lib/preferences-sync.ts)\n• 20-key snapshot • Custom Defaults • Factory Reset\n• 500ms debounced / 0ms immediate public.profiles.preferences JSONB sync"]
        AutoHeal["🩺 useCollectionAutoHeal & resolveBestAuthorListFromPools (book-metadata.ts)\n• Scans Saved, Favorites, Positions, Annotations, Symposiums\n• Non-regressive author lifespan enrichment across pools"]
        Teardown["🧹 Account Erasure & Session Teardown\n• public.delete_current_user() RPC (Fail-Closed)\n• resetClientAuthState, clearLocalUserStores & clearGuestDeviceData"]
        CopyTooltipTarget["📋 CursorTooltip.tsx\n(Synchronized 1.8s Copied! Indicator)"]
        QuotaAlertTarget["⚠️ providers.tsx\n(Dismissible Storage Quota Alert)"]
    end

    subgraph StoreCascades ["Reactive Cross-Store State Cascades"]
        SAuth[("useAuthStore")]
        SShelf[("useBookshelfStore")]
        SReader[("useReaderStore")]
        SHabits[("useHabitsStore")]
        SAccolades[("useAccoladesStore")]
        SFellow[("useFellowshipStore")]
        SAnnot[("useAnnotationStore")]
        SPrefs[("usePreferencesStore")]
        STheme[("useThemeStore")]
    end

    subgraph WorkerIPC ["Off-Thread Worker & PWA Service Worker IPC"]
        ParserWorker["⚙️ gutenberg.worker.ts\npostMessage: GutenbergWorkerInput -> GutenbergWorkerOutput"]
        SWChannel["🛡️ public/sw.js (bookarium-app-shell-v12)\npostMessage: CACHE_URLS -> App Shell & Chunk Warmup"]
    end

    EvtAuth --> SAuth
    SAuth -->|"Authenticated Session"| SyncCoord
    SAuth -->|"TOKEN_REFRESHED / Sessions Changed"| EvtSessionSync
    SAuth -->|"Sign-Out / Account Delete"| Teardown
    EvtOnline -->|"Reconnect Flush"| SyncCoord
    EvtOnline -->|"Reconnect Session Check"| SessionGuard
    EvtOnline -->|"Flush Pending Profile Edits"| SAuth
    EvtOnline -->|"CACHE_URLS Warmup"| SWChannel
    SWChannel -->|"Offline App Shell & Cache"| SShelf
    EvtCopyLink -->|"Broadcasts Copy State"| CopyTooltipTarget
    EvtQuota -->|"Throttled 60s Event"| QuotaAlertTarget
    EvtVis -->|"Visible Tab / 5m Cooldown & 10m Poll"| SessionGuard
    SessionGuard -->|"Revoked -> scope: local"| Teardown
    SessionGuard -->|"Reconcile IP/UA Origin"| SAuth
    EvtSessionSync -->|"Gated by 5m Vis Cooldown (Visible Tabs) & 5s Sessions Reload Cooldown"| SyncCoord
    SyncCoord --> SShelf
    SyncCoord --> SReader
    SReader <-->|"GutenbergWorkerInput / Output"| ParserWorker
    SyncCoord --> SAnnot
    SyncCoord --> SHabits
    SyncCoord --> SAccolades
    SyncCoord --> SFellow
    SyncCoord --> PrefsBridge
    PrefsBridge <--> SPrefs
    PrefsBridge <--> SReader
    PrefsBridge <--> STheme
    PrefsBridge <--> SAnnot
    SShelf -->|"setReadingStatus(id, finished)\nResets bookmarkRow=0 & bookmarkText"| SReader
    SShelf -->|"Finished Volume Telemetry"| SHabits
    SHabits -->|"Streak & Immersion Milestones"| SAccolades
    SFellow -->|"removeFellow / leaveSymposium\nPrunes fellowAnnotations"| SAnnot
    EvtIDB -->|"Broadcast Cache Delta"| SShelf
    EvtVis -->|"Active / Idle Tick"| SHabits
    EvtSpeech -->|"TTS Immersion Bypass"| SHabits
    AutoHeal --> SShelf
    AutoHeal --> SReader
    AutoHeal --> SAnnot
    AutoHeal --> SFellow
```

### 2. Reactive Signals, Custom Events & Worker IPC Matrix

| Event / Signal Channel | Emitter Module | Subscriber Module(s) | Payload Contract | Architectural Side-Effect |
| :--- | :--- | :--- | :--- | :--- |
| **`BroadcastChannel: bookarium-sessions-sync`** | [`src/hooks/useAccountSessionsManager.ts`](../../src/hooks/useAccountSessionsManager.ts), [`src/lib/auth-credentials-actions.ts`](../../src/lib/auth-credentials-actions.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts) | [`src/hooks/useAccountSessionsManager.ts`](../../src/hooks/useAccountSessionsManager.ts), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts) | `{ type: "sessions-changed" | "device-wipe", userId, senderId }` / `{ type: "session-verified", userId, verifiedAtMs, senderId }` | Synchronizes the Active Device Sessions list, shared-device wipe teardowns, and `verifyActiveSessionValidity` timestamps across open same-origin sibling tabs (filtering own `senderId` echoes). |
| **`bookarium:auth-token-refreshed`** | [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts) | [`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/hooks/useAccountSessionsManager.ts`](../../src/hooks/useAccountSessionsManager.ts) | `CustomEvent<{ userId: string }>` | Gated behind visible tabs and `VISIBILITY_SYNC_COOLDOWN_MS = 300_000` to re-trigger `syncAllStoresWithCloud(userId, { minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS, authMinSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS })` after background JWT `TOKEN_REFRESHED` recovery, and refreshes active session IP/UA metadata (`TOKEN_REFRESH_SESSIONS_COOLDOWN_MS = 5_000`) when the Account Security tab is open. |
| **`bookarium:book-link-copied`** | [`src/components/ui/CursorTooltip.tsx`](../../src/components/ui/CursorTooltip.tsx) | [`src/components/ui/CursorTooltip.tsx`](../../src/components/ui/CursorTooltip.tsx) | `CustomEvent<{ bookId: string; url: string }>` | Synchronizes `Copied!` inline indicators and floating `CursorTooltip` feedback (`1,800ms`) across concurrent `[data-copy-book-id]` surfaces. |
| **`bookarium:offline-downloading`** | [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts) | [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts) | `CustomEvent<{ bookId: number | null }>` | Synchronizes active download progress indicators across BookCard, BookmarkCard, BookshelfSpine, and DownloadDrawer. |
| **`bookarium:offline-updated`** | [`src/lib/offline-storage.ts`](../../src/lib/offline-storage.ts) | [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts) | `CustomEvent<void>` | Re-enumerates IndexedDB keys/metadata (`useOfflineBooks`) and updates `Downloaded (N)` smart shelf & offline badges across mounted components. |
| **`bookarium:storage-quota-exceeded`** | [`src/lib/safe-storage.ts`](../../src/lib/safe-storage.ts) | [`src/app/providers.tsx`](../../src/app/providers.tsx) | `CustomEvent<{ key: string }>` | Emitted (throttled `60s`) by `safeLocalStorage.setItem` after emergency transient cache compaction fails to free quota; surfaces a dismissible `role="alert"` warning notice in `src/app/providers.tsx`. |
| **`window` `online` / `offline`** | Browser Network Stack | [`src/hooks/useNetworkStatus.ts`](../../src/hooks/useNetworkStatus.ts), [`src/app/providers.tsx`](../../src/app/providers.tsx) | `Event` (`navigator.onLine`) | Switches UI to offline restriction parity (`isUnavailableOffline`), activates IndexedDB catalog fallback, and flushes all 7 cloud-synced store outboxes upon reconnect. |
| **`supabase.auth.onAuthStateChange`** | [`src/app/providers.tsx`](../../src/app/providers.tsx) | [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts), [`src/lib/sync-utils.ts`](../../src/lib/sync-utils.ts) | `(event, session)` | Hydrates scholar profile, verifies active JWT session (`verifyActiveCloudSession`), triggers `syncAllStoresWithCloud`, and reconciles `public.profiles.preferences` JSONB. |
| **`setReadingStatus(id, "finished")`** | [`src/stores/useBookshelfStore.ts`](../../src/stores/useBookshelfStore.ts) | [`src/stores/useReaderStore.ts`](../../src/stores/useReaderStore.ts), [`src/stores/useHabitsStore.ts`](../../src/stores/useHabitsStore.ts), [`src/stores/useAccoladesStore.ts`](../../src/stores/useAccoladesStore.ts) | `(bookId: number, status: ReadingStatus)` | Clears `bookmarkRow` (`0`) and `bookmarkText` (`undefined`), updates `completed_books_count`, and evaluates Ex-Libris accolades. |
| **`removeFellow` / `leaveSymposium`** | [`src/stores/useFellowshipStore.ts`](../../src/stores/useFellowshipStore.ts) | [`src/stores/useAnnotationStore.ts`](../../src/stores/useAnnotationStore.ts) | `(circleId: string)` / `(sessionId: string)` | Invokes `pruneFellowAnnotationsByFellow` / `pruneFellowAnnotationsForSymposium` to evict stale co-reader marginalia immediately. |
| **`schedulePreferencesCloudSync`** | [`src/lib/preferences-sync.ts`](../../src/lib/preferences-sync.ts) | [`src/stores/usePreferencesStore.ts`](../../src/stores/usePreferencesStore.ts), [`src/stores/useReaderStore.ts`](../../src/stores/useReaderStore.ts), [`src/stores/useThemeStore.ts`](../../src/stores/useThemeStore.ts), [`src/stores/useAnnotationStore.ts`](../../src/stores/useAnnotationStore.ts) | `ProfilePreferencesPayload` (`active`, `customDefaults`, `customDefaultsUpdatedAt`, `updatedAt`) | Coalesces 20 typography, theme, layout, page-turn animation, exit-bookmark reminder, spoiler-shield, and speech settings into a 500ms debounced / 0ms immediate LWW cloud upsert with independent preset timestamp reconciliation. |
| **`Worker: GutenbergWorkerInput`** | [`src/hooks/reader/useGutenbergParserWorker.ts`](../../src/hooks/reader/useGutenbergParserWorker.ts) | [`src/workers/gutenberg.worker.ts`](../../src/workers/gutenberg.worker.ts) | `{ id, bookIdentity?, contentText?, fontSize }` | Executes off-thread `parseGutenbergChapters` (omitting `contentText` on `fontSize` ticks once `bookIdentity` is confirmed cached) and `calculateVolumePageSpread`; replies with `{ id, chaptersWithPagination, totalVolumePages }` (`GutenbergWorkerOutput`). |
| **`ServiceWorker: CACHE_URLS`** | [`src/components/pwa/ServiceWorkerRegister.tsx`](../../src/components/pwa/ServiceWorkerRegister.tsx) | [`public/sw.js`](../../public/sw.js) | `{ type: "CACHE_URLS", urls: string[] }` | Warms `bookarium-app-shell-v12` CacheStorage with lean `/` install precaching (skipping eager `/account` and `/read/1342`) and lazy visited `/read/*` & `/compendium` shells plus loaded `/_next/static/` JS/CSS chunks. |

### 3. Client Storage, Conflict-Resolution & Account Erasure Parity Matrix (Rule 9 / GDPR Art. 17)

| Storage Domain / Store | Local Storage Key & Medium | Cloud PostgreSQL Table(s) | Sync & Conflict-Resolution Strategy | 4-Layer Account Erasure & Guest Wipe Parity (`Rule 9`) |
| :--- | :--- | :--- | :--- | :--- |
| **`useBookshelfStore`** | `bookarium-bookshelf-storage` (`localStorage`, `partialize` slim DTOs w/o `quotes`, `500`-tombstone cap) | `public.bookshelves`, `public.bookshelf_items`, `public.user_favorites`, `public.user_book_curation` | Sequential Outbox Replay (`bookshelf-outbox.ts`, `flushTypedOutbox`), Pre-Flush Curation LWW Pruning & `lastCurationSyncAt`, `500`-Row Chunked Upserts/Deletes (`bookshelf-shelf-crud.ts`, `executeSyncCurationMutation`), Timestamp-Aware Deletion Tombstones (`shouldTombstoneDeleteRemoteRow`, immediate online prune), & Non-Regressive Metadata Merge (`bookshelf-cloud-sync.ts`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearBookshelf()` (`savedBooks`, `favoriteBooks`, `outbox`, `cloudBookshelves`, `lastCurationSyncAt`) |
| **`useReaderStore`** | `bookarium-reader-preferences` (`localStorage`, `partialize` w/o `isOpen`/`isMobileTrayOpen`/`currentBook.quotes`, `500`-tombstone cap) | `public.reading_progress` | 2,000ms Debounced Single-Book Upsert + Batched Multi-Book Upsert (`reader-cloud-sync.ts`: `upsertReadingProgressBatch`, `executeFlushPendingPositions`) + `SELECT`-Gated Ghost Cleanup (`isGhostCloudRow`) + Paginated Deterministic Pull (`book_id ASC`, `5,000`-row truncation guard) & Authoritative Non-Dirty Deletion Pruning (`readerSyncController`, `dirtyPositionBookIds`, `clearUploadedDirtyPositions`) + Timestamp Last-Write-Wins + Tombstones (`deletedPositionBookIds`) + Fractional `scroll_offset` (`page + row/1000`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetReaderSession()` (sign-out) / `clearAllVolumes()` + factory typography reset (full wipe) |
| **`useAnnotationStore`** | `bookarium-annotations-storage` (`localStorage`, `partialize` w/o `fellowAnnotations`/`isFellowMarginaliaTruncated`/`isSyncing`, `500`-tombstone cap) | `public.user_annotations` | Pre-Flush `UPSERT_ANNOTATION` LWW Guard + Outbox Replay (`flushTypedOutbox` in `sync-primitives.ts`) + Tombstones (`tombstones`) + LWW Timestamp (`updatedAt`) + Deterministic Paginated Pull (`id ASC`, `5,000`-row fellow truncation notice) + Passive `120s` View Cooldown (`annotationSyncController`) + Symposium Marginalia (`fellow-marginalia-sync.ts`, independent fellow cooldown maps, `hasReadableSymposiums`, `reconcileFellowAnnotationsWithSymposiums`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearAllAnnotations()` (wipes personal & fellow marginalia + outbox) |
| **`useFellowshipStore`** | `bookarium-fellowship-storage` (`localStorage`) | `public.reader_circles`, `public.symposium_sessions` | `5,000ms` Debounced Mid-Book Progress (`SYMPOSIUM_PROGRESS_DEBOUNCE_MS`) + Outbox Queue (`pendingSymposiumProgress`, `executeFlushPendingSymposiumProgress`) + Paginated Pulls (`fetchPaginatedUserRows`, `id ASC`, `5,000` cap) + Passive `120s` View Cooldown (`fellowshipSyncController`) + `200`-UUID Batched `get_fellow_profiles` RPC & `15m` LRU (`clearFellowProfileCache`) + Participant RLS (`requester_id`/`recipient_id`, `host_id`/`fellow_id`) + Live Batched `public.profiles` Hydration (`hydrateReaderCircleRow` / `hydrateSymposiumSessionRow`) + `enforce_fellowship_update_guard()` | 1. `delete_current_user()` RPC + participant `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearFellowshipState()` |
| **`useHabitsStore`** | `bookarium-habits-storage` (`localStorage`, `partialize` w/o `isSyncing`) | `public.user_reading_habits` | Union Merge of `activeDates[]` (`DATE[]`, `filterValidIsoDates`, clamped to `5,000` newest dates) + Initial-Sync `Math.max` / Post-Sync Additive Delta Immersion Merge (`pendingReadingSeconds`, `pendingListeningSeconds`, `lastHabitsSyncAt`) + LWW `(annualGoal, annualGoalYear)` (`goalUpdatedAt`, clamped `1970..2100`) + `habitsSyncController` | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetHabits()` |
| **`useAccoladesStore`** | `bookarium-accolades-storage` (`localStorage`) | `public.user_accolades` | Pending Pin Mutation Queue (`pendingPinUpdates`, `flushPendingPinUpdates`) + `accoladesSyncController` + Idempotent `(user_id, accolade_id)` Upsert | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetAccolades()` |
| **`useAuthStore`** | `bookarium-auth-profile`, `bookarium-pending-store-cleanup`, `bookarium-consumed-recovery` (`localStorage`, 2h TTL) | `public.profiles`, `public.invite_rate_limit_events`, `auth.users`, `auth.sessions`, `storage.objects` | Profile & Credentials Modularization (`auth-payload-utils.ts`, `auth-profile-sync.ts`, `auth-credentials-actions.ts`), Cross-Account Cleanup Barrier (`moduleLastKnownUserId`, `prepareStoreForAuthenticatedUser`, `waitForActiveLocalStoreCleanup`), Pre-Sign-Out 7-Store Flush (`flushAllPendingWritesBeforeSignOut`), Passive Auth Cooldown (`authMinSyncIntervalMs` on mount & token refresh), Pre-Sync Active JWT Guard (`verifyActiveCloudSession` delegating teardowns to `resetClientAuthState`), Durable Interrupted-Reload Teardown Marker (`bookarium-pending-store-cleanup`), Fail-Closed JWT AMR, Server Deletion Challenge (`request_account_deletion_challenge()`), Cross-Tab Recovery (`auth-recovery.ts`) & `device-wipe` `BroadcastChannel`, Remote Revocation Check (`verifyActiveSessionValidity`), Browser IP/UA Reconciliation, & Owner-Scoped Session Inspection/Revocation | 1. Atomic RPC-first fail-closed `delete_current_user()` (enforcing a fresh `<= 30 min` signed JWT `amr` `'otp'`/`'magiclink'` check and `extractSupabaseError`, offline pre-guard; cleared on cancel via `cancel_account_deletion_challenge()`) purges all 12 user tables (incl. target-side `invite_rate_limit_events` UUID markers), `storage.objects`, and `auth.users` alongside `cancelAllPendingCloudDebounceTimers()`, `registerQueryClientClearer` cache clearing, and best-effort `{ scope: 'global' }` sign-out with guaranteed `{ scope: 'local' }` cookie fallback; `sanitizePersistedAuthUser()` minimizes `bookarium-auth-profile` `localStorage` PII<br>2. Standard `signOut()`, `verifyActiveCloudSession` resets, and `verifyActiveSessionValidity` teardowns share coalesced `resetClientAuthState` (guaranteed `scope: 'local'` fallback on failed `signOut('global')` with `global_signout_partial` alert banner) preserving IndexedDB `offline_books` & local guest theme while canceling pending cloud debounce timers, clearing registered React Query caches, clearing `clearAccountSessionsCache()` & authenticated `customDefaults`/`customDefaultsUpdatedAt`/`speechVoiceURI`, & evicting `bookarium-app-shell-*` Cache Storage; guest `clearGuestDeviceData()` on `/account` invokes full `wipeDeviceStorage: true` reset without server calls |
| **`usePreferencesStore` & `useThemeStore`** | `bookarium-navigation-preferences`, `bookarium-theme-preference` (`localStorage`) | `public.profiles.preferences` (`JSONB`) | 500ms Debounced (0ms Immediate Theme/Preset) Independent LWW Timestamps (`preferencesUpdatedAt` for `active` & `customDefaultsUpdatedAt` for `customDefaults`) across 20-key snapshots + pre-flush stale-preferences guard (`auth-profile-sync.ts`) + device-local `speechVoiceURI` & `offlineStorageLimitMb` (`250 MiB` default) | Reset to `FACTORY_PREFERENCES` (`theme: "light"`, `stickyScrollEnabled: true`, default TTS, `bookshelfViewMode: "shelf"`, `offlineStorageLimitMb: 250`) via `clearLocalUserStores({ wipeDeviceStorage: true })` |
| **Quote Pool & Passage LRU Caches** | `bookarium-quote-enriched-books-v1`, `bookarium-extracted-passages-v1` (`localStorage`) | `public.books.quotes` (`JSONB`, Read-Only) | `12h` TTL 48-volume (`DEFAULT_QUOTE_POOL_LIMIT = 48`) 2-spread rotating pool (`useBooks.ts`) + `30-day` TTL / `100`-book LRU dynamically extracted passages (`useBookPassageShuffle.ts`, `useHasMounted()`-gated for zero SSR/client mismatch) | Public domain literary quote caches (zero user PII); both `bookarium-extracted-passages-v1` (`clearCachedBookPassages()`) and `bookarium-quote-enriched-books-v1` (`clearCachedQuotePool()`) purged on `wipeDeviceStorage: true` |
| **`offline-storage` (IndexedDB)** | `BookariumOfflineDB` (`v2`: `offline_books` + `cover_cache`) | _Device-Local Unabridged & Rich Archive Cache_ | Human-initiated Offline Saves (`networkMode: "always"`, plain `.txt` & binary `archiveBlob` for `.epub` / `.html.zip` plus persisted `translators` bounded by `offlineStorageLimitMb` 250 MiB default) + Asynchronous Author Lifespan Back-Fill (`patchOfflineBookAuthors`) + Magic-Byte Validated R2 Cover Cache (`300` LRU / `30d` TTL) | Wiped completely via `clearAllOfflineBooks()` during `clearLocalUserStores({ wipeDeviceStorage: true })` |
| **Reader Scroll, Recovery Guard & SSR Hydration Cookies** | `bookarium-reader-scroll-*` (`sessionStorage`), `bookarium-consumed-recovery` (`localStorage`, 2h TTL), `bookarium-geo-country`, `bookarium-theme-preference`, `bookarium-auth-hint`, `bookarium-client-ip-sync` (`maxAge=120`), `sb-*-auth-token` (`Cookie`, protocol-aware `Secure`) | _Ephemeral / Edge SSR Session_ | Synchronous Edge Geo-IP Stamping (`src/proxy.ts`), Zero-Flash SSR Theme/Auth Hint Hydration (`src/app/(app)/layout.tsx`), Post-Server-Login/Refresh IP Sync (`reconcileClientSessionOrigin`), Cross-Tab Single-Use Recovery Consumption Guard (`auth-recovery.ts`), & Per-Tab Scroll Offset Restoration | `sessionStorage` scroll cleared alongside `bookarium_auto_heal_attempted` & full `localStorage` consumed-recovery key purged (`clearConsumedRecoveryMarker(null)`) on full device wipe / account deletion (`userId`-scoped clear on single-user sign-out); `bookarium-auth-hint` reset to `guest`; `bookarium-client-ip-sync` expired (`max-age=0`); `bookarium-theme-preference` reset to `light`; `sb-*-auth-token` session cookies cleared |

---

## ⏱️ Runtime Execution Workflows (Temporal Sequence Diagrams)

### 1. Cold Launch, Edge Geo-IP Resolution, Hydration & 7-Store Cloud Outbox Reconciliation (Diagram 5)

```mermaid
sequenceDiagram
    autonumber
    actor Reader as 👤 Reader Browser
    participant Proxy as 🌐 src/proxy.ts (Edge)
    participant Providers as ⚛️ src/app/providers.tsx
    participant Local as 💾 localStorage & IndexedDB
    participant Sync as 🔄 sync-utils.ts & preferences-sync.ts
    participant Supabase as ⚡ Supabase Cloud (RLS)

    Reader->>Proxy: GET / (or /bookshelf, /read/[id])
    Proxy->>Proxy: Resolve country (x-vercel-ip-country -> ?country -> cookie)
    Proxy->>Supabase: Refresh SSR Auth Session Cookie (updateSession • skipped when no sb-* cookie, JWT fresh >90s, /api/books*, or rsc=1)
    Proxy-->>Reader: HTML Shell + Set-Cookie (bookarium-geo-country) • next.config.ts 7 OWASP Headers
    Reader->>Providers: Mount RootLayout & Providers
    Providers->>Local: Hydrate 9 Persistent + useJurisdictionStore Zustand & IndexedDB (0ms)
    Providers->>Supabase: checkInitialUser() Flush PENDING_STORE_CLEANUP -> getSession() & onAuthStateChange
    alt Active Authenticated JWT Session (verifyActiveCloudSession) & Navigator Online
        Providers->>Sync: syncAllStoresWithCloud() (15s Cooldown + coalesceInFlightByUser)
        Sync->>Supabase: 1. Conditional Pre-Flush LWW Check & Flush Pending Outboxes (Bookshelf, Annotations, Pins, Symposiums, Profile)
        Sync->>Supabase: 2. Deterministic Paginated Parallel Select across 11 Client-Accessible User Tables
        Supabase-->>Sync: Cloud Rows (Scoped by auth.uid() & Symposium RLS)
        Sync->>Local: 3. Timestamp-Aware Tombstones + LWW Merge + Additive Habits Deltas + Non-Regressive Author Merge
        Sync->>Local: 4. Single-Commit Atomic Store Updates & Reconcile 20-Key Preferences JSONB
    else Cleared Auth Cookie on Signed-In State (!session && !hasSupabaseAuthCookie)
        Providers->>Local: resetClientAuthState (Coalesced Pre-Null Clear via PENDING_STORE_CLEANUP, Preserve offline_books)
    else Genuine Guest Mode or Offline
        Providers->>Local: Operate Offline-First from LocalStorage & IndexedDB (0 RLS Errors)
    end
```

### 2. Focus Reader Launch, Jurisdictional Gatekeeping (`HTTP 451`), Cloudflare R2 Streaming & Worker AST (Diagram 6)

```mermaid
sequenceDiagram
    autonumber
    actor Reader as 👤 Reader Browser
    participant Hook as 📖 useBookContent & WorkerHook
    participant IDB as 📦 IndexedDB (offline-storage.ts)
    participant API as 🛡️ GET /api/books/content
    participant Gate as ⚖️ metadata-cache & copyright-engine
    participant Upstream as ☁️ Private Cloudflare R2 (Strict)
    participant Worker as ⚙️ gutenberg.worker.ts

    Reader->>Hook: Navigate to /read/[id] (Warm Metadata from useReaderStore)
    Hook->>IDB: getOfflineBook(bookId) (networkMode: always)
    alt Cached in IndexedDB & Verified Public Domain Across Authors + Translators in Jurisdiction
        IDB-->>Hook: Return Unabridged Text / Archive Instantaneously (0ms, 100% Offline)
    else Restricted Locally or Online Fetch Required
        Hook->>API: GET /api/books/content?id=[id] (or Client HTTP 451 Gate)
        API->>API: Strict Query Allowlist, activeRateLimiter.check() (25 text / 8 contextless text / 90 cover via IPv6 /64 normalized key) & R2 Endpoint Validation
        API->>Gate: resolveBookMetadataStatus(id) (1. 5m LRU -> 2. Supabase 24h Data Cache [fail-closed] / 3. Unconfigured Featured Classics)
        Gate->>Gate: isBookPublicDomainInJurisdiction(authors, translators, country)
        alt Restricted in Client Jurisdiction (e.g. Life+70 / Life+100)
            Gate-->>API: Protected Status + Public Domain Unlock Year
            API-->>Hook: HTTP 451 Unavailable For Legal Reasons
            Hook-->>Reader: Render ReaderErrorView with Declarative CopyrightNoticeBanner
        else Public Domain Verified
            API->>Upstream: Fetch Content (Direct ReadableStream -> Tier 1: Strict Private R2 .txt.gz, .epub & .html.zip (404 + availableFormat / 503 fail-closed, 0 PG fallback))
            Upstream-->>API: UTF-8 Plain-Text Stream or Binary Archive (.epub / .html.zip)
            API-->>Hook: 200 OK (max-age=3600, Vercel-CDN s-maxage=604800, Vary: Accept-Encoding on Life+100 / x-vercel-ip-country, Accept-Encoding, Vercel-Cache-Tag: book-content,book:{id})
            Hook-->>IDB: Explicit human Download only (.txt or archiveBlob; 250 MiB default limit — zero auto-cache)
        end
    end
    alt Plain-Text (.txt via useBookContent)
        Hook->>Worker: postMessage({ id, bookIdentity, contentText?, fontSize })
        Worker->>Worker: cache rawChapters by bookIdentity/contentText -> calculateVolumePageSpread
        Worker-->>Hook: GutenbergWorkerOutput ({ id, chaptersWithPagination, totalVolumePages })
        Hook-->>Reader: Render ReaderSurface & Scroll to Canonical bookmarkText DOM Range
    else Rich Archive (.epub / .html.zip via useRichBookArchive)
        Hook->>Hook: parseRichArchive() (25/64 MiB pre-inflation filter, namespace-scoped DOMParser allowlist) -> buildPaginatedRichChapters()
        Hook-->>Reader: Render Pure-JSX EpubContentRenderer (Paginated / Scroll & EPUB <-> HTML Export)
    end
```

### 3. Offline Mutation Queueing, Adaptive Offline Catalog & Reconnect Outbox Replay (Diagram 7)

```mermaid
sequenceDiagram
    autonumber
    actor Reader as 👤 Reader Browser
    participant Net as 📡 useNetworkStatus & sw.js (v12)
    participant Catalog as 📚 Adaptive Offline Catalog
    participant Stores as ⚡ Zustand Stores & Local Outboxes
    participant Sync as 🔄 Bookshelf & 7-Store Sync Engine
    participant Cloud as ⚡ Supabase Cloud

    Reader->>Net: Device Loses Connectivity (window offline event)
    Net-->>Reader: Navbar Red Offline Indicator (data-testid=navbar-offline-dot)
    Reader->>Catalog: Browse / or /read/[id]
    Net-->>Catalog: Serve Cached App Shell (sw.js v12) + IndexedDB Volumes (useOfflineCatalogFallback)
    Catalog-->>Reader: Dim Uncached Books (isUnavailableOffline) with Not Downloaded Badges
    Reader->>Stores: Mutate Library Offline (Save Book, Move Shelf, Pin Accolade, Read & Bookmark)
    Stores->>Stores: Apply Optimistic State + Append Action to Persistent localStorage Outbox
    Reader->>Net: Device Regains Connectivity (window online event)
    Net->>Sync: Trigger syncAllStoresWithCloud() & flushPendingProfileUpdates()
    Sync->>Sync: Acquire Per-User In-Flight Mutex (outboxFlushController)
    Sync->>Cloud: Replay Outbox Actions Sequentially & Upsert Latest Reading/Habit Coordinates
    Cloud-->>Sync: 200 OK Confirmed
    Sync->>Stores: Clear Replayed Outbox Entries & Reconcile Canonical Cloud State
```

---

> *Compiled from Source AST by [`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js) — [← Return to Architecture Hub](../ARCHITECTURE.md).*
