# System Contracts — UI & Feature Components

[← Back to System Contracts Hub](../SYSTEM_CONTRACTS.md)

> **Auto-Generated Contract Slice**: Compiled by [`scripts/generate-contracts-docs.js`](../../scripts/generate-contracts-docs.js) (`npm run docs:contracts` / `npm run docs:sync`). Contracted Focus Reader, Compendium, Account, Auth, Fellowship, and Catalog UI components.

### Layer: UI & Feature Components (65 Contracted)

#### [`src/components/account/AccountActiveSessionsCard.tsx`](../../src/components/account/AccountActiveSessionsCard.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Account Security active session viewer listing parsed device labels, masked client IPs (`formatSessionIpAddress`), timestamps, and per-session / global / other-device sign-out triggers.
- **Behavioral Invariants (`@invariant`)**:
  - Render parsed session fingerprints purely via `parseSessionDevice` and `formatSessionIpAddress` without exposing unmasked raw IP strings, disable mutation/refresh triggers when `isOffline` is true, and gate remote revocation actions through parent `ConfirmActionModal` callbacks (`onRequestRevokeSession`, `onRequestSignOutOthers`, `onRequestSignOutAll`).
- **Design Rationale (`@rationale`)**:
  - Separating session presentation from remote RPC revocation orchestration keeps security audit state deterministic while preventing accidental single-click session invalidation.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSecuritySection.tsx`](../../src/components/account/AccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountActiveSessionsCard.test.tsx`](../../src/components/account/AccountActiveSessionsCard.test.tsx) (2 tests)

#### [`src/components/account/AccountConnectedAccountsCard.tsx`](../../src/components/account/AccountConnectedAccountsCard.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Account Security Google OAuth identity linking and unlink-lockout protection card (`AccountConnectedAccountsCard`).
- **Behavioral Invariants (`@invariant`)**:
  - Disable both Google linking and disconnection when `isOffline` is true, enforce `!canUnlinkGoogle` lockout protection with `google-unlink-lockout-hint` so OAuth-only users cannot unlink their sole authentication method without setting a password first, and route disconnects through `onRequestDisconnect`.
- **Design Rationale (`@rationale`)**:
  - Enforcing identity-lockout guardrails directly in the UI alongside Supabase identity checks prevents users from stranding themselves outside their accounts.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSecuritySection.tsx`](../../src/components/account/AccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountConnectedAccountsCard.test.tsx`](../../src/components/account/AccountConnectedAccountsCard.test.tsx) (2 tests)

#### [`src/components/account/AccountDeleteModal.tsx`](../../src/components/account/AccountDeleteModal.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Email-verified self-service account deletion request modal (`AccountDeleteModal`) displaying itemized server/device erasure scope and optional Turnstile verification.
- **Behavioral Invariants (`@invariant`)**:
  - Gate `onRequestDeletion(captchaToken)` behind `TurnstileChallengePanel` whenever `getTurnstileSiteKey()` is configured, prevent modal dismissal during active email dispatch (`isSendingDeletionEmail`), and itemize permanent erasure including `deletion challenge & invite throttle telemetry` and same-browser offline downloads across both pre-send and post-send views.
- **Design Rationale (`@rationale`)**:
  - Requiring Turnstile verification and identical pre/post-send erasure disclosures upholds Rule-9 deletion parity and protects passwordless deletion OTP endpoints from automated abuse.
- **Governing Decisions (`@adr`)**: [ADR-072](../decisions/adr-066-079.md), [ADR-073](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/ConnectedAccountSecuritySection.tsx`](../../src/components/account/ConnectedAccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountDeleteModal.test.tsx`](../../src/components/account/AccountDeleteModal.test.tsx) (4 tests)

#### [`src/components/account/AccountGuestWorkspace.tsx`](../../src/components/account/AccountGuestWorkspace.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Unauthenticated Account Hub workspace rendering guest preferences/habits tabs (for both online and offline guests), sign-in prompts, and Rule-9 local browser erasure controls (`clear-guest-local-data`).
- **Behavioral Invariants (`@invariant`)**:
  - Place the offline guest workspace (`guest-offline-workspace`) above `guest-signin-card` when `isOffline` is true, and render the online guest workspace (`guest-online-workspace`, containing `ConnectedAccountPreferencesSection` with its embedded `OfflineStorageLimitCard` and zero duplicate quota cards) below `guest-signin-card` when online; disable sign-in CTA when offline, and require two-step `ConfirmActionModal` confirmation (guarded by `isClearingGuestData`) before invoking `onClearGuestDeviceData()` to wipe all local stores, IndexedDB books/covers, app-shell caches, `sessionStorage`, functional theme/navigation cookies, and client quote/passage caches.
- **Design Rationale (`@rationale`)**:
  - Keeping full local data erasure accessible to signed-out guest readers honors GDPR privacy-by-design (`Rule 9`) without requiring an online session.
- **Governing Decisions (`@adr`)**: [ADR-069](../decisions/adr-066-079.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountGuestWorkspace.test.tsx`](../../src/components/account/AccountGuestWorkspace.test.tsx) (2 tests)

#### [`src/components/account/AccountLibraryDefaultsSubPanel.tsx`](../../src/components/account/AccountLibraryDefaultsSubPanel.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Preferences Studio card exposing cloud-synced default view layouts and page sizes for Catalog (`catalogViewMode`, `catalogPageSize`), Bookshelf (`bookshelfViewMode`), and Compendium (`compendiumBrowseMode`, `compendiumPageSize`).
- **Behavioral Invariants (`@invariant`)**:
  - Render accessible `aria-pressed` segmented button controls synced via `on*` callbacks from `ConnectedAccountPreferencesSection` with zero direct store imports.
- **Design Rationale (`@rationale`)**:
  - Grouping Catalog, Bookshelf, and Compendium browsing defaults inside `/account` gives scholars one durable place to configure library presentation across devices.
- **Governing Decisions (`@adr`)**: [ADR-009](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountLibraryDefaultsSubPanel.test.tsx`](../../src/components/account/AccountLibraryDefaultsSubPanel.test.tsx) (1 test)

#### [`src/components/account/AccountPasswordFormCard.tsx`](../../src/components/account/AccountPasswordFormCard.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Account Security password update, initial password setup (OAuth accounts), high-entropy password generator, and Turnstile-gated reset email card.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `MIN_PASSWORD_LENGTH` (`8` chars) hints, render progressive Supabase reauthentication nonce verification inputs when `needsReauthNonce` is active, require single-use Cloudflare Turnstile token verification (`requiresPasswordTurnstile = Boolean(turnstileSiteKey && !isRecoveryMode && hasPasswordIdentity)`) before submitting password updates, reset Turnstile widgets cleanly in `finally` blocks on both reset requests and password submissions, and keep offline hints/disabled states enforced when `isOffline` is true.
- **Design Rationale (`@rationale`)**:
  - Isolating Turnstile token lifecycle and password confirmation state from `AccountSecuritySection` prevents bot-protection regressions during security UI refactors.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSecuritySection.tsx`](../../src/components/account/AccountSecuritySection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountPasswordFormCard.test.tsx`](../../src/components/account/AccountPasswordFormCard.test.tsx) (4 tests)

#### [`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Account Hub Reader Typography, Layout (`Single Page` | `2-Page Spread`), Spoiler Shield, Exit Bookmark Reminder, and 3-mode `Default Page Turn Animation` (`3D Flip` | `Fade` | `Off`) panel with live Specimen Preview (`Test Flip`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `Test Flip` aligned with `ReaderSurface` by reusing `ReaderPageCurlOverlay` (`variant="specimen"`), leave `[data-testid="preferences-typography-preview"]` untransformed in `'3d'` mode, render a compact 2-column open-book preview when `pageLayout === 'spread' && readingMode === 'paginated'`, apply `'fade'` / `'off'` classes declaratively, and honor OS `prefers-reduced-motion: reduce` on interactive preview turns.
- **Design Rationale (`@rationale`)**:
  - Sharing `ReaderPageCurlOverlay` across Reader and Account Studio prevents preview/reader drift and duplicates zero animation logic.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountTypographySubPanel.test.tsx`](../../src/components/account/AccountTypographySubPanel.test.tsx) (6 tests)

#### [`src/components/account/AccountWorkspaceSkeleton.tsx`](../../src/components/account/AccountWorkspaceSkeleton.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Layout-matched loading placeholder for the 4-tab Scholar Account Hub (`account-dashboard-skeleton` during session hydration and `account-suspense-skeleton` with optional outer chrome during React Suspense).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve `role="status"`, accessible label, `includeChrome` toggle, and exact `data-testid={testId}` forwarding.
- **Design Rationale (`@rationale`)**:
  - Moving the static skeleton markup out of `account/page.tsx` keeps the route shell focused on tabs, recovery verification, and layout composition.
- **Governing Decisions (`@adr`)**: [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/AccountWorkspaceSkeleton.test.tsx`](../../src/components/account/AccountWorkspaceSkeleton.test.tsx) (2 tests)

#### [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Store-connected Account Preferences adapter synchronizing reader/speech/library-browsing preferences (`schedulePreferencesCloudSync`), custom preset snapshots, device-local `speechVoiceURI`, and device-local `offlineStorageLimitMb` quota telemetry.
- **Behavioral Invariants (`@invariant`)**:
  - Keep persisted cloud-synced reader, narration, and library-browsing preferences (20-key snapshot) aligned with `schedulePreferencesCloudSync()`, keep `speechVoiceURI` and `offlineStorageLimitMb` strictly device-local without scheduling cloud writes, derive effective `fontSize`/`pageTransition` fallbacks against `usePerformanceTier` before explicit customization, and bind `useOfflineBooks().storageQuota` directly.
- **Design Rationale (`@rationale`)**:
  - Isolating granular Zustand `useShallow` store subscriptions inside this connector prevents preference adjustments from triggering full Account Hub re-renders.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md), [ADR-020](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountGuestWorkspace.tsx`](../../src/components/account/AccountGuestWorkspace.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/ConnectedAccountPreferencesSection.test.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.test.tsx) (1 test)

#### [`src/components/account/ConnectedAccountSecuritySection.tsx`](../../src/components/account/ConnectedAccountSecuritySection.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Store-connected Account Security adapter invoking `useAccountSecurityActions` over `useAuthStore` (`useShallow`), rendering both presentational `<AccountSecuritySection />` and `<AccountDeleteModal />`, exposing imperative `refreshSessions()` via `forwardRef`/`useImperativeHandle`, and bridging modal-open and session-refreshing state back to `account/page.tsx`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `AccountSecuritySection` purely presentational without altering its 54-prop contract, isolate all security store selectors, `onGlobalSignOutError` forwarding, and `AccountDeleteModal` mounting inside this connector, and notify `onModalOpenChange` and `onRefreshingSessionsChange` strictly via `useEffect`.
- **Design Rationale (`@rationale`)**:
  - Mirrors `ConnectedAccountPreferencesSection` to eliminate 54-prop drilling in `account/page.tsx` while keeping `AccountSecuritySection.test.tsx` 100% untouched.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/ConnectedAccountSecuritySection.test.tsx`](../../src/components/account/ConnectedAccountSecuritySection.test.tsx) (1 test)

#### [`src/components/account/OfflineStorageLimitCard.tsx`](../../src/components/account/OfflineStorageLimitCard.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared device-local IndexedDB storage quota & persistence card displaying exact `offline_books` usage, MB/GB/Browser Limit presets, separate browsing cover-cache / app-shell delta notes, and `navigator.storage.persist()` eviction protection.
- **Behavioral Invariants (`@invariant`)**:
  - Render all `OFFLINE_STORAGE_LIMIT_PRESETS` (`100 | 250 | 500 | 1024 | 2048 | null`, prepending legacy `50` only when actively persisted), format MB vs. GB cleanly via `formatOfflineStorageLimit` and `formatOfflineStorageBytes`, expose a `role="progressbar"` quota utilization bar when a numeric limit is active (`bg-destructive` `>= 95%`, `bg-warning` `>= 80%`, `bg-primary` `< 80%`), disclose non-counted browser cache deltas when `browserUsageBytes - offlineUsageBytes >= 0.1 MiB`, and expose interactive `Protect Storage` persistence upgrade when `isStoragePersisted === false` with `role="status"` feedback if the browser denies or skips persistence.
