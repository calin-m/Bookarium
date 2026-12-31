# Focus Reader, Components, Zustand State & Domain Contracts — Bookarium

> **Auto-Generated Living Architecture Slice** • [← Back to Architecture Hub](../ARCHITECTURE.md)  
> **Last Synchronized**: `2026-12-31`  
> **Topology Health**: `421` Modules Analyzed • `2123` Static Linkages • `0` Circular Dependencies • `0` Layer Violations • `0` Orphaned Modules

---

## 🏛️ Focus Reader, Typography & Continue Reading Architecture

### 2. Focus Reader State & Typography Engine (Diagram 2)

```mermaid
flowchart LR
    subgraph ReaderState ["Zustand Reader & Fellowship Stores (useReaderStore • useFellowshipStore)"]
        ActiveBook["Active Book Metadata"]
        FontSize["Font Size: 12px - 36px (15px/17px/18px Device-Adaptive Default)"]
        FontFamily["Font Family: Serif | Sans | Mono"]
        LineHeight["Line Height: 1.2 - 2.6"]
        Brightness["Page Brightness: 30% - 100%"]
        ColumnWidth["Column Width: Narrow (576px) | Normal (768px) | Wide (1024px)"]
        ReadingMode["Reading Mode: Paginated | Scroll"]
        PageTransition["Page Transition: 3d | fade | off"]
        Theme["Theme: Light | Dark | Sepia"]
        Progress["Global Page & Book Progress %"]
        Positions["Reading Positions Map\n(exact chapter, page, row-snapped bookmarkRow & reflow-resilient bookmarkText)"]
        FellowState["Active Symposium & Companion Coordinates\n(useFellowshipStore)"]
    end

    subgraph ParsingEngine ["Gutenberg Plain-Text & Rich Archive AST"]
        RawText["Raw Plain Text Stream"]
        WorkerPool["Persistent Web Worker Thread\n(useGutenbergParserWorker)\n• Kept alive across font/spacing tweaks\n• Synchronous useMemo main-thread fallback"]
        Reflow["reflowGutenbergParagraphs\n(Normalizes 70-col hard wraps)"]
        TOCFilter["Front-Matter TOC Suppressor"]
        Segmentation["Chapter Section Segmentation"]
        VirtualPages["Virtual Continuous Page Spread (5600 chars/pg)"]
        RichArchive["EPUB / -h.zip Archive Engine\n(useRichBookArchive -> epub-reader.ts)\n• Pre-Inflation Zip Bounds & DOMParser Allowlist\n• Local 451 Verification & Synchronous Reflow"]
        
        RawText --> WorkerPool
        WorkerPool --> Reflow
        Reflow --> TOCFilter
        TOCFilter --> Segmentation
        Segmentation --> VirtualPages
    end

    subgraph ReaderView ["Dedicated Focus Reader (src/app/(app)/read/[id]/page.tsx -> BookReaderClient.tsx • ReaderOverlaysHost • useReaderBookIdentity • useReaderSpeechOrchestrator • useReaderCloudSync • useReaderKeyboardShortcuts • useReaderSurfaceAnnotations • useReaderHabitTelemetry)"]
        Toolbar["Top Editorial Reader Bar & Sliding Tray (ReaderHeader • Share Action + Desktop lg: Tools • Tactile Slide)"]
        SubHeader["Sub-Header Status Ribbon (ReaderSubHeaderRibbon • AnimatePresence)"]
        ContentArea["Book Page Rendering Area (ReaderSurface • EpubContentRenderer • data-epub-nonprose • container-scoped epub- anchors • useReaderPageCurlController • useSpeechSafeBandAutoscroll • useHighlightAdjustSession • useRowBookmarkController • useReaderTextSelection • ReaderAnnotatedProse • ReaderPageCurlOverlay • reader-bookmark-geometry.ts)"]
        ProgressBar["Top Reading Progress Indicator"]
        ResumeToast["Exact-Page Auto-Resume Toast"]
        FooterBar["Sticky Bottom Pagination, Draft Page Jump & Unified Mobile/Tablet (<1024px) Tools Pod (ReaderFooter draftPage • ReaderFloatingToolsPod keyboard slider)"]
        TOC["Table of Contents Drawer (ReaderTocDrawer)"]
        SearchDrawer["In-Book Search Drawer (ReaderSearchDrawer)"]
        LangDrawer["Language Editions Drawer (ReaderLanguageDrawer)"]
        Controls["Appearance & Typography Popover (ReaderControls pinned header • ReaderSliderWithPresets • ThemeIcon • Brightness 30%-100%, Theme, Page Turn, Custom Defaults)"]
        AudioBar["Speech Narration Bar (ReaderSpeechBar drawer-clear mini-pill • SpeechTransportControls • SpeechVoiceAndSpeedControls Escape/outside dismiss • Bookmark p. X Pill)\n(useReaderSpeech • sentenceSpans • SpeechSynthesis • 0.85x-2.0x)"]
        HighlightPop["Highlight & Selection Adjust Overlays (TextHighlightPopover • ReaderHighlightAdjustOverlay • + Sentence/+ Paragraph)"]
        AnnotDrawer["Annotations Drawer (ReaderAnnotationsDrawer • ReaderDrawerBookmarkCard keyboard jump • ReaderAnnotationCard --notebook-card-tint & Copy Citation)\n(7 Archival Highlighters • Pinned Bookmark • Symposium Marginalia • Spoiler Shield)"]
        InfoModal["Archival Metadata Modal (GutenbergInfoModal)"]
        ShareModal["Social Share, Read Together Symposium Invite & Canvas Reading Card Modal (ReaderShareModal • SymposiumInviteModal • SocialSharePanel.tsx • reading-card-export.ts)"]
    end

    subgraph Persistence ["Browser LocalStorage, IndexedDB & Supabase Cloud"]
        LSPrefs[("bookarium-reader-preferences, bookarium-navigation-preferences & bookarium-theme-preference\n(theme, font, spacing, brightness, stickyScroll, readingProgress, readingPositions, preferences-sync.ts -> public.profiles.preferences JSONB)")]
        LSAnnot[("bookarium-annotations-storage, annotation-cloud-sync.ts & fellow-marginalia-sync.ts\n(useAnnotationStore highlights & reflections)")]
        IDBStorage[("IndexedDB (useOfflineBooks)\n(unabridged offline volumes)")]
        CloudProgress[("⚡ Supabase Cloud\npublic.reading_progress & reader-cloud-sync.ts\n(2s Debounced Sync, Authoritative Watermark & Restore • scroll_offset & bookmark_text)")]
        CloudSymposium[("⚡ Supabase Cloud\npublic.symposium_sessions, user_annotations & fellowship-cloud-sync.ts\n(Companion Progress & Fellow Marginalia)")]
    end

    Toolbar -->|"Adjust Size / Family / Width / Theme"| FontSize
    Toolbar -->|"Open Metadata"| InfoModal
    Toolbar -->|"Open Share Card"| ShareModal
    Controls -->|"Tweak Settings"| LineHeight
    FooterBar -->|"Page Flip / Jump"| Progress
    TOC -->|"Select Chapter (p. X)"| Positions
    SearchDrawer -->|"Jump to Match (p. X)"| Positions
    LangDrawer -->|"Switch Translation"| ActiveBook
    VirtualPages --> ContentArea
    RichArchive -->|"Pure JSX AST (3d -> fade)"| ContentArea
    ActiveBook --> ContentArea
    FontSize --> ContentArea
    FontFamily --> ContentArea
    LineHeight --> ContentArea
    Brightness --> ContentArea
    ColumnWidth --> ContentArea
    ReadingMode --> ContentArea
    PageTransition --> ContentArea
    Theme --> ContentArea
    FellowState -->|"Companion Progress & Milestone Dispatches"| SubHeader
    Progress --> ProgressBar
    Positions --> ResumeToast
    Positions --> ContentArea
    AudioBar -->|"Sentence Highlight Sync, Bookmark/Scroll Start & Auto-Scroll"| ContentArea
    HighlightPop <-->|"Select / Save Passage"| ContentArea
    AnnotDrawer -->|"Render Highlights"| ContentArea
    AnnotDrawer <--> LSAnnot
    AnnotDrawer <-->|"Symposium RLS"| CloudSymposium
    FellowState <-->|"Authenticated RLS"| CloudSymposium
    ContentArea <--> IDBStorage
    FontSize <--> LSPrefs
    Positions <--> LSPrefs
    Positions <-->|"Authenticated"| CloudProgress
```

---

### 3. Bookmarks & Continue Reading Ledger Architecture (Diagram 3)

```mermaid
flowchart TD
    subgraph Storage ["Persistent State Stores"]
        RS["📖 useReaderStore\n• readingPositions (chapter, page, bookmarkRow & bookmarkText — cleared on finished)\n• readingProgress (0-100%)\n• openReader(book) [warm cache]"]
        BS["⚡ useBookshelfStore\n• savedBooks []\n• recentBooks [] (cached identity)\n• bookStatuses {} ('currently_reading', 'finished' resets bookmark)"]
        IDB["📦 IndexedDB (useOfflineBooks)\n• Atomic offlineBookIds & offlineBooks (Promise.allSettled + syncEpochRef)"]
    end

    subgraph LedgerHook ["useContinueReadingLedger Hook"]
        FilterActive["Active Telemetry Filter\n(readingPositions exists OR readingProgress > 0)\n⚠️ Excludes un-opened shelved books"]
        MissingCheck{"Missing Identity or\nPlaceholder Author?"}
        QueryMissing["🔄 useBooks(ids: missingIds)\n(TanStack Query - Catalog Seam)"]
        EnrichDict["Enriched Book Dictionary (setOrMergeBook)\n(savedBooks + recentBooks + offlineBooks + queryResults • Author Merge Guardrails)"]
        Parser["Canonical Utilities (@/lib/utils & @/lib/book-metadata)\n• formatAuthorNames (reverse 'Last, First' & strip dates)\n• cleanBookTitle (strip Gutenberg prefixes in book-metadata.ts)\n• formatRelativeTime ('Recently', '2h ago')"]
        Assembly["Assemble ActiveReadingVolume[]\n• progress, chapter, coordinates, lastReadAt\n• status (in_progress / completed / on_hold)\n• isOffline / Not Downloaded badge • Line X & bookmarkText"]
        FilterSort["Client Search & Status Filter\n• 'all' | 'in_progress' | 'completed' | 'on_hold' | 'downloaded'\n• Integrated CollectionToolbar token matching\n• Multi-mode sort ('recent' | 'title' | 'author' | 'progress') + Direction Toggle (↑/↓)"]
    end

    subgraph UI ["Presentation Layer (BookmarksView.tsx)"]
        Header["SectionHeader ('Continue Reading & Bookmarks')\n• Eyebrow, Flank lines, Clear Bookmarks modal\n• Mark as Finished modal (conditional bookmark-reset notice)"]
        Search["CollectionToolbar\n(Search, Sort & Status Filter)"]
        Tabs["Status Filter Options (All, In Progress, Completed, On Hold, Downloaded)"]
        Cards["BookmarkCard.tsx (Visual Ledger)\n• Top silk ribbon (origin-top scale-y-110) & compact status pill\n• Cover-biased radial aura & 135deg fade (Light/Dark-Sepia oklch)\n• 2-col archival grid (~580px width) & mobile scroll focus (<1024px)\n• Shared resolveBookSymposiumState indicator + clickable Title (Resume), Author (/compendium?author=) & inline Link Copy (300ms Tooltip & Copied!)\n• Reading coordinates & Line X badge"]
        CardActions["Card Controls & Focus Release\n• Format downloads (DownloadDrawer) & Favorite/Bookshelf curation\n• 4-state square offline button & eviction modal\n• Status dropdown (Finished bookmark reset modal) & cursor-exit release"]
        ResumeAction["Dedicated 1-Click Resume / Read Again CTA & Pre-Mounted DownloadDrawer\n• Seed useReaderStore.openReader(book) [Warm Cache]\n• router.push('/read/' + id)"]
    end

    RS --> FilterActive
    FilterActive --> MissingCheck
    BS --> MissingCheck
    IDB --> MissingCheck
    MissingCheck -->|"Yes (e.g. un-shelved #55179)"| QueryMissing
    QueryMissing --> EnrichDict
    MissingCheck -->|"No"| EnrichDict
    BS --> EnrichDict
    IDB --> EnrichDict
    EnrichDict --> Parser
    Parser --> Assembly
    IDB --> Assembly
    IDB -->|"isBookOffline Filter"| FilterSort
    Assembly --> FilterSort
    FilterSort --> Cards
    Header --> Search
    Search --> FilterSort
    Tabs --> FilterSort
    Cards --> CardActions
    CardActions --> ResumeAction
    ResumeAction -->|"Warm Reader Transition (0 CLS)"| RS
```

---

### 17. Multi-Format Rich Archive Lifecycle & Cross-Conversion (Diagram 17)

```mermaid
flowchart LR
    subgraph IngestionPipeline ["CLI R2 Fallback & Metadata Reconciliation"]
        R2Pass3["⚙️ scripts/sync-r2-assets.js Pass 3\n• Sub-chunks unrecoverableTexts (batch 25)\n• PK magic-byte check max 25 MiB (.epub / .html.zip)"]
        FormatSync["🔄 sync-gutenberg-catalog.js (--reconcile-formats)\n• Sets public.books.content_format (txt, epub, html_zip, none)"]
    end

    subgraph DeliveryAndCache ["Edge R2 Delivery & Bounded Offline Storage"]
        ApiStream["🛡️ /api/books/content?type=epub|html_zip\n• Strict Private R2 (MAX_R2_ARCHIVE_BYTES=25 MiB)\n• 20s Idle Timeout & Vercel-Cache-Tag: book-content,book:{id}"]
        RichHook["🪝 useRichBookArchive.ts\n(Checks IndexedDB archiveBlob + Local 451 Gate before Edge Stream)"]
        OfflineBlob[("📦 IndexedDB archiveBlob\n(Bounded by offlineStorageLimitMb: 250 MiB default)")]
    end

    subgraph ParseRenderExport ["Pure-JSX Browser AST & Cross-Conversion"]
        ZipParser["🧩 epub-reader.ts: parseRichArchive()\n• 25/64 MiB, 2,500-entry & 500-spine pre-inflation filter bounds\n• Namespace-scoped DOMParser allowlist + epub- ID prefixing (0 raw HTML)"]
        JsxRenderer["🖼️ EpubContentRenderer.tsx\n• Pure React JSX AST + magic-byte raster blob: URLs (revoked cleanly)\n• containerRef-scoped #epub- scroll, TTS & fontSize reflow (fade)"]
        RichExport["📤 export-rich-formats.ts & DownloadDrawer\n• HTML-ZIP to/from EPUB 3 cross-conversion + CSP-hardened HTML\n• Client country 451 check, unwrapped XHTML & R2 Pass-Through"]
    end

    R2Pass3 -->|"r2-format-report.json"| FormatSync
    FormatSync -->|"content_format Metadata"| ApiStream
    R2Pass3 -->|"Private R2 Binary Archive"| ApiStream
    ApiStream -->|"Attachment Stream"| RichHook
    RichHook <-->|"Optional User Save"| OfflineBlob
    RichHook -->|"Uint8Array Archive"| ZipParser
    ZipParser -->|"Clean RichChapterAST"| JsxRenderer
    OfflineBlob -.->|"Offline Rich Export"| RichExport
    ApiStream -.->|"Online Rich Export"| RichExport
```

