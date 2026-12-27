const fs = require('fs');
const path = require('path');
const {
  getDeterministicTextOrBinaryBytes,
  analyzeDependencyGraph,
  detectCircularDependencies,
  detectLayerViolations,
  detectOrphanedModules,
  collectScriptFiles,
  analyzeScriptsDependencyGraph,
  extractCrossBoundaryCouplingCatalog,
  extractComponentCatalog,
  extractStoreCatalog,
  extractApiAndHookCatalog,
  extractDomainUtilitiesCatalog,
  extractConfigurationCatalog,
  extractTypeCatalog,
  extractServiceWorkerMetadata,
  extractWorkerCatalog,
  extractSqlSchemaEntities,
  extractTestHarnessCatalog,
  extractTestHarnessAstDependencies,
  compareCodepoint,
  extractPublicAssetsCatalog,
  extractEnvironmentDependencyCatalog,
  extractRuntimeSpecConstants,
  extractWorkflowSpecCatalog,
  extractBehavioralContractsCatalog,
  loadDecisionsCorpus,
} = require('./lib/ast-parser');
const { buildArchitectureDiagrams } = require('./lib/architecture/diagrams');
const {
  syncReadmeArchitectureDiagrams,
  syncSecurityArchitectureDocument,
  syncWorkflowRunbookDocument,
  syncPipelineGuideCiBlock,
} = require('./lib/architecture/doc-syncers');

const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');

const GLOBALS_CSS_DESCRIPTION =
  'Tailwind CSS v4 Oxide stylesheet defining `@custom-variant sepia` alongside `.dark` for Day (`#fcfbf9`), Cozy Coffee Sepia (`#2b1d16`), and Dark Obsidian (`#0e1117`) CSS custom properties (distinct `--muted`/`--border`/`--secondary` contrast, `--success`/`--destructive` AA foreground ratios, `--notebook-card-tint` directional `color-mix()` washes, `--bookmark-cover-{light,dark}-{primary,secondary}` cover-biased `.bookmark-card-cover-aura`, `.book-card-cover-halo`, & `.book-card-meta-spill` `oklch`/`srgb` backdrops, and `--bookplate-sheen`), wall-alcove fine-press bookshelf CSS (`.shelf-wall-recess`, `.shelf-wood-ledge`, `.shelf-contact-shadow`, 8 theme-adaptive `.spine-swatch-*` palettes, 5 pure-CSS `.spine-texture-*` genre finishes, `.book-spine-surface`/`.book-spine-convex`/`.spine-crown-bevel`/`.spine-board-edge*`, `.spine-pull-transition` `320ms cubic-bezier(0.22, 1, 0.36, 1)`, and `.spine-lean-outer`/`.spine-lean-body` `::before` hit-buffer wedges), `.animate-in.fade-in` (`zoom-in-95`, `slide-in-from-bottom-2`) and `150ms`-delayed `.animate-delayed-loading` in-content loader keyframes, `.no-scrollbar` utility, 3D perspective book spreads (`.book-center-crease`, `.preserve-3d`, `.modal-preview-3d-stage.book-open .book-3d-rig` scaled spine-centering `translateX` `0.42` / `0.37`), directional view-slide keyframes (`.animate-view-slide-left`, `.animate-view-slide-right` at `220ms` cubic-bezier slide across collection transitions & nested `.animate-page-turn` suppression inside `@media (max-width: 1366px), (pointer: coarse)` while keeping inner `180ms` `.animate-page-turn` on `> 1366px` desktop), `@media (prefers-reduced-motion: reduce)` suppression, and custom reader scrollbars (`--reader-sb-*`).';
const runtimeSpec = extractRuntimeSpecConstants(rootDir);