- **Design Rationale (`@rationale`)**:
  - Sharing one presentational card across `AccountPreferencesSection` and online `AccountGuestWorkspace` eliminates JSX drift and clarifies exact `offline_books` limits vs. browser-wide origin caches.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/OfflineStorageLimitCard.test.tsx`](../../src/components/account/OfflineStorageLimitCard.test.tsx) (3 tests)

#### [`src/components/account/SeasonalChallengesCard.tsx`](../../src/components/account/SeasonalChallengesCard.tsx)

- **Intended Scope (`@scope`)**: Zero-UGC quarterly seasonal reading anthology showcase (`SeasonalChallengesCard`) mounted in both the authenticated Account Habits tab and the unauthenticated Guest/Offline workspace.
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate progress deterministically via `evaluateSeasonalChallenges` over local `useBookshelfStore` and `useReaderStore` state with zero network calls, display the active calendar season first with manual season preview tabs (`winter | spring | summer | autumn`), and link every curated classic strictly to internal `ROUTES.READ(id)` and `ROUTES.COMPENDIUM_BOOK(id)` routes.
- **Design Rationale (`@rationale`)**:
  - Keeping seasonal reading anthologies 100% client-side and curated eliminates UGC moderation liability and server quota while giving both guest and signed-in scholars engaging Milestone 13 goals.
- **Governing Decisions (`@adr`)**: [ADR-027](../decisions/adr-001-035.md), [ADR-033](../decisions/adr-001-035.md), [ADR-097](../decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/components/account/AccountGuestWorkspace.tsx`](../../src/components/account/AccountGuestWorkspace.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/SeasonalChallengesCard.test.tsx`](../../src/components/account/SeasonalChallengesCard.test.tsx) (3 tests)

#### [`src/components/account/symposium/ScholarDirectorySubTab.tsx`](../../src/components/account/symposium/ScholarDirectorySubTab.tsx)

- **Intended Scope (`@scope`)**: Lazy, collapsed-by-default double-opt-in Public Scholar Directory panel inside `AccountSymposiumSection` displaying non-bio opted-in scholar cards, pinned Ex-Libris bookplate badges, public shelf counts, 1-click Reader Circle invitations, and bounded `1..10` pagination.
- **Behavioral Invariants (`@invariant`)**:
  - Keep directory collapsed (`isExpanded = false`) on mount so Account Hub emits zero directory network requests until the scholar clicks `"Browse Scholar Directory"`, never render free-text bios on grid cards, disable invite buttons for self/connected/pending/offline rows, and preserve bounded pagination (`1..10`).
- **Design Rationale (`@rationale`)**:
  - Lazy expansion plus Edge-cached non-bio cards prevents cold Account Hub quota spikes and protects opted-in scholars from unmoderated text scraping.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-097](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/account/AccountSymposiumSection.tsx`](../../src/components/account/AccountSymposiumSection.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/account/symposium/ScholarDirectorySubTab.test.tsx`](../../src/components/account/symposium/ScholarDirectorySubTab.test.tsx) (2 tests)

#### [`src/components/auth/AuthPasswordFields.tsx`](../../src/components/auth/AuthPasswordFields.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Password, show/hide toggle, `Forgot password?` / `Suggest Strong Password` clipboard action, `sign_up` Confirm Password field, and live `<PasswordStrengthMeter />` for `AuthModal`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `htmlFor`/`id` bindings deterministic via `titleId`, enforce `MIN_PASSWORD_LENGTH` on `sign_up` inputs, and preserve the `"Copied to Clipboard!"` confirmation state.
- **Design Rationale (`@rationale`)**:
  - Isolating ~110 lines of password inputs keeps `AuthModal` focused on dialog layout, Turnstile lifecycle, and view transitions without coupling to Account re-authentication fields.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-008](../decisions/adr-001-035.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/auth/AuthModal.tsx`](../../src/components/auth/AuthModal.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/auth/AuthPasswordFields.test.tsx`](../../src/components/auth/AuthPasswordFields.test.tsx) (2 tests)

#### [`src/components/auth/TurnstileChallengePanel.tsx`](../../src/components/auth/TurnstileChallengePanel.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Shared Cloudflare Turnstile bot-protection wrapper (`TurnstileChallengePanel`) composing `TurnstileWidget` across auto-submit and gated verification flows in `AccountPasswordFormCard`, `AccountIdentityCard`, `AccountDeleteModal`, and `/auth/confirm-deletion`.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve consistent `panelTestId`/`widgetTestId` test contracts, forward `onToken`/`onError`/`onCancel` cleanly, and suppress widget rendering when `resolvedSiteKey` (`siteKey !== undefined ? (siteKey || '').trim() : getTurnstileSiteKey()`) is empty in unconfigured local/test environments.
- **Design Rationale (`@rationale`)**:
  - Centralizing Turnstile framing, prompt copy, and error banners prevents UI/accessibility divergence across sign-in, password update, email resend, and GDPR deletion challenges.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-072](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/components/account/AccountDeleteModal.tsx`](../../src/components/account/AccountDeleteModal.tsx), [`src/components/account/AccountIdentityCard.tsx`](../../src/components/account/AccountIdentityCard.tsx), [`src/components/account/AccountPasswordFormCard.tsx`](../../src/components/account/AccountPasswordFormCard.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/auth/TurnstileChallengePanel.test.tsx`](../../src/components/auth/TurnstileChallengePanel.test.tsx) (3 tests)

#### [`src/components/auth/TurnstileWidget.tsx`](../../src/components/auth/TurnstileWidget.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Shared Cloudflare Turnstile Managed CAPTCHA widget wrapper for authentication, resend verification, and account password-reset forms.
- **Behavioral Invariants (`@invariant`)**:
  - Render zero external scripts, containers, or UI overhead when `getTurnstileSiteKey()` is blank or `active` is false, load `challenges.cloudflare.com/turnstile/v0/api.js` via Next.js `<Script strategy="lazyOnload">` (skipping `ReactDOM.preload` so zero un-nonced `<link rel="preload">` tags are injected while remaining trusted automatically under `'strict-dynamic'` without serializing plaintext CSP nonces into client RSC payloads), resolve `theme="auto"` against `useThemeStore` (`'dark'` for Dark/Sepia, `'light'` for Light), expose `role="status"` loading state and an interactive `Retry` control on load/widget error, isolate per-mount widget lifecycles via `removeTurnstileInstance`, and clear tokens deterministically on reset/expiration/error callbacks.
- **Design Rationale (`@rationale`)**:
  - Keeping CAPTCHA rendering strictly optional and keyless-graceful preserves 100% zero-config local/offline usability while hardening public auth forms in production deployments without leaking CSP nonces or emitting preload violations.
- **Governing Decisions (`@adr`)**: [ADR-022](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/components/account/AccountDeleteModal.tsx`](../../src/components/account/AccountDeleteModal.tsx), [`src/components/account/AccountIdentityCard.tsx`](../../src/components/account/AccountIdentityCard.tsx), [`src/components/account/AccountPasswordFormCard.tsx`](../../src/components/account/AccountPasswordFormCard.tsx), …)
- **Cross-Boundary Coupling**: Env Vars: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
- **Test Contract**: [`src/components/auth/TurnstileWidget.test.tsx`](../../src/components/auth/TurnstileWidget.test.tsx) (2 tests)

#### [`src/components/compendium/CompendiumAcademicCitations.tsx`](../../src/components/compendium/CompendiumAcademicCitations.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Academic citations panel (`data-testid="dossier-citations"`) for `CompendiumBookDossier` generating canonical MLA, APA, Chicago, and BibTeX citations with timed clipboard copy feedback via `useCopyFeedback`.
- **Behavioral Invariants (`@invariant`)**:
  - Derive canonical URLs strictly from `SITE_CONFIG.SITE_URL` + `ROUTES.READ(book.id)`, clear transient `"Copied"` feedback when switching citation styles, and clean up clipboard timers automatically via `useCopyFeedback`.
- **Design Rationale (`@rationale`)**:
  - Encapsulating citation style selection and clipboard acknowledgment trims ~95 lines from `CompendiumBookDossier` and replaces its manual timeout ref with the shared `useCopyFeedback` hook.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumAcademicCitations.test.tsx`](../../src/components/compendium/CompendiumAcademicCitations.test.tsx) (1 test)

#### [`src/components/compendium/CompendiumArchiveObservatory.tsx`](../../src/components/compendium/CompendiumArchiveObservatory.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Lazy-loaded zero-dependency macro Archive Observatory panel for `/compendium?tab=observatory` summarizing all indexed public-domain volumes across 4 KPIs (`Archive Volumes`, `Total 30d Reads`, `Languages`, `Indexed Collections`) and 4 views (`Overview & Clearance`, `Centuries & Subjects`, `Most-Read Classics`, `Top Authors`) via shared `CompendiumChartPrimitives`.
- **Behavioral Invariants (`@invariant`)**:
  - Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useCorpusStats`), compute every metric exclusively through `buildCorpusStatsSnapshot` (`src/lib/compendium-corpus-stats.ts`), disclose `full_catalog` weekly snapshot vs. `directory_fallback` scope explicitly, link `Most-Read Classics` bars to `?book=<id>` and verified `Top Authors` bars to `?author=<Name>`, and preserve Light/Dark/Sepia contrast, `tabular-nums`, and `motion-reduce:transition-none`.
- **Design Rationale (`@rationale`)**:
  - Offering a macro library observatory inside a lazy-loaded `/compendium` tab gives scholars whole-archive visibility at zero initial bundle cost and zero runtime `GROUP BY` scans.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumArchiveObservatory.test.tsx`](../../src/components/compendium/CompendiumArchiveObservatory.test.tsx) (2 tests)

#### [`src/components/compendium/CompendiumArchivePanels.tsx`](../../src/components/compendium/CompendiumArchivePanels.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Directory grids (`CompendiumAuthorsGridPanel`, shared `CompendiumTaxonomyGridPanel`, `CompendiumHubDirectoryGrid` with live Genre/Language/Era volume counts, compact Language Distribution Share Bar, and clickable 6-Era Corpus strip), archive timeline view with zero-network interactive 7-century Author/Volume distribution histogram (`CompendiumTimelinePanel`), shared filter empty-state card (`CompendiumEmptyFilterState`), and dual-mode footer (`CompendiumPaginationFooter`) for `/compendium`, supporting default pagination (`12/24/48` with `Prev`, numeric page jump, and `Next`) plus optional progressive `Load More` browsing.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all directory grids and `CompendiumTimelinePanel` 100% in-memory over provided items/buckets, render `CompendiumEmptyFilterState` (with optional `onResetFilters` trigger) across all 6 filterable directory tabs when zero entries match, construct every hub route via `ROUTES.*`, and synchronize the editable page-jump input during render without `setState`-in-`useEffect`.
- **Design Rationale (`@rationale`)**:
  - Consolidating the directory grids and one shared pagination/load-more footer inside `CompendiumArchivePanels` deduplicates identical `reading_lists`/`categories` markup and trims ~170 lines from `CompendiumClient`.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumArchivePanels.test.tsx`](../../src/components/compendium/CompendiumArchivePanels.test.tsx) (5 tests)

#### [`src/components/compendium/CompendiumAuthorBibliographyView.tsx`](../../src/components/compendium/CompendiumAuthorBibliographyView.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Author bibliography detail view (`data-testid="compendium-author-view"`) for `/compendium?author=<Name>` combining contributor metadata, overlapping-lifespan contemporaries, `Bibliography` / lazy `Statistics` sub-tabs (`next/dynamic` `CompendiumAuthorStats` + `useAuthorStats`), and Works vs. Related edition grids.
- **Behavioral Invariants (`@invariant`)**:
  - Reset `authorSubTab` back to `'bibliography'` during render whenever `selectedAuthorParam` changes (zero `setState`-in-`useEffect`), treat `isPlaceholderAuthorBooks` as loading on `Bibliography` so author switches never flash stale results while unblocking `Statistics` immediately when `authorStatsQuery.data?.stats` is already cached, gate `useAuthorStats` strictly to when the `Statistics` tab is active and online, thread `allCollections`/`onOpenCollection` for clickable `Archive Shelves`, and construct every author/catalog link via `ROUTES.*` or `encodeURIComponent`.