---

## 🧩 Component Catalog & Props Interface Matrix

Auto-extracted dynamically from **183 Production UI Components** using Babel AST:

| Component | Category | Exported Props Interface | Primary Props & Signals | Module Link |
| :--- | :--- | :--- | :--- | :--- |
| **`accolade-icons`** | Accolades | _Autonomous_ | None (Self-Contained) | [`src/components/accolades/accolade-icons.ts`](../../src/components/accolades/accolade-icons.ts) |
| **`AccoladeCelebrationModal`** | Accolades | `AccoladeCelebrationModalProps` | `accolade`, `onDismiss` | [`src/components/accolades/AccoladeCelebrationModal.tsx`](../../src/components/accolades/AccoladeCelebrationModal.tsx) |
| **`ExLibrisBookplate`** | Accolades | `ExLibrisBookplateProps` | `definition`, `progress`, `onTogglePin`, `isPinningDisabled` | [`src/components/accolades/ExLibrisBookplate.tsx`](../../src/components/accolades/ExLibrisBookplate.tsx) |
| **`AccountAccoladesCard`** | Account | `AccountAccoladesCardProps` | `userId`, `activeCategory`, `onCategoryChange`, `onOpenFilter` | [`src/components/account/AccountAccoladesCard.tsx`](../../src/components/account/AccountAccoladesCard.tsx) |
| **`AccountActiveSessionsCard`** | Account | `AccountActiveSessionsCardProps` | `userEmail`, `sessions`, `isLoadingSessions`, `hasLoadedSessions`, `isSessionsRpcUnavailable`, `sessionsError`, `sessionsSuccess`, `revokingSessionId`, `isSigningOutScope`, `isOffline`, `disableSignOutOthers`, `hasRevokeHandler`, `hasSignOutOtherDevicesHandler`, `hasSignOutAllDevicesHandler`, `onRefreshSessions`, `onRequestRevokeSession`, `onRequestSignOutLocal`, `onRequestSignOutOthers`, `onRequestSignOutAll` | [`src/components/account/AccountActiveSessionsCard.tsx`](../../src/components/account/AccountActiveSessionsCard.tsx) |
| **`AccountBottomDock`** | Account | `AccountBottomDockProps` | `mode`, `onJumpToSection`, `pendingInvitesCount`, `accoladeCategory`, `onAccoladeCategoryChange`, `accoladeCategoryCounts`, `isFilterOpen`, `onFilterOpenChange`, `theme`, `onCycleTheme`, `onSwitchGuestMode`, `onRefreshSessions`, `isRefreshingSessions`, `isOffline`, `onScrollToTop`, `threshold`, `idleTimeoutMs`, `className` | [`src/components/account/AccountBottomDock.tsx`](../../src/components/account/AccountBottomDock.tsx) |
| **`AccountConnectedAccountsCard`** | Account | `AccountConnectedAccountsCardProps` | `userEmail`, `hasGoogleIdentity`, `canUnlinkGoogle`, `googleIdentityEmail`, `isLinkingGoogle`, `isUnlinkingGoogle`, `identitySuccess`, `identityError`, `isOffline`, `onLinkGoogle`, `onRequestDisconnect` | [`src/components/account/AccountConnectedAccountsCard.tsx`](../../src/components/account/AccountConnectedAccountsCard.tsx) |
| **`AccountDeleteModal`** | Account | `AccountDeleteModalProps` | `isOpen`, `onClose`, `userEmail`, `isSendingDeletionEmail`, `deletionEmailSent`, `deleteError`, `onRequestDeletion` | [`src/components/account/AccountDeleteModal.tsx`](../../src/components/account/AccountDeleteModal.tsx) |
| **`AccountGuestWorkspace`** | Account | `AccountGuestWorkspaceProps` | `isOffline`, `guestOfflineTab`, `onSelectGuestOfflineTab`, `completedBooksCount`, `accoladeCategory`, `onAccoladeCategoryChange`, `onThemeChange`, `onOpenAuthModal`, `onClearGuestDeviceData` | [`src/components/account/AccountGuestWorkspace.tsx`](../../src/components/account/AccountGuestWorkspace.tsx) |
| **`AccountHabitsCard`** | Account | `AccountHabitsCardProps` | `userId`, `completedBooksCount` | [`src/components/account/AccountHabitsCard.tsx`](../../src/components/account/AccountHabitsCard.tsx) |
| **`AccountIdentityCard`** | Account | `AccountIdentityCardProps` | `user`, `profile`, `formattedDate`, `onResendVerification`, `isResendingVerification`, `resendSuccess`, `resendError`, `resendCooldown`, `readingStreak`, `onOpenLibraryBreakdown`, `onSignOut` | [`src/components/account/AccountIdentityCard.tsx`](../../src/components/account/AccountIdentityCard.tsx) |
| **`AccountLibraryDefaultsSubPanel`** | Account | `AccountLibraryDefaultsSubPanelProps` | `catalogViewMode`, `onCatalogViewModeChange`, `catalogPageSize`, `onCatalogPageSizeChange`, `bookshelfViewMode`, `onBookshelfViewModeChange`, `compendiumBrowseMode`, `onCompendiumBrowseModeChange`, `compendiumPageSize`, `onCompendiumPageSizeChange` | [`src/components/account/AccountLibraryDefaultsSubPanel.tsx`](../../src/components/account/AccountLibraryDefaultsSubPanel.tsx) |
| **`AccountNarrationSubPanel`** | Account | `AccountNarrationSubPanelProps` | `isActive`, `speechRate`, `onSpeechRateChange`, `speechVoiceURI`, `onSpeechVoiceChange`, `speechAutoPageAdvance`, `onSpeechAutoPageAdvanceChange`, `speechHighlightEnabled`, `onSpeechHighlightEnabledChange`, `onResetSpeechPreferences` | [`src/components/account/AccountNarrationSubPanel.tsx`](../../src/components/account/AccountNarrationSubPanel.tsx) |
| **`AccountPasswordFormCard`** | Account | `AccountPasswordFormCardProps` | `currentPassword`, `newPassword`, `confirmPassword`, `showPassword`, `copiedPassword`, `isUpdatingPassword`, `passwordSuccess`, `passwordError`, `needsReauthNonce`, `reauthNonce`, `isSendingReauthCode`, `onReauthNonceChange`, `onRequestPasswordReauthentication`, `strength`, `isRecoveryMode`, `hasPasswordIdentity`, `isSendingResetEmail`, `resetEmailSent`, `resetEmailError`, `resetCooldown`, `userEmail`, `isOffline`, `onCurrentPasswordChange`, `onNewPasswordChange`, `onConfirmPasswordChange`, `onToggleShowPassword`, `onGeneratePassword`, `onUpdatePassword`, `onRequestPasswordReset` | [`src/components/account/AccountPasswordFormCard.tsx`](../../src/components/account/AccountPasswordFormCard.tsx) |
| **`AccountPreferencesSection`** | Account | `AccountPreferencesSectionProps` | `theme`, `onThemeChange`, `stickyScrollEnabled`, `onStickyScrollChange`, `fontFamily`, `onFontFamilyChange`, `fontSize`, `onFontSizeChange`, `lineHeight`, `onLineHeightChange`, `brightness`, `onBrightnessChange`, `readingMode`, `onReadingModeChange`, `columnWidth`, `onColumnWidthChange`, `pageTransition`, `onPageTransitionChange`, `spoilerShieldEnabled`, `onSpoilerShieldChange`, `exitBookmarkReminderEnabled`, `onExitBookmarkReminderChange`, `catalogViewMode`, `onCatalogViewModeChange`, `catalogPageSize`, `onCatalogPageSizeChange`, `bookshelfViewMode`, `onBookshelfViewModeChange`, `compendiumBrowseMode`, `onCompendiumBrowseModeChange`, `compendiumPageSize`, `onCompendiumPageSizeChange`, `speechRate`, `onSpeechRateChange`, `speechVoiceURI`, `onSpeechVoiceChange`, `speechAutoPageAdvance`, `onSpeechAutoPageAdvanceChange`, `speechHighlightEnabled`, `onSpeechHighlightEnabledChange`, `onResetSpeechPreferences`, `offlineStorageLimitMb`, `onOfflineStorageLimitChange`, `offlineUsageBytes`, `offlineBookCount`, `browserUsageBytes`, `isStoragePersisted`, `onRequestPersistentStorage`, `hasCustomDefaults`, `isAtCustomDefaults`, `isAtFactoryDefaults`, `onSaveCustomDefaults`, `onRevertToCustomDefaults`, `onResetToFactoryDefaults` | [`src/components/account/AccountPreferencesSection.tsx`](../../src/components/account/AccountPreferencesSection.tsx) |
| **`AccountPublicProfileSection`** | Account | `AccountPublicProfileSectionProps` | `user`, `profile`, `onUpdateProfile` | [`src/components/account/AccountPublicProfileSection.tsx`](../../src/components/account/AccountPublicProfileSection.tsx) |
| **`AccountSanctuaryVisibilityPanel`** | Account | `AccountSanctuaryVisibilityPanelProps` | `isEditing`, `isPublic`, `showStreak`, `showChallenge`, `showSavedBooks`, `showCustomShelves`, `onToggleIsPublic`, `onToggleShowStreak`, `onToggleShowChallenge`, `onToggleShowSavedBooks`, `onToggleShowCustomShelves` | [`src/components/account/AccountSanctuaryVisibilityPanel.tsx`](../../src/components/account/AccountSanctuaryVisibilityPanel.tsx) |
| **`AccountScholarBioField`** | Account | `AccountScholarBioFieldProps` | `isEditing`, `bio`, `bioBookId`, `bioBookTitle`, `bioBookAuthor`, `onBioChange`, `onClearBioAttribution`, `onOpenHighlightPicker` | [`src/components/account/AccountScholarBioField.tsx`](../../src/components/account/AccountScholarBioField.tsx) |
| **`AccountSecuritySection`** | Account | `AccountSecuritySectionProps` | `currentPassword`, `newPassword`, `confirmPassword`, `showPassword`, `copiedPassword`, `isUpdatingPassword`, `passwordSuccess`, `passwordError`, `needsReauthNonce`, `reauthNonce`, `isSendingReauthCode`, `onReauthNonceChange`, `onRequestPasswordReauthentication`, `strength`, `isRecoveryMode`, `isSendingResetEmail`, `resetEmailSent`, `resetEmailError`, `resetCooldown`, `onCurrentPasswordChange`, `onNewPasswordChange`, `onConfirmPasswordChange`, `onToggleShowPassword`, `onGeneratePassword`, `onUpdatePassword`, `onRequestPasswordReset`, `onSignOut`, `onOpenDeleteModal`, `userEmail`, `hasGoogleIdentity`, `hasPasswordIdentity`, `canUnlinkGoogle`, `googleIdentityEmail`, `isLinkingGoogle`, `isUnlinkingGoogle`, `identitySuccess`, `identityError`, `onLinkGoogle`, `onUnlinkGoogle`, `sessions`, `isLoadingSessions`, `hasLoadedSessions`, `isSessionsRpcUnavailable`, `sessionsError`, `sessionsSuccess`, `revokingSessionId`, `isSigningOutScope`, `isSignOutAllModalOpen`, `onOpenSignOutAllModal`, `onCloseSignOutAllModal`, `onRefreshSessions`, `onRevokeSession`, `onSignOutOtherDevices`, `onSignOutAllDevices` | [`src/components/account/AccountSecuritySection.tsx`](../../src/components/account/AccountSecuritySection.tsx) |
| **`AccountSymposiumSection`** | Account | `AccountSymposiumSectionProps` | `userId` | [`src/components/account/AccountSymposiumSection.tsx`](../../src/components/account/AccountSymposiumSection.tsx) |
| **`AccountTypographySubPanel`** | Account | `AccountTypographySubPanelProps` | `theme`, `fontFamily`, `onFontFamilyChange`, `fontSize`, `onFontSizeChange`, `lineHeight`, `onLineHeightChange`, `brightness`, `onBrightnessChange`, `readingMode`, `onReadingModeChange`, `columnWidth`, `onColumnWidthChange`, `pageTransition`, `onPageTransitionChange`, `spoilerShieldEnabled`, `onSpoilerShieldChange`, `exitBookmarkReminderEnabled`, `onExitBookmarkReminderChange` | [`src/components/account/AccountTypographySubPanel.tsx`](../../src/components/account/AccountTypographySubPanel.tsx) |
| **`AccountWorkspaceSkeleton`** | Account | `AccountWorkspaceSkeletonProps` | `includeChrome`, `testId` | [`src/components/account/AccountWorkspaceSkeleton.tsx`](../../src/components/account/AccountWorkspaceSkeleton.tsx) |
| **`ConnectedAccountPreferencesSection`** | Account | `ConnectedAccountPreferencesSectionProps` | `onThemeChange` | [`src/components/account/ConnectedAccountPreferencesSection.tsx`](../../src/components/account/ConnectedAccountPreferencesSection.tsx) |
| **`ConnectedAccountSecuritySection`** | Account | `ConnectedAccountSecuritySectionProps` | `user`, `isRecoveryMode`, `onClearRecoveryParam`, `activeTab`, `isOffline`, `isPreviewMode`, `onAfterSignOut`, `onGlobalSignOutError`, `onModalOpenChange`, `onRefreshingSessionsChange` | [`src/components/account/ConnectedAccountSecuritySection.tsx`](../../src/components/account/ConnectedAccountSecuritySection.tsx) |
| **`HighlightBioPickerModal`** | Account | `HighlightBioPickerModalProps` | `isOpen`, `onClose`, `currentBio`, `currentBookId`, `onSelectHighlight` | [`src/components/account/HighlightBioPickerModal.tsx`](../../src/components/account/HighlightBioPickerModal.tsx) |
| **`OfflineStorageLimitCard`** | Account | `OfflineStorageLimitCardProps` | `offlineStorageLimitMb`, `onOfflineStorageLimitChange`, `offlineUsageBytes`, `offlineBookCount`, `browserUsageBytes`, `isStoragePersisted`, `onRequestPersistentStorage`, `className` | [`src/components/account/OfflineStorageLimitCard.tsx`](../../src/components/account/OfflineStorageLimitCard.tsx) |
| **`FellowshipInvitationsSubTab`** | Account/symposium | `FellowshipInvitationsSubTabProps` | `userId`, `pendingCircles`, `pendingSymposiums`, `isOffline`, `onAcceptCircleInvite`, `onDeclineCircleInvite`, `onCancelCircleInvite`, `onAcceptSymposiumInvite`, `onDeclineSymposiumInvite`, `onCancelSymposiumInvite` | [`src/components/account/symposium/FellowshipInvitationsSubTab.tsx`](../../src/components/account/symposium/FellowshipInvitationsSubTab.tsx) |
| **`ReaderCircleSubTab`** | Account/symposium | `ReaderCircleSubTabProps` | `acceptedFellows`, `isOffline`, `inviteHandle`, `onInviteHandleChange`, `isInviting`, `inviteError`, `inviteSuccess`, `onInviteSubmit`, `onOpenSymposiumWithFellow`, `onRequestRemoveFellow` | [`src/components/account/symposium/ReaderCircleSubTab.tsx`](../../src/components/account/symposium/ReaderCircleSubTab.tsx) |
| **`SymposiumPactsSubTab`** | Account/symposium | `SymposiumPactsSubTabProps` | `userId`, `activeSymposiums`, `isOffline`, `isBookOffline`, `onOpenNewSymposiumModal`, `onRequestLeaveSymposium` | [`src/components/account/symposium/SymposiumPactsSubTab.tsx`](../../src/components/account/symposium/SymposiumPactsSubTab.tsx) |
| **`AuthModal`** | Auth | _Autonomous_ | None (Self-Contained) | [`src/components/auth/AuthModal.tsx`](../../src/components/auth/AuthModal.tsx) |
| **`AuthPasswordFields`** | Auth | `AuthPasswordFieldsProps` | `titleId`, `authModalView`, `password`, `confirmPassword`, `showPassword`, `copiedPassword`, `strength`, `onPasswordChange`, `onConfirmPasswordChange`, `onToggleShowPassword`, `onGenerateStrongPassword`, `onForgotPassword` | [`src/components/auth/AuthPasswordFields.tsx`](../../src/components/auth/AuthPasswordFields.tsx) |
| **`EmailSentView`** | Auth | `EmailSentViewProps` | `title`, `email`, `messagePrefix`, `subtitle`, `resendSuccess`, `onResend`, `isResending`, `resendCooldown`, `onBackToSignIn`, `backButtonLabel` | [`src/components/auth/EmailSentView.tsx`](../../src/components/auth/EmailSentView.tsx) |
| **`GoogleBrandIcon`** | Auth | `GoogleBrandIconProps` | `className` | [`src/components/auth/GoogleBrandIcon.tsx`](../../src/components/auth/GoogleBrandIcon.tsx) |
| **`TurnstileChallengePanel`** | Auth | `TurnstileChallengePanelProps` | `siteKey`, `panelTestId`, `widgetTestId`, `variant`, `promptText`, `errorMessage`, `widgetActive`, `mountKey`, `widgetRef`, `onToken`, `onError`, `onCancel`, `containerClassName`, `promptCentered`, `theme` | [`src/components/auth/TurnstileChallengePanel.tsx`](../../src/components/auth/TurnstileChallengePanel.tsx) |
| **`TurnstileWidget`** | Auth | `TurnstileWidgetProps` | `active`, `mountKey`, `theme`, `testId`, `className`, `onTokenChange`, `onLoadError` | [`src/components/auth/TurnstileWidget.tsx`](../../src/components/auth/TurnstileWidget.tsx) |
| **`ReadingStatusSelector`** | Bookshelf | `ReadingStatusSelectorProps` | `status`, `onChange`, `bookId`, `bookTitle`, `size`, `showClear`, `className` | [`src/components/bookshelf/ReadingStatusSelector.tsx`](../../src/components/bookshelf/ReadingStatusSelector.tsx) |
| **`CompendiumAcademicCitations`** | Compendium | `CompendiumAcademicCitationsProps` | `book` | [`src/components/compendium/CompendiumAcademicCitations.tsx`](../../src/components/compendium/CompendiumAcademicCitations.tsx) |
| **`CompendiumArchiveObservatory`** | Compendium | `CompendiumArchiveObservatoryProps` | `fullStats`, `isLoadingFullStats`, `authors`, `readingLists`, `categories`, `languages`, `eras`, `onSelectBookId`, `onSelectAuthor` | [`src/components/compendium/CompendiumArchiveObservatory.tsx`](../../src/components/compendium/CompendiumArchiveObservatory.tsx) |
| **`CompendiumArchivePanels`** | Compendium | `CompendiumPaginationFooterProps` | `totalItems`, `browseMode`, `currentPage`, `pageSize`, `visibleCount`, `onPageChange`, `onPageSizeChange`, `onBrowseModeChange`, `onShowMore` | [`src/components/compendium/CompendiumArchivePanels.tsx`](../../src/components/compendium/CompendiumArchivePanels.tsx) |
| **`CompendiumAuthorBibliographyView`** | Compendium | `CompendiumAuthorBibliographyViewProps` | `selectedAuthorParam`, `selectedAuthorDisplayName`, `selectedAuthorTaxonomy`, `allAuthors`, `allCollections`, `contemporaries`, `country`, `isNetworkOffline`, `bibSort`, `onBibSortChange`, `bibliography`, `isLoadingAuthorBooks`, `isPlaceholderAuthorBooks`, `isAuthorBooksError`, `onOpenAuthor`, `onOpenCollection`, `onOpenBookDossier`, `onOpenBookById` | [`src/components/compendium/CompendiumAuthorBibliographyView.tsx`](../../src/components/compendium/CompendiumAuthorBibliographyView.tsx) |
| **`CompendiumAuthorStats`** | Compendium | `CompendiumAuthorStatsProps` | `authorDisplayName`, `country`, `worksByAuthor`, `relatedWorksCount`, `authorTaxonomy`, `allAuthors`, `allCollections`, `contemporaries`, `fullStats`, `isLoadingFullStats`, `onSelectBook`, `onSelectBookId`, `onSelectAuthor`, `onSelectCollection` | [`src/components/compendium/CompendiumAuthorStats.tsx`](../../src/components/compendium/CompendiumAuthorStats.tsx) |
| **`CompendiumBookDossier`** | Compendium | `CompendiumBookDossierProps` | `bookId`, `initialBook`, `backLabel`, `onClose`, `onSelectBook`, `onSelectAuthor` | [`src/components/compendium/CompendiumBookDossier.tsx`](../../src/components/compendium/CompendiumBookDossier.tsx) |
| **`CompendiumBottomDock`** | Compendium | `CompendiumBottomDockProps` | `isVisible`, `isDossierOpen`, `isAuthorView`, `isCollectionView`, `activeTab`, `query`, `onQueryChange`, `onBackToDirectory`, `isFiltersOpen`, `onOpenFilters`, `activeFilterCount`, `showFiltersButton`, `showQuickSortButton`, `quickSortLabel`, `onQuickSortToggle`, `threshold`, `idleTimeoutMs` | [`src/components/compendium/CompendiumBottomDock.tsx`](../../src/components/compendium/CompendiumBottomDock.tsx) |
| **`CompendiumChartPrimitives`** | Compendium | `StatsKpiCardProps` | `label`, `value`, `caption` | [`src/components/compendium/CompendiumChartPrimitives.tsx`](../../src/components/compendium/CompendiumChartPrimitives.tsx) |
| **`CompendiumClient`** | Compendium | `CompendiumClientProps` | `initialTaxonomies` | [`src/components/compendium/CompendiumClient.tsx`](../../src/components/compendium/CompendiumClient.tsx) |
| **`CompendiumCollectionStats`** | Compendium | `CompendiumCollectionStatsProps` | `collectionDisplayName`, `country`, `books`, `collectionTaxonomy`, `siblingCollections`, `allAuthors`, `fullStats`, `isLoadingFullStats`, `onSelectBook`, `onSelectBookId`, `onSelectAuthor` | [`src/components/compendium/CompendiumCollectionStats.tsx`](../../src/components/compendium/CompendiumCollectionStats.tsx) |
| **`CompendiumCollectionView`** | Compendium | `CompendiumCollectionViewProps` | `selectedCollectionParam`, `selectedCollectionTaxonomy`, `siblingCollections`, `allAuthors`, `country`, `isNetworkOffline`, `collectionSort`, `onCollectionSortChange`, `books`, `isLoadingBooks`, `isPlaceholderBooks`, `isBooksError`, `onOpenCollection`, `onOpenAuthor`, `onOpenBookDossier`, `onOpenBookById` | [`src/components/compendium/CompendiumCollectionView.tsx`](../../src/components/compendium/CompendiumCollectionView.tsx) |
| **`CompendiumDirectoryFilterBar`** | Compendium | `CompendiumDirectoryFilterBarProps` | `activeTab`, `query`, `minBooksInput`, `selectedEraId`, `selectedLetter`, `authorSort`, `taxonomySort`, `activeFilterCount`, `activeTabCounts`, `onCommitFilters`, `onClearQuery`, `onClearMinBooks`, `onResetFilters`, `onSelectLetter` | [`src/components/compendium/CompendiumDirectoryFilterBar.tsx`](../../src/components/compendium/CompendiumDirectoryFilterBar.tsx) |
| **`CompendiumDossierActionRail`** | Compendium | `CompendiumDossierActionRailProps` | `book`, `country`, `isRestricted`, `isOffline`, `isDownloadingOffline`, `isUnavailableOffline`, `activeCoverUrl`, `imageError`, `onImageLoad`, `onImageError`, `isFavorite`, `isSaved`, `onToggleFavorite`, `onToggleSave`, `onToggleOffline`, `onOpenFormats`, `onOpenShare` | [`src/components/compendium/CompendiumDossierActionRail.tsx`](../../src/components/compendium/CompendiumDossierActionRail.tsx) |
| **`CompendiumFilterDrawer`** | Compendium | `CompendiumFilterDrawerProps` | `isOpen`, `onClose`, `isAuthorView`, `isCollectionView`, `activeTab`, `selectedEraId`, `selectedLetter`, `minBooksInput`, `authorSort`, `taxonomySort`, `bibSort`, `selectedTimelineBucketId`, `timelineBuckets`, `browseMode`, `pageSize`, `onApply`, `onResetAll` | [`src/components/compendium/CompendiumFilterDrawer.tsx`](../../src/components/compendium/CompendiumFilterDrawer.tsx) |
| **`CompendiumPublicDomainPassport`** | Compendium | `CompendiumPublicDomainPassportProps` | `book`, `country`, `isRestricted`, `restrictionReason` | [`src/components/compendium/CompendiumPublicDomainPassport.tsx`](../../src/components/compendium/CompendiumPublicDomainPassport.tsx) |
| **`PublicShellClient`** | Layout | _Autonomous_ | None (Self-Contained) | [`src/components/layout/PublicShellClient.tsx`](../../src/components/layout/PublicShellClient.tsx) |
| **`ContentCrossfade`** | Motion | `ContentCrossfadeProps` | `transitionKey`, `children`, `variant`, `className`, `style`, `dataTestId` | [`src/components/motion/ContentCrossfade.tsx`](../../src/components/motion/ContentCrossfade.tsx) |
| **`motion-config`** | Motion | _Autonomous_ | None (Self-Contained) | [`src/components/motion/motion-config.ts`](../../src/components/motion/motion-config.ts) |
| **`MotionReveal`** | Motion | `MotionRevealProps` | `children`, `delay`, `className`, `staggerChild`, `disabled` | [`src/components/motion/MotionReveal.tsx`](../../src/components/motion/MotionReveal.tsx) |
| **`StaggerGroup`** | Motion | `StaggerGroupProps` | `children`, `className`, `disabled`, `compact` | [`src/components/motion/StaggerGroup.tsx`](../../src/components/motion/StaggerGroup.tsx) |
| **`AdvancedFilterDrawer`** | Presentation | `AdvancedFilterDrawerProps` | `isOpen`, `onClose`, `selectedEra`, `onEraChange`, `selectedSort`, `onSortChange`, `selectedTopic`, `onTopicChange`, `selectedBookshelf`, `onBookshelfChange`, `selectedLanguage`, `onLanguageChange`, `selectedFormat`, `onFormatChange`, `onApplyFilters`, `onResetAll`, `activeFilterCount` | [`src/components/presentation/AdvancedFilterDrawer.tsx`](../../src/components/presentation/AdvancedFilterDrawer.tsx) |
| **`AppShellChromeProvider`** | Presentation | `AppShellChromeProviderProps` | `children` | [`src/components/presentation/AppShellChromeProvider.tsx`](../../src/components/presentation/AppShellChromeProvider.tsx) |
| **`BookCard`** | Presentation | `BookCardProps` | `book`, `isOffline`, `hideOfflineBadge`, `onDownloadClick`, `onRemoveOfflineClick`, `onPreviewClick`, `isPreviewActive`, `activeView`, `onTopicClick` | [`src/components/presentation/BookCard.tsx`](../../src/components/presentation/BookCard.tsx) |
| **`BookCardTopicPills`** | Presentation | `BookCardTopicPillsProps` | `bookId`, `bookTitle`, `subjects`, `bookshelves`, `onTopicClick` | [`src/components/presentation/BookCardTopicPills.tsx`](../../src/components/presentation/BookCardTopicPills.tsx) |
| **`BookGrid`** | Presentation | `BookGridProps` | `books`, `isLoading`, `isError`, `onRetry`, `page`, `onPageChange`, `onPrefetchNextPage`, `hasNextPage`, `onDownloadClick`, `onRemoveOfflineClick`, `onPreviewClick`, `activePreviewBookId`, `emptyTitle`, `emptyDescription`, `viewMode`, `onViewModeChange`, `initialViewMode`, `showViewToggle`, `onBrowseCatalog`, `searchQuery`, `onClearSearch`, `activeView`, `showShelfControls`, `isViewingFavorites`, `onTopicClick`, `pageSize` | [`src/components/presentation/BookGrid.tsx`](../../src/components/presentation/BookGrid.tsx) |
| **`BookIdCopyChip`** | Presentation | `BookIdCopyChipProps` | `bookId` | [`src/components/presentation/BookIdCopyChip.tsx`](../../src/components/presentation/BookIdCopyChip.tsx) |
| **`BookmarkCard`** | Presentation | `BookmarkCardProps` | `volume`, `isOffline`, `isDownloadingOffline`, `isActive`, `onActivate`, `onDeactivate`, `onToggleOffline`, `onSelectFormats`, `onResume`, `onStatusChange`, `onClear` | [`src/components/presentation/BookmarkCard.tsx`](../../src/components/presentation/BookmarkCard.tsx) |
| **`BookmarksView`** | Presentation | `BookmarksViewProps` | `onBrowseCatalog` | [`src/components/presentation/BookmarksView.tsx`](../../src/components/presentation/BookmarksView.tsx) |
| **`BookPreviewModal`** | Presentation | `BookPreviewModalProps` | `book`, `originRect`, `isOpen`, `activeView`, `isOffline`, `onWillClose`, `onClose`, `onReadBook` | [`src/components/presentation/BookPreviewModal.tsx`](../../src/components/presentation/BookPreviewModal.tsx) |
| **`BookshelfRack`** | Presentation | `BookshelfRackProps` | `books`, `onBookClick`, `onDownloadClick`, `onBrowseCatalog`, `searchQuery`, `onClearSearch`, `showShelfControls`, `isViewingFavorites`, `emptyTitle`, `emptyDescription` | [`src/components/presentation/BookshelfRack.tsx`](../../src/components/presentation/BookshelfRack.tsx) |
| **`BookStatusBadge`** | Presentation | `BookStatusBadgeProps` | `status`, `variant`, `country`, `label`, `title`, `ariaLabel`, `iconStyle`, `tone`, `size`, `iconClassName`, `testId`, `className` | [`src/components/presentation/BookStatusBadge.tsx`](../../src/components/presentation/BookStatusBadge.tsx) |
| **`CatalogMobileBottomDock`** | Presentation | `CatalogMobileBottomDockProps` | `isMobileDockVisible`, `mobileDockThreshold`, `mobileDockIdleTimeoutMs`, `isSearchOpen`, `onSearchToggle`, `searchQuery`, `isFiltersOpen`, `onOpenFilters`, `activeFilterCount`, `viewMode`, `onViewModeChange`, `currentSort`, `onSortToggle` | [`src/components/presentation/CatalogMobileBottomDock.tsx`](../../src/components/presentation/CatalogMobileBottomDock.tsx) |
| **`CatalogOfflineView`** | Presentation | `CatalogOfflineViewProps` | `onNavigateView`, `onOpenFavorites`, `savedCount`, `favoriteCount`, `bookmarksCount`, `annotationsCount` | [`src/components/presentation/CatalogOfflineView.tsx`](../../src/components/presentation/CatalogOfflineView.tsx) |
| **`CatalogTelemetryBadge`** | Presentation | `CatalogTelemetryBadgeProps` | `page`, `activeFetching`, `latencyMs`, `catalogSource`, `isError` | [`src/components/presentation/CatalogTelemetryBadge.tsx`](../../src/components/presentation/CatalogTelemetryBadge.tsx) |
| **`CollectionBottomDock`** | Presentation | `CollectionBottomDockProps` | `isVisible`, `threshold`, `idleTimeoutMs`, `searchQuery`, `isSearchOpen`, `onSearchToggle`, `activeFilterCount`, `isFiltersOpen`, `onOpenFilters`, `modeType`, `viewMode`, `onViewModeToggle`, `sortDirection`, `onDirectionToggle`, `isDirectionDisabled`, `layoutMode`, `onLayoutModeToggle`, `onScrollToTop`, `className` | [`src/components/presentation/CollectionBottomDock.tsx`](../../src/components/presentation/CollectionBottomDock.tsx) |
| **`CollectionClearConfirmModal`** | Presentation | `CollectionClearConfirmModalProps` | `isOpen`, `onClose`, `title`, `heading`, `description`, `confirmLabel`, `onConfirm` | [`src/components/presentation/CollectionClearConfirmModal.tsx`](../../src/components/presentation/CollectionClearConfirmModal.tsx) |
| **`CollectionEmptyState`** | Presentation | `CollectionEmptyStateProps` | `icon`, `iconContainerClassName`, `title`, `headingAs`, `description`, `onExploreCatalog`, `showExploreCatalog`, `actions`, `glowTone`, `className` | [`src/components/presentation/CollectionEmptyState.tsx`](../../src/components/presentation/CollectionEmptyState.tsx) |
| **`CollectionFilterDrawer`** | Presentation | `CollectionFilterDrawerProps` | `isOpen`, `onClose`, `title`, `subtitle`, `activeFilterCount`, `onResetAll`, `onApply`, `shelfOptions`, `selectedShelfId`, `onSelectShelf`, `shelfSectionTitle`, `categoryOptions`, `selectedCategory`, `onSelectCategory`, `categorySectionTitle`, `viewMode`, `onViewModeChange`, `sortOptions`, `selectedSort`, `onSortChange`, `sortSectionTitle`, `sortDirection`, `onDirectionToggle`, `onDirectionChange`, `isDirectionDisabled` | [`src/components/presentation/CollectionFilterDrawer.tsx`](../../src/components/presentation/CollectionFilterDrawer.tsx) |
| **`CollectionFloatingSearch`** | Presentation | `CollectionFloatingSearchProps` | `isOpen`, `onClose`, `searchQuery`, `onSearchChange`, `searchPlaceholder`, `searchTypewriter`, `searchAriaLabel`, `clearAriaLabel`, `submitOnEnter`, `onSubmit`, `contentAnchorId`, `autoCloseOnSubmit` | [`src/components/presentation/CollectionFloatingSearch.tsx`](../../src/components/presentation/CollectionFloatingSearch.tsx) |
| **`CollectionSortDropdown`** | Presentation | `CollectionSortDropdownProps` | `value`, `onChange`, `options`, `ariaLabel`, `className`, `icon`, `hideLeadingIcon`, `sortDirection`, `onDirectionToggle`, `isDirectionDisabled`, `directionAriaLabel`, `dataTestId`, `selectTestId`, `compactOnMobile` | [`src/components/presentation/CollectionSortDropdown.tsx`](../../src/components/presentation/CollectionSortDropdown.tsx) |
| **`CollectionToolbar`** | Presentation | `CollectionToolbarProps` | `searchQuery`, `onSearchChange`, `searchPlaceholder`, `searchTypewriter`, `searchAriaLabel`, `clearAriaLabel`, `searchTestId`, `totalCount`, `filteredCount`, `filterValue`, `onFilterChange`, `filterOptions`, `filterAriaLabel`, `filterIcon`, `sortValue`, `onSortChange`, `sortOptions`, `sortAriaLabel`, `sortDirection`, `onDirectionToggle`, `isDirectionDisabled`, `directionAriaLabel`, `currentPage`, `totalPages`, `onPageChange`, `paginationAriaLabel`, `itemCountLabel`, `extraControls`, `singleRowOnMobile`, `hiddenOnMobile`, `className` | [`src/components/presentation/CollectionToolbar.tsx`](../../src/components/presentation/CollectionToolbar.tsx) |
| **`CollectionTopPagination`** | Presentation | `CollectionTopPaginationProps` | `currentPage`, `totalPages`, `onPageChange`, `className`, `ariaLabel` | [`src/components/presentation/CollectionTopPagination.tsx`](../../src/components/presentation/CollectionTopPagination.tsx) |
| **`ContentAdvisoryBanner`** | Presentation | `ContentAdvisoryBannerProps` | `matchedSubject`, `message`, `title`, `compact`, `testId`, `className` | [`src/components/presentation/ContentAdvisoryBanner.tsx`](../../src/components/presentation/ContentAdvisoryBanner.tsx) |
| **`CopyrightNoticeBanner`** | Presentation | `CopyrightNoticeBannerProps` | `country`, `ruleDescription`, `reason`, `publicDomainYear`, `title`, `subtext`, `compact`, `variant`, `descriptionClassName`, `testId`, `className` | [`src/components/presentation/CopyrightNoticeBanner.tsx`](../../src/components/presentation/CopyrightNoticeBanner.tsx) |
| **`DiscoveryDirectoryShell`** | Presentation | `DiscoveryDirectoryShellProps` | `currentRoute`, `brandLogoIdPrefix`, `eyebrow`, `title`, `description`, `collectionJsonLd`, `breadcrumbJsonLd`, `breadcrumbScriptId`, `mainSpacingClass`, `heroSpacingClass`, `children` | [`src/components/presentation/DiscoveryDirectoryShell.tsx`](../../src/components/presentation/DiscoveryDirectoryShell.tsx) |
| **`DiscoveryHubView`** | Presentation | `DiscoveryHubViewProps` | `hubType`, `eyebrow`, `title`, `description`, `books`, `filterCatalogHref`, `filterCatalogLabel`, `siblingLinks`, `directoryHref`, `directoryLabel`, `hideDirectoryBreadcrumb`, `pagination`, `verifiedAuthors` | [`src/components/presentation/DiscoveryHubView.tsx`](../../src/components/presentation/DiscoveryHubView.tsx) |
| **`DownloadDrawer`** | Presentation | `DownloadDrawerProps` | `book`, `isOpen`, `onClose` | [`src/components/presentation/DownloadDrawer.tsx`](../../src/components/presentation/DownloadDrawer.tsx) |
| **`EditorialQuoteSection`** | Presentation | `EditorialQuoteSectionProps` | `heroBookId`, `className` | [`src/components/presentation/EditorialQuoteSection.tsx`](../../src/components/presentation/EditorialQuoteSection.tsx) |
| **`Footer`** | Presentation | _Autonomous_ | None (Self-Contained) | [`src/components/presentation/Footer.tsx`](../../src/components/presentation/Footer.tsx) |
| **`HeroFeaturedBook2DCard`** | Presentation | `HeroFeaturedBook2DCardProps` | `featuredBook`, `onReadFeaturedBook`, `coverQuote`, `coverLineClampClass`, `quoteRevealClass`, `isTurningLeaf`, `canShuffle`, `onShuffle` | [`src/components/presentation/HeroFeaturedBook2DCard.tsx`](../../src/components/presentation/HeroFeaturedBook2DCard.tsx) |
| **`HeroFeaturedBook3D`** | Presentation | `HeroFeaturedBook3DProps` | `featuredBook`, `onReadFeaturedBook`, `isQuoteDataReady` | [`src/components/presentation/HeroFeaturedBook3D.tsx`](../../src/components/presentation/HeroFeaturedBook3D.tsx) |
| **`HeroSearch`** | Presentation | `HeroSearchProps` | `search`, `onSearchChange`, `onSearch`, `selectedTopic`, `onTopicChange`, `onTopicSelect`, `selectedLanguage`, `onLanguageChange`, `onReadFeaturedBook`, `featuredBook`, `books` | [`src/components/presentation/HeroSearch.tsx`](../../src/components/presentation/HeroSearch.tsx) |
| **`HomeClient`** | Presentation | `HomeClientProps` | `initialCatalogData` | [`src/components/presentation/HomeClient.tsx`](../../src/components/presentation/HomeClient.tsx) |
| **`HomeOverlays`** | Presentation | `HomeOverlaysProps` | `activeView`, `selectedPreviewBook`, `previewOriginRect`, `isPreviewOffline`, `isPreviewDownloading`, `onTogglePreviewOffline`, `onWillClosePreview`, `onClosePreview`, `onReadPreviewBook`, `onDownloadFromMobileSheet`, `selectedDownloadBook`, `onCloseDownloadDrawer`, `isFilterDrawerOpen`, `onCloseFilterDrawer`, `era`, `onEraChange`, `sort`, `onSortChange`, `topic`, `onTopicChange`, `bookshelf`, `onBookshelfChange`, `language`, `onLanguageChange`, `format`, `onFormatChange`, `onApplyFilters`, `onResetAllFilters`, `catalogFilterCount`, `isCatalogSearchOpen`, `onCloseCatalogSearch`, `catalogSearchQuery`, `onCatalogSearchChange`, `onSubmitCatalogSearch`, `isCollectionViewActive`, `collectionSearchQuery`, `onCollectionSearchChange`, `isCollectionSearchOpen`, `onToggleCollectionSearch`, `onCloseCollectionSearch`, `isCollectionFilterDrawerOpen`, `onToggleCollectionFilterDrawer`, `onCloseCollectionFilterDrawer`, `collectionViewConfig`, `totalCollectionCount`, `collectionDrawerProps`, `collectionBottomDockProps`, `confirmClearType`, `clearModalCopy`, `onCloseClearModal`, `onConfirmClearCollection`, `bookToRemoveOffline`, `onCloseRemoveOfflineModal`, `onConfirmRemoveOfflineBook` | [`src/components/presentation/HomeOverlays.tsx`](../../src/components/presentation/HomeOverlays.tsx) |
| **`LanguageSelector`** | Presentation | `LanguageSelectorProps` | `value`, `onChange`, `variant`, `id`, `dataTestId`, `className`, `showIcon` | [`src/components/presentation/LanguageSelector.tsx`](../../src/components/presentation/LanguageSelector.tsx) |
| **`LiteraryQuotes`** | Presentation | _Autonomous_ | None (Self-Contained) | [`src/components/presentation/LiteraryQuotes.tsx`](../../src/components/presentation/LiteraryQuotes.tsx) |
| **`Navbar`** | Presentation | `NavbarProps` | `activeView`, `onViewChange`, `onBrandReset`, `onCompendiumClick`, `onAccountNavigate`, `onPrefetchCompendium`, `signInHref`, `isVisible`, `hasShadow`, `initialIsAuthenticated` | [`src/components/presentation/Navbar.tsx`](../../src/components/presentation/Navbar.tsx) |
| **`NotablePassagesSpread`** | Presentation | `NotablePassagesSpreadProps` | `passage`, `title`, `hasContentAdvisory`, `cardHeight`, `isRestricted`, `isUnavailableOffline`, `contentFormat`, `country`, `isLoading`, `evaluation`, `headerAction` | [`src/components/presentation/NotablePassagesSpread.tsx`](../../src/components/presentation/NotablePassagesSpread.tsx) |
| **`NotebookQuoteCard`** | Presentation | `NotebookQuoteCardProps` | `annotation`, `pairedFellowAnnotation`, `matchingOwnAnnotation`, `bookTitle`, `bookAuthor`, `bookAuthors`, `isNetworkOffline`, `isRestricted`, `isUnavailableOffline`, `jurisdictionCountry`, `isActive`, `onActivate`, `isEditing`, `onStartEdit`, `onCancelEdit`, `onSaveNote`, `onUpdateColor`, `onRequestDeleteReflection`, `onRequestDeleteAnnotation`, `onJumpToReader`, `onSaveFellowAsOwn` | [`src/components/presentation/NotebookQuoteCard.tsx`](../../src/components/presentation/NotebookQuoteCard.tsx) |
| **`NotebookView`** | Presentation | `NotebookViewProps` | `onBrowseCatalog` | [`src/components/presentation/NotebookView.tsx`](../../src/components/presentation/NotebookView.tsx) |
| **`OfflineUnavailableNotice`** | Presentation | `OfflineUnavailableNoticeProps` | `variant`, `label`, `message`, `title`, `ariaLabel`, `descriptionClassName`, `iconClassName`, `testId`, `className` | [`src/components/presentation/OfflineUnavailableNotice.tsx`](../../src/components/presentation/OfflineUnavailableNotice.tsx) |
| **`OpenBookLeftPageSpread`** | Presentation | `OpenBookLeftPageSpreadProps` | `bookId`, `title`, `authorDisplay`, `authors`, `authorPrefix`, `authorSuffix`, `isOffline`, `onNavigate`, `passage`, `rightHeaderLabel`, `primarySubject`, `fullPrimarySubject`, `subjectMaxWidthClass`, `cardHeight`, `hasCommentary`, `isRestricted`, `isUnavailableOffline`, `country`, `contentAdvisory`, `restrictedBadgeTestId`, `offlineBadgeTestId`, `advisoryTestId`, `enableCopyMeta`, `copyMetaTestId`, `copyTooltipAuthor`, `bodyTestId`, `quotesContainerTestId`, `secondaryQuoteTestId`, `tertiaryQuoteTestId`, `quoteRevealClass`, `scrollableBody` | [`src/components/presentation/OpenBookLeftPageSpread.tsx`](../../src/components/presentation/OpenBookLeftPageSpread.tsx) |
| **`StickyCatalogToolbar`** | Presentation | `StickyCatalogToolbarProps` | `page`, `onPageChange`, `hasNextPage`, `viewMode`, `onViewModeChange`, `onOpenFilters`, `isFiltersOpen`, `activeFilterCount`, `activeFilterChips`, `onClearAllFilters`, `isFetching`, `onPrefetchNext`, `latencyMs`, `catalogSource`, `isError`, `pageSize`, `onPageSizeChange`, `isHeaderVisible`, `isVisible`, `isDocked`, `isMobileDockVisible`, `mobileDockThreshold`, `mobileDockIdleTimeoutMs`, `currentSort`, `onSortToggle`, `isSearchOpen`, `onSearchToggle`, `searchQuery` | [`src/components/presentation/StickyCatalogToolbar.tsx`](../../src/components/presentation/StickyCatalogToolbar.tsx) |
| **`BookshelfHeaderBar`** | Presentation (Bookshelf) | `BookshelfHeaderBarProps` | `user`, `cloudBookshelves`, `cloudBookshelfItems`, `activeBookshelfId`, `favoritesShelfId`, `favoritesCount`, `isViewingFavorites`, `downloadedShelfId`, `downloadedCount`, `totalBooksCount`, `booksCount`, `activeShelf`, `isViewingDownloaded`, `effectiveShelfBooksCount`, `hasOnlyRestrictedBooks`, `country`, `onSelectShelf`, `onOpenCreateShelf`, `onStartEditShelf`, `onStartDeleteShelf` | [`src/components/presentation/bookshelf/BookshelfHeaderBar.tsx`](../../src/components/presentation/bookshelf/BookshelfHeaderBar.tsx) |
| **`BookshelfManageModals`** | Presentation (Bookshelf) | `BookshelfManageModalsProps` | `isCreatingShelf`, `newShelfName`, `newShelfIsPublic`, `onNewShelfNameChange`, `onNewShelfIsPublicChange`, `onCloseCreateShelf`, `onCreateShelf`, `editingShelfId`, `editingShelfName`, `editingShelfIsPublic`, `onEditingShelfNameChange`, `onEditingShelfIsPublicChange`, `onCloseRenameShelf`, `onRenameShelf`, `deletingShelfId`, `onCloseDeleteShelf`, `onDeleteShelf`, `isClearingOfflineShelf`, `onCloseClearOfflineShelf`, `onConfirmClearOfflineShelf`, `isSubmitting` | [`src/components/presentation/bookshelf/BookshelfManageModals.tsx`](../../src/components/presentation/bookshelf/BookshelfManageModals.tsx) |
| **`BookshelfMobileModal`** | Presentation (Bookshelf) | `BookshelfMobileModalProps` | `selectedMobileBook`, `isClosingMobileSheet`, `onClose`, `readingProgress`, `isSaved`, `isFavorite`, `isOffline`, `isDownloadingOffline`, `onToggleSave`, `onToggleFavorite`, `onToggleOffline`, `onBookClick`, `onDownloadClick`, `onInviteSymposiumClick`, `cloudBookshelves`, `cloudBookshelfItems`, `defaultShelfId`, `currentActiveShelfId`, `userId`, `onMoveBookToShelf`, `activeView`, `className` | [`src/components/presentation/bookshelf/BookshelfMobileModal.tsx`](../../src/components/presentation/bookshelf/BookshelfMobileModal.tsx) |
| **`BookshelfShelfControls`** | Presentation (Bookshelf) | `BookshelfShelfControlsProps` | `books`, `totalBooksCount`, `favoritesCount`, `downloadedCount`, `onModalOpenChange` | [`src/components/presentation/bookshelf/BookshelfShelfControls.tsx`](../../src/components/presentation/bookshelf/BookshelfShelfControls.tsx) |
| **`BookshelfSpine`** | Presentation (Bookshelf) | `BookshelfSpineProps` | `book`, `bookIndex`, `readingProgress`, `isSaved`, `isFavorite`, `isOffline`, `isDownloadingOffline`, `onToggleSave`, `onToggleFavorite`, `onToggleOffline`, `onSpineClick`, `onBookClick`, `onDownloadClick`, `onInviteSymposiumClick`, `cloudBookshelves`, `cloudBookshelfItems`, `defaultShelfId`, `currentActiveShelfId`, `userId`, `onMoveBookToShelf`, `isActive`, `rowLength`, `spec`, `hasTallerLeftNeighbor`, `isTallerThanRightNeighbor`, `isTallerThanLeftNeighbor`, `leanDirection`, `leanDegrees`, `leanGapPx`, `microTiltDeg`, `toneVarianceFilter` | [`src/components/presentation/bookshelf/BookshelfSpine.tsx`](../../src/components/presentation/bookshelf/BookshelfSpine.tsx) |
| **`BookshelfSpineHoverCard`** | Presentation (Bookshelf) | `BookshelfSpineHoverCardProps` | `book`, `fallbackAuthorName`, `horizontalPositionClass`, `formatBadgeLabel`, `progressPercent`, `rating`, `readingStatus`, `country`, `isRestricted`, `evaluationReason`, `ruleDescription`, `isOffline`, `isDownloadingOffline`, `isUnavailableOffline`, `isNetworkOffline`, `isSaved`, `isFavorite`, `hasSymposium`, `hasActiveSymposium`, `hasPendingSymposium`, `symCompanionLabel`, `hasPreviewActivated`, `cloudBookshelves`, `cloudBookshelfItems`, `defaultShelfId`, `currentActiveShelfId`, `userId`, `onSetBookRating`, `onBookClick`, `onDownloadClick`, `onInviteSymposiumClick`, `onToggleOffline`, `onToggleSave`, `onToggleFavorite`, `onRequestRemoval`, `onMoveBookToShelf` | [`src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx`](../../src/components/presentation/bookshelf/BookshelfSpineHoverCard.tsx) |
| **`ShelfBookCoverPreview`** | Presentation (Bookshelf) | `ShelfBookCoverPreviewProps` | `book`, `isOffline`, `isRestricted`, `isUnavailableOffline`, `country`, `size`, `onAuraResolved`, `className` | [`src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx`](../../src/components/presentation/bookshelf/ShelfBookCoverPreview.tsx) |
| **`NotebookFilterStrip`** | Presentation/notebook | `NotebookFilterStripProps` | `selectedColor`, `onSelectColor`, `marginaliaSourceFilter`, `onSelectSourceFilter`, `ownCount`, `fellowCount`, `pairedAllCount`, `sourceFilteredItems` | [`src/components/presentation/notebook/NotebookFilterStrip.tsx`](../../src/components/presentation/notebook/NotebookFilterStrip.tsx) |
| **`NotebookVolumeGroup`** | Presentation/notebook | `NotebookVolumeGroupProps` | `group`, `isUnavailableOffline`, `isNetworkOffline`, `onOpenVolume`, `renderQuoteCard` | [`src/components/presentation/notebook/NotebookVolumeGroup.tsx`](../../src/components/presentation/notebook/NotebookVolumeGroup.tsx) |
| **`QuickColorSwatchPopover`** | Presentation/notebook | `QuickColorSwatchPopoverProps` | `annotationId`, `activeColor`, `savedColor`, `isEditing`, `onSelectColor` | [`src/components/presentation/notebook/QuickColorSwatchPopover.tsx`](../../src/components/presentation/notebook/QuickColorSwatchPopover.tsx) |
| **`PinnedAccoladesShelf`** | Profile | `PinnedAccoladesShelfProps` | `pinnedItems` | [`src/components/profile/PinnedAccoladesShelf.tsx`](../../src/components/profile/PinnedAccoladesShelf.tsx) |
| **`PrivateProfileNotice`** | Profile | `PrivateProfileNoticeProps` | `username` | [`src/components/profile/PrivateProfileNotice.tsx`](../../src/components/profile/PrivateProfileNotice.tsx) |
| **`ProfileShareModal`** | Profile | `ProfileShareModalProps` | `isOpen`, `onClose`, `username`, `displayName`, `initials`, `memberSince`, `bio`, `bioBookTitle`, `bioBookAuthor`, `statsPills` | [`src/components/profile/ProfileShareModal.tsx`](../../src/components/profile/ProfileShareModal.tsx) |
| **`PublicProfileBookshelvesSection`** | Profile | `PublicProfileBookshelvesSectionProps` | `bookshelves`, `isOffline`, `isBookOffline`, `renderBookSymposiumControl` | [`src/components/profile/PublicProfileBookshelvesSection.tsx`](../../src/components/profile/PublicProfileBookshelvesSection.tsx) |
| **`PublicProfileHeaderCard`** | Profile | `PublicProfileHeaderCardProps` | `profile`, `displayName`, `handle`, `initials`, `memberSince`, `isOffline`, `isBookOffline`, `isOtherAuthenticatedScholar`, `existingCircle`, `isIncomingPendingCircle`, `isOutgoingPendingCircle`, `isSubmittingCircleAction`, `circleActionError`, `onOpenSymposiumForBook`, `onAcceptCircle`, `onInviteCircle`, `onRequestConfirmAction`, `onShare`, `renderBookSymposiumControl` | [`src/components/profile/PublicProfileHeaderCard.tsx`](../../src/components/profile/PublicProfileHeaderCard.tsx) |
| **`PublicProfileSymposiumsSection`** | Profile | `PublicProfileSymposiumsSectionProps` | `profileId`, `viewerUserId`, `sharedSymposiums`, `isOffline`, `isBookOffline`, `onAcceptSymposium`, `onRequestConfirmAction` | [`src/components/profile/PublicProfileSymposiumsSection.tsx`](../../src/components/profile/PublicProfileSymposiumsSection.tsx) |
| **`PublicProfileTelemetrySection`** | Profile | `PublicProfileTelemetrySectionProps` | `showStreak`, `showChallenge`, `habits` | [`src/components/profile/PublicProfileTelemetrySection.tsx`](../../src/components/profile/PublicProfileTelemetrySection.tsx) |
| **`PublicProfileView`** | Profile | `PublicProfileViewProps` | `profile`, `pinnedAccolades`, `habits`, `bookshelves` | [`src/components/profile/PublicProfileView.tsx`](../../src/components/profile/PublicProfileView.tsx) |
| **`ScholarIdentityLink`** | Profile | `ScholarIdentityLinkProps` | `username`, `isPublic`, `children`, `openInNewTab`, `className`, `linkClassName`, `title`, `testId`, `onClick` | [`src/components/profile/ScholarIdentityLink.tsx`](../../src/components/profile/ScholarIdentityLink.tsx) |
| **`ServiceWorkerRegister`** | Pwa | _Autonomous_ | None (Self-Contained) | [`src/components/pwa/ServiceWorkerRegister.tsx`](../../src/components/pwa/ServiceWorkerRegister.tsx) |
| **`BookReaderClient`** | Reader | `BookReaderClientProps` | `initialBook`, `primaryGenreHub`, `primaryAuthorHub`, `collectionLinks`, `ssrTranslations`, `relatedBooks` | [`src/components/reader/BookReaderClient.tsx`](../../src/components/reader/BookReaderClient.tsx) |
| **`DeleteAnnotationModal`** | Reader | `DeleteAnnotationModalProps` | `isOpen`, `onClose`, `onConfirm`, `annotation`, `title`, `headline`, `description`, `confirmLabel`, `confirmTestId`, `theme`, `backdropClassName` | [`src/components/reader/DeleteAnnotationModal.tsx`](../../src/components/reader/DeleteAnnotationModal.tsx) |
| **`EpubContentRenderer`** | Reader | `EpubContentRendererProps` | `nodes`, `annotations`, `highlightedSentence`, `highlightedSentenceOffsetRatio`, `theme`, `onSelectAnnotation`, `priorityAnnotationId`, `onImageLoad`, `currentDocPath`, `onNavigateFragment` | [`src/components/reader/EpubContentRenderer.tsx`](../../src/components/reader/EpubContentRenderer.tsx) |
| **`GutenbergInfoModal`** | Reader | `GutenbergInfoModalProps` | `isOpen`, `onClose`, `bookId`, `title`, `author`, `theme`, `subjects`, `bookshelves` | [`src/components/reader/GutenbergInfoModal.tsx`](../../src/components/reader/GutenbergInfoModal.tsx) |
| **`QuoteDeletePreview`** | Reader | `QuoteDeletePreviewProps` | `selectedText`, `note`, `className`, `borderClassName` | [`src/components/reader/QuoteDeletePreview.tsx`](../../src/components/reader/QuoteDeletePreview.tsx) |
| **`ReaderAnnotatedProse`** | Reader | `ReaderAnnotatedProseProps` | `text`, `annotations`, `highlightedSentence`, `highlightedSentenceOffsetRatio`, `theme`, `onSelectAnnotation`, `priorityAnnotationId`, `isOverlayPreview` | [`src/components/reader/ReaderAnnotatedProse.tsx`](../../src/components/reader/ReaderAnnotatedProse.tsx) |
| **`ReaderAnnotationCard`** | Reader | `ReaderAnnotationCardProps` | `item`, `isFellow`, `isEditingNote`, `editingNoteText`, `onChangeEditingNoteText`, `onStartEdit`, `onSaveEdit`, `onCancelEdit`, `onRequestDelete`, `onJump`, `isSavingFellow`, `savingFellowText`, `onChangeSavingFellowText`, `onStartReplyFellow`, `onCancelReplyFellow`, `onSaveFellowAnnotation`, `theme`, `bookTitle` | [`src/components/reader/ReaderAnnotationCard.tsx`](../../src/components/reader/ReaderAnnotationCard.tsx) |
| **`ReaderAnnotationsDrawer`** | Reader | `ReaderAnnotationsDrawerProps` | `isOpen`, `onClose`, `annotations`, `fellowAnnotations`, `pinnedBookmark`, `isViewingPinnedBookmarkPage`, `onJumpToBookmark`, `onClearBookmark`, `hasActiveSymposium`, `symposiumCompanionUsername`, `symposiumCompanionDisplayName`, `activeChapterIndex`, `activeChapterPage`, `furthestChapterIndex`, `furthestChapterPage`, `marginaliaSourceFilter`, `onSourceFilterChange`, `spoilerShieldEnabled`, `onToggleSpoilerShield`, `onRefreshFellowAnnotations`, `isRefreshingFellowAnnotations`, `bookTitle`, `theme`, `onJumpToAnnotation`, `onDeleteAnnotation`, `onUpdateNote`, `onSaveFellowAnnotation` | [`src/components/reader/ReaderAnnotationsDrawer.tsx`](../../src/components/reader/ReaderAnnotationsDrawer.tsx) |
| **`ReaderControls`** | Reader | `ReaderControlsProps` | `isOpen`, `onClose`, `fontSize`, `onFontSizeChange`, `lineHeight`, `onLineHeightChange`, `fontFamily`, `onFontFamilyChange`, `theme`, `onThemeChange`, `brightness`, `onBrightnessChange`, `readingMode`, `onReadingModeChange`, `columnWidth`, `onColumnWidthChange`, `pageTransition`, `onPageTransitionChange`, `isRichMode`, `hasCustomDefaults`, `isAtCustomDefaults`, `isAtFactoryDefaults`, `onRevertToCustomDefaults`, `onResetToFactoryDefaults`, `exitBookmarkReminderEnabled`, `onExitBookmarkReminderChange` | [`src/components/reader/ReaderControls.tsx`](../../src/components/reader/ReaderControls.tsx) |
| **`ReaderDrawerBookmarkCard`** | Reader | `ReaderDrawerBookmarkCardProps` | `pinnedBookmark`, `isViewingPinnedBookmarkPage`, `onJumpBookmark`, `onRequestClearBookmark`, `theme` | [`src/components/reader/ReaderDrawerBookmarkCard.tsx`](../../src/components/reader/ReaderDrawerBookmarkCard.tsx) |
| **`ReaderDrawerShell`** | Reader | `ReaderDrawerShellProps` | `isOpen`, `onClose`, `title`, `titleIcon`, `theme`, `children`, `ariaLabel`, `closeAriaLabel`, `backdropTestId`, `panelTestId`, `className`, `role` | [`src/components/reader/ReaderDrawerShell.tsx`](../../src/components/reader/ReaderDrawerShell.tsx) |
| **`ReaderErrorView`** | Reader | `ReaderErrorViewProps` | `activeTheme`, `onRetry`, `error`, `bookTitle`, `bookAuthor`, `bookId`, `contentFormat` | [`src/components/reader/ReaderErrorView.tsx`](../../src/components/reader/ReaderErrorView.tsx) |
| **`ReaderExitBookmarkModal`** | Reader | `ReaderExitBookmarkModalProps` | `isOpen`, `onClose`, `onConfirmExitWithoutSaving`, `onConfirmBookmarkAndExit`, `bookTitle`, `currentPage`, `isUnderThreshold`, `theme`, `initialReminderEnabled`, `onToggleReminder`, `backdropClassName` | [`src/components/reader/ReaderExitBookmarkModal.tsx`](../../src/components/reader/ReaderExitBookmarkModal.tsx) |
| **`ReaderFloatingToolsPod`** | Reader | `ReaderFloatingToolsPodProps` | `theme`, `onToggleSearch`, `onToggleControls`, `onToggleAnnotations`, `onToggleSpeech`, `onToggleTranslations`, `onThemeChange`, `isTocOpen`, `isSearchOpen`, `isControlsOpen`, `isAnnotationsOpen`, `isSpeechOpen`, `isTranslationsOpen`, `isSelectionPopoverOpen`, `annotationsCount`, `hasPinnedBookmark`, `isHidden`, `scheduleIdleDimRef` | [`src/components/reader/ReaderFloatingToolsPod.tsx`](../../src/components/reader/ReaderFloatingToolsPod.tsx) |
| **`ReaderFooter`** | Reader | `ReaderFooterProps` | `globalPage`, `totalBookPages`, `chapterTitle`, `chapterPage`, `chapterPageCount`, `onPrevPage`, `onNextPage`, `onPageJump`, `isPrevDisabled`, `isNextDisabled`, `readingMode`, `theme`, `currentChapterIndex`, `totalChapters`, `onSelectChapter`, `onToggleToc`, `onToggleControls`, `onToggleSearch`, `onToggleSpeech`, `onToggleAnnotations`, `onToggleTranslations`, `onThemeChange`, `isTocOpen`, `isControlsOpen`, `isSearchOpen`, `isSpeechOpen`, `isAnnotationsOpen`, `isTranslationsOpen`, `isSelectionPopoverOpen`, `annotationsCount`, `hasPinnedBookmark`, `isHidden` | [`src/components/reader/ReaderFooter.tsx`](../../src/components/reader/ReaderFooter.tsx) |
| **`ReaderHeader`** | Reader | `ReaderHeaderProps` | `title`, `author`, `bookId`, `progress`, `onBack`, `isTocOpen`, `onToggleToc`, `isSearchOpen`, `onToggleSearch`, `isControlsOpen`, `onToggleControls`, `isTranslationsOpen`, `onToggleTranslations`, `isSpeechOpen`, `onToggleSpeech`, `isAnnotationsOpen`, `onToggleAnnotations`, `annotationsCount`, `hasPinnedBookmark`, `theme`, `totalChapters`, `currentChapterIndex`, `onThemeChange`, `resumeNotice`, `onRestart`, `onDismissResume`, `translations`, `isTranslationsLoading`, `onSelectTranslation`, `symposiumCompanion`, `symposiumMilestoneNotice`, `onDismissSymposiumMilestone`, `isHidden` | [`src/components/reader/ReaderHeader.tsx`](../../src/components/reader/ReaderHeader.tsx) |
| **`ReaderHighlightAdjustOverlay`** | Reader | `ReaderHighlightAdjustOverlayProps` | `annotation`, `draftStart`, `draftEnd`, `totalTextLength`, `draftText`, `occurrenceCount`, `hasChanged`, `canExpandSentence`, `canExpandParagraph`, `isMaxLengthReached`, `startBox`, `endBox`, `containerSize`, `draggingEdge`, `theme`, `onStartDrag`, `onStepWord`, `onStepRow`, `onExpandSentence`, `onExpandParagraph`, `onSave`, `onCancel` | [`src/components/reader/ReaderHighlightAdjustOverlay.tsx`](../../src/components/reader/ReaderHighlightAdjustOverlay.tsx) |
| **`ReaderLanguageDrawer`** | Reader | `ReaderLanguageDrawerProps` | `isOpen`, `onClose`, `translations`, `isLoading`, `onSelectTranslation`, `theme` | [`src/components/reader/ReaderLanguageDrawer.tsx`](../../src/components/reader/ReaderLanguageDrawer.tsx) |
| **`ReaderLoadingView`** | Reader | `ReaderLoadingViewProps` | `activeTheme`, `bookTitle`, `bookAuthor`, `subjects`, `openingHook`, `primaryGenreHub`, `primaryAuthorHub`, `collectionLinks`, `translations`, `relatedBooks` | [`src/components/reader/ReaderLoadingView.tsx`](../../src/components/reader/ReaderLoadingView.tsx) |
| **`ReaderOverlaysHost`** | Reader | `ReaderOverlaysHostProps` | `activeDrawer`, `isControlsOpen`, `isTocOpen`, `isSearchOpen`, `isTranslationsOpen`, `isSpeechOpen`, `isAnnotationsOpen`, `isCompletionModalOpen`, `isExitModalOpen`, `closeDrawer`, `fontSize`, `lineHeight`, `fontFamily`, `theme`, `brightness`, `readingMode`, `columnWidth`, `pageTransition`, `isRichMode`, `onFontSizeChange`, `onLineHeightChange`, `onFontFamilyChange`, `onThemeChange`, `onBrightnessChange`, `onReadingModeChange`, `onColumnWidthChange`, `onPageTransitionChange`, `hasCustomDefaults`, `isAtReaderCustomDefaults`, `isAtReaderFactoryDefaults`, `performanceTier`, `onRevertToCustomDefaults`, `onResetToFactoryDefaults`, `exitBookmarkReminderEnabled`, `onExitBookmarkReminderChange`, `chaptersWithPagination`, `activeChapterIndex`, `bookTitle`, `bookId`, `bookAuthor`, `onSelectChapter`, `onSelectSearchMatch`, `onSelectSearchMatchDetail`, `translations`, `isTranslationsLoading`, `onSelectTranslation`, `speech`, `onPlaySpeech`, `onCloseSpeech`, `remoteBookmarkPage`, `onStartFromRemoteBookmark`, `currentChapterPage`, `activeChapterPageCount`, `currentGlobalPage`, `isPrevDisabled`, `isNextDisabled`, `selectionPopover`, `canAdjustActivePopoverSelection`, `onSelectColor`, `onSaveNote`, `onDeletePopoverAnnotation`, `onStartAdjustingSelection`, `onDismissSelectionPopover`, `sharedQuoteText`, `onShareQuote`, `onCloseQuoteShareModal`, `bookAnnotations`, `bookFellowAnnotations`, `resolvedPinnedBookmark`, `isViewingPinnedBookmarkPage`, `onJumpToBookmark`, `onClearBookmark`, `hasActiveSymposium`, `symposiumCompanion`, `furthestReadPosition`, `spoilerShieldEnabled`, `onToggleSpoilerShield`, `onRefreshFellowAnnotations`, `isRefreshingFellowAnnotations`, `onJumpToAnnotation`, `onDeleteAnnotationById`, `onUpdateAnnotationNote`, `onSaveFellowAnnotation`, `annotationToDelete`, `onCloseDeleteModal`, `onConfirmDeleteAnnotation`, `onDismissCompletionModal`, `bookRating`, `onRateChange`, `onOpenBookshelf`, `onCloseExitModal`, `onConfirmExitWithoutSaving`, `onConfirmBookmarkAndExit`, `isUnderThreshold` | [`src/components/reader/ReaderOverlaysHost.tsx`](../../src/components/reader/ReaderOverlaysHost.tsx) |
| **`ReaderPageCurlOverlay`** | Reader | `ReaderPageCurlOverlayProps` | `direction`, `theme`, `fontFamily`, `fontSize`, `lineHeight`, `brightness`, `surfaceClassName`, `outgoingScrollTop`, `viewportFrameRef`, `contentOffsetRef`, `articlePaddingClass`, `columnWidthClass`, `variant`, `curlBehavior`, `externalProgress`, `externalAnchorY`, `underlayContent`, `outgoingBookmarkRow`, `underlayBookmarkRow`, `dataTestId`, `onComplete`, `children` | [`src/components/reader/ReaderPageCurlOverlay.tsx`](../../src/components/reader/ReaderPageCurlOverlay.tsx) |
| **`ReaderRowBookmark`** | Reader | `ReaderRowBookmarkProps` | `bookmarkElRef`, `effectiveStartRow`, `effectiveEndRow`, `bookmarkSpanRows`, `estimatedMaxBookmarkRows`, `lineStepPx`, `isBookmarkActive`, `isDraggingBookmark`, `getMaxBookmarkRows`, `computeRowFromClientY`, `onStartDrag`, `onEmitRowChange` | [`src/components/reader/ReaderRowBookmark.tsx`](../../src/components/reader/ReaderRowBookmark.tsx) |
| **`ReaderSearchDrawer`** | Reader | `ReaderSearchDrawerProps` | `isOpen`, `onClose`, `chapters`, `fontSize`, `onSelectMatch`, `onSelectMatchDetail`, `bookTitle`, `theme` | [`src/components/reader/ReaderSearchDrawer.tsx`](../../src/components/reader/ReaderSearchDrawer.tsx) |
| **`ReaderShareModal`** | Reader | `ReaderShareModalProps` | `isOpen`, `onClose`, `bookId`, `title`, `author`, `theme`, `progress`, `currentChapterIndex`, `totalChapters`, `symposiumCompanion`, `onOpenSymposiumModal`, `allowProgressToggle`, `showSymposiumSection`, `titleLabel`, `cardKindLabel`, `layout`, `quote` | [`src/components/reader/ReaderShareModal.tsx`](../../src/components/reader/ReaderShareModal.tsx) |
| **`ReaderSliderWithPresets`** | Reader | `ReaderSliderWithPresetsProps` | `theme`, `activeTheme`, `label`, `sliderId`, `labelIcon`, `valueLabel`, `valueTestId`, `min`, `max`, `step`, `value`, `ariaLabel`, `presets`, `formatPresetLabel`, `emitAriaPressed`, `onChange` | [`src/components/reader/ReaderSliderWithPresets.tsx`](../../src/components/reader/ReaderSliderWithPresets.tsx) |
| **`ReaderSpeechBar`** | Reader | `ReaderSpeechBarProps` | `speech`, `isOpen`, `onClose`, `isDrawerOpen`, `isPlaying`, `isPaused`, `currentSentenceIndex`, `totalSentences`, `rate`, `availableVoices`, `naturalVoices`, `standardVoices`, `selectedVoice`, `onPlay`, `onPause`, `onResume`, `onSkipNext`, `onSkipPrev`, `onRateChange`, `onVoiceChange`, `theme`, `bookTitle`, `currentPage`, `totalPages`, `isPrevDisabled`, `isNextDisabled`, `remoteBookmarkPage`, `onStartFromRemoteBookmark` | [`src/components/reader/ReaderSpeechBar.tsx`](../../src/components/reader/ReaderSpeechBar.tsx) |
| **`ReaderSubHeaderRibbon`** | Reader | `ReaderSubHeaderRibbonProps` | `bookId`, `progress`, `totalChapters`, `currentChapterIndex`, `theme`, `resumeNotice`, `onRestart`, `onDismissResume`, `onOpenInfoModal`, `symposiumCompanion`, `symposiumMilestoneNotice`, `onDismissSymposiumMilestone` | [`src/components/reader/ReaderSubHeaderRibbon.tsx`](../../src/components/reader/ReaderSubHeaderRibbon.tsx) |
| **`ReaderSurface`** | Reader | `ReaderSurfaceProps` | `theme`, `brightness`, `fontFamily`, `fontSize`, `lineHeight`, `columnWidth`, `readingMode`, `pageTransition`, `pageTurnDirection`, `pageTurnCount`, `chapter`, `currentPageText`, `prevPagePreview`, `nextPagePreview`, `prevPageAnnotations`, `nextPageAnnotations`, `prevPageBookmarkRow`, `chapterPage`, `bookmarkRow`, `bookmarkText`, `onBookmarkRowChange`, `activeChapterIndex`, `totalChapters`, `isLoading`, `isError`, `error`, `onRetry`, `bookTitle`, `bookAuthor`, `bookId`, `contentFormat`, `richPageNodes`, `richCurrentDocPath`, `onNavigateFragment`, `pendingFragmentTarget`, `searchScrollTarget`, `suppressChapterBanner`, `bookSubjects`, `openingHook`, `primaryGenreHub`, `primaryAuthorHub`, `collectionLinks`, `ssrTranslations`, `relatedBooks`, `onPreviousPage`, `onNextPage`, `onFontSizeChange`, `onTapSurface`, `isSpeechOpen`, `highlightedSentence`, `highlightedSentenceOffsetRatio`, `onRegisterViewportMetricsGetter`, `annotations`, `targetAnnotationId`, `bookmarkJumpNonce`, `onSelectAnnotation`, `onTextSelected`, `adjustingAnnotation`, `onCommitAdjustSelection`, `onCancelAdjustSelection` | [`src/components/reader/ReaderSurface.tsx`](../../src/components/reader/ReaderSurface.tsx) |
| **`ReaderTocDrawer`** | Reader | `ReaderTocDrawerProps` | `isOpen`, `onClose`, `chapters`, `activeChapterIndex`, `onSelectChapter`, `bookTitle`, `theme` | [`src/components/reader/ReaderTocDrawer.tsx`](../../src/components/reader/ReaderTocDrawer.tsx) |
| **`SpeechTransportControls`** | Reader | `SpeechTransportControlsProps` | `variant`, `theme`, `isPlaying`, `isPaused`, `currentSentenceIndex`, `totalSentences`, `isPrevDisabled`, `isNextDisabled`, `onTogglePlay`, `onSkipPrev`, `onSkipNext`, `trailingActions` | [`src/components/reader/SpeechTransportControls.tsx`](../../src/components/reader/SpeechTransportControls.tsx) |
| **`SpeechVoiceAndSpeedControls`** | Reader | `SpeechVoiceAndSpeedControlsProps` | `theme`, `rate`, `availableVoices`, `naturalVoices`, `standardVoices`, `selectedVoice`, `onVoiceChange`, `onRateChange` | [`src/components/reader/SpeechVoiceAndSpeedControls.tsx`](../../src/components/reader/SpeechVoiceAndSpeedControls.tsx) |
| **`TextHighlightPopover`** | Reader | `TextHighlightPopoverProps` | `isOpen`, `selectedText`, `position`, `activeColor`, `existingNote`, `existingAnnotationId`, `fellowAnnotation`, `isFellowOnly`, `isSpeechOpen`, `onSelectColor`, `onSaveNote`, `onDelete`, `onAdjustSelection`, `onCopyQuote`, `onShareQuote`, `onClose`, `theme` | [`src/components/reader/TextHighlightPopover.tsx`](../../src/components/reader/TextHighlightPopover.tsx) |
| **`VolumeCompletionModal`** | Reader | `VolumeCompletionModalProps` | `isOpen`, `onClose`, `bookTitle`, `bookRating`, `onRateChange`, `onOpenBookshelf`, `theme` | [`src/components/reader/VolumeCompletionModal.tsx`](../../src/components/reader/VolumeCompletionModal.tsx) |
| **`SocialSharePanel`** | Share | `SocialSharePanelProps` | `shareUrl`, `shareText`, `socialTitle`, `nativeShareTitle`, `downloadFilename`, `nativeShareFilename`, `exportCardBlob`, `themeClasses`, `copyLinkLabel`, `cardKindLabel` | [`src/components/share/SocialSharePanel.tsx`](../../src/components/share/SocialSharePanel.tsx) |
| **`SymposiumInviteModal`** | Symposium | `SymposiumInviteModalProps` | `isOpen`, `onClose`, `bookId`, `bookTitle`, `preselectedFellow`, `suggestedBooks` | [`src/components/symposium/SymposiumInviteModal.tsx`](../../src/components/symposium/SymposiumInviteModal.tsx) |
| **`Alert`** | UI | `AlertProps` | `variant`, `role`, `icon`, `footer`, `headerClassName`, `dataTestId`, `data-testid`, `className`, `children` | [`src/components/ui/Alert.tsx`](../../src/components/ui/Alert.tsx) |
| **`AmbientCapsuleDock`** | UI | `AmbientCapsuleDockProps` | `effectiveVisible`, `isDockDimmed`, `asideTestId`, `auraTestId`, `ariaLabel`, `maxWidthClass`, `className`, `onPointerEnter`, `onPointerLeave`, `onPointerDown`, `children` | [`src/components/ui/AmbientCapsuleDock.tsx`](../../src/components/ui/AmbientCapsuleDock.tsx) |
| **`AmbientSanctuaryGlow`** | UI | `AmbientSanctuaryGlowProps` | `tone`, `scale`, `className`, `testId` | [`src/components/ui/AmbientSanctuaryGlow.tsx`](../../src/components/ui/AmbientSanctuaryGlow.tsx) |
| **`BackToTop`** | UI | `BackToTopProps` | `threshold`, `className` | [`src/components/ui/BackToTop.tsx`](../../src/components/ui/BackToTop.tsx) |
| **`Badge`** | UI | `BadgeProps` | `variant`, `size` | [`src/components/ui/Badge.tsx`](../../src/components/ui/Badge.tsx) |
| **`BottomSheetDrawerShell`** | UI | `BottomSheetDrawerShellProps` | `isOpen`, `onClose`, `titleId`, `title`, `subtitle`, `icon`, `dialogTestId`, `backdropTestId`, `closeBtnTestId`, `resetBtnTestId`, `applyBtnTestId`, `activeCount`, `activeFilterCount`, `headerPaddingClass`, `bodyClassName`, `onResetAll`, `onApply`, `children` | [`src/components/ui/BottomSheetDrawerShell.tsx`](../../src/components/ui/BottomSheetDrawerShell.tsx) |
| **`BrandLogo`** | UI | `BrandLogoProps` | `idPrefix`, `className`, `testId` | [`src/components/ui/BrandLogo.tsx`](../../src/components/ui/BrandLogo.tsx) |
| **`Button`** | UI | `ButtonProps` | `as`, `variant`, `size`, `isLoading`, `className`, `children` | [`src/components/ui/Button.tsx`](../../src/components/ui/Button.tsx) |
| **`Card`** | UI | `CardProps` | `variant` | [`src/components/ui/Card.tsx`](../../src/components/ui/Card.tsx) |
| **`CompendiumAuthorLinks`** | UI | `CompendiumAuthorLinksProps` | `authors`, `isOffline`, `fallbackLabel`, `prefix`, `suffix`, `onNavigate`, `linkClassName` | [`src/components/ui/CompendiumAuthorLinks.tsx`](../../src/components/ui/CompendiumAuthorLinks.tsx) |
| **`ConfirmActionModal`** | UI | `ConfirmActionModalProps` | `isOpen`, `onClose`, `onConfirm`, `title`, `heading`, `description`, `confirmLabel`, `cancelLabel`, `icon`, `children`, `maxWidth`, `buttonSize`, `tone`, `isLoading`, `modalTestId`, `dialogTestId`, `confirmTestId`, `cancelTestId` | [`src/components/ui/ConfirmActionModal.tsx`](../../src/components/ui/ConfirmActionModal.tsx) |
| **`CursorTooltip`** | UI | `CursorTooltipProps` | `isVisible`, `mousePos`, `offset`, `children`, `className`, `testId`, `multiline`, `tooltipRef` | [`src/components/ui/CursorTooltip.tsx`](../../src/components/ui/CursorTooltip.tsx) |
| **`EditorialUnderlineTabs`** | UI | `EditorialUnderlineTabsProps` | `tabs`, `activeTab`, `onSelectTab`, `ariaLabel`, `variant`, `wrapperClassName`, `trackClassName`, `capsuleTestId`, `compactLayout`, `useKeyboardNavigation`, `navRole`, `buttonRole`, `selectionAttr`, `inactiveLabelClass`, `hideInactiveCountOnMobile`, `compactPadding` | [`src/components/ui/EditorialUnderlineTabs.tsx`](../../src/components/ui/EditorialUnderlineTabs.tsx) |
| **`Input`** | UI | `InputProps` | `variant`, `icon`, `onClear`, `showClear`, `clearAriaLabel`, `clearTitle`, `clearButtonClassName`, `clearIcon`, `rightAdornment`, `rightContainerClassName`, `containerClassName`, `containerTestId`, `iconWrapperClassName`, `overlayClassName`, `inactivePlaceholderClassName`, `typewriterPlaceholder` | [`src/components/ui/Input.tsx`](../../src/components/ui/Input.tsx) |
| **`Modal`** | UI | `ModalProps` | `isOpen`, `onClose`, `title`, `children`, `className`, `surfaceClassName`, `headerClassName`, `maxWidth`, `showCloseButton`, `backdropClassName`, `backdropTestId`, `testId` | [`src/components/ui/Modal.tsx`](../../src/components/ui/Modal.tsx) |
| **`OfflineToggleIconButton`** | UI | `OfflineToggleIconButtonProps` | `variant`, `isOffline`, `isDownloading`, `isUnavailableOffline`, `isRestricted`, `hideWhenRestricted`, `ariaLabel`, `title`, `restrictedAriaLabel`, `restrictedTitle`, `dataTestId`, `className`, `stopPropagation`, `onClick`, `onMouseEnter`, `onMouseLeave` | [`src/components/ui/OfflineToggleIconButton.tsx`](../../src/components/ui/OfflineToggleIconButton.tsx) |
| **`Pagination`** | UI | `PaginationProps` | `currentPage`, `totalPages`, `onPageChange`, `totalItems`, `pageSize`, `className` | [`src/components/ui/Pagination.tsx`](../../src/components/ui/Pagination.tsx) |
| **`PasswordStrengthMeter`** | UI | `PasswordStrengthMeterProps` | `strength`, `className` | [`src/components/ui/PasswordStrengthMeter.tsx`](../../src/components/ui/PasswordStrengthMeter.tsx) |
| **`RemoveCollectionBookModal`** | UI | `RemoveCollectionBookModalProps` | `isOpen`, `collectionType`, `bookTitle`, `onClose`, `onConfirm` | [`src/components/ui/RemoveCollectionBookModal.tsx`](../../src/components/ui/RemoveCollectionBookModal.tsx) |
| **`RemoveOfflineBookModal`** | UI | `RemoveOfflineBookModalProps` | `isOpen`, `bookTitle`, `onClose`, `onConfirm`, `isLoading` | [`src/components/ui/RemoveOfflineBookModal.tsx`](../../src/components/ui/RemoveOfflineBookModal.tsx) |
| **`SectionHeader`** | UI | `SectionHeaderProps` | `eyebrow`, `title`, `subtitle`, `titleAs`, `showFlankLines`, `className`, `titleClassName`, `children` | [`src/components/ui/SectionHeader.tsx`](../../src/components/ui/SectionHeader.tsx) |
| **`SegmentedControl`** | UI | `SegmentedControlProps` | `options`, `value`, `onChange`, `isSelected`, `className`, `optionClassName`, `activeClassName`, `inactiveClassName`, `getOptionClassName`, `role`, `ariaLabel`, `emitAriaPressed`, `toggleOnActiveClick` | [`src/components/ui/SegmentedControl.tsx`](../../src/components/ui/SegmentedControl.tsx) |
| **`Select`** | UI | `SelectProps` | `leftIcon`, `rightChevron`, `wrapperClassName` | [`src/components/ui/Select.tsx`](../../src/components/ui/Select.tsx) |
| **`Skeleton`** | UI | `SkeletonProps` | `variant`, `as` | [`src/components/ui/Skeleton.tsx`](../../src/components/ui/Skeleton.tsx) |
| **`StarRating`** | UI | `StarRatingProps` | `value`, `onChange`, `size`, `readOnly`, `showLabel`, `compactOnMobile`, `className`, `aria-label` | [`src/components/ui/StarRating.tsx`](../../src/components/ui/StarRating.tsx) |
| **`Switch`** | UI | `SwitchProps` | `checked`, `onCheckedChange`, `mode`, `id`, `ariaLabel`, `aria-label`, `dataTestId`, `data-testid`, `disabled`, `className`, `trackClassName`, `thumbClassName` | [`src/components/ui/Switch.tsx`](../../src/components/ui/Switch.tsx) |
| **`Textarea`** | UI | `TextareaProps` | `variant` | [`src/components/ui/Textarea.tsx`](../../src/components/ui/Textarea.tsx) |
| **`ThemeIcon`** | UI | `ThemeIconProps` | `theme`, `className`, `tone`, `ariaHidden` | [`src/components/ui/ThemeIcon.tsx`](../../src/components/ui/ThemeIcon.tsx) |
| **`TypewriterPlaceholder`** | UI | `TypewriterPlaceholderProps` | `config`, `hasValue`, `className`, `onActiveChange`, `testId` | [`src/components/ui/TypewriterPlaceholder.tsx`](../../src/components/ui/TypewriterPlaceholder.tsx) |