function resolveSeedTranslationRowCount(rootDirPath) {
  const seedPath = path.join(rootDirPath, 'supabase', 'seed_translations.sql');
  if (!fs.existsSync(seedPath)) return 180;
  const text = fs.readFileSync(seedPath, 'utf-8');
  const headerMatch = text.match(/--\s*Total Rows:\s*(\d+)/i);
  if (headerMatch) return parseInt(headerMatch[1], 10);
  const tupleMatches = text.match(/^\s*\(\s*'[A-Z0-9]+'/gm);
  return tupleMatches && tupleMatches.length > 0 ? tupleMatches.length : 180;
}

function extractDatabaseCatalog(rootDirPath) {
  const seedTranslationCount = resolveSeedTranslationRowCount(rootDirPath);
  const schemaPath = path.join(rootDirPath, 'supabase', 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    return {
      tables: [],
      userScopedTables: [],
      functions: [],
      triggers: [],
      policyCount: 0,
      checkConstraintCount: 0,
      indexes: [],
      seedArtifacts: [],
      seedTranslationCount,
    };
  }
  const content = fs.readFileSync(schemaPath, 'utf-8');
  const sqlEntities = extractSqlSchemaEntities(content);

  const tables = [];
  if (sqlEntities.hasMigrationLedger) {
    tables.push({
      name: 'supabase_migrations.schema_migrations',
      rls: 'Enabled (`No Client Access`)',
      writeAuth: '`service_role` / Supabase Migration Runner',
      store: '_Supabase CLI / Studio Tracker_',
      description: 'Internal Supabase migration ledger preventing `42P01` dashboard warnings and tracking applied DDL versions with RLS enabled.',
    });
  }

  const storeMap = {
    profiles: '`useAuthStore` (`auth-profile-sync.ts`) / `usePreferencesStore` / `useFellowshipStore` (`fellowship-cloud-sync.ts`) / `/u/[username]` (`page.tsx`, `profile-layout-utils.ts`, `public-profile-queries.ts`, `usePublicScholarProfile.ts`)',
    bookshelves: '`useBookshelfStore` (`bookshelf-outbox.ts`, `bookshelf-shelf-crud.ts`, `bookshelf-cloud-sync.ts`) / `/u/[username]` (`public-profile-queries.ts`, `usePublicScholarProfile.ts`)',
    bookshelf_items: '`useBookshelfStore` (`bookshelf-outbox.ts`, `bookshelf-shelf-crud.ts`, `bookshelf-cloud-sync.ts`) / `/u/[username]` (`public-profile-queries.ts`, `usePublicScholarProfile.ts`)',
    user_favorites: '`useBookshelfStore` (`bookshelf-outbox.ts`, `bookshelf-cloud-sync.ts`)',
    reading_progress: '`useReaderStore` (`reader-cloud-sync.ts`)',
    user_annotations: '`useAnnotationStore` (`annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`)',
    user_book_curation: '`useBookshelfStore` (`bookshelf-outbox.ts`, `bookshelf-shelf-crud.ts`, `bookshelf-cloud-sync.ts`)',
    user_reading_habits: '`useHabitsStore` / `/u/[username]` (`public-profile-queries.ts`, `usePublicScholarProfile.ts`)',
    user_accolades: '`useAccoladesStore` / `/u/[username]` (`public-profile-queries.ts`, `usePublicScholarProfile.ts`)',
    books: '`SupabaseCatalogProvider` (`supabase-query-builder.ts`, `book-hydrator.ts`) / `useFeaturedQuotes` / `useQuoteEnrichedBooks` / `sync-gutenberg-catalog.js` / `sync-featured-quotes.js`',
    catalog_taxonomies: '`useCatalogTaxonomies` / `/api/books/taxonomies` / `seo-hub-data.ts` (`/collections*`, `/authors*`, `/compendium`) / `scripts/sync-gutenberg-catalog.js`',
    book_translations: '`useBookTranslations` / `SupabaseCatalogProvider` / `ingest-translations.js`',
    reader_circles: '`useFellowshipStore` (`fellowship-mutations.ts`, `fellowship-cloud-sync.ts`)',
    symposium_sessions: '`useFellowshipStore` (`fellowship-mutations.ts`, `fellowship-cloud-sync.ts`)',
    invite_rate_limit_events: '_Server-Only (`invite_scholar_by_username`, `enforce_invite_rate_limit`)_',
  };

  const writeAuthMap = {
    profiles: 'No direct client `INSERT`/`DELETE`; `UPDATE` restricted to `14` columns with `auth.uid() = id` + `enforce_profile_immutability()`; public `SELECT` (`15` cols) when `is_public = true`',
    bookshelves: '`auth.uid() = user_id` (`DELETE` enforces `AND is_default = false`; public `SELECT` when `is_public = true`)',
    books: '`TO service_role` Only (`catalog-sync.yml`, `quotes-sync.yml`, CLI)',
    catalog_taxonomies: '`TO service_role` Only (`catalog-sync.yml`, CLI)',
    book_translations: '`TO service_role` Only (`translations-sync.yml`, `catalog-sync.yml`, CLI)',
    reader_circles: '`auth.uid()` Participant (`INSERT` requires target `is_public = true`)',
    symposium_sessions: '`auth.uid()` Participant (`host_id` / `fellow_id`)',
    invite_rate_limit_events: 'Server-Only RPC / Trigger (`REVOKE ALL FROM anon, authenticated`)',
  };

  const descMap = {
    profiles: 'User profile display name, `@username` handle, bio with optional highlighted volume attribution (`bio_book_id`, `bio_book_title`, `bio_book_author`), unified `preferences` JSONB, and server-managed `deletion_requested_at` challenge timestamp (`15`-col public `GRANT SELECT` & `14`-col `GRANT UPDATE`; direct client `INSERT`/`DELETE` revoked; owner hydrates full row via `public.get_own_profile()`, public `/u/[username]` resolves via index-aligned `public.get_public_profile_by_username()`, immutable `id`/`created_at`/`deletion_requested_at` locked via `enforce_profile_immutability()` `BEFORE INSERT OR UPDATE`, and privacy-scoped fellowship hydration via `public.get_fellow_profiles()`).',
    bookshelves: 'Default master "General" shelf and custom user-created named shelves (non-blank trimmed names bounded `1..100`; client `DELETE` RLS enforces `is_default = false`).',
    bookshelf_items: 'Normalized shelf-to-volume links (`PRIMARY KEY (bookshelf_id, book_id)`, validated `book_id` `1..10,000,000` `CHECK`) with user-scoped cascade indexing and live `public.books` metadata hydration.',
    user_favorites: 'Cross-device synchronized favorited volume IDs (`PRIMARY KEY (user_id, book_id)`, validated `book_id` `1..10,000,000` `CHECK`) hydrated authoritatively from `public.books`.',
    reading_progress: 'Normalized per-volume reading coordinates (`PRIMARY KEY (user_id, book_id)`, validated `book_id` `1..10,000,000` & finite bounds `CHECK`): chapter index, progress %, fractional in-page row bookmark offsets, and highlighted bookmark line text (`bookmark_text`).',
    user_annotations: 'Passage text highlights (7 archival palettes, validated `book_id` `1..10,000,000`, non-blank `1..5000` selected text, `<= 2000` char notes, non-negative chapter/page bounds), scholarly notes, and cross-volume Symposium Fellow marginalia.',
    user_book_curation: 'Personal 1–5 star ratings and reading status classification (`PRIMARY KEY (user_id, book_id)`, validated `book_id` `1..10,000,000` `CHECK`).',
    user_reading_habits: 'Reading streaks (5-min threshold), 1D native `DATE[]` daily activity dates (`array_ndims <= 1 AND cardinality <= 5000`), annual challenge goals (validated `annual_goal_year` `1970..2100` `CHECK`), completed books count, and dual immersion telemetry (`PRIMARY KEY (user_id)`).',
    user_accolades: 'Unlocked literary accolades, timestamps, showcase pinning (server-capped at `<= 3` pinned per user via `enforce_pinned_accolade_limit()`), and personal bookplate metadata.',
    books: 'Dedicated Supabase public domain catalog (`78,000+` rows) with `content_format` (`\'txt\' | \'epub\' | \'html_zip\' | \'none\'`), compacted GIN full-text search vector (title, `authors`, subjects, bookshelves), `bookshelves` GIN index, pre-computed author lifespan bounds, and primary `quotes` JSONB (`10–16` multi-quote spreads per volume across the `<= 564` Two-Tier Bounded Quote Pool; unabridged texts and fallback `.epub`/`.html.zip` archives live strictly in private Cloudflare R2 and IndexedDB).',
    catalog_taxonomies: 'Weekly pre-aggregated Project Gutenberg Main Categories (`category`), Curated Reading Lists (`reading_list`), and Verified Authors (`author`) (`PRIMARY KEY (kind, slug)` with `raw_value`, `book_count >= 3`, and nullable `stats JSONB` storing compact `~1–2 KB` full-corpus author aggregates excluded from standard directory projections and served on demand via `?author_slug=`) powering `/api/books/taxonomies` and indexable `/collections*` + `/authors*` hubs without runtime `GROUP BY` table scans.',
    book_translations: `Relational FRBR literary work clusters (\`${seedTranslationCount}+\` seeded / Wikidata-clustered rows) mapping Project Gutenberg editions across languages with zero false positives.`,
    reader_circles: 'Mutual Literary Fellowship pairings (pending/accepted) with RLS participant isolation (`INSERT` gated on target `is_public = true`), monotonic state guards, and append-only invite rate-limit trigger.',
    symposium_sessions: 'Dual-reading Literary Symposium sessions tracking shared volume progress (`book_id` `1..10,000,000` `CHECK`) and non-negative chapter coordinates for two fellows with monotonic state guards (all 20 schema `CHECK` constraints promoted via `VALIDATE CONSTRAINT`).',
    invite_rate_limit_events: 'Append-only, RLS-locked server-only invitation attempt ledger (`10/15m` global & `3/15m` per-target throttle with 24h auto-pruning and `ON DELETE CASCADE` erasure) preventing DELETE-reset enumeration bypasses.',
  };

  for (const tableName of sqlEntities.tableNames) {
    tables.push({
      name: `public.${tableName}`,
      rls:
        tableName === 'books' || tableName === 'book_translations' || tableName === 'catalog_taxonomies'
          ? 'Enabled (`Public Read`)'
          : tableName === 'invite_rate_limit_events'
            ? 'Enabled (`No Client Access`)'
            : 'Enabled (`auth.uid()`)',
      writeAuth: writeAuthMap[tableName] || '`auth.uid() = user_id` (Authenticated Scholar)',
      store: storeMap[tableName] || 'Client Store',
      description: descMap[tableName] || 'Database entity with RLS user isolation.',
    });
  }

  // Extract explicit CREATE [UNIQUE] INDEX definitions from supabase/schema.sql
  const indexDescMap = {
    unique_profile_username_lower: 'Case-insensitive partial unique index (`lower(trim(username)) WHERE username IS NOT NULL`) enforcing globally unique scholar `@username` handles (superseding redundant `profiles_username_key` and accelerating `get_public_profile_by_username()` & `invite_scholar_by_username()`).',
    unique_user_default_bookshelf: 'Partial unique index (`(user_id) WHERE is_default = true`) guaranteeing each scholar has at most one master `General` shelf.',
    unique_user_shelf_name: 'Case-insensitive composite unique index (`(user_id, lower(trim(name)))`) preventing duplicate custom shelf names per user.',
    idx_bookshelf_items_user_id: 'Composite B-Tree index on `(user_id, book_id)` accelerating user-scoped shelf item queries, `O(log N)` `executeMoveBookToShelf` lookups, and cascading account deletion.',
    idx_user_annotations_user_book: 'Composite B-Tree index on `(user_id, book_id)` for fast per-volume personal highlight and marginalia lookups.',
    idx_user_annotations_book_user: 'Composite B-Tree index on `(book_id, user_id)` accelerating Symposium fellow marginalia queries (`WHERE book_id = $1 AND user_id <> $2`) and shared-reading RLS checks at scale.',
    unique_user_accolade: 'Composite unique index on `(user_id, accolade_id)` ensuring idempotent accolade unlocks and fast `(user_id)` lookups per scholar.',
    idx_books_search_vector: 'Inverted GIN index on `search_vector` TSVECTOR for sub-second multi-word full-text and author/subject/bookshelf catalog search (including indexed `NEW.authors` JSONB names).',
    idx_books_languages: 'Inverted GIN index on `languages` TEXT[] for array-containment language filtering (`languages && ARRAY[...]`).',
    idx_books_bookshelves: 'Inverted GIN index on `bookshelves` TEXT[] accelerating multi-facet Project Gutenberg Main Category and Reading List filtering (`bookshelves && ARRAY[...]` and `/collections/[slug]`).',
    idx_catalog_taxonomies_kind_count: 'Composite descending B-Tree index on `(kind, book_count DESC)` ordering `/api/books/taxonomies` and SSR `/collections` / `/authors` directories in `< 5ms` without file-sorting.',
    idx_books_readable_download_count: 'Partial descending B-Tree index on `(download_count DESC) WHERE copyright = false AND content_format <> \'none\'` accelerating default public catalog pagination without scanning unarchived rows.',
    idx_books_readable_id: 'Partial descending B-Tree index on `(id DESC) WHERE copyright = false AND content_format <> \'none\'` accelerating chronological/ID (`DESC` and `ASC`) catalog sorts while excluding unarchived rows.',
    idx_books_non_txt_format: 'Partial B-Tree index on `(content_format, download_count DESC) WHERE copyright = false AND content_format <> \'txt\'` accelerating non-`.txt` (`epub`, `html_zip`, `none`) and `?mime_type=application/epub+zip|text/html` catalog queries without scanning `.txt` rows.',
    idx_books_with_quotes_popular: 'Partial descending B-Tree index on `(download_count DESC) WHERE quotes <> \'[]\'::jsonb` for sub-10ms lookups of quote-enriched volumes.',
    idx_books_author_death_year: 'Partial B-Tree index on `(max_author_death_year) WHERE max_author_death_year IS NOT NULL` for sub-50ms server-side jurisdictional copyright filtering without indexing NULL lifespans.',
    idx_books_author_birth_year: 'Partial B-Tree index on `(min_author_birth_year) WHERE min_author_birth_year IS NOT NULL` paired with `idx_books_author_death_year` for server-side era and century bounds filtering.',
    idx_book_translations_book_id: 'B-Tree index on `(book_id)` for instant single-book translation lookups in `ReaderLanguageDrawer`.',
    idx_reader_circles_recipient: 'B-Tree index on `(recipient_id)` for inbound Reader Circle invitation and companion RLS lookups (outbound `requester_id` is covered by `UNIQUE(requester_id, recipient_id)`).',
    unique_reader_circles_pair: 'Undirected functional unique index on `(LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id))` preventing concurrent symmetric `(A->B / B->A)` Reader Circle duplicates.',
    idx_symposium_sessions_host: 'B-Tree index on `(host_id)` for host-side Literary Symposium and fellow marginalia RLS evaluation.',
    idx_symposium_sessions_fellow: 'B-Tree index on `(fellow_id)` for fellow-side Literary Symposium and companion progress queries (`book_id` is covered by `UNIQUE(book_id, host_id, fellow_id)`).',
    unique_symposium_sessions_pair: 'Undirected functional unique index on `(book_id, LEAST(host_id, fellow_id), GREATEST(host_id, fellow_id))` preventing concurrent symmetric per-volume Literary Symposium duplicates.',
    idx_invite_rate_limit_events_requester_created: 'Composite B-Tree index on `(requester_id, created_at DESC)` accelerating append-only 15-minute invitation rate-limit counts, per-target cooldowns, and 24-hour TTL cleanup.',
  };

  const indexes = sqlEntities.indexes.map((idx) => ({
    ...idx,
    description: indexDescMap[idx.name] || `Index on \`${idx.table}\`.`,
  }));

  const triggers = sqlEntities.triggers;
  const triggersByFunction = sqlEntities.triggersByFunction;

  // Extract stored functions / trigger procedures from CREATE OR REPLACE FUNCTION public.<name>
  const functionMetaMap = {
    handle_new_user: {
      targetTables: '`auth.users` -> `public.profiles`, `public.bookshelves`',
      description:
        'Auto-provisions scholar profile `(id, display_name)` (bounded via `LEFT(..., 120)` against `chk_profiles_display_name_length`) and default `General` shelf on signup (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    delete_current_user: {
      targetTables: '`auth.users`',
      description:
        'Atomic server-side 12-table + `storage.objects` user data erasure prior to `auth.users` account deletion, enforcing an explicit server-recorded `deletion_requested_at` challenge (`request_account_deletion_challenge()`) paired with a subsequent fresh (`<= 30 min`) signed JWT `amr` `' + "'otp'`/`'magiclink'" + '` re-authentication check (`SECURITY DEFINER`, `SET search_path = \'\'`, authenticated-only execution, null session guard).',
    },
    books_search_vector_trigger: {
      targetTables: '`public.books`',
      description:
        'Automatically generates and updates compacted `search_vector tsvector` preserving full positional phrase lexemes on `title` while stripping unneeded word positions from `authors` JSONB names, `subjects`, and `bookshelves` via `pg_catalog.strip(...)` on insert or when `title`, `authors`, `subjects`, or `bookshelves` change (`IS DISTINCT FROM` guard skips `to_tsvector()` recomputation on `download_count`-only updates; `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    get_own_profile: {
      targetTables: '`public.profiles`',
      description:
        'Owner-scoped profile hydration returning the signed-in scholar\'s full `public.profiles` row (including private `preferences` JSONB locked via column-level privileges; `SECURITY DEFINER`, `SET search_path = \'\'`, authenticated-only).',
    },
    get_public_profile_by_username: {
      targetTables: '`public.profiles`',
      description:
        'Index-aligned read-only public scholar lookup querying `WHERE lower(trim(p.username)) = v_clean AND p.is_public = true` on `unique_profile_username_lower` (eliminating unindexed `.ilike()` table scans while excluding `preferences` and `deletion_requested_at`; `STABLE SECURITY DEFINER`, `SET search_path = \'\'`, `REVOKE EXECUTE FROM PUBLIC`, granted to `anon, authenticated`).',
    },
    request_account_deletion_challenge: {
      targetTables: '`public.profiles`',
      description:
        'Stamps server-managed `public.profiles.deletion_requested_at = NOW()` for `auth.uid()` prior to deletion OTP dispatch so routine Magic Link sign-ins cannot satisfy `public.delete_current_user()` (`SECURITY DEFINER`, `SET search_path = \'\'`, authenticated-only).',
    },
    get_public_reading_habits: {
      targetTables: '`public.user_reading_habits`, `public.profiles`',
      description:
        'Privacy-gated read-only public habit projection honoring `show_streak` and `show_challenge` independently (`current_streak`, `longest_streak`, `active_days`, `annual_goal`, `completed_books_count`) with 1D array guards and `d <= CURRENT_DATE + 1` filtering without exposing raw `active_dates[]` or duration telemetry (`STABLE SECURITY DEFINER`, `SET search_path = \'\'`, `REVOKE EXECUTE FROM PUBLIC`, granted to `anon, authenticated`).',
    },
    get_fellow_profiles: {
      targetTables: '`public.profiles`, `public.reader_circles`, `public.symposium_sessions`',
      description:
        'Privacy-scoped fellow identity batch hydration rejecting multidimensional `UUID[]` arrays, computing relationship visibility once per row via `CROSS JOIN LATERAL`, and returning `(id, username, display_name, is_public)` (`COALESCE(p.is_public, false)`) for up to `200` connected or public scholar IDs while masking `display_name` and renamed private `username` handles on non-public outbound pending invites (`STABLE SECURITY DEFINER`, `SET search_path = \'\'`, authenticated-only).',
    },
    invite_scholar_by_username: {
      targetTables: '`public.profiles`, `public.reader_circles`, `public.invite_rate_limit_events`',
      description:
        'Append-only rate-limited (`10` attempts / `15` min & `3` per target via `public.invite_rate_limit_events` unified `uid:<uuid>` throttle keys + `pg_advisory_xact_lock`, unaffected by `reader_circles` `DELETE`) Reader Circle invitation RPC using index-aligned `lower(trim(p.username))` lookup on `unique_profile_username_lower` and returning `NULL` `display_name` on all unaccepted invites to eliminate `is_public` oracles (`SECURITY DEFINER`, `SET search_path = \'\'`, authenticated-only).',
    },
    enforce_invite_rate_limit: {
      targetTables: '`public.reader_circles`, `public.invite_rate_limit_events`',
      description:
        'Enforces the same append-only `10/15m` & `3/15m` per-target invitation throttle on direct `BEFORE INSERT ON public.reader_circles` writes (skipping double-counts when invoked via `invite_scholar_by_username()`; `SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    enforce_profile_immutability: {
      targetTables: '`public.profiles`',
      description:
        'Locks immutable `public.profiles` identity fields (`id`, `created_at`) and server-managed `deletion_requested_at` on `BEFORE INSERT OR UPDATE` (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    enforce_fellowship_update_guard: {
      targetTables: '`public.reader_circles`, `public.symposium_sessions`',
      description:
        'Locks immutable relational keys, enforces monotonic state machines (blocking `accepted -> pending` downgrades on `reader_circles`, `active`/`completed` downgrades on `symposium_sessions`, and premature `active -> completed` jumps before both `host_progress` and `fellow_progress` reach `100`), blocks host self-acceptance or premature fellow completion skips, protects opposing-participant reading progress, and locks shared `book_title` (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    cascade_delete_symposium_on_circle_removal: {
      targetTables: '`public.reader_circles` -> `public.symposium_sessions`',
      description:
        'Atomically deletes all shared `public.symposium_sessions` rows between a removed `public.reader_circles` pair on `AFTER DELETE` so marginalia RLS visibility is revoked server-side (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    get_active_sessions: {
      targetTables: '`auth.sessions` (read-only)',
      description:
        'Lists the signed-in user\'s non-expired sessions from `auth.sessions` with `is_current` claim detection (`auth.jwt() ->> \'session_id\'`) and SQL-level IP masking (`127.0.0.1` / `::1` preserved, IPv4 `.x`, IPv6 `/48 ::x`; `SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC` and `anon`, granted strictly to `authenticated`).',
    },
    revoke_user_session: {
      targetTables: '`auth.sessions`',
      description:
        'Deletes a single session row in `auth.sessions` strictly owned by `(select auth.uid())` (`WHERE id = target_session_id AND user_id = auth.uid()`) for individual device revocation (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC` and `anon`, granted strictly to `authenticated`).',
    },
    enforce_user_row_quota: {
      targetTables: '`public.bookshelves`, `public.bookshelf_items`, `public.user_favorites`, `public.user_annotations`, `public.user_accolades`, `public.reading_progress`, `public.user_book_curation`, `public.reader_circles`, `public.symposium_sessions`',
      description:
        'Enforces configurable per-scholar `AFTER INSERT` row quotas serialized via per-owner/per-table `pg_advisory_xact_lock` (`v_current_count > v_max_rows`, skipping `ON CONFLICT DO UPDATE` paths and advisory locks on updates: `50` shelves, `2,000` shelf items, `2,000` favorites, `5,000` annotations, `200` accolades, `5,000` reading progress rows, `5,000` curation ratings, `500` outbound circles, `200` hosted symposiums) (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    enforce_pinned_accolade_limit: {
      targetTables: '`public.user_accolades`',
      description:
        'Advisory-locked `BEFORE INSERT OR UPDATE OF is_pinned` trigger enforcing at most `3` pinned accolades per scholar server-side (`SECURITY DEFINER`, `SET search_path = \'\'`, RPC execution revoked from `PUBLIC`, `anon`, `authenticated`).',
    },
    query_books_by_facet: {
      targetTables: '`public.books`, `public.catalog_taxonomies` (read-only)',
      description:
        'Read-only adaptive B-Tree/GIN catalog facet RPC eliminating `SQLSTATE 57014` statement timeouts on both rare languages/small bookshelves and massive categories (`>= 3,000` rows in `public.catalog_taxonomies`, e.g. `Category: Novels` `23,919` rows): routes high-cardinality shallow-offset (`p_offset < 500`, no narrow language/era/format filter) queries onto native `idx_books_readable_download_count` / `idx_books_readable_id` `ORDER BY` returning pre-aggregated `book_count` when `p_include_total = true` (avoiding full-heap `COUNT(*) OVER()` scans), and otherwise forces `idx_books_bookshelves` / `idx_books_languages` `Bitmap Index Scan` via `+ 0` sort-barrier expressions (clamped `p_limit` `1..101`, `p_offset` `0..48000`, 1D arrays `[1:5]`, transparent `PGRST202` fallback; `STABLE SECURITY INVOKER`, `SET search_path = \'\'`, `REVOKE EXECUTE FROM PUBLIC`, granted to `anon, authenticated`).',
    },
  };

  const functions = sqlEntities.functions.map(({ rawName, returnType }) => {
    const attachedTriggers = triggersByFunction.get(rawName) || [];
    const triggerNames = attachedTriggers.map((t) => `\`${t.name}\``).join(', ');
    const fnType =
      returnType === 'TRIGGER' || attachedTriggers.length > 0
        ? `Trigger / Function (${triggerNames || 'Row Trigger'})`
        : 'RPC Function';
    const meta = functionMetaMap[rawName];

    return {
      name: `public.${rawName}()`,
      rawName,
      type: fnType,
      targetTables:
        meta?.targetTables ||
        (attachedTriggers.length > 0
          ? attachedTriggers.map((t) => `\`${t.table}\``).join(', ')
          : '`public.*`'),
      description: meta?.description || 'Stored database function or trigger.',
    };
  });

  if (sqlEntities.hasRlsAutoEnable) {
    functions.push({
      name: 'public.rls_auto_enable() (Guard)',
      rawName: 'rls_auto_enable',
      type: 'Conditional Hardening Block',
      targetTables: '`pg_proc` (`public.rls_auto_enable`)',
      description:
        'Idempotent `DO $$` guard revoking RPC execution from `PUBLIC, anon, authenticated` and locking `search_path = \'\'` if provisioned on the remote Supabase instance.',
    });
  }

  const policyCount = sqlEntities.policyCount;
  const checkConstraintCount = sqlEntities.checkConstraintCount;

  const seedCandidates = [
    {
      file: 'supabase/schema.sql',
      kind: 'Canonical Idempotent DDL & RLS Schema',
      role: `Single source of truth defining all ${tables.length} database tables, ${policyCount} granular RLS policies (with \`(select auth.uid())\` \`InitPlan\` scalar subquery wrapping and single-permissive-policy-per-action consolidation), ${sqlEntities.functions.length} stored functions (${triggers.length} row triggers) plus 1 conditional \`rls_auto_enable()\` hardening guard, ${checkConstraintCount} payload ceiling CHECK constraints, and ${indexes.length} explicit search/uniqueness indexes.`,
    },
    {
      file: 'supabase/seed_books.sql',
      kind: 'Curated Public Domain Catalog Seed',
      role: 'Idempotent starter SQL seed (`ON CONFLICT (id) DO UPDATE`) provisioning curated Project Gutenberg masterworks for zero-network local development.',
    },
    {
      file: 'supabase/seed_translations.sql',
      kind: 'Relational FRBR Translations Seed',
      role: 'Idempotent SQL seed (`ON CONFLICT (work_id, book_id) DO UPDATE`) linking multilingual Project Gutenberg editions into canonical literary works.',
    },
    {
      file: 'scripts/data/wikidata-translations-cache.json',
      kind: 'Offline Wikidata Authority Snapshot',
      role: 'Verified CC0 Wikidata SPARQL authority cache (`P2034` Gutenberg IDs + `P407` language tags) enabling deterministic offline translation clustering when Wikidata is unreachable.',
    },
  ];

  const seedArtifacts = seedCandidates
    .filter((s) => fs.existsSync(path.join(rootDirPath, s.file)))
    .map((s) => {
      const byteSize = getDeterministicTextOrBinaryBytes(
        path.join(rootDirPath, s.file),
        s.file
      );
      return {
        ...s,
        size: `${(byteSize / 1024).toFixed(1)} KB`,
      };
    });

  return {
    tables,
    userScopedTables: sqlEntities.userScopedTables || [],
    functions,
    triggers,
    policyCount,
    checkConstraintCount,
    indexes,
    seedArtifacts,
    seedTranslationCount,
  };
}

function extractNodeEcosystemCatalog(rootDirPath, totalSuites = 456) {
  const pkgPath = path.join(rootDirPath, 'package.json');
  if (!fs.existsSync(pkgPath)) return { engines: {}, packages: [] };
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

  const packages = [];
  const purposeMap = {
    // Dependencies
    '@supabase/ssr': 'Server-Side Rendering (SSR) cookie-based authentication and Supabase client creation.',
    '@supabase/supabase-js': 'Universal client for PostgreSQL, Row-Level Security, GIN search & cloud synchronization.',
    '@tanstack/react-query': 'Asynchronous server-state management, cache deduplication & windowed predictive prefetching.',
    '@vercel/analytics': 'Privacy-preserving, cookie-less audience telemetry on Vercel Edge.',
    '@vercel/speed-insights': 'Real User Monitoring (RUM) for Core Web Vitals (LCP, FID, CLS, INP).',
    clsx: 'Utility for constructing conditional classNames efficiently.',
    fflate: 'Zero-dependency ZIP deflate/inflate engine powering bounded client-side `.epub`/`.html.zip` reading (`epub-reader.ts`), EPUB 3 archive packaging (`export-epub.ts`), and `EPUB <-> HTML` cross-conversion (`export-rich-formats.ts`).',
    'framer-motion': 'AnimatePresence enter/exit springs across overlays, popovers, drawers, and ribbons (`Modal`, `BottomSheetDrawerShell`, `TextHighlightPopover`, `BookshelfMobileModal`, `SymposiumInviteModal`, `ReaderSpeechBar` `mode="wait"`, `AuthModal` `ContentCrossfade`), shared ReaderPageCurlOverlay diagonal page-curl physics (`3D Flip`), Accolades seal choreography, global MotionConfig reduced-motion enforcement, and performance-tier-gated StaggerGroup (`compact` & default)/MotionReveal cascades.',
    'lucide-react': 'Accessible SVG icon primitives across reading workbench and UI dialogs.',
    next: 'Next.js 16 App Router full-stack framework with React Server Components and Turbopack.',
    react: 'React 19 declarative component and rendering engine.',
    'react-dom': 'DOM renderer for React 19.',
    'tailwind-merge': 'Deterministic conflict resolution for Tailwind utility classes with custom shadow groups.',
    zustand: 'Lightweight client-side persistent state stores (IndexedDB, localStorage, outbox reconciliation).',

    // DevDependencies
    '@babel/parser': 'Babel parser generating ESTree AST for living documentation and architectural analysis.',
    '@babel/traverse': 'AST node traversal for programmatic dependency graph and import/export extraction.',
    '@tailwindcss/postcss': 'PostCSS integration for Tailwind CSS v4 Oxide compilation.',
    '@testing-library/jest-dom': 'Custom DOM matchers for accessible assertion verification.',
    '@testing-library/react': 'Framework-agnostic React component testing verifying authentic user journeys.',
    '@testing-library/user-event': 'Simulates authentic pointer and keyboard interactions in test suites.',
    '@types/node': 'TypeScript definitions for Node.js runtime and standard library APIs.',
    '@types/react': 'TypeScript definitions for React 19 core primitives.',
    '@types/react-dom': 'TypeScript definitions for React DOM.',
    '@vitejs/plugin-react': 'Fast React transform plugin for Vitest test execution.',
    '@vitest/coverage-v8': 'Native V8 code coverage provider enforcing tiered 95/95/92/85% test thresholds.',
    '@vitest/ui': 'Interactive graphical browser interface for Vitest execution.',
    concurrently: 'Parallel task orchestration for dev servers, watchers, and browser launchers.',
    eslint: 'Pluggable static analysis linter enforcing code quality and type safety.',
    'eslint-config-next': 'Next.js 16 ESLint ruleset enforcing App Router, Core Web Vitals, and TypeScript standards.',
    husky: 'Git hooks orchestration gating pre-commit verification.',
    jsdom: 'Headless browser DOM environment for Node.js Vitest test execution.',
    knip: 'Static analysis auditor detecting unused dependencies, dead exports, and orphaned files.',
    msw: 'Mock Service Worker v3 intercepting network requests for isolated deterministic testing.',
    postcss: 'CSS transformer tool for Tailwind CSS v4 processing.',
    tailwindcss: 'Utility-first CSS framework v4 with Oxide compiler engine.',
    typescript: 'Static type system verifying strict compile-time safety (zero any).',
    vitest: `Fast Vite-native test runner executing all ${totalSuites} unit and integration suites.`,
  };

  const overridePurposeMap = {
    'minimatch@^10.0.0':
      'Supply-chain override upgrading transitive minimatch 10.x in @typescript-eslint/typescript-estree to ^11.0.10 to remediate GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4.',
    'minimatch@^11.0.0':
      'Supply-chain override upgrading transitive minimatch 11.x in eslint and @typescript-eslint/typescript-estree to ^11.0.10 to remediate GHSA-cf2h-pxjq-68xw (Dependabot #10).',
    'semver@^6.0.0':
      'Supply-chain override upgrading transitive semver 6.x in eslint-config-next dev dependencies (eslint-plugin-import, eslint-plugin-react, @babel/core, node-exports-info) to ^6.3.2 to remediate GHSA-rfgr-cjwv-66j6.',
    'semver@^7.0.0':
      'Supply-chain override upgrading transitive semver 7.x in is-bun-module (eslint-config-next dev tree) to ^7.8.6 to remediate GHSA-rfgr-cjwv-66j6.',
  };

  if (pkg.dependencies) {
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      packages.push({
        name,
        version,
        tier: 'Production Runtime',
        purpose: purposeMap[name] || 'Production runtime library.',
      });
    }
  }

  if (pkg.devDependencies) {
    for (const [name, version] of Object.entries(pkg.devDependencies)) {
      packages.push({
        name,
        version,
        tier: 'Development & AST Tooling',
        purpose: purposeMap[name] || 'Development or verification tooling.',
      });
    }
  }

  if (pkg.overrides) {
    for (const [name, version] of Object.entries(pkg.overrides)) {
      const formattedVersion =
        version && typeof version === 'object'
          ? Object.entries(version)
              .map(([subPkg, subVer]) => `${subPkg}: ${subVer}`)
              .join(', ')
          : version;
      packages.push({
        name,
        version: formattedVersion,
        tier: 'Supply-Chain Security Override',
        purpose: overridePurposeMap[name] || purposeMap[name] || 'Dependency security override.',
      });
    }
  }

  return {
    engines: pkg.engines || { node: '>=24.0.0', npm: '>=10.0.0' },
    packages,
  };
}