- **Design Rationale (`@rationale`)**:
  - Moving the author profile, sub-tabs, and bibliography grids out of `CompendiumClient` isolates lazy statistics hydration and keeps the root atlas coordinator concise.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumAuthorBibliographyView.test.tsx`](../../src/components/compendium/CompendiumAuthorBibliographyView.test.tsx) (3 tests)

#### [`src/components/compendium/CompendiumAuthorStats.tsx`](../../src/components/compendium/CompendiumAuthorStats.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Lazy-loaded zero-dependency author analytics panel for `/compendium?author=<Name>` combining a 4-KPI summary strip, explicit full-catalog vs. sample-scope disclosure, and a 4-view multi-graph switcher (`Popularity` ranked `#1`–`#10` bars with `ChevronRight` and cold `onSelectBookId` click-through, `Subjects & Themes` with clickable `Archive Shelves` linking into `?collection=<slug>`, `Formats & Languages` with swatch-paired `Solo`/`Co-authored` Authorship Split and 3-color `Cleared`/`Restricted`/`Total` coverage bars, and `Lifespan & Eras` Gantt) rendered via shared `CompendiumChartPrimitives`.
- **Behavioral Invariants (`@invariant`)**:
  - Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useAuthorStats`), compute every metric exclusively through `buildAuthorStatsSnapshot` (`src/lib/compendium-utils.ts`), disclose whether weekly `full_catalog` snapshots or visitor-country `limit: 48` samples back the view, render ranked clickable Popularity rows (`#1`–`#10` + `ChevronRight`) without redundant pinned readout banners, keep Authorship Split bars strictly `Solo` vs. `Co-authored` with separate translator/related lines, render color-coded statutory markers + 3-tick x-axis on Lifespan Gantt, apply `tabular-nums`, expose native button rows and `role="img"` SVG labels for WCAG accessibility, honor Light/Dark/Sepia CSS variables and `sepia:text-emerald-300`/`sepia:text-amber-300` contrast, and respect `prefers-reduced-motion` (`motion-reduce:transition-none`).
- **Design Rationale (`@rationale`)**:
  - Keeping author visualizations dependency-free eliminates ~105–125 kB of charting bundle weight, passes supply-chain/license gates with zero new packages, renders natively across all 3 Bookarium themes, and shares primitives with `CompendiumCollectionStats`.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumAuthorBibliographyView.tsx`](../../src/components/compendium/CompendiumAuthorBibliographyView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumAuthorStats.test.tsx`](../../src/components/compendium/CompendiumAuthorStats.test.tsx) (3 tests)

#### [`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Full-page inline bibliographic dossier (`CompendiumBookDossier`) for `/compendium?book=<ID>`, surfacing cover art, all available formats/actions (including lazy-loaded progress-free `<ReaderShareModal />`), clickable authors & translators, subjects & bookshelves, relational cross-language editions (`isOriginal`), lazy-loaded featured quotes, regional-conglomerate 4-rule Public Domain Passport (with `"Your Region"` pill, contributor death-year anchor, and collapsible `Covered Countries & Exceptions` chip breakdown), and 1-click MLA/APA/Chicago/BibTeX citations.
- **Behavioral Invariants (`@invariant`)**:
  - Render inline inside `/compendium`'s `max-w-7xl` `<main>` canvas (zero new SSR route, zero SEO cannibalization with `/read/[id]`, native document scroll on phones/tablets, sticky 2-column desktop rail), hydrate from `initialBook` or fetch `/api/books?ids=<id>&include_restricted_metadata=true&include_quotes=true` in a single request (skipping `useFeaturedQuotes` whenever `Array.isArray(book.quotes)` is already present), keep `useBookCopyright` clearance enforced on `Read Online`/`Save Offline`/`Download Formats`, reuse `<ReaderShareModal allowProgressToggle={false} showSymposiumSection={false} />` lazy-loaded on Share click, guard `Escape` exit while Share or Formats drawers are open, disable noisy Tier-2 fallback search inside `useBookTranslations` (`enableFallbackSearch: false`), load `useFeaturedQuotes([book.id])` strictly while open when inline quotes are absent, delegate the 4-rule Public Domain Passport to `<CompendiumPublicDomainPassport />`, and construct every navigation link via `ROUTES.*` or `encodeURIComponent`.
- **Design Rationale (`@rationale`)**:
  - Keeping deep bibliographic metadata, statutory copyright reasoning, translations, and scholarly citations in an on-demand dossier prevents cluttering main catalog cards and avoids minting redundant SSR pages.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumBookDossier.test.tsx`](../../src/components/compendium/CompendiumBookDossier.test.tsx) (6 tests)

#### [`src/components/compendium/CompendiumBottomDock.tsx`](../../src/components/compendium/CompendiumBottomDock.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Floating bottom capsule dock for `/compendium` built on `AmbientCapsuleDock` and `useAmbientDockScrollState`, offering quick Search (or Back to Directory in `?author=` / `?collection=` modes), a slide-in `CompendiumFilterDrawer` trigger with active counter badge, 1-tap Quick Sort toggle, and context-aware Scroll to Top.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse `AmbientCapsuleDock` + `useAmbientDockScrollState` + `resolveAccessibleScrollBehavior('smooth')`, delegate multi-field filtering to `<CompendiumFilterDrawer />` via `onOpenFilters` (mirroring `CatalogMobileBottomDock`), hide cleanly whenever `isDossierOpen` is true while the full-page inline book dossier view is open, hide the empty disabled Scroll-to-Top capsule at scroll top when no primary actions are available (e.g. `Historical Eras`, `Observatory`), keep pinned awake when `isAtTop && hasPrimaryActions` or while Search/Filter drawer is open, dismiss open Search popover on `Escape` or outside `pointerdown`, and perform `0` network calls.
- **Design Rationale (`@rationale`)**:
  - Adapting Bookarium's shared frosted capsule dock gives `/compendium` mobile-friendly one-handed search, drawer filtering, sorting, and back-to-top ergonomics consistent with Catalog, Bookshelf, Notebook, and Account.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumBottomDock.test.tsx`](../../src/components/compendium/CompendiumBottomDock.test.tsx) (7 tests)

#### [`src/components/compendium/CompendiumChartPrimitives.tsx`](../../src/components/compendium/CompendiumChartPrimitives.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared zero-dependency SVG/CSS visualization primitives for `/compendium` author and collection statistics panels (`CHART_SLICE_COLORS`, `StatsKpiCard`, `StatsScopeNotice`, `RankedPopularityBarList`, `HorizontalMetricBarList`, `SemanticDonutCard`, `ClearanceMetersCard`).
- **Behavioral Invariants (`@invariant`)**:
  - Use strictly theme-native CSS variables and Light/Dark/Sepia-accessible contrast tokens (`sepia:text-emerald-300`, `sepia:text-amber-300`), enforce `tabular-nums`, expose `role="img"` labels on semantic SVGs and clearance bars, render clickable bars as native `<button>` elements with `ChevronRight`, and honor `motion-reduce:transition-none`.
- **Design Rationale (`@rationale`)**:
  - Extracting shared primitives eliminates duplicated donut, KPI, clearance, and metric-bar markup across `CompendiumAuthorStats` and `CompendiumCollectionStats` while keeping zero charting bundle dependencies.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/compendium/CompendiumArchiveObservatory.tsx`](../../src/components/compendium/CompendiumArchiveObservatory.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../../src/components/compendium/CompendiumArchivePanels.tsx), [`src/components/compendium/CompendiumAuthorStats.tsx`](../../src/components/compendium/CompendiumAuthorStats.tsx), [`src/components/compendium/CompendiumCollectionStats.tsx`](../../src/components/compendium/CompendiumCollectionStats.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumChartPrimitives.test.tsx`](../../src/components/compendium/CompendiumChartPrimitives.test.tsx) (4 tests)

#### [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Interactive client workspace for `/compendium` uniting the 8-tab Directory & Archive Explorer (`Authors`, `Reading Lists`, `Categories`, `Genres`, `Languages`, `Historical Eras`, `Timeline`, and lazy `Observatory`) with centered `<SectionHeader />`, `<EditorialUnderlineTabs variant="underline" />`, delegated inline `<CompendiumDirectoryFilterBar />` filter bar (primary `Filter` submit trigger + `CollectionSortDropdown` + `<Input variant="search" />`), `?author=<Name>` Author Bibliography (with `Bibliography` default | lazy `Statistics` sub-tab, Works vs. Related partitioning, and in-memory Contemporaries), `?collection=<slug>` inline `<CompendiumCollectionView />` (Reading Lists / Categories with sibling pills and live jurisdiction filtering), `?book=<ID>` `<CompendiumBookDossier />`, slide-in `<CompendiumFilterDrawer />`, and floating `<CompendiumBottomDock />` (dedicated drawer trigger).
- **Behavioral Invariants (`@invariant`)**:
  - Route all dynamic URL transitions through `ROUTES.COMPENDIUM*` or `encodeURIComponent` using History API `window.history.pushState` (+ `popstate` and render-time `searchParamsKey` sync) so in-page tab/author/collection/dossier navigation incurs `0` Vercel RSC/Proxy round-trips, keep `?author=` and `?collection=` mutually exclusive, seed `useCatalogTaxonomies({ initialData })` into the shared 1h `['catalog-taxonomies']` React Query cache (aligned with `/api/books/taxonomies` `max-age=3600`), honor `stickyScrollEnabled` via `useScrollDirection` and register chrome state with `useRegisterAppShellChrome` (rendering fallback `<Navbar />` only outside `<AppShellChromeProvider>`), support same-tab `Compendium` click reset back to directory root + smooth scroll-to-top, gate mobile horizontal view-swipe navigation (`useMobileViewSwipe` + `useViewSwipeTransition`) behind `useTouchDevice()` and mobile viewport checks (`data-view-transition-stage="true"` on `<main>`, disabled while the filter drawer or `?book=` dossier is open, with `data-no-swipe="true"` on `CompendiumBottomDock` and `EditorialUnderlineTabs`), delegate staged inline filter drafts (`<CompendiumDirectoryFilterBar />` via `onCommitFilters`, zero `setState`-in-`useEffect`), clear `query` when switching directory tabs so cross-tab filters do not leave subsequent tabs empty, persist directory `browseMode` (`pagination`/`load_more`) and `pageSize` (`12`/`24`/`48`, default `DEFAULT_COMPENDIUM_PAGE_SIZE = 24`) via `usePreferencesStore` gated by `useHasMounted()` + `schedulePreferencesCloudSync()`, query `/api/books` strictly with bounded `limit: 48` when `?author=` or `?collection=` is active (treating `isPlaceholderData` as loading so switches never flash stale results), hide `<CompendiumBottomDock />` while the full-page inline dossier view is open, and degrade gracefully with an explicit notice when `useNetworkStatus().isOffline` is true.
- **Design Rationale (`@rationale`)**:
  - Consolidating multi-facet exploration and bibliographic inspection into one app-shell atlas preserves strict CSP nonces, live country copyright filtering, and zero crawler parameter amplification.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 3 type-only ([`src/app/(app)/compendium/page.tsx`](<../../src/app/(app)/compendium/page.tsx>), [`src/components/compendium/CompendiumBottomDock.tsx`](../../src/components/compendium/CompendiumBottomDock.tsx) *(type)*, [`src/components/compendium/CompendiumDirectoryFilterBar.tsx`](../../src/components/compendium/CompendiumDirectoryFilterBar.tsx) *(type)*, …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumClient.test.tsx`](../../src/components/compendium/CompendiumClient.test.tsx) (20 tests)

#### [`src/components/compendium/CompendiumCollectionStats.tsx`](../../src/components/compendium/CompendiumCollectionStats.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Lazy-loaded zero-dependency collection analytics panel for `/compendium?collection=<slug>` (Reading Lists & Archive Categories) combining a 4-KPI summary strip (`Indexed Volumes`, `Total Reads`, `Collection Rank`, `Unique Authors`), explicit full-catalog vs. sample-scope disclosure, and a 4-view switcher (`Popularity`, `Top Authors`, `Subjects & Eras`, `Formats & Languages` with 4-statute clearance meters) rendered via shared `CompendiumChartPrimitives`.
- **Behavioral Invariants (`@invariant`)**:
  - Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useCollectionStats`), compute every metric strictly through `buildCollectionStatsSnapshot` (`src/lib/compendium-collection-stats.ts`), link verified `Top Authors` rows into `?author=<Name>` and `Popularity` rows into `?book=<ID>`, preserve Light/Dark/Sepia contrast, `tabular-nums`, and `motion-reduce:transition-none`.
- **Design Rationale (`@rationale`)**:
  - Mirroring `CompendiumAuthorStats` with collection-tailored `Top Authors` and `Historical Era Spread` views lets scholars inspect all 366 Reading Lists and Categories without runtime `GROUP BY` scans or charting bundle weight.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumCollectionView.tsx`](../../src/components/compendium/CompendiumCollectionView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumCollectionStats.test.tsx`](../../src/components/compendium/CompendiumCollectionStats.test.tsx) (1 test)