---

## ⚡ State Management & Store Architecture

Zustand client-side state stores programmatically verified across **10 State Modules** (`9` persisted + `1` session-only):

### 1. `useAccoladesStore` ([`src/stores/useAccoladesStore.ts`](../../src/stores/useAccoladesStore.ts))
* **Storage Key**: `STORAGE_KEYS.ACCOLADES` (localStorage)
* **Role & State**: Literary accolades unlock ledger, pending celebration queue, personal Ex-Libris showcase pinning (`MAX_PINNED_ACCOLADES = 3`), offline pin outbox sync, and write-only pre-sign-out flushing (`flushPendingPinUpdates`).

### 2. `useAnnotationStore` ([`src/stores/useAnnotationStore.ts`](../../src/stores/useAnnotationStore.ts))
* **Storage Key**: `STORAGE_KEYS.ANNOTATIONS` (localStorage)
* **Role & State**: Personal Commonplace highlights/notes, Fellow Marginalia feed, chapter Spoiler Shield state, and delegated `user_annotations` outbox sync (`annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`).

### 3. `useAuthStore` ([`src/stores/useAuthStore.ts`](../../src/stores/useAuthStore.ts))
* **Storage Key**: `bookarium-auth-profile` (localStorage)
* **Role & State**: Authentication lifecycle, Cloudflare Turnstile forwarding, delegated profile/credential/session-challenge actions (`auth-profile-sync.ts`, `auth-credentials-actions.ts`), best-effort pre-sign-out write flush (`flushAllPendingWritesBeforeSignOut`), active session verification (`hasVerifiedCloudSyncSession`, `shouldVerifyCloudSession`, `verifyActiveCloudSession`), atomic fail-closed GDPR account deletion, minimized offline auth persistence, guest device wipe, and 4-layer Rule 9 parity.