function getSecurityPluginRuleCount() {
  try {
    const securityPlugin = require('./eslint-rules/bookarium-security');
    const rulesObj =
      (securityPlugin && (securityPlugin.rules || securityPlugin.bookariumSecurityPlugin?.rules)) || {};
    return Object.keys(rulesObj).length || 9;
  } catch {
    return 9;
  }
}

function formatContractScopeDescription(rawScope) {
  if (typeof rawScope !== 'string') return '';
  return rawScope
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(?<!\\)\|/g, '\\|')
    .trim();
}

function buildContractScopeMap(srcDirPath = srcDir, rootDirPath = rootDir) {
  const catalog = extractBehavioralContractsCatalog(srcDirPath, rootDirPath);
  const scopeByFile = new Map();
  for (const entry of catalog?.modules || []) {
    const formatted = formatContractScopeDescription(entry?.moduleContract?.scope);
    if (entry?.file && formatted) {
      scopeByFile.set(entry.file, formatted);
    }
  }
  return scopeByFile;
}

function formatAstNodeApis(graphNode, meta) {
  const deps = Array.from(
    new Set([
      ...(graphNode?.externalRequires || []),
      ...(graphNode?.requires || []),
      ...(graphNode?.dataRequires || []),
    ])
  ).sort(compareCodepoint);
  const base =
    deps.length > 0
      ? deps.map((d) => `\`${d}\``).join(', ')
      : '_Zero external dependencies_';
  return meta?.nodeApisNote ? `${base} ${meta.nodeApisNote}` : base;
}