#### [`src/components/compendium/CompendiumCollectionView.tsx`](../../src/components/compendium/CompendiumCollectionView.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Inline Reading List / Archive Category detail view (`data-testid="compendium-collection-view"`) for `/compendium?collection=<slug>` combining taxonomy metadata, public SEO hub link, sibling collection pills, `Volumes` / lazy `Statistics` sub-tabs (`next/dynamic` `CompendiumCollectionStats` + `useCollectionStats`), sort controls, and text-only edition tiles routing into `<CompendiumBookDossier />`.
- **Behavioral Invariants (`@invariant`)**:
  - Reset `collectionSubTab` back to `'volumes'` during render whenever `selectedCollectionParam` changes (zero `setState`-in-`useEffect`), keep all sibling switching strictly in-SPA via `onOpenCollection`, route canonical SEO links through `ROUTES.COLLECTION(slug)` with `prefetch={false}`, treat `isPlaceholderBooks` as loading on `Volumes` while unblocking `Statistics` immediately when `collectionStatsQuery.data?.stats` is already cached, gate `useCollectionStats` strictly to when the `Statistics` tab is active and online, display explicit capped-48 disclosure when `book_count > books.length && books.length >= 48`, render zero runtime book covers, and show clear empty/unknown-collection and offline states.
- **Design Rationale (`@rationale`)**:
  - Providing an inline `?collection=` view with lazy full-corpus statistics keeps Reading List and Category exploration inside the persistent `/compendium` app shell with live visitor copyright filtering and React Query caching while preserving canonical `(public)` `/collections/[slug]` pages for search engines.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumCollectionView.test.tsx`](../../src/components/compendium/CompendiumCollectionView.test.tsx) (3 tests)

#### [`src/components/compendium/CompendiumDirectoryFilterBar.tsx`](../../src/components/compendium/CompendiumDirectoryFilterBar.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Inline search, minimum-books, historical-era, sort filter form (`data-testid="compendium-filter-form"`) and A–Z initial-letter jump bar for `/compendium` directory browsing.
- **Behavioral Invariants (`@invariant`)**:
  - Stage `draftQuery`, `draftMinBooksInput`, `draftEraId`, `draftAuthorSort`, and `draftTaxonomySort` locally and sync from committed props during render via `prevInlineSync` (zero `setState`-in-`useEffect`), isolating keystrokes from the parent directory grid until `<form>` submit (`Filter` button or `Enter`); keep immediate clear on `Escape` and clear buttons; hide the form when `activeTab === 'eras'` or `activeTab === 'observatory'` and on `< 640px` mobile screens (`hidden sm:flex`) in favor of `CompendiumBottomDock` + `CompendiumFilterDrawer`; hide the inline A–Z jump bar on `< 640px` mobile screens (`hidden sm:flex`) to avoid duplicating the drawer grid; and omit `data-no-swipe` from the wrapped A–Z jump bar so horizontal view swipes stay uninterrupted.
- **Design Rationale (`@rationale`)**:
  - Isolating draft input state inside its own leaf component prevents typing in the Compendium filter box from re-rendering 48 author cards or timeline buckets on every keystroke.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumDirectoryFilterBar.test.tsx`](../../src/components/compendium/CompendiumDirectoryFilterBar.test.tsx) (3 tests)

#### [`src/components/compendium/CompendiumDossierActionRail.tsx`](../../src/components/compendium/CompendiumDossierActionRail.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Sticky left action rail for `CompendiumBookDossier` displaying the edition cover art (with restricted/offline visual state), ID/format/read-count/copyright status badges, 2-tier primary actions (`Read Online`, `Formats`, `Share`, `Save Offline`, `Favorite`, `Bookshelf`), and available export formats summary.
- **Behavioral Invariants (`@invariant`)**:
  - Keep copyright/offline gating enforced (`isRestricted || isUnavailableOffline` disables `Read Online`; `isRestricted` hides `Formats` and offline toggle), use `getBookCoverStateClasses()` and `<BookStatusBadge />` for unified contrast tokens, and preserve all `dossier-*` `data-testid` attributes.
- **Design Rationale (`@rationale`)**:
  - Isolating the sticky action rail removes ~175 lines from `CompendiumBookDossier` while keeping action gating and cover presentation cleanly self-contained.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumDossierActionRail.test.tsx`](../../src/components/compendium/CompendiumDossierActionRail.test.tsx) (2 tests)

#### [`src/components/compendium/CompendiumFilterDrawer.tsx`](../../src/components/compendium/CompendiumFilterDrawer.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Slide-in bottom-sheet filter & display drawer for `/compendium` built on `BottomSheetDrawerShell`, matching Catalog's `AdvancedFilterDrawer` with staged draft state, numeric type-in `minBooks` input (+ quick-fill chips), context-aware Era/Sort/Letter/Period/Bibliography sections, and `Pages` (default) vs. `Load More` browsing mode + `12/24/48` page-size controls.
- **Behavioral Invariants (`@invariant`)**:
  - Reuse `BottomSheetDrawerShell` (60fps GPU-composited slide-up sheet, backdrop scroll intercept, `useDialogFocusTrap`, `Reset All`, `Show Results (N)`), synchronize draft state cleanly during render via `prevSync` (zero `setState`-in-`useEffect`), clamp typed `minBooksInput` to digits (`0–999`), commit staged drafts atomically on `Show Results`, and perform `0` network calls.
- **Design Rationale (`@rationale`)**:
  - Reusing the same bottom-sheet drawer architecture as Catalog and Collections gives `/compendium` consistent tactile mobile/desktop filtering while staging multi-field edits before re-slicing directory views.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 1 type-only ([`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../../src/components/compendium/CompendiumArchivePanels.tsx) *(type)*)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumFilterDrawer.test.tsx`](../../src/components/compendium/CompendiumFilterDrawer.test.tsx) (5 tests)

#### [`src/components/compendium/CompendiumPublicDomainPassport.tsx`](../../src/components/compendium/CompendiumPublicDomainPassport.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Regional-conglomerate 4-rule Public Domain Passport section (`data-testid="dossier-copyright-passport"`) displaying the contributor death-year anchor, `"Your Region"` pill, restriction alert, and collapsible `Covered Countries & Exceptions` chip breakdown.
- **Behavioral Invariants (`@invariant`)**:
  - Derive regional groups directly from `getPassportRegionGroups()`, keep the country breakdown collapsed by default, reset `showPassportCountries` during render whenever `book.id` changes (zero `setState`-in-`useEffect`), and preserve all `dossier-passport-*` and `passport-country-active-*` `data-testid` attributes.
- **Design Rationale (`@rationale`)**:
  - Encapsulating statutory passport computation and collapsible country-group disclosure trims ~165 lines from `CompendiumBookDossier` and makes regional rendering independently testable.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/compendium/CompendiumPublicDomainPassport.test.tsx`](../../src/components/compendium/CompendiumPublicDomainPassport.test.tsx) (1 test)

#### [`src/components/layout/PublicShellClient.tsx`](../../src/components/layout/PublicShellClient.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Minimal `'use client'` island for `(public)` ISR discovery hub layouts synchronizing the visitor's saved theme (`useThemeStore`) and mounting webdriver-filtered Vercel Web Analytics.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero auth, session, Supabase, or Service Worker logic so static/ISR SEO hub routes stay lean and free of dynamic runtime dependencies; suppress `<Analytics />` beacons when `navigator.webdriver` is true.
- **Design Rationale (`@rationale`)**:
  - Keeping theme synchronization and bot-filtered pageview analytics inside a tiny leaf island lets all 13 public discovery hubs compile as 24h Edge-cached ISR HTML while still respecting returning dark/sepia reader preferences.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(public)/layout.tsx`](<../../src/app/(public)/layout.tsx>), [`src/components/presentation/DiscoveryDirectoryShell.tsx`](../../src/components/presentation/DiscoveryDirectoryShell.tsx), [`src/components/presentation/DiscoveryHubView.tsx`](../../src/components/presentation/DiscoveryHubView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/layout/PublicShellClient.test.tsx`](../../src/components/layout/PublicShellClient.test.tsx) (1 test)

#### [`src/components/motion/motion-config.ts`](../../src/components/motion/motion-config.ts) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared Framer Motion timing curves, spring physics presets (`motionTokens`), and reusable reveal/stagger variants (`fadeInVariants`, `staggerContainerVariants`, `compactStaggerContainerVariants`).
- **Behavioral Invariants (`@invariant`)**:
  - Keep `motionTokens` deeply immutable via `as const` so `motionTokens.ease.smooth` and `motionTokens.ease.fade` infer 4-tuple `BezierDefinition` types across `framer-motion` transitions without widening to `number[]`, preserve `staggerContainerVariants` (`0.06s` cadence) untouched, and expose `compactStaggerContainerVariants` (`0.025s` cadence) for dense multi-card grids.
- **Design Rationale (`@rationale`)**:
  - Centralizing physics tokens and `as const` easing tuples guarantees consistent editorial motion choreography across overlays and ribbons while preventing `motion-dom` type-widening build failures.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 18 runtime, 0 type-only ([`src/components/accolades/AccoladeCelebrationModal.tsx`](../../src/components/accolades/AccoladeCelebrationModal.tsx), [`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx), [`src/components/auth/AuthModal.tsx`](../../src/components/auth/AuthModal.tsx), [`src/components/motion/MotionReveal.tsx`](../../src/components/motion/MotionReveal.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/motion/motion-config.test.ts`](../../src/components/motion/motion-config.test.ts) (2 tests)

#### [`src/components/presentation/AppShellChromeProvider.tsx`](../../src/components/presentation/AppShellChromeProvider.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Persistent `(app)` App Shell navigation chrome provider keeping a single `<Navbar />` instance mounted above Next.js route `<Suspense>` / `loading.tsx` boundaries across `/`, `/catalog`, `/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`, `/compendium`, and `/account`.
- **Behavioral Invariants (`@invariant`)**:
  - Never mount `<PersistentAppNavbar />` (which invokes `useRouter()` and `useQueryClient()`) unless `isPrimaryShellPath(pathname)` is `true` (returning `null` when `chromeState.hidden` is `true`), (keeping non-shell routes like `/read/[id]` and router-less `layout.test.tsx` renders safe), apply `0 ms` optimistic underline gliding via `optimisticView` automatically cleared once `pathname` changes (zero `setState`-in-`useEffect` cascades), preserve clean `<Link href="/compendium">` URLs by carrying directional slide intent through `pendingDirectionRef`, remember the latest Catalog filter query URL (`lastCatalogUrlRef`) when returning from `/compendium` or `/account`, pre-warm `['catalog-taxonomies']` on Compendium hover/focus when online, and degrade gracefully to `hasPersistentShell: false` outside `<AppShellChromeProvider>` so standalone page unit tests keep rendering their fallback `<Navbar />`.
- **Design Rationale (`@rationale`)**:
  - Keeping one `<Navbar />` mounted across separate App Router segments (`/` vs. `/compendium` vs. `/account`) gives every view smooth underline gliding, zero full-screen splash flicker, directional transitions, and full SEO/SSR independence for `/compendium`.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-008](../decisions/adr-001-035.md), [ADR-022](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/app/(app)/layout.tsx`](<../../src/app/(app)/layout.tsx>), [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/AppShellChromeProvider.test.tsx`](../../src/components/presentation/AppShellChromeProvider.test.tsx) (7 tests)

#### [`src/components/presentation/BookCardTopicPills.tsx`](../../src/components/presentation/BookCardTopicPills.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Single-row mobile/desktop subject & shelf tag pills with `+N` overflow trigger and upward-opening Framer popover dialog (`role="dialog"`, `id="book-card-topics-popover-${bookId}"`) for `BookCard`.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve exact popover ARIA attributes (`aria-haspopup="true"`, `aria-expanded`, `aria-controls`), native `<button type="button">` semantics when `onTopicClick` is supplied, focus-in to the Close button on open and focus-restore to the active `+N` trigger on `Escape`/Close dismissal, and `pointerdown` / `Escape` dismissal cleanup while isolating popover state from the rest of `BookCard`.
- **Design Rationale (`@rationale`)**:
  - Moving tag resolution and popover listeners out of `BookCard` isolates open/close re-renders across 12–48 mounted catalog cards.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/BookCardTopicPills.test.tsx`](../../src/components/presentation/BookCardTopicPills.test.tsx) (1 test)

#### [`src/components/presentation/BookIdCopyChip.tsx`](../../src/components/presentation/BookIdCopyChip.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Compact `#<bookId>` clipboard copy button (`data-testid="book-card-copy-id-${bookId}"`) with timed confirmation state via `useCopyFeedback`.
- **Behavioral Invariants (`@invariant`)**:
  - Stop propagation on click and `Enter`/`Space` keydown so copying a book ID never triggers parent card navigation or preview modals.