### 4. `useBookshelfStore` ([`src/stores/useBookshelfStore.ts`](../../src/stores/useBookshelfStore.ts))
* **Storage Key**: `STORAGE_KEYS.BOOKSHELF` (localStorage)
* **Role & State**: Personal library state (saved volumes, queue, favorites, custom named shelves, ratings, statuses), tombstone tracking, and offline outbox orchestration.

### 5. `useFellowshipStore` ([`src/stores/useFellowshipStore.ts`](../../src/stores/useFellowshipStore.ts))
* **Storage Key**: `bookarium-fellowship-storage` (localStorage)
* **Role & State**: Reader Circle 1-on-1 fellowship state, per-volume Literary Symposium dual-reading sessions, persisted milestone dismissals (`MAX_DISMISSED_SYMPOSIUM_MILESTONES`), delegated CRUD mutations (`fellowship-mutations.ts`), and delegated offline/debounced symposium progress sync (`fellowship-cloud-sync.ts`).

### 6. `useHabitsStore` ([`src/stores/useHabitsStore.ts`](../../src/stores/useHabitsStore.ts))
* **Storage Key**: `STORAGE_KEYS.HABITS` (localStorage)
* **Role & State**: Reading streak telemetry (`MIN_STREAK_DURATION_SECONDS = 300`), daily activity calendar, annual reading goal tracking, unified immersion counters (`recordImmersionDuration`), and write-only pre-sign-out sync flushing (`flushPendingSync`).