function extractNodeScriptsCatalog(
  rootDirPath = rootDir,
  contractScopeByFile = null,
  scriptsGraph = null
) {
  const scopeMap =
    contractScopeByFile || buildContractScopeMap(path.join(rootDirPath, 'src'), rootDirPath);
  const graphNodesMap =
    scriptsGraph?.nodesMap || analyzeScriptsDependencyGraph(rootDirPath).nodesMap;
  const securityRuleCount = getSecurityPluginRuleCount();
  const spec = rootDirPath === rootDir ? runtimeSpec : extractRuntimeSpecConstants(rootDirPath);
  const { coverageThresholds } = spec;
  // All script keys are preserved here for `preferredOrder`, `npmCommand`, and fallback prose;
  // `nodeApis` is derived automatically from `analyzeScriptsDependencyGraph` AST `require(...)` calls.
  const scriptMetaMap = {
    'scripts/verify-build.js': {
      name: 'verify-build.js',
      npmCommand: '`npm run verify` & `npm run verify:build`',
    },
    'scripts/eslint-rules/bookarium-security.js': {
      name: 'eslint-rules/bookarium-security.js',
      npmCommand: '`npm run lint` & `npm run security:audit`',
    },
    'scripts/eslint-rules/security-taint-helpers.js': {
      name: 'eslint-rules/security-taint-helpers.js',
      npmCommand: '_Internal AST Security & Taint Helper Library_',
    },
    'scripts/lib/ast-parser.js': {
      name: 'lib/ast-parser.js',
      npmCommand: '_Internal Generator Engine_',
    },
    'scripts/lib/cli-common.js': {
      name: 'lib/cli-common.js',
      npmCommand: '_Internal Shared CLI Utilities (TIER_4)_',
    },
    'scripts/lib/mermaid-validator.js': {
      name: 'lib/mermaid-validator.js',
      npmCommand: '_Internal Mermaid Diagram Linter_',
    },
    'scripts/lib/schema-workflow-parser.js': {
      name: 'lib/schema-workflow-parser.js',
      npmCommand: '_Internal SQL DDL & YAML Workflow Parser_',
    },
    'scripts/lib/architecture/diagrams.js': {
      name: 'lib/architecture/diagrams.js',
      npmCommand: '_Internal Mermaid Diagram Builder Library_',
    },
    'scripts/lib/architecture/doc-syncers.js': {
      name: 'lib/architecture/doc-syncers.js',
      npmCommand: '_Internal Cross-Doc Markdown Syncer Library_',
    },
    'scripts/lib/sast-validators.js': {
      name: 'lib/sast-validators.js',
      npmCommand: '_Internal SAST Validator Library_',
    },
    'scripts/generate-architecture-matrix.js': {
      name: 'generate-architecture-matrix.js',
      npmCommand: '`npm run matrix:generate` (in `docs:sync`)',
      responsibility:
        `Programmatically compiles content-idempotent docs/ARCHITECTURE.md (hub TOC + Diagram 1), docs/CODEBASE_MAP.md, plus 7 modular subsystem specs under docs/architecture/*.md (Diagrams 2–20 & AST topology), README.md executive diagrams, SECURITY.md (\`<!-- BEGIN:security-architecture -->\`), docs/GITHUB_ACTIONS.md tables, and docs/PIPELINE_GUIDE.md CI steps directly from source AST, ESLint security rules (${securityRuleCount} rules), stateless SAST exports, SQL RLS schemas, Node.js packages, dynamic workflow counts, Pass 3 thresholds (${coverageThresholds.lines}/${coverageThresholds.statements}/${coverageThresholds.functions}/${coverageThresholds.branches}%), and CLI automation scripts.`,
    },
    'scripts/generate-changelog.js': {
      name: 'generate-changelog.js',
      npmCommand: '`npm run changelog:generate` (in `docs:sync`)',
      responsibility:
        'Compiles content-idempotent CHANGELOG.md from optional `UNRELEASED` plus `ACTIVE_RELEASES` and archived historical entries in `scripts/data/releases-archive.json`, and synchronizes package.json, package-lock.json, SECURITY.md, and README.md Latest Release section (6 total versioned files including CHANGELOG.md and ROADMAP.md).',
    },
    'scripts/cut-release.js': {
      name: 'cut-release.js',
      npmCommand: '`npm run release:cut`',
      responsibility:
        'Deterministic SemVer release-cut CLI rolling `UNRELEASED` bullets into `ACTIVE_RELEASES[0]` (`--auto`, `patch`, `minor`, or `major`), archiving overflow entries into `scripts/data/releases-archive.json`, and synchronizing versioned release files without running git subprocesses.',
    },
    'scripts/generate-parser-docs.js': {
      name: 'generate-parser-docs.js',
      npmCommand: '`npm run docs:parser` (in `docs:sync`)',
      responsibility:
        'Analyzes `src/lib/gutenberg/*.ts`, `src/lib/epub/epub-reader.ts`, `src/lib/epub/epub-pagination.ts`, and `src/lib/epub/export-rich-formats.ts` AST (excluding `@module`/`@scope` contract tags) to generate content-idempotent living `docs/GUTENBERG_PARSER.md`.',
    },
    'scripts/generate-contracts-docs.js': {
      name: 'generate-contracts-docs.js',
      npmCommand: '`npm run docs:contracts` (in `docs:sync`)',
      responsibility:
        'Compiles content-idempotent docs/SYSTEM_CONTRACTS.md hub + 6 modular docs/contracts/*.md layer slices with OS-independent codepoint ordering from Babel AST `@scope`, `@invariant`, `@rationale`, and linked `@adr` JSDoc annotations, Tier-1..Tier-4 protection badges, blast-radius callers, cross-boundary touchpoints (`Helpers` for CLI scripts), and co-located test contracts across `src/`, `scripts/`, `next.config.ts`, and `public/sw.js`.',
    },
    'scripts/generate-quality-report.js': {
      name: 'generate-quality-report.js',
      npmCommand: '`npm run audit:quality`, `npm run report` (in `docs:sync`)',
      responsibility:
        'Collects test coverage, suite catalogs, ADR & protected-contract counts, and ESLint/Knip metrics, synchronizes 9 README.md stack/engine version badges (`Next.js`, `React`, `TypeScript`, `Tailwind CSS`, `TanStack Query`, `Zustand`, `Framer Motion`, `Node.js`, `MSW`) from `package.json`, and generates docs/QUALITY_AUDIT_REPORT.md and docs/quality-audit-results.json.',
    },
    'scripts/generate-roadmap.js': {
      name: 'generate-roadmap.js',
      npmCommand: '`npm run roadmap:generate` (in `docs:sync`)',
      responsibility:
        'Evaluates `ROADMAP_MILESTONES` file-existence/content guards and active changelog/ADR context to generate content-idempotent living ROADMAP.md with 0% drift.',
    },
    'scripts/generate-pwa-icons.js': {
      name: 'generate-pwa-icons.js',
      npmCommand: '`node scripts/generate-pwa-icons.js`',
      responsibility:
        'Compiles standards-compliant 32-bit RGBA binary multi-resolution .ico (16, 32, 48) and vector squircle PWA icons with alpha anti-aliasing.',
    },
    'scripts/sync-gutenberg-catalog.js': {
      name: 'sync-gutenberg-catalog.js',
      npmCommand: '`npm run catalog:sync`',
    },
    'scripts/lib/gutenberg-rsync.js': {
      name: 'lib/gutenberg-rsync.js',
      npmCommand: '_Internal Shared PG rsync Helper_',
    },
    'scripts/lib/cli-progress.js': {
      name: 'lib/cli-progress.js',
      npmCommand: '_Internal Shared Progress Telemetry_',
    },
    'scripts/lib/r2-sigv4.js': {
      name: 'lib/r2-sigv4.js',
      npmCommand: '_Internal Shared R2 SigV4 Module_',
    },
    'scripts/scan-r2-content.js': {
      name: 'scan-r2-content.js',
      npmCommand: '`npm run r2:scan` / `r2-content-scan.yml`',
    },
    'scripts/sync-r2-assets.js': {
      name: 'sync-r2-assets.js',
      npmCommand: '`npm run r2:sync`',
    },
    'scripts/ingest-catalog.js': {
      name: 'ingest-catalog.js',
      npmCommand: '`npm run catalog:ingest`',
    },
    'scripts/ingest-translations.js': {
      name: 'ingest-translations.js',
      npmCommand: '`npm run translations:sync`',
    },
    'scripts/sync-featured-quotes.js': {
      name: 'sync-featured-quotes.js',
      npmCommand: '`npm run quotes:sync`',
    },
    'scripts/purge-vercel-cache.js': {
      name: 'purge-vercel-cache.js',
      npmCommand: 'CLI / CI Workflow Step',
      nodeApisNote: '(`$GITHUB_STEP_SUMMARY`)',
    },
    'scripts/approval-gate.js': {
      name: 'approval-gate.js',
      npmCommand: '`npm run gate:approve`',
    },
    'scripts/plan-impact.js': {
      name: 'plan-impact.js',
      npmCommand: '`npm run plan:impact`',
    },
    'scripts/open-browser.js': {
      name: 'open-browser.js',
      npmCommand: '`npm run dev:open`',
      responsibility:
        'Cross-platform development utility validating local loopback URLs (`sanitizeLocalDevUrl` enforcing origin + strict `/[A-Za-z0-9/_.-]*` paths without query/hash/credentials) and launching `explorer.exe`/`open`/`xdg-open` cleanly via shell-free `spawn(..., { shell: false })`.',
    },
    'scripts/lib/ast/dependency-graph.js': {
      name: 'lib/ast/dependency-graph.js',
      npmCommand: '_Internal AST Dependency Graph Library_',
    },
    'scripts/lib/ast/runtime-spec-extractor.js': {
      name: 'lib/ast/runtime-spec-extractor.js',
      npmCommand: '_Internal AST Runtime Spec Library_',
    },
    'scripts/lib/ast/architecture-catalogs.js': {
      name: 'lib/ast/architecture-catalogs.js',
      npmCommand: '_Internal AST Architecture Catalogs Library_',
    },
    'scripts/lib/ast/contracts-catalog.js': {
      name: 'lib/ast/contracts-catalog.js',
      npmCommand: '_Internal AST Contracts Catalog Library_',
    },
    'scripts/lib/ast/cross-boundary-coupling.js': {
      name: 'lib/ast/cross-boundary-coupling.js',
      npmCommand: '_Internal AST Cross-Boundary Coupling Library_',
    },
    'scripts/lib/sast/ast-utils.js': {
      name: 'lib/sast/ast-utils.js',
      npmCommand: '_Internal SAST AST Primitives Library_',
    },
    'scripts/lib/sast/supply-chain-and-workflows.js': {
      name: 'lib/sast/supply-chain-and-workflows.js',
      npmCommand: '_Internal SAST Supply-Chain & Workflows Library_',
    },
    'scripts/lib/sast/headers-csp-and-sw.js': {
      name: 'lib/sast/headers-csp-and-sw.js',
      npmCommand: '_Internal SAST Headers, CSP & SW Library_',
    },
    'scripts/lib/sast/runtime-boundaries.js': {
      name: 'lib/sast/runtime-boundaries.js',
      npmCommand: '_Internal SAST Runtime Boundaries Library_',
    },
    'scripts/lib/sast/doc-and-legal-parity.js': {
      name: 'lib/sast/doc-and-legal-parity.js',
      npmCommand: '_Internal SAST Doc & Legal Parity Library_',
    },
    'scripts/lib/verify/pass05-secret-scanner.js': {
      name: 'lib/verify/pass05-secret-scanner.js',
      npmCommand: '_Internal Pass 0.5 Secret & Boundary Scanner Library_',
    },
    'scripts/lib/verify/sql-security-validator.js': {
      name: 'lib/verify/sql-security-validator.js',
      npmCommand: '_Internal Pass 5/Pillar 6 SQL Validator Library_',
    },
    'scripts/lib/verify/live-server-probe.js': {
      name: 'lib/verify/live-server-probe.js',
      npmCommand: '_Internal Pass 7 Loopback Probe Library_',
    },
    'scripts/lib/verify/pass5-schema-and-graph.js': {
      name: 'lib/verify/pass5-schema-and-graph.js',
      npmCommand: '_Internal Pass 5 Gates 1–5 Library_',
    },
    'scripts/lib/verify/pass5-docs-and-architecture.js': {
      name: 'lib/verify/pass5-docs-and-architecture.js',
      npmCommand: '_Internal Pass 5 Gate 6 Library_',
    },
    'scripts/lib/verify/pass5-release-and-freshness.js': {
      name: 'lib/verify/pass5-release-and-freshness.js',
      npmCommand: '_Internal Pass 5 Gates 7–8 Library_',
    },
    'scripts/lib/architecture/slice-builders.js': {
      name: 'lib/architecture/slice-builders.js',
      npmCommand: '_Internal Architecture Slice Builder Library_',
    },
    'scripts/eslint-rules/network-and-redirect-rules.js': {
      name: 'eslint-rules/network-and-redirect-rules.js',
      npmCommand: '_Internal ESLint Network & Redirect Rules Library_',
    },
    'scripts/eslint-rules/dom-exec-and-taint-rules.js': {
      name: 'eslint-rules/dom-exec-and-taint-rules.js',
      npmCommand: '_Internal ESLint DOM, Exec & Taint Rules Library_',
    },
    'scripts/eslint-rules/boundary-policy-and-test-rules.js': {
      name: 'eslint-rules/boundary-policy-and-test-rules.js',
      npmCommand: '_Internal ESLint Boundary, Policy & Test Rules Library_',
    },
    'scripts/lib/catalog/rdf-csv-parsers.js': {
      name: 'lib/catalog/rdf-csv-parsers.js',
      npmCommand: '_Internal Catalog RDF/CSV Parsers Library_',
    },
    'scripts/lib/catalog/snapshot-cache.js': {
      name: 'lib/catalog/snapshot-cache.js',
      npmCommand: '_Internal Catalog Snapshot Cache Library_',
    },
    'scripts/lib/catalog/taxonomy-aggregator.js': {
      name: 'lib/catalog/taxonomy-aggregator.js',
      npmCommand: '_Internal Catalog Taxonomy Aggregator Library_',
    },
    'scripts/lib/catalog/format-reconciler.js': {
      name: 'lib/catalog/format-reconciler.js',
      npmCommand: '_Internal Catalog Format Reconciler Library_',
    },
    'scripts/lib/r2-sync-state.js': {
      name: 'lib/r2-sync-state.js',
      npmCommand: '_Internal R2 Sync State Library_',
    },
    'scripts/lib/r2-delta-planner.js': {
      name: 'lib/r2-delta-planner.js',
      npmCommand: '_Internal R2 Delta Planner Library_',
    },
    'scripts/lib/r2-sync-reporting.js': {
      name: 'lib/r2-sync-reporting.js',
      npmCommand: '_Internal R2 Sync Reporting Library_',
    },
    'scripts/lib/quotes/quote-extractor.js': {
      name: 'lib/quotes/quote-extractor.js',
      npmCommand: '_Internal Quotes Extractor Library_',
    },
    'scripts/lib/quotes/quote-pool-window.js': {
      name: 'lib/quotes/quote-pool-window.js',
      npmCommand: '_Internal Quotes Pool Window Library_',
    },
    'scripts/lib/quotes/quote-reporting.js': {
      name: 'lib/quotes/quote-reporting.js',
      npmCommand: '_Internal Quotes Reporting Library_',
    },
  };

  const preferredOrder = Object.keys(scriptMetaMap);
  const discoveredFiles = new Set(collectScriptFiles(rootDirPath).map((entry) => entry.rel));

  const orderedFiles = Array.from(discoveredFiles)
    .filter((f) => fs.existsSync(path.join(rootDirPath, f)))
    .sort((a, b) => {
      const ia = preferredOrder.indexOf(a);
      const ib = preferredOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

  return orderedFiles.map((fileRel) => {
    const meta = scriptMetaMap[fileRel];
    const scopeDesc = scopeMap.get(fileRel);
    const nodeApis = formatAstNodeApis(graphNodesMap.get(fileRel), meta);
    if (meta) {
      return {
        file: fileRel,
        name: meta.name,
        npmCommand: meta.npmCommand,
        nodeApis,
        responsibility: scopeDesc || meta.responsibility || 'Node.js automation or maintenance script.',
      };
    }
    return {
      name: fileRel.replace(/^scripts\//, ''),
      file: fileRel,
      npmCommand: '_Node.js Script_',
      nodeApis,
      responsibility: scopeDesc || 'Node.js automation or maintenance script.',
    };
  });
}

function extractWorkspaceConfigAndGovernanceCatalog(rootDirPath, suiteCounts = {}) {
  const nodeSuites = suiteCounts.nodeSuites ?? 136;
  const jsdomSuites = suiteCounts.jsdomSuites ?? 320;
  const candidates = [
    {
      name: 'next.config.ts',
      file: 'next.config.ts',
      layer: 'Next.js 16 Build, Rewrites & OWASP Headers',
      responsibility:
        'Configures Next.js 16 App Router (`poweredByHeader: false`, `experimental.globalNotFound: true`), tightened image remote patterns (`remotePatterns: []` — zero external PG hosts), strict zero-`\'unsafe-inline\'` fallback `script-src` CSP on `/(.*)` (`worker-src \'self\' blob:`, `style-src \'self\' \'unsafe-inline\'`, `font-src \'self\' data:`, `img-src \'self\' data: blob:` paired with per-request `\'nonce-...\' \'strict-dynamic\'` document CSP in `src/proxy.ts`), path-scoped `publicIsrCspHeader` (`script-src \'self\' \'unsafe-inline\'`, zero prod `\'unsafe-eval\'`) strictly across the 6 zero-auth `(public)` ISR discovery hub prefixes, clean path Edge rewrites (`/catalog`, `/bookshelf`, `/notebook`, `/bookmarks`, plus legacy `/favorites` alias opening Bookshelf\'s virtual `Favorites` shelf -> `/`), `/auth/verify` (`Cache-Control: no-store, max-age=0`, `Referrer-Policy: no-referrer`), static `/og/site.png` Edge headers (`CORP: cross-origin`, `max-age=86400, s-maxage=604800, swr=86400`), and all 7 mandatory OWASP HTTP security headers (`Content-Security-Policy` with `object-src \'none\'`, `frame-ancestors \'none\'`, and production `unsafe-eval` stripping, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, plus `X-DNS-Prefetch-Control: on`).',
    },
    {
      name: 'vercel.json',
      file: 'vercel.json',
      layer: 'Edge Deployment & Datacenter Pinning',
      responsibility:
        'Pins serverless function execution to `dub1` (Dublin / EU-West) co-located with Supabase `eu-west-1` on Vercel Fluid Compute defaults with `maxDuration: 30` across `/api/**/*.ts` (overridden to `15s` in `/api/books/translations`), and configures `ignoreCommand` to skip redundant preview builds on `dependabot/*` branches.',
    },
    {
      name: 'tsconfig.json',
      file: 'tsconfig.json',
      layer: 'TypeScript 5.9 Strict Compiler Config',
      responsibility:
        'Enforces `strict: true`, `noEmit: true`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, and `@/* -> ./src/*` path aliases across all source and test files.',
    },
    {
      name: 'tailwind.config.ts',
      file: 'tailwind.config.ts',
      layer: 'Editorial Design System & Theme Tokens',
      responsibility:
        'Defines Booksaw editorial color variables (`background`, `foreground`, `primary`, `card`, `popover`, `secondary`, `muted`, `accent`, `booksaw`, `shelf`), serif/sans/mono font stacks, `shadow-booksaw` / `shadow-shelf` / `shadow-modern` depth shadows, and `pulse-subtle` / `theme` animation utilities paired with keyframes in `src/app/globals.css`.',
    },
    {
      name: 'postcss.config.mjs',
      file: 'postcss.config.mjs',
      layer: 'Tailwind CSS v4 Oxide PostCSS Pipeline',
      responsibility:
        'Registers `@tailwindcss/postcss` v4 Oxide compiler plugin for zero-runtime CSS generation.',
    },
    {
      name: 'src/app/globals.css',
      file: 'src/app/globals.css',
      layer: 'Global Theme Palettes, View Slide & 3D Book Physics CSS',
      responsibility: GLOBALS_CSS_DESCRIPTION,
    },
    {
      name: 'eslint.config.mjs',
      file: 'eslint.config.mjs',
      layer: `ESLint 10 Flat Config, Zero-Any & ${getSecurityPluginRuleCount()}-Rule AST Security Gate`,
      responsibility:
        `Enforces \`eslint-config-next/core-web-vitals\`, \`eslint-config-next/typescript\`, strict \`@typescript-eslint/no-explicit-any: "error"\`, and the in-repo \`bookarium-security\` AST & intra-procedural taint plugin (${getSecurityPluginRuleCount()} rules) across \`src/**\`, \`public/sw.js\` (ignoring only \`public/icons/**\`), and \`scripts/**/*.{js,cjs}\` with \`--max-warnings 0\`.`,
    },
    {
      name: 'knip.json',
      file: 'knip.json',
      layer: 'Dead Code & Orphan Dependency Auditor',
      responsibility:
        'Configures Knip 6 project globs (`src/**/*.{ts,tsx,css}`), ignored dependency hints (`sharp`), and script rules to guarantee zero unused files, zero dead exports, and zero orphan dependencies in Pass 6.',
    },
    {
      name: 'vitest.config.mts',
      file: 'vitest.config.mts',
      layer: 'Vitest Runner & Tiered V8 Coverage Gate (95/95/92/85)',
      responsibility:
        `Configures dual-project Vitest 5 execution over a shared Vite server (\`node\` project for \`${nodeSuites}\` pure-domain/API/script suites via \`src/test/setup-node.ts\` + \`jsdom\` 31 project for \`${jsdomSuites}\` DOM/React suites via \`src/test/setup.ts\`), environment-aware \`maxWorkers\` (\`4\` in CI / capped at \`8\` locally), and hard V8 coverage thresholds (\`lines: 95%\`, \`statements: 95%\`, \`functions: 92%\`, \`branches: 85%\`).`,
    },
    {
      name: '.husky/pre-commit',
      file: '.husky/pre-commit',
      layer: 'Git Pre-Commit Quality & Approval Gate',
      responsibility:
        'Executes `node scripts/approval-gate.js` and `node scripts/verify-build.js` under strict shell-bypass checks (`validatePreCommitHookContent`), then stages all synchronized release/doc/governance outputs prior to commit creation.',
    },
    {
      name: 'AGENTS.md & .agents/AGENTS.md',
      file: '.agents/AGENTS.md',
      layer: 'Enterprise Multi-Agent Governance Protocol',
      responsibility:
        'Canonical specification of Rules 0–10 (Approval-First Execution, Living AST Docs Co-Evolution, Zero-Bloat AST Truth, 95/95/92/85 Co-Located Testing, Public Domain Integrity, Conventional Commits, 7-Gateway Engine, ADRs, Secret Prevention, Idempotent RLS Schema Co-Evolution, and Full-Stack Scalability).',
    },
    {
      name: '.agents/hooks.json',
      file: '.agents/hooks.json',
      layer: 'Deterministic Hook Manifest Ledger',
      responsibility:
        'Machine-verified governance hook manifest defining `preCommit`, `prePush`, and `postBuild` npm command bindings validated by `scripts/approval-gate.js`.',
    },
    {
      name: 'LICENSE',
      file: 'LICENSE',
      layer: 'MIT Open-Source Licensing Mandate',
      responsibility:
        'Canonical MIT license governing all Bookarium source code and verified continuously by Pass 0.75 (Pillar 5) and Pass 5.',
    },
    {
      name: '.github/pull_request_template.md',
      file: '.github/pull_request_template.md',
      layer: 'GitHub Pull Request Verification Checklist',
      responsibility:
        'Structured PR review template enforcing architectural summary, co-located Vitest coverage (`>= 95%`), and 7-Gateway Pass verification.',
    },
    {
      name: '.github/dependabot.yml',
      file: '.github/dependabot.yml',
      layer: 'Automated Dependency Maintenance Config',
      responsibility:
        'Weekly Dependabot configuration monitoring npm packages and GitHub Actions versions for security patches and supply-chain freshness with a 3-day release `cooldown`.',
    },
    {
      name: '.github/ISSUE_TEMPLATE/bug_report.yml',
      file: '.github/ISSUE_TEMPLATE/bug_report.yml',
      layer: 'Version-Synced Issue Intake Form (Bug Report)',
      responsibility:
        'Structured YAML issue form with quoted environment choices, `Affected Area / View`, platform-agnostic/orientation-agnostic defaults, and automatic `RELEASES[0].version` (`e.g. vX.Y.Z`) sync during `npm run docs:sync`.',
    },
    {
      name: '.github/ISSUE_TEMPLATE/feature_request.yml',
      file: '.github/ISSUE_TEMPLATE/feature_request.yml',
      layer: 'Public-Domain Aligned Feature Intake Form',
      responsibility:
        'Structured proposal form (`Proposal Category`, expanded domains including Global UI, `/account`, Collections, and CI/Docs) guarding end-user keyless reading, offline-first PWA, self-hosted Cloudflare R2, and Project Gutenberg compliance boundaries.',
    },
    {
      name: '.github/ISSUE_TEMPLATE/good_first_issue.yml',
      file: '.github/ISSUE_TEMPLATE/good_first_issue.yml',
      layer: 'Contributor Onboarding Issue Template',
      responsibility:
        'Curated starter-task template spanning UI, state, Supabase/API routes, tests, and docs while enforcing the `95%` V8 coverage floor.',
    },
    {
      name: '.github/ISSUE_TEMPLATE/config.yml',
      file: '.github/ISSUE_TEMPLATE/config.yml',
      layer: 'GitHub Issue Chooser Configuration',
      responsibility:
        'Enforces structured intake (`blank_issues_enabled: false`) across all repository issue workflows.',
    },
    {
      name: '.github/FUNDING.yml',
      file: '.github/FUNDING.yml',
      layer: 'Open-Source Sponsorship Manifest',
      responsibility:
        'Declares optional maintainer patronage metadata to support hosting infrastructure without affecting Bookarium\'s 100% free, zero-API-key reader experience.',
    },
    {
      name: '.github/assets/README.md',
      file: '.github/assets/README.md',
      layer: 'Documentation & Showcase Visual Index',
      responsibility:
        'Documents static showcase screenshots and brand banners referenced by root GitHub documentation.',
    },
  ];

  return candidates.filter((c) => fs.existsSync(path.join(rootDirPath, c.file)));
}

function extractRepositoryTopologyAndDocsCatalog(rootDirPath, counts = {}) {
  const decisionsCorpus = loadDecisionsCorpus(rootDirPath);
  const adrCount = decisionsCorpus.adrCount || 88;
  const adrRangeEnd = decisionsCorpus.latestAdrId || `ADR-${String(adrCount).padStart(3, '0')}`;

  const directories = [
    { path: 'src/app/', role: 'Next.js 16 App Router dual root layouts (`(app)` dynamic strict-nonce shell with persistent `<AppShellChromeProvider />` & `<Navbar />` + `(public)` 24h Edge-cached ISR shell), `/compendium` Reference Atlas, global 404/error boundaries (`global-not-found.tsx`, `global-error.tsx`), 13 `(public)` ISR discovery hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/[code]`), metadata routes (`manifest.ts`, `robots.ts`, `sitemap.ts`), global providers (`providers.tsx`), edge/crawler asset handlers (`/covers/[file]`, `/og/books/[file]`), and serverless API route handlers (`/api/books/**`, `/api/profiles/**`, `/auth/callback`).' },
    { path: 'src/components/', role: `${counts.componentCount || 179} production React 19 UI components & motion config primitives organized across \`account/\` (incl. \`symposium/\`), \`accolades/\`, \`auth/\`, \`bookshelf/\`, \`compendium/\`, \`layout/\`, \`motion/\`, \`presentation/\` (including \`bookshelf/\`, \`notebook/\`), \`profile/\`, \`pwa/\`, \`reader/\`, \`share/\`, \`symposium/\`, and \`ui/\`, each paired with co-located \`*.test.{ts,tsx}\` suites.` },
    { path: 'src/stores/', role: `${counts.storeCount || 10} Zustand client-side state stores (\`useBookshelfStore\`, \`useReaderStore\`, \`useAuthStore\`, \`useFellowshipStore\`, \`useAnnotationStore\`, \`useAccoladesStore\`, \`useHabitsStore\`, \`useJurisdictionStore\`, \`usePreferencesStore\`, \`useThemeStore\`) with \`localStorage\` persistence and bi-directional Supabase cloud outbox synchronization.` },
    { path: 'src/hooks/', role: `${counts.hookCount || 49} custom React hooks organized into \`queries/\` (TanStack Query v5 data fetching), \`reader/\` (Web Speech TTS, session coordinates, gestures, worker AST, reading ledger), and root UI/network/copyright hooks (\`useHourlyClock\`, \`useNetworkStatus\`, \`useOfflineBooks\`, \`useBookCopyright\`, \`useCatalogFilters\`, \`useCollectionAutoHeal\`).` },
    { path: 'src/lib/', role: `${counts.utilityCount || 76} domain computational engines, App Router route helpers, and adapters covering Gutenberg AST segmentation/pagination/reflow (\`gutenberg/\`), bounded client-side EPUB/HTML-ZIP parsing, pure block pagination & cross-conversion (\`epub/\`: \`epub-reader.ts\`, \`epub-pagination.ts\`, \`export-rich-formats.ts\`), authoritative Supabase & bundled curated-fallback catalog resolution (\`catalog/\`: \`supabase-provider.ts\`, \`translation-cluster-index.ts\`, \`supabase-query-builder.ts\`, \`book-hydrator.ts\`, \`catalog-mappers.ts\`), shared LRU/coalescing & sync primitives (\`bounded-lru.ts\`, \`sync-primitives.ts\`), Satori OG PNG rendering (\`og-card-renderer.ts\`), isomorphic public sanctuary queries (\`public-profile-queries.ts\`), tab scrubbing (\`tab-scrubber.ts\`), Cloudflare R2 S3 SigV4 storage (\`r2-client.ts\`), Supabase SSR/browser clients (\`supabase/\`), multi-jurisdictional copyright (\`copyright-engine.ts\`), IndexedDB storage & cover LRU caching (\`offline-storage.ts\`, \`offline-cover-cache.ts\`), interval annotation partitioning & selection bounds (\`reader-annotator.ts\`, \`reader-selection-bounds.ts\`), pure reader session coordinates (\`reader-session-coordinates.ts\`), Compendium reference & author stats aggregation (\`compendium-utils.ts\`, \`compendium-author-stats.ts\`), cloud & cross-tab sync engines (\`bookshelf-outbox.ts\`, \`bookshelf-shelf-crud.ts\`, \`bookshelf-cloud-sync.ts\`, \`fellow-marginalia-sync.ts\`, \`fellowship-mutations.ts\`, \`reader-cloud-sync.ts\`, \`auth-profile-sync.ts\`, \`auth-credentials-actions.ts\`, \`preferences-cross-tab.ts\`), and co-located \`src/app/**\` server route utilities (\`metadata-cache.ts\`, \`cover-asset.ts\`, \`asset-renders.ts\`, \`reader-layout-utils.ts\`, \`profile-layout-utils.ts\`, \`profile-card-render.ts\`).` },
    { path: 'src/config/', role: `${counts.configCount || 13} centralized design token, routing, theme, language, era, literary quote, and ${counts.featuredHeroBookCount || runtimeSpec.featuredHeroBookCount}-masterwork curated anthology configuration modules.` },
    { path: 'src/types/', role: `${counts.typeCount || 4} canonical TypeScript type contract modules (\`book.types.ts\`, \`database.types.ts\`, \`catalog.types.ts\`, \`accolades.types.ts\`) defining zero-any domain and PostgreSQL row schemas.` },
    { path: 'src/workers/', role: 'Dedicated off-thread Web Worker (`gutenberg.worker.ts`) executing Gutenberg plain-text segmentation and virtual page layout calculations.' },
    { path: 'src/mocks/ & src/test/', role: 'Hermetic MSW v3 Node interception server (`server.ts`, `handlers.ts`, `handlers.test.ts`, fail-closed `handleUnhandledMswFrame` / `assertUnhandledMswFrameAllowed` / `handleUnhandledMswRequest`), dual-environment test bootstraps (`setup.ts` for JSDOM, `setup-node.ts` for pure-Node), and zero-`any` typed fixture factories (`factories.ts`).' },
    { path: 'public/', role: `Progressive Web App Service Worker (\`public/sw.js\` \`${counts.swVersionLabel || 'v10'}\`), static OpenGraph card (\`public/og/site.png\`), and multi-resolution soaring open book brand emblem icons (\`favicon.ico\`, \`icon.svg\`, \`public/icons/*.png\`).` },
    { path: 'supabase/', role: `Idempotent PostgreSQL schema (\`schema.sql\`) with ${counts.dbTableCount || 16} tables, ${counts.dbPolicyCount || 48} RLS policies, ${counts.dbFunctionCount || 19} functions/guards, and ${counts.dbIndexCount || 24} explicit indexes, plus offline SQL seeds (\`seed_books.sql\`, \`seed_translations.sql\`).` },
    { path: 'scripts/', role: `${counts.nodeScriptCount || 29} Node.js CLI automation, Babel AST documentation compilation, stateless SAST & custom ESLint security rules, 7-Gateway verification, Cloudflare R2 / Project Gutenberg \`rsync\` sync, Wikidata FRBR translation clustering, and featured quotes extraction modules, plus offline authority caches & archived release data (\`scripts/data/\`) and co-located CLI test suites — see the AST-compiled CLI Scripts Catalog below.` },
    { path: 'docs/', role: `Living architectural hub (\`ARCHITECTURE.md\`) + 7 modular subsystem docs in \`docs/architecture/\`, ${adrCount} Architecture Decision Records (\`DECISIONS.md\` Hub Index: ${decisionsCorpus.activeAdrs.length} active across ${decisionsCorpus.subDocs.length} slices in \`docs/decisions/\` + ${decisionsCorpus.archivedAdrs.length} archived in \`docs/decisions/archive/\`), AST-compiled parser & behavioral contract specifications (\`GUTENBERG_PARSER.md\`, \`SYSTEM_CONTRACTS.md\` + 6 slices in \`docs/contracts/\`), 1-page subsystem routing index (\`CODEBASE_MAP.md\`), CI/CD runbook (\`PIPELINE_GUIDE.md\`), GitHub Actions operator runbook (\`GITHUB_ACTIONS.md\`), infrastructure tiers & platform guardrails guide (\`INFRASTRUCTURE.md\`), and live 7-Gateway quality telemetry (\`QUALITY_AUDIT_REPORT.md\`, \`quality-audit-results.json\`).` },
    { path: '.github/workflows/ & .husky/', role: 'Automated GitHub Actions CI/CD, security scanning & release publisher (`ci.yml`, `codeql.yml`, `dependency-review.yml`, `release.yml`, all 40-char commit-SHA pinned), unified Sunday sequential catalog/R2/translation/quote ingestion (`catalog-sync.yml` with permanent `catalog-cache` GitHub Release snapshot & `quote-diff.json` handoff), automated `catalog-cache` Git tag advancement (`catalog-tag-sync.yml`), on-demand manual maintenance, R2 backfill, R2 content scan & cache purge workflows (`r2-sync.yml`, `r2-content-scan.yml`, `translations-sync.yml`, `quotes-sync.yml`, `cache-purge.yml`), GitHub collaboration/automation templates (`ISSUE_TEMPLATE/*.yml`, `pull_request_template.md`, `dependabot.yml`, `FUNDING.yml`, `.github/assets/README.md`), plus Husky pre-commit quality gates.' },
  ];

  let auditTotals = { suites: counts.totalSuites || 456, tests: '3,778' };
  const auditJsonPath = path.join(rootDirPath, 'docs', 'quality-audit-results.json');
  if (fs.existsSync(auditJsonPath)) {
    try {
      const parsedAudit = JSON.parse(fs.readFileSync(auditJsonPath, 'utf8'));
      const summary = parsedAudit?.testSummary || parsedAudit?.testCatalog;
      if (summary?.totalSuites && summary?.totalTests) {
        auditTotals = {
          suites: summary.totalSuites,
          tests: Number(summary.totalTests).toLocaleString('en-US'),
        };
      }
    } catch {
      // Fallback to default counts
    }
  }

  let maxMilestoneIdx = 11;
  try {
    const { ROADMAP_MILESTONES } = require('./generate-roadmap');
    if (Array.isArray(ROADMAP_MILESTONES) && ROADMAP_MILESTONES.length > 0) {
      maxMilestoneIdx = ROADMAP_MILESTONES.length - 1;
    }
  } catch {
    // Fallback to default milestone count
  }

  const livingDocs = [
    { file: 'README.md', mode: 'Hybrid (Curated + Script-Synced)', generator: '`scripts/generate-architecture-matrix.js`, `scripts/generate-changelog.js`, & `scripts/generate-quality-report.js`', role: 'Primary project overview, system architecture diagrams, Supabase setup guide, and live test/coverage/release blocks.' },
    { file: 'docs/ARCHITECTURE.md', mode: '100% AST-Generated (Hub + `docs/architecture/` Slices)', generator: '`scripts/generate-architecture-matrix.js`', role: 'Modular 360° repository architecture suite: hub `docs/ARCHITECTURE.md` (Telemetry, End-to-End Diagram 1, Subsystem TOC & Gateway overview) linking 7 focused `docs/architecture/*.md` specifications housing Diagrams 2–20, event/state-flow bus, sequence workflows, SEO crawler/metadata routing, integration/failure/caching/env matrices, component/store/hook/utility/config/type catalogs, database schema & indexes, testing harness, and AST dependency topology.' },
    { file: 'docs/CODEBASE_MAP.md', mode: '100% AST-Generated', generator: '`scripts/generate-architecture-matrix.js` (`scripts/lib/architecture/doc-syncers.js`)', role: 'Compact 1-page subsystem routing index mapping all 12 core subsystems to entrypoints, core modules, DB tables/RPCs, diagrams, active ADRs, primary tests, and live AST layer counts.' },
    { file: 'docs/DECISIONS.md', mode: 'Active/Archive Hub Ledger (`docs/decisions/` + `archive/`)', generator: '`_Append-Only Ledger_ (Validated in Pass 5)`', role: `Active/Archive Hub Index + Decommissioned Decisions Ledger tracking ${decisionsCorpus.activeAdrs.length} canonical active ADRs in \`docs/decisions/*.md\` and ${decisionsCorpus.archivedAdrs.length} archived tombstones in \`docs/decisions/archive/*.md\` (ADR-001 through ${adrRangeEnd}).` },
    { file: 'docs/GUTENBERG_PARSER.md', mode: '100% AST-Generated', generator: '`scripts/generate-parser-docs.js`', role: 'Technical reference for Gutenberg plain-text segmentation, paragraph reflow, virtual pagination, passage extraction, standalone HTML5/EPUB 3 export pipelines, and rich `.epub`/`.html.zip` archive sanitization & cross-conversion (`src/lib/epub/`).' },
    { file: 'docs/SYSTEM_CONTRACTS.md', mode: '100% AST-Generated (Hub + `docs/contracts/` Slices)', generator: '`scripts/generate-contracts-docs.js`', role: 'Code-level `@scope`, `@invariant`, `@rationale`, and `@adr` behavioral contracts Hub linking 6 modular `docs/contracts/*.md` layer slices, AST blast radius, cross-boundary touchpoints, and priority contract queue across all `src/` and `scripts/` modules.' },
    { file: 'docs/QUALITY_AUDIT_REPORT.md', mode: '100% Telemetry-Generated', generator: '`scripts/generate-quality-report.js`', role: `Human-readable 7-Gateway audit summary, V8 coverage metrics, and collapsible catalog of all ${auditTotals.suites} test suites and ${auditTotals.tests} tests.` },
    { file: 'docs/quality-audit-results.json', mode: '100% Telemetry-Generated', generator: '`scripts/generate-quality-report.js`', role: 'Machine-readable JSON telemetry of all 7 gateway passes, coverage percentages, ESLint/Knip counts, and suite totals.' },
    { file: 'ROADMAP.md', mode: '100% AST-Generated', generator: '`scripts/generate-roadmap.js`', role: `Zero-drift product roadmap verifying feature completion directly against source files and AST patterns across Milestones 0–${maxMilestoneIdx}.` },
    { file: 'CHANGELOG.md', mode: '100% Script-Generated', generator: '`scripts/generate-changelog.js`', role: 'Chronological Keep a Changelog 1.0.0 & SemVer release ledger across all application versions.' },
    { file: 'docs/PIPELINE_GUIDE.md', mode: 'Curated Engineering Runbook', generator: '_Source-of-Truth Runbook_', role: 'Operational guide for the 7-Gateway Quality Engine, GitHub Actions workflows, and catalog/translation ingestion pipelines.' },
    { file: 'docs/GITHUB_ACTIONS.md', mode: 'Hybrid (Curated + Script-Synced)', generator: '`scripts/generate-architecture-matrix.js` & `scripts/generate-changelog.js` (Pass 5 Parity Verified)', role: `Complete trigger, schedule, permission, secret, workflow_dispatch input, immutable SHA pin, CI command, and local CLI parity reference for all ${counts.workflowCount || 11} \`.github/workflows/*.yml\` pipelines and Dependabot.` },
    { file: 'docs/INFRASTRUCTURE.md', mode: 'Curated Infrastructure & Hosting Guide', generator: '_Source-of-Truth Runbook (Pass 5 Parity Verified)_', role: 'Canonical reference for Mode 0–2 deployment profiles, approximate Free vs. Paid provider quotas (Vercel, Supabase, Cloudflare R2, GitHub Actions/Releases, Turnstile), and hard platform coding guardrails.' },
    { file: 'DEVELOPMENT.md & CONTRIBUTING.md', mode: 'Curated Contributor Guides', generator: '_Source-of-Truth Guides_', role: 'Local development environment setup, testing standards, and conventional commit protocols.' },
    { file: 'SECURITY.md & CODE_OF_CONDUCT.md', mode: 'Hybrid (`SECURITY.md` Script-Synced + `CODE_OF_CONDUCT.md` Policy)', generator: '`scripts/generate-architecture-matrix.js` & `scripts/generate-changelog.js` (`SECURITY.md`); Policy (`CODE_OF_CONDUCT.md`)', role: 'Vulnerability disclosure policy, AST-compiled OWASP defense-in-depth overview, and Contributor Covenant v2.1 standards.' },
    { file: 'AGENTS.md & .agents/AGENTS.md', mode: 'Immutable Agent Governance', generator: '_Canonical Agent Rules_', role: 'Master operational rules (Rules 0–10) governing human and AI multi-agent engineering in Bookarium.' },
  ].filter((d) => {
    const primaryFile = d.file.split(' ')[0];
    return fs.existsSync(path.join(rootDirPath, primaryFile));
  });

  return { directories, livingDocs };
}


const { buildArchitectureSlices } = require('./lib/architecture/slice-builders');

function generateMarkdown() {
  const graph = analyzeDependencyGraph(srcDir, rootDir);
  const circularHealth = detectCircularDependencies(graph);
  const layerViolations = detectLayerViolations(graph);
  const orphans = detectOrphanedModules(graph);
  const crossBoundary = extractCrossBoundaryCouplingCatalog(srcDir, rootDir);
  const scriptsGraph = analyzeScriptsDependencyGraph(rootDir);
  const components = extractComponentCatalog(graph);
  const stores = extractStoreCatalog(srcDir);
  const { routes, appPages, hooks } = extractApiAndHookCatalog(srcDir);
  const utilities = extractDomainUtilitiesCatalog(srcDir);
  const configs = extractConfigurationCatalog(srcDir);
  const typeDefs = extractTypeCatalog(srcDir);
  const swMeta = extractServiceWorkerMetadata(rootDir);
  const workers = extractWorkerCatalog(srcDir);
  const testHarness = extractTestHarnessCatalog(srcDir, rootDir);
  const harnessAstDeps = extractTestHarnessAstDependencies(rootDir, graph);
  const publicAssets = extractPublicAssetsCatalog(rootDir);
  const workspaceConfigs = extractWorkspaceConfigAndGovernanceCatalog(rootDir, {
    nodeSuites: testHarness.nodeSuites,
    jsdomSuites: testHarness.jsdomSuites,
  });
  const envCatalog = extractEnvironmentDependencyCatalog(rootDir, srcDir);
  const dbCatalog = extractDatabaseCatalog(rootDir);
  const contractScopeByFile = buildContractScopeMap(srcDir, rootDir);
  const nodeScripts = extractNodeScriptsCatalog(rootDir, contractScopeByFile, scriptsGraph);
  const workflowCatalog = extractWorkflowSpecCatalog(rootDir);
  const discoveredWorkflowCount = workflowCatalog.workflows.length;
  const repoTopology = extractRepositoryTopologyAndDocsCatalog(rootDir, {
    componentCount: components.length,
    storeCount: stores.length,
    hookCount: hooks.length,
    utilityCount: utilities.length,
    configCount: configs.length,
    typeCount: typeDefs.length,
    swVersionLabel: swMeta.versionLabel,
    dbTableCount: dbCatalog.tables.length,
    dbPolicyCount: dbCatalog.policyCount,
    dbFunctionCount: dbCatalog.functions.length,
    dbIndexCount: dbCatalog.indexes.length,
    nodeScriptCount: nodeScripts.length,
    workflowCount: discoveredWorkflowCount,
    totalSuites: testHarness.totalSuites,
    featuredHeroBookCount: runtimeSpec.featuredHeroBookCount,
  });

  const nodeEcosystem = extractNodeEcosystemCatalog(rootDir, testHarness.totalSuites);
  const timestamp = new Date().toISOString().split('T')[0];
  const diagrams = buildArchitectureDiagrams({
    runtimeSpec,
    swMeta,
    dbCatalog,
    securityRuleCount: getSecurityPluginRuleCount(),
    testHarness,
    componentCount: components.length,
  });

  let totalLinks = 0;
  for (const data of graph.values()) {
    totalLinks += data.imports.length;
  }


  const storeDescriptions = {};

  const signalMetaMap = {
    'CustomEvent:bookarium:offline-updated': {
      payload: '`CustomEvent<void>`',
      effect:
        'Re-enumerates IndexedDB keys/metadata (`useOfflineBooks`) and updates `Downloaded (N)` smart shelf & offline badges across mounted components.',
    },
    'CustomEvent:bookarium:offline-downloading': {
      payload: '`CustomEvent<{ bookId: number | null }>`',
      effect:
        'Synchronizes active download progress indicators across BookCard, BookmarkCard, BookshelfSpine, and DownloadDrawer.',
    },
    'CustomEvent:bookarium:auth-token-refreshed': {
      payload: '`CustomEvent<{ userId: string }>`',
      effect:
        'Bypasses the `60,000ms` `visibilitychange` throttle to re-trigger `syncAllStoresWithCloud(userId, { authMinSyncIntervalMs: 15_000 })` after background JWT `TOKEN_REFRESHED` recovery and refreshes active session IP/UA metadata when the Account Security tab is open.',
    },
    'CustomEvent:bookarium:book-link-copied': {
      payload: '`CustomEvent<{ bookId: string; url: string }>`',
      effect:
        'Synchronizes `Copied!` inline indicators and floating `CursorTooltip` feedback (`1,800ms`) across concurrent `[data-copy-book-id]` surfaces.',
    },
    'BroadcastChannel:bookarium-sessions-sync': {
      payload: '`{ type: "sessions-changed", userId, senderId }`',
      effect:
        'Synchronizes the Active Device Sessions list across open same-origin sibling tabs (filtering own `senderId` echoes) immediately after single-device revocation or Sign Out Other Devices.',
    },
  };

  const pageDescriptions = {
    'src/app/(public)/error.tsx': 'Route-level React Error Boundary for `(public)` ISR discovery hubs providing `rounded-3xl` recovery UI and catalog link.',
    'src/app/(public)/not-found.tsx': 'Editorial `rounded-3xl` 404 Not Found boundary for `(public)` discovery hubs linking back to `/genres` and `/`.',
    'src/app/(app)/loading.tsx': 'In-content App Router streaming loading boundary rendering the vector Bookarium crest with a 150ms delayed fade-in beneath the persistent `<AppShellChromeProvider />` (`<Navbar />`).',
    'src/app/globals.css': GLOBALS_CSS_DESCRIPTION,
    'src/app/(app)/error.tsx': 'Route-level React Error Boundary providing graceful `rounded-3xl` recovery UI, alert `AmbientSanctuaryGlow` wash, and diagnostic fallback.',
    'src/app/global-error.tsx': 'Root document-level React Error Boundary catching fatal top-level layout exceptions inside a `rounded-3xl` sanctuary card.',
    'src/app/(app)/not-found.tsx': 'Editorial `rounded-3xl` 404 Not Found boundary with warm `AmbientSanctuaryGlow` illumination and direct navigation back to the public domain catalog.',
    'src/app/(app)/read/[id]/page.tsx': 'Async Server Component validating bounded positive numeric book IDs via `parseStrictReaderBookId`, returning true HTTP `404` (`notFound()`) on invalid IDs or confirmed-missing Supabase records via layered `React.cache` `resolveReaderRequestBook`, resolving normalized `subjects`, `openingHook`, `primaryGenreHub` (`resolvePrimaryGenreHubForBook`), verified `primaryAuthorHub` & `collectionLinks`, `ssrTranslations` (filtered synchronously per `requestCountry` from sibling `bookarium-translation-index-v1` + `bookarium-reader-translation-books-v1` lookups alongside `bookarium-reader-book-v4`), and non-transition indexable `relatedBooks` (`fetchRelatedBooksForReader`), and hydrating interactive reading + collapsible SSR `"About This Edition"` links via `<BookReaderClient />`.',
    'src/app/(app)/account/layout.tsx': 'Server layout defining canonical metadata and robots noindex directives for the Scholar Account Hub.',
    'src/app/(app)/account/page.tsx': '4-tab Scholar Profile-first Account Hub registered with persistent `<AppShellChromeProvider />` (`useRegisterAppShellChrome`), featuring layout-matched `<AccountWorkspaceSkeleton />` placeholders during Suspense & auth hydration, a `PublicProfileView`-styled identity & streak hero (`AccountIdentityCard` with `<TurnstileChallengePanel />`), decomposed `AccountPublicProfileSection` (`<AccountScholarBioField />` + `<AccountSanctuaryVisibilityPanel />` with two `md:grid-cols-2` identity pairs, `400`-char `SCHOLAR_BIO_MAX_LENGTH`, lazy-loaded `HighlightBioPickerModal`, and footer-only controls), `<ConnectedAccountPreferencesSection />` (simultaneous 19-key Typography + Read-Aloud Preferences + `<AccountLibraryDefaultsSubPanel />` + shared `<OfflineStorageLimitCard />`), conditional Invitations (surfacing combined incoming & outgoing sent requests via `totalPendingCount` with reactive `Navbar` quick links) & stacked single-column Symposium/Circle cards, unified `rounded-3xl` Habits & Accolades, `<ConnectedAccountSecuritySection />` (wrapping `<AccountSecuritySection />` with `<AccountPasswordFormCard />`, `<AccountConnectedAccountsCard />`, `<AccountActiveSessionsCard />`, & `<AccountDeleteModal />`), unified `EditorialUnderlineTabs` (`recessed-capsule`) fixed `grid-cols-4` zero-shift `translate3d` gliding-capsule (`mobileLabel` / `md:inline`, `data-no-swipe`) tab bar, `useViewSwipeTransition` + `useMobileViewSwipe` (`useTouchDevice()`-gated) horizontal navigation (`overflow-x-clip`), legacy `?tab=symposiums` smooth scrolling, `<AccountGuestWorkspace />` unified online (`guest-online-workspace`) + offline (`guest-offline-workspace`) guest preferences & habits workspace with `ConfirmActionModal` local wipe controls (no duplicate quota cards), and `AccountBottomDock`.',
    'src/app/(app)/privacy/layout.tsx': 'Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the Privacy Architecture manifesto.',
    'src/app/(app)/terms/layout.tsx': 'Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for Terms of Service.',
    'src/app/(app)/copyright/layout.tsx': 'Server layout defining canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for Copyright & Public Domain Governance.',
    'src/app/(app)/auth/confirm-deletion/layout.tsx': 'Server layout enforcing `robots: { index: false, follow: false }` metadata on the account deletion confirmation route.',
    'src/app/(app)/auth/verify/layout.tsx': 'Server layout enforcing `robots: { index: false, follow: false }` metadata on the Login-CSRF-safe email verification interstitial (paired with `next.config.ts` `Cache-Control: no-store, max-age=0` & `Referrer-Policy: no-referrer`).',
    'src/app/(app)/compendium/layout.tsx': 'Server layout defining canonical `/compendium` SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the Literary Compendium Reference Atlas.',
    'src/app/manifest.ts': 'Progressive Web App (PWA) Web App Manifest configuring standalone display, theme colors, and multi-resolution icons.',
  };

  const hookRoles = {
    useReaderSpeech: 'Browser-native Web Speech synthesis (`speechSynthesis`) synchronized with `BookReaderClient.tsx` (`formatReaderDisplayContent` / active `richPagination` prose alignment), keeping live sentence/callback/page-text refs commit-synchronized via `useLayoutEffect` (`prevTextRef` page/text-change reconciliation, defensive `prevTextRef.current = textRef.current` in `play()`, synchronous `isPausedRef`/`isPlayingRef` updates inside `resume()`, async `defaultRate` override guard, memoized return object, and `useLayoutEffect` viewport metrics registration in `ReaderSurface.tsx`) while deduplicating unchanged `populateVoices` updates across fallback polling timers and exposing memoized `sentenceSpans` (`segmentTextIntoSentenceSpans`), `currentSentenceSpan`, and `currentSentenceOffsetRatio` for synchronous `speakSentence` + `utterance.onstart` canonical highlight tracking across line wraps, personal/fellow annotations, and EPUB ASTs (retained while paused), safe-band viewport auto-scrolling, and bookmark/scroll-aware start resolution (`resolveSpeechStartSentenceIndex` + remote `"Bookmark p. X"` jump CTA) with auto-page advance.',
    useReaderDrawers: 'Mutual exclusivity coordination for in-reader tool drawers and modals.',
    useCatalogFilters: 'Hydration-safe catalog filter & pagination URL state binding (`parseFiltersFromUrl`), `!prevHasMounted && hasMounted` SSR-to-mobile page preservation, persisted cloud-synced `catalogViewMode`/`catalogPageSize` defaults (`usePreferencesStore`), default Recently Added (descending) sort, atomic filter staging (including `bookshelf` category/reading-list filters), pure `#ID` (`parseBookIdSearchQuery`) routing onto `queryParams.ids`, multi-era bounding calculation, and multi-filter query synchronization.',
    useScrollDirection: 'Stepped directional scroll detection with hero dock tracking (`isDocked`), 3-state navigation visibility (`isHeaderVisible`, `isToolbarVisible`), and user auto-hide preference persistence.',
    useCursorTooltip: 'Adaptive cursor tooltip hook (`300ms` default delay, `0ms` action buttons, viewport boundary clamping) powering `CursorTooltip` and `GlobalTitleTooltip`.',
    useMobileViewSwipe: 'Tactile touch gesture navigation hook enabling horizontal view swiping across primary views strictly on mobile and tactile tablets (`isSwipeEnabled = (isMobile || isTouchDevice) && !isAnyModalActive`; disabled on `> 1366px` non-tactile desktop PCs), with `isSwipeSuppressedTarget` permitting horizontal swipes over native `<select>` and unfocused `<input>`/`<textarea>` controls while protecting actively focused text inputs.',
    useTouchDevice: 'SSR-safe tactile capability and viewport boundary detection (`(pointer: coarse)` or `maxTouchPoints > 0` within `<= 1366px`) gating horizontal view swiping on tablets and mobile while excluding `> 1366px` desktop viewports.',
    useNotebookMetadataResolver: 'Multi-source volume metadata resolver (`resolveBookDetails`, `primeReaderForBook`, `isBookOffline`, `isOffline`, internal `missingMetadataBookIds`) healing missing titles, authors, and languages across Personal and Fellow Marginalia.',
    useVisualViewportKeyboard: 'Mobile software virtual keyboard elevation hook leveraging the Visual Viewport API (`window.visualViewport`) to dynamically elevate floating inputs above tactile on-screen keyboards.',
    useBookshelfCapacity: 'Hydration-safe physical shelf spine capacity hook (`useSyncExternalStore`) dynamically coupling Bookshelf page size (2 shelves x capacity) and row limits across mobile (6), tablet (10), laptop (14), and desktop (18).',
    useAmbientDockScrollState: 'Shared scroll-idle dimming (`opacity-30`), top-threshold (`isAtTop`), and pointer wake (`onPointerEnter` / `onPointerLeave`) state machine for floating bottom capsule docks (`CatalogMobileBottomDock`, `CollectionBottomDock`, `CompendiumBottomDock`, `AccountBottomDock`).',
    useMobileViewportCardFocus: `Shared single-column (\`< 1024px\`) viewport scroll focus band (\`focusBandRatio = ${runtimeSpec.hooks.mobileFocusBandRatio}\` + \`32px\` top/bottom edge overrides), outside-tap dismissal, and scalar \`reevaluateKey\` hook with clean ref syncing for \`BookmarkCard\` and \`NotebookQuoteCard\`.`,
    usePersonalCollectionsController:
      'Centralized unified Bookshelf controller (`FAVORITES_SHELF_ID` virtual shelf, conditional `DOWNLOADED_SHELF_ID`, `!is_default` drawer shelf deduplication, derived `categoryOptions`/`selectedCategory` subject/bookshelf chips, dynamic Shelf (`shelfCapacity * 2`) vs. Book Cards (`12`/`24`) pagination, unified sort options w/ `Popularity` & `Progress` `0%` Date Added fallback, lifted `DOWNLOADED_SHELF_ID` auto-fallback, non-regressive placeholder-title deduplication across `uniqueKnownFavoriteBooks`, contextual empty states, active-shelf Clear confirmation incl. `Clear Favorites`, and unified `activeCollectionView` bindings for `HomeClient.tsx`).',
    useReaderAnnotationActions: 'Encapsulated Focus Reader text-selection popover state (`selectionPopover` tracking `activeAnnotation`, `fellowAnnotation`, and `isFellowOnly`), Save-gated interactive highlight selection boundary editing (`adjustingAnnotation`, `startAdjustingSelection`, `cancelAdjustingSelection`, `commitAdjustedSelection`), and highlight/note CRUD handlers (`src/components/reader/BookReaderClient.tsx`).',
    useReaderExitBookmark: 'Encapsulated reader exit interception, cross-device `resolveReflowedChapterPage` bookmark-ahead reflow resolution (`hasBookmarkAhead`) + `formatReaderDisplayContent` quote extraction, layered drawer-first & `Escape` key dismissal, Page-3+ engagement gating, and line-1 bookmark placement with explicit `bookMetadata` persistence (`src/components/reader/BookReaderClient.tsx`).',
    useHighlightAdjustSession: 'Live interactive highlight boundary cropping session hook (draft word/row/sentence/paragraph stepping, DOM endpoint rect synchronization, and `attachWindowDragListeners` handle dragging) extracted from `ReaderSurface.tsx`.',
    useRowBookmarkController: 'Silk margin row-bookmark geometry, reflow-resilient phrase span syncing, `attachWindowDragListeners` drag tracking, viewport centering, and jump pulse animation controller extracted from `ReaderSurface.tsx`.',
    useReaderTextSelection: 'Native mouse/touch text selection listener (`selectionchange` debounced), embedded `@fellow` badge stripping, and multi-line popover anchor resolver extracted from `ReaderSurface.tsx`.',
    useReaderKeyboardShortcuts: 'Focus Reader keyboard shortcut coordinator handling `Ctrl/Cmd+F`/`/` in-book search toggles and `ArrowLeft`/`ArrowRight`/`PageUp`/`PageDown` pagination for `BookReaderClient.tsx`.',
    useReaderSurfaceAnnotations: 'Monotonic Spoiler Shield filtering (`resolveSpoilerShieldBoundary` + `isFellowAnnotationVisibleUnderShield`) across active and adjacent curl sheets, one-shot `appliedUrlAnnotationIdRef` + `jumpToRef` URL annotation deep-linking dismissed cleanly on page turns (`dismissAnnotationTarget`), pinned bookmark reflow resolution, and unified jump handling for `BookReaderClient.tsx`.',
    useCooldownTimer: 'Shared 1-second resend/action countdown timer hook (`secondsLeft`, `startCooldown`, `resetCooldown`) with automatic interval cleanup on completion or unmount (`AuthModal`, `useAccountSecurityActions`).',
    useViewSwipeTransition: 'Shared horizontal `?dir=` query parameter reader, `history.replaceState` URL stripper, and bounded CSS slide-class animator (`animate-view-slide-left` / `animate-view-slide-right`) unifying view-swipe transitions across `HomeClient.tsx`, `CompendiumClient.tsx`, and `src/app/(app)/account/page.tsx`.',
  };

  const utilityDescriptions = {
    index:
      'Gutenberg subsystem barrel aggregating types, reflow, pagination, metadata, segmentation, and passage algorithms while keeping HTML/EPUB export modules lazy-loaded and isolated from Web Workers.',
  };

  const workflowResponsibilityMap = {
    'catalog-sync.yml':
      `Unified weekly Sunday CI cron workflow (\`concurrency: gutenberg-catalog-sync\`, top-level \`permissions: contents: read\` + secret-free \`refs/heads/master\`-gated \`publish-cache\` job \`contents: write\`, \`workflow_dispatch\` inputs \`limit\`, \`update_existing\`, \`dry_run\`, Step-1 \`rsync_host\`, \`skip_r2\`, \`r2_limit\`, \`sync_txt\`, \`sync_epub\`, \`sync_html\`, \`auto_fallback_rich_format\`) restoring \`gutenberg-catalog-cache.json.gz\` + \`.sha256\` sidecar from the permanent \`catalog-cache\` GitHub Release via explicit \`GH_REPO\`/\`--repo\` binding, acquiring \`rdf-files.tar.bz2\` (extracting \`download_count\`, RDF \`<pgterms:file>\` \`pg_formats\`, & \`<dcterms:rights>\` copyright flags inside bounded \`6 GiB\`/\`2 MiB\` streaming limits) and \`pg_catalog.csv.gz\` via official \`https://www.gutenberg.org/cache/epub/feeds/\` HTTPS primary (\`--feed-source=auto|https|rsync\`, default \`auto\`) with automatic \`rsync\` failover (\`::gutenberg-epub/feeds/\` across \`ftp.ibiblio.org\` ↔ \`aleph.gutenberg.org\` via \`scripts/lib/gutenberg-rsync.js\` with \`auto\` \`--list-only\` freshness probing, live \`--progress\` telemetry, and \`< 64 KB/s\` sustained throttle failover after \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\` warmup) into \`public.books\` via 100% in-RAM \`.sha256\`-verified diffing (\`filterChangedOrNewBooks\`, \`reconcileBatchWithoutRdfRights\` & \`reconcileWithdrawnCatalogBooks\` preserving \`quotes\` & copyright flags, appending \`## 📚 Gutenberg Catalog Sync Integrity Summary\` with Catalog Format Breakdown), executing fault-isolated (\`continue-on-error: true\`) bounded R2 delta sync (\`scripts/sync-r2-assets.js --source=rsync --rsync-host=auto --max-minutes=25 --purge-tags-file=r2-purge-tags.txt --format-report-out=r2-format-report.json\` with \`--rsync-host=auto\` \`--list-only\` freshness ranking, \`pg_formats\`-gated \`.txt\` planning, Pass 3 \`RICH_FALLBACK_BATCH_SIZE = ${runtimeSpec.cli.r2RichFallbackBatchSize}\` sub-batching with \`--progress\` heartbeats & per-book stdout logs, and \`Readable Catalog\` / \`Catalog Metadata Cache\` telemetry, skipping \`exit 0\` only when all 4 \`R2_*\` secrets are unset), reconciling \`r2-format-report.json\` via \`--reconcile-formats --require-checksum\` guarded by \`STEP_RECONCILE_OUTCOME\` + \`refs/heads/master\` ahead of secret-free \`publish-cache\` (\`--clobber\`), running \`ingest-translations.js\` (appending \`## 🌐 Relational Translations Sync — Run Report\`) and R2-only \`sync-featured-quotes.js --source=r2 --diff-file=quote-diff.json\` (skipping cleanly when all 4 \`R2_*\` secrets are unset), invalidating Vercel Edge \`catalog,quotes,translations\` + any conditional R2 tags via \`if: always() && !cancelled()\`, and verifying downstream step outcomes.`,
    'r2-sync.yml':
      'On-Demand (`workflow_dispatch`, `concurrency: r2-asset-sync`, `timeout-minutes: 90`) manual bulk backfill & ID repair workflow selecting `catalog_source` (`auto`, `snapshot`, `supabase` restoring `gutenberg-catalog-cache.json.gz` + `.sha256` or querying PK-ordered Supabase `public.books`) and `rsync_host` (`auto` / `ibiblio` = `ftp.ibiblio.org` -> `aleph.gutenberg.org`; `aleph` = `aleph.gutenberg.org` -> `ftp.ibiblio.org`), skipping `exit 0` only when all 4 `R2_*` secrets are unset, executing `scripts/sync-r2-assets.js` on Linux via preflight `--rsync-host=auto` `--list-only` freshness ranking, `pg_formats`-gated `.txt` planning, `RICH_FALLBACK_BATCH_SIZE = 25` Pass 3 sub-batching, multi-host retry-hardened `rsync` `--files-from` + `DEFAULT_R2_PUT_CONCURRENCY = 8` (`limit`, `ids`, `source=rsync|auto` in GitHub UI with local `wsl-rsync` CLI option on Windows, `rsync_host`, `sync_txt`, `sync_epub`, `sync_html`, `auto_fallback_rich_format`, `sync_covers`, `force`, `recheck_missing`, `prune_withdrawn`, `max_minutes=75`, `dry_run`, `--purge-tags-file=r2-purge-tags.txt`, Pass 3 `.epub`/`.html.zip` fallback gated independently on `unrecoverableTexts` + `pg_formats` with `clearBookTextCooldowns()`, zero HTTPS mirror scraping), conditionally purging `covers`/`book-content` Edge tags on deletions or `--force` overwrites, and logging `Bucket Coverage`, `Readable Catalog`, `Catalog Metadata Cache`, `rsync Host Order / Used`, live `--progress` / per-book rich stdout status, & bounded `Changed Volumes` tables to `$GITHUB_STEP_SUMMARY`.',
    'r2-content-scan.yml':
      'Manual-only (`workflow_dispatch`, zero `npm ci`, `concurrency: r2-content-scan`, `permissions: contents: read`, `timeout-minutes: 60`) read-only R2 content audit skipping cleanly (`exit 0`) when all 4 `R2_*` secrets are unset and executing `scripts/scan-r2-content.js` across `books/<id>.txt.gz` objects for configurable terms (`asiafilm` default, `prefix`, `ids`, `concurrency`, `limit`, `max_matches`, `max_minutes`, `case_sensitive`, `fail_on_match`, `dry_run`).',
    'translations-sync.yml':
      'On-demand (`workflow_dispatch`) GitHub Actions workflow (`concurrency: gutenberg-translations-sync`) clustering upstream Wikidata `P2034`/`P407` editions and syncing to `public.book_translations` (`book_translations_pkey`, `idx_book_translations_book_id`), followed by Vercel Edge `translations` cache tag invalidation via `scripts/purge-vercel-cache.js` when `dry_run != \'true\'` (scheduled Sunday execution is unified inside `catalog-sync.yml`).',
    'quotes-sync.yml':
      'On-demand (`workflow_dispatch`) GitHub Actions workflow (`concurrency: featured-quotes-sync`, `cancel-in-progress: false`, `timeout-minutes: 30`) populating `10–16` multi-quote spreads per book across the Two-Tier Bounded Quote Pool (`500 Popular + 64 Recent`) or specific `--ids` strictly from private Cloudflare R2 (`--source=r2` over AWS SigV4 HTTPS at `0s` external mirror delay with non-sentinel `r2-miss` skipping, failing fast if `R2_*` secrets are missing), applying full partial-index Option-A out-of-window pruning (`--max-prune`, default `2000`), and invalidating Vercel Edge `quotes` cache tags via `scripts/purge-vercel-cache.js` when `dry_run != \'true\'` (scheduled Sunday execution is unified inside `catalog-sync.yml` via `quote-diff.json`).',
    'cache-purge.yml':
      'Manual-only (`workflow_dispatch`, zero `npm ci`) GitHub Actions utility workflow (`concurrency: cache-purge`, `permissions: contents: read`) allowing operators to selectively invalidate Vercel Edge CDN cache tags (`purge_catalog`, `purge_quotes`, `purge_translations`, `purge_covers`, `purge_book_content` defaulting unchecked with a fail-fast guard requiring at least one checkbox selected), choose `target` (`production` / `preview`), and run `dry_run` diagnostics via `scripts/purge-vercel-cache.js`.',
    'catalog-tag-sync.yml':
      'Lightweight (`run-name: Refresh catalog-cache Source Archives (<event> on <branch>)`, `on: push: branches: [master]` + `workflow_dispatch`, zero `npm ci`, zero checkout, `concurrency: catalog-cache-tag-sync`, top-level `permissions: contents: read` with `contents: write` scoped strictly to `sync_tag`) workflow that inspects `catalog-cache` with explicit `GH_REPO` / `--repo` binding (skipping only on `HTTP 404` / `release not found`) and advances `refs/tags/catalog-cache` in place (`PATCH` with `force: true`) so GitHub Release `Source code (zip)` and `(tar.gz)` stay aligned with `master` without touching `gutenberg-catalog-cache.json.gz` or `.sha256` snapshots.',
    'ci.yml':
      'Continuous Integration pipeline (`concurrency: ci-<workflow>-<ref>`, PR-only `cancel-in-progress`, `timeout-minutes: 25`, SHA-pinned actions, `permissions: contents: read`) executing the 7-Gateway Quality Engine, ESLint zero-warning check, Vitest coverage, production build verification, and deterministic `git diff --exit-code` living-documentation sync enforcement on Node 24.',
    'codeql.yml':
      'Automated CodeQL SAST workflow (`run-name: CodeQL SAST (<event> on <branch>)`, `push`/`pull_request` on `main`/`master`/`dev` + `cron: 30 1 * * 1`, SHA-pinned actions, `security-events: write`) scanning `javascript-typescript` and `actions` targets into GitHub Security alerts.',
    'dependency-review.yml':
      'Pull Request supply-chain gate (`run-name: Dependency & License Review (PR #<n>)`, `pull_request` on `main`/`master`/`dev`, SHA-pinned actions, `permissions: contents: read`) running `actions/dependency-review-action` with `fail-on-severity: high` and `GPL`/`AGPL` license exclusions.',
    'release.yml':
      'Least-privilege three-job GitHub Release publisher (triggered on `master` push, `v*` tags, or optional `workflow_dispatch`): read-only `check-release` (`5m`, shallow checkout skipping already-tagged WIP pushes in ~5s), read-only `verify` (`25m`, `fetch-depth: 0`, `npm ci --ignore-scripts`, `npm run verify`, `SHA256` changelog artifact), and zero-checkout `publish` (`5m`, `contents: write`, `always() && !cancelled() && needs.verify.result == \'success\'`, `sha256sum -c`, and `softprops/action-gh-release`).',
  };

  const scriptSuiteMetaMap = {
    'ingest-catalog.test.ts': {
      layer: 'CLI Data Pipeline Test Suite',
      role: 'Hermetic unit tests verifying `ingest-catalog.js` URL/User-Agent resolvers, `CURATED_CLASSICS` SQL seed generation, `computeLifespanBounds`, `--with-content` deprecation behavior, and pure SQL helpers without running the CLI entrypoint.',
    },
    'ingest-translations.test.ts': {
      layer: 'CLI Data Pipeline Test Suite',
      role: 'Hermetic unit & integration tests verifying Wikidata SPARQL `45,000ms` socket timeouts (`WIKIDATA_SPARQL_TIMEOUT_MS`), FRBR work clustering, 5 Pipeline Blockers, 7 Hardening Defenses, default fail-closed `throwOnError !== false` + explicit `false` opt-out (`filterValidCatalogBookIds`), strict CLI integer parsing, retry/bisected `upsertTranslationBatchesWithRetry` batches, Markdown-escaped `appendTranslationsStepSummary` `$GITHUB_STEP_SUMMARY` output, and SQL seed generation.',
    },
    'gutenberg-rsync.test.ts': {
      layer: 'Shared PG rsync Helper Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/gutenberg-rsync.js` host allowlists & `ftp.ibiblio.org`-first ordering (`resolveRsyncHostOrder`, `buildRsyncSourcesForOrder`), `assertSafeRsyncOperand`, `--` operand separators, WSL `[\'--\', \'rsync\', ...]` boundaries, `maxSizeBytes` (`--max-size=`), `resolveTransferEngine` (`rsync` vs `wsl-rsync` vs retired `https` rejection), `isRsyncTransportError` (including `code 35` daemon `timeout waiting` errors), feed filename validation (`isAllowedRsyncFeedFile`, `resolveFeedRsyncRemoteSpec`), `--list-only` freshness probing & ranking (`parseRsyncListEntry`, `probeRsyncFeedMetadata`, `rankFeedHostsByFreshness`), `--progress` parsing (`parseRsyncProgressLine`), sustained `< 64 KB/s` throttle abort, and `{ shell: false }` `runRsyncFileDownload` subprocess execution.',
    },
    'sync-r2-assets.test.ts': {
      layer: 'CLI Data Pipeline Test Suite',
      role: 'Hermetic unit & integration tests verifying `sync-r2-assets.js` strict `assertValidR2ConfigIfPresent` partial/malformed config rejection vs zero-secret skip, AWS SigV4 `ListObjectsV2`/`GetObject`/`PutObject`/`DeleteObject` signing, single-pass `XML_ENTITY_MAP` XML entity decoding (`CWE-116` safe), read-fail state protection + race-safe `mergeR2SyncStates` + `try ... finally` state flushes, 90-day missing-asset TTL pruning, `readVerifiedLocalBatchFile` pre-read `stat.size` checks & exact per-pass `--max-size=` caps (`MAX_R2_COVER_BYTES`, `MAX_RSYNC_TEXT_WIRE_BYTES`, `MAX_R2_ARCHIVE_BYTES`), `pg_formats`-gated `.txt` planning & oversized-only `none` reconciliation, `--rsync-host=auto` `--list-only` freshness probing (`deps.probeFn`) + operand-guarded multi-host `ftp.ibiblio.org` ↔ `aleph.gutenberg.org` `runRsyncCommandWithRetry` failover, empty Pass 1 skip, `RICH_FALLBACK_BATCH_SIZE` Pass 3 sub-batching with `isOverBudget()` checkpoints, `--progress` `onProgress` parsing & per-book stdout status lines, `runWithConcurrency`, `--catalog-source`, `--purge-tags-file`, `shouldFailR2SyncRun`, `PRIORITY_HERO_BOOK_IDS` + `download_count DESC` prioritization, strict `copyright !== true` exclusion, `50,000`-row withdrawn safety floor, per-format + unique-ID deletion math, and `Readable Catalog` / `Catalog Metadata Cache` / Markdown-escaped bounded `$GITHUB_STEP_SUMMARY` tables.',
    },
    'cli-progress.test.ts': {
      layer: 'Shared CLI Progress Telemetry Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/cli-progress.js` TTY/CI detection (`GITHUB_ACTIONS`, `CI`, `isTTY`), width-padded `\\r` overwrites, throttled CI newline checkpoints (`ciIntervalMs` / `ciPercentStep`), atomic `logEvent()` clearing, `--json` quiet mode, and `formatDuration` / `formatEtaSuffix`.',
    },
    'r2-sigv4.test.ts': {
      layer: 'Shared R2 SigV4 Transport Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/r2-sigv4.js` strict R2 config validation, `isAllowedR2EndpointUrl` anti-SSRF guards, AWS SigV4 signatures, `CWE-116` single-pass XML entity decoding, paginated `listR2PrefixKeys`/`listR2PrefixIds` (`onPage` callbacks), bounded `.txt.gz` decompression (`fetchR2GzippedText`, `fetchBookTextFromR2`), `runWithConcurrency`, and Markdown summary cell escaping.',
    },
    'scan-r2-content.test.ts': {
      layer: 'CLI R2 Content Audit Test Suite',
      role: 'Hermetic unit & integration tests verifying `scan-r2-content.js` CLI allowlisting (`--prefix`, `--terms`, `--ids`, `--concurrency`, `--max-matches`, `--max-minutes`, `--fail-on-match`, `--dry-run`), graceful unconfigured skip vs partial fail-fast, zero-Class-B `--dry-run` inventory, linear ReDoS-safe `indexOf` scanning, CI throttled progress heartbeats, live `[MATCH]` alerts, capped inline read errors, pure `--json` mode, snippet/Markdown-escaped `--terms=`/`--prefix=` control-char/pipe sanitization, corrupt-gzip isolation, `shouldFailR2ScanRun`, and `$GITHUB_STEP_SUMMARY` reporting.',
    },
    'sync-featured-quotes.test.ts': {
      layer: 'CLI Data Pipeline Test Suite',
      role: 'Hermetic unit & integration tests verifying strict Cloudflare R2-only `books/<id>.txt.gz` quote extraction (`fromR2`, `r2Missing`, `**From R2**` & unified `Estimated completion` summary telemetry, rejection of retired `--source=mirrors`/`--mirrors=`/`--delay-range=` flags), Two-Tier Bounded Quote Pool blending (`Top 500 Popular + Rolling 64 Most Recent`, `40 + 10` split with backfill), `--diff-file=quote-diff.json` zero-scan pool consumption, partial-index out-of-window discovery (`fetchAllQuotedBookIds`), Option-A `1-for-1` pruning up to `2,000` (`computeOutOfWindowPrunePlan`, `--max-prune`, `50ms` inter-chunk yield), `shouldFailFeaturedQuotesRun` infra failure gating, console progress & Markdown summary reporting, and `public.books.quotes` JSONB upserts.',
    },
    'purge-vercel-cache.test.ts': {
      layer: 'CLI Data Pipeline Test Suite',
      role: 'Hermetic unit tests verifying Vercel Edge cache tag purging (`parsePurgeCliArgs`, `buildVercelCachePurgeUrl`, `appendPurgeStepSummary`, `purgeVercelEdgeCache`), `VERCEL_API_TOKEN` / `VERCEL_PROJECT_ID` / optional `VERCEL_TEAM_ID` handling, clean skip behavior (`exit 0`), `429`/`Retry-After`/`5xx` retry backoff, and `$GITHUB_STEP_SUMMARY` reporting.',
    },
    'sync-gutenberg-catalog.test.ts': {
      layer: 'CLI Data Pipeline Test Suite',
      role: 'Hermetic unit & integration tests verifying `rsync`-only `rdf-files.tar.bz2` and `pg_catalog.csv.gz` archive acquisition (`ftp.ibiblio.org` -> `aleph.gutenberg.org` `::gutenberg-epub/feeds/`), `--rsync-host=auto|aleph|ibiblio` ordering, preflight `--list-only` freshness ranking (`rankFeedHostsByFreshness`) + exact-byte truncation failover, live `--progress` telemetry forwarding, sustained `< 64 KB/s` throttle failover past `45s`, leading-byte HTML outage rejection, wire `SHA-256` digest computation + non-zero `tar` truncation + `MAX_RDF_UNCOMPRESSED_BYTES` / `MAX_RDF_LINE_BYTES` / `tarProc.kill()` streaming bound enforcement, RDF `<dcterms:rights>` copyright tagging (`isRdfCopyrightedNotice`, `parseRdfCatalogSignalsStream`), `reconcileBatchWithoutRdfRights` RDF-outage copyright preservation & brand-new deferral, CSV RFC 4180 parsing, author lifespan extraction, `.sha256`-verified (`crypto.timingSafeEqual`) in-RAM `--cache-file=gutenberg-catalog-cache.json.gz` snapshot diffing and `--diff-output=quote-diff.json` emission, withdrawn-book reconciliation (`reconcileWithdrawnCatalogBooks`), strict integer flag parsing, Markdown-escaped `$GITHUB_STEP_SUMMARY` logging, and sticky dynamic Supabase batch upserts.',
    },
    'ast-parser.test.ts': {
      layer: 'AST & SQL Analysis Engine Suite',
      role: 'Hermetic fixture & live-repo tests verifying Babel AST dependency graphs, `hasCycles` static circular detection, fail-closed `getAstParseErrors`, architectural `detectLayerViolations`, inherited/intersected `Props` extraction, AST `persist` key & HTTP verb resolution, balanced `extractSqlSchemaEntities` parsing (`tableColumns`), multi-cron workflow parsing, un-truncated `extractTestsFromSourceAst`, and `18`-map orphan checks.',
    },
    'cli-common.test.ts': {
      layer: 'Shared CLI Utilities Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/cli-common.js` (`PRIORITY_HERO_BOOK_IDS`, `compareCodepoint`, `loadEnv`, `escapeMarkdownCell`, `appendStepSummary`, `computeLifespanBounds`, `resolveSiteOriginFallback`, `formatBookariumUserAgent`).',
    },
    'mermaid-validator.test.ts': {
      layer: 'Mermaid Diagram Validator Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/mermaid-validator.js` (`splitMermaidEdgeChainSegments`, `validateMermaidDiagramsInMarkdown` across unclosed fences, reserved IDs, HTML tags, unquoted brackets/parens, orphan nodes, and edge cycles).',
    },
    'schema-workflow-parser.test.ts': {
      layer: 'SQL DDL & YAML Workflow Parser Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/schema-workflow-parser.js` (`extractSqlSchemaEntities` with `tableColumns`, `extractWorkflowTriggerBranches`, `parseSingleWorkflowYaml` emitting multi-schedule `crons`, and `extractWorkflowSpecCatalog`).',
    },
    'diagrams.test.ts': {
      layer: 'Mermaid Diagram Builder Test Suite',
      role: 'Hermetic unit tests verifying all 20 exported builders from `scripts/lib/architecture/diagrams.js` emit fenced ```` ```mermaid ```` blocks and pass `validateMermaidDiagramsInMarkdown` with zero violations.',
    },
    'doc-syncers.test.ts': {
      layer: 'Architecture Doc Syncer Test Suite',
      role: 'Hermetic unit tests verifying `buildCodebaseMapMarkdown` subsystem rows/counts and `syncReadmeArchitectureDiagrams` idempotent marker updates against an isolated temporary fixture (`scripts/lib/architecture/doc-syncers.js`).',
    },
    'plan-impact.test.ts': {
      layer: 'Planning & Impact Analyzer Test Suite',
      role: 'Hermetic fixture and live-repo smoke tests verifying `scripts/plan-impact.js` CLI parsing, path traversal guards, dynamic `T1`–`T6` trigger classification, Stage `4a`/`4c` hit discovery, `CODEBASE_MAP.md` diagram/ADR extraction, and 1:1 co-located test resolution.',
    },
    'cut-release.test.ts': {
      layer: 'CLI Governance & Release Test Suite',
      role: 'Hermetic unit tests verifying `scripts/cut-release.js` flag validation, SemVer bump computation & auto-inference from `UNRELEASED`, release entry normalization, deterministic `generate-changelog.js` source rewriting, archive overflow splitting, and missing-delimiter fail-closed errors.',
    },
    'sast-validators.test.ts': {
      layer: 'Stateless SAST Validator Suite',
      role: 'Positive live-repo, refactor-resilience, and adversarial negative AST/SCA fixture suites exercising `validateNextConfigSecurityHeadersAst`, `validateCspBuilderAst` (non-inverted `isDev` ternary), `validateNextBuildHeaderManifest`, `validatePackageLockAndLifecycle` (`BANNED_PACKAGE_LICENSES`, `\'dependencies\'` hook, non-bundled lockfile SRI), `validateGitHubWorkflowSecurity` (full-span `${{ ... }}`, comment-resilient `run:`, `write-all`/top-level write scopes, per-job zero-checkout `gh --repo`/`GH_REPO`, `!cancelled()` with `always()`, `catalog-sync.yml` `refs/heads/master` + `--require-checksum`, `release.yml` read-only `verify` vs `contents: write` job split, & `dependabot.yml` `cooldown`), `validateServiceWorkerSecurity`, `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst` (control-flow-dominating R2 guards, `globalThis.fetch`, HOF/specifier handlers), `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateProxyAndAuthHardeningAst` (falsy `secure` rejection), `validateRule9AuthStoreParityAst`, comment-stripped `auditLegalDocumentationParity`, `validateSqlSchemaSecurity`, `validatePreCommitHookContent`, and `validateLiveHttpSecurityResponse` (`scripts/lib/sast-validators.js`, `verify-build.js`, `approval-gate.js`).',
    },
    'bookarium-security.test.ts': {
      layer: 'AST & Request-Taint Security Suite',
      role: `Unit & codebase-wide AST verification tests for all ${getSecurityPluginRuleCount()} \`bookarium-security\` ESLint rules and intra-procedural request + CLI \`process.argv\` taint analysis (\`Sources -> Sanitizers -> Sinks\`, compound/reassignment eviction, De Morgan guard checks, \`DOMParser\`/\`setHTMLUnsafe\`/JSX sinks, per-handler HOF/specifier API exports, \`parsePositiveBookId\`/\`parseBookAssetFileId\`, Node \`https.get\`/\`http.get\` + \`globalThis.fetch\`/\`new Request\`, and \`scripts/\` non-\`false\` \`shell:\` option guards).`,
    },
    'security-taint-helpers.test.ts': {
      layer: 'AST Security Taint Helper Suite',
      role: 'Hermetic unit tests verifying `scripts/eslint-rules/security-taint-helpers.js` (`UNIVERSAL_SANITIZER_FUNCTIONS`, `isFetchCall`, `extractPatternBindingNames`, `detectDirectTaintSource`, `isSanitizedNode`, `evaluateNodeTaint`, `isClientReachableFile`, polarity-sound De Morgan `extractUrlValidatorGuardedVars`, `isShellExecCall`).',
    },
    'dependency-graph.test.ts': {
      layer: 'AST Dependency Graph Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/ast/dependency-graph.js` LF-normalized byte sizing, cycle/layer/orphan detection, recursive `scripts/` discovery, and JSON `dataRequires` extraction.',
    },
    'runtime-spec-extractor.test.ts': {
      layer: 'AST Runtime Spec Extractor Test Suite',
      role: 'Unit tests verifying `scripts/lib/ast/runtime-spec-extractor.js` live repository spec extraction (`missingRuntimeConstants` empty) and bounded defaults on missing directories.',
    },
    'architecture-catalogs.test.ts': {
      layer: 'AST Architecture Catalogs Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/ast/architecture-catalogs.js` Service Worker metadata, injected `workerRoleMap`/`roleMap`/`varMetaMap` bindings, env discovery, and AST test title extraction.',
    },
    'contracts-catalog.test.ts': {
      layer: 'AST Contracts Catalog Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/ast/contracts-catalog.js` Tier-1..Tier-4 protected module counts, `@scope`/`@invariant`/`@adr` JSDoc parsing, and catalog extraction.',
    },
    'cross-boundary-coupling.test.ts': {
      layer: 'AST Cross-Boundary Coupling Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/ast/cross-boundary-coupling.js` internal `/api/*` caller discovery, browser storage key tracking, and Supabase table touchpoints.',
    },
    'ast-utils.test.ts': {
      layer: 'SAST AST Primitives Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/sast/ast-utils.js` module parsing, TS expression unwrapping, call callee resolution, reachable function traversal, `process.env` detection, and identifier collection.',
    },
    'supply-chain-and-workflows.test.ts': {
      layer: 'SAST Supply-Chain & Workflows Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/sast/supply-chain-and-workflows.js` lockfile integrity, copyleft/lifecycle bans, SHA-pinned Actions hygiene, and live default `rootDir` resolution.',
    },
    'headers-csp-and-sw.test.ts': {
      layer: 'SAST Headers, CSP & SW Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/sast/headers-csp-and-sw.js` OWASP header requirements, CSP builder hardening, Service Worker caching boundaries, live HTTP response checks, and manifest path defaults.',
    },
    'runtime-boundaries.test.ts': {
      layer: 'SAST Runtime Boundaries Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/sast/runtime-boundaries.js` env privilege leaks, API route SSRF/rate-limit checks, redirects, `copyright=false` filter, Rule-9 parity, proxy hardening, and R2 SigV4 guards.',
    },
    'doc-and-legal-parity.test.ts': {
      layer: 'SAST Doc & Legal Parity Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/sast/doc-and-legal-parity.js` `SECURITY.md` symbol/table/marker parity and dynamic legal/erasure disclosure checks.',
    },
    'approval-gate.test.ts': {
      layer: 'Approval Gate Governance Test Suite',
      role: 'Hermetic unit tests verifying `scripts/approval-gate.js` `.husky/pre-commit` shell-bypass checks (`||`, `;`, `&`, `exit 0`, `set +e`, negation, `set -e` ordering) and `.agents/hooks.json` schema/script validation.',
    },
    'open-browser.test.ts': {
      layer: 'Dev Browser Launcher Test Suite',
      role: 'Hermetic unit tests verifying `scripts/open-browser.js` loopback URL sanitization (`sanitizeLocalDevUrl`), cross-platform launcher resolution, shell-free `spawn(..., { shell: false })`, and readiness polling/timeout fallback.',
    },
    'pass05-secret-scanner.test.ts': {
      layer: 'Pass 0.5 Secret & Boundary Scanner Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/verify/pass05-secret-scanner.js` across all 17 dynamically constructed secret patterns, `service_role` JWTs, Trojan Source BiDi/zero-width checks, `.gitignore`/`.env*` rules, AST env parity, and transitive client→server dependency leaks.',
    },
    'sql-security-validator.test.ts': {
      layer: 'Pass 5 SQL Security Validator Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/verify/sql-security-validator.js` comment stripping preserving dollar-quoted blocks, SQL function extraction, and RLS/`search_path` checks.',
    },
    'live-server-probe.test.ts': {
      layer: 'Pass 7 Loopback Probe Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/verify/live-server-probe.js` free loopback port allocation, `127.0.0.1` HTTP probe requests, and graceful child-process teardown.',
    },
    'pass5-schema-and-graph.test.ts': {
      layer: 'Pass 5 Gates 1–5 Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/verify/pass5-schema-and-graph.js` governance doc checks, co-located test suite verification, and SQL↔TS table parity drift detection.',
    },
    'pass5-docs-and-architecture.test.ts': {
      layer: 'Pass 5 Gate 6 Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/verify/pass5-docs-and-architecture.js` recursive test-suite counting (excluding `node_modules`/`.next`) and semantic parity output contracts.',
    },
    'pass5-release-and-freshness.test.ts': {
      layer: 'Pass 5 Gates 7–8 Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/verify/pass5-release-and-freshness.js` SemVer ordering and non-git temp directory resilience across freshness and release parity gates.',
    },
    'slice-builders.test.ts': {
      layer: 'Architecture Slice Builders Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/architecture/slice-builders.js` subdoc specification structure and repo-root to `docs/architecture/*` relative link rewriting.',
    },
    'network-and-redirect-rules.test.ts': {
      layer: 'ESLint Security Rules Test Suite',
      role: 'Hermetic ESLint Linter tests verifying `scripts/eslint-rules/network-and-redirect-rules.js` rule metadata, `no-unsafe-fetch`, and `no-unvalidated-redirect` diagnostics.',
    },
    'dom-exec-and-taint-rules.test.ts': {
      layer: 'ESLint Security Rules Test Suite',
      role: 'Hermetic ESLint Linter tests verifying `scripts/eslint-rules/dom-exec-and-taint-rules.js` rule metadata, `no-dangerous-execution`, `no-unsafe-dom-injection`, and `no-tainted-request-sink` diagnostics.',
    },
    'boundary-policy-and-test-rules.test.ts': {
      layer: 'ESLint Security Rules Test Suite',
      role: 'Hermetic ESLint Linter tests verifying `scripts/eslint-rules/boundary-policy-and-test-rules.js` client/server boundaries, `NEXT_PUBLIC_` secret leaks, focused-test bans, and PG feed carve-outs.',
    },
    'rdf-csv-parsers.test.ts': {
      layer: 'Catalog Parser Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/catalog/rdf-csv-parsers.js` year/contributor parsing, fail-closed RDF rights clearance, effective format resolution, HTML outage detection, SHA-256 hashing, and CSV streaming.',
    },
    'snapshot-cache.test.ts': {
      layer: 'Catalog Snapshot Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/catalog/snapshot-cache.js` timing-safe `.sha256` sidecar checks, gzipped snapshot round-trips, and Two-Tier quote-pool diff computation.',
    },
    'taxonomy-aggregator.test.ts': {
      layer: 'Catalog Taxonomy Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/catalog/taxonomy-aggregator.js` slug normalization, label formatting, author `stats` JSONB bounds, and scoped stale-prune guards.',
    },
    'format-reconciler.test.ts': {
      layer: 'Catalog Reconciler Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/catalog/format-reconciler.js` unconfigured R2 skip handling, escaped reconciliation step summaries, and Supabase/snapshot patching.',
    },
    'r2-sync-state.test.ts': {
      layer: 'R2 Sync State Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/r2-sync-state.js` object-key regexes, 90-day TTL pruning, union-merge semantics, cooldown clearing, and read-error preservation.',
    },
    'r2-delta-planner.test.ts': {
      layer: 'R2 Delta Planner Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/r2-delta-planner.js` PG rich-fallback gating, checksum-verified snapshot loading, hero/popularity ordering, copyright exclusion, and prune safety floors.',
    },
    'r2-sync-reporting.test.ts': {
      layer: 'R2 Sync Reporting Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/r2-sync-reporting.js` title compaction, active-format summaries, failure-ratio gating, coverage banners, and escaped Markdown step summaries.',
    },
    'quote-extractor.test.ts': {
      layer: 'Quotes Extractor Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/quotes/quote-extractor.js` Gutenberg boilerplate stripping, quote wrapping, sentinel spreads, deduplication, and SQL seed statements.',
    },
    'quote-pool-window.test.ts': {
      layer: 'Quotes Pool Window Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/quotes/quote-pool-window.js` randomized delays, schedule windows, overlap-free Two-Tier blending, Option-A pruning, and `quote-diff.json` loading.',
    },
    'quote-reporting.test.ts': {
      layer: 'Quotes Reporting Library Test Suite',
      role: 'Hermetic unit tests verifying `scripts/lib/quotes/quote-reporting.js` zero-query tier progress, source/count labels, failure-ratio gating, usage guide, banners, and escaped step summaries.',
    },
  };

  return buildArchitectureSlices({
    rootDir,
    timestamp,
    runtimeSpec,
    securityRuleCount: getSecurityPluginRuleCount(),
    graph,
    totalLinks,
    circularHealth,
    layerViolations,
    orphans,
    crossBoundary,
    scriptsGraph,
    components,
    stores,
    routes,
    appPages,
    hooks,
    utilities,
    configs,
    typeDefs,
    swMeta,
    workers,
    testHarness,
    harnessAstDeps,
    publicAssets,
    workspaceConfigs,
    envCatalog,
    dbCatalog,
    contractScopeByFile,
    nodeScripts,
    workflowCatalog,
    discoveredWorkflowCount,
    repoTopology,
    nodeEcosystem,
    diagrams,
    lookupMaps: {
      storeDescriptions,
      signalMetaMap,
      pageDescriptions,
      hookRoles,
      utilityDescriptions,
      workflowResponsibilityMap,
      scriptSuiteMetaMap,
    },
  });
}


const normalizeArchDoc = (text) =>
  String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/^>\s*\*\*Last Synchronized\*\*:\s*`?\d{4}-\d{2}-\d{2}`?.*$/m, '')
    .trim();

function writeArchitectureFileIdempotent(relPath, nextContent) {
  const absPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const existing = fs.existsSync(absPath) ? fs.readFileSync(absPath, 'utf-8') : '';
  const lfNext = String(nextContent || '').replace(/\r\n/g, '\n');
  if (existing && normalizeArchDoc(lfNext) === normalizeArchDoc(existing)) {
    return { changed: false, effectiveContent: existing.replace(/\r\n/g, '\n') };
  }
  fs.writeFileSync(absPath, lfNext, 'utf-8');
  return { changed: true, effectiveContent: lfNext };
}

const { indexContent, subFiles, codebaseMapContent } = generateMarkdown();
const archSubdirAbs = path.join(rootDir, 'docs', 'architecture');
if (fs.existsSync(archSubdirAbs)) {
  const expectedNames = new Set(Array.from(subFiles.keys()).map((rel) => path.basename(rel)));
  for (const entry of fs.readdirSync(archSubdirAbs, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.md') && !expectedNames.has(entry.name)) {
      fs.unlinkSync(path.join(archSubdirAbs, entry.name));
    }
  }
}

const hubResult = writeArchitectureFileIdempotent('docs/ARCHITECTURE.md', indexContent);
const mapResult = writeArchitectureFileIdempotent('docs/CODEBASE_MAP.md', codebaseMapContent);
let changedSubdocCount = 0;
const effectiveAllContents = [hubResult.effectiveContent];
for (const [subRel, subContent] of subFiles.entries()) {
  const subResult = writeArchitectureFileIdempotent(subRel, subContent);
  if (subResult.changed) changedSubdocCount++;
  effectiveAllContents.push(subResult.effectiveContent);
}

syncReadmeArchitectureDiagrams({
  rootDir,
  runtimeSpec,
  indexContent: hubResult.effectiveContent,
  combinedContent: effectiveAllContents.join('\n\n'),
});
syncSecurityArchitectureDocument({ rootDir, runtimeSpec });
syncWorkflowRunbookDocument({ rootDir, runtimeSpec });
syncPipelineGuideCiBlock({ rootDir });

if (!hubResult.changed && !mapResult.changed && changedSubdocCount === 0) {
  console.log(
    `✔ [IDEMPOTENT] docs/ARCHITECTURE.md + docs/CODEBASE_MAP.md + ${subFiles.size} docs/architecture/*.md AST unchanged. Preserving existing files.`
  );
} else {
  console.log(
    `✔ [SUCCESS] Comprehensive AST-driven docs/ARCHITECTURE.md hub + docs/CODEBASE_MAP.md + ${subFiles.size} docs/architecture/*.md specs generated successfully.`
  );
}