- **Design Rationale (`@rationale`)**:
  - Isolating per-card copy feedback state keeps `BookCard` cleaner and avoids re-rendering full cards when a reader copies an archive ID.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/BookIdCopyChip.test.tsx`](../../src/components/presentation/BookIdCopyChip.test.tsx) (1 test)

#### [`src/components/presentation/BookStatusBadge.tsx`](../../src/components/presentation/BookStatusBadge.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure Server/Client-safe status badge primitive (`BookStatusBadge`) rendering `Protected (XX)`, `Not Downloaded`, and `Public Domain` pills or inline toplines with unified light, dark, and sepia contrast tokens.
- **Behavioral Invariants (`@invariant`)**:
  - Contain zero `'use client'`, store, or browser API imports so SSR and client cards share identical markup; enforce accessible `sepia:text-amber-300`/`sepia:text-amber-400` and `sepia:text-emerald-300` contrast tokens across themes.
- **Design Rationale (`@rationale`)**:
  - Consolidating 8 hand-rolled `<Lock>`/`<AlertTriangle>`/`<WifiOff>` status pills and toplines prevents sepia contrast regressions and guarantees consistent copyright/offline status copy across cards, shelves, notebooks, and compendium dossiers.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/compendium/CompendiumDossierActionRail.tsx`](../../src/components/compendium/CompendiumDossierActionRail.tsx), [`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/NotebookQuoteCard.tsx`](../../src/components/presentation/NotebookQuoteCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/BookStatusBadge.test.tsx`](../../src/components/presentation/BookStatusBadge.test.tsx) (2 tests)

#### [`src/components/presentation/DiscoveryDirectoryShell.tsx`](../../src/components/presentation/DiscoveryDirectoryShell.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Reusable Server Component shell for cookie-free `(public)` SEO discovery directories (`/genres`, `/collections`, `/authors`, `/eras`) rendering dual XSS-safe JSON-LD scripts, sticky navigation header, hero section, cross-directory pill links, and footer.
- **Behavioral Invariants (`@invariant`)**:
  - Remain a pure Server Component free of `'use client'`, `cookies()`, and `headers()`, serialize both `collectionJsonLd` and `breadcrumbJsonLd` strictly through `serializeJsonLd`, and exclude `currentRoute` from the `4` sibling discovery directory pills.
- **Design Rationale (`@rationale`)**:
  - Consolidating repeated directory chrome eliminates ~260 lines of boilerplate across the 4 `(public)` directory pages while preserving identical semantic HTML landmarks and 24h Edge ISR caching.
- **Governing Decisions (`@adr`)**: [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/app/(public)/authors/page.tsx`](<../../src/app/(public)/authors/page.tsx>), [`src/app/(public)/collections/page.tsx`](<../../src/app/(public)/collections/page.tsx>), [`src/app/(public)/eras/page.tsx`](<../../src/app/(public)/eras/page.tsx>), [`src/app/(public)/genres/page.tsx`](<../../src/app/(public)/genres/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/DiscoveryDirectoryShell.test.tsx`](../../src/components/presentation/DiscoveryDirectoryShell.test.tsx) (1 test)

#### [`src/components/presentation/DiscoveryHubView.tsx`](../../src/components/presentation/DiscoveryHubView.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure Server Component rendering zero-JS `(public)` ISR discovery hub listings (genres, collections, authors, eras, popular, languages) with deterministic archival CSS spine/monogram bookplates and direct Compendium Dossier links.
- **Behavioral Invariants (`@invariant`)**:
  - Keep `DiscoveryHubView` strictly free of `'use client'` directives, runtime `/covers/<id>.jpg` `<img>` requests, and interactive state so zero `CatalogBook[]` arrays serialize into RSC flight payloads and zero cover origin transfers occur, while routing verified author links to canonical `/authors/[slug]` hubs, linking header navigation to `/compendium`, and pairing each book card with `/compendium?book=<id>`.
- **Design Rationale (`@rationale`)**:
  - Eliminating client hydration and 24 raw cover fetches per hub page cuts HTML/RSC transfer weight by ~97%, prevents Hobby Origin Transfer & `429` exhaustion, and keeps `(public)` routes strictly nonce-free and cacheable at the Vercel Edge CDN.
- **Governing Decisions (`@adr`)**: [ADR-016](../decisions/adr-001-035.md), [ADR-090](../decisions/adr-085-092.md), [ADR-091](../decisions/adr-085-092.md), [ADR-092](../decisions/adr-085-092.md)
- **AST Blast Radius**: 9 runtime, 0 type-only ([`src/app/(public)/authors/[slug]/page.tsx`](<../../src/app/(public)/authors/[slug]/page.tsx>), [`src/app/(public)/collections/[slug]/page.tsx`](<../../src/app/(public)/collections/[slug]/page.tsx>), [`src/app/(public)/collections/[slug]/page/[page]/page.tsx`](<../../src/app/(public)/collections/[slug]/page/[page]/page.tsx>), [`src/app/(public)/eras/[slug]/page.tsx`](<../../src/app/(public)/eras/[slug]/page.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/DiscoveryHubView.test.tsx`](../../src/components/presentation/DiscoveryHubView.test.tsx) (3 tests)

#### [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Jurisdictional-gated book export and IndexedDB offline-bundle management modal (`DownloadDrawer`) delegating file resolution and download execution to `src/lib/book-export-runner.ts` (`executeBookExport`) while managing cancellation aborts and IndexedDB persistence UI.
- **Behavioral Invariants (`@invariant`)**:
  - Enforce `useBookCopyright` clearance before exposing export formats, delegate `.txt`, `.html`, `.epub`, and `EPUB <-> HTML` cross-conversion downloads to `executeBookExport` (`src/lib/book-export-runner.ts`, which prioritizes IndexedDB offline storage before same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` within `MAX_EXPORT_COVER_BYTES` and `COVER_FETCH_TIMEOUT_MS`), abort in-flight exports via `exportAbortControllerRef` on drawer close, `!isOpen`, book switches, or unmount, distinguish `contentFormat`-unavailable formats (`Unavailable`) from `.mobi` (`Coming Soon`), surface `OfflineStorageLimitError` cleanly, render `ContentAdvisoryBanner` non-blockingly, and confirm offline eviction via `RemoveOfflineBookModal`.
- **Design Rationale (`@rationale`)**:
  - Unifying browser exports, rich cross-conversion, cancellation-safe aborts, and persistent offline volumes behind copyright and R2/IndexedDB guards eliminates direct third-party asset fetches, post-dismiss downloads, and accidental local library deletion.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-069](../decisions/adr-066-079.md), [ADR-082](../decisions/adr-080-084.md), [ADR-084](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 4 runtime, 0 type-only ([`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx), [`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx), [`src/components/presentation/HomeOverlays.tsx`](../../src/components/presentation/HomeOverlays.tsx), [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/DownloadDrawer.test.tsx`](../../src/components/presentation/DownloadDrawer.test.tsx) (18 tests)

#### [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Primary client workspace shell coordinating Catalog browse/search, Bookshelf, Favorites, Notebook, Bookmarks, and lazy-loaded Focus Reader views while registering live state with persistent `<AppShellChromeProvider />`.
- **Behavioral Invariants (`@invariant`)**:
  - Synchronize URL query parameters and `lastCatalogUrl` memory with `useAppShellChrome`, keep `<Navbar />` mounted once under `(app)/layout.tsx` (falling back to standalone `<Navbar />` outside the provider), and render directional view slides via `HEADER_VIEW_ORDER` and `pendingDirectionRef`.
- **Design Rationale (`@rationale`)**:
  - Centralizes multi-view client navigation and lazy reader orchestration in one component beneath the zero-remount app shell chrome.
- **Governing Decisions (`@adr`)**: [ADR-008](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/app/(app)/page.tsx`](<../../src/app/(app)/page.tsx>))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/HomeClient.test.tsx`](../../src/components/presentation/HomeClient.test.tsx) (58 tests)

#### [`src/components/presentation/Navbar.tsx`](../../src/components/presentation/Navbar.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Top navigation bar orchestrating view switching, collection counters, auth CTA/account hover menu, theme cycling, and hardware-adaptive active underline gliding.
- **Behavioral Invariants (`@invariant`)**:
  - Preserve zero-flash auth chrome via `initialIsAuthenticated`, `useAuthHint()`, and `STORAGE_KEYS.AUTH_HINT` (`bookarium-auth-hint`), mark `<header>` `inert` and `aria-hidden` whenever `isVisible` is `false` so hidden navigation controls cannot trap keyboard focus, subscribe reactively to `useFellowshipStore` via primitive `selectIncomingInviteCount` (`incomingInviteCount`) and `useAuthStore` email verification (`isEmailUnverified`) for the `Account` button's amber notification count bubble (`navbar-fellowship-dot`) and simplified hover/keyboard dropdown actions (`Account` + `Verify` badge when unverified, `Fellowship` / `Invitations` + count bubble, `Public Profile` when public, and `Sign Out`), disambiguate touch taps from desktop pointer hover and keyboard navigation (`aria-haspopup`, `aria-expanded`, `aria-controls`, `ArrowDown`, `Escape`, focus-out dismissal) on the Account dropdown with lightweight CSS entry transitions, support optional `signInHref` routing for static `(public)` pages lacking `<AuthModal />`, label primary navigation (`aria-label="Primary navigation"` + `aria-current="page"`), render the standalone Compendium `<Link href={ROUTES.COMPENDIUM} prefetch={false}>` (`ScrollText`) immediately after `Catalog` without modifying `NAV_ITEMS`, debounce both hover-intent and keyboard focus `onPrefetchCompendium` by `COMPENDIUM_PREFETCH_HOVER_DELAY_MS` (`120 ms`, cancelled on `mouseLeave`, `blur`, `click`, or unmount), forward optional `onCompendiumClick`, `onPrefetchCompendium`, and `onAccountNavigate` callbacks without coupling `Navbar` to `AppShellChromeProvider` or `useQueryClient`, prevent Spacebar scroll on the brand button, gate sliding indicator updates behind `allowHeavyMotion`, and skip indicator measurement when `!activeTabId` (e.g. `'account'`).
- **Design Rationale (`@rationale`)**:
  - Coupling server auth hints, touch/pointer/keyboard accessibility, and capability-gated layout measurement eliminates hydration CTA flicker, sticky mobile hover traps, keyboard nav gaps, and main-thread jank on lower-tier devices.
- **Governing Decisions (`@adr`)**: [ADR-005](../decisions/adr-001-035.md), [ADR-055](../decisions/adr-036-065.md), [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/app/(app)/account/page.tsx`](<../../src/app/(app)/account/page.tsx>), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/u/[username]/page.tsx`](<../../src/app/(app)/u/[username]/page.tsx>), [`src/app/(public)/about/page.tsx`](<../../src/app/(public)/about/page.tsx>), …)
- **Cross-Boundary Coupling**: Storage/Cookies: `bookarium-auth-hint`
- **Test Contract**: [`src/components/presentation/Navbar.test.tsx`](../../src/components/presentation/Navbar.test.tsx) (50 tests)

#### [`src/components/presentation/bookshelf/BookshelfRecommendationsStrip.tsx`](../../src/components/presentation/bookshelf/BookshelfRecommendationsStrip.tsx)

- **Intended Scope (`@scope`)**: Lazy-loaded keyless "What to Read Next" recommendation strip rendered below the Personal Bookshelf pagination using strictly shared 32-genre `topic=` + `sort=popular` Edge CDN queries and 100% client-side exclusion and ranking.
- **Behavioral Invariants (`@invariant`)**:
  - Gate outbound `useBooks` fetches behind a one-way `IntersectionObserver` (`rootMargin: '200px'`, defaulting to `true` when unavailable); pass strictly `{ topic: activeGenre.topicId, sort: 'popular' }` (omitting `limit`, `exclude_ids`, and compound facets so requests hit shared default 24-item Edge CDN keys); collapse cleanly to `null` when offline, errored, or zero unseen volumes remain.
- **Design Rationale (`@rationale`)**:
  - Sharing canonical 32-genre CDN cache keys with normal Catalog browsing delivers personalized shelf discovery with near-zero Supabase egress and Vercel Origin Transfer.