### 7. `useJurisdictionStore` ([`src/stores/useJurisdictionStore.ts`](../../src/stores/useJurisdictionStore.ts))
* **Storage Key**: In-Memory (Ephemeral)
* **Role & State**: Client-side regional copyright jurisdiction state (`country`, `rule`, `overrideCountry`) synchronized with `bookarium-geo-country` cookie context.

### 8. `usePreferencesStore` ([`src/stores/usePreferencesStore.ts`](../../src/stores/usePreferencesStore.ts))
* **Storage Key**: `STORAGE_KEYS.PREFERENCES` (localStorage)
* **Role & State**: Persisted UI/accessibility preferences (`stickyScrollEnabled`, `exitBookmarkReminderEnabled`, Web Speech narration voice/rate settings, device-local `offlineStorageLimitMb`, library browsing defaults `bookshelfViewMode`/`catalogViewMode`/`catalogPageSize`/`compendiumBrowseMode`/`compendiumPageSize`), saved user `customDefaults` snapshot, `customDefaultsUpdatedAt`, and `preferencesUpdatedAt` watermarks.

### 9. `useReaderStore` ([`src/stores/useReaderStore.ts`](../../src/stores/useReaderStore.ts))
* **Storage Key**: `STORAGE_KEYS.READER_SETTINGS` (localStorage)
* **Role & State**: Focus Reader persisted typography/theme/page-turn state (`pageTransition`, `isPageTransitionCustomized`), reflow-safe reading positions, silk row-bookmark persistence, and delegated `reading_progress` cloud reconciliation (`reader-cloud-sync.ts`) with pre-sign-out write flushing (`flushPendingPositions`).