- **Governing Decisions (`@adr`)**: [ADR-038](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md), [ADR-090](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/bookshelf/BookshelfRecommendationsStrip.test.tsx`](../../src/components/presentation/bookshelf/BookshelfRecommendationsStrip.test.tsx) (2 tests)

#### [`src/components/presentation/notebook/NotebookExportModal.tsx`](../../src/components/presentation/notebook/NotebookExportModal.tsx)

- **Intended Scope (`@scope`)**: Client-side export dialog letting scholars download their Commonplace Notebook in Markdown (`.md`), sandboxed standalone HTML (`.html`), or plain text (`.txt`) with explicit opt-in for Fellow Symposium marginalia.
- **Behavioral Invariants (`@invariant`)**:
  - Default format to `'md'`, scope to `'all_personal'`, and `includeFellows` to `false` (hiding the fellow toggle when `fellowAnnotations.length === 0`); seed HTML theme from `useThemeStore`; never perform network calls; and report download completion via `role="status"`.
- **Design Rationale (`@rationale`)**:
  - Keeping export controls in a dedicated modal prevents header clutter in `NotebookView` while guaranteeing zero accidental inclusion of another scholar's marginalia.
- **Governing Decisions (`@adr`)**: [ADR-072](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/presentation/NotebookView.tsx`](../../src/components/presentation/NotebookView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/presentation/notebook/NotebookExportModal.test.tsx`](../../src/components/presentation/notebook/NotebookExportModal.test.tsx) (3 tests)

#### [`src/components/profile/PublicProfileHeaderCard.tsx`](../../src/components/profile/PublicProfileHeaderCard.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Identity header card (`<header>`) for `PublicProfileView` displaying monogram seal, zero-PII display name/handle, verification meta strip, Reader Circle/Symposium/Share action row, error alert, and Scholar Bio/Motto attribution with offline-aware reading link.
- **Behavioral Invariants (`@invariant`)**:
  - Never display raw email addresses, preserve `public-profile-*` and `public-bio-*` `data-testid` attributes, and gate offline reading links behind `isOffline && !isBookOffline(bioBookId)`.
- **Design Rationale (`@rationale`)**:
  - Moving ~245 lines of header presentation out of `PublicProfileView` leaves the sanctuary root orchestrating privacy guarding, telemetry, bookshelves, and lazy modals cleanly.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/profile/PublicProfileView.tsx`](../../src/components/profile/PublicProfileView.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/profile/PublicProfileHeaderCard.test.tsx`](../../src/components/profile/PublicProfileHeaderCard.test.tsx) (2 tests)

#### [`src/components/pwa/ServiceWorkerRegister.tsx`](../../src/components/pwa/ServiceWorkerRegister.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Production client Service Worker registration and loaded-asset precache coordinator for `/sw.js`.
- **Behavioral Invariants (`@invariant`)**:
  - Register `/sw.js` (`scope: '/'`) strictly in browser production environments (`process.env.NODE_ENV === 'production'`), guard against duplicate registrations (`hasRegistered`), and lazily message already-loaded same-origin `/_next/static/` URLs plus the active route shell (`'/compendium'`, `'/account'`, or `/read/<id>`, never eagerly adding unvisited route shells on `'/'`) deduplicated once per route category per session via `CACHE_URLS` (`collectLoadedStaticAssetUrls`, including `pathname` for build-skew detection) without firing eager chunk imports or redundant `registration.update()` calls; export `resetWarmedRouteShells()` so sign-out/device wipes allow re-warming deleted offline shells in the same session.
- **Design Rationale (`@rationale`)**:
  - Relying on natural SW install precaching for `'/'` and lazy per-category visited route shell warming protects offline reading, Compendium, and Account hubs while avoiding repeat `'/'` SSR triggers and eager multi-route JS chunk downloads.
- **Governing Decisions (`@adr`)**: [ADR-020](../decisions/adr-001-035.md), [ADR-073](../decisions/adr-066-079.md), [ADR-091](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
- **Cross-Boundary Coupling**: Env Vars: `NODE_ENV`
- **Test Contract**: [`src/components/pwa/ServiceWorkerRegister.test.tsx`](../../src/components/pwa/ServiceWorkerRegister.test.tsx) (11 tests)

#### [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Interactive unabridged book reader workspace (`BookReaderClient`) orchestrating plain-text (`useBookContent`) and `.epub`/`.html.zip` archive (`useRichBookArchive`) reading, optional responsive dual-page open-book spreads (`useSpreadViewport` >= `1024px`), URL coordinate resolution, synced appearance/speech preferences, and delegation to `useReaderSpeechOrchestrator` (bookmark/viewport-aware Read Aloud) and `ReaderOverlaysHost` (lazy `next/dynamic` secondary drawer/modal orchestration + re-exported `preloadReaderDrawers`).
- **Behavioral Invariants (`@invariant`)**:
  - Guard persisted store hydration behind `useHasMounted` for zero SSR mismatch, derive numeric book IDs deterministically from URL path/params or `initialBook` (gating SSR `initialBook`, `ssrTranslations`, hub links, and `relatedBooks` strictly on `initialBook?.id === numericId` and syncing `document.title` when an offline cached shell opens a different book ID), mount `key={readerKey}` cleanly across edition switches (post-mount preferring `pathnameBookId`), route `.epub`/`.html.zip` volumes (including unshelved offline IndexedDB `archiveBlob` records via `getOfflineBookRecord` format probing ahead of `useBookContent`) through `useRichBookArchive` + `buildPaginatedRichChapters` synchronous typography pagination, flatten all chapter blocks and full `activeChapter.content` in `readingMode === 'scroll'` for rich editions, activate `isSpreadActive` strictly when `hasMounted && readingMode === 'paginated' && pageLayout === 'spread' && isSpreadViewport` without mutating stored `pageLayout` on narrow viewports, share memoized `formatReaderDisplayContent` passes across plain-text `textToRead`, spread TTS offset splitting, and `canAdjustActivePopoverSelection` (checking left or right visible leaf), mirror preference mutations locally before scheduling debounced cloud sync (`createSyncedPreferenceSetter` / `schedulePreferencesCloudSync`), delegate Read Aloud anchoring and remote `"Bookmark p. X"` jumps to `useReaderSpeechOrchestrator`, and delegate all 11 secondary `next/dynamic` drawers/modals (passing `isRichMode`, `pageLayout`, `isSpreadViewport`, and `isSpreadActive` to `ReaderControls`) with open-latch mounting to `ReaderOverlaysHost` while keeping `preloadReaderDrawers()` re-exported for online idle and offline download pre-warming.
- **Design Rationale (`@rationale`)**:
  - Isolating stateful reader orchestration from static SSR metadata shells and delegating Read Aloud and secondary overlay trees keeps the primary reader workspace focused while preserving offline PWA drawer availability and dual-page spread coordinate parity.
- **Governing Decisions (`@adr`)**: [ADR-012](../decisions/adr-001-035.md), [ADR-016](../decisions/adr-001-035.md), [ADR-018](../decisions/adr-001-035.md), [ADR-058](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 3 runtime, 0 type-only ([`src/app/(app)/read/[id]/page.tsx`](<../../src/app/(app)/read/[id]/page.tsx>), [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx), [`src/hooks/useOfflineBooks.ts`](../../src/hooks/useOfflineBooks.ts))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/BookReaderClient.test.tsx`](../../src/components/reader/BookReaderClient.test.tsx) (64 tests)

#### [`src/components/reader/EpubContentRenderer.tsx`](../../src/components/reader/EpubContentRenderer.tsx) *(Tier-2 Protected)*

- **Intended Scope (`@scope`)**: Pure React JSX AST renderer translating sanitized `EpubNode[]` trees (`epub-reader.ts`) into styled typography, illustrations, SVG/MathML figures, personal/symposium highlights, `@username` marginalia badges, and TTS sentence spans.
- **Behavioral Invariants (`@invariant`)**:
  - Never emit `dangerouslySetInnerHTML`, raw HTML strings, `style`, `on*`, `srcdoc`, or `data-archive-path` attributes into the DOM, projecting element props strictly through `ALLOWED_RENDER_ATTRS` with `#epub-...` `href` and safe `blob:`/raster-`data:` `src` checks; tag `<svg>`, `<math>`, and `<img>` nodes with `data-epub-nonprose="true"` while excluding `node.nonProse` text from `collectDomProseText()` and emitting synchronized single-space virtual separators at `<br>` and `PROSE_BOUNDARY_TAGS` block/cell boundaries in both `collectDomProseText()` and `renderNode()` so cross-block character offsets stay 1:1 with annotations and canonical TTS (`resolveHighlightedSentenceSpan` / `splitSliceWithSpeechRange`); avoid hardcoded `leading-relaxed` on `<p>`/`<li>` so dynamic `lineHeight` cascades from `ReaderSurface`; apply dark-mode light backing (`bg-[#fcfbf9]`) to raster/vector illustrations; normalize element `id` props with the `epub-` prefix and scope `#epub-...` fragment anchor `scrollIntoView` lookups strictly inside `containerRef.current`.
- **Design Rationale (`@rationale`)**:
  - Rendering sanitized AST nodes directly through `React.createElement` preserves Focus Reader highlights, fellow marginalia, and Read-Aloud parity across `.epub` and `.html.zip` editions with zero XSS surface.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/EpubContentRenderer.test.tsx`](../../src/components/reader/EpubContentRenderer.test.tsx) (8 tests)

#### [`src/components/reader/ReaderAnnotatedProse.tsx`](../../src/components/reader/ReaderAnnotatedProse.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Wrapper-free plain-text prose renderer (`ReaderAnnotatedProse`) and archival chapter header (`ReaderSectionBanner`) for Focus Reader and 3D curl overlay sheets.
- **Behavioral Invariants (`@invariant`)**:
  - Emit plain text nodes and inline `<mark>` highlight/TTS spans directly inside `[data-testid="reader-content-body"]` (zero outer wrapper elements when plain text has no active speech/annotation highlights), isolate overlay preview DOM (`isOverlayPreview`) from interactive click handlers, resolve spoken sentences canonically via `resolveHighlightedSentenceSpan` / `splitSliceWithSpeechRange` across wrapped prose and personal/fellow annotations, and preserve exact character slicing for `computeAnnotationSpans`.
- **Design Rationale (`@rationale`)**:
  - Keeping rendered plain text wrapper-free preserves 1:1 character offsets for `Range.getClientRects()` bookmark row positioning, text-selection anchors, and canonical TTS narration spans.
- **Governing Decisions (`@adr`)**: [ADR-018](../decisions/adr-001-035.md), [ADR-019](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderAnnotatedProse.test.tsx`](../../src/components/reader/ReaderAnnotatedProse.test.tsx) (8 tests)

#### [`src/components/reader/ReaderDrawerShell.tsx`](../../src/components/reader/ReaderDrawerShell.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Portaled theme-aware reader drawer frame (`ReaderDrawerShell`) wrapping backdrop click, focus trapping (`useDialogFocusTrap`), and mobile sheet swipe dismissal.
- **Behavioral Invariants (`@invariant`)**:
  - Gate portal rendering behind `useHasMounted`, clamp/clean up active drag gesture listeners on unmount, support overridable `backdropZIndexClassName` (default `'z-[9998]'`) so elevated drawers keep backdrops synchronized, and synchronize the active `role` (`'region'` or `'dialog'`) and `onClose` ref without forcing transition resets.
- **Design Rationale (`@rationale`)**:
  - Unifying reader overlay portaling, focus trapping, and touch-sheet dismissal prevents z-index stacking bugs and duplicate drag physics across TOC, search, settings, and annotation drawers.
- **Governing Decisions (`@adr`)**: [ADR-012](../decisions/adr-001-035.md), [ADR-058](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 6 runtime, 0 type-only ([`src/components/reader/ReaderAnnotationsDrawer.tsx`](../../src/components/reader/ReaderAnnotationsDrawer.tsx), [`src/components/reader/ReaderControls.tsx`](../../src/components/reader/ReaderControls.tsx), [`src/components/reader/ReaderLanguageDrawer.tsx`](../../src/components/reader/ReaderLanguageDrawer.tsx), [`src/components/reader/ReaderSearchDrawer.tsx`](../../src/components/reader/ReaderSearchDrawer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderDrawerShell.test.tsx`](../../src/components/reader/ReaderDrawerShell.test.tsx) (15 tests)

#### [`src/components/reader/ReaderErrorView.tsx`](../../src/components/reader/ReaderErrorView.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Focus Reader error, regional `HTTP 451` legal restriction, and non-plain-text archive fallback notice component (`ReaderErrorView`).
- **Behavioral Invariants (`@invariant`)**:
  - Evaluate `LegalRestrictionError` (`HTTP 451`) before `contentFormat !== 'txt'` archive notices so legally blocked `.epub`/`.html.zip` books render `reader-legal-restriction-view` instead of download prompts; render `reader-format-notice` with safe `/api/books/content?id=...&type=epub|html_zip` download links when rich fallback UI requires archive notice rendering (or unavailable notice for `'none'`), render `reader-legal-restriction-view` with restricting author/projected PD telemetry on `LegalRestrictionError`, and provide retry + offline-aware guidance + library return controls on network/offline errors.
- **Design Rationale (`@rationale`)**:
  - Surfacing distinct legal-compliance, missing-format, and transient-error recovery paths keeps Core Principle 2 copyright enforcement transparent to readers.
- **Governing Decisions (`@adr`)**: [ADR-036](../decisions/adr-036-065.md), [ADR-084](../decisions/adr-080-084.md), [ADR-087](../decisions/adr-085-092.md), [ADR-089](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: API Calls: `/api/books/content`
- **Test Contract**: [`src/components/reader/ReaderErrorView.test.tsx`](../../src/components/reader/ReaderErrorView.test.tsx) (8 tests)

#### [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) *(Tier-3 Protected)*

- **Intended Scope (`@scope`)**: Lazy `next/dynamic` secondary drawer and modal host for the Focus Reader (`ReaderControls`, `ReaderTocDrawer`, `ReaderSearchDrawer`, `ReaderLanguageDrawer`, `ReaderSpeechBar`, `TextHighlightPopover`, `ReaderAnnotationsDrawer`, `DeleteAnnotationModal`, `VolumeCompletionModal`, `ReaderExitBookmarkModal`, and quote-mode `ReaderShareModal`) plus `preloadReaderDrawers()` chunk pre-warming.
- **Behavioral Invariants (`@invariant`)**:
  - Keep all 11 secondary drawers/modals behind `next/dynamic(..., { ssr: false })` with render-phase open-latch `mountedDrawers` state so closed overlays incur zero initial hydration cost while preserving exit animations and state once opened; expose `preloadReaderDrawers()` for online idle and offline download pre-warming so offline reading never throws chunk load errors.
- **Design Rationale (`@rationale`)**:
  - Isolating the 10-flag `mountedDrawers` latch and lazy overlay tree from `BookReaderClient` keeps the primary reading shell lighter and avoids re-rendering overlay orchestration boilerplate in the root workspace file.
- **Governing Decisions (`@adr`)**: [ADR-012](../decisions/adr-001-035.md), [ADR-018](../decisions/adr-001-035.md), [ADR-058](../decisions/adr-036-065.md), [ADR-068](../decisions/adr-066-079.md), [ADR-089](../decisions/adr-085-092.md), [ADR-090](../decisions/adr-085-092.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderOverlaysHost.test.tsx`](../../src/components/reader/ReaderOverlaysHost.test.tsx) (4 tests)

#### [`src/components/reader/ReaderPageCurlOverlay.tsx`](../../src/components/reader/ReaderPageCurlOverlay.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Reusable Framer Motion diagonal corner-peel and cylindrical paper-back curl overlay (`ReaderPageCurlOverlay`) shared by `ReaderSurface` (both triggered clicks and live finger-scrubbed tactile curls) and `AccountTypographySubPanel`.
- **Behavioral Invariants (`@invariant`)**:
  - Isolate all curl clipping and cylindrical paper transforms inside `aria-hidden="true"`, `pointer-events-none`, `isolate` overlay layers (`z-0 isolate` `underlayContent` < `z-10` `sheet` < `z-20` `flap`) so live reader DOM and `<article>` bounding rects remain completely untransformed (`transform: none`) and inner `z-10` prose blocks in `underlayContent` cannot paint above the peeling sheet or flap, clamp vertical reader flow inside the visible viewport via `translateY(-outgoingScrollTop)` whenever `variant === 'reader' && outgoingScrollTop > 0` across both `outgoing-peel` and `incoming-unfurl` curls, render non-interactive (`pointer-events-none`) bookmark ribbon indicators (`reader-curl-underlay-bookmark` / `reader-curl-sheet-bookmark`) when `variant === 'reader'` and `underlayBookmarkRow > 0` / `outgoingBookmarkRow > 0`, keep the curled reverse-paper flap 100% opaque (`opacity: 1`) across active turn progression with sub-pixel fold seam overlap so underlying text never bleeds through, compute direction/vertical-anchor-aware (`externalAnchorY` / `rawAnchorY`) 6-point fold paths strictly from Framer Motion `MotionValue`s (`0` React re-renders per drag frame), and skip self-driving auto `animate()` timers when `externalProgress` governs lifecycle.
- **Design Rationale (`@rationale`)**:
  - Driving `progress` and vertical touch anchor (`externalAnchorY` / `rawAnchorY`) `MotionValue`s through `computeCurlGeometryPaths` yields responsive finger-following corner peels, tapered conical flaps, and optional `underlayContent` page previews without shifting bookmark layout coordinates.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 2 runtime, 0 type-only ([`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx), [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderPageCurlOverlay.test.tsx`](../../src/components/reader/ReaderPageCurlOverlay.test.tsx) (3 tests)

#### [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Core Focus Reader reading viewport orchestrating theme palettes, fluid typography (`READER_FONT_FAMILY_CLASS`), plain-text (`ReaderAnnotatedProse`) and rich-archive (`EpubContentRenderer`) rendering, optional dual-page open-book spreads (`isSpreadActive` with two separate untransformed sibling page containers and center spine gutter), pre-paint scroll/bookmark restoration, and cohesive delegation to `useHighlightAdjustSession`, `useRowBookmarkController`, `useReaderTextSelection`, `useReaderPageCurlController`, `useSpeechSafeBandAutoscroll`, and `ReaderSectionBanner`.
- **Behavioral Invariants (`@invariant`)**:
  - Keep live `<article>`, `contentBodyRef`, `rightContentBodyRef`, and `ReaderRowBookmark` completely free of CSS 3D/scale transforms (`transform: none`) and never use CSS `columns-2` across `'3d'`, `'fade'`, `'off'`, and dual-page spread modes so `getBoundingClientRect()` and `Range.getClientRects()` layout resolution retains strictly monotonic `Y` inside each container; delegate optional `richNodes?: EpubNode[]` pages to `EpubContentRenderer` while skipping `[data-epub-nonprose="true"]` during text selection/bookmark-row geometry and coercing `'3d'` page transitions to `'fade'` on rich archive pages and active dual-page spreads; keep `mainRef`, LRU-bounded `pageScrollTopCacheRef` (`100` entries, purged cleanly after mount when font/layout props change), and `capturedScrollRef` owned by `ReaderSurface` and execute paginated pre-paint `useLayoutEffect` restoration keyed by `${activeChapterIndex}:${chapterPage}:${currentPageText.length}` (cached `scrollTop` first, then `resolveTextRowSpan` bookmark centering when `bookmarkRow > 0`, then `!bookmarkText` `top: 0` reset) so Frame 1 settles without post-paint flicker or jumps; delegate 3D curl physics, tactile finger scrubbing, velocity-scaled settlement, snapshot diffing, and curl stage layout sync to `useReaderPageCurlController` (breaking the `useRowBookmarkController` ordering cycle via `clearActiveFlipsRef` updated in `useLayoutEffect`) while mounting a viewport-pinned `sticky` `ReaderPageCurlOverlay` with `isOverlayPreview: true` and cleaning up nested annotation highlight timers on unmount; delegate safe-band Read Aloud auto-scroll and `useLayoutEffect` viewport metrics registration to `useSpeechSafeBandAutoscroll`; allow horizontal drag/curl initiation over `<mark>` highlights while suppressing trailing swipe clicks (`lastTouchSwipeAtRef`); downgrade `'3d'` to `'fade'` in continuous `'scroll'` mode; and honor OS `prefers-reduced-motion: reduce` to `'off'`.
- **Design Rationale (`@rationale`)**:
  - Keeping interactive prose and margin geometry untransformed inside independent sibling leaf containers gives `3D Flip` and Dual-Page Spread 1:1 bookmark layout parity with `Fade` and `Off`, pre-paint `useLayoutEffect` scroll positioning prevents visual jumps during page turns and backward bookmark restores, and delegating 3D curl orchestration and Read Aloud viewport scrolling isolates animation/scroll side effects into dedicated hooks.
- **Governing Decisions (`@adr`)**: [ADR-001](../decisions/adr-001-035.md), [ADR-018](../decisions/adr-001-035.md), [ADR-019](../decisions/adr-001-035.md), [ADR-068](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-089](../decisions/adr-085-092.md), [ADR-096](../decisions/adr-093-110.md)
- **AST Blast Radius**: 1 runtime, 0 type-only ([`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx))
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/reader/ReaderSurface.test.tsx`](../../src/components/reader/ReaderSurface.test.tsx) (50 tests)

#### [`src/components/ui/AmbientSanctuaryGlow.tsx`](../../src/components/ui/AmbientSanctuaryGlow.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared decorative ambient corner-illumination primitive (`AmbientSanctuaryGlow`, `AmbientSanctuaryTone`, `AmbientSanctuaryScale`, `AMBIENT_GLOW_TONES`, `AMBIENT_GLOW_SCALES`) for standalone Bookarium focal cards and hero stages.
- **Behavioral Invariants (`@invariant`)**:
  - Render exclusively non-interactive (`aria-hidden="true"`, `pointer-events-none`) borderless radial `blur-3xl` glow layers derived from `AMBIENT_GLOW_TONES` and `AMBIENT_GLOW_SCALES`, clipped cleanly inside parent boundaries (`rounded-[inherit]`) without allocating timers, listeners, or runtime storage.
- **Design Rationale (`@rationale`)**:
  - Consolidating diagonal corner glow washes into a single semantic component eliminates inline class duplication across hero and sanctuary containers while preserving flat, crisp surfaces for repeating grids and reader prose.
- **Governing Decisions (`@adr`)**: [ADR-033](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 13 runtime, 0 type-only ([`src/app/(app)/error.tsx`](<../../src/app/(app)/error.tsx>), [`src/app/(app)/not-found.tsx`](<../../src/app/(app)/not-found.tsx>), [`src/app/(public)/error.tsx`](<../../src/app/(public)/error.tsx>), [`src/app/(public)/not-found.tsx`](<../../src/app/(public)/not-found.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/AmbientSanctuaryGlow.test.tsx`](../../src/components/ui/AmbientSanctuaryGlow.test.tsx) (3 tests)

#### [`src/components/ui/Button.tsx`](../../src/components/ui/Button.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Polymorphic accessible button primitive (`Button`) and shared `buttonVariants` helper supporting `ButtonVariant` and `ButtonSize` design tokens alongside loading state disablement.
- **Behavioral Invariants (`@invariant`)**:
  - Export `buttonVariants` for non-button links (`isLink: true` using `hover:*` rather than `enabled:hover:*`), use semantic `bg-destructive text-destructive-foreground` for destructive actions, lock native `<button>` clicks via `disabled={disabled || isLoading}` (`disabled:cursor-not-allowed` + `enabled:hover:*` without `disabled:pointer-events-none`), map disabled polymorphic non-button elements to `aria-disabled` + `tabIndex={-1}` + prevented `onClick` without emitting invalid HTML `disabled`, suppress loading spinner motion under `motion-reduce:animate-none`, forward refs safely, and render deterministic Tailwind styling via `cn`.
- **Design Rationale (`@rationale`)**:
  - Keeping button variants, focus-visible rings, and loading locks in one isolated `src/components/ui/` primitive guarantees uniform WCAG focus styling across forms, links, modals, and toolbars without coupling UI atoms to stores or app routes.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 57 runtime, 0 type-only ([`src/app/(app)/auth/confirm-deletion/page.tsx`](<../../src/app/(app)/auth/confirm-deletion/page.tsx>), [`src/app/(app)/error.tsx`](<../../src/app/(app)/error.tsx>), [`src/app/(app)/not-found.tsx`](<../../src/app/(app)/not-found.tsx>), [`src/app/(public)/error.tsx`](<../../src/app/(public)/error.tsx>), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Button.test.tsx`](../../src/components/ui/Button.test.tsx) (7 tests)

#### [`src/components/ui/CompendiumAuthorLinks.tsx`](../../src/components/ui/CompendiumAuthorLinks.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Reusable inline renderer turning raw author names/objects into `prefetch={false}` links pointing to `/compendium?author=<Name>` with offline and placeholder-author degradation.
- **Behavioral Invariants (`@invariant`)**:
  - Never split string authors on commas (preserving `"Last, First"` Gutenberg names), skip linking whenever `isOffline` is true or `isPlaceholderAuthor(rawName)` matches (`Anonymous`, `Various`, `Unknown`), always set `prefetch={false}` on Compendium links (`ADR-092`), and call `e.stopPropagation()` before optional `onNavigate` so parent cards or 3D spreads never misfire.
- **Design Rationale (`@rationale`)**:
  - Centralizing author-to-Compendium linking across cards, shelf sheets, notebook views, hero spreads, drawers, and public profiles eliminates drift in placeholder checks, offline fallbacks, and click-bubbling isolation.
- **Governing Decisions (`@adr`)**: [ADR-092](../decisions/adr-085-092.md), [ADR-093](../decisions/adr-093-110.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx), [`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../../src/components/presentation/HeroFeaturedBook2DCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/CompendiumAuthorLinks.test.tsx`](../../src/components/ui/CompendiumAuthorLinks.test.tsx) (3 tests)

#### [`src/components/ui/ConfirmActionModal.tsx`](../../src/components/ui/ConfirmActionModal.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Shared warning/primary confirmation dialog (`ConfirmActionModal`) built atop `<Modal>` for collection removals, session revocations, offline deletes, and account confirmations.
- **Behavioral Invariants (`@invariant`)**:
  - Compose `<Modal>` with elevated `z-[10015]` stacking and default transparent backdrop (`bg-transparent backdrop-blur-none`, overridable via `backdropClassName`), support optional semantic `heading` banners, `tone?: 'destructive' | 'primary'` routing destructive confirmations through `Button` `variant="destructive"`, default `buttonSize="sm"`, and async `isLoading` lockstates (disabling Cancel and displaying spinner feedback on Confirm) while keeping buttons explicitly typed (`type="button"`) with explicit test IDs.
- **Design Rationale (`@rationale`)**:
  - Centralizing warning/primary confirmation typography, elevated stacking above parent modals/drawers, async loading locks, and backdrop pass-through prevents duplicate confirmation modal markup across cards, drawers, and account dialogs.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md), [ADR-086](../decisions/adr-085-092.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/components/account/AccountGuestWorkspace.tsx`](../../src/components/account/AccountGuestWorkspace.tsx), [`src/components/account/AccountIdentityCard.tsx`](../../src/components/account/AccountIdentityCard.tsx), [`src/components/account/AccountNarrationSubPanel.tsx`](../../src/components/account/AccountNarrationSubPanel.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/ConfirmActionModal.test.tsx`](../../src/components/ui/ConfirmActionModal.test.tsx) (3 tests)

#### [`src/components/ui/CursorTooltip.tsx`](../../src/components/ui/CursorTooltip.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Cursor-tracking portal tooltip (`CursorTooltip`), cross-component `BOOK_LINK_COPIED_EVENT` clipboard feedback (`copyBookLinkToClipboard`, `handleCopyBookLinkClick`, `CopyBookLinkIndicator`, `CopyBookLinkBlock`, `CopyBookLinkButton`), and global `[title]`/`[data-tooltip]` delegate (`GlobalTitleTooltip`).
- **Behavioral Invariants (`@invariant`)**:
  - Skip hover delegation on coarse non-hover devices (`(hover: none)`), honor `[data-cursor-tooltip-zone="true"]` opt-outs, restore stashed `[data-original-title]` and `[data-original-describedby]` attributes safely before unmount/clear while wiring `aria-describedby` to the live portal tooltip ID, preserve `"Copied link to book!"` feedback when `Enter`/`Space` activates `[data-copy-book-id]`, construct share links exclusively via `buildBookShareUrl`, update live pointer coordinates imperatively via `applyCursorTooltipPosition` (zero `setMousePos` re-renders during hidden hover delays or mouse movement), and clamp viewport flips against `window.innerWidth`/`window.innerHeight`.
- **Design Rationale (`@rationale`)**:
  - Upgrading native OS `title` hints and syncing copy indicators cleanly in one portal prevents parent overflow clipping and stale browser tooltips across interactive bookshelves and citation cards.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 12 runtime, 0 type-only ([`src/app/providers.tsx`](../../src/app/providers.tsx), [`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx), [`src/components/presentation/BookIdCopyChip.tsx`](../../src/components/presentation/BookIdCopyChip.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), …)
- **Cross-Boundary Coupling**: Signals: emits `CustomEvent:bookarium:book-link-copied`; listens `CustomEvent:bookarium:book-link-copied`
- **Test Contract**: [`src/components/ui/CursorTooltip.test.tsx`](../../src/components/ui/CursorTooltip.test.tsx) (15 tests)

#### [`src/components/ui/Input.tsx`](../../src/components/ui/Input.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible form and search input primitive (`Input`, `InputProps`) supporting optional leading `icon`, `onClear` / `showClear` actions, `rightAdornment`, `containerTestId`, and opt-in `TypewriterInput` animated placeholders (`typewriterPlaceholder`).
- **Behavioral Invariants (`@invariant`)**:
  - Preserve backwards-compatible modal defaults under `variant="default"`, isolate `variant="search"` inputs from modal height/background/ring overrides via `extractSafeOverlayTypography` so opaque backgrounds and borders never bleed into `TypewriterPlaceholder` overlays, forward native refs directly to `<input>`, and keep `src/components/ui/**` free of store, app, or presentation imports.
- **Design Rationale (`@rationale`)**:
  - Centralizing ref-forwarded clearable inputs and sanitized typewriter overlays across auth, profile, shelf-management, collection toolbars, and themed reader drawers eliminates duplicate wrapper state and Sepia/Dark contrast bugs without breaking existing callers.
- **Governing Decisions (`@adr`)**: [ADR-008](../decisions/adr-001-035.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 11 runtime, 0 type-only ([`src/components/account/AccountPasswordFormCard.tsx`](../../src/components/account/AccountPasswordFormCard.tsx), [`src/components/account/AccountPublicProfileSection.tsx`](../../src/components/account/AccountPublicProfileSection.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/account/symposium/ReaderCircleSubTab.tsx`](../../src/components/account/symposium/ReaderCircleSubTab.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Input.test.tsx`](../../src/components/ui/Input.test.tsx) (5 tests)

#### [`src/components/ui/Modal.tsx`](../../src/components/ui/Modal.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible portal modal shell (`Modal`, `ModalProps`) rendering backdrop blur, `role="dialog"`, header/surface style overrides (`headerClassName`, `surfaceClassName`), and `useDialogFocusTrap` keyboard isolation.
- **Behavioral Invariants (`@invariant`)**:
  - Return `null` cleanly during SSR (`typeof document === 'undefined'`), mount into `document.body` via `createPortal` with default `z-[10010]` (overridable via `zIndexClassName`), `aria-modal="true"`, accessible naming via `ariaLabelledBy` / `title` / `ariaLabel`, `data-no-swipe`, `text-inherit` heading cascading, `backdrop-blur-xs`, and `useDialogFocusTrap` (`inertBackground: true`) Escape/focus management whenever `isOpen` is active.
- **Design Rationale (`@rationale`)**:
  - Isolating portal mounting, elevated z-index stacking above reader drawers/chrome, focus trapping, and swipe-blocking inside one shared dialog primitive prevents occluded modals, keyboard focus leaks, and tactile view-swipe collisions across reader and account modals.
- **Governing Decisions (`@adr`)**: [ADR-079](../decisions/adr-066-079.md), [ADR-080](../decisions/adr-080-084.md), [ADR-081](../decisions/adr-080-084.md)
- **AST Blast Radius**: 14 runtime, 0 type-only ([`src/components/account/AccountDeleteModal.tsx`](../../src/components/account/AccountDeleteModal.tsx), [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx), [`src/components/bookshelf/ReadingStatusSelector.tsx`](../../src/components/bookshelf/ReadingStatusSelector.tsx), [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Modal.test.tsx`](../../src/components/ui/Modal.test.tsx) (10 tests)

#### [`src/components/ui/SegmentedControl.tsx`](../../src/components/ui/SegmentedControl.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Generic typed segmented toggle button bar (`SegmentedControl`) shared across catalog toolbars, preferences, share modals, and reader controls.
- **Behavioral Invariants (`@invariant`)**:
  - Expose `role` (defaulting to `'group'` when `ariaLabel` is supplied) and optional `aria-pressed` selection state on every option `<button>`, delegating custom fuzzy equality via `isSelected` without owning hidden selection state, and optionally flipping between the two options on active-segment click when `toggleOnActiveClick` is enabled for a binary pair (`options.length === 2`).
- **Design Rationale (`@rationale`)**:
  - Centralizing pill-group accessibility attributes and selection class dispatch eliminates diverging button-group implementations across interactive surfaces.
- **Governing Decisions (`@adr`)**: [ADR-058](../decisions/adr-036-065.md)
- **AST Blast Radius**: 10 runtime, 0 type-only ([`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx), [`src/components/compendium/CompendiumArchivePanels.tsx`](../../src/components/compendium/CompendiumArchivePanels.tsx), [`src/components/compendium/CompendiumFilterDrawer.tsx`](../../src/components/compendium/CompendiumFilterDrawer.tsx), [`src/components/presentation/BookGrid.tsx`](../../src/components/presentation/BookGrid.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/SegmentedControl.test.tsx`](../../src/components/ui/SegmentedControl.test.tsx) (3 tests)

#### [`src/components/ui/Select.tsx`](../../src/components/ui/Select.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible forwarded-ref native `<select>` UI primitive (`Select`) with optional decorative icon/chevron slots.
- **Behavioral Invariants (`@invariant`)**:
  - Return a bare `<select>` node with zero wrapper `<div>` elements whenever `leftIcon`, `rightChevron`, and `wrapperClassName` are omitted, forwarding `ref` and native HTML select attributes directly.
- **Design Rationale (`@rationale`)**:
  - Avoiding unrequested wrapper elements preserves exact flex-item and inline layout geometry in tight toolbars while still allowing icon-adorned selects where explicitly requested.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 8 runtime, 0 type-only ([`src/components/account/AccountNarrationSubPanel.tsx`](../../src/components/account/AccountNarrationSubPanel.tsx), [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx), [`src/components/presentation/CollectionSortDropdown.tsx`](../../src/components/presentation/CollectionSortDropdown.tsx), [`src/components/presentation/LanguageSelector.tsx`](../../src/components/presentation/LanguageSelector.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Select.test.tsx`](../../src/components/ui/Select.test.tsx) (2 tests)

#### [`src/components/ui/Skeleton.tsx`](../../src/components/ui/Skeleton.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Accessible, theme-aware placeholder loading primitive (`Skeleton`, `SkeletonProps`) respecting `prefers-reduced-motion`.
- **Behavioral Invariants (`@invariant`)**:
  - Render pure presentational markup (`aria-hidden="true"` by default) with zero store, hook, or feature imports, pairing Light/Sepia/Dark muted surfaces with `animate-pulse motion-reduce:animate-none`.
- **Design Rationale (`@rationale`)**:
  - Centralizing skeleton pulse styling and reduced-motion suppression eliminates duplicated shimmer utility drift across workspace, sanctuary, and reader loading states.
- **Governing Decisions (`@adr`)**: [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 12 runtime, 0 type-only ([`src/app/(app)/compendium/page.tsx`](<../../src/app/(app)/compendium/page.tsx>), [`src/app/(app)/u/[username]/page.tsx`](<../../src/app/(app)/u/[username]/page.tsx>), [`src/components/account/AccountActiveSessionsCard.tsx`](../../src/components/account/AccountActiveSessionsCard.tsx), [`src/components/account/AccountHabitsCard.tsx`](../../src/components/account/AccountHabitsCard.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/Skeleton.test.tsx`](../../src/components/ui/Skeleton.test.tsx) (2 tests)

#### [`src/components/ui/ThemeIcon.tsx`](../../src/components/ui/ThemeIcon.tsx) *(Tier-4 Protected)*

- **Intended Scope (`@scope`)**: Pure theme-mode icon primitive (`ThemeIcon`) mapping `'light'`, `'sepia'`, and `'dark'` to Day/Coffee/Moon Lucide icons with contrast-tuned tones (`'cycle'`, `'surface'`, `'surface-light'`, `'monochrome'`).
- **Behavioral Invariants (`@invariant`)**:
  - Render tone-specific contrast classes (omitting color accents in `'monochrome'` mode) and forward optional `ariaHidden` without owning or mutating theme store state.
- **Design Rationale (`@rationale`)**:
  - Decoupling theme iconography and contrast rules prevents visual drift across navbar toggles, monochrome share pills, and reader appearance controls.
- **Governing Decisions (`@adr`)**: [ADR-055](../decisions/adr-036-065.md), [ADR-080](../decisions/adr-080-084.md)
- **AST Blast Radius**: 9 runtime, 0 type-only ([`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx), [`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx), [`src/components/layout/PublicShellClient.tsx`](../../src/components/layout/PublicShellClient.tsx), [`src/components/presentation/Navbar.tsx`](../../src/components/presentation/Navbar.tsx), …)
- **Cross-Boundary Coupling**: No direct cross-boundary I/O (delegated or pure)
- **Test Contract**: [`src/components/ui/ThemeIcon.test.tsx`](../../src/components/ui/ThemeIcon.test.tsx) (1 test)