### 10. `useThemeStore` ([`src/stores/useThemeStore.ts`](../../src/stores/useThemeStore.ts))
* **Storage Key**: `STORAGE_KEYS.THEME` (localStorage)
* **Role & State**: Global visual theme state (`light` Day Paper, `sepia` Cozy Coffee, `dark` Obsidian) with zero-flash SSR cookie synchronization (`STORAGE_KEYS.THEME`).

---

## 📚 Configuration, Anthologies & Design Token Catalog

Programmatically extracted from **14 Configuration Modules** in `src/config/` using Babel AST:

| Configuration Module | Source File | Exported Constants & Fixtures | Exported Pure Functions | Canonical Interfaces / Types |
| :--- | :--- | :--- | :--- | :--- |
| **`accolades-config`** | [`src/config/accolades-config.ts`](../../src/config/accolades-config.ts) | `ACCOLADE_TIER_CONFIG`, `ACCOLADE_CATEGORIES (6 items)`, `ACCOLADES_CATALOG (14 items)` | _None_ | `TierVisualTokens` |
| **`annotation-tokens`** | [`src/config/annotation-tokens.ts`](../../src/config/annotation-tokens.ts) | `ANNOTATION_COLOR_CONFIG`, `ANNOTATION_COLOR_LIST`, `ALL_COLORS_FILTER_BADGE`, `BOOKMARK_DRAWER_TOKEN`, `FELLOW_NOTEBOOK_CARD_TOKEN` | _None_ | `AnnotationColorTheme`, `BookmarkDrawerTheme`, `FellowNotebookCardTheme` |
| **`api-endpoints`** | [`src/config/api-endpoints.ts`](../../src/config/api-endpoints.ts) | `API_ENDPOINTS` | _None_ | _None_ |
| **`catalog-filters`** | [`src/config/catalog-filters.ts`](../../src/config/catalog-filters.ts) | `INITIAL_VISIBLE_FACET_COUNT`, `INITIAL_VISIBLE_LANGUAGE_COUNT`, `LITERARY_ERAS (7 items)`, `SORT_OPTIONS (3 items)`, `GENRE_FACETS (33 items)`, `CURATED_CATEGORY_TAXONOMIES (6 items)`, `CURATED_READING_LIST_TAXONOMIES (8 items)`, `CURATED_AUTHOR_TAXONOMIES (10 items)`, `HERO_POPULAR_TOPICS (13 items)`, `CATALOG_LANGUAGES (21 items)`, `FORMAT_FILTERS (5 items)` | `expandTopicTokens` | `EraOption`, `SortOption`, `GenreFacet`, `LanguageOption`, `FormatFilter` |
| **`featured-books`** | [`src/config/featured-books.ts`](../../src/config/featured-books.ts) | `BookPassage`, `FEATURED_HERO_BOOKS (27 items)`, `FEATURED_HERO_BOOK` | `getBookPassages`, `hasCuratedBookPassages`, `getJurisdictionSafeFeaturedBooks`, `getHourlyHeroBook`, `getDailyEditorialBook`, `isClassicCatalogBook`, `catalogBookToFeaturedHeroBook`, `selectHourlyHeroFromPool`, `selectDailyClassicFromPool` | `FeaturedHeroBook` |
| **`library-tokens`** | [`src/config/library-tokens.ts`](../../src/config/library-tokens.ts) | `LIBRARY_THEMES` | `getLibraryTheme` | `LibrarySectionTheme`, `LibrarySectionKey` |
| **`literary-quotes`** | [`src/config/literary-quotes.ts`](../../src/config/literary-quotes.ts) | `LITERARY_QUOTES (36 items)` | `getJurisdictionSafeLiteraryQuotes`, `selectHourlyLiteraryQuotes` | `LiteraryQuote` |
| **`reader-config`** | [`src/config/reader-config.ts`](../../src/config/reader-config.ts) | `READER_PAGE_TRANSITION_CONFIG`, `READER_FONT_CONFIG`, `READER_GESTURE_CONFIG` | `resolveDefaultPageTransition`, `resolveDefaultReaderFontSize`, `resolveInteractiveCurlSpanPx`, `shouldCommitInteractiveCurl`, `resolveCurlSettleDurationSec` | `ReaderPageTransition` |
| **`reader-themes`** | [`src/config/reader-themes.ts`](../../src/config/reader-themes.ts) | `READER_FONT_FAMILY_CLASS`, `NEXT_READER_THEME`, `READER_THEMES` | `getReaderTheme` | `ReaderThemeConfig` |
| **`routes`** | [`src/config/routes.ts`](../../src/config/routes.ts) | `ROUTES` | _None_ | _None_ |
| **`site-config`** | [`src/config/site-config.ts`](../../src/config/site-config.ts) | `SITE_CONFIG`, `SCHOLAR_BIO_MAX_LENGTH`, `SCHOLAR_BIO_BOOK_TITLE_MAX_LENGTH`, `SCHOLAR_BIO_BOOK_AUTHOR_MAX_LENGTH`, `STORAGE_KEYS` | `normalizeSiteOrigin`, `resolveSiteUrl`, `resolveSiteHost`, `resolveRepositoryUrl`, `buildDescriptiveUserAgent`, `resolveGoogleSiteVerification` | _None_ |
| **`spine-styles`** | [`src/config/spine-styles.ts`](../../src/config/spine-styles.ts) | `SPINE_PALETTES (8 items)`, `SPINE_BINDING_ARCHETYPES (4 items)`, `SPINE_MATERIAL_TEXTURES (5 items)` | `resolveSpineFormatBadgeLabel`, `resolveSpineGenreFamily`, `resolveSpineVisualSpec`, `resolveShelfRowLayout` | `SpinePalette`, `SpineBindingArchetype`, `SpineGenreFamily`, `SpineMaterialTexture`, `SpineTitleScale`, `SpineLeanDirection`, `SpineBookInput`, `SpineVisualSpec`, `ShelfSpineLayoutItem` |
| **`translation-languages`** | [`src/config/translation-languages.ts`](../../src/config/translation-languages.ts) | `POPULAR_TRANSLATION_LANGUAGES (18 items)`, `ALL_TRANSLATION_LANGUAGES` | `resolveTranslationLanguage` | `TranslationLanguage` |
| **`views.config`** | [`src/config/views.config.ts`](../../src/config/views.config.ts) | `NAV_ITEMS`, `HEADER_VIEW_ORDER`, `NAVBAR_VIEW_CONFIG`, `CATALOG_SEARCH_TYPEWRITER`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`, `READER_SEARCH_TYPEWRITER`, `READER_TOC_TYPEWRITER`, `VIEW_CONTENT_CONFIG` | _None_ | `NavViewId`, `ViewId`, `NavItemConfig`, `TypewriterPlaceholderConfig`, `ViewContentStrategy` |

---

## 📐 Domain Type Contracts & Data Models

Programmatically extracted from **4 TypeScript Type Modules** in `src/types/` using Babel AST:

| Type Definition Module | Source File | Exported Interfaces | Exported Type Aliases |
| :--- | :--- | :--- | :--- |
| **`accolades.types`** | [`src/types/accolades.types.ts`](../../src/types/accolades.types.ts) | `AccoladeEvaluationContext`, `AccoladeDefinition`, `UnlockedAccolade`, `AccoladeProgress`, `AccoladeEvaluationResult` | `AccoladeId`, `AccoladeTier`, `AccoladeCategory` |
| **`book.types`** | [`src/types/book.types.ts`](../../src/types/book.types.ts) | `Author`, `BookPassage`, `CatalogBook`, `CatalogResponse`, `BookCuration`, `Book`, `ActiveReadingVolume` | `BookContentFormat`, `ReadingStatus`, `LedgerFilter`, `LedgerItemStatus` |
| **`catalog.types`** | [`src/types/catalog.types.ts`](../../src/types/catalog.types.ts) | `CatalogQueryOptions`, `CatalogTaxonomyItem`, `CatalogTaxonomiesResponse`, `AuthorFullStats`, `AuthorStatsResponse`, `CollectionFullStats`, `CollectionStatsResponse`, `CorpusFullStats`, `CorpusStatsResponse`, `CatalogQueryResult`, `ICatalogProvider` | `TaxonomyKind` |
| **`database.types`** | [`src/types/database.types.ts`](../../src/types/database.types.ts) | `Database`, `ReaderCircleRow`, `SymposiumSessionRow` | `Json`, `Profile`, `Bookshelf`, `BookshelfItem`, `UserFavorite`, `ReadingProgress`, `UserAnnotation`, `UserBookCuration`, `UserReadingHabits`, `UserAccolade`, `DatabaseBook`, `DatabaseCatalogTaxonomy`, `BookTranslationRow`, `BookTranslationInsert`, `BookTranslationUpdate`, `ReaderCircleDbRow`, `SymposiumSessionDbRow` |

---

> *Compiled from Source AST by [`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js) — [← Return to Architecture Hub](../ARCHITECTURE.md).*
