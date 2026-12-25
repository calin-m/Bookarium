const fs = require('fs');
const path = require('path');
const {
  resolveImportPath,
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
  REQUIRED_GOVERNANCE_DOCS,
  GENERATOR_LOOKUP_MAP_COUNT,
  PROTECTED_CONTRACTED_MODULES,
  loadDecisionsCorpus,
} = require('./lib/ast-parser');

const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');

const GLOBALS_CSS_DESCRIPTION =
  'Tailwind CSS v4 Oxide stylesheet defining `@custom-variant sepia` alongside `.dark` for Day (`#fcfbf9`), Cozy Coffee Sepia (`#2b1d16`), and Dark Obsidian (`#0e1117`) CSS custom properties (distinct `--muted`/`--border`/`--secondary` contrast, `--success`/`--destructive` AA foreground ratios, `--notebook-card-tint` directional `color-mix()` washes, `--bookmark-cover-{light,dark}-{primary,secondary}` cover-biased `.bookmark-card-cover-aura`, `.book-card-cover-halo`, & `.book-card-meta-spill` `oklch`/`srgb` backdrops, and `--bookplate-sheen`), wall-alcove fine-press bookshelf CSS (`.shelf-wall-recess`, `.shelf-wood-ledge`, `.shelf-contact-shadow`, 8 theme-adaptive `.spine-swatch-*` palettes, 5 pure-CSS `.spine-texture-*` genre finishes, `.book-spine-surface`/`.book-spine-convex`/`.spine-crown-bevel`/`.spine-board-edge*`, `.spine-pull-transition` `320ms cubic-bezier(0.22, 1, 0.36, 1)`, and `.spine-lean-outer`/`.spine-lean-body` `::before` hit-buffer wedges), `.animate-in.fade-in` (`zoom-in-95`, `slide-in-from-bottom-2`) keyframes, `.no-scrollbar` utility, 3D perspective book spreads (`.book-center-crease`, `.preserve-3d`, `.modal-preview-3d-stage.book-open .book-3d-rig` scaled spine-centering `translateX` `0.42` / `0.37`), directional view-slide keyframes (`.animate-view-slide-left`, `.animate-view-slide-right` at `220ms` cubic-bezier slide across collection transitions & nested `.animate-page-turn` suppression inside `@media (max-width: 1366px), (pointer: coarse)` while keeping inner `180ms` `.animate-page-turn` on `> 1366px` desktop), `@media (prefers-reduced-motion: reduce)` suppression, and custom reader scrollbars (`--reader-sb-*`).';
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
    reader_circles: '`useFellowshipStore` (`fellowship-cloud-sync.ts`)',
    symposium_sessions: '`useFellowshipStore` (`fellowship-cloud-sync.ts`)',
    invite_rate_limit_events: '_Server-Only (`invite_scholar_by_username`, `enforce_invite_rate_limit`)_',
  };

  const writeAuthMap = {
    profiles: 'No direct client `INSERT`/`DELETE`; `UPDATE` restricted to `14` columns with `auth.uid() = id` + `enforce_profile_immutability()`; public `SELECT` (`15` cols) when `is_public = true`',
    bookshelves: '`auth.uid() = user_id` (Authenticated Scholar; public `SELECT` when `is_public = true`)',
    books: '`TO service_role` Only (`catalog-sync.yml`, `quotes-sync.yml`, CLI)',
    catalog_taxonomies: '`TO service_role` Only (`catalog-sync.yml`, CLI)',
    book_translations: '`TO service_role` Only (`translations-sync.yml`, `catalog-sync.yml`, CLI)',
    reader_circles: '`auth.uid()` Participant (`INSERT` requires target `is_public = true`)',
    symposium_sessions: '`auth.uid()` Participant (`host_id` / `fellow_id`)',
    invite_rate_limit_events: 'Server-Only RPC / Trigger (`REVOKE ALL FROM anon, authenticated`)',
  };

  const descMap = {
    profiles: 'User profile display name, `@username` handle, bio with optional highlighted volume attribution (`bio_book_id`, `bio_book_title`, `bio_book_author`), unified `preferences` JSONB, and server-managed `deletion_requested_at` challenge timestamp (`15`-col public `GRANT SELECT` & `14`-col `GRANT UPDATE`; direct client `INSERT`/`DELETE` revoked; owner hydrates full row via `public.get_own_profile()`, public `/u/[username]` resolves via index-aligned `public.get_public_profile_by_username()`, immutable `id`/`created_at`/`deletion_requested_at` locked via `enforce_profile_immutability()` `BEFORE INSERT OR UPDATE`, and privacy-scoped fellowship hydration via `public.get_fellow_profiles()`).',
    bookshelves: 'Default master "General" shelf and custom user-created named shelves (non-blank trimmed names bounded `1..100`).',
    bookshelf_items: 'Normalized shelf-to-volume links (`PRIMARY KEY (bookshelf_id, book_id)`) with user-scoped cascade indexing and live `public.books` metadata hydration.',
    user_favorites: 'Cross-device synchronized favorited volume IDs (`PRIMARY KEY (user_id, book_id)`) hydrated authoritatively from `public.books`.',
    reading_progress: 'Normalized per-volume reading coordinates (`PRIMARY KEY (user_id, book_id)`): chapter index, progress %, fractional in-page row bookmark offsets, and highlighted bookmark line text (`bookmark_text`).',
    user_annotations: 'Passage text highlights (7 archival palettes, non-blank `1..5000` selected text, `<= 2000` char notes, non-negative chapter/page bounds), scholarly notes, and cross-volume Symposium Fellow marginalia.',
    user_book_curation: 'Personal 1–5 star ratings and reading status classification (`PRIMARY KEY (user_id, book_id)`).',
    user_reading_habits: 'Reading streaks (5-min threshold), 1D native `DATE[]` daily activity dates (`array_ndims <= 1 AND cardinality <= 5000`), annual challenge goals, completed books count, and dual immersion telemetry (`PRIMARY KEY (user_id)`).',
    user_accolades: 'Unlocked literary accolades, timestamps, showcase pinning (server-capped at `<= 3` pinned per user via `enforce_pinned_accolade_limit()`), and personal bookplate metadata.',
    books: 'Dedicated Supabase public domain catalog (`78,000+` rows) with `content_format` (`\'txt\' | \'epub\' | \'html_zip\' | \'none\'`), compacted GIN full-text search vector (title, `authors`, subjects, bookshelves), `bookshelves` GIN index, pre-computed author lifespan bounds, and primary `quotes` JSONB (`10–16` multi-quote spreads per volume across the `<= 564` Two-Tier Bounded Quote Pool; unabridged texts and fallback `.epub`/`.html.zip` archives live strictly in private Cloudflare R2 and IndexedDB).',
    catalog_taxonomies: 'Weekly pre-aggregated Project Gutenberg Main Categories (`category`), Curated Reading Lists (`reading_list`), and Verified Authors (`author`) (`PRIMARY KEY (kind, slug)` with `raw_value`, `book_count >= 3`, and nullable `stats JSONB` storing compact `~1–2 KB` full-corpus author aggregates excluded from standard directory projections and served on demand via `?author_slug=`) powering `/api/books/taxonomies` and indexable `/collections*` + `/authors*` hubs without runtime `GROUP BY` table scans.',
    book_translations: `Relational FRBR literary work clusters (\`${seedTranslationCount}+\` seeded / Wikidata-clustered rows) mapping Project Gutenberg editions across languages with zero false positives.`,
    reader_circles: 'Mutual Literary Fellowship pairings (pending/accepted) with RLS participant isolation (`INSERT` gated on target `is_public = true`), monotonic state guards, and append-only invite rate-limit trigger.',
    symposium_sessions: 'Dual-reading Literary Symposium sessions tracking shared volume progress and non-negative chapter coordinates for two fellows with monotonic state guards.',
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

function extractNodeEcosystemCatalog(rootDirPath, totalSuites = 356) {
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

function extractNodeScriptsCatalog(rootDirPath = rootDir) {
  const securityRuleCount = getSecurityPluginRuleCount();
  const spec = rootDirPath === rootDir ? runtimeSpec : extractRuntimeSpecConstants(rootDirPath);
  const { coverageThresholds, cli, r2 } = spec;
  const scriptMetaMap = {
    'scripts/verify-build.js': {
      name: 'verify-build.js',
      npmCommand: '`npm run verify` & `npm run verify:build`',
      nodeApis: '`fs`, `http`, `net`, `path`, `child_process`, `scripts/lib/ast-parser.js`, `scripts/lib/cli-common.js`, `scripts/lib/sast-validators.js`, `scripts/eslint-rules/bookarium-security.js`',
      responsibility:
        `Executes the 7-Gateway Closed-Loop Quality Engine (Pass 0.5 secrets/file-path across \`.mts\`/\`.cts\`/\`.jsx\` & committed \`.husky/\` hooks/AST-env-parity across \`src/\`, \`scripts/\`, \`public/sw.js\`, & root JS/TS config files/client-privilege-boundary/transitive-graph, Pass 0.75 lockfile/license/40-char-SHA & permissions workflow scanner/AST API-route, Pillar-3 XSS-eval deduplication, redirect, public-domain, Rule-9 auth-store parity, OWASP header, comment-stripped SQL parser \`validateSqlSchemaSecurity\`, blocking full-tree \`npm audit --audit-level=high\`, & Service Worker validators/${securityRuleCount}-rule-AST-taint, Pass 1 types, Pass 2 MSW, Pass 3 Vitest ${coverageThresholds.lines}/${coverageThresholds.statements}/${coverageThresholds.functions}/${coverageThresholds.branches}%, Pass 4 direct generator docs & \`SECURITY.md\` sync, Pass 5 ADR/checklist/circular-\`SECURITY.md\`-parity (\`auditSecurityDocumentationParity\`)/\`README.md\` Diagram 1 & relative Markdown link parity/bidirectional \`docs/ARCHITECTURE.md\`<->\`docs/architecture/*.md\` TOC & corpus parity/Mermaid diagram syntax, cycle & 17-diagram floor parity (\`validateMermaidDiagramsInMarkdown\`)/explicit SQL column & index parity (\`tableColumns\` & \`jurisdictionBaselines\`)/all-cron workflow inspection (\`crons\`)/schema-parity/graph (\`hasCycles\`, \`getAstParseErrors\`, \`detectLayerViolations\`, cross-boundary custom-signal & DB-table caller parity, \`scripts/\` CommonJS parse check, placeholder guards)/dynamic \`scripts/\` test co-location via \`collectScriptFiles\` & \`STANDALONE_RUNNER_SCRIPTS\` across \`src/app/**\` & CLI/AST scripts/SemVer-9-file-parity, Pass 6 ESLint/Knip, Pass 7 Next.js build + \`.next/routes-manifest.json\` security header audit + live \`next start\` loopback HTTP smoke probes).`,
    },
    'scripts/eslint-rules/bookarium-security.js': {
      name: 'eslint-rules/bookarium-security.js',
      npmCommand: '`npm run lint` & `npm run security:audit`',
      nodeApis: '`fs`, `path`, `@babel/parser`, `@babel/traverse`, `scripts/eslint-rules/security-taint-helpers.js`',
      responsibility:
        `In-repo custom ESLint & Babel AST security plugin facade delegating pure taint/sanitizer helpers (\`UNIVERSAL_SANITIZER_FUNCTIONS\` incl. \`parsePositiveBookId\` & \`parseBookAssetFileId\`, \`detectDirectTaintSource\`, \`isFetchCall\`, \`extractPatternBindingNames\`, \`isSanitizedNode\`, \`evaluateNodeTaint\`, \`extractUrlValidatorGuardedVars\`) to \`security-taint-helpers.js\` and enforcing ${securityRuleCount} rules across \`src/\`, \`scripts/\`, \`public/sw.js\`, and root JS/TS config files (\`.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts\`, with explicit \`ast-parse-error\` reporting): unsafe global/alias/optional-chaining \`fetch\` & Node \`https.get\`/\`http.get\` + \`new Request()\` checks, literal-first scoped unvalidated redirects + \`permanentRedirect()\` & \`Location\` headers, \`@/lib/server-rsc-nav\` & client/response \`{ ...process.env }\` / boundary isolation (without breaking CLI \`scripts/\`), dangerous execution + static \`new RegExp()\` ReDoS primitives + \`scripts/\` non-\`false\` \`shell:\` option ban, TS-cast/constant-folded DOM XSS injection, \`setHTMLUnsafe\`/\`DOMParser.parseFromString\` SVG/allowlist checks, & \`CWE-116\` chained entity double-escaping/double-unescaping detection, intra-procedural compound-assignment & stale-evicting server + client \`router.push()\`/\`replace()\` + JSX \`href\`/\`src\`/\`action\` + \`scripts/\` \`process.argv\` CLI shell/URL taint analysis (with \`'local-dev-url'\` narrow \`spawn\` checks, De Morgan guard checks, & Prototype Pollution guards), per-handler HOF/specifier API route secret/header/cookie guards, test anti-tautology checks, and Project Gutenberg & copyright policy enforcement.`,
    },
    'scripts/eslint-rules/security-taint-helpers.js': {
      name: 'eslint-rules/security-taint-helpers.js',
      npmCommand: '_Internal AST Security & Taint Helper Library_',
      nodeApis: '_Zero external dependencies (pure ESTree/Babel AST traversal)_',
      responsibility:
        'Pure stateless AST classification and intra-procedural taint primitives (`UNIVERSAL_SANITIZER_FUNCTIONS` incl. `parsePositiveBookId` & `parseBookAssetFileId`, sink-scoped redirect/DB/fetch/`\'local-dev-url\'` sanitizer sets, `isFetchCall`, `extractPatternBindingNames`, `detectDirectTaintSource` incl. `formData.get`/`getAll`/`searchParams.getAll`/`new Request`/`window.location`, `.get`/`.getAll`/`.values`/`.entries` propagation, `isSanitizedNode`, `evaluateNodeTaint`, polarity-sound De Morgan `extractUrlValidatorGuardedVars`, `isApiRouteFile`, `isClientReachableFile`, `isShellExecCall`) extracted cleanly from `scripts/eslint-rules/bookarium-security.js`.',
    },
    'scripts/lib/ast-parser.js': {
      name: 'lib/ast-parser.js',
      npmCommand: '_Internal Generator Engine_',
      nodeApis: '`fs`, `path`, `@babel/parser`, `@babel/traverse`, `scripts/lib/cli-common.js`, `scripts/lib/mermaid-validator.js`, `scripts/lib/schema-workflow-parser.js`',
      responsibility:
        'Babel AST engine & facade delegating deterministic sorting/sizing (`compareCodepoint`), SQL DDL/column parsing (`extractSqlSchemaEntities` via `schema-workflow-parser.js`), GitHub Actions YAML parsing (`extractWorkflowSpecCatalog` / `crons` via `schema-workflow-parser.js`), and quote-aware linear Mermaid verification (`validateMermaidDiagramsInMarkdown` / `splitMermaidEdgeChainSegments` via `mermaid-validator.js`) while extracting `src/` module graphs (runtime vs. `_(type)_` edges and `getDeterministicTextOrBinaryBytes` LF-normalized asset sizing), CommonJS `scripts/**/*.js` `require()` graphs (`analyzeScriptsDependencyGraph`), cross-boundary `.from()`/`.rpc()`/API/`CustomEvent`/`BroadcastChannel`/storage coupling (`extractCrossBoundaryCouplingCatalog`), behavioral `@scope`/`@invariant`/`@rationale`/`@adr` contract specs across `PROTECTED_CONTRACTED_MODULES` (`extractBehavioralContractsCatalog`), live runtime & catalog baseline specs (`extractRuntimeSpecConstants` incl. `jurisdictionBaselines`), `.env.example` AST variable bindings (`extractEnvironmentDependencyCatalog`), full `18`-map generator orphan lookup key checks (`findOrphanedGeneratorLookupKeys`), inherited component `Props` & intersections, `persist` store keys, route HTTP verbs, layer-boundary violations (`detectLayerViolations`), parse-error checks (`getAstParseErrors`), AST test titles (`extractTestsFromSourceAst`), and static circular dependencies (`hasCycles`).',
    },
    'scripts/lib/cli-common.js': {
      name: 'lib/cli-common.js',
      npmCommand: '_Internal Shared CLI Utilities (TIER_4)_',
      nodeApis: '`fs`, `path`',
      responsibility:
        'Tier-4 contracted shared zero-dependency CLI utility library (`PRIORITY_HERO_BOOK_IDS`, `PRIORITY_HERO_BOOK_ID_SET`, `compareCodepoint`, `loadEnv`, `escapeMarkdownCell`, `appendStepSummary`, `appendStepSummaryBestEffort`, `computeLifespanBounds`, `resolveSiteOriginFallback`, `resolveRepositoryOrSiteUrl`, `formatBookariumUserAgent`) eliminating duplicated helper implementations across all 7 CLI automation scripts and AST/parser modules.',
    },
    'scripts/lib/mermaid-validator.js': {
      name: 'lib/mermaid-validator.js',
      npmCommand: '_Internal Mermaid Diagram Linter_',
      nodeApis: '_Zero external dependencies_',
      responsibility:
        'Pure linear Mermaid flowchart & sequence diagram validator (`MERMAID_RESERVED_NODE_IDS`, `validateMermaidDiagramsInMarkdown`, `splitMermaidEdgeChainSegments`) enforcing balanced diagram fences, allowed headers, non-empty operators, unquoted bracket/paren edge labels, HTML-tag/unlinked-node checks, and edge cycle detection extracted cleanly from `scripts/lib/ast-parser.js`.',
    },
    'scripts/lib/schema-workflow-parser.js': {
      name: 'lib/schema-workflow-parser.js',
      npmCommand: '_Internal SQL DDL & YAML Workflow Parser_',
      nodeApis: '`fs`, `path`, `scripts/lib/cli-common.js`',
      responsibility:
        'Pure deterministic PostgreSQL DDL (`extractSqlSchemaEntities` with explicit `tableColumns` map, indexes, triggers, balanced functions, `delete_current_user` targets) and GitHub Actions YAML (`extractWorkflowTriggerBranches`, `parseSingleWorkflowYaml` emitting both `cron` and multi-schedule `crons`, `extractWorkflowSpecCatalog`) parser extracted cleanly from `scripts/lib/ast-parser.js`.',
    },
    'scripts/lib/sast-validators.js': {
      name: 'lib/sast-validators.js',
      npmCommand: '_Internal SAST Validator Library_',
      nodeApis: '`fs`, `path`, `@babel/parser`, `@babel/traverse`',
      responsibility:
        'Stateless Tier-4 Babel AST, lockfile/license SCA, circular security/legal-doc parity & live HTTP response validators: `validateNextConfigSecurityHeadersAst`, `validateCspBuilderAst` (non-inverted `isDev` ternary checks), `validateNextBuildHeaderManifest` (including absent `x-powered-by`), `validatePackageLockAndLifecycle` (`BANNED_PACKAGE_LICENSES` offline GPL/AGPL ban, `\'dependencies\'` lifecycle ban, mandatory non-bundled SHA-512 SRI & HTTPS registry check with verified bundled-ancestor & workspace-link exemptions, + `ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES`), `validateGitHubWorkflowSecurity` (read-only top-level permissions, `write-all` ban, full-span `${{ ... }}` untrusted context & comment-resilient `run:` scanning, `set -euo pipefail`, `limit=0` validation, SHA pinning, per-job zero-checkout `gh` `--repo`/`GH_REPO` scoping, `!cancelled()` with `always()`, `catalog-sync.yml` `refs/heads/master` + `--require-checksum`, `release.yml` read-only `verify` vs `contents: write` job split, and `dependabot.yml` `cooldown.default-days >= 1`), `validateServiceWorkerSecurity` (`public/sw.js` AST fetch/message/CACHE_URLS `/covers/`+`/og/` exclusions/`credentials: omit`/`MAX_DYNAMIC_CACHE_ENTRIES` guards), `validateEnvAndPrivilegeBoundariesAst`, `validateApiRoutesSecurityAst` (per-HTTP-method `RateLimiter.check()`, HOF/specifier exports, `isGlobalFetchCall`, & control-flow-dominating `isAllowedR2EndpointUrl` anti-SSRF), `validateR2ClientSecurityAst`, `validateRedirectRoutesAst`, `validatePublicDomainFilterAst`, `validateRule9AuthStoreParityAst` (4-layer deletion/cache/guest-wipe parity), `validateProxyAndAuthHardeningAst` (Edge CSP scrub, Vercel + `TRUST_CLOUDFLARE_HEADERS`/`TRUST_X_REAL_IP`-gated proxy IP headers, protocol-aware `secure` cookies rejecting hardcoded falsy literals, callback `no-store`), `validateLiveHttpSecurityResponse` (verifying absent `X-Powered-By` and `/auth/verify` headers), `auditSecurityDocumentationParity`, and Babel comment-stripped `auditLegalDocumentationParity` (`stripJsxAndScriptComments`).',
    },
    'scripts/generate-architecture-matrix.js': {
      name: 'generate-architecture-matrix.js',
      npmCommand: '`npm run matrix:generate` (in `docs:sync`)',
      nodeApis: '`fs`, `path`, `scripts/lib/ast-parser.js`',
      responsibility:
        'Programmatically compiles content-idempotent docs/ARCHITECTURE.md (hub TOC + Diagram 1) plus 7 modular subsystem specs under docs/architecture/*.md (Diagrams 2–17 & AST topology), README.md executive diagrams, SECURITY.md (`<!-- BEGIN:security-architecture -->`), and docs/GITHUB_ACTIONS.md tables directly from source AST, ESLint security rules, stateless SAST exports, SQL RLS schemas, Node.js packages, dynamic workflow counts, and CLI automation scripts.',
    },
    'scripts/generate-changelog.js': {
      name: 'generate-changelog.js',
      npmCommand: '`npm run changelog:generate` (in `docs:sync`)',
      nodeApis: '`fs`, `path`',
      responsibility:
        'Compiles content-idempotent CHANGELOG.md from SemVer release ledgers and synchronizes package.json, package-lock.json, SECURITY.md, .github/workflows/release.yml, .github/ISSUE_TEMPLATE/bug_report.yml, docs/GITHUB_ACTIONS.md, and README.md Latest Release section.',
    },
    'scripts/generate-parser-docs.js': {
      name: 'generate-parser-docs.js',
      npmCommand: '`npm run docs:parser` (in `docs:sync`)',
      nodeApis: '`fs`, `path`, `@babel/parser`, `@babel/traverse`, `scripts/lib/ast-parser.js`',
      responsibility:
        'Analyzes `src/lib/gutenberg/*.ts`, `src/lib/epub/epub-reader.ts`, and `src/lib/epub/export-rich-formats.ts` AST (excluding `@module`/`@scope` contract tags) to generate content-idempotent living `docs/GUTENBERG_PARSER.md`.',
    },
    'scripts/generate-contracts-docs.js': {
      name: 'generate-contracts-docs.js',
      npmCommand: '`npm run docs:contracts` (in `docs:sync`)',
      nodeApis: '`fs`, `path`, `scripts/lib/ast-parser.js`',
      responsibility:
        'Compiles content-idempotent docs/SYSTEM_CONTRACTS.md with OS-independent codepoint ordering from Babel AST `@scope`, `@invariant`, `@rationale`, and linked `@adr` JSDoc annotations, Tier-1..Tier-4 protection badges, blast-radius callers, cross-boundary touchpoints (`Helpers` for CLI scripts), and co-located test contracts across `src/`, `scripts/`, `next.config.ts`, and `public/sw.js`.',
    },
    'scripts/generate-quality-report.js': {
      name: 'generate-quality-report.js',
      npmCommand: '`npm run audit:quality`, `npm run report` (in `docs:sync`)',
      nodeApis: '`fs`, `path`, `child_process`, `scripts/lib/ast-parser.js`, `scripts/eslint-rules/bookarium-security.js`',
      responsibility:
        'Collects test coverage, suite catalogs, ADR & protected-contract counts, and ESLint/Knip metrics, synchronizes 9 README.md stack/engine version badges (`Next.js`, `React`, `TypeScript`, `Tailwind CSS`, `TanStack Query`, `Zustand`, `Framer Motion`, `Node.js`, `MSW`) from `package.json`, and generates docs/QUALITY_AUDIT_REPORT.md and docs/quality-audit-results.json.',
    },
    'scripts/generate-roadmap.js': {
      name: 'generate-roadmap.js',
      npmCommand: '`npm run roadmap:generate` (in `docs:sync`)',
      nodeApis: '`fs`, `path`',
      responsibility:
        'Evaluates `ROADMAP_MILESTONES` file-existence/content guards and active changelog/ADR context to generate content-idempotent living ROADMAP.md with 0% drift.',
    },
    'scripts/generate-pwa-icons.js': {
      name: 'generate-pwa-icons.js',
      npmCommand: '`node scripts/generate-pwa-icons.js`',
      nodeApis: '`fs`, `path`, `zlib`',
      responsibility:
        'Compiles standards-compliant 32-bit RGBA binary multi-resolution .ico (16, 32, 48) and vector squircle PWA icons with alpha anti-aliasing.',
    },
    'scripts/sync-gutenberg-catalog.js': {
      name: 'sync-gutenberg-catalog.js',
      npmCommand: '`npm run catalog:sync`',
      nodeApis: '`crypto`, `fs`, `os`, `path`, `zlib`, `child_process`, `scripts/lib/cli-progress.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/lib/r2-sigv4.js`',
      responsibility:
        `Acquires Project Gutenberg's official \`rdf-files.tar.bz2\` archive (extracting 30-day \`<pgterms:downloads>\`, \`pg_formats\` archive availability, and evaluating \`<dcterms:rights>\` via fail-closed public-domain allowlist \`isRdfCopyrightedNotice\` inside bounded \`parseRdfCatalogSignalsStream\` enforcing \`MAX_RDF_UNCOMPRESSED_BYTES = 6 GiB\`, \`MAX_RDF_LINE_BYTES = 2 MiB\`, MIME entry limits, & \`tarProc.kill()\`) and \`pg_catalog.csv.gz\` feed via official \`https://www.gutenberg.org/cache/epub/feeds/\` HTTPS primary (\`--feed-source=auto|https|rsync\`, default \`auto\`, \`Bookarium-Gatekeeper/1.0\` User-Agent, \`Content-Length\` truncation guard, \`60s\` idle timeout, HTML rejection, wire \`SHA-256\`) with automatic failover to multi-host \`rsync\` (\`ftp.ibiblio.org::gutenberg-epub/feeds/\` ↔ \`aleph.gutenberg.org::gutenberg-epub/feeds/\` via \`scripts/lib/gutenberg-rsync.js\`, configured via \`--rsync-host=auto|aleph|ibiblio\`), running preflight \`probeRsyncFeedMetadata\` (\`--list-only --no-motd\`) freshness checks (\`rankFeedHostsByFreshness\` prioritizing newer server \`mtime\` first or \`ftp.ibiblio.org\` tie-break), routing \`--progress\` speed/ETA telemetry, \`30s\` CI heartbeats, batch upserts, and withdrawn-scan progress through \`scripts/lib/cli-progress.js\`, enforcing strict integer \`--limit=\`/\`--batch-size=\` parsing, sustained \`< 64 KB/s\` throttle failover past \`45s\`, exact \`expectedBytes\` truncation checks, HTML leading-byte rejection, fail-closed \`tar\`/\`rsync\` exit handling, and wire \`SHA-256\` + transport + \`Catalog Format Breakdown (PD)\`/\`Withdrawn Books Pruned\`/\`Duration\` logging (\`appendCatalogStepSummary\`) + \`appendFormatReconciliationStepSummary\` (final patched snapshot \`SHA-256\`) to \`$GITHUB_STEP_SUMMARY\`, loads \`--cache-file=gutenberg-catalog-cache.json.gz\` (\`.sha256\` \`timingSafeEqual\` verification) even under \`--update-existing\` so \`reconcileBatchWithoutRdfRights\` preserves cached/live-DB \`copyright: true\` flags and defers unverified new rows during total RDF outages, strips retired columns while resolving \`content_format\` (\`txt\` / \`epub\` / \`html_zip\` / \`none\`, with \`--formats\`, \`--auto-fallback\`, and post-\`r2_sync\` \`--reconcile-formats --require-checksum\` guarded by \`STEP_RECONCILE_OUTCOME\` + \`refs/heads/master\`), diffs all 78,000+ volumes in RAM preserving \`quotes\`, upserts with sticky dynamic write pacing (\`[${cli.catalogMinWriteChunk}, ${cli.catalogMaxWriteChunk}]\`), reconciles withdrawn volumes (\`reconcileWithdrawnCatalogBooks\`), and emits \`--diff-output=quote-diff.json\` + Markdown-escaped summaries.`,
    },
    'scripts/lib/gutenberg-rsync.js': {
      name: 'lib/gutenberg-rsync.js',
      npmCommand: '_Internal Shared PG rsync Helper_',
      nodeApis: '`child_process`',
      responsibility:
        'Shared zero-dependency Project Gutenberg `rsync` / WSL-`rsync` engine (`RSYNC_HOSTS` targeting `ftp.ibiblio.org` <-> `aleph.gutenberg.org` with `ftp.ibiblio.org` primary under `auto`, `assertSafeRsyncOperand`, `--` operand separators, `[\'--\', \'rsync\', ...]` WSL argument boundaries, `maxSizeBytes` / `--max-size=`, `resolveRsyncHostOrder`, `buildRsyncSourcesForOrder`, `resolveTransferEngine` rejecting retired `--source=https`, `isRsyncTransportError` including `code 35` daemon timeout patterns, `isAllowedRsyncFeedFile`, `resolveFeedRsyncRemoteSpec`, `parseRsyncListEntry`, `probeRsyncFeedMetadata` `--list-only --no-motd`, `rankFeedHostsByFreshness`, `parseRsyncProgressLine`, and `{ shell: false }` `runRsyncFileDownload` streaming `--progress` telemetry, `30s` CI progress heartbeats (`heartbeatIntervalMs`), + `< 64 KB/s` sustained throttle abort) shared cleanly across `sync-r2-assets.js` and `sync-gutenberg-catalog.js`.',
    },
    'scripts/lib/cli-progress.js': {
      name: 'lib/cli-progress.js',
      npmCommand: '_Internal Shared Progress Telemetry_',
      nodeApis: '_Zero external dependencies_',
      responsibility:
        'Zero-dependency TTY/CI progress reporter (`createCliProgressReporter`, `isInteractiveTty`, `formatDuration`, `formatEtaSuffix`) rendering padded single-line `\\r` tickers in interactive terminals, throttled newline heartbeats (`ciIntervalMs` / `ciPercentStep`) in GitHub Actions logs, atomic `logEvent()` exception/match interruption, and pure `--json` suppression.',
    },
    'scripts/lib/r2-sigv4.js': {
      name: 'lib/r2-sigv4.js',
      npmCommand: '_Internal Shared R2 SigV4 Module_',
      nodeApis: '`crypto`, `fs`, `path`, `zlib`, `scripts/lib/cli-common.js`',
      responsibility:
        'Shared zero-third-party-dependency Cloudflare R2 AWS Signature V4 signing (`signR2Request`), strict credential checks (`assertValidR2ConfigIfPresent`), `isAllowedR2EndpointUrl` SSRF allowlist, single-pass `XML_ENTITY_MAP` XML decoding (`CWE-116` safe), paginated `listR2PrefixKeys` / `listR2PrefixIds` with optional `onPage` discovery callbacks, bounded `.txt.gz` reads (`fetchR2GzippedText`, `fetchBookTextFromR2`), `runWithConcurrency`, and Markdown Step Summary helpers shared across `sync-gutenberg-catalog.js`, `sync-r2-assets.js`, `sync-featured-quotes.js`, and `scan-r2-content.js`.',
    },
    'scripts/scan-r2-content.js': {
      name: 'scan-r2-content.js',
      npmCommand: '`npm run r2:scan` / `r2-content-scan.yml`',
      nodeApis: '`fs`, `scripts/lib/r2-sigv4.js`, `scripts/lib/cli-progress.js`',
      responsibility:
        `Zero-dependency read-only Cloudflare R2 content integrity scanner enumerating \`books/<id>.txt.gz\` objects via \`ListObjectsV2\` (or direct \`--ids\`) and gunzipping/scanning payloads in parallel streams (\`concurrency=${cli.scanDefaultConcurrency}\` default) with literal \`indexOf\` term matching (\`${cli.scanDefaultTerms[0] || 'asiafilm'}\` default, \`CWE-1333\` ReDoS-safe), live TTY/CI discovery & scan heartbeats + immediate \`[MATCH]\` alerts + \`MAX_INLINE_SCAN_ERRORS\`-capped error logs (strictly silent under \`--json\`), \`--dry-run\` \`0\`-Class-B inventory preview, \`--max-minutes\` budget cutoffs, optional \`--fail-on-match\`, and Markdown-escaped \`$GITHUB_STEP_SUMMARY\` reports (\`terms\`, \`prefix\`).`,
    },
    'scripts/sync-r2-assets.js': {
      name: 'sync-r2-assets.js',
      npmCommand: '`npm run r2:sync`',
      nodeApis: '`crypto`, `fs`, `os`, `path`, `zlib`, `child_process`, `scripts/lib/r2-sigv4.js`, `scripts/lib/gutenberg-rsync.js`, `scripts/lib/cli-progress.js`',
      responsibility:
        `Scans private Cloudflare R2 prefixes via paginated AWS SigV4 \`ListObjectsV2\` (~157 calls across \`books/\` and \`covers/\`, emitting live \`onPage\` inventory progress and decoding XML keys and continuation tokens via single-pass \`XML_ENTITY_MAP\` / \`unescapeXmlEntities\`), enforces strict \`assertValidR2ConfigIfPresent\` partial/malformed config rejection while exiting \`0\` cleanly when all 4 \`R2_*\` vars are unset, resolves \`--catalog-source=auto|snapshot|supabase\` (failing closed on unverified manual \`--ids=\` absent from catalog metadata via \`skippedUnverifiedIds\`), preserves remote \`_meta/r2-sync-state.json.gz\` (\`${cli.r2MissingRecheckDays}-day\` cooldowns across \`missingCovers\`, \`missingTexts\`, \`oversizedTexts\`, and \`unrecoverableTexts\`) across HTTP/corrupt read failures + race-safe \`mergeR2SyncStates\` union merges + \`try ... finally\` state checkpoints (cools down oversized/unrecoverable payloads, emits \`content_format = 'none'\` for oversized \`.txt\`-only volumes with no eligible rich format, and clears stale keys via \`clearBookTextCooldowns\`), enforces \`copyright !== true\` (\`Rule 2/4\`), gates \`.txt\` delta planning on RDF \`pg_formats\` (bypassed under \`--force\`/\`--recheck-missing\`) while tracking \`noReadablePgFormatCount\`, deletes newly copyrighted, withdrawn, or superseded multi-extension R2 keys with separated per-format + unique-ID accounting (\`DeleteObject\` guarded by \`MIN_ACTIVE_CATALOG_FOR_PRUNE = ${cli.r2MinActiveForPrune.toLocaleString('en-US')}\`), prioritizes \`PRIORITY_HERO_BOOK_IDS\` followed by \`download_count DESC\`, ranks \`--rsync-host=auto\` hosts via preflight \`probeRsyncFeedMetadata\` (\`--list-only --no-motd\`) + \`rankFeedHostsByFreshness\` (promoting \`aleph.gutenberg.org\` ahead of \`ftp.ibiblio.org\` only when strictly newer), skips empty Pass 1 manifests, sub-chunks Pass 3 rich fallback by \`RICH_FALLBACK_BATCH_SIZE = 25\` in disposable dirs with mid-chunk \`isOverBudget()\` checkpoints, enforces \`readVerifiedLocalBatchFile\` pre-read \`stat.size\` checks + exact per-pass \`--max-size=\` wire caps (\`MAX_R2_COVER_BYTES\`, \`MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB\`, \`MAX_R2_ARCHIVE_BYTES\`), transfers delta batches strictly via operand-guarded multi-host shell-free \`rsync --files-from\` / \`wsl-rsync\` failover (\`assertSafeRsyncOperand\`, \`--\` separators, allowed \`RSYNC_HOSTS\`/modules, \`RSYNC_HOSTS\` / \`resolveRsyncHostOrder\` rotating retries between \`${cli.r2RsyncPrimaryHost}\` and \`${cli.r2RsyncSecondaryHost}\` per \`--rsync-host=auto|aleph|ibiblio\`, requesting canonical \`pg<id>.txt\` in \`::gutenberg-epub\` manifests without retired \`pg<id>.txt.utf8\`, normalizing legacy \`ISO-8859-1\`/\`Windows-1252\` fallback texts to UTF-8 via \`normalizeTextBufferToUtf8\` while re-enforcing \`MAX_R2_BOOK_BYTES\`, and falling back automatically to eligible RDF \`pg_formats\` \`.epub\` / \`.html.zip\` archives <= \`MAX_R2_ARCHIVE_BYTES\` with ZIP \`PK\` validation whenever \`--auto-fallback\` is active unless cooled down in \`unrecoverableTexts\`, \`isRsyncTransportError\`, zero-transfer mass-batch protection, and strict rejection of retired \`--source=https\`/\`--mirror=\` flags, paired with \`--no-motd --progress\` \`parseRsyncProgressLine\` + \`createCliProgressReporter\` heartbeats, ordered per-book rich stdout status lines, & \`↳ Batch\` rich counts) and bounded parallel R2 \`PutObject\` workers (\`DEFAULT_R2_PUT_CONCURRENCY = ${r2.defaultPutConcurrency}\`) with mid-batch \`isOverBudget()\` checks, emits conditional \`--purge-tags-file\` tags (\`covers\`/\`book-content\`) and \`--format-report-out\` reconciliation JSON, gates infra failures via \`shouldFailR2SyncRun\`, publishes \`formatR2CoverageBanner\`, \`Readable Catalog\`, \`Catalog Metadata Cache\`, \`Active Formats\`, escaped \`rsync Host Order / Used\` telemetry, & bounded \`Changed Volumes\` (\`Content (.txt.gz / Rich)\`) Markdown tables to \`$GITHUB_STEP_SUMMARY\`, and exports \`fetchBookTextFromR2\` / \`isR2Configured\` for \`sync-featured-quotes.js\`.`,
    },
    'scripts/ingest-catalog.js': {
      name: 'ingest-catalog.js',
      npmCommand: '`npm run catalog:ingest`',
      nodeApis: '`fs`, `path`',
      responsibility:
        'Offline CLI seed generator (`require.main === module` guarded) compiling idempotent `supabase/seed_books.sql` starter catalog metadata from `CURATED_CLASSICS` without retired `formats`, `content`, or `media_type` columns (`ADR-087`) and with legacy `--with-content` PG HTTP text scraping deprecated in favor of Cloudflare R2 + `npm run r2:sync`, resolving portable origin/User-Agent helpers and pure SQL formatters verified by `ingest-catalog.test.ts`.',
    },
    'scripts/ingest-translations.js': {
      name: 'ingest-translations.js',
      npmCommand: '`npm run translations:sync`',
      nodeApis: '`fs`, `path`, `https`',
      responsibility:
        `Queries Wikidata SPARQL endpoint with \`WIKIDATA_SPARQL_TIMEOUT_MS\` (\`${cli.wikidataSparqlTimeoutMs.toLocaleString('en-US')}ms\`) socket/request timeout aborts engaging local snapshot fallback (\`scripts/data/wikidata-translations-cache.json\`) and portable \`Bookarium-Gatekeeper/1.0\` headers (\`resolveUserAgent\`, \`resolveSiteOriginFallback\`) for multilingual FRBR work clusters, runs retry-hardened \`copyright !== true\` catalog FK pre-checks (\`filterValidCatalogBookIds\` defaulting to fail-closed \`throwOnError !== false\` with explicit \`false\` opt-out, strict \`--limit=\`/\`--output=\` parsing, & empty-DB safety), populates lean 4-column \`public.book_translations\` (\`work_id, book_id, language, is_original\`) via retry/bisecting \`upsertTranslationBatchesWithRetry\` while failing non-zero on persistent DB write failures, and appends Markdown-escaped \`appendTranslationsStepSummary\` (\`## 🌐 Relational Translations Sync — Run Report\`) to \`$GITHUB_STEP_SUMMARY\`.`,
    },
    'scripts/sync-featured-quotes.js': {
      name: 'sync-featured-quotes.js',
      npmCommand: '`npm run quotes:sync`',
      nodeApis: '`fs`, `path`, `@supabase/supabase-js`, `scripts/lib/cli-common.js`, `scripts/lib/r2-sigv4.js`, `scripts/lib/cli-progress.js`',
      responsibility:
        `Maintains a Two-Tier Bounded Quote Pool (\`Top ${cli.quotePopularPoolSize} Popular\` by \`download_count DESC\` + \`Rolling ${cli.quoteRecentPoolSize} Most Recent\` by \`id DESC\`) in \`public.books.quotes\` (excluding \`copyright === true\` across both automated pools and manual \`--ids\` runs) reading unabridged texts strictly from private Cloudflare R2 (\`books/<id>.txt.gz\` via \`r2-sigv4.js\` \`fetchBookTextFromR2\` without importing \`sync-r2-assets.js\`, enforcing \`--source=r2\` / \`auto\` -> \`r2\`, failing fast on unconfigured/partial \`R2_*\` credentials, rejecting retired \`--source=mirrors\`/\`--mirrors=\`/\`--delay-range=\` flags, and recording uncached volumes as non-sentinel \`r2-miss\` skips), consuming \`--diff-file=quote-diff.json\` from \`sync-gutenberg-catalog.js\`, scanning all currently quoted rows via partial B-Tree index \`idx_books_with_quotes_popular\` (\`fetchAllQuotedBookIds\` + \`resolveBookMetadataByIds\` + \`computeOutOfWindowPrunePlan\`) for Option-A \`1-for-1\` pruning up to \`--max-prune=<N>\` (\`DEFAULT_MAX_PRUNE_PER_RUN = ${cli.quoteMaxPrunePerRun}\`), evaluating infra failure exit thresholds via \`shouldFailFeaturedQuotesRun\`, preserving per-book progress logs at \`<= 100\` books while condensing larger manual runs into throttled \`cli-progress.js\` heartbeats + exception alerts, and logging startup \`Text Source\` telemetry plus \`From R2\` / \`R2 miss\` / \`🧹 Pruned\` counts to console and \`$GITHUB_STEP_SUMMARY\`.`,
    },
    'scripts/purge-vercel-cache.js': {
      name: 'purge-vercel-cache.js',
      npmCommand: 'CLI / CI Workflow Step',
      nodeApis: '`fs` (`$GITHUB_STEP_SUMMARY`)',
      responsibility:
        'Invalidates Vercel Edge Data/CDN cache tags (`POST https://api.vercel.com/v1/edge-cache/invalidate-by-tags?projectIdOrName={projectId}[&teamId={teamId}]` SWR default; `--hard-delete` for `dangerously-delete-by-tags`) in `16`-tag chunks via `--tags=...` at the end of non-dry-run `catalog-sync.yml` (gated on `*_mutated` `GITHUB_OUTPUT` flags; surgical `book:<id>`/`cover:<id>` tags for `<= 16` items), `r2-sync.yml` (SWR for `r2-swr-purge-tags.txt`, `--hard-delete` for `r2-purge-tags.txt`), `quotes-sync.yml` (`quotes`), and `translations-sync.yml` (`translations`) workflows—or selectively on demand via manual `cache-purge.yml` (`catalog`/`quotes`/`translations`/`covers`/`book-content` checkboxes, `--hard-delete`, `--target`, `--dry-run`)—with bounded `429`/`5xx`/network backoff retries, `Retry-After` support, clean `exit 0` skip when `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` are unset, and `$GITHUB_STEP_SUMMARY` reporting.',
    },
    'scripts/approval-gate.js': {
      name: 'approval-gate.js',
      npmCommand: '`npm run gate:approve`',
      nodeApis: '`fs`, `path`',
      responsibility:
        'Pre-commit governance gate enforcing a strict `npm run <script>` / `npm test` allowlist on `.agents/hooks.json` against `package.json` and failing closed via `validatePreCommitHookContent` on missing `.husky/pre-commit` hooks, exit-code masking (`||`, `;`, background `&`, `exit 0`, `set +e`, negated `!`, `true`), or unanchored/multi-line unguarded gate invocations.',
    },
    'scripts/open-browser.js': {
      name: 'open-browser.js',
      npmCommand: '`npm run dev:open`',
      nodeApis: '`child_process`, `http`, `https`',
      responsibility:
        'Cross-platform development utility validating local loopback URLs (`sanitizeLocalDevUrl` enforcing origin + strict `/[A-Za-z0-9/_.-]*` paths without query/hash/credentials) and launching `explorer.exe`/`open`/`xdg-open` cleanly via shell-free `spawn(..., { shell: false })`.',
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
    if (meta) {
      return { file: fileRel, ...meta };
    }
    return {
      name: fileRel.replace(/^scripts\//, ''),
      file: fileRel,
      npmCommand: '_Node.js Script_',
      nodeApis: '`fs`, `path`',
      responsibility: 'Node.js automation or maintenance script.',
    };
  });
}

function extractWorkspaceConfigAndGovernanceCatalog(rootDirPath) {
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
        'Configures dual-project Vitest 5 execution over a shared Vite server (`node` project for `99` pure-domain/API/script suites via `src/test/setup-node.ts` + `jsdom` 31 project for `255` DOM/React suites via `src/test/setup.ts`), environment-aware `maxWorkers` (`4` in CI / capped at `8` locally), and hard V8 coverage thresholds (`lines: 95%`, `statements: 95%`, `functions: 92%`, `branches: 85%`).',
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
    { path: 'src/app/', role: 'Next.js 16 App Router dual root layouts (`(app)` dynamic strict-nonce shell & `(public)` 24h Edge-cached ISR shell), global 404/error boundaries (`global-not-found.tsx`, `global-error.tsx`), 13 `(public)` ISR discovery hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/[code]`), metadata routes (`manifest.ts`, `robots.ts`, `sitemap.ts`), global providers (`providers.tsx`), edge/crawler asset handlers (`/covers/[file]`, `/og/books/[file]`), and serverless API route handlers (`/api/books/**`, `/api/profiles/card`, `/auth/callback`).' },
    { path: 'src/components/', role: `${counts.componentCount || 144} production React 19 UI components & motion config primitives organized across \`account/\` (incl. \`symposium/\`), \`accolades/\`, \`auth/\`, \`bookshelf/\`, \`motion/\`, \`presentation/\` (including \`bookshelf/\`, \`notebook/\`), \`profile/\`, \`pwa/\`, \`reader/\`, \`share/\`, \`symposium/\`, and \`ui/\`, each paired with co-located \`*.test.{ts,tsx}\` suites.` },
    { path: 'src/stores/', role: `${counts.storeCount || 10} Zustand client-side state stores (\`useBookshelfStore\`, \`useReaderStore\`, \`useAuthStore\`, \`useFellowshipStore\`, \`useAnnotationStore\`, \`useAccoladesStore\`, \`useHabitsStore\`, \`useJurisdictionStore\`, \`usePreferencesStore\`, \`useThemeStore\`) with \`localStorage\` persistence and bi-directional Supabase cloud outbox synchronization.` },
    { path: 'src/hooks/', role: `${counts.hookCount || 49} custom React hooks organized into \`queries/\` (TanStack Query v5 data fetching), \`reader/\` (Web Speech TTS, session coordinates, gestures, worker AST, reading ledger), and root UI/network/copyright hooks (\`useHourlyClock\`, \`useNetworkStatus\`, \`useOfflineBooks\`, \`useBookCopyright\`, \`useCatalogFilters\`, \`useCollectionAutoHeal\`).` },
    { path: 'src/lib/', role: `${counts.utilityCount || 76} domain computational engines, App Router route helpers, and adapters covering Gutenberg AST segmentation/pagination/reflow (\`gutenberg/\`), bounded client-side EPUB/HTML-ZIP parsing & cross-conversion (\`epub/\`: \`epub-reader.ts\`, \`export-rich-formats.ts\`), authoritative Supabase & bundled curated-fallback catalog resolution (\`catalog/\`: \`supabase-provider.ts\`, \`supabase-query-builder.ts\`, \`book-hydrator.ts\`, \`catalog-mappers.ts\`), shared LRU/coalescing & sync primitives (\`bounded-lru.ts\`, \`sync-primitives.ts\`), Satori OG PNG rendering (\`og-card-renderer.ts\`), isomorphic public sanctuary queries (\`public-profile-queries.ts\`), tab scrubbing (\`tab-scrubber.ts\`), Cloudflare R2 S3 SigV4 storage (\`r2-client.ts\`), Supabase SSR/browser clients (\`supabase/\`), multi-jurisdictional copyright (\`copyright-engine.ts\`), IndexedDB storage (\`offline-storage.ts\`), interval annotation partitioning (\`reader-annotator.ts\`), cloud sync engines (\`bookshelf-outbox.ts\`, \`bookshelf-shelf-crud.ts\`, \`bookshelf-cloud-sync.ts\`, \`fellow-marginalia-sync.ts\`, \`reader-cloud-sync.ts\`, \`auth-profile-sync.ts\`, \`auth-credentials-actions.ts\`), and co-located \`src/app/**\` server route utilities (\`metadata-cache.ts\`, \`cover-asset.ts\`, \`asset-renders.ts\`, \`reader-layout-utils.ts\`, \`profile-layout-utils.ts\`, \`profile-card-render.ts\`).` },
    { path: 'src/config/', role: `${counts.configCount || 13} centralized design token, routing, theme, language, era, literary quote, and ${counts.featuredHeroBookCount || runtimeSpec.featuredHeroBookCount}-masterwork curated anthology configuration modules.` },
    { path: 'src/types/', role: `${counts.typeCount || 4} canonical TypeScript type contract modules (\`book.types.ts\`, \`database.types.ts\`, \`catalog.types.ts\`, \`accolades.types.ts\`) defining zero-any domain and PostgreSQL row schemas.` },
    { path: 'src/workers/', role: 'Dedicated off-thread Web Worker (`gutenberg.worker.ts`) executing Gutenberg plain-text segmentation and virtual page layout calculations.' },
    { path: 'src/mocks/ & src/test/', role: 'Hermetic MSW v3 Node interception server (`server.ts`, `handlers.ts`, `handlers.test.ts`, fail-closed `handleUnhandledMswFrame` / `assertUnhandledMswFrameAllowed` / `handleUnhandledMswRequest`), dual-environment test bootstraps (`setup.ts` for JSDOM, `setup-node.ts` for pure-Node), and zero-`any` typed fixture factories (`factories.ts`).' },
    { path: 'public/', role: `Progressive Web App Service Worker (\`public/sw.js\` \`${counts.swVersionLabel || 'v10'}\`), static OpenGraph card (\`public/og/site.png\`), and multi-resolution soaring open book brand emblem icons (\`favicon.ico\`, \`icon.svg\`, \`public/icons/*.png\`).` },
    { path: 'supabase/', role: `Idempotent PostgreSQL schema (\`schema.sql\`) with ${counts.dbTableCount || 16} tables, ${counts.dbPolicyCount || 50} RLS policies, ${counts.dbFunctionCount || 17} functions/guards, and ${counts.dbIndexCount || 25} explicit indexes, plus offline SQL seeds (\`seed_books.sql\`, \`seed_translations.sql\`).` },
    { path: 'scripts/', role: `${counts.nodeScriptCount || 27} Node.js CLI automation, Babel AST documentation compilation (\`lib/ast-parser.js\`, \`lib/mermaid-validator.js\`, \`lib/schema-workflow-parser.js\`, \`lib/cli-common.js\`), stateless SAST verification (\`lib/sast-validators.js\`), shared zero-dependency R2 SigV4 transport (\`lib/r2-sigv4.js\`), shared Project Gutenberg \`rsync\` engine (\`lib/gutenberg-rsync.js\`), TTY/CI progress telemetry (\`lib/cli-progress.js\`), custom ESLint AST & request-taint security rules (\`eslint-rules/bookarium-security.js\`, \`eslint-rules/security-taint-helpers.js\`), 7-Gateway verification (\`verify-build.js\`), Gutenberg catalog streaming (\`sync-gutenberg-catalog.js\`), Cloudflare R2 delta syncing & read-only content scanning (\`sync-r2-assets.js\`, \`scan-r2-content.js\`), R2-only featured quotes extraction (\`sync-featured-quotes.js\`), and Wikidata FRBR translation clustering (\`ingest-translations.js\`) tools, plus offline authority cache (\`scripts/data/\`) and CLI test suites.` },
    { path: 'docs/', role: `Living architectural hub (\`ARCHITECTURE.md\`) + 7 modular subsystem docs in \`docs/architecture/\`, ${adrCount} Architecture Decision Records (\`DECISIONS.md\` Hub Index: ${decisionsCorpus.activeAdrs.length} active across ${decisionsCorpus.subDocs.length} slices in \`docs/decisions/\` + ${decisionsCorpus.archivedAdrs.length} archived in \`docs/decisions/archive/\`), AST-compiled parser & behavioral contract specifications (\`GUTENBERG_PARSER.md\`, \`SYSTEM_CONTRACTS.md\`), CI/CD runbook (\`PIPELINE_GUIDE.md\`), GitHub Actions operator runbook (\`GITHUB_ACTIONS.md\`), infrastructure tiers & platform guardrails guide (\`INFRASTRUCTURE.md\`), and live 7-Gateway quality telemetry (\`QUALITY_AUDIT_REPORT.md\`, \`quality-audit-results.json\`).` },
    { path: '.github/workflows/ & .husky/', role: 'Automated GitHub Actions CI/CD, security scanning & release publisher (`ci.yml`, `codeql.yml`, `dependency-review.yml`, `release.yml`, all 40-char commit-SHA pinned), unified Sunday sequential catalog/R2/translation/quote ingestion (`catalog-sync.yml` with permanent `catalog-cache` GitHub Release snapshot & `quote-diff.json` handoff), automated `catalog-cache` Git tag advancement (`catalog-tag-sync.yml`), on-demand manual maintenance, R2 backfill, R2 content scan & cache purge workflows (`r2-sync.yml`, `r2-content-scan.yml`, `translations-sync.yml`, `quotes-sync.yml`, `cache-purge.yml`), GitHub collaboration/automation templates (`ISSUE_TEMPLATE/*.yml`, `pull_request_template.md`, `dependabot.yml`, `FUNDING.yml`, `.github/assets/README.md`), plus Husky pre-commit quality gates.' },
  ];

  let auditTotals = { suites: counts.totalSuites || 356, tests: '3,439' };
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
    { file: 'docs/ARCHITECTURE.md', mode: '100% AST-Generated (Hub + `docs/architecture/` Slices)', generator: '`scripts/generate-architecture-matrix.js`', role: 'Modular 360° repository architecture suite: hub `docs/ARCHITECTURE.md` (Telemetry, End-to-End Diagram 1, Subsystem TOC & Gateway overview) linking 7 focused `docs/architecture/*.md` specifications housing Diagrams 2–17, event/state-flow bus, sequence workflows, SEO crawler/metadata routing, integration/failure/caching/env matrices, component/store/hook/utility/config/type catalogs, database schema & indexes, testing harness, and AST dependency topology.' },
    { file: 'docs/DECISIONS.md', mode: 'Active/Archive Hub Ledger (`docs/decisions/` + `archive/`)', generator: '`_Append-Only Ledger_ (Validated in Pass 5)`', role: `Active/Archive Hub Index + Decommissioned Decisions Ledger tracking ${decisionsCorpus.activeAdrs.length} canonical active ADRs in \`docs/decisions/*.md\` and ${decisionsCorpus.archivedAdrs.length} archived tombstones in \`docs/decisions/archive/*.md\` (ADR-001 through ${adrRangeEnd}).` },
    { file: 'docs/GUTENBERG_PARSER.md', mode: '100% AST-Generated', generator: '`scripts/generate-parser-docs.js`', role: 'Technical reference for Gutenberg plain-text segmentation, paragraph reflow, virtual pagination, passage extraction, standalone HTML5/EPUB 3 export pipelines, and rich `.epub`/`.html.zip` archive sanitization & cross-conversion (`src/lib/epub/`).' },
    { file: 'docs/SYSTEM_CONTRACTS.md', mode: '100% AST-Generated', generator: '`scripts/generate-contracts-docs.js`', role: 'Code-level `@scope`, `@invariant`, `@rationale`, and `@adr` behavioral contracts, AST blast radius, cross-boundary touchpoints, and priority contract queue across all `src/` and `scripts/` modules.' },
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

const ARCH_SUBDOC_SPECS = [
  {
    file: 'docs/architecture/reader-components-and-state.md',
    slug: 'reader-components-and-state.md',
    title: 'Focus Reader, Components, Zustand State & Domain Contracts',
    diagrams: 'Diagrams 2–3, 17',
    summary:
      'Focus Reader state & typography (`Diagram 2`), Bookmarks & Continue Reading ledger (`Diagram 3`), Multi-Format Rich Archive lifecycle (`Diagram 17`), Babel-extracted Component Props Matrix, 10 Zustand stores, config tokens, and TypeScript models.',
  },
  {
    file: 'docs/architecture/event-bus-and-runtime-flows.md',
    slug: 'event-bus-and-runtime-flows.md',
    title: 'Event Bus, Reactive Signals & Runtime Execution Workflows',
    diagrams: 'Diagrams 4–7',
    summary:
      'Cross-store/Worker/DOM Event Bus (`Diagram 4`), reactive signals & account erasure matrices, and temporal `sequenceDiagram` flows for Cold Launch, Focus Reader/R2 Stream, and Offline Replay (`Diagrams 5–7`).',
  },
  {
    file: 'docs/architecture/routes-hooks-and-engines.md',
    slug: 'routes-hooks-and-engines.md',
    title: 'API Routes, App Router, Hooks, Domain Engines, SEO & Edge Proxy',
    diagrams: 'Diagram 16',
    summary:
      'Edge & Serverless API route handlers, App Router entrypoints, TanStack Query & Reader hooks, pure domain engines, Technical SEO & Structured Metadata routing (`Diagram 16`), Web Worker + PWA Service Worker runtime, and `src/proxy.ts`.',
  },
  {
    file: 'docs/architecture/database-and-pipelines.md',
    slug: 'database-and-pipelines.md',
    title: 'Background Data Pipelines, Database RLS & Query-to-Index Contracts',
    diagrams: 'Diagram 8',
    summary:
      'GitHub Actions & Database Ingestion Topology (`Diagram 8`), CLI & workflow inventory, PostgreSQL RLS policies/functions/indexes, seed artifacts, and 78k-row anti-timeout query contracts.',
  },
  {
    file: 'docs/architecture/integrations-failure-and-ops.md',
    slug: 'integrations-failure-and-ops.md',
    title: 'Caching Strategy, External Integrations, Failure Modes & Edge Ops',
    diagrams: 'Diagrams 10–13',
    summary:
      'Multi-tier data pulling & caching strategy, External Integration Boundaries (`Diagram 10`), Failure Modes & Self-Healing (`Diagram 11`), Edge Routing & Weekly Cron (`Diagram 12`), 5-Layer CDN/R2 Caching (`Diagram 13`), and Performance Budgets.',
  },
  {
    file: 'docs/architecture/security-and-fellowship.md',
    slug: 'security-and-fellowship.md',
    title: 'Environment Bindings, Security Trust Zones & Fellowship Topology',
    diagrams: 'Diagrams 14–15',
    summary:
      'AST-verified `.env.example` bindings, Trust-Zone request-taint topology, Auth/Recovery & Session Revocation (`Diagram 14`), and Reader Circles, Symposium & Trigger Guards (`Diagram 15`).',
  },
  {
    file: 'docs/architecture/ast-topology-and-tooling.md',
    slug: 'ast-topology-and-tooling.md',
    title: 'Testing Pipeline, Repository Topology, AST Call Graph & Node Tooling',
    diagrams: 'Diagram 9',
    summary:
      'Hermetic Testing & SAST Pipeline (`Diagram 9`), suite distribution, Repository & Living Docs map, cross-boundary & `src/`/`scripts/` AST topology matrices, Node.js dependency stack, CLI tools, and workspace manifests.',
  },
];

function relativizeArchitectureLinks(markdown, targetRelPath) {
  const isSubdoc = targetRelPath.startsWith('docs/architecture/');
  const docsPrefix = isSubdoc ? '../' : '';
  const repoPrefix = isSubdoc ? '../../' : '../';
  const out = [];
  let inFence = false;
  for (const line of String(markdown || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }
    const rewritten = line.replace(/\]\((?:<([^>\r\n]+)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))\)/g, (full, angleTarget, plainTarget) => {
      const rawTarget = angleTarget || plainTarget;
      const wrap = (dest) =>
        angleTarget || dest.includes('(') || dest.includes(')') ? `](<${dest}>)` : `](${dest})`;
      if (
        !rawTarget ||
        /^(?:https?:|mailto:|file:|#|\.\.\/|\.\/|architecture\/)/i.test(rawTarget)
      ) {
        return full;
      }
      const hashIdx = rawTarget.indexOf('#');
      const pathPart = hashIdx === -1 ? rawTarget : rawTarget.slice(0, hashIdx);
      const hashPart = hashIdx === -1 ? '' : rawTarget.slice(hashIdx);
      if (!pathPart) return full;
      if (pathPart.startsWith('docs/architecture/')) {
        const subName = pathPart.slice('docs/architecture/'.length);
        return isSubdoc ? wrap(`${subName}${hashPart}`) : wrap(`architecture/${subName}${hashPart}`);
      }
      if (pathPart.startsWith('docs/')) {
        const docSub = pathPart.slice('docs/'.length);
        return wrap(`${docsPrefix}${docSub}${hashPart}`);
      }
      const diskCheckRel = pathPart.endsWith('/') ? pathPart.slice(0, -1) : pathPart;
      if (diskCheckRel && fs.existsSync(path.join(rootDir, diskCheckRel))) {
        return `](${repoPrefix}${pathPart}${hashPart})`;
      }
      return full;
    });
    out.push(rewritten);
  }
  return out.join('\n');
}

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
  const workspaceConfigs = extractWorkspaceConfigAndGovernanceCatalog(rootDir);
  const envCatalog = extractEnvironmentDependencyCatalog(rootDir, srcDir);
  const dbCatalog = extractDatabaseCatalog(rootDir);
  const nodeScripts = extractNodeScriptsCatalog(rootDir);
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

  const timestamp = new Date().toISOString().split('T')[0];

  let totalLinks = 0;
  for (const data of graph.values()) {
    totalLinks += data.imports.length;
  }

  const sliceBuckets = new Map();
  let lines = [];
  const switchBucket = (bucketKey) => {
    lines = [];
    sliceBuckets.set(bucketKey, lines);
  };
  switchBucket('hubIntro');
  lines.push(
    '# Architecture Matrix & Living Technical Reference — Bookarium',
    '',
    '> **Auto-Generated Living Architecture**: Programmatically compiled from Source AST via `scripts/lib/ast-parser.js` (Governance Rule 2).  ',
    `> **Last Synchronized**: \`${timestamp}\`  `,
    `> **Topology Health**: \`${graph.size}\` Modules Analyzed • \`${totalLinks}\` Static Linkages • \`${circularHealth.cycleCount}\` Circular Dependencies • \`${layerViolations.length}\` Layer Violations • \`${orphans.length}\` Orphaned Modules`,
    '',
    '---',
    '',
    '## 🏛️ System Architecture & Data Flow',
    '',
    'Bookarium delivers a **100% Free, End-User Zero-Key Public Domain Reader** backed by self-hosted Supabase PostgreSQL + private Cloudflare R2 storage (`books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, `covers/<id>.jpg`), bundled Curated Archive fallback (`curated-fallback.ts`), real-time telemetry, and offline-first deterministic state isolation.',
    '',
    '### 1. End-to-End System Context & Data Flow',
    '',
    '```mermaid',
    'flowchart TD',
    '    User["👤 Reader / Scholar"]',
    '',
    '    subgraph ClientLayer ["Client PWA & Offline Runtime (Next.js 16 + React 19)"]',
    `        AppShell["🖥️ App Shell, Providers & SW\\n(providers.tsx • ServiceWorkerRegister • ${swMeta.versionLabel} • Vercel Telemetry)"]`,
    '        CatalogViews["📚 Catalog, Discovery Hubs, Shelves, Bookmarks, Notebook & Sanctuary\\n(/ • /genres* • /collections* • /authors* • /eras* • /popular* • /languages/* • /bookshelf • /bookmarks • /notebook • /u/[username])"]',
    '        ReaderRuntime["📖 Focus Reader, Web Speech & Drawers\\n(/read/[id] • Worker Plain-Text AST • Pure-JSX EPUB/HTML-ZIP • Export)"]',
    '        AccountLegal["🔐 Account Hub & Legal Governance\\n(/account • Turnstile Auth • Privacy • Terms • Copyright)"]',
    `        Stores["⚡ 10 Zustand Stores & Cloud Outbox\\n(9 LocalStorage + Jurisdiction • ${runtimeSpec.stores.preferencesKeyCount}-Key Prefs • 7-Store RLS Sync)"]`,
    `        OfflineIDB[("📦 IndexedDB Offline Cache (${runtimeSpec.caches.offlineDbName})\\n(.txt & binary archiveBlob capped at ${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB default • ${runtimeSpec.caches.maxCachedCovers} covers)")]`,
    '        TanStack["🔄 TanStack Query v5 Layer\\n(useBooks SSR initialData • useBookContent • useRichBookArchive • useBookTranslations)"]',
    '    end',
    '',
    `    subgraph EdgeLayer ["Vercel Global Edge, Proxy & Serverless Routes (${runtimeSpec.vercel.region})"]`,
    '        RootProxy["🛡️ Root Proxy (src/proxy.ts)\\n(Matched (app) HTML/Auth Routes • Excludes /api/books/content & (public) Hubs • Scraper 403 • CSP Nonce)"]',
    '        ApiCatalog["⚡ Catalog, Taxonomies & 24h ISR Discovery Hubs\\n(/ • (public) 24h ISR /genres*../languages/* • /api/books • /api/books/taxonomies • /api/books/translations • /api/profiles/card • Sitemap)"]',
    '        ApiContent["📦 Non-OG R2 Proxy, OG Cards & Auth Gateways\\n(/api/books/content [Life+100 Vary] • /covers/[file] • /og/books/[file] • public/og/site.png • /auth/callback)"]',
    `        PolicyEngine["⚖️ Multi-Jurisdiction & Safety Engine\\n(US 1930, Life+70/80/100 • Joint/Translator • ${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h LRU • Advisories)"]`,
    '        CuratedFallback["📚 Curated Fallback Archive\\n(featured-books.ts • 27 Classics)"]',
    '    end',
    '',
    '    subgraph InfraAndOps ["Cloud Persistence, Private R2 & Autonomous CLI Ops"]',
    `        SupabaseCloud[("🗄️ Supabase PostgreSQL + Auth (${dbCatalog.tables.length} RLS Tables • ${dbCatalog.indexes.length} Indexes)\\n(78k+ books • FRBR translations • profiles • shelves • progress • habits)")]`,
    '        CloudflareR2[("☁️ Cloudflare R2 Private Bucket\\n(covers/*.jpg • books/*.txt.gz • *.epub • *.html.zip • _meta state)")]',
    '        OpsPipelines["🔄 GitHub Actions & CLI Sync Engines\\n(catalog-sync + Fault-Isolated R2/Trans/Quotes • Purge • 7-Gateway CI)"]',
    '        ExternalSources["🏛️ Official PG rsync & Wikidata CC0\\n(ftp.ibiblio.org ↔ aleph • SPARQL • CLI Only)"]',
    '    end',
    '',
    '    User --> RootProxy',
    '    RootProxy --> AppShell',
    '    AppShell --> CatalogViews',
    '    AppShell --> ReaderRuntime',
    '    AppShell --> AccountLegal',
    '    CatalogViews --> TanStack',
    '    ReaderRuntime --> TanStack',
    '    CatalogViews <--> Stores',
    '    ReaderRuntime <--> Stores',
    '    AccountLegal <--> Stores',
    '    ReaderRuntime <--> OfflineIDB',
    '    CatalogViews -->|"Adaptive Offline Catalog"| OfflineIDB',
    '    TanStack -->|"API & Metadata"| ApiCatalog',
    '    TanStack -->|"Text, EPUB, HTML-ZIP & Covers"| ApiContent',
    '    ApiCatalog --> PolicyEngine',
    '    ApiContent --> PolicyEngine',
    '    PolicyEngine --> SupabaseCloud',
    '    PolicyEngine -.->|"No-DB Fallback"| CuratedFallback',
    '    ApiContent -->|"SigV4 Zero-Egress"| CloudflareR2',
    '    Stores -->|"7-Store RLS Sync & Auth"| SupabaseCloud',
    '    OpsPipelines -->|"Weekly Delta, FRBR & Quotes"| SupabaseCloud',
    '    OpsPipelines <-->|"R2 Sync & Scans"| CloudflareR2',
    '    OpsPipelines -.->|"CLI-Only rsync & SPARQL"| ExternalSources',
    '    OpsPipelines -.->|"Selective Tag Purge"| RootProxy',
    '```',
  );

  switchBucket('readerDiagramsAndState');
  lines.push(
    '### 2. Focus Reader State & Typography Engine',
    '',
    '```mermaid',
    'flowchart LR',
    '    subgraph ReaderState ["Zustand Reader & Fellowship Stores (useReaderStore • useFellowshipStore)"]',
    '        ActiveBook["Active Book Metadata"]',
    '        FontSize["Font Size: 12px - 36px (15px/17px/18px Device-Adaptive Default)"]',
    '        FontFamily["Font Family: Serif | Sans | Mono"]',
    '        LineHeight["Line Height: 1.2 - 2.6"]',
    '        Brightness["Page Brightness: 30% - 100%"]',
    '        ColumnWidth["Column Width: Narrow (576px) | Normal (768px) | Wide (1024px)"]',
    '        ReadingMode["Reading Mode: Paginated | Scroll"]',
    '        PageTransition["Page Transition: 3d | fade | off"]',
    '        Theme["Theme: Light | Dark | Sepia"]',
    '        Progress["Global Page & Book Progress %"]',
    '        Positions["Reading Positions Map\\n(exact chapter, page, row-snapped bookmarkRow & reflow-resilient bookmarkText)"]',
    '        FellowState["Active Symposium & Companion Coordinates\\n(useFellowshipStore)"]',
    '    end',
    '',
    '    subgraph ParsingEngine ["Gutenberg Plain-Text & Rich Archive AST"]',
    '        RawText["Raw Plain Text Stream"]',
    '        WorkerPool["Persistent Web Worker Thread\\n(useGutenbergParserWorker)\\n• Kept alive across font/spacing tweaks\\n• Synchronous useMemo main-thread fallback"]',
    '        Reflow["reflowGutenbergParagraphs\\n(Normalizes 70-col hard wraps)"]',
    '        TOCFilter["Front-Matter TOC Suppressor"]',
    '        Segmentation["Chapter Section Segmentation"]',
    '        VirtualPages["Virtual Continuous Page Spread (5600 chars/pg)"]',
    '        RichArchive["EPUB / -h.zip Archive Engine\\n(useRichBookArchive -> epub-reader.ts)\\n• Pre-Inflation Zip Bounds & DOMParser Allowlist\\n• Local 451 Verification & Synchronous Reflow"]',
    '        ',
    '        RawText --> WorkerPool',
    '        WorkerPool --> Reflow',
    '        Reflow --> TOCFilter',
    '        TOCFilter --> Segmentation',
    '        Segmentation --> VirtualPages',
    '    end',
    '',
    '    subgraph ReaderView ["Dedicated Focus Reader (src/app/(app)/read/[id]/page.tsx -> BookReaderClient.tsx • useReaderBookIdentity • useReaderCloudSync • useReaderKeyboardShortcuts • useReaderSurfaceAnnotations • useReaderHabitTelemetry)"]',
    '        Toolbar["Top Editorial Reader Bar & Sliding Tray (ReaderHeader • Share Action + Desktop lg: Tools • Tactile Slide)"]',
    '        SubHeader["Sub-Header Status Ribbon (ReaderSubHeaderRibbon • AnimatePresence)"]',
    '        ContentArea["Book Page Rendering Area (ReaderSurface • EpubContentRenderer • data-epub-nonprose • container-scoped epub- anchors • useHighlightAdjustSession • useRowBookmarkController • useReaderTextSelection • ReaderAnnotatedProse • ReaderPageCurlOverlay • reader-bookmark-geometry.ts)"]',
    '        ProgressBar["Top Reading Progress Indicator"]',
    '        ResumeToast["Exact-Page Auto-Resume Toast"]',
    '        FooterBar["Sticky Bottom Pagination, Draft Page Jump & Unified Mobile/Tablet (<1024px) Tools Pod (ReaderFooter draftPage • ReaderFloatingToolsPod keyboard slider)"]',
    '        TOC["Table of Contents Drawer (ReaderTocDrawer)"]',
    '        SearchDrawer["In-Book Search Drawer (ReaderSearchDrawer)"]',
    '        LangDrawer["Language Editions Drawer (ReaderLanguageDrawer)"]',
    '        Controls["Appearance & Typography Popover (ReaderControls pinned header • ReaderSliderWithPresets • ThemeIcon • Brightness 30%-100%, Theme, Page Turn, Custom Defaults)"]',
    '        AudioBar["Speech Narration Bar (ReaderSpeechBar drawer-clear mini-pill • SpeechTransportControls • SpeechVoiceAndSpeedControls Escape/outside dismiss • Bookmark p. X Pill)\\n(useReaderSpeech • sentenceSpans • SpeechSynthesis • 0.85x-2.0x)"]',
    '        HighlightPop["Highlight & Selection Adjust Overlays (TextHighlightPopover • ReaderHighlightAdjustOverlay • + Sentence/+ Paragraph)"]',
    '        AnnotDrawer["Annotations Drawer (ReaderAnnotationsDrawer • ReaderDrawerBookmarkCard keyboard jump • ReaderAnnotationCard --notebook-card-tint & Copy Citation)\\n(7 Archival Highlighters • Pinned Bookmark • Symposium Marginalia • Spoiler Shield)"]',
    '        InfoModal["Archival Metadata Modal (GutenbergInfoModal)"]',
    '        ShareModal["Social Share, Read Together Symposium Invite & Canvas Reading Card Modal (ReaderShareModal • SymposiumInviteModal • SocialSharePanel.tsx • reading-card-export.ts)"]',
    '    end',
    '',
    '    subgraph Persistence ["Browser LocalStorage, IndexedDB & Supabase Cloud"]',
    '        LSPrefs[("bookarium-reader-preferences, bookarium-navigation-preferences & bookarium-theme-preference\\n(theme, font, spacing, brightness, stickyScroll, readingProgress, readingPositions, preferences-sync.ts -> public.profiles.preferences JSONB)")]',
    '        LSAnnot[("bookarium-annotations-storage, annotation-cloud-sync.ts & fellow-marginalia-sync.ts\\n(useAnnotationStore highlights & reflections)")]',
    '        IDBStorage[("IndexedDB (useOfflineBooks)\\n(unabridged offline volumes)")]',
    '        CloudProgress[("⚡ Supabase Cloud\\npublic.reading_progress & reader-cloud-sync.ts\\n(2s Debounced Sync, Authoritative Watermark & Restore • scroll_offset & bookmark_text)")]',
    '        CloudSymposium[("⚡ Supabase Cloud\\npublic.symposium_sessions, user_annotations & fellowship-cloud-sync.ts\\n(Companion Progress & Fellow Marginalia)")]',
    '    end',
    '',
    '    Toolbar -->|"Adjust Size / Family / Width / Theme"| FontSize',
    '    Toolbar -->|"Open Metadata"| InfoModal',
    '    Toolbar -->|"Open Share Card"| ShareModal',
    '    Controls -->|"Tweak Settings"| LineHeight',
    '    FooterBar -->|"Page Flip / Jump"| Progress',
    '    TOC -->|"Select Chapter (p. X)"| Positions',
    '    SearchDrawer -->|"Jump to Match (p. X)"| Positions',
    '    LangDrawer -->|"Switch Translation"| ActiveBook',
    '    VirtualPages --> ContentArea',
    '    RichArchive -->|"Pure JSX AST (3d -> fade)"| ContentArea',
    '    ActiveBook --> ContentArea',
    '    FontSize --> ContentArea',
    '    FontFamily --> ContentArea',
    '    LineHeight --> ContentArea',
    '    Brightness --> ContentArea',
    '    ColumnWidth --> ContentArea',
    '    ReadingMode --> ContentArea',
    '    PageTransition --> ContentArea',
    '    Theme --> ContentArea',
    '    FellowState -->|"Companion Progress & Milestone Dispatches"| SubHeader',
    '    Progress --> ProgressBar',
    '    Positions --> ResumeToast',
    '    Positions --> ContentArea',
    '    AudioBar -->|"Sentence Highlight Sync, Bookmark/Scroll Start & Auto-Scroll"| ContentArea',
    '    HighlightPop <-->|"Select / Save Passage"| ContentArea',
    '    AnnotDrawer -->|"Render Highlights"| ContentArea',
    '    AnnotDrawer <--> LSAnnot',
    '    AnnotDrawer <-->|"Symposium RLS"| CloudSymposium',
    '    FellowState <-->|"Authenticated RLS"| CloudSymposium',
    '    ContentArea <--> IDBStorage',
    '    FontSize <--> LSPrefs',
    '    Positions <--> LSPrefs',
    '    Positions <-->|"Authenticated"| CloudProgress',
    '```',
    '',
    '---',
    '',
    '### 3. Bookmarks & Continue Reading Ledger Architecture',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph Storage ["Persistent State Stores"]',
    '        RS["📖 useReaderStore\\n• readingPositions (chapter, page, bookmarkRow & bookmarkText — cleared on finished)\\n• readingProgress (0-100%)\\n• openReader(book) [warm cache]"]',
    '        BS["⚡ useBookshelfStore\\n• savedBooks []\\n• recentBooks [] (cached identity)\\n• bookStatuses {} (\'currently_reading\', \'finished\' resets bookmark)"]',
    '        IDB["📦 IndexedDB (useOfflineBooks)\\n• Atomic offlineBookIds & offlineBooks (Promise.allSettled + syncEpochRef)"]',
    '    end',
    '',
    '    subgraph LedgerHook ["useContinueReadingLedger Hook"]',
    '        FilterActive["Active Telemetry Filter\\n(readingPositions exists OR readingProgress > 0)\\n⚠️ Excludes un-opened shelved books"]',
    '        MissingCheck{"Missing Identity or\\nPlaceholder Author?"}',
    '        QueryMissing["🔄 useBooks(ids: missingIds)\\n(TanStack Query - Catalog Seam)"]',
    '        EnrichDict["Enriched Book Dictionary (setOrMergeBook)\\n(savedBooks + recentBooks + offlineBooks + queryResults • Author Merge Guardrails)"]',
    '        Parser["Canonical Utilities (@/lib/utils & @/lib/book-metadata)\\n• formatAuthorNames (reverse \'Last, First\' & strip dates)\\n• cleanBookTitle (strip Gutenberg prefixes in book-metadata.ts)\\n• formatRelativeTime (\'Recently\', \'2h ago\')"]',
    '        Assembly["Assemble ActiveReadingVolume[]\\n• progress, chapter, coordinates, lastReadAt\\n• status (in_progress / completed / on_hold)\\n• isOffline / Not Downloaded badge • Line X & bookmarkText"]',
    '        FilterSort["Client Search & Status Filter\\n• \'all\' | \'in_progress\' | \'completed\' | \'on_hold\' | \'downloaded\'\\n• Integrated CollectionToolbar token matching\\n• Multi-mode sort (\'recent\' | \'title\' | \'author\' | \'progress\') + Direction Toggle (↑/↓)"]',
    '    end',
    '',
    '    subgraph UI ["Presentation Layer (BookmarksView.tsx)"]',
    '        Header["SectionHeader (\'Continue Reading & Bookmarks\')\\n• Eyebrow, Flank lines, Clear Bookmarks modal\\n• Mark as Finished modal (conditional bookmark-reset notice)"]',
    '        Search["CollectionToolbar\\n(Search, Sort & Status Filter)"]',
    '        Tabs["Status Filter Options (All, In Progress, Completed, On Hold, Downloaded)"]',
    `        Cards["BookmarkCard.tsx (Visual Ledger)\\n• Top silk ribbon (origin-top scale-y-110) & compact status pill\\n• Cover-biased radial aura & 135deg fade (Light/Dark-Sepia oklch)\\n• 2-col archival grid (~580px width) & mobile scroll focus (<1024px)\\n• Shared resolveBookSymposiumState indicator + clickable Title (Resume), Author (/compendium?author=) & inline Link Copy (${runtimeSpec.hooks.tooltipDelayMs}ms Tooltip & Copied!)\\n• Reading coordinates & Line X badge"]`,
    '        CardActions["Card Controls & Focus Release\\n• Format downloads (DownloadDrawer) & Favorite/Bookshelf curation\\n• 4-state square offline button & eviction modal\\n• Status dropdown (Finished bookmark reset modal) & cursor-exit release"]',
    '        ResumeAction["Dedicated 1-Click Resume / Read Again CTA & Pre-Mounted DownloadDrawer\\n• Seed useReaderStore.openReader(book) [Warm Cache]\\n• router.push(\'/read/\' + id)"]',
    '    end',
    '',
    '    RS --> FilterActive',
    '    FilterActive --> MissingCheck',
    '    BS --> MissingCheck',
    '    IDB --> MissingCheck',
    '    MissingCheck -->|"Yes (e.g. un-shelved #55179)"| QueryMissing',
    '    QueryMissing --> EnrichDict',
    '    MissingCheck -->|"No"| EnrichDict',
    '    BS --> EnrichDict',
    '    IDB --> EnrichDict',
    '    EnrichDict --> Parser',
    '    Parser --> Assembly',
    '    IDB --> Assembly',
    '    IDB -->|"isBookOffline Filter"| FilterSort',
    '    Assembly --> FilterSort',
    '    FilterSort --> Cards',
    '    Header --> Search',
    '    Search --> FilterSort',
    '    Tabs --> FilterSort',
    '    Cards --> CardActions',
    '    CardActions --> ResumeAction',
    '    ResumeAction -->|"Warm Reader Transition (0 CLS)"| RS',
    '```',
    '',
    '---',
    '',
    '### 17. Multi-Format Rich Archive Lifecycle & Cross-Conversion',
    '',
    '```mermaid',
    'flowchart LR',
    '    subgraph IngestionPipeline ["CLI R2 Fallback & Metadata Reconciliation"]',
    `        R2Pass3["⚙️ scripts/sync-r2-assets.js Pass 3\\n• Sub-chunks unrecoverableTexts (batch ${runtimeSpec.cli.r2RichFallbackBatchSize})\\n• PK magic-byte check max ${runtimeSpec.r2.maxArchiveMb} MiB (.epub / .html.zip)"]`,
    '        FormatSync["🔄 sync-gutenberg-catalog.js (--reconcile-formats)\\n• Sets public.books.content_format (txt, epub, html_zip, none)"]',
    '    end',
    '',
    '    subgraph DeliveryAndCache ["Edge R2 Delivery & Bounded Offline Storage"]',
    `        ApiStream["🛡️ /api/books/content?type=epub|html_zip\\n• Strict Private R2 (MAX_R2_ARCHIVE_BYTES=${runtimeSpec.r2.maxArchiveMb} MiB)\\n• ${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s Idle Timeout & Vercel-Cache-Tag: book-content"]`,
    '        RichHook["🪝 useRichBookArchive.ts\\n(Checks IndexedDB archiveBlob + Local 451 Gate before Edge Stream)"]',
    `        OfflineBlob[("📦 IndexedDB archiveBlob\\n(Bounded by offlineStorageLimitMb: ${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB default)")]`,
    '    end',
    '',
    '    subgraph ParseRenderExport ["Pure-JSX Browser AST & Cross-Conversion"]',
    `        ZipParser["🧩 epub-reader.ts: parseRichArchive()\\n• ${runtimeSpec.epub.maxCompressedMb}/${runtimeSpec.epub.maxUnpackedMb} MiB, ${runtimeSpec.epub.maxEntryCount.toLocaleString('en-US')}-entry & 500-spine pre-inflation filter bounds\\n• Namespace-scoped DOMParser allowlist + epub- ID prefixing (0 raw HTML)"]`,
    '        JsxRenderer["🖼️ EpubContentRenderer.tsx\\n• Pure React JSX AST + magic-byte raster blob: URLs (revoked cleanly)\\n• containerRef-scoped #epub- scroll, TTS & fontSize reflow (fade)"]',
    '        RichExport["📤 export-rich-formats.ts & DownloadDrawer\\n• HTML-ZIP to/from EPUB 3 cross-conversion + CSP-hardened HTML\\n• Client country 451 check, unwrapped XHTML & R2 Pass-Through"]',
    '    end',
    '',
    '    R2Pass3 -->|"r2-format-report.json"| FormatSync',
    '    FormatSync -->|"content_format Metadata"| ApiStream',
    '    R2Pass3 -->|"Private R2 Binary Archive"| ApiStream',
    '    ApiStream -->|"Attachment Stream"| RichHook',
    '    RichHook <-->|"Optional User Save"| OfflineBlob',
    '    RichHook -->|"Uint8Array Archive"| ZipParser',
    '    ZipParser -->|"Clean RichChapterAST"| JsxRenderer',
    '    OfflineBlob -.->|"Offline Rich Export"| RichExport',
    '    ApiStream -.->|"Online Rich Export"| RichExport',
    '```',
    '',
    '---',
    '',
    '## 🧩 Component Catalog & Props Interface Matrix',
    '',
    `Auto-extracted dynamically from **${components.length} Production UI Components** using Babel AST:`,
    '',
    '| Component | Category | Exported Props Interface | Primary Props & Signals | Module Link |',
    '| :--- | :--- | :--- | :--- | :--- |',
  );

  const formatComponentCategory = (cat) => {
    if (cat === 'ui') return 'UI';
    if (cat === 'presentation/bookshelf') return 'Presentation (Bookshelf)';
    return cat.charAt(0).toUpperCase() + cat.slice(1);
  };

  for (const c of components) {
    const categoryTitle = formatComponentCategory(c.category);
    lines.push(
      `| **\`${c.name}\`** | ${categoryTitle} | ${c.propsInterface} | ${c.propSignals} | [\`${c.file}\`](${c.file}) |`
    );
  }

  lines.push(
    '',
    '---',
    '',
    '## ⚡ State Management & Store Architecture',
    '',
    `Zustand client-side state stores programmatically verified across **${stores.length} State Modules** (\`${stores.length - 1}\` persisted + \`1\` session-only):`,
    ''
  );

  const storeDescriptions = {
    useAccoladesStore:
      `Deterministic literary accolades evaluation, celebration queues, personal showcase pinning (max ${runtimeSpec.stores.maxPinnedAccolades} bookplates), offline pin mutation queue (\`pendingPinUpdates\`) with shared \`flushPendingPinUpdates\` pre-sign-out flush, per-user coalesced (\`coalesceInFlightByUser\`) Supabase cloud synchronization with dirty-rerun tracking, and opt-in \`15,000ms\` passive mount cooldown (\`accoladesSyncController\` via \`createUserSyncController\`, \`invalidateAccoladesSyncCooldown\`).`,
    useAnnotationStore:
      'Scholar marginalia, categorical archival highlights across 7 colors (Yellow, Amber, Mint, Rose, Sky, Lavender, Indigo), Save-gated boundary resizing (`updateAnnotationSelection` with `localStorage` + `user_annotations` outbox sync), co-reader Fellow Marginalia (`fellowAnnotations`) delegated to [`src/lib/annotation-cloud-sync.ts`](src/lib/annotation-cloud-sync.ts) and [`src/lib/fellow-marginalia-sync.ts`](src/lib/fellow-marginalia-sync.ts), page-and-high-water Spoiler Shield (`spoilerShieldEnabled` synced with `useReaderSession.furthestReadPosition`), per-user coalesced (`coalesceInFlightByUser`) cloud outbox synchronization with retry-loop-safe dirty tracking, and re-exported `invalidateAnnotationSyncCooldown`.',
    useAuthStore:
      'Supabase session authentication composing [`src/lib/auth-payload-utils.ts`](src/lib/auth-payload-utils.ts), [`src/lib/auth-credentials-actions.ts`](src/lib/auth-credentials-actions.ts) (OAuth PKCE, identity linking, OTP, password recovery, `reauthNonce`-backed password update re-authentication, other-device sign-out, and device inspection), and [`src/lib/auth-profile-sync.ts`](src/lib/auth-profile-sync.ts) (`fetchProfile`, passive `15,000ms` sync cooldown, `updateProfile`, `flushPendingProfileUpdates`) while retaining module-scoped `inFlightInitialUserCheck` Strict-Mode deduplication, `moduleLastKnownUserId` & `prepareStoreForAuthenticatedUser` cross-account barrier (`waitForActiveLocalStoreCleanup` / `hasActiveLocalStoreCleanup`), `verifyPasswordRecoverySession` / `verifyDeletionSession` `amr` guards, scoped `signOut(scope = \'local\')` with dynamic 7-store `flushAllPendingWritesBeforeSignOut(user.id)` pre-teardown flush, `revokeSession` (`revoke_user_session`), throttled coalesced remote session validation (`verifyActiveSessionValidity` / `verifyActiveCloudSession` with coalesced pre-commit `resetClientAuthState`), durable reload recovery (`bookarium-pending-store-cleanup`), `BroadcastChannel` (`bookarium-sessions-sync` `\'device-wipe\'`) cross-tab coordination, fail-closed atomic `delete_current_user()` RPC erasure (`deleteAccount`), `registerQueryClientClearer` React Query cache teardown, explicit cloud debounce timer cancellation (`cancelAllPendingCloudDebounceTimers`), and complete teardown of all 8 local user/preference Zustand stores, `clearConsumedRecoveryMarker(null)` on full wipe, plus IndexedDB/caches (`clearLocalUserStores`, `clearGuestDeviceData`, preserving guest themes on standard non-wipe sign-outs).',
    useBookshelfStore:
      'Personal library collections, reading queue, history, custom named shelves, batched offline book clearing (`clearSavedBooks`, `clearFavoriteBooks`, `clearCustomShelfBooks`), local placeholder-to-authentic title (`Volume #<id>`), author, subject/format & R2 cover self-healing (`enrichSavedBooks`, `syncFavoriteBooks`), cycle-free in-memory lookup pool registration (`registerLocalBookPoolResolver` via `findBestBookInPools`), atomic selector hooks (`useIsBookSaved`, `useIsBookFavorite`, `useHydratedBookshelfCounts`, `useBookRating`, `useReadingStatus`), deletion tombstones, ratings & statuses (`executeSyncCurationMutation`), and delegated cloud reconciliation via [`src/lib/bookshelf-cloud-sync.ts`](src/lib/bookshelf-cloud-sync.ts), [`src/lib/bookshelf-outbox.ts`](src/lib/bookshelf-outbox.ts), and [`src/lib/bookshelf-shelf-crud.ts`](src/lib/bookshelf-shelf-crud.ts).',
    useFellowshipStore:
      'Opt-in 1-on-1 Reader Circle fellowships and Literary Symposium invite/circle CRUD backed by [`src/lib/fellowship-cloud-sync.ts`](src/lib/fellowship-cloud-sync.ts) (`executeFetchFellowshipData`, `executeSyncSymposiumProgress`, `executeFlushPendingSymposiumProgress` flushing both debounced + persisted `pendingSymposiumProgress` entries, `buildSymposiumProgressPatch`, `SYMPOSIUM_PROGRESS_DEBOUNCE_MS = 5_000`, `fetchScholarProfilesMap`, `hydrateReaderCircleRow`, `hydrateSymposiumSessionRow`), hydrating `isPublic` onto `AcceptedFellowSummary` and new Symposium invites while exporting `resolveBookSymposiumState` (shared across `BookmarkCard`, `BookshelfSpine`, and `BookshelfMobileModal`) and preserving `hasSyncedFellowshipForUser` / `hasReadableSymposiums` fellow-marginalia gating, `isSafePostgrestFilterId()`, and `verifyActiveCloudSession` session guards.',
    useHabitsStore:
      'Reading streaks with 5-minute active immersion threshold, native `DATE[]` daily calendar dates (`filterValidIsoDates`), annual volume challenge goals, deduplicated completed books count, shared reading/listening duration recording (`recordImmersionDuration`), write-immediately `flushPendingSync` pre-sign-out flusher, strict `isRemoteAlreadyConverged` no-op upsert skipping, per-user coalesced Supabase cloud sync, and opt-in `15,000ms` passive mount cooldown (`invalidateHabitsSyncCooldown`).',
    useJurisdictionStore:
      'Client-side geographic jurisdiction state, cookie synchronization (bookarium-geo-country), developer country overrides, and synchronous regional capability resolution.',
    usePreferencesStore:
      `Reader display choices, sticky header auto-hide preferences, Web Speech API narration configuration (\`speechRate\`, \`speechVoiceURI\`, \`speechAutoPageAdvance\`, \`speechHighlightEnabled\`), saved personal default preset (\`customDefaults\`), device-local \`bookshelfViewMode\` (\`'shelf' | 'grid'\`, defaulting to \`'shelf'\`, reset inside \`resetAllPreferencesStore()\`), device-local \`offlineStorageLimitMb\` (\`100 | 250 | 500 | 1024 | 2048 | null\` presets w/ legacy \`50\` union compatibility, defaulting to \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` and formatted via \`formatOfflineStorageLimit\` / \`formatOfflineStorageBytes\`, excluded from \`ScholarPreferencesSnapshot\` cloud sync), and cloud sync timestamp (\`preferencesUpdatedAt\`).`,
    useReaderStore:
      'Active book payload with verified lifespan preservation, typography settings (size, family, line height), page brightness (`30%–100%`), persistent reading mode (`paginated` vs `scroll`), column width (`narrow` / `normal` / `wide`), hardware-tier-adaptive page-turn animation (`pageTransition` with `isPageTransitionCustomized`), chapter/page/row coordinates (`bookmarkRow`) and cross-display reflow anchor (`bookmarkText`), delegating all Supabase `reading_progress` debouncing, batched upserts (`upsertReadingProgressBatch`), cold-device metadata hydration (`resolveLocalCachedBook`), LWW cloud sync, tombstone clears, and pre-sign-out dirty batch flushing (`flushPendingPositions`) to [`src/lib/reader-cloud-sync.ts`](src/lib/reader-cloud-sync.ts).',
    useThemeStore:
      'Global application theme state (Day Paper, Cozy Coffee Sepia, Dark Obsidian) with immediate document class application and synchronous cookie synchronization (`bookarium-theme-preference`) for Zero-Flash SSR hydration.',
  };

  for (let i = 0; i < stores.length; i++) {
    const s = stores[i];
    const desc = storeDescriptions[s.name] || 'Application state store.';
    lines.push(`### ${i + 1}. \`${s.name}\` ([\`${s.file}\`](${s.file}))`);
    lines.push(`* **Storage Key**: ${s.storageKey}`);
    lines.push(`* **Role & State**: ${desc}`);
    lines.push('');
  }

  lines.push(
    '---',
    ''
  );

  switchBucket('eventBusAndFlows');
  lines.push(
    '## 🔄 Event Bus, Cross-Store Reactivity & State-Flow Topology',
    '',
    'Bookarium coordinates state transitions across 10 Zustand stores, IndexedDB, off-thread Web Workers, the PWA Service Worker, and Supabase Cloud via a deterministic reactive event bus:',
    '',
    '### 1. Cross-Store, Worker & DOM Event Bus Diagram',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph BrowserEvents ["Browser, DOM & Auth Event Emitters"]',
    '        EvtAuth["🔐 supabase.auth.onAuthStateChange\\n(SIGNED_IN, TOKEN_REFRESHED, SIGNED_OUT)"]',
    '        EvtOnline["📡 window online / offline Events\\n(useNetworkStatus • useSyncExternalStore)"]',
    '        EvtIDB["📦 CustomEvent: bookarium:offline-updated\\n& bookarium:offline-downloading"]',
    '        EvtCopyLink["📋 CustomEvent: bookarium:book-link-copied\\n(CursorTooltip Copy Feedback Sync)"]',
    '        EvtSessionSync["🔄 BroadcastChannel: bookarium-sessions-sync\\n& CustomEvent: bookarium:auth-token-refreshed"]',
    '        EvtVis["👁️ document.visibilitychange & window focus/blur\\n(2-Minute Active Immersion Guard & Visible Poll)"]',
    '        EvtSpeech["🔊 speechSynthesis.onvoiceschanged & utterance onstart/onend/onerror\\n(Web Speech Neural Voice & Sentence Sync)"]',
    '    end',
    '',
    '    subgraph Coordinators ["Cross-Store Coordinators & Bridges"]',
    '        SyncCoord["🔄 syncAllStoresWithCloud & flushAllPendingWritesBeforeSignOut (src/lib/sync-utils.ts • sync-primitives.ts)\\n• Per-user in-flight mutex coalescing (coalesceInFlightByUser) + Pre-Sign-Out 7-Store Flush\\n• 15s mount/token authMinSyncIntervalMs & 60s visibilitychange cooldown (lastSyncTimeRef)\\n• Outbox flush -> Parallel Select -> Symposium-Gated Fellow Fetch -> LWW Merge"]',
    '        SessionGuard["🛡️ verifyActiveSessionValidity & reconcileClientSessionOrigin\\n• online / visiblechange / 60s visible poll (10s cooldown)\\n• Teardown on 400/401/403 session_not_found"]',
    `        PrefsBridge["⚙️ Scholar Preferences Bridge (src/lib/preferences-sync.ts)\\n• ${runtimeSpec.stores.preferencesKeyCount}-key snapshot • Custom Defaults • Factory Reset\\n• 500ms debounced / 0ms immediate public.profiles.preferences JSONB sync"]`,
    '        AutoHeal["🩺 useCollectionAutoHeal & resolveBestAuthorListFromPools (book-metadata.ts)\\n• Scans Saved, Favorites, Positions, Annotations, Symposiums\\n• Non-regressive author lifespan enrichment across pools"]',
    '        Teardown["🧹 Account Erasure & Session Teardown\\n• public.delete_current_user() RPC (Fail-Closed)\\n• resetClientAuthState, clearLocalUserStores & clearGuestDeviceData"]',
    '        CopyTooltipTarget["📋 CursorTooltip.tsx\\n(Synchronized 1.8s Copied! Indicator)"]',
    '    end',
    '',
    '    subgraph StoreCascades ["Reactive Cross-Store State Cascades"]',
    '        SAuth[("useAuthStore")]',
    '        SShelf[("useBookshelfStore")]',
    '        SReader[("useReaderStore")]',
    '        SHabits[("useHabitsStore")]',
    '        SAccolades[("useAccoladesStore")]',
    '        SFellow[("useFellowshipStore")]',
    '        SAnnot[("useAnnotationStore")]',
    '        SPrefs[("usePreferencesStore")]',
    '        STheme[("useThemeStore")]',
    '    end',
    '',
    '    subgraph WorkerIPC ["Off-Thread Worker & PWA Service Worker IPC"]',
    '        ParserWorker["⚙️ gutenberg.worker.ts\\npostMessage: GutenbergWorkerInput -> GutenbergWorkerOutput"]',
    `        SWChannel["🛡️ public/sw.js (${swMeta.cacheName})\\npostMessage: CACHE_URLS -> App Shell & Chunk Warmup"]`,
    '    end',
    '',
    '    EvtAuth --> SAuth',
    '    SAuth -->|"Authenticated Session"| SyncCoord',
    '    SAuth -->|"TOKEN_REFRESHED / Sessions Changed"| EvtSessionSync',
    '    SAuth -->|"Sign-Out / Account Delete"| Teardown',
    '    EvtOnline -->|"Reconnect Flush"| SyncCoord',
    '    EvtOnline -->|"Reconnect Session Check"| SessionGuard',
    '    EvtOnline -->|"Flush Pending Profile Edits"| SAuth',
    '    EvtOnline -->|"CACHE_URLS Warmup"| SWChannel',
    '    SWChannel -->|"Offline App Shell & Cache"| SShelf',
    '    EvtCopyLink -->|"Broadcasts Copy State"| CopyTooltipTarget',
    '    EvtVis -->|"Visible Tab / 60s Check"| SessionGuard',
    '    SessionGuard -->|"Revoked -> scope: local"| Teardown',
    '    SessionGuard -->|"Reconcile IP/UA Origin"| SAuth',
    '    EvtSessionSync -->|"Bypass 60s Vis Throttle (15s Auth Cooldown) & Refresh Security List"| SyncCoord',
    '    SyncCoord --> SShelf',
    '    SyncCoord --> SReader',
    '    SReader <-->|"GutenbergWorkerInput / Output"| ParserWorker',
    '    SyncCoord --> SAnnot',
    '    SyncCoord --> SHabits',
    '    SyncCoord --> SAccolades',
    '    SyncCoord --> SFellow',
    '    SyncCoord --> PrefsBridge',
    '    PrefsBridge <--> SPrefs',
    '    PrefsBridge <--> SReader',
    '    PrefsBridge <--> STheme',
    '    PrefsBridge <--> SAnnot',
    '    SShelf -->|"setReadingStatus(id, finished)\\nResets bookmarkRow=0 & bookmarkText"| SReader',
    '    SShelf -->|"Finished Volume Telemetry"| SHabits',
    '    SHabits -->|"Streak & Immersion Milestones"| SAccolades',
    '    SFellow -->|"removeFellow / leaveSymposium\\nPrunes fellowAnnotations"| SAnnot',
    '    EvtIDB -->|"Broadcast Cache Delta"| SShelf',
    '    EvtVis -->|"Active / Idle Tick"| SHabits',
    '    EvtSpeech -->|"TTS Immersion Bypass"| SHabits',
    '    AutoHeal --> SShelf',
    '    AutoHeal --> SReader',
    '    AutoHeal --> SAnnot',
    '    AutoHeal --> SFellow',
    '```',
    '',
    '### 2. Reactive Signals, Custom Events & Worker IPC Matrix',
    '',
    '| Event / Signal Channel | Emitter Module | Subscriber Module(s) | Payload Contract | Architectural Side-Effect |',
    '| :--- | :--- | :--- | :--- | :--- |',
  );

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

  for (const sig of crossBoundary.signalChannels) {
    if (!sig.isCustomSignal) continue;
    const key = `${sig.kind}:${sig.name}`;
    const meta = signalMetaMap[key];
    const emittersCell =
      sig.emitters.length > 0
        ? sig.emitters.map((e) => `[\`${e}\`](${e})`).join(', ')
        : '_Dynamic Runtime Emitter_';
    const subscribersCell =
      sig.subscribers.length > 0
        ? sig.subscribers.map((s) => `[\`${s}\`](${s})`).join(', ')
        : '_Broadcast Receiver_';
    const displayName =
      sig.kind === 'BroadcastChannel' ? `BroadcastChannel: ${sig.name}` : sig.name;
    const payloadStr =
      meta?.payload ||
      (sig.detailKeys.length > 0
        ? `\`${sig.kind}<{ ${sig.detailKeys.join(', ')} }>\``
        : `\`${sig.kind}<void>\``);
    const effectStr = meta?.effect || 'Cross-boundary runtime signal channel.';
    lines.push(
      `| **\`${displayName}\`** | ${emittersCell} | ${subscribersCell} | ${payloadStr} | ${effectStr} |`
    );
  }

  lines.push(
    '| **`window` `online` / `offline`** | Browser Network Stack | [`src/hooks/useNetworkStatus.ts`](src/hooks/useNetworkStatus.ts), [`src/app/providers.tsx`](src/app/providers.tsx) | `Event` (`navigator.onLine`) | Switches UI to offline restriction parity (`isUnavailableOffline`), activates IndexedDB catalog fallback, and flushes all 7 cloud-synced store outboxes upon reconnect. |',
    '| **`supabase.auth.onAuthStateChange`** | [`src/app/providers.tsx`](src/app/providers.tsx) | [`src/stores/useAuthStore.ts`](src/stores/useAuthStore.ts), [`src/lib/sync-utils.ts`](src/lib/sync-utils.ts) | `(event, session)` | Hydrates scholar profile, verifies active JWT session (`verifyActiveCloudSession`), triggers `syncAllStoresWithCloud`, and reconciles `public.profiles.preferences` JSONB. |',
    '| **`setReadingStatus(id, "finished")`** | [`src/stores/useBookshelfStore.ts`](src/stores/useBookshelfStore.ts) | [`src/stores/useReaderStore.ts`](src/stores/useReaderStore.ts), [`src/stores/useHabitsStore.ts`](src/stores/useHabitsStore.ts), [`src/stores/useAccoladesStore.ts`](src/stores/useAccoladesStore.ts) | `(bookId: number, status: ReadingStatus)` | Clears `bookmarkRow` (`0`) and `bookmarkText` (`undefined`), updates `completed_books_count`, and evaluates Ex-Libris accolades. |',
    '| **`removeFellow` / `leaveSymposium`** | [`src/stores/useFellowshipStore.ts`](src/stores/useFellowshipStore.ts) | [`src/stores/useAnnotationStore.ts`](src/stores/useAnnotationStore.ts) | `(circleId: string)` / `(sessionId: string)` | Invokes `pruneFellowAnnotationsByFellow` / `pruneFellowAnnotationsForSymposium` to evict stale co-reader marginalia immediately. |',
    `| **\`schedulePreferencesCloudSync\`** | [\`src/lib/preferences-sync.ts\`](src/lib/preferences-sync.ts) | [\`src/stores/usePreferencesStore.ts\`](src/stores/usePreferencesStore.ts), [\`src/stores/useReaderStore.ts\`](src/stores/useReaderStore.ts), [\`src/stores/useThemeStore.ts\`](src/stores/useThemeStore.ts), [\`src/stores/useAnnotationStore.ts\`](src/stores/useAnnotationStore.ts) | \`ProfilePreferencesPayload\` (\`active\`, \`customDefaults\`, \`updatedAt\`) | Coalesces ${runtimeSpec.stores.preferencesKeyCount} typography, theme, layout, page-turn animation, exit-bookmark reminder, spoiler-shield, and speech settings into a 500ms debounced / 0ms immediate LWW cloud upsert. |`,
    '| **`Worker: GutenbergWorkerInput`** | [`src/hooks/reader/useGutenbergParserWorker.ts`](src/hooks/reader/useGutenbergParserWorker.ts) | [`src/workers/gutenberg.worker.ts`](src/workers/gutenberg.worker.ts) | `{ id, contentText, fontSize }` | Executes off-thread `parseGutenbergChapters` and `calculateVolumePageSpread`; replies with `{ id, rawChapters, chaptersWithPagination, totalVolumePages }` (`GutenbergWorkerOutput`). |',
    `| **\`ServiceWorker: CACHE_URLS\`** | [\`src/components/pwa/ServiceWorkerRegister.tsx\`](src/components/pwa/ServiceWorkerRegister.tsx) | [\`public/sw.js\`](public/sw.js) | \`{ type: "CACHE_URLS", urls: string[] }\` | Warms \`${swMeta.cacheName}\` CacheStorage with lazy visited \`/read/*\` shells and loaded \`/_next/static/\` JS/CSS chunks (zero eager \`/\`, \`/account\`, or \`/read/1342\` install precaching). |`,
    '',
    '### 3. Client Storage, Conflict-Resolution & Account Erasure Parity Matrix (Rule 9 / GDPR Art. 17)',
    '',
    '| Storage Domain / Store | Local Storage Key & Medium | Cloud PostgreSQL Table(s) | Sync & Conflict-Resolution Strategy | 4-Layer Account Erasure & Guest Wipe Parity (`Rule 9`) |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **`useBookshelfStore`** | `bookarium-bookshelf-storage` (`localStorage`) | `public.bookshelves`, `public.bookshelf_items`, `public.user_favorites`, `public.user_book_curation` | Sequential Outbox Replay (`bookshelf-outbox.ts`, `flushTypedOutbox`), Custom Shelf CRUD (`bookshelf-shelf-crud.ts`, `executeSyncCurationMutation`), Deletion Tombstones (`reconcileTombstonedBookCollection`), & Non-Regressive Metadata Merge (`bookshelf-cloud-sync.ts`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearBookshelf()` (`savedBooks`, `favoriteBooks`, `outbox`, `cloudBookshelves`) |',
    '| **`useReaderStore`** | `bookarium-reader-preferences` (`localStorage`) | `public.reading_progress` | 2,000ms Debounced Single-Book Upsert + Batched Multi-Book Upsert (`reader-cloud-sync.ts`: `upsertReadingProgressBatch`, `executeFlushPendingPositions`) + `SELECT`-Gated Ghost Cleanup (`isGhostCloudRow`) & Authoritative Non-Dirty Deletion Pruning (`readerSyncController`, `dirtyPositionBookIds`, `clearUploadedDirtyPositions`) + Timestamp Last-Write-Wins + Tombstones (`deletedPositionBookIds`) + Fractional `scroll_offset` (`page + row/1000`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetReaderSession()` (sign-out) / `clearAllVolumes()` + factory typography reset (full wipe) |',
    '| **`useAnnotationStore`** | `bookarium-annotations-storage` (`localStorage`) | `public.user_annotations` | Outbox Replay (`flushTypedOutbox` in `sync-primitives.ts`) + Tombstones (`tombstones`) + LWW Timestamp (`updatedAt`) + Passive `15s` Mount Cooldown (`annotationSyncController`) + Symposium Marginalia (`fellow-marginalia-sync.ts`, `hasReadableSymposiums`, `reconcileFellowAnnotationsWithSymposiums`) | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearAllAnnotations()` (wipes personal & fellow marginalia + outbox) |',
    '| **`useFellowshipStore`** | `bookarium-fellowship-storage` (`localStorage`) | `public.reader_circles`, `public.symposium_sessions` | `5,000ms` Debounced Mid-Book Progress (`SYMPOSIUM_PROGRESS_DEBOUNCE_MS`) + Outbox Queue (`pendingSymposiumProgress`, `executeFlushPendingSymposiumProgress`) + Passive `15s` Cooldown (`fellowshipSyncController`) + Participant RLS (`requester_id`/`recipient_id`, `host_id`/`fellow_id`) + Live Batched `public.profiles` Hydration (`hydrateReaderCircleRow` / `hydrateSymposiumSessionRow`) + `enforce_fellowship_update_guard()` | 1. `delete_current_user()` RPC + participant `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `clearFellowshipState()` |',
    '| **`useHabitsStore`** | `bookarium-habits-storage` (`localStorage`) | `public.user_reading_habits` | Union Merge of `activeDates[]` (`DATE[]`, `filterValidIsoDates`) + Max Streak/Minutes/Completed Books Reconciliation + `habitsSyncController` | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetHabits()` |',
    '| **`useAccoladesStore`** | `bookarium-accolades-storage` (`localStorage`) | `public.user_accolades` | Pending Pin Mutation Queue (`pendingPinUpdates`, `flushPendingPinUpdates`) + `accoladesSyncController` + Idempotent `(user_id, accolade_id)` Upsert | 1. `delete_current_user()` RPC + `ON DELETE CASCADE`<br>2. Fail-closed `useAuthStore.deleteAccount()` `{ error }` check<br>3. `resetAccolades()` |',
    '| **`useAuthStore`** | `bookarium-auth-profile`, `bookarium-pending-store-cleanup`, `bookarium-consumed-recovery` (`localStorage`, 2h TTL) | `public.profiles`, `public.invite_rate_limit_events`, `auth.users`, `auth.sessions`, `storage.objects` | Profile & Credentials Modularization (`auth-payload-utils.ts`, `auth-profile-sync.ts`, `auth-credentials-actions.ts`), Cross-Account Cleanup Barrier (`moduleLastKnownUserId`, `prepareStoreForAuthenticatedUser`, `waitForActiveLocalStoreCleanup`), Pre-Sign-Out 7-Store Flush (`flushAllPendingWritesBeforeSignOut`), Passive Auth Cooldown (`authMinSyncIntervalMs` on mount & token refresh), Pre-Sync Active JWT Guard (`verifyActiveCloudSession` delegating teardowns to `resetClientAuthState`), Durable Interrupted-Reload Teardown Marker (`bookarium-pending-store-cleanup`), Fail-Closed JWT AMR, Server Deletion Challenge (`request_account_deletion_challenge()`), Cross-Tab Recovery (`auth-recovery.ts`) & `device-wipe` `BroadcastChannel`, Remote Revocation Check (`verifyActiveSessionValidity`), Browser IP/UA Reconciliation, & Owner-Scoped Session Inspection/Revocation | ' +
      `1. Atomic RPC-first fail-closed \`delete_current_user()\` (enforcing a fresh \`<= 30 min\` signed JWT \`amr\` \`'otp'\`/\`'magiclink'\` check and \`extractSupabaseError\`, offline pre-guard) purges all ${dbCatalog.userScopedTables.length || 12} user tables, \`storage.objects\`, and \`auth.users\` alongside \`cancelAllPendingCloudDebounceTimers()\`, \`registerQueryClientClearer\` cache clearing, and best-effort \`{ scope: 'global' }\` sign-out; \`sanitizePersistedAuthUser()\` minimizes \`bookarium-auth-profile\` \`localStorage\` PII<br>2. Standard \`signOut()\`, \`verifyActiveCloudSession\` resets, and \`verifyActiveSessionValidity\` teardowns share coalesced \`resetClientAuthState\` (\`scope: 'local'\`) preserving IndexedDB \`offline_books\` & local guest theme while canceling pending cloud debounce timers, clearing registered React Query caches, clearing authenticated \`customDefaults\`/\`speechVoiceURI\`, & evicting \`bookarium-app-shell-*\` Cache Storage; guest \`clearGuestDeviceData()\` on \`/account\` invokes full \`wipeDeviceStorage: true\` reset without server calls |`,
    `| **\`usePreferencesStore\` & \`useThemeStore\`** | \`bookarium-navigation-preferences\`, \`bookarium-theme-preference\` (\`localStorage\`) | \`public.profiles.preferences\` (\`JSONB\`) | 500ms Debounced (0ms Immediate Theme/Preset) LWW Timestamp (\`preferencesUpdatedAt\`) across \`active\` & \`customDefaults\` ${runtimeSpec.stores.preferencesKeyCount}-key snapshots + device-local \`bookshelfViewMode\` (\`'shelf'\` default) & \`offlineStorageLimitMb\` (\`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` default) | Reset to \`FACTORY_PREFERENCES\` (\`theme: "light"\`, \`stickyScrollEnabled: true\`, default TTS, \`bookshelfViewMode: "shelf"\`, \`offlineStorageLimitMb: ${runtimeSpec.stores.defaultOfflineStorageLimitMb}\`) via \`clearLocalUserStores({ wipeDeviceStorage: true })\` |`,
    `| **Quote Pool & Passage LRU Caches** | \`bookarium-quote-enriched-books-v1\`, \`bookarium-extracted-passages-v1\` (\`localStorage\`) | \`public.books.quotes\` (\`JSONB\`, Read-Only) | \`${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h\` TTL ${runtimeSpec.queryLimits.defaultQuotePoolLimit}-volume (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`) 2-spread rotating pool (\`useBooks.ts\`) + \`${runtimeSpec.caches.extractedPassagesTtlDays}-day\` TTL / \`${runtimeSpec.caches.maxExtractedPassages}\`-book LRU dynamically extracted passages (\`useBookPassageShuffle.ts\`, \`useHasMounted()\`-gated for zero SSR/client mismatch) | Public domain literary quote caches (zero user PII); both \`bookarium-extracted-passages-v1\` (\`clearCachedBookPassages()\`) and \`bookarium-quote-enriched-books-v1\` (\`clearCachedQuotePool()\`) purged on \`wipeDeviceStorage: true\` |`,
    `| **\`offline-storage\` (IndexedDB)** | \`${runtimeSpec.caches.offlineDbName}\` (\`v${runtimeSpec.caches.offlineDbVersion}\`: \`offline_books\` + \`cover_cache\`) | _Device-Local Unabridged & Rich Archive Cache_ | Human-initiated Offline Saves (\`networkMode: "always"\`, plain \`.txt\` & binary \`archiveBlob\` for \`.epub\` / \`.html.zip\` plus persisted \`translators\` bounded by \`offlineStorageLimitMb\` ${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB default) + Asynchronous Author Lifespan Back-Fill (\`patchOfflineBookAuthors\`) + Magic-Byte Validated R2 Cover Cache (\`${runtimeSpec.caches.maxCachedCovers}\` LRU / \`${runtimeSpec.caches.coverCacheTtlDays}d\` TTL) | Wiped completely via \`clearAllOfflineBooks()\` during \`clearLocalUserStores({ wipeDeviceStorage: true })\` |`,
    '| **Reader Scroll, Recovery Guard & SSR Hydration Cookies** | `bookarium-reader-scroll-*` (`sessionStorage`), `bookarium-consumed-recovery` (`localStorage`, 2h TTL), `bookarium-geo-country`, `bookarium-theme-preference`, `bookarium-auth-hint`, `bookarium-client-ip-sync` (`maxAge=120`), `sb-*-auth-token` (`Cookie`, protocol-aware `Secure`) | _Ephemeral / Edge SSR Session_ | Synchronous Edge Geo-IP Stamping (`src/proxy.ts`), Zero-Flash SSR Theme/Auth Hint Hydration (`src/app/(app)/layout.tsx`), Post-Server-Login/Refresh IP Sync (`reconcileClientSessionOrigin`), Cross-Tab Single-Use Recovery Consumption Guard (`auth-recovery.ts`), & Per-Tab Scroll Offset Restoration | `sessionStorage` scroll cleared alongside `bookarium_auto_heal_attempted` & full `localStorage` consumed-recovery key purged (`clearConsumedRecoveryMarker(null)`) on full device wipe / account deletion (`userId`-scoped clear on single-user sign-out); `bookarium-auth-hint` reset to `guest`; `bookarium-client-ip-sync` expired (`max-age=0`); `bookarium-theme-preference` reset to `light`; `sb-*-auth-token` session cookies cleared |',
    '',
    '---',
    '',
    '## ⏱️ Runtime Execution Workflows (Temporal Sequence Diagrams)',
    '',
    '### 1. Cold Launch, Edge Geo-IP Resolution, Hydration & 7-Store Cloud Outbox Reconciliation',
    '',
    '```mermaid',
    'sequenceDiagram',
    '    autonumber',
    '    actor Reader as 👤 Reader Browser',
    '    participant Proxy as 🌐 src/proxy.ts (Edge)',
    '    participant Providers as ⚛️ src/app/providers.tsx',
    '    participant Local as 💾 localStorage & IndexedDB',
    '    participant Sync as 🔄 sync-utils.ts & preferences-sync.ts',
    '    participant Supabase as ⚡ Supabase Cloud (RLS)',
    '',
    '    Reader->>Proxy: GET / (or /bookshelf, /read/[id])',
    '    Proxy->>Proxy: Resolve country (x-vercel-ip-country -> ?country -> cookie)',
    '    Proxy->>Supabase: Refresh SSR Auth Session Cookie (updateSession • skipped when no sb-* cookie, on /api/books*, or public rsc=1)',
    '    Proxy-->>Reader: HTML Shell + Set-Cookie (bookarium-geo-country) • next.config.ts 7 OWASP Headers',
    '    Reader->>Providers: Mount RootLayout & Providers',
    '    Providers->>Local: Hydrate 9 Persistent + useJurisdictionStore Zustand & IndexedDB (0ms)',
    '    Providers->>Supabase: checkInitialUser() Flush PENDING_STORE_CLEANUP -> getSession() & onAuthStateChange',
    '    alt Active Authenticated JWT Session (verifyActiveCloudSession) & Navigator Online',
    `        Providers->>Sync: syncAllStoresWithCloud() (${Math.round(runtimeSpec.hooks.passiveSyncCooldownMs / 1000)}s Cooldown + coalesceInFlightByUser)`,
    '        Sync->>Supabase: 1. Flush Pending Outboxes (Bookshelf, Annotations, Pins, Symposiums, Profile)',
    `        Sync->>Supabase: 2. Parallel Promise.all Select across ${Math.max(11, dbCatalog.userScopedTables.length - 1)} Client-Accessible User Tables`,
    '        Supabase-->>Sync: Cloud Rows (Scoped by auth.uid() & Symposium RLS)',
    '        Sync->>Local: 3. Filter Tombstones + LWW Merge + Authoritative Non-Dirty Deletion Pruning + Non-Regressive Author Merge',
    `        Sync->>Local: 4. Single-Commit Atomic Store Updates & Reconcile ${runtimeSpec.stores.preferencesKeyCount}-Key Preferences JSONB`,
    '    else Cleared Auth Cookie on Signed-In State (!session && !hasSupabaseAuthCookie)',
    '        Providers->>Local: resetClientAuthState (Coalesced Pre-Null Clear via PENDING_STORE_CLEANUP, Preserve offline_books)',
    '    else Genuine Guest Mode or Offline',
    '        Providers->>Local: Operate Offline-First from LocalStorage & IndexedDB (0 RLS Errors)',
    '    end',
    '```',
    '',
    '### 2. Focus Reader Launch, Jurisdictional Gatekeeping (`HTTP 451`), Cloudflare R2 Streaming & Worker AST',
    '',
    '```mermaid',
    'sequenceDiagram',
    '    autonumber',
    '    actor Reader as 👤 Reader Browser',
    '    participant Hook as 📖 useBookContent & WorkerHook',
    '    participant IDB as 📦 IndexedDB (offline-storage.ts)',
    '    participant API as 🛡️ GET /api/books/content',
    '    participant Gate as ⚖️ metadata-cache & copyright-engine',
    '    participant Upstream as ☁️ Private Cloudflare R2 (Strict)',
    '    participant Worker as ⚙️ gutenberg.worker.ts',
    '',
    '    Reader->>Hook: Navigate to /read/[id] (Warm Metadata from useReaderStore)',
    '    Hook->>IDB: getOfflineBook(bookId) (networkMode: always)',
    '    alt Cached in IndexedDB & Verified Public Domain Across Authors + Translators in Jurisdiction',
    '        IDB-->>Hook: Return Unabridged Text / Archive Instantaneously (0ms, 100% Offline)',
    '    else Restricted Locally or Online Fetch Required',
    '        Hook->>API: GET /api/books/content?id=[id] (or Client HTTP 451 Gate)',
    `        API->>API: Strict Query Allowlist, activeRateLimiter.check() (${runtimeSpec.rateLimits.bookContent} text / ${runtimeSpec.rateLimits.bookContentUnverified} contextless text / ${runtimeSpec.rateLimits.bookCover} cover via IPv6 /64 normalized key) & R2 Endpoint Validation`,
    '        API->>Gate: resolveBookMetadata(id) (1. 24h LRU -> 2. Supabase -> 3. Bundled Featured Classics)',
    '        Gate->>Gate: isBookPublicDomainInJurisdiction(authors, translators, country)',
    '        alt Restricted in Client Jurisdiction (e.g. Life+70 / Life+100)',
    '            Gate-->>API: Protected Status + Public Domain Unlock Year',
    '            API-->>Hook: HTTP 451 Unavailable For Legal Reasons',
    '            Hook-->>Reader: Render ReaderErrorView with Declarative CopyrightNoticeBanner',
    '        else Public Domain Verified',
    `            API->>Upstream: Fetch Content (${runtimeSpec.caches.maxCachedBooks}-Book Text LRU -> Tier 1: Strict Private R2 .txt.gz, .epub & .html.zip (404 + availableFormat / 503 fail-closed, 0 PG fallback))`,
    '            Upstream-->>API: UTF-8 Plain-Text Stream or Binary Archive (.epub / .html.zip)',
    `            API-->>Hook: 200 OK (s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge || 86400}, Vary: x-vercel-ip-country, Accept-Encoding, Vercel-Cache-Tag: book-content)`,
    `            Hook-->>IDB: Explicit human Download only (.txt or archiveBlob; ${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB default limit — zero auto-cache)`,
    '        end',
    '    end',
    '    alt Plain-Text (.txt via useBookContent)',
    '        Hook->>Worker: postMessage({ id, contentText, fontSize })',
    '        Worker->>Worker: parseGutenbergChapters (reflow + TOC suppressor) -> calculateVolumePageSpread',
    '        Worker-->>Hook: GutenbergWorkerOutput ({ id, rawChapters, chaptersWithPagination, totalVolumePages })',
    '        Hook-->>Reader: Render ReaderSurface & Scroll to Canonical bookmarkText DOM Range',
    '    else Rich Archive (.epub / .html.zip via useRichBookArchive)',
    `        Hook->>Hook: parseRichArchive() (${runtimeSpec.epub.maxCompressedMb}/${runtimeSpec.epub.maxUnpackedMb} MiB pre-inflation filter, namespace-scoped DOMParser allowlist) -> buildPaginatedRichChapters()`,
    '        Hook-->>Reader: Render Pure-JSX EpubContentRenderer (Paginated / Scroll & EPUB <-> HTML Export)',
    '    end',
    '```',
    '',
    '### 3. Offline Mutation Queueing, Adaptive Offline Catalog & Reconnect Outbox Replay',
    '',
    '```mermaid',
    'sequenceDiagram',
    '    autonumber',
    '    actor Reader as 👤 Reader Browser',
    `    participant Net as 📡 useNetworkStatus & sw.js (${swMeta.versionLabel})`,
    '    participant Catalog as 📚 Adaptive Offline Catalog',
    '    participant Stores as ⚡ Zustand Stores & Local Outboxes',
    '    participant Sync as 🔄 Bookshelf & 7-Store Sync Engine',
    '    participant Cloud as ⚡ Supabase Cloud',
    '',
    '    Reader->>Net: Device Loses Connectivity (window offline event)',
    '    Net-->>Reader: Navbar Red Offline Indicator (data-testid=navbar-offline-dot)',
    '    Reader->>Catalog: Browse / or /read/[id]',
    `    Net-->>Catalog: Serve Cached App Shell (sw.js ${swMeta.versionLabel}) + IndexedDB Volumes (useOfflineCatalogFallback)`,
    '    Catalog-->>Reader: Dim Uncached Books (isUnavailableOffline) with Not Downloaded Badges',
    '    Reader->>Stores: Mutate Library Offline (Save Book, Move Shelf, Pin Accolade, Read & Bookmark)',
    '    Stores->>Stores: Apply Optimistic State + Append Action to Persistent localStorage Outbox',
    '    Reader->>Net: Device Regains Connectivity (window online event)',
    '    Net->>Sync: Trigger syncAllStoresWithCloud() & flushPendingProfileUpdates()',
    '    Sync->>Sync: Acquire Per-User In-Flight Mutex (outboxFlushController)',
    '    Sync->>Cloud: Replay Outbox Actions Sequentially & Upsert Latest Reading/Habit Coordinates',
    '    Cloud-->>Sync: 200 OK Confirmed',
    '    Sync->>Stores: Clear Replayed Outbox Entries & Reconcile Canonical Cloud State',
    '```',
  );

  switchBucket('routesHooksDomain');
  lines.push(
    '## 🌐 API Routes, App Router Entrypoints, Query Hooks & Reader Engine',
    '',
    '### 1. API & Server Route Handlers (Edge Proxy, Auth & Telemetry)',
    '',
    '| Endpoint / Route | Method(s) | Source File | Cache & Security Strategy | Upstream Target |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const r of routes) {
    let cacheDesc = 'Edge Proxy';
    let upstream = 'Project Gutenberg Infrastructure';
    if (r.path === '/api/books') {
      cacheDesc = `\`s-maxage=${runtimeSpec.routeCache.booksSearch.sMaxAge}\` (Catalog & country-filtered \`?ids=...&has_quotes=true\`, \`Vercel-Cache-Tag: catalog\` or \`catalog,quotes\` when \`has_quotes=true\`, \`Vary: ${runtimeSpec.routeCache.translations.vary}\` [opt-in \`cf-ipcountry\` via \`TRUST_CLOUDFLARE_HEADERS\`], \`MAX_CATALOG_PAGE=${runtimeSpec.queryLimits.maxCatalogPage}\` / \`MAX_CATALOG_OFFSET=${runtimeSpec.queryLimits.maxCatalogOffset.toLocaleString('en-US').replace(/,/g, '_')}\`) / \`s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge}\` (\`?pool=quotes\`, \`Vercel-Cache-Tag: quotes\`, ${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h rotating \`DEFAULT_QUOTE_POOL_LIMIT=${runtimeSpec.queryLimits.defaultQuotePoolLimit}\` with \`GLOBAL\` country normalization) / \`s-maxage=${runtimeSpec.routeCache.booksLookup.sMaxAge}\` (strictly \`include_restricted_metadata=true\` [\`Vercel-Cache-Tag: catalog\` or \`catalog,quotes\` when \`has_quotes=true\`, \`Vary: Accept-Encoding\`, \`GLOBAL\` country normalization]) • Query Allowlist (\`400 no-store\`), \`CORP: same-origin\` & \`nosniff\` • \`globalThis\` \`booksApiRateLimiter\` (\`${runtimeSpec.rateLimits.booksApi} req/min\`) • \`503/504 no-store\` DB-down & \`57014\` timeout guard`;
      upstream = 'Supabase `public.books` (`supabase-provider.ts` • `supabase-query-builder.ts` • `book-hydrator.ts` • `catalog-mappers.ts`) -> `curated-fallback.ts` (unconfigured search fallback, omits `Vercel-Cache-Tag`)';
    } else if (r.path === '/api/books/content') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.contentText.maxAge}, s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentText.swr}\` (decompressed UTF-8 plain text so Next.js / Vercel Edge compress cleanly without double-encoding, & \`type=epub|html_zip\` binary fallback archives w/ \`Content-Disposition: attachment\`, sandboxed CSP \`default-src 'none'; sandbox; frame-ancestors 'none'\`, \`Vercel-Cache-Tag: book-content\`, \`CORP: same-origin\`, & \`availableFormat\` on plain-text \`404\`; legacy \`type=card\` retired -> \`400 no-store\`; isolated from \`next/og\` / \`sharp\` & excluded from \`src/proxy.ts\`) / \`max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentCover.swr}\` (\`type=cover\` \`Vercel-Cache-Tag: covers\`, strict R2-only via \`cover-asset.ts\`, \`404 no-store\` on miss/unconfigured, \`CORP: same-origin\`, metadata check bypassed) • Pre-Limiter Query Allowlist (\`id\`, \`type\` only), Route-Level Fetch Metadata Anti-Deeplink, Cross-Site & Raw-Text Scraper Bot Guard (\`guardContentAssetRequest\` -> \`403 no-store\`), IPv6 \`/64\` Normalized Single-Hit Mode-Scoped \`globalThis\` Limiters (\`${runtimeSpec.rateLimits.bookContent}\` verified text/archive / \`${runtimeSpec.rateLimits.bookContentUnverified}\` contextless text/archive / \`${runtimeSpec.rateLimits.bookCover}\` cover req/min), ${runtimeSpec.caches.maxCachedBooks}-Book Text LRU (\`bookContentLruCache\`), In-Flight R2 Request Coalescing (\`coalesceInFlight\` in \`bounded-lru.ts\`), Fail-Closed \`503\`/\`404\` R2 & Metadata (\`resolveBookMetadataStatus\`) Enforcement & \`jurisdiction-gate.ts\` \`HTTP 451\` + Global-PD \`Vary: Accept-Encoding\` Collapse`;
      upstream = 'Cloudflare R2 (`covers/{id}.jpg`, `books/{id}.txt.gz`, `books/{id}.epub`, `books/{id}.html.zip`) & `jurisdiction-gate.ts` (zero `next/og`)';
    } else if (r.path === '/covers/[file]') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentCover.swr}\` (\`Vercel-Cache-Tag: covers\`, primary canonical cover endpoint excluded from \`src/proxy.ts\` and crawler-allowed outside \`/api/*\`, strict R2 JPEG proxy via standalone \`cover-asset.ts\` without \`next/og\` / \`sharp\`, \`400 no-store\` on invalid \`<id>.jpg\`, \`404 no-store\` on R2 miss/unconfigured, \`503 no-store\` on unhandled upstream errors, \`CORP: same-origin\`) • Strict Zero-Param Allowlist (dev \`?country\` only), Route-Level Fetch Metadata Anti-Deeplink & Cross-Site Guard (\`guardContentAssetRequest\` -> \`403 no-store\` on browser navigation/iframe/cross-site while allowing headerless SEO/social bots and same-origin \`<img>\`), \`bookCoverRateLimiter\` (\`${runtimeSpec.rateLimits.bookCover} req/min\`)`;
      upstream = 'Cloudflare R2 (`covers/{id}.jpg` via standalone `cover-asset.ts`)';
    } else if (r.path === '/og/books/[file]') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.contentText.maxAge}, s-maxage=${runtimeSpec.routeCache.contentText.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.contentText.swr}\` (crawler-allowed stateless \`1200×630\` OpenGraph PNG card excluded from \`src/proxy.ts\` via \`asset-renders.ts\` + \`og-card-renderer.ts\`, \`CORP: cross-origin\`, \`400 no-store\` on non-\`<id>.png\`) • Strict Allowlist (\`s\` share token + dev \`?country\` only), Unified US (\`copyright === true\`) + Non-US \`HTTP 451\`/\`503\` Gate (\`enforceBookAssetJurisdictionGate\`), \`bookCardRateLimiter\` (\`${runtimeSpec.rateLimits.bookCard} req/min\`)`;
      upstream = 'Supabase `public.books` Metadata (`metadata-cache.ts`), `FEATURED_HERO_BOOKS`, & `next/og` (`asset-renders.ts` • `og-card-renderer.ts`)';
    } else if (r.path === '/api/books/taxonomies') {
      cacheDesc = `\`max-age=3600, s-maxage=86400, stale-while-revalidate=604800\` (\`Vercel-Cache-Tag: catalog\`, \`Vary: Accept-Encoding\`; \`?author_slug=\` uses \`s-maxage=300\` for existing authors with \`stats: null\` and \`s-maxage=86400\` for populated/missing slugs) • Query Allowlist (\`kind\` or mutually exclusive \`author_slug\` matching \`/^[a-z0-9-]{1,80}$/\`, \`400 no-store\`), \`CORP: same-origin\` & \`nosniff\` • \`globalThis\` \`booksApiRateLimiter\` (\`${runtimeSpec.rateLimits.booksApi} req/min\`) • Separate 5m L4 \`BoundedLruCache\` instances (\`__bookariumTaxonomiesCache\` max \`8\` entries & \`__bookariumAuthorStatsCache\` max \`64\` entries) + \`coalesceInFlightWithLeader\` cold-miss coalescing (unfiltered \`.limit(2000)\`, standard directory projections exclude \`stats\`, caching strictly non-empty live Supabase responses) • \`503 no-store\` DB outage & Mode-0 curated/null untagged \`no-store\` fallback`;
      upstream = 'Supabase `public.catalog_taxonomies` -> Mode-0 `CURATED_*_TAXONOMIES` (`catalog-filters.ts`)';
    } else if (r.path === '/api/books/translations') {
      cacheDesc = `\`max-age=${runtimeSpec.routeCache.translations.maxAge}, s-maxage=${runtimeSpec.routeCache.translations.sMaxAge}, stale-while-revalidate=${runtimeSpec.routeCache.translations.swr}\`, \`Vary: ${runtimeSpec.routeCache.translations.vary}\`, \`Vercel-Cache-Tag: translations\` (\`200\` responses) • Query Allowlist, Strict ID (\`1..${runtimeSpec.queryLimits.maxTranslationBookId.toLocaleString('en-US').replace(/,/g, '_')}\`), \`CORP: same-origin\` & \`nosniff\` • \`globalThis\` \`booksApiRateLimiter\` (\`${runtimeSpec.rateLimits.booksApi} req/min\`) & Jurisdictional Filter`;
      upstream = 'Supabase `public.book_translations` & `public.books`';
    } else if (r.path === '/api/profiles/card') {
      cacheDesc = `\`max-age=86400, s-maxage=86400, stale-while-revalidate=604800\` (confirmed \`public\` scholars) / \`max-age=3600, s-maxage=86400, stale-while-revalidate=604800\` (uniform neutral \`ADR-033\` fallback via \`renderNeutralScholarCardResponse\` in \`profile-card-render.ts\`, backed by \`300s\` \`createOptionalDataCache\` in \`profile-layout-utils.ts\`) • Strict Query Allowlist (\`username\`, visual-only signed \`s\`), \`CORP: cross-origin\` & \`nosniff\`, \`profileCardRateLimiter\` (\`${runtimeSpec.rateLimits.profileCard} req/min\`), & \`proxy.ts\` Cookie/Session Skip`;
      upstream = 'Supabase `public.profiles` (`public-profile-queries.ts`), `user_reading_habits`, `user_accolades`, `bookshelves` & `next/og` (`profile-card-render.ts` • `og-card-renderer.ts`)';
    } else if (r.path === '/auth/callback') {
      cacheDesc =
        `\`No-Store Auth Exchange\` • \`authCallbackRateLimiter\` (\`${runtimeSpec.rateLimits.authCallback} req/min\`), Bounded \`512\`-Char Token Caps, PKCE (\`redirectType=recovery\`) & OTP Recovery Scoping, Cross-Device Recovery & Account Deletion Notice Routing, Sanitized \`User-Agent\` Forwarding, Non-Recovery \`bookarium-client-ip-sync\` Cookie Stamping + Control-Char-Hardened Canonical Origin Redirect Sanitizer`;
      upstream = 'Supabase Auth (`exchangeCodeForSession`, `verifyOtp`)';
    }
    lines.push(`| **\`${r.path}\`** | \`${r.methods}\` | [\`${r.file}\`](${r.file}) | ${cacheDesc} | ${upstream} |`);
  }

  const pageDescriptions = {
    'src/app/(app)/layout.tsx': 'Dynamic strict-nonce root HTML shell for interactive/authenticated/legal `(app)` routes, `SITE_CONFIG.HOME_TITLE` / `HOME_DESCRIPTION`, `summary_large_image` `/og/site.png` OpenGraph/Twitter metadata & `resolveGoogleSiteVerification`, JSON-LD `rootStructuredData` (`Organization` + `@id`-linked `WebSite` & `WebApplication`), self-hosted Google font initialization, defensive SSR jurisdiction/theme/`auth-hint` hydration, per-request `x-nonce` CSP forwarding into `Providers`, and sampled `@vercel/speed-insights` (`sampleRate={0.1}`) integration (with WebDriver-filtered `<Analytics />` inside `Providers`).',
    'src/app/(public)/layout.tsx': 'Static/ISR-compatible root HTML layout (`0` `force-dynamic`, `0` `cookies()`/`headers()`, `0` `<Providers>`/`AuthModal`) wrapping the 13 zero-auth read-only `(public)` discovery hubs so they compile as 24h Edge-cached ISR HTML, mounting `<PublicShellClient />` for client-side theme sync & WebDriver-filtered `<Analytics />`.',
    'src/app/(public)/error.tsx': 'Route-level React Error Boundary for `(public)` ISR discovery hubs providing `rounded-3xl` recovery UI and catalog link.',
    'src/app/(public)/not-found.tsx': 'Editorial `rounded-3xl` 404 Not Found boundary for `(public)` discovery hubs linking back to `/genres` and `/`.',
    'src/app/global-not-found.tsx': 'Next.js 16 top-level document 404 boundary (`experimental.globalNotFound`) serving styled 404 HTML for unmatched paths under dual `(app)` / `(public)` root layouts.',
    'src/app/providers.tsx':
      `Root client provider initializing TanStack \`QueryClient\` (registered cleanly with \`registerQueryClientClearer\` for auth teardown flushing), in-memory \`CspNonceContext\` (\`useCspNonce\`) distribution, global Framer Motion \`<MotionConfig reducedMotion="user">\` accessibility enforcement, WebDriver-filtered \`<Analytics />\` (\`@vercel/analytics/next\` \`beforeSend\`), Strict-Mode-coalesced Supabase authentication (\`initializeAuth\`, \`onAuthStateChange\`, \`bookarium:auth-token-refreshed\` forwarding \`{ minSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS, authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS }\` with \`${runtimeSpec.hooks.passiveSyncCooldownMs.toLocaleString('en-US')}ms\` passive sync cooldown, \`visibilitychange\` gated by \`lastSyncTimeRef\` / \`VISIBILITY_SYNC_COOLDOWN_MS\` = \`${runtimeSpec.hooks.visibilitySyncCooldownMs.toLocaleString('en-US')}ms\`, while keeping \`online\` unthrottled), non-blocking browser IP/UA reconciliation (\`reconcileClientSessionOrigin\`), visible-tab (\`60,000ms\`), \`visibilitychange\`, and \`online\` remote session revocation detection (\`verifyActiveSessionValidity\`), auth callback notice handling (\`email_verified\`, \`recovery_cross_device\`, \`deletion_cross_device\` routing into \`AuthModal\`, plus dismissible \`?account_deleted=true\` confirmation banner \`account-deleted-notice\` stripped via \`window.history.replaceState\`), \`GlobalTitleTooltip\` stylized tooltip delegation, and exit-safe latched \`hasOpenedAuthModal\` dynamic \`AuthModal\` rendering.`,
    'src/app/(app)/loading.tsx': 'Next.js App Router streaming & pre-hydration loading splash boundary rendering the vector Bookarium crest and animated loading indicator.',
    'src/app/globals.css': GLOBALS_CSS_DESCRIPTION,
    'src/app/(app)/page.tsx': 'Async SSR homepage entrypoint (`force-dynamic`) resolving `initialCountry` defensively via `resolveCountryFromHeaderAndCookieStore`, skipping origin catalog queries cleanly on App Router `rsc: 1` client transitions via `isClientSideNavigation()`, and prefetching 24h `unstable_cache`-backed initial public-domain catalog cards via `fetchSsrHomeCatalogData` (`seo-hub-data.ts`) before hydrating interactive `<HomeClient />` (`HomeClient.tsx`: Catalog, Bookshelf with always-visible virtual Favorites + conditional Downloaded shelves & Shelf/Book Cards toggle, Bookmarks, Commonplace Notebook, `titleAs="h2"` beneath `HeroSearch` on Catalog vs. `h1` on standalone collections, sort-aware `CATALOG_SORT_TITLES`, directional mobile swipes, 12h Hero/Editorial guards, and dynamic `SITE_CONFIG.HOME_TITLE` / `NAVBAR_VIEW_CONFIG` tab titles).',
    'src/app/(app)/error.tsx': 'Route-level React Error Boundary providing graceful `rounded-3xl` recovery UI, alert `AmbientSanctuaryGlow` wash, and diagnostic fallback.',
    'src/app/global-error.tsx': 'Root document-level React Error Boundary catching fatal top-level layout exceptions inside a `rounded-3xl` sanctuary card.',
    'src/app/(app)/not-found.tsx': 'Editorial `rounded-3xl` 404 Not Found boundary with warm `AmbientSanctuaryGlow` illumination and direct navigation back to the public domain catalog.',
    'src/app/(app)/read/[id]/layout.tsx': 'Server layout generating 24h `unstable_cache`-backed (`reader-layout-utils.ts` `resolveReaderLayoutContext`) canonical titles via `formatReaderDocumentTitle` (`<Title> by <Author> — Read Free Online | Bookarium` w/ `78`-char truncation budget), `"free online"`-aligned SERP descriptions (`ogDescription`), dynamic `openGraph.locale` via `resolveOpenGraphLocale`, deduplicated BCP-47 `alternates.languages` (`hreflang` + `x-default` when multi-language via `buildHreflangAlternates`), OpenGraph `book:author`/`book:tag`, Twitter Cards, Schema.org Book JSON-LD (`abstract`, `publisher: @id`, `isBasedOn`, scalar/array `inLanguage`, `workExample` w/ `author` & `ReadAction`, `ImageObject`, `thumbnailUrl`, verified author `Person.url`, contributor lifespans, `MediaObject` encoding), 3-tier `Home > Genre > Book` `BreadcrumbList` JSON-LD (suppressed alongside `Book` JSON-LD when `shouldNoIndex` is true), US copyright / `content_format === \'none\'` `noindex`, and timeout-safe invalid/confirmed-missing `noindex` via `React.cache` with strict `parseStrictReaderBookId` bounds, emitting `/og/books/<id>.png?s=<token>` (`summary_large_image`) strictly on valid `?s=` share tokens while defaulting unshared metadata to verified `/covers/<id>.jpg` (`twitter.card = "summary"`) or static `/og/site.png` (`summary_large_image` + JSON-LD fallback).',
    'src/app/(app)/read/[id]/page.tsx': 'Async Server Component validating bounded positive numeric book IDs via `parseStrictReaderBookId`, returning true HTTP `404` (`notFound()`) on invalid IDs or confirmed-missing Supabase records via layered `React.cache` `resolveReaderRequestBook`, resolving normalized `subjects`, `openingHook`, `primaryGenreHub` (`resolvePrimaryGenreHubForBook`), verified `primaryAuthorHub` & `collectionLinks`, `ssrTranslations` (filtered synchronously per `requestCountry` from unified `bookarium-reader-book-v3`), and non-transition indexable `relatedBooks` (`fetchRelatedBooksForReader`), and hydrating interactive reading + collapsible SSR `"About This Edition"` links via `<BookReaderClient />`.',
    'src/app/(app)/account/layout.tsx': 'Server layout defining canonical metadata and robots noindex directives for the Scholar Account Hub.',
    'src/app/(app)/account/page.tsx': '4-tab Scholar Profile-first Account Hub featuring layout-matched `<AccountWorkspaceSkeleton />` placeholders during Suspense & auth hydration, a `PublicProfileView`-styled identity & streak hero (`AccountIdentityCard` with `<TurnstileChallengePanel />`), decomposed `AccountPublicProfileSection` (`<AccountScholarBioField />` + `<AccountSanctuaryVisibilityPanel />` with two `md:grid-cols-2` identity pairs, `400`-char `SCHOLAR_BIO_MAX_LENGTH`, lazy-loaded `HighlightBioPickerModal`, and footer-only controls), `<ConnectedAccountPreferencesSection />` (simultaneous Typography + Read-Aloud Preferences + shared `<OfflineStorageLimitCard />`), conditional Invitations (surfacing combined incoming & outgoing sent requests via `totalPendingCount` with reactive `Navbar` quick links) & stacked single-column Symposium/Circle cards, unified `rounded-3xl` Habits & Accolades, modularized `AccountSecuritySection` (`<AccountPasswordFormCard />`, `<AccountConnectedAccountsCard />`, `<AccountActiveSessionsCard />`), unified `EditorialUnderlineTabs` (`recessed-capsule`) fixed `grid-cols-4` zero-shift `translate3d` gliding-capsule (`mobileLabel` / `md:inline`, `data-no-swipe`) tab bar, `useViewSwipeTransition` + `useMobileViewSwipe` horizontal navigation (`overflow-x-clip`), legacy `?tab=symposiums` smooth scrolling, `<AccountGuestWorkspace />` 2-tab Guest Offline Workspace + online guest `<OfflineStorageLimitCard />` with `ConfirmActionModal` local wipe controls, and `AccountBottomDock`.',
    'src/app/(app)/u/[username]/layout.tsx': 'Server layout emitting dynamic OpenGraph `profile` + `summary_large_image` cards (`GET /api/profiles/card`, verifying `x-bookarium-share-token` visual `?s=` overrides via `decodeProfileCardShareToken`), canonical `/u/<username>`, and `ProfilePage` JSON-LD (including highlight source attribution when `bio_book_id` and `bio_book_title` are set) for opt-in public scholars via `isClientSideNavigation()` fast-path and `fetchPublicScholarProfileSummary`, collapsing private and nonexistent handles to identical `noindex` fallback without profile images.',
    'src/app/(app)/u/[username]/page.tsx': 'Public Scholar Sanctuary delegating data loading, Edge-CDN-first shelf hydration (`fetchCatalogBooksByIdsEdgeFirst` with own-profile local store fast-path), and friendship invitations to `usePublicScholarProfile`, rendering a `max-w-7xl` layout-matched loading sanctuary skeleton (`public-profile-skeleton`) ahead of pinned Ex-Libris bookplates, public profile stats, conditional offline-aware `Read Book` attribution CTA when Scholar Bio features a Highlight (`bio_book_id`), contextual bidirectional 1-on-1 Literary Fellowship controls (`In Your Circle`, incoming `Accept Fellow` / `Decline`, outgoing `Request Sent` + `Cancel` via `ConfirmActionModal`), `Shared Literary Symposiums` strip, per-book Symposium actions (`Symposium` / `In Symposium` / `Pact Pending` / `Accept Pact`) across Public Bookshelves and `bio_book_id`, and lazy-loaded `ProfileShareModal` (`1200×630` Scholar Card canvas export, PNG clipboard/download/Device Share, and 8 keyless social intents).',
    'src/app/(public)/genres/page.tsx': 'Build-time static discovery directory (`/genres`, `revalidate = false`, zero runtime DB dependency) rendering all `32` curated genres (`GENRE_HUBS`) and `20` literary languages (`LANGUAGE_HUBS`) alongside cross-directory links into `/collections`, `/authors`, `/eras`, and `/popular` with `/og/site.png` `summary_large_image` metadata and `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.',
    'src/app/(public)/genres/[slug]/page.tsx': '24h ISR genre discovery hub (`/genres/[slug]`, `generateStaticParams` + `dynamicParams = false`, canonical `\'US\'` lists, `revalidate = 86400`) validating slugs cleanly against `getGenreHubBySlug` (`notFound()` on invalid), fetching 24h `unstable_cache`-backed popular PD volumes via `fetchGenreHubBooks`, projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, bounded `/genres/[slug]/page/2` pagination, tailored `GENRE_EDITORIAL_INTROS` prose, `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD, and `/og/site.png` social metadata via `<DiscoveryHubView />`.',
    'src/app/(public)/genres/[slug]/page/[page]/page.tsx': '24h ISR bounded paginated genre discovery route (`/genres/[slug]/page/[page]`, `generateStaticParams` + `dynamicParams = false`, pages `2..MAX_HUB_PAGE`, canonical `\'US\'`) enforcing permanent `/page/1` redirects via `sanitizeRedirectPath()`, `notFound()` ahead of DB I/O on invalid slugs/pages, projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, empty-page `404`s, self-canonical metadata, and `<DiscoveryHubView />` `rel="prev|next"` pagination.',
    'src/app/(public)/languages/[code]/page.tsx': '24h ISR language discovery hub (`/languages/[code]`, `generateStaticParams` + `dynamicParams = false`, canonical `\'US\'`, `revalidate = 86400`) validating codes against `getLanguageHubByCode` (`notFound()` on invalid), fetching 24h `unstable_cache`-backed popular PD volumes via `fetchLanguageHubBooks`, tailored `LANGUAGE_EDITORIAL_INTROS`, projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD, and `/og/site.png` social metadata via `<DiscoveryHubView />`.',
    'src/app/(public)/collections/page.tsx': '24h ISR directory (`/collections`, `revalidate = 86400`) displaying Project Gutenberg Curated Reading Lists and Main Categories from `public.catalog_taxonomies` (`fetchCatalogTaxonomiesByKind`) with volume counts, Mode-0 curated fallback, and `CollectionPage` + `BreadcrumbList` JSON-LD.',
    'src/app/(public)/collections/[slug]/page.tsx': '24h ISR collection hub (`/collections/[slug]`, canonical `\'US\'`, `revalidate = 86400`) resolving verified PG Reading Lists and Categories via `resolveCollectionTaxonomyBySlug`, querying popularity-ranked volumes via `fetchCollectionHubBooks` (`idx_books_bookshelves`), projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, linking `/collections/[slug]/page/2` + sibling collections, and emitting `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.',
    'src/app/(public)/collections/[slug]/page/[page]/page.tsx': '24h ISR bounded paginated collection hub (`/collections/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`, canonical `\'US\'`) enforcing permanent `/page/1` redirects via `sanitizeRedirectPath()`, projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, invalid/empty-page `404` guards, self-canonical metadata, and `<DiscoveryHubView />` pagination.',
    'src/app/(public)/authors/page.tsx': '24h ISR directory (`/authors`, `revalidate = 86400`) showcasing verified classic authors (`>= 3` readable volumes in `public.catalog_taxonomies`) with formatted names, lifespans, and book counts alongside Mode-0 fallback.',
    'src/app/(public)/authors/[slug]/page.tsx': '24h ISR author bibliography hub (`/authors/[slug]`, canonical `\'US\'`, `revalidate = 86400`) validating slugs against `resolveAuthorTaxonomyBySlug`, querying popularity-ranked author works via `fetchAuthorHubBooks` (`idx_books_search_vector` author tokens + strict normalized author match), and emitting `CollectionPage`, `Person` + `ItemList`, and `BreadcrumbList` JSON-LD.',
    'src/app/(public)/eras/page.tsx': 'Build-time static directory (`/eras`, `revalidate = false`, zero runtime DB dependency) listing all `6` historical literary eras (`ERA_HUBS` from Antiquity through Early 20th Century) alongside cross-directory discovery links and `CollectionPage` + `BreadcrumbList` JSON-LD.',
    'src/app/(public)/eras/[slug]/page.tsx': '24h ISR historical era hub (`/eras/[slug]`, `generateStaticParams` + `dynamicParams = false`, canonical `\'US\'`, `revalidate = 86400`) validating slugs against `getEraHubBySlug`, querying `fetchEraHubBooks` aligned with `idx_books_author_birth_year` / `idx_books_author_death_year`, projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and emitting `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.',
    'src/app/(public)/popular/page.tsx': '24h ISR flagship popularity hub (`/popular`, canonical `\'US\'`, `revalidate = 86400`) listing the highest-download public-domain books ordered by `download_count DESC` (`idx_books_readable_download_count`), paginated to `/popular/page/2` with server-filtered `verifiedAuthors` (`pickVerifiedAuthorsForBooks`) and structured data.',
    'src/app/(public)/popular/page/[page]/page.tsx': '24h ISR bounded paginated flagship popularity slice (`/popular/page/[page]`, `generateStaticParams` + `dynamicParams = false`, pages `2..MAX_HUB_PAGE`, canonical `\'US\'`) enforcing permanent `/page/1` redirects via `sanitizeRedirectPath()`, projecting only matched `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, invalid/empty `404` guards, and `<DiscoveryHubView />` pagination.',
    'src/app/(app)/privacy/layout.tsx': 'Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the Privacy Architecture manifesto.',
    'src/app/(app)/privacy/page.tsx': `Zero-Tracker Privacy Architecture manifesto (\`15 public tables / 16 total\`, \`${swMeta.cacheName}\`, \`offline_books\` taxonomy fields, \`tos_accepted_version\` auth metadata & \`/terms\` cross-link, \`On This Page\` jump pills \`#sec-1\`..\`#sec-7\`, Data Controller disclosure, functional geo-cookie & Supabase masked-IP session metadata, Section 4 initialization, Private Sanctuary vs. Public Scholar Profile guide, GDPR Art. 15–21 + itemized 3-Tier Zero-Retention Erasure Protocol, Guest wipe controls, CCPA/COPPA/international parity, and DPA/SCC processor safeguards).`,
    'src/app/(app)/terms/layout.tsx': 'Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for Terms of Service.',
    'src/app/(app)/terms/page.tsx': 'Versioned Terms of Service manifesto (`SITE_CONFIG.TOS_VERSION`, `On This Page` jump pills `#sec-1`..`#sec-7`) covering guest vs. optional account scope, PGLAF non-affiliation & best-effort copyright filtering, 13+ eligibility, acceptable use & public `@username` handle rules, user content ownership & narrow sync license, MIT software vs. public-domain licensing, and contact channels.',
    'src/app/(app)/copyright/layout.tsx': 'Server layout defining canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for Copyright & Public Domain Governance.',
    'src/app/(app)/copyright/page.tsx': 'Multi-Jurisdictional Public Domain Copyright Governance manifesto (`On This Page` section jump pills `#sec-1`..`#sec-6` & `max-w-prose` editorial measure) covering US territories, conservative international `Life+70` defaults, `CO`/`ES`/`GQ`/`GT`/`HN`/`VC`/`WS` (`Life+75/80` -> `Life+80`), `MX`/`CI`/`JM` (`Life+95/100` -> `Life+100`), regional translator terms, global RDF `<dcterms:rights>` exclusion, explicit Project Gutenberg / PGLAF non-affiliation & anti-endorsement disclosure, `rsync`-only weekly CSV/RDF catalog feeds (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` `::gutenberg-epub/feeds/`) and asset deltas with zero HTTP requests to Project Gutenberg, Wikidata SPARQL `Bookarium-Gatekeeper/1.0` headers (optionally appending operator contact email in CI) + email-free `{SITE_CONFIG.PUBLIC_USER_AGENT}` reference, R2-only quotes extraction, human-initiated `offline_books` vs. automatic `cover_cache`, `.epub`/`.html.zip` + `/og/books/[file]` `s-maxage=86400` / `HTTP 451` parity, `bookarium-geo-country` (`Max-Age=7 days`) + `/privacy` Edge WAF cross-reference, takedown notice channel, and Section 6 Upstream Open Cultural Archives (Project Gutenberg + Wikidata).',
    'src/app/(app)/auth/confirm-deletion/layout.tsx': 'Server layout enforcing `robots: { index: false, follow: false }` metadata on the account deletion confirmation route.',
    'src/app/(app)/auth/confirm-deletion/page.tsx': 'Email-verified account deletion confirmation page verifying fresh (`<= 30 min`) JWT `amr` OTP re-authentication (`verifyDeletionSession`), disclosing every erased cloud table, deletion-challenge/invite telemetry item, downloaded offline book/archive, cached cover, and local browser/app-shell cache ahead of executing atomic `delete_current_user()` RPC.',
    'src/app/(app)/auth/verify/layout.tsx': 'Server layout enforcing `robots: { index: false, follow: false }` metadata on the Login-CSRF-safe email verification interstitial (paired with `next.config.ts` `Cache-Control: no-store, max-age=0` & `Referrer-Policy: no-referrer`).',
    'src/app/(app)/auth/verify/page.tsx': 'Zero-inline-script 1-click email link confirmation interstitial submitting a same-origin `POST /auth/callback` form to block Login CSRF and email-scanner token consumption without leaking referrer tokens.',
    'src/app/(app)/compendium/layout.tsx': 'Server layout defining canonical `/compendium` SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the Literary Compendium Reference Atlas.',
    'src/app/(app)/compendium/page.tsx': 'Async Server Component entrypoint for `/compendium` hydrating 24h `unstable_cache`-backed `public.catalog_taxonomies` (`author`, `reading_list`, `category`) via `fetchCatalogTaxonomiesByKind` (skipped on `isClientSideNavigation()`) into `<Suspense><CompendiumClient /></Suspense>` under `(app)` strict per-request nonce CSP, with centered `<SectionHeader />`, `<EditorialUnderlineTabs variant="underline" />`, 7-tab Directory & Archive Explorer (`Interactive Timeline` via `<CompendiumArchivePanels />`), `CollectionToolbar`-aligned inline `<form>` filter bar (primary `Filter` submit trigger + `CollectionSortDropdown` + `<Input variant="search" />`), default `24`-item pagination (`12/24/48` + optional `Load More`), numeric type-in `minBooks` filter, slide-in `<CompendiumFilterDrawer />` (`BottomSheetDrawerShell`), `?author=` Bibliography + Contemporaries + lazy `Statistics` sub-tab (`<CompendiumAuthorStats />` backed by `useAuthorStats` / `fullStats` with 3-color coverage bars), full-page inline `?book=` `<CompendiumBookDossier />` (with regional-conglomerate Passport breakdown & lazy progress-free centered `<ReaderShareModal layout="modal" />`), and floating `<CompendiumBottomDock />`.',
    'src/app/manifest.ts': 'Progressive Web App (PWA) Web App Manifest configuring standalone display, theme colors, and multi-resolution icons.',
    'src/app/robots.ts': 'Search engine crawler directives allowing canonical routes (`/`, `/genres/`, `/collections/`, `/authors/`, `/eras/`, `/popular`, `/languages/`, `/compendium`, `/privacy`, `/terms`, `/copyright`, `/read/`, `/u/`, `/covers/`, `/og/site.png`) for search bots while reserving `/og/books/` for a dedicated social-unfurler allowlist (`Twitterbot`, `facebookexternalhit`, `LinkedInBot`, `Discordbot`, `Slackbot`, `WhatsApp`, `TelegramBot`, `Applebot` on `[\'/\', \'/og/books/\', \'/og/site.png\', \'/covers/\']`), blocking `/api/*`, `/auth/*`, `/account`, personal views (`/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`), `/*?*s=*` share-token duplicates, and bulk catalog/compendium query permutations (`/*?*author=*`, `/*?*tab=*`, `/*?*book=*`), and disallowing `/` for all `24` bulk AI training & aggressive SEO scraper crawlers in `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`GPTBot`, `CCBot`, `ClaudeBot`, `anthropic-ai`, `Bytespider`, `Meta-ExternalAgent`, `AhrefsBot`, `SemrushBot`, `MJ12bot`, `DotBot`, `BLEXBot`, `DataForSeoBot`, `Amazonbot`, `PetalBot`, `ImagesiftBot`, `Diffbot`, `Omgilibot`, `cohere-ai`, `Google-Extended`, `Barkrowler`, `SeznamBot`, `YandexBot`, `Baiduspider`, `Sogou`).',
    'src/app/sitemap.ts': `24h ISR + \`createOptionalDataCache\`-backed (\`bookarium-sitemap-top-books-v3\`) dynamic XML sitemap indexing \`/\`, \`/genres\`, \`/collections\`, \`/authors\`, \`/eras\`, \`/popular\`, \`/compendium\`, all \`32\` \`/genres/[slug]\`, \`20\` \`/languages/[code]\`, \`6\` \`/eras/[slug]\`, collections with \`book_count >= SITEMAP_MIN_COLLECTION_BOOKS\` (\`15\`), top \`SITEMAP_MAX_AUTHORS\` (\`150\`) verified authors, \`/privacy\`, \`/terms\`, \`/copyright\`, priority \`0.9\` deduplicated classics (\`FEATURED_CLASSIC_BOOK_IDS\` + \`FEATURED_HERO_BOOKS\`) without synthetic rolling \`new Date()\` stamps, and the top \`${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')}\` popular readable US-public-domain (\`copyright = false\`, \`content_format <> 'none'\`, \`download_count DESC\`, real \`updated_at\`) volumes from Supabase \`public.books\` with graceful curated-only fallback.`,
  };

  lines.push(
    '',
    '### 2. App Router Pages, Layouts, Providers & Styling Entrypoints',
    '',
    '| Route / URI | Entrypoint Type | Rendering Strategy | Source File | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const p of appPages) {
    const desc = pageDescriptions[p.file] || 'Next.js App Router entrypoint.';
    lines.push(`| **\`${p.route}\`** | ${p.kind} | ${p.rendering} | [\`${p.file}\`](${p.file}) | ${desc} |`);
  }

  lines.push(
    '',
    '### 3. Custom Hooks (Data Queries & Reader Subsystems)',
    '',
    '| Hook Name | Subsystem / Layer | Source File | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  const hookRoles = {
    useHourlyClock: 'Shared module-level reference-counted 60-second hourly clock external store (`useHourlyTimestamp`, `useHourlyIndex`) with deterministic SSR `0` snapshots driving hourly rotation across `HeroSearch`, `EditorialQuoteSection`, and `LiteraryQuotes` without duplicate per-component intervals.',
    useBooks: 'TanStack Query fetching catalog volumes (`useBooks` supporting `bookshelf` multi-facet filters, bounded optional `limit` on `UseBooksParams` for `/compendium?author=` queries, optional SSR `initialData` matched cleanly by `jurisdictionRule`, keyed by `["books", params, effectiveCountry]` with lowercase-normalized `search`/`topic` params for Edge CDN coalescing, client-side round-trip `performance.now()` latency telemetry, `CatalogRequestError`, and `shouldRetryCatalogQuery` skipping retries on `504` / `15,000ms` timeouts / `400` / `429`), featured book quotes (`useFeaturedQuotes` / `fetchFeaturedQuotesMap` consulting `readCachedQuoteEnrichedBooks` plus read-only `>= 3`-spread `readCachedBookPassages` reuse ahead of 7-day Edge-cached `/api/books?ids=...&has_quotes=true&include_restricted_metadata=true` routing), and the shared `48`-volume (`DEFAULT_QUOTE_POOL_LIMIT = 48`) 12h Edge-cached rotating quote pool (`useQuoteEnrichedBooks` via `/api/books?pool=quotes`, 2-spread quota trimming, 12-hour `!isCacheFresh` gating, zero-swap `ssrMatch` hydration, caller `AbortSignal` forwarding + `12,000ms` `QUOTE_FETCH_TIMEOUT_MS` on `fetchQuoteEnrichedBooks`, and an `isPoolSettled` signal bypassing `QUOTE_POOL_SETTLE_TIMEOUT_MS` on warm caches so consumers reveal quotes immediately) powering Hero (Full Pool), Classic of the Day (Classics Filter), and Words That Shaped Humanity (3-Distinct-Book Fisher-Yates Rotation) with deterministic sub-pagination, plus exported `clearCachedQuotePool()` local cache reset on device teardown.',
    useCatalogTaxonomies: 'TanStack React Query hooks (`useCatalogTaxonomies` & lazy `useAuthorStats`) hydrating weekly pre-aggregated Project Gutenberg Main Categories, Reading Lists, and Top Authors plus on-demand full-corpus author stats (`?author_slug=`, fired only when the Compendium `Statistics` tab opens) from `GET /api/books/taxonomies` with optional SSR `initialData` seeding, 12h `staleTime`, and Mode-0 `CURATED_*_TAXONOMIES` fallback (`AdvancedFilterDrawer.tsx`, `CompendiumClient.tsx`).',
    useBookContent:
      `TanStack Query (\`networkMode: "always"\`) fetching book plain text with canonical \`["book-content", canonicalUrlKey, bookId, effectiveCountry]\` cache keys (requiring positive numeric \`bookId\`, rejecting cleanly otherwise), aligned \`BOOK_CONTENT_CACHE_TTL_MS\` (\`${runtimeSpec.caches.bookContentCacheTtlMin}m\`) \`staleTime\` and \`gcTime\`, IndexedDB offline-first check with \`verifyLocalBookCopyrightAccess\` (enforcing \`LegalRestrictionError\` across authors + translators in Life+70/80/100 regions), \`isCorruptedBinaryBookText\` binary-corruption rejection & IndexedDB auto-heal guard, multi-store lifespan verification (\`resolveAuthoritativeLocalAuthors\`), and strict R2/Supabase server-gatekeeper deferral.`,
    useRichBookArchive:
      `TanStack Query (\`networkMode: "always"\`) loading binary \`epub\` or \`html_zip\` edition archives from IndexedDB \`archiveBlob\` first (via \`Blob.arrayBuffer()\`) gated by \`verifyLocalBookCopyrightAccess\` (raising \`LegalRestrictionError\` offline when author/translator lifespans remain protected in the active jurisdiction) before falling back to \`/api/books/content?id=...&type=epub|html_zip\` (raising \`LegalRestrictionError\` on \`HTTP 451\`), parsing sanitized chapter ASTs via \`parseRichArchive\` + \`buildPaginatedRichChapters\`, and revoking extracted raster image \`blob:\` URLs cleanly on volume change or unmount.`,
    useBookTranslations: 'Sequential Two-Tier TanStack Query resolving international language translations and editions keyed by normalized `effectiveCountry` (`overrideCountry || country || "US"` in `useJurisdictionStore`), optionally seeded cleanly from SSR `initialTranslations` (`buildRelationalTranslationOptions`, preserving `isOriginal` relational metadata and bypassing `/api/books/translations` when SSR rows already exist) and gated lazily in `BookReaderClient` until the reader opens `ReaderLanguageDrawer`, with AST `/api/books?search=...` fallback gated on `!isDbLoading && !hasDbEditions`, `!isOffline`, and `enableFallbackSearch !== false` (disabled inside `CompendiumBookDossier`).',
    useReaderSpeech: 'Browser-native Web Speech synthesis (`speechSynthesis`) synchronized with `BookReaderClient.tsx` (`formatReaderDisplayContent` / active `richPagination` prose alignment), keeping live sentence/callback/page-text refs commit-synchronized via `useLayoutEffect` (`prevTextRef` page/text-change reconciliation, defensive `prevTextRef.current = textRef.current` in `play()`, synchronous `isPausedRef`/`isPlayingRef` updates inside `resume()`, async `defaultRate` override guard, memoized return object, and `useLayoutEffect` viewport metrics registration in `ReaderSurface.tsx`) while deduplicating unchanged `populateVoices` updates across fallback polling timers and exposing memoized `sentenceSpans` (`segmentTextIntoSentenceSpans`), `currentSentenceSpan`, and `currentSentenceOffsetRatio` for synchronous `speakSentence` + `utterance.onstart` canonical highlight tracking across line wraps, personal/fellow annotations, and EPUB ASTs (retained while paused), safe-band viewport auto-scrolling, and bookmark/scroll-aware start resolution (`resolveSpeechStartSentenceIndex` + remote `"Bookmark p. X"` jump CTA) with auto-page advance.',
    useReaderSession: 'Reading coordinates restoration (`resolveSavedCoordinateForChapters` + `resolveReflowedChapterPage`) guarded by unmount `isMountedRef` and `hasUserModifiedSessionRef` (`jumpTo` preemption of slower async cloud restores), Page-2+ resume (`hasMeaningfulReadingPosition`) vs. Page-3+ engagement (`isEngagedReadingPosition`) thresholds, caller-supplied `bookMetadata` (`BookPositionMetadata`) forwarding for direct navigation and restart saves, decoupled `pinnedBookmark` (`PinnedBookmarkCoordinate`) persistence across passive page turns, monotonic in-memory `furthestReadPosition` high-water tracking (for bookmark-free page-level Spoiler Shield progression), bidirectional navigation tracking (`pageTurnDirection: 1 | -1` and navigation-only `pageTurnCount` isolated from layout reflows), read-only `prevPagePreview`/`nextPagePreview` adjacent page slices for pre-commit curl scrubbing, cross-page `bookmarkText` reflow self-healing on font-size re-pagination, unified `resumeNoticeTimerRef` auto-dismissal, and cloud session synchronization.',
    useContinueReadingLedger: 'Headless continue reading ledger with authentic telemetry enrollment, placeholder-title & placeholder-author detection (`isPlaceholderTitle`, `hasAuthenticAuthors`), non-regressive title & author merge guardrails (`setOrMergeBook`), `readingPositions` title/author healing, query hydration, exact `#ID` volume filtering (`resolvePureBookIdSet`), multi-attribute sorting, and offline volume filtering (`useOfflineBooks`).',
    useReaderDrawers: 'Mutual exclusivity coordination for in-reader tool drawers and modals.',
    useReaderGestures: 'Tactile single-finger tap detection (`onTapSurface` via `BLOCKED_TAP_TARGET_SELECTOR` excluding `<mark>` highlights so popovers own taps), live interactive finger-scrubbed horizontal page curl tracking in `3D Flip` (including horizontal drags starting over `<mark>`, `14px` horizontal lock deadzone `CURL_LOCK_DISTANCE_PX`, vertical `anchorYRatio` touch bias, velocity-scaled flick commit `>= 0.35` / `>= 0.45 px/ms`, snap-back cancel, `onTouchSwipeTriggered` click-suppression hook, and active curl abort on selection/pinch/`touchcancel`/`[data-prevent-swipe]`), lightweight swipe threshold fallback for `Fade`/`Off`, keyboard shortcuts, and damped 2-finger pinch-to-zoom (`14px` deadzone `PINCH_DEADZONE_PX` + `24px`/step `PINCH_PIXELS_PER_STEP`) with non-passive touch/WebKit gesture cancellation.',
    useGutenbergParserWorker: 'Persistent Web Worker chapter segmentation and layout pagination calculations.',
    useCatalogFilters: 'Hydration-safe catalog filter & pagination URL state binding (`parseFiltersFromUrl`), `!prevHasMounted && hasMounted` SSR-to-mobile page preservation, default Recently Added (descending) sort, atomic filter staging (including `bookshelf` category/reading-list filters), pure `#ID` (`parseBookIdSearchQuery`) routing onto `queryParams.ids`, multi-era bounding calculation, and multi-filter query synchronization.',
    useScrollDirection: 'Stepped directional scroll detection with hero dock tracking (`isDocked`), 3-state navigation visibility (`isHeaderVisible`, `isToolbarVisible`), and user auto-hide preference persistence.',
    usePerformanceTier: 'Hardware concurrency and memory heuristic detection for fluid 60fps animations paired with exported `usePrefersReducedMotion()` shared reference-counted `window.matchMedia` listener.',
    useOfflineBooks: 'Shared module-level `useSyncExternalStore` warm snapshot cache (`resetOfflineBooksCache`, retaining listeners while `storeSubscribers.size > 0`) delivering synchronous Frame-1 offline status, persisted catalog taxonomy metadata (`subjects`, `bookshelves`, `languages`), exact `offlineBooksBytes` totals (`getAllOfflineBookMetasAndUsage`), and `O(1)` `Set<number>` `isBookOffline` lookups across view/drawer mounts, atomic coalesced IndexedDB enumeration (`readOfflineIdsAndMetas`, `applyOfflineSnapshot` with stale-read pruning and `isMountedRef`), subscriber-counted `0->1`/`1->0` `window` listeners (`OFFLINE_BOOKS_UPDATED_EVENT`, `OFFLINE_DOWNLOADING_EVENT`), `requestPersistentStorage` (`navigator.storage.persist()`) triggered manually or opportunistically after `downloadBook`, stable `clearOfflineError`, author lifespan normalization (`normalizeOfflineAuthors`), once-per-session idle cover backfill, dynamic Reader/Preview/Download/EPUB + `preloadReaderDrawers()` bundle pre-warming, binary `epub`/`html_zip` `archiveBlob` downloads enforced against device-local `offlineStorageLimitMb`, and individual-only offline book download/deletion management.',
    useCursorTooltip: 'Adaptive cursor tooltip hook (`300ms` default delay, `0ms` action buttons, viewport boundary clamping) powering `CursorTooltip` and `GlobalTitleTooltip`.',
    useBookPassageShuffle: 'Autonomous 3-tier literary quote selection (`book.quotes` -> `useHasMounted()`-gated 30-day / 100-entry `localStorage` LRU cache `bookarium-extracted-passages-v1` and `shouldFetchFullContent` gating so initial SSR and client hydration frames match `HeroFeaturedBook3D` without pre-mount fetches, with optional `deferContentFallback` gating in `BookPreviewModal` while featured quotes load -> curated fallback), jurisdictional protection suppression (`isRestricted` gating), and multi-chapter shuffle engine (`readCachedBookPassages`, `writeCachedBookPassages`, `clearCachedBookPassages`).',
    useHasMounted: 'SSR hydration barrier hook preventing client-server markup mismatches.',
    useReadingTimer: 'Reader session telemetry tracking visual reading with 2-minute idle guard, TTS narration audio bypass, 60-second batched flush cadence (`flushIntervalMs`), pause-only tab hide handling, and `pagehide`/unmount persistence.',
    useCollectionAutoHeal: 'Unified multi-collection auto-healing pipeline with zero-network local shelf fast-path enrichment (`savedBooks`, `favoriteBooks`, `recentBooks`) for sparse positions alongside canonically ascending-sorted batched `/api/books` recovery (`MAX_AUTO_HEAL_IDS_BATCH = 100`) of missing author lifespans and placeholder/missing titles (`"Volume #<id>"` & `readingPositions`) across Favorites, Bookshelves, Reading Positions, Annotations (Personal & Fellow), and Active Symposiums.',
    useMobileViewSwipe: 'Tactile touch gesture navigation hook enabling horizontal view swiping across primary views strictly on mobile and tactile tablets (`isSwipeEnabled = (isMobile || isTouchDevice) && !isAnyModalActive`; disabled on `> 1366px` non-tactile desktop PCs).',
    useTouchDevice: 'SSR-safe tactile capability and viewport boundary detection (`(pointer: coarse)` or `maxTouchPoints > 0` within `<= 1366px`) gating horizontal view swiping on tablets and mobile while excluding `> 1366px` desktop viewports.',
    useBookCopyright: 'Declarative jurisdictional copyright facade hook coordinating territory rules, author lifespan restrictions, and public domain badges.',
    useNetworkStatus: 'Shared module-level `useSyncExternalStore` external store hook with reference-counted `online`/`offline` listeners and frozen `ONLINE_STATUS`/`OFFLINE_STATUS` snapshots driving red offline Account indicators, adaptive offline Catalog fallback, and network-gated controls.',
    useCopyFeedback: 'Transient clipboard copy state hook with automatic timer cleanup (`copiedKey`, `triggerCopied`, `copyWithFeedback`) powering share URLs, scholar handles, and `BookCard` `#<id>` copy pills.',
    useNotebookMetadataResolver: 'Multi-source volume metadata resolver (`resolveBookDetails`, `primeReaderForBook`, `isBookOffline`, `isOffline`, internal `missingMetadataBookIds`) healing missing titles, authors, and languages across Personal and Fellow Marginalia.',
    useReaderHabitTelemetry: 'Reader session lifecycle, un-gated `enrichReadingPositions` book identity self-healing (covering header-only, offline, and late API metadata without requiring lifespans), `formatReaderDocumentTitle` (`<Title> by <Author> — Read Free Online | Bookarium`) client tab title synchronization, Page-3+ reading engagement (`isEngagedReadingPosition`) activation (`currently_reading` / `finished`), Literary Symposium companion progress sync with `pagehide`/unmount `flushPendingSymposiumProgress` flushing, and idle-aware habit telemetry coordinator.',
    useAccountSecurityActions: 'Account Hub security coordinator delegating Active Device Sessions state, BroadcastChannel sync, and revocation handlers to `useAccountSessionsManager` while managing `ConfirmActionModal`-guarded Google disconnect, email verification resend cooldown with optional Turnstile `captchaToken` forwarding, password strength/generation/recovery, and account deletion workflows.',
    useAccountSessionsManager: 'Active Device Sessions lifecycle hook (`TIER_3`: `get_active_sessions`, `revoke_user_session`) with deduplicated `reloadActiveSessions` + `latestUserIdRef`/`sessionsRequestIdRef` user-change stale-response guards, `isMountedRef` unmount cleanup, cross-tab `BroadcastChannel("bookarium-sessions-sync")` & `bookarium:auth-token-refreshed` live Security list synchronization, automatic zombie-row refresh when `revokeSession` reports an already-ended session, and `ConfirmActionModal`-guarded scoped sign-outs (`local` / `others` / `global`).',
    useOfflineCatalogFallback: 'Local IndexedDB offline catalog filtering (including exact `#ID` lookups via `filterBooksSmart`), topic/bookshelf/language/author-lifespan matching, sorting, and sub-page slicing hook when offline.',
    useVisualViewportKeyboard: 'Mobile software virtual keyboard elevation hook leveraging the Visual Viewport API (`window.visualViewport`) to dynamically elevate floating inputs above tactile on-screen keyboards.',
    useBookshelfCapacity: 'Hydration-safe physical shelf spine capacity hook (`useSyncExternalStore`) dynamically coupling Bookshelf page size (2 shelves x capacity) and row limits across mobile (6), tablet (10), laptop (14), and desktop (18).',
    useAmbientDockScrollState: 'Shared scroll-idle dimming (`opacity-30`), top-threshold (`isAtTop`), and pointer wake (`onPointerEnter` / `onPointerLeave`) state machine for floating bottom capsule docks (`CatalogMobileBottomDock`, `CollectionBottomDock`, `AccountBottomDock`).',
    useMobileViewportCardFocus: `Shared single-column (\`< 1024px\`) viewport scroll focus band (\`focusBandRatio = ${runtimeSpec.hooks.mobileFocusBandRatio}\` + \`32px\` top/bottom edge overrides), outside-tap dismissal, and scalar \`reevaluateKey\` hook with clean ref syncing for \`BookmarkCard\` and \`NotebookQuoteCard\`.`,
    useOfflineCoverImage: 'Hydration-safe (`useSyncExternalStore`) local-first cover cache & same-origin R2 routing hook (`getMemoryCachedCoverUrl` with MRU promotion -> IndexedDB `offline_books`/`cover_cache` with `pinnedOfflineCoverIds` LRU protection -> `resolveBookCoverUrl` mapping empty, `null`, Gutenberg, and mirror cover inputs strictly to same-origin `/covers/<bookId>.jpg` for `bookId > 0`, preserving SSR-to-client `<img>` hydration parity via `ssrInitialSourceKey` without post-hydration skeleton flicker), self-healing failed `blob:` URLs via `getOfflineBookCover(bookId)` and online R2 fallback before setting `imageError = true`, background `warmCoverCache` persistence on load (`onLoad`), and owned `URL.revokeObjectURL` unmount cleanup (`BookCard`, `BookmarkCard`, `BookPreviewModal`, `ShelfBookCoverPreview`).',
    useCoverPalette: 'Shared client-side cover color aura hook (`resolveCoverPaletteKey`, `useCoverPalette`) binding `cover-palette.ts` `BoundedLruCache` hits, `requestAnimationFrame` pre-complete image extraction, `warmCoverCache` `onLoad` chaining, restriction/offline/error suppression, and Light/Dark-Sepia CSS variable formatting across `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview` (`BookshelfSpine` lazy hover / `BookshelfMobileModal`).',
    usePersonalCollectionsController:
      'Centralized unified Bookshelf controller (`FAVORITES_SHELF_ID` virtual shelf, conditional `DOWNLOADED_SHELF_ID`, `!is_default` drawer shelf deduplication, derived `categoryOptions`/`selectedCategory` subject/bookshelf chips, dynamic Shelf (`shelfCapacity * 2`) vs. Book Cards (`12`/`24`) pagination, unified sort options w/ `Popularity` & `Progress` `0%` Date Added fallback, lifted `DOWNLOADED_SHELF_ID` auto-fallback, non-regressive placeholder-title deduplication across `uniqueKnownFavoriteBooks`, contextual empty states, active-shelf Clear confirmation incl. `Clear Favorites`, and unified `activeCollectionView` bindings for `src/app/(app)/page.tsx`).',
    useReaderAnnotationActions: 'Encapsulated Focus Reader text-selection popover state (`selectionPopover` tracking `activeAnnotation`, `fellowAnnotation`, and `isFellowOnly`), Save-gated interactive highlight selection boundary editing (`adjustingAnnotation`, `startAdjustingSelection`, `cancelAdjustingSelection`, `commitAdjustedSelection`), and highlight/note CRUD handlers (`src/components/reader/BookReaderClient.tsx`).',
    useReaderExitBookmark: 'Encapsulated reader exit interception, cross-device `resolveReflowedChapterPage` bookmark-ahead reflow resolution (`hasBookmarkAhead`) + `formatReaderDisplayContent` quote extraction, layered drawer-first & `Escape` key dismissal, Page-3+ engagement gating, and line-1 bookmark placement with explicit `bookMetadata` persistence (`src/components/reader/BookReaderClient.tsx`).',
    useHighlightAdjustSession: 'Live interactive highlight boundary cropping session hook (draft word/row/sentence/paragraph stepping, DOM endpoint rect synchronization, and `attachWindowDragListeners` handle dragging) extracted from `ReaderSurface.tsx`.',
    useRowBookmarkController: 'Silk margin row-bookmark geometry, reflow-resilient phrase span syncing, `attachWindowDragListeners` drag tracking, viewport centering, and jump pulse animation controller extracted from `ReaderSurface.tsx`.',
    useReaderTextSelection: 'Native mouse/touch text selection listener (`selectionchange` debounced), embedded `@fellow` badge stripping, and multi-line popover anchor resolver extracted from `ReaderSurface.tsx`.',
    useReaderBookIdentity: 'Multi-tier Focus Reader book identity resolver cascading through SSR `initialBook`, local shelves, catalog API, raw Gutenberg headers, and IndexedDB offline records for `BookReaderClient.tsx`.',
    useReaderCloudSync: 'Authenticated online Focus Reader cloud sync orchestration (`useAnnotationStore`, `useReaderStore`, `useFellowshipStore`, readable symposium marginalia, and `fellowAnnotationsCount` self-healing) with passive `15,000ms` cooldowns extracted from `BookReaderClient.tsx`.',
    useReaderKeyboardShortcuts: 'Focus Reader keyboard shortcut coordinator handling `Ctrl/Cmd+F`/`/` in-book search toggles and `ArrowLeft`/`ArrowRight`/`PageUp`/`PageDown` pagination for `BookReaderClient.tsx`.',
    useReaderSurfaceAnnotations: 'Monotonic Spoiler Shield filtering (`resolveSpoilerShieldBoundary` + `isFellowAnnotationVisibleUnderShield`) across active and adjacent curl sheets, one-shot `appliedUrlAnnotationIdRef` + `jumpToRef` URL annotation deep-linking dismissed cleanly on page turns (`dismissAnnotationTarget`), pinned bookmark reflow resolution, and unified jump handling for `BookReaderClient.tsx`.',
    useDialogFocusTrap: 'Shared accessible overlay focus-trap, Escape-key dismissal, exported `[inert]`/`[aria-hidden="true"]`-aware `getTabbableElementsInContainer` discovery, and trigger-element focus-restoration hook (`autoFocus?: boolean`, `{ preventScroll: true }`) used across `Modal`, `AuthModal`, `BottomSheetDrawerShell`, `ReaderDrawerShell`, `BookshelfMobileModal`, `BookPreviewModal`, and `AccoladeCelebrationModal`.',
    useCooldownTimer: 'Shared 1-second resend/action countdown timer hook (`secondsLeft`, `startCooldown`, `resetCooldown`) with automatic interval cleanup on completion or unmount (`AuthModal`, `useAccountSecurityActions`).',
    usePublicScholarProfile: 'Client data-loading, own-profile vs. anonymous Supabase public-sanctuary resolution (`public-profile-queries.ts`), coalesced online authenticated `fetchFellowshipData(..., { minSyncIntervalMs: 15_000 })` refresh, Edge-CDN-first public shelf hydration (`fetchCatalogBooksByIdsEdgeFirst`), private profile redirect handling, and 1-on-1 Literary Fellowship / Symposium action coordination powering `src/app/(app)/u/[username]/page.tsx`.',
    useViewSwipeTransition: 'Shared horizontal `?dir=` query parameter reader, `history.replaceState` URL stripper, and bounded CSS slide-class animator (`animate-view-slide-left` / `animate-view-slide-right`) unifying view-swipe transitions across `src/app/(app)/page.tsx` and `src/app/(app)/account/page.tsx`.',
    useOfflineToggleConfirm: 'Unified offline download trigger & removal confirmation coordinator (`bookToRemoveOffline`, `isRemoveOfflineModalOpen`, `requestRemoveOfflineBook`, `handleToggleOfflineBook`, `closeRemoveOfflineModal`, `confirmRemoveOfflineBook`) paired with `<OfflineToggleIconButton />` and `<RemoveOfflineBookModal />` across `BookshelfRack`, `BookmarksView`, `BookmarkCard`, `BookCard`, `DownloadDrawer`, `BookshelfMobileModal`, and `BookshelfSpine`.',
  };

  for (const h of hooks) {
    const role = hookRoles[h.name] || 'Application custom hook.';
    const sub = h.category.charAt(0).toUpperCase() + h.category.slice(1);
    lines.push(`| **\`${h.name}\`** | ${sub} | [\`${h.file}\`](${h.file}) | ${role} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🧠 Domain Engines & Pure Computational Utilities',
    '',
    `Pure business logic, historical engines, and layout algorithms verified across **${utilities.length} Domain Modules** using Babel AST:`,
    '',
    '| Engine / Utility | Subsystem / Layer | Source File | Primary Exported Primitives | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  const utilityDescriptions = {
    'accolades-engine':
      'Historical literary accolades evaluation engine, criteria matching (`evaluateAccolades`, `buildAccoladeContext`), milestone progress formatting (`formatAccoladeProgress`, `getAccoladeById`), and era classification (`determineBookEra`, `isAncientBook`).',
    'compendium-utils':
      'Pure `/compendium` Reference Atlas utilities: author bibliography partitioning (`partitionAuthorBibliography`), in-memory lifespan contemporaries (`findAuthorContemporaries`), directory filtering & sorting (`filterAndSortCompendiumAuthors`, `filterAndSortTaxonomies`), chronological century bucketing (`buildAuthorTimelineBuckets`), regional-conglomerate 4-rule Public Domain Passport (`buildPublicDomainPassport` preserving conglomerate labels alongside `userMembershipLabel` & `anchorContributorLabel`), pure author statistics aggregator (`buildAuthorStatsSnapshot` supporting full-corpus `fullStats` mode, 3-color `Cleared`/`Restricted`/`Total` clearance meters, & seamless `limit: 48` sample fallback), and academic citation formatters (`buildAcademicCitations` — MLA, APA, Chicago, BibTeX).',
    'book.adapter':
      'Bidirectional domain transformation between internal catalog DTO schemas (`CatalogBook` / `CatalogResponse`), canonical Book models, and lean normalized Supabase relational insert payloads (`toCatalogBook`, `toCatalogBookFromCloudRow`, `toCloudBookInsert`, `sanitizeCatalogBookCover`, `GUTENBERG_COVER_HOSTS`, and `normalizeCloudCoverUrl` stripping `/covers/<id>.jpg`, `/api/books/content`, and mirror hosts), deriving uniform same-origin R2 defaults (`/covers/<id>.jpg`) via `buildR2BookFormats` and `resolveBookCoverUrl` without duplicating bibliographic columns in user tables.',
    'api-utils':
      'Server-side API route helpers, bounded positive integer ID and asset filename parsers (`MAX_BOOK_ID = 10_000_000`, `parsePositiveBookId`, `parseBookAssetFileId`, registered as universal taint sanitizers), fail-closed IPv6 `/64` normalized IP rate-limit client key derivation (`getClientIp` trusting `cf-connecting-ip` / `x-real-ip` only when `VERCEL === \'1\'` or opt-in `TRUST_CLOUDFLARE_HEADERS` / `TRUST_X_REAL_IP`, returning `\'unknown\'` for unvalidated header strings, `normalizeRateLimitIp`, `getRateLimitClientKey`), HTTPS proxy/URL detection (`resolveForwardedProtoIsHttps`, `isHttpsRequest`) for protocol-aware `Secure` cookies and CSP HTTPS upgrades, expanded `isScannerProbePathname`, `ApiCorpPolicy` / `buildApiSecurityHeaders` (`Cross-Origin-Resource-Policy` & `nosniff`), strict query allowlisting (`hasUnexpectedQueryParams`), shared scraper-bot list (`DISALLOWED_SCRAPER_BOT_USER_AGENTS`), Fetch Metadata & raw-text anti-scraper guards (`isRawTextContentAssetRequest`, `isDisallowedRawTextBotUserAgent`, `hasVerifiedSameOriginRequestContext`, `isBlockedContentAssetRequest`, `guardContentAssetRequest`), `createNoStoreErrorResponse`, and `no-store` `same-origin` `429` rate-limit responses.',
    'auth-payload-utils':
      'Pure authentication serialization and validation helpers extracted from `useAuthStore` (`WRITABLE_PROFILE_COLUMNS` 14-column explicit allowlist, `sanitizePersistedAuthUser` stripping `identities`/`phone`/`factors`/`recovery_sent_at`, `extractSupabaseError`, `isRpcUnavailableError`, `DEFINITIVE_AUTH_ERROR_CODES`, `isDefinitiveAuthInvalidError`, `validateUsername`, `sanitizeProfileUpdatePayload` rejecting arrays & non-allowlisted keys, `extractPendingProfileEntry`, and `isInvalidPasswordCredentialsError`).',
    'auth-profile-sync':
      'Profile hydration and synchronization action factory (`createAuthProfileActions`) hosting `fetchProfile` (`get_own_profile()` RPC with explicit column fallback), `syncWithCloud` (passive `15,000ms` cooldown + cross-account guard), `updateProfile` (username validation + Fellowship/Marginalia refresh), and write-only pre-sign-out `flushPendingProfileUpdates`.',
    'auth-credentials-actions':
      'Credential (`tos_accepted_version: SITE_CONFIG.TOS_VERSION` recorded in Supabase Auth `options.data` on sign-up), OTP, OAuth identity linking/unlinking (`unlinkOAuthIdentity` anti-lockout guard with friendly `GitHub`/`Google` labels), password reset/update (`requestPasswordReauthentication` / `reauthNonce` current-password & re-auth verification + consumed recovery markers), cycle-free `prepareStoreForAuthenticatedUser` injection, other-device sign-out, and device session inspection action factory (`createAuthCredentialsActions`) normalized uniformly via `toAuthError` `try/catch` blocks.',
    'bookshelf-outbox':
      'Offline bookshelf outbox queue engine hosting `OutboxAction`/`BookshelfSyncSlice` contracts, explicit per-action column allowlist sanitization (`sanitizeBookshelfOutboxAction` across all 8 action types & explicit `UPSERT_CURATION` projection), ownership-guarded PostgREST dispatchers (`user_id`-scoped `DELETE_BOOK`), `outboxFlushController`/`bookshelfSyncController`, `invalidateBookshelfSyncCooldown`, `markBookshelfOutboxDirty`, and `executeFlushOutbox`.',
    'bookshelf-shelf-crud':
      'Custom bookshelf CRUD, guest-to-cloud migration (`lastFavoritesSyncAt` gated on successful favorites upsert), shelf-to-shelf moves (`.select("book_id")` 0-row upsert + `MOVE_BOOK` outbox fallback), pre-delete overlapping `defaultShelf` cleanup + `{ error }`-gated `ON DELETE CASCADE` shelf deletion (`executeDeleteCloudBookshelf`), and unified rating/status curation synchronization.',
    'fellow-marginalia-sync':
      'Symposium fellow identity resolution and co-reader marginalia sync engine (`setOrUpdateFellowMapEntry`, `mapRowToFellowAnnotation`, `buildFellowScholarsMap`, `resolveFellowIdentityMap`, `buildAnnotationBookMetaMap` metadata preservation, propagating `FellowScholarIdentityEntry.is_public` -> `fellowIsPublic`, `executeEnrichFellowAnnotations`, `executePruneFellowAnnotationsByFellow`, `executePruneFellowAnnotationsForSymposium`, `executeReconcileFellowAnnotationsWithSymposiums`, `executeResolveStaleFellowProfiles`, session-verified & coalesced `executeFetchAllFellowAnnotations` / `executeFetchFellowAnnotationsForBook`, and `clearFellowMarginaliaCooldowns`).',
    'bookshelf-cloud-sync':
      'Bidirectional cloud reconciliation engine and facade re-exporting `bookshelf-outbox` and `bookshelf-shelf-crud`, featuring single-query batched cold-device `public.books` hydration (`fetchCatalogBooksByIds`), single-roundtrip `.upsert(...).select()` initial guest shelf reconciliation (`upsertBookshelfItemsAndReconcile`), non-regressive warm-sync preservation (`mergeCloudBookWithLocal`), shared `reconcileTombstonedBookCollection` shelf/favorite tombstone reconciliation, write-error-gated sync timestamps & `bookshelfSyncController.markSynced`, multi-shelf `book_id` deduplication, and single-commit atomic state updates.',
    'jurisdiction-gate':
      'Pure non-OG `HTTP 451`/`503`/`404` copyright clearance gate (`enforceBookAssetJurisdictionGate` consuming `consumeBookMetadataStatus`, `allowCookieFallback: false`) and global-PD `Vary` resolver (`resolveBookAssetVaryHeader` collapsing `Vary` to `Accept-Encoding` on `Life+100`-cleared classics) shared across `/api/books/content` and `/og/books/[file]`.',
    'asset-renders':
      'Stateless `1200×630` OpenGraph reading card renderer (`renderBookCardAssetResponse` built atop `og-card-renderer.ts` using `resolveBookAssetVaryHeader`) powering `/og/books/[file]` and re-exporting `enforceBookAssetJurisdictionGate` from `jurisdiction-gate.ts` without bundling into `/covers/[file]` or `/api/books/content`.',
    'cover-asset':
      'Standalone server-side R2 JPEG cover response streamer (`fetchR2CoverAssetResponse`, `CONTENT_COVER_CACHE_CONTROL`, and `DEFAULT_R2_COVER_HEADERS` `30d` CDN caching with strict `404`/`502` `no-store` misses) shared across `/covers/[file]` and `/api/books/content?type=cover` without importing `next/og` or `sharp` dependencies.',
    'og-card-renderer':
      'Shared server-side Satori `1200×630` archival OpenGraph card frame builders (`createArchivalCardShell`, `createArchivalCardHeader`, `createArchivalCardFooter`), isolate-cached & in-flight-coalesced PNG pipeline (`renderCachedOgCardPng` backing `/og/books/[file]`, cancelling unread original `ImageResponse.body` streams after cloning bytes), and `307` canonical `?s=` share redirect builder (`createCanonicalShareCardRedirect`).',
    'profile-card-render':
      'Server-side Satori `1200×630` Scholar Sanctuary OpenGraph PNG renderers (`renderNeutralScholarCardResponse` backed by `__bookariumNeutralScholarCardBytes` cache/coalescing, and async `renderPublicScholarCardResponse` backed by a 64-entry `BoundedLruCache` + `clearPublicScholarCardCache()`) separated cleanly from `/api/profiles/card/route.ts`.',
    'book-export-runner':
      'Framework-free client export orchestration utility (`TIER_4`: `executeBookExport`, `resolvePlainTextForExport`, `resolveCoverAssetForExport`, `resolveArchiveBytesForExport`, `buildExportMetadataFromBook`, `createLinkedAbortSignal`, `triggerBlobDownload`) verifying local copyright rules via `evaluateLocalBookCopyright(clientCountry)` ahead of IndexedDB/React Query cache reads, sniffing strict JPEG/PNG magic bytes (`detectRasterImageMimeType`), and converting same-origin R2 plain-text and binary archives into `.txt`, `.html`, and `.epub` downloads without React/store coupling.',
    'book-metadata':
      'Author and title cleaning, placeholder validation (`isPlaceholderTitle`, `isPlaceholderAuthor`, `hasAuthenticAuthors`), pure local copyright evaluation (`evaluateLocalBookCopyright` checking copyright flag & author/translator lifespans and throwing `LegalRestrictionError`), multi-pool book & lifespan resolution (`hasAuthorLifespans`, `normalizeAuthorWithLifespans`, `findBookInPools`, `selectRicherCatalogBook`, `findBestBookInPools`, `deduplicateRichestBooksById`, `resolveBestAuthorListFromPools`), local shelf/offline resolution in `resolveBookMetadata`, `featuredHeroToCatalogBook`, canonical SERP title formatting (`formatReaderDocumentTitle` w/ `— Read Free Online | Bookarium` & `MAX_READER_TITLE_LENGTH = 78` word-boundary truncation), opening snippets (`truncateTextAtWordBoundary`, `resolveBookOpeningSnippet`), and defensive metadata normalization.',
    'bounded-lru':
      'Zero-dependency bounded FIFO-LRU cache (`BoundedLruCache`), bounded Set eviction (`addBoundedSetEntry`), identity-guarded in-flight promise coalescers (`coalesceInFlight`, `coalesceInFlightWithLeader`), and typed `globalThis.__bookariumMetadataCache` accessor (`getSharedBookMetadataCache`) powering all server/client LRU caches and coalesced flights.',
    'sync-primitives':
      'Shared per-user cloud-sync coalescing (`coalesceInFlightByUser` with bounded `MAX_DIRTY_RERUNS`), passive cooldown + mid-flight dirty-rerun controller (`createUserSyncController`), and cross-account-safe + SQLSTATE `22*`/`23*` poison-pill-evicting outbox flush engine (`flushTypedOutbox`) shared across all 7 synced Zustand stores.',
    'content-advisory':
      'Autonomous content advisory evaluation engine scanning Library of Congress subject classifications and bookshelves for mature themes, erotic literature, and sensitive historical context with non-blocking user guidance.',
    'copyright-engine':
      'Multi-jurisdictional copyright engine evaluating public domain status (`getJurisdictionTermYears`) and regional conglomerate membership (`getCountryMembershipContext`, `getPassportRegionGroups`) across US (`<= 1930` & territories), EU/Berne (`Life + 70`), Mexico, Côte d\'Ivoire & Jamaica (`MX`/`CI`/`JM` `Life + 100`), and Colombia, Spain, Equatorial Guinea, Guatemala, Honduras, Saint Vincent & the Grenadines & Samoa (`CO`/`ES`/`GQ`/`GT`/`HN`/`VC`/`WS` `Life + 80`), with joint authorship (Art. 7bis), translator protection (Art. 2(3)), longevity heuristics, and canonical `LegalRestrictionDetails` / `LegalRestrictionError`.',
    'country-resolver':
      'Synchronous and edge geographic country resolution (`resolveClientCountry`, `resolveCountryFromHeaderAndCookieStore`, `resolveVaryCountryHeader`) gating `cf-ipcountry` behind opt-in `TRUST_CLOUDFLARE_HEADERS` when not on Vercel, gating `x-bookarium-country` behind `allowProxyHeader` so stateless `/api/books*` and `/covers/*` routes ignore spoofed headers, and coordinating Edge headers, geo-cookies, timezone mapping, and developer overrides.',
    csp: 'Per-request 128-bit Web Crypto CSP nonce generation (`generateCspNonce`), `(app)` HTML document route gating (`shouldAttachDocumentCspNonce` skipping `/api/*`, `/covers/*`, `/og/*`, `(public)` ISR hubs, prefetches, and RSC payloads), and canonical strict Content-Security-Policy assembly (`buildContentSecurityPolicy` with `\'nonce-...\' \'strict-dynamic\'`, `!isDev && isHttps`-gated `upgrade-insecure-requests`, `worker-src \'self\' blob:`, and zero production `\'unsafe-inline\'`/`\'unsafe-eval\'` in `script-src`; path-scoped `publicIsrCspHeader` configured separately in `next.config.ts` strictly for cookie-free `(public)` ISR hubs).',
    'curated-fallback':
      'Zero-dependency bundled curated classics catalog provider (`searchCuratedCatalogFallback`) serving jurisdictional public-domain search, filtering, sorting, and pagination from `FEATURED_HERO_BOOKS` (`source: "cache"`) whenever Supabase is unconfigured or unseeded without external REST calls.',
    'gutenberg-parser':
      'Root domain facade barrel re-exporting all Gutenberg segmentation, pagination, reflow, and passage extraction subsystems.',
    index:
      'Gutenberg subsystem barrel aggregating types, reflow, pagination, metadata, segmentation, and passage algorithms while keeping HTML/EPUB export modules lazy-loaded and isolated from Web Workers.',
    metadata:
      'Gutenberg plain-text header/footer metadata extraction, author/title/language detection, and ISO code normalization.',
    pagination:
      'Continuous chapter pagination algorithms with UTF-8 curly-quote/guillemet sentence boundary snapping, character-per-page geometry calculations, and reading time estimation.',
    passages:
      'Dynamic book passage and quote extraction engine identifying compelling prose segments with dialogue and character markers using linear-time ReDoS-safe quote and whitespace patterns.',
    reflow:
      'Typography text-reflow heuristics (`reflowGutenbergParagraphs`, `formatGutenbergTypography`, `splitGutenbergItalicSegments`) repairing Project Gutenberg hard line wraps while preserving alternating-indent verse, short stanzas, and scene breaks, normalizing `--` -> `—`, and optionally preserving `_italic_` wrappers for XHTML/EPUB exports.',
    'export-shared':
      'Shared client-side book export pipeline (`buildExportFilename`, `escapeXmlText`, `prepareBookExportDocument`, `renderGutenbergSectionBodyToXhtml`, `isValidExportCoverAsset`, `renderExportChapterHeaderXhtml`, `renderBookTitlePageXhtml`, `renderBookariumColophonXhtml`) converting Gutenberg sections with preserved `_italic_` emphasis, verse blockquotes, ASCII `<pre>` blocks, single-pass `CWE-116`-safe XML escaping (including XML-escaped `coverSrc` and magic-byte-verified JPEG/PNG covers), verbatim Section `1.E.1` headers/license notices, `hasLicenseSection` colophon accuracy gating, and the closing Bookarium attribution colophon.',
    'export-html':
      'Standalone UTF-8 HTML5 book exporter (`buildBookHtmlDocument`) producing self-contained single-file archives with Bookarium `<head>` metadata, a strict `<meta http-equiv="Content-Security-Policy">` sandbox header, website-seeded Day/Sepia/Dark CSS variable inheritance + accessible zero-JS pure-CSS theme switcher pill (`@media print` safe), linked TOC, magic-byte-verified chunked Base64 inline JPEG/PNG covers, intact Project Gutenberg license sections, and `#bookarium-edition`.',
    'export-epub':
      'Lazy-loaded client-side EPUB 3 (+ EPUB 2 `toc.ncx` compatibility) packager (`buildBookEpubArchive`) using `fflate` to assemble uncompressed entry-0 `mimetype`, `META-INF/container.xml`, theme-neutral `OEBPS/styles.css`, Dublin Core `OEBPS/content.opf` (`<dc:rights>` gated on `hasLicenseSection`), `OEBPS/nav.xhtml`, optional `OEBPS/cover.{jpg,png}`, chapter XHTML files, and closing `OEBPS/bookarium-colophon.xhtml`.',
    'epub-reader':
      `Bounded client-side EPUB 2/3 & \`-h.zip\` archive parser (\`unzipBoundedArchive\`, \`extractProseTextFromNodes\`, \`parseRichArchive\`, \`paginateRichChapterBlocks\`, \`buildPaginatedRichChapters\`) enforcing pre-decompression \`fflate\` filter bounds (\`${runtimeSpec.epub.maxCompressedMb} MiB\` compressed / \`${runtimeSpec.epub.maxUnpackedMb} MiB\` unpacked / \`${runtimeSpec.epub.maxEntryCount.toLocaleString('en-US')}\` entries / \`500\`-item \`MAX_ARCHIVE_SPINE_ITEMS\`), stored-entry size checks, traversal/Windows-drive rejection, namespace-scoped \`DOMParser\` sanitization (\`html\`/\`svg\`/\`math\`, strict \`xmlns\`, safe \`fill\`/\`stroke\` colors, stray \`<title>\` drop, \`epub-\` IDs/\`#href\`s) into pure React JSX AST nodes (\`nonProse: true\` on \`<svg>\`/\`<math>\`/\`<img>\`, magic-byte-verified raster \`blob:\` URLs, zero \`image/svg+xml\` blobs, zero \`@font-face\`/external HTTP/JS sinks).`,
    'export-rich-formats':
      'Client-side rich-edition cross-converter (`buildRichHtmlFromArchive`, `buildEpubFromHtmlZipArchive`) converting cached/fetched EPUB 2/3 archives into CSP-hardened (`<meta http-equiv="Content-Security-Policy">`) standalone Day/Sepia/Dark `.html` files (magic-byte-verified chunked Base64 raster images, zero `<script>`) and `-h.zip` archives into valid EPUB 3 `.epub` containers (uncompressed entry-0 `mimetype` `level: 0`) inside the browser.',
    segmentation:
      'Robust chapter and section boundary detection (`parseGutenbergChapters`, `stripDuplicateLeadingChapterHeading`, `formatReaderDisplayContent`) using ReDoS-safe linear-time regexes with Roman numeral, Strategy 1B spelled-word / Stave / Letter divisions, TOC deduplication, and zero-offset-shift display heading deduplication.',
    types:
      'Canonical TypeScript interfaces and configurations for the Project Gutenberg parsing engine and AST nodes.',
    'cover-palette':
      'Client-side offscreen 16x16 `<canvas>` cover color extractor (`extractCoverPaletteFromPixels`, `extractCoverPaletteFromImage`, `getRelativeLuminance`, `hslToHexAtTargetLuminance`, `rgbToHsl`, `hslToRgb`, `hslToHex`) backed by a `200`-entry in-memory `BoundedLruCache` (`getCachedCoverPalette`, `clearCoverPaletteCache`) producing Light-ink (`Y = 0.24/0.28`) and Dark/Sepia-glow (`Y = 0.31/0.25`) tokens with `[0.52, 0.82]` / `[0.46, 0.74]` band-pass saturation compression, `[0.78, 1.0]` inverse vividness scaling, monochrome suppression, and fail-closed error handling shared across `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview` via `useCoverPalette`.',
    'in-book-search':
      'Full-text in-volume search algorithm with canonical typography matching (`--` <-> `—`, curly/straight quotes), diacritic fallback, context snippet generation, and matched coordinate navigation.',
    'offline-storage':
      'IndexedDB (`BookariumOfflineDB` v2) storage abstraction providing cursor-enumerated (`openCursor` w/ mock `getAll()` fallback) offline book content caching (`offline_books` for both `.txt` prose and binary `epub`/`html_zip` `archiveBlob` payloads with `contentFormat`, `translators`, `subjects`, `bookshelves`, and `languages` metadata), single-pass `getAllOfflineBookMetasAndUsage()` exact byte aggregation, `OfflineStorageLimitError` + `maxStorageBytes` device cap enforcement and origin quota/persistence safety (`getStorageQuota().isPersisted`, deduplicated `requestPersistentOfflineStorage()` calling `navigator.storage.persist()`) in `saveOfflineBook`, magic-byte-verified (`isValidRasterImageBlob`) R2-backed canonical `cover_cache` LRU (`MAX_CACHED_COVERS = 300`, `30d` TTL) with validated-blob-only pinning, single-transaction dual-store `[offline_books, cover_cache]` `getOfflineBookCover` lookup with legacy schema fallback (deriving `buildR2CoverUrl` & `buildR2BookFormats` with zero Gutenberg fallback URLs in `getAllOfflineBookMetas`), FIFO-LRU bounded (`MAX_CACHED_COVERS = 300` w/ `URL.revokeObjectURL` eviction) in-memory `coverObjectUrlCache` (`getMemoryCachedCoverUrl`, `getOrCreateMemoryCoverUrl`), concurrency-bounded background warming (`warmCoverCache`) and offline backfill (`fetchAndPatchOfflineCover` rejecting HTML, non-raster blobs, & `> 2 MiB` responses) with `{ cache: "force-cache" }` HTTP cache reuse, multi-tab `onversionchange` safety, local store author resolution and asynchronous IndexedDB author back-fill (`patchOfflineBookAuthors`), storage change notifications (`notifyOfflineStorageChanged`), quota calculation, LRU eviction, and dual-store cleanup (`clearAllOfflineBooks` propagating post-open IDB `transaction.onerror` & DOM errors fail-closed).',
    'safe-storage':
      'Universal SSR-safe storage adapter (`safeLocalStorage`) and linear cookie extractor (`getCookieValue` + `resolveClientCookieSecureAttribute`) for Zustand `persist` middleware and SSR/client stores, eliminating Node LTS experimental warnings and regex/URIError edge cases cleanly.',
    password:
      'Cryptographically secure password generation and multi-factor entropy evaluation engine enforcing canonical `MIN_PASSWORD_LENGTH = 8`.',
    'query-parser':
      'Canonical query parameter extractor and sanitizer for catalog queries (`parseCatalogQuery`), normalizing whitespace, pagination (`limit <= 100` standard up to `MAX_CATALOG_PAGE = 5000`, or `DEFAULT_QUOTE_POOL_LIMIT = 48` (default and ceiling) when `pool=quotes`), pure `#ID` `?search=` promotion into bounded `ids` (`parseBookIdSearchQuery`), `bookshelf` category/reading-list extraction, query/batch/language/MIME/era bounds (`MAX_SEARCH_LENGTH = 120`, `MAX_TOPIC_LENGTH = 120`, `MAX_IDS_BATCH = 100`, `MAX_LANGUAGES = 5`, `MAX_MIME_TYPE_LENGTH = 64`), author lifespans, and edge geo-country fallback cascades.',
    'rate-limiter':
      `Zero-dependency \`globalThis\`-anchored sliding-window rate limiters (\`booksApiRateLimiter\` ${runtimeSpec.rateLimits.booksApi}/min, \`bookContentRateLimiter\` ${runtimeSpec.rateLimits.bookContent}/min, \`bookContentUnverifiedRateLimiter\` ${runtimeSpec.rateLimits.bookContentUnverified}/min, \`bookCardRateLimiter\` ${runtimeSpec.rateLimits.bookCard}/min, \`bookCoverRateLimiter\` ${runtimeSpec.rateLimits.bookCover}/min, \`profileCardRateLimiter\` ${runtimeSpec.rateLimits.profileCard}/min, \`authCallbackRateLimiter\` ${runtimeSpec.rateLimits.authCallback}/min) with MRU key refresh on \`check()\`, throttled (\`>= 10s\`) capacity cleanup + 30s GC, and warm-instance persistence.`,
    'reader-annotator':
      'Scholarly marginalia interval partitioning (`computeAnnotationSpans` with optional `priorityAnnotationId` live adjust precedence), character-index-mapped canonical span matching (`findCanonicalTextSpan`, `findAllCanonicalTextSpans`), canonical Read Aloud sentence matching & slice splitting (`resolveHighlightedSentenceSpan`, `splitSliceWithSpeechRange`), interactive boundary helpers (`resolveInitialSelectionOffsets`, `snapOffsetToWordBoundary`, `stepSelectionBoundaryByWord`, `expandSpanToSentenceBounds`, `expandSpanToParagraphBounds` with whitespace-padded blank-line support and `5,000`-char sentence/word ceiling clamping, `countSpanOccurrencesInText`), reflow page resolution (`resolveReflowedChapterPage`), monotonic Spoiler Shield predicates (`resolveSpoilerShieldBoundary`, `isFellowAnnotationVisibleUnderShield`), overlapping annotation pairing (`pairOverlappingAnnotations`), and shared quote span segmentation (`computeSharedQuoteSegments`).',
    'reading-analytics':
      'Streak calculation, 5-minute immersion thresholds, reading speed metrics, annual reading goal progress, deduplicated completed volume counting (`calculateCompletedBooksCount`), and public scholar habit telemetry resolution (`resolvePublicReadingHabits`).',
    'auth-recovery':
      'Supabase JWT `amr` claim verification (`isRecoverySessionAmrVerified`, `isDeletionSessionAmrVerified`) and single-use consumed recovery tracking (`readConsumedRecoverySentAt`, `markRecoveryConsumed`, `clearConsumedRecoveryMarker` supporting `null` full device wipes) enforcing `3600s`/`1800s` TTLs and blocking URL/session replay of `?recovery=true`.',
    'redirect-sanitizer':
      'Open-redirect prevention, canonical authentication & share origin resolvers (`resolveCanonicalAuthOrigin` rejecting loopback origins on Vercel/configured production, `resolveCanonicalShareOrigin` normalizing ephemeral preview hosts to `SITE_CONFIG.SITE_URL`), recovery & deletion callback query inspection/stripping (`isRecoveryRedirectPath`, `isConfirmDeletionRedirectPath`, `stripRecoveryFromRedirectPath`), and origin-validated book share URL builders (`sanitizeRedirectPath`, `buildAuthRedirectUrl`, `buildBookShareUrl`).',
    'smart-search':
      'Unified search utility providing pure `#ID` lookup parsing (`parseBookIdSearchQuery`, `resolvePureBookIdSet`, `MAX_ID_SEARCH_BATCH = 100`) and order-independent fuzzy multi-token filtering (`filterBooksSmart`, `matchesSmartSearch`) across titles, authors, subjects, bookshelves, and languages with NFD diacritic and punctuation normalization.',
    'speech-utils':
      'Web Speech API voice selection heuristics identifying natural/neural/cloud synthesis voices, BCP-47 locale normalization, book-language voice compatibility filtering, quality score sorting (`getVoiceQualityScore`, `sortVoicesByQuality`, `resolveBestVoice`), raw-offset sentence-span segmentation (`segmentTextIntoSentenceSpans`), and strict-priority bookmark/scroll Read Aloud start resolution (`resolveSpeechStartSentenceIndex`).',
    'catalog-mappers':
      'Pure client+server Supabase catalog projections (`CATALOG_METADATA_COLUMNS`, `QUOTE_POOL_COLUMNS`), R2 MIME filter predicates (`isSupportedR2MimeTypeFilter`, `matchesBookMimeTypeFilter`), SQLSTATE `57014` timeout checks, sentinel quote filtering, `DatabaseBook -> CatalogBook` mappers, rotating 12h Quote Pool ID windowing, and deterministic JS `(download_count DESC, id ASC)` sorting without server singleton or static quote bundle drag.',
    'book-hydrator':
      'Client & server primary-key (`fetchCatalogBooksByIds`, 100 IDs/chunk with shared server metadata warming) and Edge-CDN-first (`fetchCatalogBooksByIdsEdgeFirst` with 10m/500-entry LRU, local store fast-path, `/api/books?ids=...&include_restricted_metadata=true`, and `FEATURED_HERO_BOOKS` fallback) batch book metadata hydrators.',
    'supabase-query-builder':
      'PostgREST catalog query builder (`buildCatalogSearchQuery` enforcing `copyright=false`, `{ count: "planned" | "estimated" }`, `bookshelves` GIN `.overlaps()` pushdown, expanded topic `websearch` OR tokens separated from standalone search tokens, indexed `max_author_death_year` cutoffs via `getJurisdictionTermYears`, and single-column sorting) and jurisdictional runtime batch filter (`filterCatalogBatch`).',
    'supabase-provider':
      'Dedicated Supabase PostgreSQL catalog facade (`SupabaseCatalogProvider` & `supabaseCatalogProvider`) delegating mappers/hydrators/queries cleanly (supporting multi-term `expandTopicTokens` + `bookshelf` query filtering) while managing cached healthchecks (60s TTL), `globalThis`-anchored 5m/64-entry catalog (`__bookariumCatalogQueryCache`) & error-safe translation (`__bookariumTranslationCache`) LRU caches, per-key `inFlight` Promise coalescing, exact `limit + 1` dynamic backfill (`MAX_BACKFILL_ITERATIONS = 5`), `MAX_CATALOG_OFFSET = 160_000` short-circuiting, and Primary-Key-scoped 48-volume Quote Pool orchestration (`fetchQuoteEnrichedPool`).',
    client:
      'Browser-side Supabase client initialization, shared credential/session cookie predicates (`isSupabaseConfigured`, `SUPABASE_AUTH_COOKIE_PATTERN`), `sanitizeSupabaseUrl`, Edge/SSR-safe header cleanup (`sanitizeForwardedUserAgent`: CR/LF stripping and 512-char clamping), and local session persistence.',
    middleware:
      'Next.js edge middleware helper managing Supabase auth tokens and cookie refresh cycles via `SUPABASE_AUTH_COOKIE_PATTERN`, forwarding `sanitizeForwardedUserAgent(request.headers.get("user-agent"))` from `./client` to avoid Vercel egress `"Browser session"` attribution, stamping short-lived `bookarium-client-ip-sync` when rotated auth cookies are issued, and short-circuiting anonymous requests without `sb-*` cookies.',
    server:
      'Server-side Supabase client initialization (`createClient(options?)`) using Next.js cookies for authenticated App Router route handlers, protocol-aware HTTPS resolution via `resolveForwardedProtoIsHttps`, and sanitized `userAgent` forwarding.',
    'sync-utils':
      'Unified bidirectional cloud sync and pre-sign-out flush coordinator (`syncAllStoresWithCloud`, `flushAllPendingWritesBeforeSignOut` via `Promise.allSettled`, and re-exported `coalesceInFlightByUser`) returning active per-user Promises (`p1 === p2`), forwarding opt-in `PASSIVE_SYNC_COOLDOWN_MS`, gating post-settlement `fetchAllFellowAnnotations` on `hasReadableSymposiums`, and enforcing pre-sync active JWT verification (`hasSupabaseAuthCookie`, `shouldVerifyCloudSession`, `verifyActiveCloudSession`).',
    'book-sorting':
      'Deterministic multi-attribute book sorting algorithms (`sortBooks` w/ Date Added tie-breaking on `0%` unread progress, `resolveBookSortKey`, `decomposeBookSortKey`), balanced/sequential shelf row partitioning (`chunkBooksIntoShelfRows`), unified Bookshelf sort options (`BOOKSHELF_BASE_SORT_OPTIONS`, `BOOKSHELF_SORT_OPTIONS` incl. `Popularity`), virtual shelf IDs (`FAVORITES_SHELF_ID`, `DOWNLOADED_SHELF_ID`), downloaded shelf merging (`mergeDownloadedShelfBooks`), and view-state resolution (`resolveBookshelfViewState`, `filterCustomShelfBooks`) for title, author, year, downloads, reading progress, and recency.',
    'book-tags':
      'Semantic book tag normalizer mapping verbose Library of Congress subjects and Gutenberg bookshelves to canonical zero-truncation badges (<= 14 chars) with responsive mobile/desktop allocation and administrative prefix sanitization.',
    'scroll-utils':
      'Reduced-motion-aware smart smooth-scrolling engine (`smartScrollToContent`), grab/wheel horizontal scrolling (`attachHorizontalDragAndWheelScroll`), window drag listener helper (`attachWindowDragListeners`), backward-compatible named facade re-exports for `tab-scrubber.ts` (`prefersReducedMotion`, `resolveAccessibleScrollBehavior`), and zero-drift scroll preservation (`runPreservingScrollPosition`).',
    'tab-scrubber':
      'Zero-dependency reduced-motion scroll helpers (`prefersReducedMotion`, `resolveAccessibleScrollBehavior`) and touch-swipe/pointer-drag tab scrubbing engine (`resolveScrubbedTabId`, `getAccordionTabLabelClass`, `getAccordionTabFlexClass`, `createTabScrubberHandlers`) with distance-graded responsive pill compression and directional phone thumb hysteresis.',
    utils:
      'Core presentation utilities: Tailwind CSS class merging (clsx + twMerge), author formatting, format badges, magic-byte raster sniffing (`detectRasterImageMimeType`, `isValidRasterImageBlob`), canonical same-origin R2 helpers (`GUTENBERG_COVER_HOSTS`, `buildR2CoverUrl` -> `/covers/<id>.jpg`, `buildR2TextUrl`, `buildR2BookFormats`, `resolveBookCoverUrl` blocking `http:`, `//`, control chars, and non-raster `data:` URIs), and strict HTTPS/blob/same-origin content & `/covers/<id>.jpg` format URL sanitization (`sanitizeBookFormatUrl` with `allowInternalContentPath` / `extractBookFormats`).',
    'metadata-cache':
      '2-tier external-API-free `globalThis`-anchored in-memory LRU author lifespan (`__bookariumMetadataCache` via `getSharedBookMetadataCache`, `MAX_METADATA_CACHE_ENTRIES = MAX_SHARED_BOOK_METADATA_ENTRIES` = `1,000` from `bounded-lru.ts`, `resolveBookMetadata`, `getBookMetadataCache`, `setBookMetadataCache`, `clearBookMetadataCache`, 24h TTL) & confirmed-missing ID cache (`bookNotFoundLruCache`, `resolveBookMetadataStatus`, `consumeBookMetadataStatus` separating `404` `not_found` from fail-closed `503` `unavailable`) resolving contributor birth/death years via Supabase `public.books` and bundled `FEATURED_HERO_BOOKS`, paired with `BoundedLruCache` 20-book plain-text cache (`__bookariumContentLruCache`, `getCachedBookContent`, `setCachedBookContent`, `clearBookContentCache`, 24h TTL, <= 1.8M chars) shielding private Cloudflare R2 (`r2`) reads across dynamic `Vary` (`resolveVaryCountryHeader`) edge misses.',
    'server-rsc-nav':
      'Server-only Next.js App Router RSC navigation and prefetch header detector (`isClientSideNavigation`) isolated from client bundles.',
    'profile-layout-utils':
      'Server-only Public Scholar metadata & card payload resolvers (`fetchPublicScholarProfileSummary`, `fetchPublicScholarCardPayload` delegating SQL `ILIKE` / RPC handle queries with optional `timeoutMs` aborts to `public-profile-queries.ts` and failing closed as `unavailable` on dependency query errors), `globalThis`-anchored (`__bookariumServerProfileCache`) 5-minute / 500-entry `BoundedLruCache` (`hasCachedScholarProfile`, `setServerProfileCache`, `clearServerProfileCache`), and anti-enumeration `private_or_missing` collapsing for `/u/[username]` and `/api/profiles/card`.',
    'public-profile-queries':
      'Strictly isomorphic (browser + Node/Edge, zero `next/cache` or server-LRU imports) Supabase public scholar query helpers (`VALID_HANDLE_REGEX`, `MAX_PUBLIC_PINNED_BOOKPLATES`, `PUBLIC_PROFILE_SUMMARY_COLUMNS`, `PUBLIC_PROFILE_FULL_COLUMNS`, `normalizeScholarHandle`, `isValidScholarHandle`, `resolveShelfVisibilityFlags`, `isPublicShelfEligible`, `fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`) with optional `timeoutMs` `.abortSignal()` support across profile & reading-habit queries powering both client `usePublicScholarProfile` and server `profile-layout-utils`.',
    'reader-layout-utils':
      'Strict bounded ID parsing (`parseStrictReaderBookId`), layered request-scoped `React.cache` resolvers (`resolveReaderRequestBook`, `resolveReaderLayoutContext` returning per-request `isConfirmedMissing` flags), unified `bookarium-reader-book-v3` 24h `unstable_cache` bundle (`fetchBookData` + `checkBookCoverAvailable` + raw translations filtered synchronously per `requestCountry`; throws `NotFoundMetadataSentinel` on `!data` so nonexistent IDs never write to Data Cache, skip R2 `HEAD` / translations, and fall back to bundled `FEATURED_HERO_BOOKS`), `globalThis`-anchored `24h` TTL metadata & taxonomy lookup map LRUs (`SERVER_METADATA_TTL_MS`, `__bookariumServerMetadataCache`, `__bookariumServerMetadataExpiresAt`, `__bookariumReaderAuthorTaxonomyCache`, `__bookariumReaderCollectionTaxonomyCache`, `clearReaderTaxonomyLookupCache`) and `5m` TTL confirmed-missing ID LRU (`CONFIRMED_NOT_FOUND_TTL_MS`, `__bookariumConfirmedNotFoundIds` / `isConfirmedMissingBook`), re-exported `isClientSideNavigation`, linear BCP-47 `buildHreflangAlternates`, verified `resolveVerifiedBookCollections`, and SEO payload builder (`buildReaderSeoMetadataPayload` generating `"free online"`-aligned `ogDescription`, `openingHook`, `openGraphLocale`, `primaryGenreHub`, `primaryAuthorHub` -> `Person.url`, `isUsRestricted`, and verified `/covers/<id>.jpg` / static `/og/site.png` defaults) for `/read/[id]` SSR metadata and Schema.org JSON-LD.',
    'seo-hubs':
      'Pure domain registry (`TIER_3`) defining `MAX_HUB_PAGE = 2`, `32` genre discovery hubs (`GENRE_HUBS` + tailored `GENRE_EDITORIAL_INTROS`), `20` literary language hubs (`LANGUAGE_HUBS` + tailored `LANGUAGE_EDITORIAL_INTROS`), `6` chronological `ERA_HUBS` (`getEraHubBySlug`), flagship `POPULAR_HUB`, verified author slug/name normalizers (`formatAuthorDisplayName`, `normalizeAuthorSlug`, `buildAuthorSearchQuery`, `resolveVerifiedAuthorHub`, `pickVerifiedAuthorsForBooks`), footer collection slugs (`FOOTER_COLLECTION_SLUGS`), `getGenreHubBySlug`, `getLanguageHubByCode`, `resolvePrimaryGenreHubForBook`, `resolveOpenGraphLocale`, and `buildDiscoveryHubStructuredData` (`CollectionPage` + `ItemList` + optional `parentBreadcrumb` `BreadcrumbList` JSON-LD).',
    'seo-hub-data':
      'Server-only SSR/ISR data gateway (`TIER_3`, enforcing `server-only` boundary parity) with per-request `React.cache()` memoization (`resolveSsrRequestCountry`, `fetchCatalogTaxonomiesByKind`, `resolveCollectionTaxonomyBySlug`, `resolveAuthorTaxonomyBySlug`), 24h `createOptionalDataCache`-backed (strictly keyed on `jurisdictionRule` via `JURISDICTION_REPRESENTATIVE_COUNTRY`) homepage catalog cards (`fetchSsrHomeCatalogData` w/ `curated-fallback.ts` degradation), pre-aggregated `public.catalog_taxonomies` queries, canonical `\'US\'` 24h Edge-cached `(public)` ISR hub listings (`fetchGenreHubBooks`, `fetchCollectionHubBooks`, `fetchAuthorHubBooks`, `fetchEraHubBooks`, `fetchPopularBooks`, `fetchLanguageHubBooks`), and indexable related reader recommendations (`fetchRelatedBooksForReader`) obeying 78k-row `public.books` index invariants.',
    'reader-bookmark-geometry':
      'DOM text-node walker (`collectContentTextSegments`), source-to-DOM character alignment (`buildSourceToDomOffsetMap`), character range measurement (`measureCharRect`), ratio-weighted passage matching (`findBestTextMatch`), binary-searched row text/span resolution (`extractRowTextFromElement`, `resolveTextRowSpanInElement`), visible scroll-viewport source offset resolution (`resolveFirstVisibleSourceOffset`), and row-snapped highlight crop endpoint geometry (`resolveTextOffsetFromClientPoint`, `stepDomOffsetByRow`, `measureSelectionEndpointRects`).',
    'annotation-cloud-sync':
      'Personal `user_annotations` cloud synchronization and outbox flush engine (`executeFlushAnnotationOutbox`, `executeAnnotationCloudSync` deferring `lastAnnotationSyncAt` on unhandled upload errors, `executeDeleteCloudAnnotation`, `generateValidAnnotationUuid`, `ANNOTATION_OUTBOX_DISPATCHERS` projecting explicit allowlisted `user_annotations` columns in `UPSERT_ANNOTATION`, `toAnnotationDbRow`, `syncAnnotationMutation`, `invalidateAnnotationSyncCooldown`), re-exporting all fellow marginalia helpers from `fellow-marginalia-sync` with zero static cycles.',
    'fellowship-cloud-sync':
      'Fellowship synchronization, symposium progress debounce/flush engine (`executeFetchFellowshipData`, `executeSyncSymposiumProgress`, `executeFlushPendingSymposiumProgress` session-verified flushing of debounced + persisted updates, `buildSymposiumProgressPatch`, `SYMPOSIUM_PROGRESS_DEBOUNCE_MS`, `isSafePostgrestFilterId`), handle validation (`isPlaceholderUsername`, `hasReadableSymposiums`, `formatFellowScholarLabel` preserving neutral `Fellow Scholar` fallback for non-public pending rows, `healProfileIdentity`), and batched `public.profiles` hydration (`resolveProfileIsPublic`, `fetchScholarProfilesMap`, `hydrateReaderCircleRow`, `hydrateSymposiumSessionRow` projecting `is_public` flags for `ScholarIdentityLink`).',
    'reader-cloud-sync':
      'Complete Supabase `reading_progress` synchronization, debounce scheduler, and write-only pre-sign-out flush engine (`executeSyncReadingPositionToCloud`, `executeRestoreReadingPositionFromCloud`, `executeReaderCloudSync` with `.is("bookmark_text", null)` ghost-row scoping, `executeFlushPendingPositions`, `executeClearCloudReadingPosition`, `executeClearAllCloudVolumes` with offline/error `clearedBookIds` tombstones), cycle-free local pool resolution (`registerLocalBookPoolResolver`, `resolveLocalCachedBook`), stored-resume vs. session-engagement thresholds, finite coordinate decoding (`toFiniteNumber`), position metadata extraction, and `normalizeAuthorWithLifespans` contributor verification.',
    'preferences-sync':
      `Unified ${runtimeSpec.stores.preferencesKeyCount}-key scholar preferences snapshot coordinator (\`ScholarPreferencesSnapshot\`, \`FACTORY_PREFERENCES\`, \`getFactoryPreferences\` with device-adaptive \`15px\`/\`17px\`/\`18px\` font size), two-tier custom default preset & factory reset actions (\`saveCurrentAsCustomDefaults\`, \`revertToCustomDefaults\`, \`resetAllPreferencesToFactoryDefaults\`, \`resetReaderAppearanceToDefaults\`), and debounced Last-Write-Wins Supabase \`public.profiles.preferences\` JSONB synchronization (\`schedulePreferencesCloudSync\`, \`flushPendingPreferencesCloudSync\`, \`cancelPendingPreferencesCloudSync\`, \`reconcileCloudPreferencesWithLocal\` reconciling cloud \`customDefaults\` & non-theme settings while self-healing theme drift).`,
    'reading-card-export':
      'Client-side HTML5 2D `<canvas>` reading card generator (`renderReadingCardToCanvas` defaulting card footer host to `SITE_CONFIG.SITE_HOST`), book-bound FNV-1a signed strict unpadded Base64URL share token codec (`encodeReadingCardShareToken`, `decodeReadingCardShareToken` enforcing whitespace checks, `1.1` schema bounds, and `progress % 5 === 0` quantization, `buildReadingCardShareUrl`, `computeShareTokenSignature`), reading share copy helper (`buildReadingShareText`), and backwards-compatible re-exports from `share-card-primitives.ts`.',
    'share-card-primitives':
      'Shared 1200x630 HTML5 canvas bookplate primitives (`CARD_DIMENSIONS`, `CARD_PALETTES`, `drawCardArchivalFrame`, `drawCardFooterBar`, `wrapCanvasText`, `exportCardBlob`), 8-platform social Web Intent builder (`buildSocialShareUrls`), strict canonical unpadded Base64URL envelope validation (`fromBase64Url` rejecting `length % 4 === 1` & non-zero trailing pad bits), and handle/book-salted FNV-1a signature primitives (`computeSaltedShareSignature`) powering both Reading Cards and Scholar Profile Cards.',
    'profile-card-export':
      'Client-side HTML5 2D `<canvas>` Scholar Sanctuary card renderer (`renderProfileCardToCanvas` with monogram crest seal, bio + `#24` volume attribution, privacy-gated stats pills via `buildProfileCardStatPills`, and canonical `SITE_CONFIG.SITE_HOST` footer), literary copy formatter (`buildProfileShareText`), and strict whitespace-checked handle-salted visual-only `?s=` token codec (`encodeProfileCardShareToken`, `decodeProfileCardShareToken`, `buildProfileCardShareUrl`).',
    'notebook-sorting':
      'Pure sorting (`\'recent\'` Date Annotated descending default in `By Book` view), text + exact `#ID` (`resolvePureBookIdSet`) filtering (`filterNotebookAnnotations`), volume grouping (`groupAnnotationsByVolume`), chronological/grouped sort engines (`sortNotebookAnnotationsChronologically`, `sortNotebookVolumeGroups`), and sort-key decomposition (`decomposeVolumeSort`, `resolveVolumeSort`, `decomposeChronoSort`, `resolveChronoSort`) for the Commonplace Literary Notebook (`NotebookView`).',
    'r2-client':
      'Zero-dependency server-only Cloudflare R2 S3-compatible AWS Signature V4 (`AWS4-HMAC-SHA256`), bounded `node:zlib` `gunzip`, and binary archive streaming client (`MAX_R2_BOOK_BYTES`, `MAX_R2_ARCHIVE_BYTES`, `MAX_R2_COVER_BYTES`) unifying signed `GET`/`HEAD` requests (`isAllowedR2EndpointUrl`, `executeSignedR2Request`, `signR2HeadRequest`, `headR2CoverExists`, `headR2AvailableArchiveFormat`, `fetchR2BookArchiveStream`) with `redirect: "manual"`, `cancelUnreadBody` socket cleanup, `clearHeaderTimeout`/`detachExternalSignal` streaming abort + `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS` per-chunk idle timeouts, JPEG (`FF D8 FF`) & archive `PK\\x03\\x04` magic-byte checks, and HTML outage guards for `covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, and `books/<id>.html.zip`.',
    'server-data-cache':
      'Cross-isolate Next.js App Router `unstable_cache` wrapper (`createOptionalDataCache`) falling back transparently outside Next.js `incrementalCache` runtimes (e.g., Vitest) while propagating genuine DB/R2 errors so transient outages are never cached cleanly.',
    'session-device-parser':
      'Zero-regex CWE-1333-safe user-agent device/OS/browser classifier (`parseSessionDevice` recognizing `edga/`, `vivaldi/`, and `duckduckgo/` alongside Safari/Chrome/Edge/Firefox/Opera/Samsung Internet), dual-layer masked IP formatter (`formatSessionIpAddress`: IPv4 `.x`, IPv6 `/48 ::x`, localhost labels), and timestamp formatter (`formatSessionTimestamp`) for Account Security active session inspection.',
  };

  for (const u of utilities) {
    const desc = utilityDescriptions[u.name] || 'Domain utility module.';
    const exportsSummary =
      u.exports.length > 0
        ? u.exports.slice(0, 5).map((e) => `\`${e}\``).join(', ') +
          (u.exports.length > 5 ? ` _(+${u.exports.length - 5} more)_` : '')
        : '_Internal Module Primitives_';
    lines.push(
      `| **\`${u.name}\`** | ${u.subsystem} | [\`${u.file}\`](${u.file}) | ${exportsSummary} | ${desc} |`
    );
  }

  const workflowResponsibilityMap = {
    'catalog-sync.yml':
      `Unified weekly Sunday CI cron workflow (\`concurrency: gutenberg-catalog-sync\`, top-level \`permissions: contents: read\` + secret-free \`refs/heads/master\`-gated \`publish-cache\` job \`contents: write\`, \`workflow_dispatch\` inputs \`limit\`, \`update_existing\`, \`dry_run\`, Step-1 \`rsync_host\`, \`skip_r2\`, \`r2_limit\`, \`sync_txt\`, \`sync_epub\`, \`sync_html\`, \`auto_fallback_rich_format\`) restoring \`gutenberg-catalog-cache.json.gz\` + \`.sha256\` sidecar from the permanent \`catalog-cache\` GitHub Release via explicit \`GH_REPO\`/\`--repo\` binding, acquiring \`rdf-files.tar.bz2\` (extracting \`download_count\`, RDF \`<pgterms:file>\` \`pg_formats\`, & \`<dcterms:rights>\` copyright flags inside bounded \`6 GiB\`/\`2 MiB\` streaming limits) and \`pg_catalog.csv.gz\` strictly via \`rsync\` (\`::gutenberg-epub/feeds/\` across \`ftp.ibiblio.org\` ↔ \`aleph.gutenberg.org\` via \`scripts/lib/gutenberg-rsync.js\` with \`auto\` \`--list-only\` freshness probing, live \`--progress\` telemetry, and \`< 64 KB/s\` sustained throttle failover after \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\` warmup — zero HTTPS feed requests) into \`public.books\` via 100% in-RAM \`.sha256\`-verified diffing (\`filterChangedOrNewBooks\`, \`reconcileBatchWithoutRdfRights\` & \`reconcileWithdrawnCatalogBooks\` preserving \`quotes\` & copyright flags, appending \`## 📚 Gutenberg Catalog Sync Integrity Summary\` with Catalog Format Breakdown), executing fault-isolated (\`continue-on-error: true\`) bounded R2 delta sync (\`scripts/sync-r2-assets.js --source=rsync --rsync-host=auto --max-minutes=25 --purge-tags-file=r2-purge-tags.txt --format-report-out=r2-format-report.json\` with \`--rsync-host=auto\` \`--list-only\` freshness ranking, \`pg_formats\`-gated \`.txt\` planning, Pass 3 \`RICH_FALLBACK_BATCH_SIZE = ${runtimeSpec.cli.r2RichFallbackBatchSize}\` sub-batching with \`--progress\` heartbeats & per-book stdout logs, and \`Readable Catalog\` / \`Catalog Metadata Cache\` telemetry, skipping \`exit 0\` only when all 4 \`R2_*\` secrets are unset), reconciling \`r2-format-report.json\` via \`--reconcile-formats --require-checksum\` guarded by \`STEP_RECONCILE_OUTCOME\` + \`refs/heads/master\` ahead of secret-free \`publish-cache\` (\`--clobber\`), running \`ingest-translations.js\` (appending \`## 🌐 Relational Translations Sync — Run Report\`) and R2-only \`sync-featured-quotes.js --source=r2 --diff-file=quote-diff.json\` (skipping cleanly when all 4 \`R2_*\` secrets are unset), invalidating Vercel Edge \`catalog,quotes,translations\` + any conditional R2 tags via \`if: always() && !cancelled()\`, and verifying downstream step outcomes.`,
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
      'Least-privilege two-job GitHub Release publisher (`timeout-minutes: 25`, triggered on `v*` tags or manual `workflow_dispatch`): read-only `verify` (`fetch-depth: 0`, `persist-credentials: false`, tag/`package.json` parity validation, `npm ci --ignore-scripts`, `npm run verify`, `SHA256` changelog artifact) followed by zero-checkout `publish` (`contents: write`, `always() && !cancelled() && needs.verify.result == \'success\'`, `sha256sum -c` artifact verification, and `softprops/action-gh-release`).',
  };

  const dynamicWorkflowRows = [];
  const workflowCount = discoveredWorkflowCount;
  if (workflowCount > 0) {
    const wfOrder = [
      'catalog-sync.yml',
      'catalog-tag-sync.yml',
      'r2-sync.yml',
      'r2-content-scan.yml',
      'translations-sync.yml',
      'quotes-sync.yml',
      'cache-purge.yml',
      'ci.yml',
      'codeql.yml',
      'dependency-review.yml',
      'release.yml',
    ];
    const sortedWorkflows = [...workflowCatalog.workflows].sort((a, b) => {
      const ia = wfOrder.indexOf(a.filename);
      const ib = wfOrder.indexOf(b.filename);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return compareCodepoint(a.filename, b.filename);
    });

    for (const wf of sortedWorkflows) {
      const wfFile = wf.filename;
      const parsedBranches = [...new Set([...wf.pushBranches, ...wf.pullRequestBranches])];
      const formattedBranchList =
        parsedBranches.length > 0 ? parsedBranches.map((b) => `\`${b}\``).join(', ') : '`main`, `master`, `dev`';
      let triggerDesc = '`push` / `pull_request` (`master`)';
      if (wfFile === 'codeql.yml') {
        triggerDesc = `\`push\` / \`pull_request\` + \`cron: ${wf.cron ? wf.cron : '30 1 * * 1'}\` (Mondays)`;
      } else if (wfFile === 'ci.yml') {
        triggerDesc = `\`push\` / \`pull_request\` (${formattedBranchList})`;
      } else if (wfFile === 'dependency-review.yml') {
        const prBranches = wf.pullRequestBranches.length > 0 ? wf.pullRequestBranches.map((b) => `\`${b}\``).join(', ') : formattedBranchList;
        triggerDesc = `\`pull_request\` (${prBranches})`;
      } else if (wf.cron) {
        const isWeeklySundayCron = /^\S+\s+\S+\s+\*\s+\*\s+(?:0|7|SUN)$/i.test(wf.cron);
        triggerDesc = isWeeklySundayCron
          ? `\`cron: ${wf.cron}\` (Sundays) / On-Demand`
          : `\`cron: ${wf.cron}\` / On-Demand`;
      } else if (wfFile === 'release.yml') {
        triggerDesc = '`push` (`tags: v*`) / On-Demand (`workflow_dispatch`)';
      } else if (wfFile === 'cache-purge.yml') {
        triggerDesc = 'On-Demand (`workflow_dispatch`) • Standalone Manual Cache Purge';
      } else if (wfFile === 'r2-content-scan.yml') {
        triggerDesc = 'On-Demand (`workflow_dispatch`) • Zero `npm ci` R2 Content Integrity Audit';
      } else if (wfFile === 'catalog-tag-sync.yml') {
        const tagBranches = wf.pushBranches.length > 0 ? wf.pushBranches.map((b) => `\`${b}\``).join(', ') : '`master`';
        triggerDesc = `\`push\` (${tagBranches}) / On-Demand (\`workflow_dispatch\`)`;
      } else if (wf.hasWorkflowDispatch) {
        triggerDesc = 'On-Demand (`workflow_dispatch`) • Chained in `catalog-sync.yml`';
      }
      const resp =
        workflowResponsibilityMap[wfFile] ||
        'Automated GitHub Actions CI/CD workflow.';
      dynamicWorkflowRows.push(
        `| **\`${wfFile}\`** | GitHub Actions Workflow | [\`.github/workflows/${wfFile}\`](.github/workflows/${wfFile}) | ${triggerDesc} | ${resp} |`
      );
    }
  }

  switchBucket('pipelinesAndDb');
  lines.push(
    '## 🔄 Background Data Pipelines & Automation Engines',
    '',
    'Automated ingestion pipelines, periodic synchronization jobs, and GitHub Actions CI/CD workflows (outside `src/`):',
    '',
    '### 1. GitHub Actions & Database Ingestion Topology',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph Triggers ["GitHub Actions Triggers & Concurrency Locks"]',
    '        CatTrigger["🕒 catalog-sync.yml (Unified Sunday Pipeline)\\n• cron: 17 2 * * 0 (Sundays 02:17 UTC) / workflow_dispatch\\n• top: contents: read / refs/heads/master publish-cache: contents: write"]',
    '        R2Trigger["🎛️ r2-sync.yml (Manual Backfill)\\n• On-Demand (workflow_dispatch • 90m Budget)\\n• concurrency: r2-asset-sync"]',
    '        R2ScanTrigger["🔍 r2-content-scan.yml (Manual Audit)\\n• On-Demand (workflow_dispatch • Zero npm ci)\\n• concurrency: r2-content-scan"]',
    '        TransTrigger["🎛️ translations-sync.yml (Manual Override)\\n• On-Demand (workflow_dispatch)\\n• concurrency: gutenberg-translations-sync"]',
    '        QuotesTrigger["🎛️ quotes-sync.yml (Manual Override)\\n• On-Demand (workflow_dispatch)\\n• concurrency: featured-quotes-sync"]',
    '        PurgeTrigger["🧹 cache-purge.yml (Manual Cache Purge)\\n• On-Demand (workflow_dispatch • Unchecked Defaults)\\n• concurrency: cache-purge"]',
    '        TagTrigger["🔖 catalog-tag-sync.yml (Snapshot Tag Refresher)\\n• push: master / workflow_dispatch • job sync_tag: contents: write\\n• Advances refs/tags/catalog-cache in place"]',
    '        CITrigger["✅ ci.yml, codeql.yml, dependency-review.yml & release.yml\\n• SHA-Pinned Actions • CodeQL (cron: 30 1 * * 1) & Dependency Review\\n• Node 24 + Read-Only verify / Zero-Checkout publish"]',
    '    end',
    '',
    '    subgraph UpstreamFeeds ["External Public Domain Feeds, Object Storage & Snapshot Cache"]',
    '        ReleaseCache[("📦 GitHub Release Tag: catalog-cache\\ngutenberg-catalog-cache.json.gz + .sha256 (~4.5 MB)\\nPermanent Verified Snapshot (--clobber)")]',
    `        R2Bucket[("☁️ Cloudflare R2 Private Bucket\\nbooks/{id}.txt.gz • .epub • .html.zip • covers/{id}.jpg\\n_meta/r2-sync-state.json.gz (${runtimeSpec.cli.r2MissingRecheckDays}d TTL)")]`,
    '        FeedCSV["📦 Project Gutenberg Official rsync Feeds\\nrdf-files.tar.bz2 (121MB) + pg_catalog.csv.gz (5.3MB)"]',
    '        FeedWikidata["🌐 Wikidata SPARQL + Offline Cache\\nP2034 Gutenberg ID & P407 Language"]',
    `        FeedMirrors["🏛️ Official PG rsync Hosts (CLI Only)\\n${runtimeSpec.cli.r2RsyncPrimaryHost} / ${runtimeSpec.cli.r2RsyncSecondaryHost}::gutenberg-epub/gutenberg"]`,
    '    end',
    '',
    '    subgraph NodePipelines ["Sequential Node.js CLI Engines (scripts/ • SUPABASE_SERVICE_ROLE_KEY & R2_*)"]',
    '        ScriptCatalog["⚙️ Step 1: scripts/sync-gutenberg-catalog.js\\n• Verifies .sha256 Sidecar & Bounded rsync Feeds (6 GiB / 2 MiB RDF Caps)\\n• --list-only Freshness Probe, --progress Ticker & < 64 KB/s Failover\\n• Extracts dcterms:rights + pg_formats, Syncs catalog_taxonomies -> quote-diff.json"]',
    `        ScriptR2["⚙️ Step 2: scripts/sync-r2-assets.js (Fault-Isolated)\\n• Pre-Read stat.size & Pass --max-size= (32 MiB txt / 25 MiB rich) + Read-Fail State\\n• Operand-Guarded gutenberg-rsync.js (--, wsl) + Concurrency ${runtimeSpec.r2.defaultPutConcurrency}\\n• Pass 3 .epub/.html.zip Fallback (unrecoverableTexts + pg_formats)\\n• Emits r2-purge-tags.txt & r2-format-report.json"]`,
    '        ScriptR2Scan["🔍 scripts/scan-r2-content.js (Manual Audit)\\n• Zero-Dep r2-sigv4.js + cli-progress.js\\n• Parallel .txt.gz Gunzip + Live Heartbeats & Alerts\\n• --dry-run Inventory & Escaped Step Summary"]',
    `        ScriptTrans["⚙️ Step 3: scripts/ingest-translations.js (Fault-Isolated)\\n• ${Math.round(runtimeSpec.cli.wikidataSparqlTimeoutMs / 1000)}s Wikidata Socket Timeout + Snapshot Fallback\\n• Fail-Closed FK Checks (throwOnError !== false) + Bisected Upserts"]`,
    `        ScriptQuotes["⚙️ Step 4: scripts/sync-featured-quotes.js (Fault-Isolated)\\n• Consumes quote-diff.json & Reads Private R2 .txt.gz Only (0s External Delay)\\n• Non-Sentinel r2-miss Skipping on Uncached Volumes\\n• Option-A 1-for-1 Out-of-Window Prune (max ${runtimeSpec.cli.quoteMaxPrunePerRun.toLocaleString('en-US')}/run)"]`,
    '        ScriptPurge["🧹 Step 5: scripts/purge-vercel-cache.js (if: always)\\n• Invalidates catalog, quotes, translations + r2-purge-tags.txt\\n• Clean exit 0 skip when Vercel Secrets unset"]',
    '        CIQuality["🛡️ 7-Gateway CI, CodeQL & Releases\\n(npm run verify • CodeQL SARIF • v* Releases)"]',
    '    end',
    '',
    '    subgraph SupabaseTables ["Supabase PostgreSQL Catalog Tables (Read-Only for Anon / Written by Service Role)"]',
    `        TableBooks[("🗄️ public.books (78,000+ Rows • content_format)\\n• books_pkey (id) & idx_books_readable_download_count (download_count DESC)\\n• idx_books_readable_id & idx_books_non_txt_format\\n• idx_books_with_quotes_popular, idx_books_bookshelves & idx_books_search_vector (GIN)")]`,
    `        TableTaxonomies[("🗄️ public.catalog_taxonomies (Pre-Aggregated Facets)\\n• PRIMARY KEY (kind, slug) (category, reading_list, author)\\n• Nullable stats JSONB (top-500 authors; NULL on categories/lists)\\n• idx_catalog_taxonomies_kind_count (kind, book_count DESC)")]`,
    `        TableTrans[("🗄️ public.book_translations (${dbCatalog.seedTranslationCount || 180}+ Seeded / Wikidata FRBR)\\n• book_translations_pkey (work_id, book_id)\\n• idx_book_translations_book_id")]`,
    '    end',
    '',
    '    CatTrigger --> ScriptCatalog',
    '    TagTrigger -->|"Advances refs/tags/catalog-cache"| ReleaseCache',
    '    CITrigger -->|"Gates Mainline, PRs & Releases"| CIQuality',
    '    ReleaseCache -->|"Restore Snapshot on Start"| ScriptCatalog',
    '    FeedCSV --> ScriptCatalog',
    '    ScriptCatalog -->|"Upsert Delta Rows & Reconcile content_format"| TableBooks',
    '    ScriptCatalog -->|"Upsert & Prune Pre-Aggregated Taxonomies"| TableTaxonomies',
    '    ScriptCatalog -->|"Post-R2 --reconcile-formats -> Secret-Free publish-cache (.sha256)"| ReleaseCache',
    '    ScriptCatalog -->|"Chains Fault-Isolated Step 2 With Local Snapshot"| ScriptR2',
    '    ScriptCatalog -->|"Passes quote-diff.json on Disk"| ScriptQuotes',
    '    R2Trigger -.->|"Manual Dispatch (90m Backfill / catalog_source / --ids)"| ScriptR2',
    '    R2ScanTrigger -.->|"Manual Dispatch (terms / --ids / --dry-run)"| ScriptR2Scan',
    '    ScriptR2Scan -.->|"Read-Only ListObjectsV2 / Bounded GetObject .txt.gz"| R2Bucket',
    '    FeedMirrors -->|"Multi-Host rsync --files-from"| ScriptR2',
    '    ScriptR2 <-->|"ListObjectsV2 / Concurrency-8 PutObject / DeleteObject & Merged State"| R2Bucket',
    '    ScriptR2 -->|"r2-format-report.json (--reconcile-formats)"| ScriptCatalog',
    '    ScriptR2 -->|"Chains Step 3 Even on R2 Partial Failure"| ScriptTrans',
    '    ScriptR2 -.->|"Deletes/Force -> Hard-Delete book:{id}/cover:{id} • New Covers -> SWR"| ScriptPurge',
    '    TransTrigger -.->|"Manual Dispatch"| ScriptTrans',
    '    FeedWikidata --> ScriptTrans',
    '    ScriptTrans -->|"Upsert FRBR Edition Clusters"| TableTrans',
    '    ScriptTrans -->|"Chains Step 4 Regardless of Translation Outcome"| ScriptQuotes',
    '    ScriptTrans -.->|"Purge translations tag (manual live)"| ScriptPurge',
    '    QuotesTrigger -.->|"Manual Dispatch"| ScriptQuotes',
    '    R2Bucket -.->|"Strict R2-Only books/{id}.txt.gz Reads"| ScriptQuotes',
    '    TableBooks -->|"idx_books_with_quotes_popular + PK Lookup"| ScriptQuotes',
    '    ScriptQuotes -->|"Upsert 10–16 Quotes/Book & Option-A Prune"| TableBooks',
    '    ScriptQuotes -->|"Purge catalog,quotes,translations + r2-tags / quotes"| ScriptPurge',
    '    PurgeTrigger -.->|"Manual Dispatch (Selected Tags incl. covers & book-content)"| ScriptPurge',
    '```',
    '',
    '### 2. CLI Pipelines & GitHub Actions Workflows Inventory',
    '',
    `> **Operator Runbook**: For complete trigger schedules, \`workflow_dispatch\` inputs, required/optional GitHub Secrets, \`catalog-cache\` release bootstrap behavior, and copy-paste local CLI commands across all ${workflowCount} workflows, see [\`docs/GITHUB_ACTIONS.md\`](docs/GITHUB_ACTIONS.md).`,
    '',
    '| Pipeline / Tool | Execution Mode | Source File | Schedule / Trigger | Architectural Responsibility & Database Index Contract |',
    '| :--- | :--- | :--- | :--- | :--- |',
    `| **\`sync-gutenberg-catalog\`** | Node.js Streaming CLI | [\`scripts/sync-gutenberg-catalog.js\`](scripts/sync-gutenberg-catalog.js) & [\`scripts/lib/gutenberg-rsync.js\`](scripts/lib/gutenberg-rsync.js) | \`npm run catalog:sync\` / Sunday Cron (\`17 2 * * 0\`) | Restores \`gutenberg-catalog-cache.json.gz\` (\`--cache-file\`, even under \`--update-existing\` while still disabling diff skip), acquires official Project Gutenberg \`rdf-files.tar.bz2\` (121MB, \`<pgterms:downloads>\` + \`<dcterms:rights>\` copyright flags inside bounded \`6 GiB\`/\`2 MiB\` \`parseRdfCatalogSignalsStream\` limits with \`tarProc.kill()\`) and \`pg_catalog.csv.gz\` (5.3MB) strictly via operand-guarded \`rsync\` (\`ftp.ibiblio.org\` -> \`aleph.gutenberg.org\` \`::gutenberg-epub/feeds/\`, configured via \`--rsync-host=auto|aleph|ibiblio\`, rejecting retired \`--feed-source\`), validates strict integer \`--limit=\`/\`--batch-size=\`, runs ~1s \`--list-only --no-motd\` freshness checks (\`rankFeedHostsByFreshness\`) + exact expected-byte truncation verification + \`< 64 KB/s\` throttle failover past \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\` warmup + live \`--progress\` telemetry via \`scripts/lib/cli-progress.js\` (\`isFileLeadingBytesHtml\` rejection), preserves live-DB/cached \`copyright: true\` flags & defers unverified brand-new rows during total RDF outages (\`reconcileBatchWithoutRdfRights\`), diffs all 78,000+ books and withdrawn IDs 100% in RAM (\`filterChangedOrNewBooks\` & \`reconcileWithdrawnCatalogBooks\` preserving \`quotes\`), upserts only new/changed rows, syncs \`public.catalog_taxonomies\` (pre-aggregated \`category\`, \`reading_list\`, and \`author\` counts via \`syncCatalogTaxonomies\` & 2-pass \`buildCatalogTaxonomyRows\` storing bounded nullable \`stats JSONB\` strictly for winning top-500 authors with \`stats: null\` on categories/lists and full-run stale pruning), reconciles post-R2 formats (\`--reconcile-formats --require-checksum\` guarded by \`STEP_RECONCILE_OUTCOME\`), appends Markdown-escaped \`## 📚 Gutenberg Catalog Sync Integrity Summary\` (with Catalog Format Breakdown & Duration) + \`## 🔄 Post-R2 Format Reconciliation\` (final patched snapshot \`SHA-256\`) to \`$GITHUB_STEP_SUMMARY\`, writes \`quote-diff.json\` (\`--diff-output\`), and hands off the patched snapshot + \`.sha256\` sidecar (\`>= 50,000\` safety floor) on \`refs/heads/master\` to the secret-free \`publish-cache\` job (\`contents: write\`) while \`catalog-sync\` keeps top-level \`contents: read\`. |`,
    '| **`sync-r2-assets`** | Node.js Delta & `rsync` CLI | [`scripts/sync-r2-assets.js`](scripts/sync-r2-assets.js), [`scripts/lib/r2-sigv4.js`](scripts/lib/r2-sigv4.js) & [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js) | `npm run r2:sync` / Chained Sunday Step 2 (`--max-minutes=25`) & `r2-sync.yml` | Validates R2 secrets via `assertValidR2ConfigIfPresent` (clean `exit 0` skip only when all 4 `R2_*` vars unset; fail-fast on partial/malformed configs), shares AWS SigV4 transport in [`scripts/lib/r2-sigv4.js`](scripts/lib/r2-sigv4.js) and operand-guarded multi-host `rsync` transport (`assertSafeRsyncOperand`, `--` separators, `[\'--\', \'rsync\', ...]`, allowed `RSYNC_HOSTS`/modules) in [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js), scans private R2 `books/` and `covers/` prefixes via paginated `ListObjectsV2`, diffs against `--cache-file` or PK-ordered Supabase `public.books` (`--catalog-source=auto\\|snapshot\\|supabase`), protects `_meta/r2-sync-state.json.gz` (`90-day` cooldowns across `missingCovers`, `missingTexts`, `oversizedTexts`, & `unrecoverableTexts`) across HTTP/corrupt read failures + race-safe `mergeR2SyncStates` + `try ... finally` checkpoints (reconciling oversized `.txt`-only rows to `none` and clearing stale keys via `clearBookTextCooldowns()` on upload), enforces `copyright !== true`, gates `.txt` delta planning on RDF `pg_formats` while tracking `noReadablePgFormatCount`, prunes copyrighted/withdrawn/superseded multi-extension objects with per-format + distinct-ID accounting (`MIN_ACTIVE_CATALOG_FOR_PRUNE = 50,000`), probes `--rsync-host=auto` `--list-only` feed freshness before delta batches (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`), skips empty Pass 1 manifests, sub-chunks Pass 3 `.epub`/`.html.zip` fallback (`<= MAX_R2_ARCHIVE_BYTES`, `PK` magic-byte verified, gated independently on `unrecoverableTexts` and RDF `pg_formats`) at `RICH_FALLBACK_BATCH_SIZE = 25` with `isOverBudget()` checkpoints, enforces `readVerifiedLocalBatchFile` pre-read `stat.size` checks and exact per-pass `--max-size=` caps (`MAX_R2_COVER_BYTES`, `MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB`, `MAX_R2_ARCHIVE_BYTES`), transfers missing deltas via multi-host shell-free `rsync --files-from` (`--no-motd --progress` `parseRsyncProgressLine` heartbeats + ordered per-book rich stdout status lines) + `DEFAULT_R2_PUT_CONCURRENCY = 8` uploads prioritizing `PRIORITY_HERO_BOOK_IDS` + `download_count DESC`, writes conditional `--purge-tags-file` (`covers`/`book-content`) and `--format-report-out` reconciliation JSON, gates exit status via `shouldFailR2SyncRun`, and logs `Bucket Coverage`, `Readable Catalog`, `Catalog Metadata Cache`, `Active Formats`, escaped `rsync Host Order / Used`, + bounded `Changed Volumes` (`Content (.txt.gz / Rich)`) tables to `$GITHUB_STEP_SUMMARY`. |',
    '| **`scan-r2-content`** | Node.js Read-Only R2 Scanner | [`scripts/scan-r2-content.js`](scripts/scan-r2-content.js), [`scripts/lib/r2-sigv4.js`](scripts/lib/r2-sigv4.js) & [`scripts/lib/cli-progress.js`](scripts/lib/cli-progress.js) | `npm run r2:scan` / Manual `r2-content-scan.yml` | Zero-dependency read-only R2 integrity audit listing `books/<id>.txt.gz` objects via `ListObjectsV2` (or direct `--ids`) using `scripts/lib/r2-sigv4.js`, streaming live TTY/CI discovery & scan heartbeats, immediate `[MATCH]` alerts, and capped inline error logs via `scripts/lib/cli-progress.js` (silenced cleanly under `--json`), gunzipping up to `MAX_R2_BOOK_BYTES` (`15 MB`) in parallel streams (`concurrency=32` default), matching configurable terms (`asiafilm` default) via `indexOf` (`CWE-1333` ReDoS-safe), supporting `0`-Class-B `--dry-run` inventory checks and `--max-minutes` cutoffs, and publishing Markdown-escaped matched book tables (`terms`, `prefix`) to `$GITHUB_STEP_SUMMARY`. |',
    '| **`ingest-translations`** | Node.js Batch & Sync CLI | [`scripts/ingest-translations.js`](scripts/ingest-translations.js) | `npm run translations:sync` / Chained Sunday Step 3 | FRBR relational translation ingestion engine with `WIKIDATA_SPARQL_TIMEOUT_MS` (`45,000ms`) socket timeout aborts engaging local snapshot fallback, portable `Bookarium-Gatekeeper/1.0` headers (`resolveUserAgent`, `resolveSiteOriginFallback`), 5 Pipeline Blockers & 7 Hardening Defenses, fail-closed retry-hardened `copyright !== true` catalog verification (`filterValidCatalogBookIds` defaulting `throwOnError !== false` with explicit `false` opt-out, strict `--limit=`/`--output=` parsing, & `WHERE b.copyright = false` SQL seeds), retry/bisected `upsertTranslationBatchesWithRetry` live Supabase upserts (`book_translations_pkey`, `idx_book_translations_book_id`) failing non-zero on persistent write errors, and Markdown-escaped `appendTranslationsStepSummary` (`## 🌐 Relational Translations Sync — Run Report`) `$GITHUB_STEP_SUMMARY` reporting. |',
    '| **`sync-featured-quotes`** | Node.js R2 Quote CLI | [`scripts/sync-featured-quotes.js`](scripts/sync-featured-quotes.js) | `npm run quotes:sync` / Chained Sunday Step 4 | Consumes `quote-diff.json` (`--diff-file`) from Step 1 (or falls back to index scans on standalone runs), enforces strict private R2-only reads (`books/<id>.txt.gz` via `fetchBookTextFromR2` at `0s` external delay with `--source=r2`, rejecting retired `--source=mirrors`/`--mirrors=`/`--delay-range=` flags and recording uncached entries as non-sentinel `r2-miss` skips) to maintain the Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent`) in `public.books.quotes`, excludes `copyright === true`, scans quoted rows via partial index `idx_books_with_quotes_popular`, applies Option-A `1-for-1` out-of-window pruning up to `2,000` (`--max-prune`), gates infra outages via `shouldFailFeaturedQuotesRun`, and logs `Text Source`, `From R2`, `Out-of-Window (Pruned)`, & `🧹 Pruned` rows in `$GITHUB_STEP_SUMMARY`. |',
    '| **`purge-vercel-cache`** | Node.js CI Cache CLI | [`scripts/purge-vercel-cache.js`](scripts/purge-vercel-cache.js) | Chained CI Step (`dry_run != true`) & `cache-purge.yml` | Calls Vercel `POST https://api.vercel.com/v1/edge-cache/dangerously-delete-by-tags?projectIdOrName={projectId}[&teamId={teamId}]` for `--tags=...` (`catalog,quotes,translations[,covers,book-content]`, conditional `r2-sync.yml` purges, or selective manual subsets via `cache-purge.yml` with `--target` & `--dry-run`) with bounded retry backoff, `$GITHUB_STEP_SUMMARY` reporting, and clean `exit 0` skip when `VERCEL_API_TOKEN` / `VERCEL_PROJECT_ID` are unset. |',
    '| **`ingest-catalog`** | Node.js Batch CLI | [`scripts/ingest-catalog.js`](scripts/ingest-catalog.js) | `npm run catalog:ingest` / On-Demand | Curated masterworks starter metadata seeding (`supabase/seed_books.sql`) and portable origin/User-Agent resolvers (`resolveSiteOriginFallback`); legacy `--with-content` PG HTTP text scraping deprecated in favor of private Cloudflare R2 + `npm run r2:sync`. |',
    ...dynamicWorkflowRows
  );

  lines.push(
    '',
    '---',
    '',
    '## 🗄️ Database Architecture & Row Level Security (RLS) Policies',
    '',
    `Bookarium uses Supabase PostgreSQL for optional cloud synchronization and dedicated database catalog serving, verified across **${dbCatalog.tables.length} Database Tables** (${dbCatalog.policyCount} RLS policies & ${dbCatalog.checkConstraintCount} payload ceiling CHECK constraints) with strict Row Level Security (Rule 9):`,
    '',
    '| Table Name | Read Access / RLS | Write Authority & Mutating Actors | Runtime Consumers (Stores, Providers & CLI) | Domain Role & Security Description |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const t of dbCatalog.tables) {
    lines.push(`| **\`${t.name}\`** | ${t.rls} | ${t.writeAuth} | ${t.store} | ${t.description} |`);
  }

  lines.push(
    '',
    `### 1. Stored Logic, Triggers & RPC Functions (${dbCatalog.functions.length} Functions / Guards)`,
    '',
    'Programmatically extracted from `CREATE OR REPLACE FUNCTION` and `CREATE TRIGGER` statements in [`supabase/schema.sql`](supabase/schema.sql):',
    '',
    '| Database Function / Trigger | Type | Target Table(s) | Functionality & Security Scope |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const fn of dbCatalog.functions) {
    lines.push(
      `| **\`${fn.name}\`** | ${fn.type} | ${fn.targetTables} | ${fn.description} |`
    );
  }

  lines.push(
    '',
    `### 2. Search, Uniqueness & Foreign-Key Indexes (${dbCatalog.indexes.length} Explicit Indexes)`,
    '',
    'Programmatically extracted from `CREATE [UNIQUE] INDEX IF NOT EXISTS` statements in [`supabase/schema.sql`](supabase/schema.sql):',
    '',
    '| Index Name | Index Type | Target Table | Indexed Expression & Filter | Query & Integrity Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const idx of dbCatalog.indexes) {
    lines.push(
      `| **\`${idx.name}\`** | ${idx.type} | \`${idx.table}\` | ${idx.definition} | ${idx.description} |`
    );
  }

  lines.push(
    '',
    '### 3. Schema DDL, Offline SQL Seeds & Authority Cache Artifacts',
    '',
    '| Artifact File | Classification | File Size | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const s of dbCatalog.seedArtifacts) {
    lines.push(`| [\`${s.file}\`](${s.file}) | ${s.kind} | \`${s.size}\` | ${s.role} |`);
  }

  lines.push(
    '',
    '### 4. Query-to-Index Execution Plan & 78k-Row Anti-Timeout Contracts',
    '',
    'Because `public.books` stores `78,000+` volumes (with `77,500+` rows having `download_count = 0` and bounded `quotes JSONB` spreads across `<= 564` rows) under Supabase PostgREST role limits (`anon`: `3s`, `authenticated`: `8s` `statement_timeout`), every runtime and CLI query adheres to a strict index-alignment contract:',
    '',
    '| Query Caller & Module | PostgREST / SQL Query Shape | Target PostgreSQL Index | Chunk / Limit Bound | Enforced Anti-Timeout Invariants (Forbidden Anti-Patterns) |',
    '| :--- | :--- | :--- | :--- | :--- |',
    `| **Catalog Search & Browse** ([\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) & \`supabase-query-builder.ts\`) | \`SELECT <CATALOG_METADATA_COLUMNS> ... WHERE copyright = false AND content_format <> 'none' ... ORDER BY download_count DESC\` (or \`id ASC/DESC\`), routing pure bookshelf and non-English language facets through adaptive B-Tree/GIN \`public.query_books_by_facet(...)\` (\`>= 3,000\`-row native B-Tree fast path at \`p_offset < 500\` vs. \`+ 0\` GIN sort barrier + \`PGRST202\` fallback) + optional \`textSearch(search_vector)\`, \`overlaps(bookshelves, languages)\`, \`gte/lte(min_author_birth_year, max_author_death_year)\`, \`content_format\` MIME pushdown | \`idx_books_readable_download_count\`, \`idx_books_readable_id\`, \`idx_books_non_txt_format\`, \`idx_books_search_vector\` (GIN), \`idx_books_bookshelves\` (GIN), \`idx_books_languages\` (GIN), \`idx_books_author_death_year\` (partial), \`idx_books_author_birth_year\` (partial), \`books_pkey\` | \`range(from, to)\` (\`<= 100\` rows; short-circuited when \`from >= MAX_CATALOG_OFFSET = ${runtimeSpec.queryLimits.maxCatalogOffset.toLocaleString('en-US').replace(/,/g, '_')}\` / \`MAX_CATALOG_PAGE = ${runtimeSpec.queryLimits.maxCatalogPage}\`) + \`count: "planned"\` (filtered) / \`count: "estimated"\` (unfiltered or \`hasQuotes\`) / count-free \`backfillQuery\` | **Never** select unrequested \`quotes\` in catalog list queries (10-column \`CATALOG_METADATA_COLUMNS\` in \`catalog-mappers.ts\` adds \`content_format\` while omitting \`quotes\` and retired \`formats\`/\`content\`/\`media_type\`; \`quotes\` is only selected via \`CATALOG_WITH_QUOTES_COLUMNS\` when \`hasQuotes=true\`); **never** chain \`.order('id', { ascending: true })\` onto single-column \`idx_books_readable_download_count\`, emit \`count: "estimated"\` on selective multi-filter/backfill scans, or retry \`57014\` statement timeouts (\`HTTP 504\`). |`,
    '| **Single-Book & Batch ID Lookup** ([`src/lib/catalog/supabase-provider.ts`](src/lib/catalog/supabase-provider.ts), `book-hydrator.ts`, [`src/hooks/queries/useBooks.ts`](src/hooks/queries/useBooks.ts)) | `SELECT ... FROM public.books WHERE id = $1` or `.in(\'id\', normalizedIds)` via 7-day Edge-cached `/api/books?ids=...&has_quotes=true&include_restricted_metadata=true` (`useFeaturedQuotes` when `cachedSpreads.length < 3` and book is opened/shuffled) | `books_pkey` (`INTEGER PRIMARY KEY`) | `1` to `100` IDs per query | Direct B-Tree Primary Key lookup (`< 2ms`); cached 7d on Vercel Edge (`s-maxage=604800`, strictly with `include_restricted_metadata=true`); backfills all 16 spreads on demand when the 2-spread pool is cached. |',
    `| **Quote-Enriched Books Discovery** ([\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) & \`supabase-query-builder.ts\` \`fetchQuoteEnrichedPool\` via \`/api/books?pool=quotes\` & [\`src/hooks/queries/useBooks.ts\`](src/hooks/queries/useBooks.ts) \`fetchQuoteEnrichedBooks\`) | Step 1: \`FEATURED_HERO_BOOKS\` + \`LITERARY_QUOTES\` IDs + \`select('id').eq('copyright', false).neq('content_format', 'none').order('download_count', DESC).limit(${runtimeSpec.cli.quotePopularPoolSize})\` + \`order('id', DESC).limit(${runtimeSpec.cli.quoteRecentPoolSize})\`; Step 2: \`selectRotatingQuotePoolCandidateIds\` ${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h window slice -> \`.in('id', selectedCandidateIds).neq('quotes', '[]').order('download_count', DESC).limit(${runtimeSpec.queryLimits.defaultQuotePoolLimit})\` (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`) with native PostgREST 2-spread projection (\`quote0:quotes->0, quote1:quotes->1\`) | \`idx_books_readable_download_count\` + \`books_pkey\` (\`.in('id', selectedCandidateIds)\`) | \`~${runtimeSpec.cli.quotePopularPoolSize + runtimeSpec.cli.quoteRecentPoolSize}\` candidate IDs -> \`limit = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\` default (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`, Edge CDN \`s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge}\`, browser \`max-age=${runtimeSpec.routeCache.booksQuotePool.maxAge}\`, \`~22 KB\` wire transfer) | **Never** execute an unbounded \`.neq('quotes', '[]').order('download_count', DESC)\` without \`.in('id', ...)\` (prevents 78,000-row index walk); 14 weekly 12h batches (\`672\` slots/week) cycle all ${runtimeSpec.cli.quotePopularPoolSize + runtimeSpec.cli.quoteRecentPoolSize} books at \`~44 KB/day\`. |`,
    `| **Featured Quotes Sync Pipeline** ([\`scripts/sync-featured-quotes.js\`](scripts/sync-featured-quotes.js), \`catalog-sync.yml\` Step 4 & \`quotes-sync.yml\`) | Step 1: Consumes \`quote-diff.json\` (\`--diff-file\`) from \`sync-gutenberg-catalog.js\` (or \`ORDER BY download_count DESC LIMIT 1000\` + \`.in('id', PRIORITY_HERO_BOOK_IDS)\` + \`ORDER BY id DESC LIMIT 320\` on standalone manual runs); Step 2: \`fetchAllQuotedBookIds\` across partial index \`idx_books_with_quotes_popular\` (\`1,000\`/page up to \`MAX_PAGES = 20\` / \`20,000\` rows max) + \`resolveBookMetadataByIds\` via \`books_pkey\`; Step 3: \`.in('id', selectedIds)\` for \`quotes\` (reading book texts strictly from private R2 \`books/<id>.txt.gz\` with zero PG mirror scraping) + post-batch \`computeOutOfWindowPrunePlan\` Option-A \`1-for-1\` pruning (\`<= ${runtimeSpec.cli.quoteMaxPrunePerRun.toLocaleString('en-US')}\`/run) | \`books_pkey\` & \`idx_books_with_quotes_popular\` (+ \`idx_books_download_count\` on standalone fallback) | \`1,000\` IDs/page (\`fetchAllQuotedBookIds\`); \`200\` IDs/chunk (\`resolveBookMetadataByIds\` / \`fetchQuotedBookIds\`); \`25\` IDs/chunk (\`pruneOutOfWindowBookQuotes\`, \`50ms\` yield past \`500\` IDs, \`DEFAULT_MAX_PRUNE_PER_RUN = ${runtimeSpec.cli.quoteMaxPrunePerRun}\`) | **Zero full-table scans (\`< 15ms\` per page)**: \`idx_books_with_quotes_popular\` restricts discovery strictly to quoted rows (\`WHERE quotes <> '[]'::jsonb\`), \`quote-diff.json\` eliminates unquoted pool scans on Sunday runs, and unabridged book text is never stored in PostgreSQL. |`,
    `| **Gutenberg Catalog Sync Pipeline** ([\`scripts/sync-gutenberg-catalog.js\`](scripts/sync-gutenberg-catalog.js) & \`catalog-sync.yml\` Step 1) | Step 1: In-RAM diff via \`gutenberg-catalog-cache.json.gz\` (\`--cache-file\`) in \`filterChangedOrNewBooks\` (cold-start fallback: \`.select(CATALOG_DIFF_SELECT_COLUMNS).in('id', batchIds)\`) plus RDF-outage copyright verification (\`reconcileBatchWithoutRdfRights\` checking uncached \`public.books\` copyright flags and deferring brand-new unverified IDs); Step 2: \`upsert(toUpsert, { onConflict: 'id', ignoreDuplicates: false })\` on new/changed rows only via sticky dynamic write chunks (\`[${runtimeSpec.cli.catalogMinWriteChunk}, ${runtimeSpec.cli.catalogMaxWriteChunk}]\`); Step 3: In-RAM withdrawn-book detection via \`cachedBookIds\` in \`reconcileWithdrawnCatalogBooks\` (cold-start fallback: keyset \`select('id').gt('id', lastId).order('id', ASC).limit(1000)\`) | \`books_pkey\` (\`ON CONFLICT (id)\` & cold-start keyset scan) | \`0\` DB reads for unchanged rows when snapshot cached (\`200\` rows/batch on cold start); sticky dynamic write chunks (\`100 -> 50 -> 25\` on \`57014\`); \`${runtimeSpec.cli.catalogMinActiveForPrune.toLocaleString('en-US')}\` min-catalog & \`${runtimeSpec.cli.catalogMaxWithdrawnPrune}\` max-prune circuit breakers | **Zero read egress on unchanged rows, zero \`quotes\` overwrite, zero RDF-outage copyright downgrade & zero GIN dirtying on \`download_count\` updates**: \`gutenberg-catalog-cache.json.gz\` (\`catalog-cache\` GitHub Release) diffs 78,000+ books in RAM (~39 MB/week egress saved) and writes \`quote-diff.json\`. |`,
    '| **FRBR Translations Sync & Lookup** ([`scripts/ingest-translations.js`](scripts/ingest-translations.js), `/api/books/translations`) | `SELECT ... FROM public.book_translations WHERE book_id = $1` -> `WHERE work_id = $2`; write path pre-filters via `.select(\'id, copyright\').in(\'id\', chunk)` and bisects timed-out/FK batches via `upsertTranslationBatchesWithRetry` | `idx_book_translations_book_id`, `book_translations_pkey (work_id, book_id)`, `books_pkey` | `500` IDs/FK pre-check; `250` rows/upsert batch (bisecting transient errors down to `25`, non-transient to `1`) | 2-hop indexed B-Tree join resolves all multilingual editions of a work in `< 5ms` with zero full-table scans, while retry/bisected FK-checked batches survive empty DBs and transient timeouts cleanly. |',
    '| **7-Store Scholar Cloud Outbox Sync** ([`src/lib/sync-utils.ts`](src/lib/sync-utils.ts), `sync-primitives.ts`, `bookshelf-outbox.ts`, `bookshelf-shelf-crud.ts`, `bookshelf-cloud-sync.ts`, `reader-cloud-sync.ts`, `annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`, `fellowship-cloud-sync.ts`, `auth-profile-sync.ts`, `preferences-sync.ts`) | Pre-sign-out 7-store `flushAllPendingWritesBeforeSignOut` + pre-sync active JWT session check (`verifyActiveCloudSession`) + user-scoped `.eq(\'user_id\', user.id)` / `.or(\'requester_id.eq...,recipient_id.eq...\')` with per-user in-flight Promise coalescing (`coalesceInFlightByUser`), batched `public.books` cold-device hydration (`fetchCatalogBooksByIds` in `book-hydrator.ts`), & batched multi-book `reading_progress` upsert (`upsertReadingProgressBatch`) | `profiles_pkey` / `unique_profile_username_lower`, `bookshelves_pkey` / `unique_user_default_bookshelf` / `unique_user_shelf_name`, `PRIMARY KEY (bookshelf_id, book_id)` / `idx_bookshelf_items_user_id`, `PRIMARY KEY (user_id, book_id)` (`user_favorites`, `reading_progress`, `user_book_curation`), `PRIMARY KEY (user_id)` (`user_reading_habits`), `idx_user_annotations_user_book`, `idx_user_annotations_book_user`, `unique_user_accolade`, `UNIQUE(requester_id, recipient_id)` / `idx_reader_circles_recipient` / `unique_reader_circles_pair`, `UNIQUE(book_id, host_id, fellow_id)` / `idx_symposium_sessions_host` / `idx_symposium_sessions_fellow` / `unique_symposium_sessions_pair` | Per-user rows (`2,000ms` debounce on single-book `reading_progress`; `500ms` / `0ms` immediate on `profiles.preferences`; batched upsert on multi-book offline sync) | Every `WHERE user_id = (select auth.uid())` RLS policy is backed by a natural composite PK or dedicated B-Tree index on `user_id` / participant ID, Symposium marginalia scans use `(book_id, user_id)`, and undirected pair unique indexes block symmetric invite duplicates. |'
  );

  switchBucket('configsAndTypes');
  lines.push(
    '## 📚 Configuration, Anthologies & Design Token Catalog',
    '',
    `Programmatically extracted from **${configs.length} Configuration Modules** in \`src/config/\` using Babel AST:`,
    '',
    '| Configuration Module | Source File | Exported Constants & Fixtures | Exported Pure Functions | Canonical Interfaces / Types |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const c of configs) {
    const constsStr = c.constants.length > 0 ? c.constants.map((cn) => `\`${cn}\``).join(', ') : '_None_';
    const fnsStr = c.functions.length > 0 ? c.functions.map((fn) => `\`${fn}\``).join(', ') : '_None_';
    const typesStr = c.types.length > 0 ? c.types.map((tp) => `\`${tp}\``).join(', ') : '_None_';
    lines.push(`| **\`${c.name}\`** | [\`${c.file}\`](${c.file}) | ${constsStr} | ${fnsStr} | ${typesStr} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 📐 Domain Type Contracts & Data Models',
    '',
    `Programmatically extracted from **${typeDefs.length} TypeScript Type Modules** in \`src/types/\` using Babel AST:`,
    '',
    '| Type Definition Module | Source File | Exported Interfaces | Exported Type Aliases |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const t of typeDefs) {
    const ifacesStr = t.interfaces.length > 0 ? t.interfaces.map((i) => `\`${i}\``).join(', ') : '_None_';
    const aliasesStr = t.typeAliases.length > 0 ? t.typeAliases.map((a) => `\`${a}\``).join(', ') : '_None_';
    lines.push(`| **\`${t.name}\`** | [\`${t.file}\`](${t.file}) | ${ifacesStr} | ${aliasesStr} |`);
  }

  switchBucket('workersAndProxy');
  lines.push(
    '## ⚙️ Background Web Worker, Offline PWA & Static Asset Pipeline (`src/workers/` & `public/`)',
    '',
    '### 1. Off-Thread Compute & Service Worker Runtime',
    '',
    '| Worker Module | Source File | Architectural Responsibility |',
    '| :--- | :--- | :--- |'
  );

  for (const w of workers) {
    lines.push(`| **\`${w.name}\`** | [\`${w.file}\`](${w.file}) | ${w.role} |`);
  }

  lines.push(
    '',
    `### 2. Static & PWA Multi-Resolution Asset Inventory (\`public/\` — ${publicAssets.length} Assets)`,
    '',
    '| Asset File | Format | Size | Architectural Role & Platform Target |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const asset of publicAssets) {
    lines.push(`| [\`${asset.file}\`](${asset.file}) | \`${asset.format}\` | \`${asset.size}\` | ${asset.role} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🌐 Root Edge Reverse Proxy & Geographic Layer',
    '',
    '| Module | Source File | Responsibilities & Security Directives |',
    '| :--- | :--- | :--- |',
    '| **`proxy`** | [`src/proxy.ts`](src/proxy.ts) & [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts) | Next.js 16 Edge proxy excluding stateless CDN/API routes (`/covers/*`, `/og/*`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`) and all 6 read-only `(public)` ISR hub prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`) via `config.matcher`, fast-rejecting scanner probes (`isScannerProbePathname`) with cacheable `404` (`s-maxage=86400`) and all `24` disallowed scraper bots (`isDisallowedScraperBotUserAgent`) with cacheable `403` (`s-maxage=86400`), scrubbing untrusted incoming internal/CSP headers (`x-nonce`, `content-security-policy*`, `x-bookarium-share-token`, `x-bookarium-country`), stamping per-request 128-bit cryptographic CSP nonces (`generateCspNonce` + `buildContentSecurityPolicy` w/ `!isDev && isHttps` HTTPS upgrades) strictly on matched `(app)` HTML document routes (`shouldAttachDocumentCspNonce`) plus `/auth/verify` `no-store` / `no-referrer` defense (while `/covers/[file]` and `/api/books/content` enforce `guardContentAssetRequest` directly in-route without proxy overhead), resolving client IP country (`x-vercel-ip-country` or opt-in `TRUST_CLOUDFLARE_HEADERS`-gated `cf-ipcountry`), forwarding `x-bookarium-country` strictly on matched HTML routes and writing `bookarium-geo-country` conditionally only on non-prefetch, non-crawler HTML requests when changed, delegating SSR refreshes to `updateSession` (skipping `/auth/*`, prefetches, `x-bookarium-sw-precache: 1`, and public `rsc: 1` navigations outside `/account*` while forwarding Edge-safe `sanitizeForwardedUserAgent` from `src/lib/supabase/client.ts` and stamping `bookarium-client-ip-sync` on rotated auth cookies), forwarding validated `?s=<token>` share parameters via `x-bookarium-share-token`, and handling development query override (`?country=XX`, ignored on page routes in production) alongside `next.config.ts` OWASP security headers. |',
    '',
  );

  switchBucket('seoAndMetadata');
  lines.push(
    '---',
    '',
    '## 🔍 Technical SEO, Crawler Discovery & Structured Metadata Architecture',
    '',
    '### 1. Technical SEO Crawler Routing and Structured Metadata Architecture',
    '',
    '```mermaid',
    'flowchart TD',
    '    Crawler["Search and Social Crawlers\\n(Googlebot, Bingbot, Discord, X)"]',
    '    SpaNav["SPA Client Transition\\n(Next.js Link / router.push with rsc=1)"]',
    '    BrowserVisit["Direct Browser Entry\\n(SSR Request + First-Paint Load)"]',
    '',
    '    subgraph EntryGates ["Edge Proxy, Crawler Directives & Dynamic Sitemap"]',
    '        RobotsTxt["/robots.txt (src/app/robots.ts)\\nAllow: /, /genres/, /collections/, /authors/, /eras/, /popular, /languages/, /read/, /u/, /privacy, /terms, /copyright, /covers/, /og/site.png\\nSocial Bots Allowed: /og/books/ • * Disallows: /og/books/, /*?*s=*, /api/*, /auth/*, /account, Filter Params & 24 Scrapers"]',
    `        SitemapXml["/sitemap.xml (src/app/sitemap.ts)\\n24h ISR + unstable_cache (bookarium-sitemap-top-books-v3)\\nFeatured Classics (0.9) + Top ${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')} US PD (0.8) + Top 150 Authors + >=15-Book Collections"]`,
    '        EdgeProxy["src/proxy.ts (Next.js Edge Middleware)\\nExcludes /covers/*, /og/*, /api/books*, /api/profiles/* & 6 (public) ISR Hubs • 24-Bot Scraper 403\\nConditional Geo Cookie & Skips Supabase Auth Refresh on Public/rsc=1"]',
    '    end',
    '',
    '    subgraph ReaderSSR ["Server Route Pipeline (/read/[id])"]',
    '        NavCheck{"rsc=1 Client\\nTransition?"}',
    '        FastPath["0ms Client Metadata Bypass\\n(FEATURED_HERO_BOOKS Fallback +\\nuseReaderHabitTelemetry Client Title)"]',
    '        SharedCache["React.cache(resolveReaderRequestBook • resolveReaderLayoutContext • fetchBookData)\\nparseStrictReaderBookId Bound & Layout + Page Dedup"]',
    '        DataCache["server-data-cache.ts (unstable_cache 24h)\\nSupabase public.books + quote0 Hook\\nR2 HEAD Probe (headR2CoverExists)"]',
    '        NotFoundGate{"Valid ID & Found\\nin Supabase?"}',
    '        Http404["HTTP 404 (notFound()) +\\nrobots: noindex Directive"]',
    '        UsGate{"US Copyright Restricted or\\ncontent_format = none?"}',
    '        NoIndexFlag["robots: index=false, follow=true\\nPrevent US Search Indexing & Suppress JSON-LD"]',
    '        SeoOutput["Metadata & SSR Reader Shell\\nformatReaderDocumentTitle (Read Free Online) + Free Online SERP + og:locale + hreflang\\nSchema.org Book (ReadAction, ImageObject, Author Person.url) & 3-Tier BreadcrumbList\\nBookReaderClient + ReaderLoadingView h1 + Collapsible About This Edition Links"]',
    '    end',
    '',
    '    subgraph AssetRoutes ["Crawler-Accessible Image Gateways (Outside /api/*)"]',
    '        OgCardRoute["/og/books/[file] (?s= Share Only) & public/og/site.png (Static Default)\\nDefault /read/[id] uses /covers/{id}.jpg or /og/site.png (1200x630 PNG)\\n24h/7d CDN Cache • CORP: cross-origin • Book Card HTTP 451 / 503 Gate"]',
    '        CoverRoute["/covers/[file] (src/app/covers/[file]/route.ts • cover-asset.ts)\\nVerified R2 JPEG Only (0 next/og / sharp Trace)\\n30d CDN Cache (covers Tag) • Route-Level Fetch Metadata Guard"]',
    '        SwExclusion["public/sw.js Bypass Guard\\nExcludes /covers/, /og/, /api/*, /auth/*\\nZero PWA Image Cache Pollution"]',
    '    end',
    '',
    '    subgraph StaticRoutes ["Canonical Home, 24h (public) ISR Hubs, Legal, Scholar Profile & Noindex Surfaces"]',
    '        RootPage["/ (src/app/(app)/page.tsx & layout.tsx -> HomeClient.tsx)\\nSSR 24h Catalog Hydration (seo-hub-data.ts) + Organization, WebSite & WebApplication JSON-LD"]',
    '        HubPages["(public) 24h ISR Hubs: /genres*, /collections*, /authors*, /eras*, /popular*, /languages/[code]\\nEdge-Cached US PD Authority Graph (revalidate=86400 • MAX_HUB_PAGE=2 • 0 Proxy Hits)\\nCollectionPage, ItemList & BreadcrumbList JSON-LD"]',
    '        LegalPages["/privacy, /terms & /copyright ((app) Strict Nonce CSP)\\nCanonical OpenGraph & /og/site.png Summary Large Image Metadata"]',
    '        ProfilePage["/u/[username] (profile-layout-utils.ts)\\nProfilePage JSON-LD (Public) or noindex Fallback\\nOG Card via /api/profiles/card (Blocked for Googlebot-Image)"]',
    '        NoIndexPages["/account, /auth/confirm-deletion & /auth/verify\\nExplicit robots: noindex, nofollow Directives"]',
    '    end',
    '',
    '    Crawler -->|"1. Discover Crawl Rules"| RobotsTxt',
    '    RobotsTxt --> SitemapXml',
    '    SitemapXml -->|"2. Fetch Canonical /read/[id] URLs"| EdgeProxy',
    '    Crawler -->|"Discover Root, Legal & Profile Surfaces"| RootPage',
    '    BrowserVisit --> EdgeProxy',
    '    SpaNav --> EdgeProxy',
    '',
    '    EdgeProxy -->|"Catalog Root"| RootPage',
    '    BrowserVisit -->|"Direct CDN/ISR (Bypass Proxy)"| HubPages',
    '    EdgeProxy -->|"Legal Governance"| LegalPages',
    '    EdgeProxy -->|"Scholar Sanctuary"| ProfilePage',
    '    EdgeProxy -->|"Protected Account Flows"| NoIndexPages',
    '    EdgeProxy -->|"/read/[id]"| NavCheck',
    '    NavCheck -->|"Yes (Client Navigation)"| FastPath',
    '    NavCheck -->|"No (Crawler or Fresh Entry)"| SharedCache',
    '    SharedCache --> DataCache',
    '    DataCache --> NotFoundGate',
    '    NotFoundGate -->|"Missing or Invalid ID"| Http404',
    '    NotFoundGate -->|"Resolved Volume"| UsGate',
    '    UsGate -->|"Yes"| NoIndexFlag',
    '    NoIndexFlag --> SeoOutput',
    '    UsGate -->|"No (Public Domain)"| SeoOutput',
    '',
    '    RootPage -->|"Site Social Card"| OgCardRoute',
    '    HubPages -->|"Hub Social Card"| OgCardRoute',
    '    SeoOutput -->|"?s= Share Token Card / Fallback"| OgCardRoute',
    '    SeoOutput -->|"Verified R2 Cover (checkBookCoverAvailable)"| CoverRoute',
    '    OgCardRoute --> SwExclusion',
    '    CoverRoute --> SwExclusion',
    '```',
    '',
    '### 2. Surface-by-Surface Indexing, Structured Data & Asset Policy Matrix',
    '',
    '| Surface / Route | Source File(s) | Indexing & Robots Rule | Canonical Image & Edge Cache | JSON-LD Structured Data |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **Home Catalog (`/` & Views)** | [`src/app/(app)/layout.tsx`](<src/app/(app)/layout.tsx>), [`src/app/(app)/page.tsx`](<src/app/(app)/page.tsx>), [`src/components/presentation/HomeClient.tsx`](src/components/presentation/HomeClient.tsx), [`src/lib/catalog/seo-hub-data.ts`](src/lib/catalog/seo-hub-data.ts) | `index, follow` (`force-dynamic` geo/theme SSR; `24h` `unstable_cache` initial catalog cards bypassing DB on `rsc=1`; zero PG preconnect) | `/og/site.png` (`summary_large_image`) | `Organization`, `WebSite` (`SearchAction`) & `WebApplication` (`isAccessibleForFree`) |',
    '| **Discovery Hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/[code]`)** | [`src/app/(public)/layout.tsx`](<src/app/(public)/layout.tsx>), [`src/app/(public)/genres/page.tsx`](<src/app/(public)/genres/page.tsx>), [`src/app/(public)/genres/[slug]/page.tsx`](<src/app/(public)/genres/[slug]/page.tsx>), [`src/app/(public)/collections/page.tsx`](<src/app/(public)/collections/page.tsx>), [`src/app/(public)/collections/[slug]/page.tsx`](<src/app/(public)/collections/[slug]/page.tsx>), [`src/app/(public)/authors/page.tsx`](<src/app/(public)/authors/page.tsx>), [`src/app/(public)/authors/[slug]/page.tsx`](<src/app/(public)/authors/[slug]/page.tsx>), [`src/app/(public)/eras/page.tsx`](<src/app/(public)/eras/page.tsx>), [`src/app/(public)/eras/[slug]/page.tsx`](<src/app/(public)/eras/[slug]/page.tsx>), [`src/app/(public)/popular/page.tsx`](<src/app/(public)/popular/page.tsx>), [`src/app/(public)/languages/[code]/page.tsx`](<src/app/(public)/languages/[code]/page.tsx>), [`src/lib/seo-hubs.ts`](src/lib/seo-hubs.ts), [`src/lib/catalog/seo-hub-data.ts`](src/lib/catalog/seo-hub-data.ts) | `index, follow`; 24h Edge ISR (`revalidate = 86400`, zero proxy hits, path-scoped CSP); HTTP `404` `notFound()` on invalid slugs/codes/pages (`> MAX_HUB_PAGE = 2`); `308` `/page/1` redirect via `sanitizeRedirectPath()` | `/og/site.png` (`summary_large_image`) + `/covers/<id>.jpg`; `24h` ISR + `unstable_cache` | `CollectionPage`, `ItemList` (+ author `Person`) & `BreadcrumbList` |',
    '| **Focus Reader (`/read/[id]`)** | [`src/app/(app)/read/[id]/layout.tsx`](<src/app/(app)/read/[id]/layout.tsx>), [`src/app/(app)/read/[id]/page.tsx`](<src/app/(app)/read/[id]/page.tsx>), [`src/app/(app)/read/[id]/reader-layout-utils.ts`](<src/app/(app)/read/[id]/reader-layout-utils.ts>) | `index, follow`; HTTP `404` `notFound()` on invalid/missing IDs; `noindex` on US-restricted / `content_format === \'none\'` / fallback missing; single `h1`, `hreflang` + collapsible `"About This Edition"` links | `/covers/<id>.jpg` (`twitter.card: summary`) or `/og/site.png` (`summary_large_image`) default; `/og/books/<id>.png?s=...` strictly on share tokens; `24h` `unstable_cache` + isolate taxonomy LRU | `Book` (`MediaObject` encoding, `inLanguage`, `ReadAction`, `ImageObject`, `Person.url` + lifespans) & 3-tier `BreadcrumbList` (suppressed when `noindex`) |',
    '| **Scholar Profile (`/u/[username]`)** | [`src/app/(app)/u/[username]/layout.tsx`](<src/app/(app)/u/[username]/layout.tsx>), [`src/app/(app)/u/[username]/profile-layout-utils.ts`](<src/app/(app)/u/[username]/profile-layout-utils.ts>) | Canonical `/u/<username>` when `is_public`; uniform `noindex, nofollow` anti-enumeration fallback | `/api/profiles/card` (`max-age=86400` public / `max-age=3600` neutral; `24h` Edge `s-maxage=86400`, backed by `5m` Data Cache; social unfurlers only — blocked by `/api/*` for Googlebot) | `ProfilePage` & `Person` (`bio_book_id` attribution when set) |',
    '| **Privacy, Terms & Copyright Info** | [`src/app/(app)/privacy/layout.tsx`](<src/app/(app)/privacy/layout.tsx>), [`src/app/(app)/terms/layout.tsx`](<src/app/(app)/terms/layout.tsx>), [`src/app/(app)/copyright/layout.tsx`](<src/app/(app)/copyright/layout.tsx>) | `index, follow` (inherited), listed in `sitemap.xml` (`0.5`), strict `(app)` nonce CSP | `/og/site.png` (`summary_large_image` OpenGraph & Twitter) | Inherits root `WebApplication` |',
    '| **Account & Protected Auth Portals** | [`src/app/(app)/account/layout.tsx`](<src/app/(app)/account/layout.tsx>), [`src/app/(app)/auth/confirm-deletion/layout.tsx`](<src/app/(app)/auth/confirm-deletion/layout.tsx>), [`src/app/(app)/auth/verify/layout.tsx`](<src/app/(app)/auth/verify/layout.tsx>) | Explicit `robots: { index: false, follow: false }` & `robots.ts` `disallow` | None (`Noindex` private hubs) | None |',
    '| **Book Cover Proxy (`/covers/[file]`)** | [`src/app/covers/[file]/route.ts`](src/app/covers/[file]/route.ts) | Explicitly `allow`ed in `robots.ts`; browser `document`/`cross-site` hotlinks blocked (`403 no-store`) | Private R2 `covers/<id>.jpg` (`30d` CDN cache, `Vercel-Cache-Tag: covers`; excluded from `sw.js`) | Referenced via `Book.image` / `thumbnailUrl` |',
    '| **OpenGraph Cards (`/og/books/[file]` & `/og/site.png`)** | [`src/app/og/books/[file]/route.ts`](src/app/og/books/[file]/route.ts), [`public/og/site.png`](public/og/site.png) | `/og/site.png` allowed for `*` (JSON-LD & coverless default); `/og/books/` restricted to explicit social-unfurler allowlist in `robots.ts` (`?s=` shares only); `HTTP 451` / `503` book jurisdiction gate | Static `1200×630` Edge PNG (`/og/site.png`, `7d` `s-maxage`) & stateless `next/og` book PNG (`/og/books/[file]`, `24h` `s-maxage`, `CORP: cross-origin`, `Life+100` `Vary: Accept-Encoding`; excluded from `sw.js`) | Fallback `Book.image` (`/og/site.png`) & `?s=` Reading Card previews |',
    `| **Robots & Dynamic Sitemap** | [\`src/app/robots.ts\`](src/app/robots.ts), [\`src/app/sitemap.ts\`](src/app/sitemap.ts) | Allows Search/AI-Search crawlers (\`/genres/\`, \`/collections/\`, \`/authors/\`, \`/eras/\`, \`/popular\`, \`/languages/\`, \`/og/site.png\`); reserves \`/og/books/\` for social unfurlers; blocks \`/api/*\`, \`/auth/*\`, \`/account\`, personal views, \`/*?*s=*\`, filter/ID/country params, & \`/\` for \`24\` bulk AI-training/SEO scrapers | \`/sitemap.xml\`: \`24h\` ISR + \`unstable_cache\` (\`v3\`), featured classics (\`0.9\`), Discovery Hubs (\`genres\`, \`collections >= 15 books\`, top \`150\` \`authors\`, \`eras\`, \`popular\`, \`languages\`), & Top \`${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')}\` US PD (\`0.8\`, real \`updated_at\`) | XML Sitemap Index feed |`,
    '',
  );

  switchBucket('workspaceConfig');
  lines.push(
    '## 🔧 Workspace Configuration, Styling, Deployment & Governance Matrix',
    '',
    `Root build, compiler, styling, deployment, static analysis, and multi-agent governance manifests verified across **${workspaceConfigs.length} Workspace Configuration Files**:`,
    '',
    '| Configuration / Manifest | Source File | Subsystem / Layer | Architectural & Governance Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const wc of workspaceConfigs) {
    lines.push(`| **\`${wc.name}\`** | [\`${wc.file}\`](${wc.file}) | ${wc.layer} | ${wc.responsibility} |`);
  }

  switchBucket('testingRepoAst');
  lines.push(
    '## 🧪 Hermetic Testing, MSW v3 Network Isolation & Coverage Architecture',
    '',
    `Bookarium enforces a 4-tier hermetic testing and security verification architecture across **${testHarness.totalSuites} Test Suites** (\`${testHarness.srcSuiteCount}\` co-located \`src/**/*.test.{ts,tsx}\` suites + \`${testHarness.scriptSuites.length}\` CLI pipeline suites in \`scripts/\`) with zero external network calls:`,
    '',
    '### 1. Hermetic Testing, MSW v3 Interception, SAST/OWASP & V8 Coverage Pipeline',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph SecurityGates ["Static Security, AST Taint & Boundary Gates (scripts/verify-build.js & eslint.config.mjs)"]',
    '        Pass05["🔒 Pass 0.5: Secret, File/Path, AST Env & Graph Scanner\\n• Zero live tokens / private keys / service_role JWTs\\n• File/Path & 5 MB ceiling • AST .env.example & client privilege parity\\n• Transitive Client->Server AST Graph Isolation"]',
    `        Pass075["🛡️ Pass 0.75: 7-Pillar SAST, Lockfile & Full AST Suite\\n• Lockfile SHA-512 & HTTPS npm registry + 0 High/Crit CVEs\\n• ${getSecurityPluginRuleCount()}-Rule AST Taint + AST API/Redirect/Filter/Rule-9/SW Guards\\n• MIT / copyright=false • ${dbCatalog.tables.length}-Table RLS, Write-Policy & search_path\\n• 7 OWASP HTTP Security Headers & AST Service Worker Guard"]`,
    '    end',
    '',
    '    subgraph TestRunner ["Vitest 5 Runner & Dual-Project Bootstrap"]',
    '        VitestCfg["⚙️ vitest.config.mts\\n• Dual-project: node (99) + jsdom 31 (255) on shared Vite server\\n• maxWorkers: 4 (CI) / <= 8 (local) • @/* path alias • V8 Coverage"]',
    '        TestSetup["🧰 src/test/setup.ts & setup-node.ts\\n• @testing-library/jest-dom/vitest & fail-closed onUnhandledFrame\\n• pendingDynamicImports drain + synchronous framer-motion stub\\n• JSDOM polyfills + per-test timer/global/env/storage resets"]',
    '        MSWServer["🌐 src/mocks/server.ts & src/mocks/handlers.ts\\n• MSW v3 setupServer(...handlers) lifecycle + handleUnhandledMswFrame\\n• GET /api/books, /api/books/content, /api/books/translations\\n• Supabase/*.co/:54321 503 catch-all (Zero external PG mocks)\\n• Canonical R2 buildR2BookFormats mockBooks fixtures (0 network calls)"]',
    '    end',
    '',
    `    subgraph TestTiers ["4-Tier Co-Located Test Suites (${testHarness.totalSuites} Suites)"]`,
    '        Tier1["Tier 1: Pure Domain, Security & AST Suites\\n• copyright-engine, r2-client, redirect-sanitizer, rate-limiter, password\\n• gutenberg/* (segmentation, reflow, pagination, passages, metadata)\\n• reader-annotator, accolades-engine, reading-analytics, book-sorting"]',
    '        Tier2["Tier 2: API Route & TanStack Query Suites (Pass 2)\\n• /api/books, /api/books/content, /api/books/translations, /api/profiles/card, /covers/[file], /og/books/[file], /auth/callback\\n• useBooks, useBookContent, useBookTranslations\\n• supabase-provider, curated-fallback"]',
    '        Tier3["Tier 3: Zustand Store, IndexedDB & Outbox Sync Suites\\n• 10 Zustand Stores (useBookshelfStore, useReaderStore, useAuthStore, etc.)\\n• bookshelf-cloud-sync, sync-utils, offline-storage"]',
    `        Tier4["Tier 4: React 19 UI Component, Page & CLI Suites (Pass 3)\\n• @testing-library/react + userEvent (getByRole, WCAG 2.2 focus traps)\\n• ${components.length} UI Components + App Router Pages/Layouts + Web Worker\\n• CLI, AST & Security Pipelines (${[...testHarness.scriptSuites].map((s) => s.replace(/^scripts\/(?:eslint-rules\/)?/, '')).sort(compareCodepoint).join(', ')})"]`,
    '    end',
    '',
    '    subgraph CoverageGate ["Tiered V8 Coverage Gate & Telemetry Output"]',
    `        V8Thresholds["📊 Tiered V8 Coverage Floor\\n• Lines >= ${runtimeSpec.coverageThresholds.lines}% • Statements >= ${runtimeSpec.coverageThresholds.statements}%\\n• Functions >= ${runtimeSpec.coverageThresholds.functions}% • Branches >= ${runtimeSpec.coverageThresholds.branches}%"]`,
    '        QualityReport["📋 scripts/generate-quality-report.js\\n• docs/QUALITY_AUDIT_REPORT.md\\n• docs/quality-audit-results.json\\n• README.md live badges"]',
    '    end',
    '',
    '    Pass05 --> Pass075',
    '    Pass075 --> VitestCfg',
    '    VitestCfg --> TestSetup',
    '    TestSetup --> MSWServer',
    '    TestSetup --> Tier1',
    '    MSWServer -->|"Hermetic HTTP Interception"| Tier2',
    '    TestSetup --> Tier3',
    '    MSWServer -->|"Global Zero-Network Safety Net"| Tier4',
    '    Tier1 --> V8Thresholds',
    '    Tier2 --> V8Thresholds',
    '    Tier3 --> V8Thresholds',
    '    Tier4 --> V8Thresholds',
    '    V8Thresholds --> QualityReport',
    '```',
    '',
    '### 2. Test Harness & Interception Primitives Matrix',
    '',
    '| Test Harness Module | Source File | Testing Layer | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const tm of testHarness.harnessModules) {
    lines.push(`| **\`${tm.name}\`** | [\`${tm.file}\`](${tm.file}) | ${tm.layer} | ${tm.role} |`);
  }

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
  };

  for (const scriptSuite of testHarness.scriptSuites) {
    const baseName = path.basename(scriptSuite);
    const meta = scriptSuiteMetaMap[baseName];
    const scriptSuiteLayer = meta ? meta.layer : 'CLI Data Pipeline Test Suite';
    const scriptSuiteRole = meta ? meta.role : 'Standalone CLI or verification test suite.';
    lines.push(
      `| **\`${baseName}\`** | [\`${scriptSuite}\`](${scriptSuite}) | ${scriptSuiteLayer} | ${scriptSuiteRole} |`
    );
  }

  lines.push(
    '',
    `### 3. Architectural Layer Test Suite Distribution (${testHarness.totalSuites} Suites)`,
    '',
    '| Architectural Layer | Target File Scope | Co-Located Suites | Verified Assertions | Hermetic & Security Testing Strategy |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  if (Array.isArray(testHarness.layerBreakdown)) {
    for (const lb of testHarness.layerBreakdown) {
      lines.push(
        `| **${lb.layer}** | ${lb.scope} | \`${lb.suites}\` | \`${lb.tests}\` | ${lb.strategy} |`
      );
    }
  }

  lines.push(
    '',
    '---',
    '',
    '## 🗂️ Repository Directory & Living Documentation Topology Map',
    '',
    '### 1. Structural Directory Map',
    '',
    '| Workspace Path | Architectural Layer & Contents |',
    '| :--- | :--- |'
  );

  for (const dir of repoTopology.directories) {
    lines.push(`| **\`${dir.path}\`** | ${dir.role} |`);
  }

  lines.push(
    '',
    '### 2. Living Documentation & Governance Artifacts Catalog',
    '',
    '| Document / Artifact | Maintenance Mode | Generator / Verification Script | Scope & Architectural Purpose |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const doc of repoTopology.livingDocs) {
    const primaryLink = doc.file.includes(' ')
      ? doc.file
          .split(' & ')
          .map((f) => `[\`${f.trim()}\`](${f.trim()})`)
          .join(' & ')
      : `[\`${doc.file}\`](${doc.file})`;
    lines.push(`| **${primaryLink}** | ${doc.mode} | ${doc.generator} | ${doc.role} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🔗 AST Module Interconnection & Topology Matrix',
    '',
    'Every source file is analyzed for upstream imports, downstream consumers, Babel AST parse integrity (`getAstParseErrors`), static circular dependencies (`hasCycles`), enforced architectural layer boundaries (`detectLayerViolations`: `src/components/ui/**` isolated from `stores/`, `app/`, and feature component folders; `src/lib/**` isolated from `components/`, `hooks/`, and `app/`, with `import type` exempted), runtime cross-boundary callers, and its co-located Vitest suite to guarantee zero broken, circular, boundary-violating, orphaned, or untested code:',
    '',
    '### 1. Client & SSR ↔ Internal API Route Callers (AST-Extracted)',
    '',
    '| Endpoint Route | Route Handler | AST-Verified Client / SSR Callers |',
    '| :--- | :--- | :--- |',
  );

  const routeFileByPath = new Map(routes.map((rt) => [rt.path, rt.file]));
  for (const apiItem of crossBoundary.apiRouteCallers) {
    const handlerFile = routeFileByPath.get(apiItem.route);
    const handlerCell = handlerFile ? `[\`${handlerFile}\`](${handlerFile})` : '_Handler_';
    const callersCell = apiItem.callers.map((c) => `[\`${c}\`](${c})`).join(', ');
    lines.push(`| **\`${apiItem.route}\`** | ${handlerCell} | ${callersCell} |`);
  }

  lines.push(
    '',
    '### 2. Supabase PostgreSQL Tables & RPC Caller Topology (AST-Extracted)',
    '',
    '| Database Entity / RPC | Kind | AST-Verified `src/` & `scripts/**/*.js` Callers |',
    '| :--- | :--- | :--- |'
  );

  for (const tp of crossBoundary.dbTouchpoints) {
    const callersCell = tp.callers.map((c) => `[\`${c}\`](${c})`).join(', ');
    lines.push(`| **\`${tp.table}\`** | PostgreSQL Table | ${callersCell} |`);
  }
  for (const rpc of crossBoundary.rpcCallers) {
    const callersCell = rpc.callers.map((c) => `[\`${c}\`](${c})`).join(', ');
    lines.push(`| **\`${rpc.rpc}\`** | \`SECURITY DEFINER\` RPC | ${callersCell} |`);
  }

  lines.push(
    '',
    '### 3. Cross-Layer Storage Keys, Caches & SSR Cookies (AST-Extracted)',
    '',
    '| Storage Key / Cookie / DB | Zustand Persist Store | AST-Verified Writers | AST-Verified Readers |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const st of crossBoundary.storageKeyBindings) {
    const persistCell =
      st.persistedBy.length > 0
        ? st.persistedBy.map((f) => `[\`${f}\`](${f})`).join(', ')
        : '_None_';
    const fallbackIoLabel =
      st.persistedBy.length > 0 ? '_Managed by Persist Middleware_' : '_None_';
    const writersCell =
      st.writers.length > 0 ? st.writers.map((f) => `[\`${f}\`](${f})`).join(', ') : fallbackIoLabel;
    const readersCell =
      st.readers.length > 0 ? st.readers.map((f) => `[\`${f}\`](${f})`).join(', ') : fallbackIoLabel;
    lines.push(`| **\`${st.key}\`** | ${persistCell} | ${writersCell} | ${readersCell} |`);
  }

  lines.push(
    '',
    '### 4. CLI, AST & Security Script Dependency Matrix (`scripts/`)',
    '',
    '| Script Module | Internal `scripts/` Requires | Downstream Script Consumers | DB Tables (`.from()`) |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const sNode of scriptsGraph.nodes) {
    const sLabel = sNode.file.replace(/^scripts\//, '');
    const reqCell =
      sNode.requires.length > 0
        ? sNode.requires.map((r) => `[\`${r.replace(/^scripts\//, '')}\`](${r})`).join(', ')
        : '_Standalone_';
    const consCell =
      sNode.consumedBy.length > 0
        ? sNode.consumedBy.map((c) => `[\`${c.replace(/^scripts\//, '')}\`](${c})`).join(', ')
        : '_CLI / Workflow Entrypoint_';
    const dbCell =
      sNode.dbTables.length > 0 ? sNode.dbTables.map((t) => `\`${t}\``).join(', ') : '_None_';
    lines.push(`| [\`${sLabel}\`](${sNode.file}) | ${reqCell} | ${consCell} | ${dbCell} |`);
  }

  lines.push(
    '',
    '### 5. Source Module AST Topology Matrix (`src/`)',
    '',
    '| Module / Component | Upstream Dependencies (`_(type)_` = type-only) | Downstream Consumers (`_(type)_` = type-only) | Co-Located Test Suite | Role & Responsibilities |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  const sortedFiles = Array.from(graph.keys()).sort();
  const ambiguousBasenames = new Set(['page.tsx', 'layout.tsx', 'route.ts', 'index.ts']);
  const testSuiteSet = new Set(testHarness.testSuites || []);

  const formatModuleLabel = (fileRel) => {
    const base = path.basename(fileRel);
    if (ambiguousBasenames.has(base)) {
      return fileRel.replace(/^src\//, '');
    }
    return base;
  };

  const resolveCoLocatedTestLink = (fileRel) => {
    const baseNoExt = fileRel.replace(/\.(ts|tsx|js|jsx)$/, '');
    const candidates = [
      `${baseNoExt}.test.ts`,
      `${baseNoExt}.test.tsx`,
      `${baseNoExt}.security.test.ts`,
      `${baseNoExt}.security.test.tsx`,
    ];
    const matchedLinks = [];
    for (const cand of candidates) {
      if (testSuiteSet.has(cand)) {
        const label = ambiguousBasenames.has(path.basename(fileRel))
          ? cand.replace(/^src\//, '')
          : path.basename(cand);
        matchedLinks.push(`[\`${label}\`](${cand})`);
      }
    }
    if (matchedLinks.length > 0) {
      return matchedLinks.join(', ');
    }
    if (
      fileRel.startsWith('src/types/') ||
      fileRel === 'src/lib/gutenberg/index.ts' ||
      fileRel === 'src/lib/gutenberg/types.ts'
    ) {
      return '_Type Contract / Barrel_';
    }
    return '_Tested via Parent Suite_';
  };

  const classifyModuleRole = (fileRel) => {
    if (fileRel.endsWith('/route.ts') || fileRel.endsWith('/route.js')) return 'Server Route Handler';
    if (fileRel.endsWith('/page.tsx')) return 'App Router Page';
    if (fileRel.endsWith('/layout.tsx')) return 'App Router Layout';
    if (/src\/app\/(?:\([^)]+\)\/)?loading\.tsx$/.test(fileRel)) return 'App Loading / Splash Boundary';
    if (/src\/app\/(?:\([^)]+\)\/)?(error|global-error|not-found|global-not-found)\.tsx$/.test(fileRel)) return 'App Error / 404 Boundary';
    if (/src\/app\/(manifest|robots|sitemap)\.ts$/.test(fileRel)) return 'App Metadata Route';
    if (fileRel === 'src/app/providers.tsx') return 'Root Client Provider';
    if (fileRel.startsWith('src/app/')) return 'Server Route Utility';
    if (fileRel.startsWith('src/components/presentation/bookshelf/') || fileRel.startsWith('src/components/bookshelf/')) return 'Bookshelf Presentation Component';
    if (fileRel.startsWith('src/components/presentation/')) return 'Presentation Component';
    if (fileRel.startsWith('src/components/reader/')) return 'Focus Reader Component';
    if (fileRel.startsWith('src/components/account/')) return 'Account Hub Component';
    if (fileRel.startsWith('src/components/accolades/')) return 'Accolades & Bookplate Component';
    if (fileRel.startsWith('src/components/auth/')) return 'Authentication Component';
    if (fileRel.startsWith('src/components/compendium/')) return 'Compendium Reference Atlas Component';
    if (fileRel.startsWith('src/components/profile/')) return 'Scholar Sanctuary Component';
    if (fileRel.startsWith('src/components/pwa/')) return 'PWA Lifecycle Component';
    if (fileRel.startsWith('src/components/share/')) return 'Social Share Component';
    if (fileRel.startsWith('src/components/symposium/')) return 'Literary Symposium Component';
    if (fileRel.startsWith('src/components/layout/')) return 'Layout Component';
    if (fileRel.startsWith('src/components/motion/')) return 'Motion & Transition Primitive';
    if (fileRel.startsWith('src/components/ui/')) return 'UI Primitive';
    if (fileRel.startsWith('src/hooks/queries/')) return 'TanStack Query Hook';
    if (fileRel.startsWith('src/hooks/reader/')) return 'Reader Subsystem Hook';
    if (fileRel.startsWith('src/hooks/')) return 'Custom React Hook';
    if (fileRel.startsWith('src/stores/')) return 'Zustand State Store';
    if (fileRel.startsWith('src/lib/adapters/')) return 'Domain Schema Adapter';
    if (fileRel.startsWith('src/lib/epub/')) return 'EPUB & Rich Archive Engine';
    if (fileRel.startsWith('src/lib/gutenberg/')) return 'Gutenberg AST Engine';
    if (fileRel.startsWith('src/lib/catalog/')) return 'Catalog Provider Seam';
    if (fileRel.startsWith('src/lib/supabase/')) return 'Supabase SSR / Client Adapter';
    if (fileRel.startsWith('src/lib/')) return 'Domain Engine / Utility';
    if (fileRel.startsWith('src/config/')) return 'Configuration & Fixtures';
    if (fileRel.startsWith('src/types/')) return 'Domain Type Contract';
    if (fileRel.startsWith('src/workers/')) return 'Background Web Worker';
    if (fileRel === 'src/proxy.ts') return 'Edge Reverse Proxy';
    return 'Production Module';
  };

  const srcFileSet = new Set(graph.keys());
  for (const file of sortedFiles) {
    const data = graph.get(file);
    const label = formatModuleLabel(file);
    const typeOnlyResolvedSet = new Set(data.typeOnlyImports || []);
    const uniqueImportsMap = new Map();
    for (const rawImp of data.imports) {
      const display = rawImp.replace(/^@\//, '');
      const resolved = resolveImportPath(rawImp, file, srcFileSet);
      const isTypeOnly = Boolean(resolved && typeOnlyResolvedSet.has(resolved));
      if (!uniqueImportsMap.has(display)) {
        uniqueImportsMap.set(display, isTypeOnly);
      } else if (!isTypeOnly) {
        uniqueImportsMap.set(display, false);
      }
    }
    const importsStr =
      uniqueImportsMap.size > 0
        ? Array.from(uniqueImportsMap.entries())
            .map(([disp, isTypeOnly]) => (isTypeOnly ? `\`${disp}\` _(type)_` : `\`${disp}\``))
            .join(', ')
        : '_Root Primitive_';

    const typeOnlyConsumerSet = new Set(data.typeOnlyConsumedBy || []);
    const uniqueConsumersMap = new Map();
    for (const consumerRel of data.consumedBy) {
      const cLabel = formatModuleLabel(consumerRel);
      const isTypeOnly = typeOnlyConsumerSet.has(consumerRel);
      if (!uniqueConsumersMap.has(cLabel)) {
        uniqueConsumersMap.set(cLabel, isTypeOnly);
      } else if (!isTypeOnly) {
        uniqueConsumersMap.set(cLabel, false);
      }
    }
    const consumersStr =
      uniqueConsumersMap.size > 0
        ? Array.from(uniqueConsumersMap.entries())
            .map(([cLabel, isTypeOnly]) =>
              isTypeOnly ? `\`${cLabel}\` _(type)_` : `\`${cLabel}\``
            )
            .join(', ')
        : file.includes('page.tsx') || file.includes('route.ts') || file.includes('layout.tsx')
          ? '_App Route Entry_'
          : '_Direct Root Consumer_';

    const coLocatedTestLink = resolveCoLocatedTestLink(file);
    const roleTitle = classifyModuleRole(file);

    lines.push(
      `| [\`${label}\`](${file}) | ${importsStr} | ${consumersStr} | ${coLocatedTestLink} | ${roleTitle} |`
    );
  }

  for (const harnessNode of harnessAstDeps) {
    const hLabel = harnessNode.file.replace(/^src\//, '');
    const hImports = Array.from(new Set(harnessNode.imports.map((i) => i.replace('@/', ''))));
    const hImportsStr =
      hImports.length > 0 ? hImports.map((i) => `\`${i}\``).join(', ') : '_Root MSW Fixtures_';
    const hConsumers = Array.from(new Set(harnessNode.consumedBy.map((c) => formatModuleLabel(c))));
    const hConsumersStr =
      harnessNode.file === 'src/test/setup.ts'
        ? '_JSDOM Vitest Bootstrap (`vitest.config.mts` · `255` suites)_'
        : harnessNode.file === 'src/test/setup-node.ts'
          ? '_Pure-Node Vitest Bootstrap (`vitest.config.mts` · `99` suites)_'
          : harnessNode.file === 'src/test/factories.ts'
            ? '_Shared Across Vitest Suites (`src/test/factories.ts`)_'
            : hConsumers.length > 0
              ? hConsumers.map((c) => `\`${c}\``).join(', ')
              : '_Test Suite Bootstrap_';
    const hTestLink =
      harnessNode.file === 'src/mocks/handlers.ts'
        ? resolveCoLocatedTestLink(harnessNode.file)
        : harnessNode.file === 'src/mocks/server.ts' && testSuiteSet.has('src/mocks/handlers.test.ts')
          ? '[`handlers.test.ts`](src/mocks/handlers.test.ts)'
          : harnessNode.file === 'src/test/setup-node.ts'
            ? '_Bootstraps 99 Pure-Node Suites_'
            : harnessNode.file === 'src/test/factories.ts'
              ? '_Shared Fixture Factories_'
              : '_Bootstraps 255 JSDOM Suites_';
    const hRoleTitle =
      harnessNode.file === 'src/mocks/handlers.ts'
        ? 'MSW v3 Mock Handlers & Fixtures'
        : harnessNode.file === 'src/mocks/server.ts'
          ? 'MSW v3 Node Server Instance'
          : harnessNode.file === 'src/test/setup-node.ts'
            ? 'Pure-Node Vitest & MSW Bootstrap'
            : harnessNode.file === 'src/test/factories.ts'
              ? 'Typed Zero-Any Test Fixture Factories'
              : 'Vitest JSDOM & MSW Bootstrap';

    lines.push(
      `| [\`${hLabel}\`](${harnessNode.file}) | ${hImportsStr} | ${hConsumersStr} | ${hTestLink} | ${hRoleTitle} |`
    );
  }

  switchBucket('integrationsFailureOps');
  lines.push(
    '## ⚡ Data Pulling & Caching Strategy',
    '',
    '1. **Authoritative Supabase Catalog & Bundled Curated Fallback**: Primary search queries execute against dedicated Supabase PostgreSQL (`public.books`) using full-text GIN search (~1–2s catalog responses, <50ms single-book lookups), falling back cleanly to the bundled Curated Archive (`src/lib/catalog/curated-fallback.ts`) when Supabase is unconfigured without external third-party catalog REST dependencies, unconditionally enforcing `copyright=false`.',
    '2. **Unified Visible Telemetry & Zero-CLS Radar**: `StickyCatalogToolbar.tsx` (`CatalogTelemetryBadge.tsx`) renders a unified Zero-CLS API connectivity, latency, and archive query telemetry pill with locked geometry (`min-w-[72px] sm:min-w-[78px]`) supporting 4 states (Online Idle `ms`/`s`, Active Querying with micro-spinner and pulse `•••`, Pending Measure, and Offline), paired with a collision-aware compact popover card that automatically flips upwards when docked at the hero fold or downwards when stuck at the top, complete with touch tap-toggle interaction and provider telemetry across Bookarium DB (`supabase`) and Archive Cache (`cache`).',
    '3. **Customizable Batch Sizing**: Readers can dynamically toggle batch sizes (`Show: [8 | 16 | 24 | 32]`) without page reloads.',
    '4. **Multi-Tier Vercel Edge CDN Caching, Geographic Vary Partitioning, Tag Invalidation & Cloudflare R2 Cover Proxy**: Public API and clean crawler asset routes offload >99% of repeat traffic to the Vercel Global Edge CDN with route-specific TTLs, minimal `Vary` keys, and instant post-ingestion, R2-delete/overwrite, or manual `Vercel-Cache-Tag` purging (`scripts/purge-vercel-cache.js` calling `POST https://api.vercel.com/v1/edge-cache/dangerously-delete-by-tags` at the end of live CI syncs, conditionally after `r2-sync.yml`, or selectively via `.github/workflows/cache-purge.yml`): `/api/books?pool=quotes` caches the 48-volume 2-spread rotating quote pool for `12h` (`max-age=3600, s-maxage=43200, swr=604800, Vary: Accept-Encoding`, `Vercel-Cache-Tag: quotes`, normalized to `GLOBAL` country); `/api/books` caches 10-column catalog searches (and `?ids=...&has_quotes=true`) for `24h` (`max-age=300, s-maxage=86400, swr=604800, Vary: x-vercel-ip-country, Accept-Encoding` + opt-in `cf-ipcountry`, `Vercel-Cache-Tag: catalog` or `catalog,quotes`); `/api/books/taxonomies` caches weekly pre-aggregated Reading Lists, Categories, and Top Authors for `24h` (`max-age=3600, s-maxage=86400, swr=604800, Vary: Accept-Encoding`, `Vercel-Cache-Tag: catalog`); `/api/books?include_restricted_metadata=true` caches explicit bibliographic metadata batches for `7d` (`max-age=86400, s-maxage=604800, swr=2592000, Vary: Accept-Encoding`, normalized to `GLOBAL`, `Vercel-Cache-Tag: catalog` or `catalog,quotes` when `has_quotes=true`); `/api/books/translations` caches FRBR work clusters for `7d` (`max-age=86400, s-maxage=604800, swr=2592000, Vary: x-vercel-ip-country, Accept-Encoding` + opt-in `cf-ipcountry`, `Vercel-Cache-Tag: translations`); `/api/books/content` plain text & `type=epub|html_zip` archives (`Vercel-Cache-Tag: book-content`, legacy `type=card` retired) and `/og/books/[file]` (`untagged`, `CORP: cross-origin`, with Edge-cached `307` canonical redirects via `og-card-renderer.ts` for malformed `?s=` tokens) cache for `24h` (`max-age=86400, s-maxage=86400, swr=604800`, collapsing `Vary` to `Accept-Encoding` on `Life+100`-cleared classics via `jurisdiction-gate.ts` and keeping `x-vercel-ip-country, Accept-Encoding` on borderline works); both `/api/books/content?type=cover` and crawler-allowed `/covers/[file]` cache private Cloudflare R2 cover images (`covers/<id>.jpg`, `404`/`503 no-store` on miss/outage, `Vercel-Cache-Tag: covers`) for `30d` (`max-age=2592000, s-maxage=2592000, swr=2592000`); and `/api/profiles/card` caches OpenGraph scholar sanctuary cards at the Edge for `24h` (`s-maxage=86400, swr=604800`) with `24h` browser `max-age=86400` on confirmed `public` profiles and `1h` browser `max-age=3600` on isolate-cached neutral `ADR-033` fallbacks (`503 no-store` on temporary DB unavailability, `profile-card-render.ts`, `CORP: cross-origin`, `Vary: Accept-Encoding`, backed by `300s` `createOptionalDataCache` and Edge-cached `307` canonical redirects on malformed `?s=`), complemented by 24h Edge ISR on all 13 `(public)` discovery hubs (`revalidate = 86400`) and 24h `unstable_cache` across `/read/[id]` metadata, R2 `HEAD` cover probes, and the top-1,000 dynamic `sitemap.ts`.',
    '5. **Jurisdictional Copyright Gatekeeping & Bibliographic Preservation**: The streaming route (`/api/books/content`) intercepts requests from non-US jurisdictions, verifying author/translator death years against Berne/local terms and returning `HTTP 451 Unavailable For Legal Reasons` for protected titles. Concurrently, the catalog pipeline supports `includeRestrictedMetadata=true` for explicit IDs, ensuring personal collections (Notebook, Bookmarks) and reader error screens display authentic bibliographic citations (titles, authors, subjects) without opening prohibited full-text streams.',
    `6. **Multi-Tier Content Streaming & Private Cloudflare R2 Hosting (Zero Runtime PG Fallback)**: Plain text and rich fallback archives are served on-demand from Tier 0 (\`bookContentLruCache\`: ${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h TTL / ${runtimeSpec.caches.maxCachedBooks}-book lazy plain-text in-memory LRU cache preventing repeated R2 reads across jurisdictions) and Tier 1 (private Cloudflare R2 \`books/<id>.txt.gz\`, \`books/<id>.epub\` \`[MAX_R2_ARCHIVE_BYTES = ${runtimeSpec.r2.maxArchiveMb} MiB, PK magic-byte verified, ${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s stream timeout]\`, and \`books/<id>.html.zip\` streamed via AWS SigV4 with fail-closed \`404 + availableFormat\` / \`503\` unconfigured / \`502\` upstream responses, zero Supabase \`books.content\` queries, and zero runtime PG fallback) with in-flight promise coalescing (\`inFlightR2Fetches\`) and a ${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h contributor metadata cache.`,
    `7. **Native IndexedDB Offline Cache & Device Quota**: Explicitly human-downloaded unabridged plain-text volumes and binary archives (\`archiveBlob\` for \`epub\` / \`html_zip\`) are stored locally in browser IndexedDB (\`offline_books\`, bounded by \`offlineStorageLimitMb\` defaulting to \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` via \`OfflineStorageLimitError\`) for 100% offline access (opening a volume online never auto-caches book bodies), with client-side jurisdictional protection preventing illicit cross-border reading.`,
    `8. **Fault-Isolated Weekly Catalog Synchronization, Checkpointed \`rsync\` R2 Delta Assets & R2-Only Quotes**: Project Gutenberg's official \`rdf-files.tar.bz2\` and \`pg_catalog.csv.gz\` feeds (\`78,000+\` public domain titles) are acquired strictly via multi-host \`rsync\` (\`ftp.ibiblio.org\` -> \`aleph.gutenberg.org\` \`::gutenberg-epub/feeds/\` via \`scripts/lib/gutenberg-rsync.js\` with preflight \`--list-only\` freshness ranking, \`--progress\` telemetry, and \`< 64 KB/s\` throttle failover past \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\`) via GitHub Actions (\`.github/workflows/catalog-sync.yml\`) or \`npm run catalog:sync\`, preserving cached/DB \`copyright: true\` flags and deferring unverified brand-new rows on RDF outages (\`reconcileBatchWithoutRdfRights\`), diffing all 78,000+ rows in RAM against \`gutenberg-catalog-cache.json.gz\` (~39 MB/week read egress saved), and chaining fault-isolated (\`continue-on-error: true\` + end-of-job outcome checks) Cloudflare R2 delta sync (\`scripts/sync-r2-assets.js\` via targeted multi-host \`rsync\` with \`assertValidR2ConfigIfPresent\`, read-fail state protection + remote union merge + \`try ... finally\` checkpoints, Pass 3 \`RICH_FALLBACK_BATCH_SIZE = ${runtimeSpec.cli.r2RichFallbackBatchSize}\`, bounded concurrency \`${runtimeSpec.r2.defaultPutConcurrency}\`, mid-batch budget checks, and conditional \`covers\`/\`book-content\` purge tags), post-R2 \`--reconcile-formats\` patching before the secret-free \`publish-cache\` job publishes the snapshot, Wikidata translations (\`${Math.round(runtimeSpec.cli.wikidataSparqlTimeoutMs / 1000)}s\` timeout + bisected FK-safe retries), strict R2-only quotes (\`sync-featured-quotes.js --source=r2 --diff-file=quote-diff.json\`), and \`if: always()\` Edge cache purging.`,
    '',
    '---',
    '',
    '## 🌍 External Integration & Boundary Contracts Map',
    '',
    'Bookarium enforces strict boundary isolation, anti-SSRF hostname validation, and zero-`\'unsafe-inline\'` production `script-src` Content-Security-Policy on `/(.*)` and all `(app)` routes (per-request `\'nonce-...\' \'strict-dynamic\'` via `src/lib/csp.ts`, path-scoped `publicIsrCspHeader` strictly on zero-auth `(public)` ISR discovery hubs, `worker-src \'self\' blob:`, `connect-src`, `img-src`, `style-src`, `font-src`) across every outbound and inbound external integration:',
    '',
    '### 1. External Integration Topology Diagram',
    '',
    '```mermaid',
    'flowchart LR',
    '    subgraph BookariumRuntime ["Bookarium Execution Tiers"]',
    `        BrowserTier["🖥️ Browser Client\\n(React 19 SPA, Service Worker ${swMeta.versionLabel}, IndexedDB)"]`,
    `        EdgeTier["⚡ Vercel Edge & Serverless (${runtimeSpec.vercel.region})\\n(src/proxy.ts, /api/books/**, /api/profiles/card, /covers/[file], /og/books/[file], /auth/callback)"]`,
    '        CLITier["🛠️ GitHub Actions & Node.js CLI\\n(catalog-sync.yml, r2-sync.yml, r2-content-scan.yml, catalog-tag-sync.yml, translations-sync.yml, quotes-sync.yml, cache-purge.yml)"]',
    '    end',
    '',
    '    subgraph ExternalSystems ["External Public Domain & Cloud Infrastructure"]',
    '        CloudflareR2[("☁️ Cloudflare R2 Private Bucket\\n(https://{account}.r2.cloudflarestorage.com • AWS SigV4)")]',
    '        SupaDB[("⚡ Supabase PostgreSQL & PostgREST\\n(https://*.supabase.co/rest/v1/*)")]',
    '        SupaAuth["🔐 Supabase Auth & Cloudflare Turnstile\\n(https://*.supabase.co/auth/v1/* • challenges.cloudflare.com)"]',
    '        GutenbergMirrors["📚 Official PG rsync Hosts (CLI Only)\\n(ftp.ibiblio.org ↔ aleph.gutenberg.org)"]',
    '        GutenbergFeeds["📦 Gutenberg Catalog Feeds (rsync-Only)\\n(rdf-files.tar.bz2 & pg_catalog.csv.gz)"]',
    '        WikidataAPI["🌍 Wikidata SPARQL Endpoint\\n(https://query.wikidata.org/sparql)"]',
    '        VercelCacheAPI["🧹 Vercel Edge Cache Purge API\\n(invalidate-by-tags default • --hard-delete)"]',
    '        VercelRUM["📊 Vercel Edge Telemetry\\n(vitals.vercel-insights.com • Build-Time Fonts)"]',
    '    end',
    '',
    '    BrowserTier -->|"Anon JWT + RLS (7-Store Sync)"| SupaDB',
    '    BrowserTier -->|"Session / OAuth / Password Auth"| SupaAuth',
    '    BrowserTier -.->|"Cookie-less Web Vitals"| VercelRUM',
    '    EdgeTier -->|"AWS SigV4 Private R2 GetObject (Covers, .txt.gz, .epub & .html.zip + HEAD)"| CloudflareR2',
    '    EdgeTier -->|"Primary Catalog & FRBR Lookups"| SupaDB',
    '    EdgeTier -->|"PKCE / OTP Code Exchange"| SupaAuth',
    '    CLITier <-->|"AWS SigV4 List/Put/Delete & R2-First Quotes"| CloudflareR2',
    '    CLITier -->|"Bulk Upsert (Service Role / Anon)"| SupaDB',
    '    CLITier -->|"Weekly RDF + CSV Stream"| GutenbergFeeds',
    '    CLITier -.->|"Targeted rsync --files-from (CLI Only)"| GutenbergMirrors',
    '    CLITier -->|"Weekly P2034/P407 FRBR Query"| WikidataAPI',
    '    CLITier -.->|"Post-Sync & Manual Tag Invalidation (VERCEL_API_TOKEN)"| VercelCacheAPI',
    '```',
    '',
    '### 2. External Integration Contracts, Timeouts & Security Matrix',
    '',
    '| External System / Endpoint | Initiating Layer | Protocol & Auth Mechanism | Timeout & Rate-Limit Policy | Security, Anti-SSRF & Policy Guardrails | Primary Adapter Module |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    `| **Cloudflare R2 Private S3 API (\`https://<account>.r2.cloudflarestorage.com\`)** | \`/api/books/content\` (\`type=cover\`, text/\`txt.gz\`, & \`type=epub|html_zip\` via \`useRichBookArchive\`), \`/covers/[file]\`, \`/read/[id]\` HEAD, + CI \`sync-r2-assets.js\`, \`scan-r2-content.js\` & \`sync-featured-quotes.js\` | HTTPS AWS Signature V4 (\`AWS4-HMAC-SHA256\`, \`REGION=auto\`; Read-Only token in Vercel / Read-Write bucket token in GitHub Secrets) | \`${Math.round(runtimeSpec.r2.defaultTimeoutMs / 1000)}s\` plain-text \`AbortController\` (\`R2_DEFAULT_TIMEOUT_MS\`), \`${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s\` archive stream idle timeout (\`R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS\`), \`8s\` cover fetch (\`cover-asset.ts\`), & \`4s\` SSR HEAD probe (\`headR2CoverExists\`); mode-scoped \`bookCoverRateLimiter\` (\`${runtimeSpec.rateLimits.bookCover}/min\`) & \`bookContentRateLimiter\` (\`${runtimeSpec.rateLimits.bookContent}/min\`); bounded parallel CI \`PutObject\` concurrency (\`DEFAULT_R2_PUT_CONCURRENCY = ${runtimeSpec.r2.defaultPutConcurrency}\`) & read scan concurrency (\`DEFAULT_SCAN_CONCURRENCY = ${runtimeSpec.cli.scanDefaultConcurrency}\`) + per-item \`--max-minutes\` checks | Zero \`NEXT_PUBLIC_*\` exposure, strict \`assertValidR2ConfigIfPresent\` partial/malformed config fail-fast (exit \`0\` only when all 4 \`R2_*\` unset), \`isAllowedR2EndpointUrl\`, \`redirect: 'manual'\`, read-fail & remote-merge \`_meta/r2-sync-state.json.gz\` checkpointing, \`copyright !== true\` upload ban & \`MIN_ACTIVE_CATALOG_FOR_PRUNE = ${runtimeSpec.cli.r2MinActiveForPrune.toLocaleString('en-US')}\` delete guard, conditional \`covers\`/\`book-content\` Edge purge tags, \`MAX_R2_BOOK_BYTES\` (\`${runtimeSpec.r2.maxBookMb} MB\`), \`MAX_R2_ARCHIVE_BYTES\` (\`${runtimeSpec.r2.maxArchiveMb} MiB\` w/ \`PK\\x03\\x04\` magic-byte validation across \`fetchR2BookArchiveStream\` / \`headR2AvailableArchiveFormat\`), & \`MAX_R2_COVER_BYTES\` (\`${runtimeSpec.r2.maxCoverMb} MB\`) caps | [\`src/lib/r2-client.ts\`](src/lib/r2-client.ts), [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), [\`scripts/lib/r2-sigv4.js\`](scripts/lib/r2-sigv4.js), [\`scripts/sync-r2-assets.js\`](scripts/sync-r2-assets.js), [\`scripts/scan-r2-content.js\`](scripts/scan-r2-content.js), [\`scripts/sync-featured-quotes.js\`](scripts/sync-featured-quotes.js) |`,
    `| **Supabase PostgREST (\`https://*.supabase.co/rest/v1\`)** | Browser Client, Edge Routes & CLI | HTTPS REST • \`NEXT_PUBLIC_SUPABASE_ANON_KEY\` (RLS JWT) or CLI \`SUPABASE_SERVICE_ROLE_KEY\` | 60s healthcheck TTL + 1 server cold retry on non-\`57014\` errors + \`2.5s\`/\`1.5s\`/\`4s\` PostgREST abort timeouts; \`anon: 3s\` / \`authenticated: 8s\` \`statement_timeout\`; CLI adaptive halving | All ${dbCatalog.tables.length} tables enforce \`ENABLE ROW LEVEL SECURITY\`; CSP \`connect-src https://*.supabase.co\`; \`sanitizeSupabaseUrl\` | [\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts), [\`src/lib/supabase/client.ts\`](src/lib/supabase/client.ts) |`,
    '| **Supabase Auth & Turnstile (`https://*.supabase.co/auth/v1`, `challenges.cloudflare.com`)** | Browser Client, `src/proxy.ts` & `/auth/callback` | HTTPS PKCE Code Exchange, Token-Hash OTP & Turnstile `captchaToken` (`exchangeCodeForSession`, `verifyOtp`) | Document & `/account*` Edge SSR cookie refresh (`updateSession` with sanitized `User-Agent` forwarding & `bookarium-client-ip-sync` stamping on rotated tokens, bypassing public `rsc=1` & prefetch routes) + client `checkInitialUser` / `fetchProfile` (`auth-profile-sync.ts`) coalescing + visible-tab (`60s`), `visibilitychange`, & `online` `verifyActiveSessionValidity` revocation checks; 60s email resend cooldown | Open-redirect sanitization (`sanitizeRedirectPath`, `resolveCanonicalAuthOrigin`, `stripRecoveryFromRedirectPath`); fail-closed JWT `amr` & single-use recovery verification (`verifyPasswordRecoverySession`, `isRecoverySessionAmrVerified`) + cross-device `recovery_cross_device` routing; browser IP/UA origin reconciliation (`reconcileClientSessionOrigin`); shared `TurnstileChallengePanel` / `TurnstileWidget` CAPTCHA (`AuthModal`, `EmailSentView`, `AccountDeleteModal`, `/auth/confirm-deletion`, & `/account` security cards) & Honeypot bot guard; OWASP current-password re-auth (`auth-credentials-actions.ts`) | [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts), [`src/lib/auth-recovery.ts`](src/lib/auth-recovery.ts), [`src/lib/auth-profile-sync.ts`](src/lib/auth-profile-sync.ts), [`src/lib/auth-credentials-actions.ts`](src/lib/auth-credentials-actions.ts), [`src/components/auth/AuthModal.tsx`](src/components/auth/AuthModal.tsx), [`src/components/auth/TurnstileChallengePanel.tsx`](src/components/auth/TurnstileChallengePanel.tsx), [`src/components/auth/TurnstileWidget.tsx`](src/components/auth/TurnstileWidget.tsx), [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts), [`src/lib/supabase/server.ts`](src/lib/supabase/server.ts) |',
    '| **Gutenberg Catalog Archives (`rdf-files.tar.bz2` & `pg_catalog.csv.gz`)** | Node.js CLI & GitHub Actions (`catalog-sync.yml`) | `rsync`-only `::gutenberg-epub/feeds/` (`ftp.ibiblio.org` -> `aleph.gutenberg.org`, `--list-only` freshness check + `--progress` ticker + `< 64 KB/s` throttle failover) & `tar -xOjf` / `zlib.createGunzip` | Weekly Sunday `02:17 UTC` schedule + manual `rsync_host` (`auto\\|aleph\\|ibiblio`); exact expected-byte truncation, HTML leading-byte outage rejection & non-zero `tar`/`rsync` fail-closed guards | Allowlisted rsync hosts & feed filenames (`RSYNC_HOSTS`, `isAllowedRsyncFeedFile`, `resolveFeedRsyncRemoteSpec`, `rankFeedHostsByFreshness`), wire `SHA-256` digest computation + `$GITHUB_STEP_SUMMARY` transport logging, `.sha256`-verified (`timingSafeEqual`) in-RAM `gutenberg-catalog-cache.json.gz` diffing (retained under `--update-existing`), RDF-outage copyright verification & new-book deferral (`reconcileBatchWithoutRdfRights`), extracts `<dcterms:rights>` & 30-day `download_count`, computes `max_author_death_year`, updates `public.catalog_taxonomies`, and emits `quote-diff.json` | [`scripts/sync-gutenberg-catalog.js`](scripts/sync-gutenberg-catalog.js) & [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js) |',
    `| **Wikidata SPARQL (\`https://query.wikidata.org/sparql\`)** | Node.js CLI & GitHub Actions (\`catalog-sync.yml\` Step 3 & on-demand \`translations-sync.yml\`) | HTTPS GET SPARQL JSON (\`P2034\` Gutenberg ID + \`P407\` Language) | Weekly Sunday \`02:17 UTC\` sequential pipeline (\`catalog-sync.yml\`) + manual \`workflow_dispatch\`; \`${Math.round(runtimeSpec.cli.wikidataSparqlTimeoutMs / 1000)}s\` socket/request timeout (\`WIKIDATA_SPARQL_TIMEOUT_MS\`) | 5 Pipeline Blockers & 7 Hardening Defenses; offline snapshot fallback (\`scripts/data/wikidata-translations-cache.json\`); strict retry-hardened FK pre-check + bisected upsert retries | [\`scripts/ingest-translations.js\`](scripts/ingest-translations.js) |`,
    '| **Vercel Edge Cache Purge API (`https://api.vercel.com/v1/edge-cache/invalidate-by-tags` default SWR / `dangerously-delete-by-tags` `--hard-delete`)** | GitHub Actions & Node.js CLI (`catalog-sync.yml`, `r2-sync.yml`, `translations-sync.yml`, `quotes-sync.yml`, `cache-purge.yml`) | HTTPS POST JSON (`{ tags, target }`, `16` tags/request max) • Bearer `VERCEL_API_TOKEN`, `?projectIdOrName=VERCEL_PROJECT_ID`, optional `&teamId=VERCEL_TEAM_ID` | Bounded retries (`0..5`, default `2`) on `429`/`5xx`/network faults honoring `Retry-After`; clean `exit 0` skip when secrets unset or zero-diff | Validated purge target (`production`/`preview`), trimmed deduplicated tags (`catalog`, `quotes`, `translations`, `covers`, `book-content`, `book:<id>`, `cover:<id>`), secret-safe redacted error reporting, `$GITHUB_STEP_SUMMARY` ledger | [`scripts/purge-vercel-cache.js`](scripts/purge-vercel-cache.js) |',
    '| **Self-Hosted Google Fonts & Vercel Edge Telemetry** | Root Layouts (`src/app/(app)/layout.tsx`, `src/app/(public)/layout.tsx`), `PublicShellClient.tsx` & Providers (`src/app/providers.tsx`) | Build-Time Bundled WOFF2 (`next/font/google`), Edge WAF Security Logs & Cookie-Free Beacon (`@vercel/analytics/next` WebDriver-filtered, `@vercel/speed-insights` `sampleRate={0.1}`) | Local origin cache + 24h ephemeral request hash (IP + UA + daily salt); non-blocking async beacon | Zero external Google Font hosts in CSP (`style-src \'self\' \'unsafe-inline\'`, `font-src \'self\' data:`, `worker-src \'self\' blob:`, per-request `\'nonce-...\' \'strict-dynamic\'` on `(app)` + path-scoped `publicIsrCspHeader` on `(public)`); zero advertising/tracking cookies under ePrivacy Art. 5(3) + GDPR Art. 6(1)(f) WAF disclosure | [`src/app/(app)/layout.tsx`](<src/app/(app)/layout.tsx>), [`src/app/(public)/layout.tsx`](<src/app/(public)/layout.tsx>), [`src/components/layout/PublicShellClient.tsx`](src/components/layout/PublicShellClient.tsx), [`src/app/providers.tsx`](src/app/providers.tsx), [`src/lib/csp.ts`](src/lib/csp.ts), [`next.config.ts`](next.config.ts) |',
    '',
    '---',
    '',
    '## 🛡️ Failure Modes, Circuit Breakers & Retry Topology',
    '',
    'Every network, storage, compute, and database dependency in Bookarium is protected by a multi-tier circuit breaker, fallback provider, or self-healing mechanism so the reading experience never crashes:',
    '',
    '### 1. Multi-Tier Failover & Self-Healing Decision Diagram',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph CatalogResilience ["1. Catalog Search Resilience Cascade"]',
    '        CatReq["Catalog Query (/api/books)"] --> SupaHealth{"Supabase Configured &\\n60s Healthcheck OK?"}',
    '        SupaHealth -->|"Yes"| SupaQuery["Query public.books (GIN + B-Tree)"]',
    '        SupaHealth -->|"No / Unconfigured"| CuratedServer["Bundled Curated Fallback\\n(curated-fallback.ts • 27 Classics)"]',
    '        SupaQuery -->|"Transient DB Error"| DbError503["HTTP 503 No-Store Error Telemetry"]',
    '        DbError503 -->|"Navigator Offline"| OfflineCat["Adaptive Offline Catalog (useOfflineCatalogFallback.ts)\\nServes IndexedDB Volumes or CatalogOfflineView.tsx"]',
    '        CuratedServer -->|"Navigator Offline"| OfflineCat',
    '    end',
    '',
    '    subgraph ContentResilience ["2. Book Content & Cover Streaming Resilience Cascade"]',
    '        TxtReq["Open Volume (/read/[id]) or Load Cover"] --> IDBCheck{"Cached in Browser\\nIndexedDB?"}',
    '        IDBCheck -->|"Hit (0ms)"| RenderReader["Render Instantaneously Offline"]',
    '        IDBCheck -->|"Miss (Text / Cover)"| R2Check{"R2_* Env Vars\\nConfigured?"}',
    '        R2Check -->|"Yes"| FetchR2["Tier 1: Cloudflare R2 (.txt.gz / .epub / .html.zip / .jpg)\\n404 + availableFormat on Miss -> Dark Typographic Cover"]',
    '        FetchR2 -->|"200 OK"| RenderReader',
    '        R2Check -->|"No (Unconfigured)"| Fail503["Fail Closed (HTTP 503 Text / 404 Cover)\\nZero Runtime PG Fallback"]',
    '    end',
    '',
    '    subgraph ComputeAndSync ["3. Worker Compute & Cloud Outbox Resilience"]',
    '        WorkerTask["Parse Gutenberg Plain Text"] --> WorkerAlive{"Web Worker Thread\\nAvailable?"}',
    '        WorkerAlive -->|"Yes"| OffThread["Off-Thread AST Segmentation (gutenberg.worker.ts)"]',
    '        WorkerAlive -->|"Crash / Unsupported"| MainThread["Synchronous useMemo Main-Thread Fallback"]',
    '        OutboxMut["Offline Shelf / Progress Mutation"] --> OutboxOnline{"Navigator Online?"}',
    '        OutboxOnline -->|"Offline"| OutboxQueue["Queue localStorage Outbox + Tombstones"]',
    '        OutboxOnline -->|"Online Reconnect"| OutboxReplay["coalesceInFlightByUser -> Replay Cloud Sync"]',
    '    end',
    '',
    '    subgraph AuthResilience ["4. Password Recovery & Session Revocation Resilience"]',
    '        RecLink["Open Reset Link or /account?recovery=true"] --> PkceCheck{"Same-Device PKCE\\nVerifier Present?"}',
    '        PkceCheck -->|"Mismatch"| CrossNotice["/?auth_notice=recovery_cross_device | deletion_cross_device\\nOpens AuthModal Notice"]',
    '        PkceCheck -->|"Session Verified"| AmrCheck{"verifyPasswordRecoverySession\\nSigned AMR + 3600s TTL + Unused?"}',
    '        AmrCheck -->|"Spoofed / Expired / Consumed"| StripRec["clearRecoveryParamInUrl &\\nEnforce Current Password"]',
    '        SessCheck["Visible Tab, Focus, Sync & Boot\\n(verifyActiveSessionValidity / verifyActiveCloudSession)"] --> SessState{"400/401/403 Revoked or\\nCleared Auth Cookie?"}',
    '        SessState -->|"Yes (Revoked or Cookie Cleared)"| LocalWipe["resetClientAuthState (PENDING_STORE_CLEANUP\\nPre-Null Store Wipe, Preserve offline_books)"]',
    '        SessState -->|"Offline or 5xx"| KeepSess["Preserve Local Session Until Online"]',
    '    end',
    '```',
    '',
    '### 2. Comprehensive Failure Mode, Degraded-State & Self-Healing Matrix',
    '',
    '| Failure Scenario / Fault Domain | Detection Mechanism | Circuit-Breaker / Retry Policy | Automatic Fallback / Self-Healing Action | User-Facing Experience |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **1. Supabase Unconfigured or Temporarily Unhealthy** | `isSupabaseConfigured()` & 60s healthcheck in [`src/lib/catalog/supabase-provider.ts`](src/lib/catalog/supabase-provider.ts) | `60,000ms` healthcheck circuit-breaker TTL avoids repeated failing DB probes | Routes unconfigured `/api/books` searches cleanly to bundled [`src/lib/catalog/curated-fallback.ts`](src/lib/catalog/curated-fallback.ts) (`source: "cache"`, `no-store`) and fails closed with `HTTP 503` on transient configured DB outages | Unconfigured local previews browse curated classics offline; live DB outages report honest recoverable states. |',
    '| **2. `/api/books` Gateway Timeout or Transient `503`/`504`** | `CatalogRequestError` & `isStatementTimeoutError` (`SQLSTATE 57014` -> `HTTP 504`) in [`src/lib/catalog/supabase-provider.ts`](src/lib/catalog/supabase-provider.ts) & [`src/hooks/queries/useBooks.ts`](src/hooks/queries/useBooks.ts) | Bounded `15,000ms` `AbortController` + `shouldRetryCatalogQuery` failing fast with zero retries on `504`, aborts, `400`, and `429` (1 retry reserved for transient `503`/network drops) + `CatalogTelemetryBadge` error radar | Surfaces recoverable Retry state cleanly in `BookGrid` and degrades to IndexedDB volumes (`useOfflineCatalogFallback.ts`) when offline | Eliminates duplicate `57014` retry storms, third-party outages, and silent data corruption while keeping cached reading uninterrupted. |',
    `| **3. Missing R2 Cover / Unconfigured or Unavailable R2 Text/Archive (\`!isR2Configured()\`)** | Status check in [\`src/lib/r2-client.ts\`](src/lib/r2-client.ts), [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts) & [\`src/app/covers/[file]/route.ts\`](src/app/covers/[file]/route.ts) | Strict \`404\` on all R2 cover (\`type=cover\`, \`/covers/[file]\`) and text/archive misses (\`headR2AvailableArchiveFormat\` populates \`availableFormat\` on \`.txt.gz\` \`404\`; \`cancelUnreadBody\` closes rejected bodies; \`request.signal\` + \`${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s\` archive stream idle abort; \`503\` unconfigured / \`502\` upstream R2 error; zero runtime PG fallback); SSR SEO layouts gate \`/covers/<id>.jpg\` behind cached \`headR2CoverExists\` | Missing covers flip \`useOfflineCoverImage\` directly to \`imageError = true\` rendering dark typographic cover cards and fall back SEO Schema.org \`image\` to static \`/og/site.png\` with zero \`404\` image crawls or Satori CPU; unconfigured local environments fall back cleanly to IndexedDB downloaded volumes (\`useOfflineBooks\`) while \`epub\`/\`html_zip\` fallback books route cleanly to \`useRichBookArchive\` | Covers fail visibly to crisp typographic cards with zero external hotlinking or SEO \`404\` schema images; fallback \`.epub\`/\`.html.zip\` editions read & convert cleanly without runtime Project Gutenberg requests. |`,
    '| **4. Missing or `"Anonymous"` Author Lifespans** | `isPlaceholderAuthor()` & `!hasAuthorLifespans()` in [`src/lib/book-metadata.ts`](src/lib/book-metadata.ts) | 2-Tier server LRU ([`src/app/api/books/content/metadata-cache.ts`](src/app/api/books/content/metadata-cache.ts) via `bounded-lru.ts`) + client [`src/hooks/useCollectionAutoHeal.ts`](src/hooks/useCollectionAutoHeal.ts) | Resolves lifespans via Supabase -> `FEATURED_HERO_BOOKS` + multi-pool `normalizeAuthorWithLifespans()` / `resolveBestAuthorListFromPools()` and back-fills IndexedDB (`patchOfflineBookAuthors`) & Zustand stores | Prevents false `HTTP 451` blocks and heals legacy saved/offline volumes automatically without external API calls. |',
    '| **5. Global & Jurisdictional Copyright Restriction (`HTTP 451`)** | `isBookPublicDomainInJurisdiction()` in [`src/lib/copyright-engine.ts`](src/lib/copyright-engine.ts) | Global `copyright === true` gate (US + non-US) plus deterministic Berne (`Life+70`, `Life+80`, `Life+100`, Art. 7bis, Art. 2(3)) evaluation | Blocks streaming and card/text delivery (`HTTP 451`, cached `24h` per country via `s-maxage=86400`), excludes `copyright: true` from catalog/quotes/translations, and renders `CopyrightNoticeBanner` on saved restricted works | Clear global/territorial legal notice with public-domain unlock year where applicable; personal collection citations keep titles/authors. |',
    `| **6. Complete Device Offline State (\`navigator.onLine = false\`)** | \`useSyncExternalStore\` in [\`src/hooks/useNetworkStatus.ts\`](src/hooks/useNetworkStatus.ts) & [\`public/sw.js\`](public/sw.js) | Instantaneous 0ms transition; Service Worker \`${swMeta.versionLabel}\` intercepts \`/read/*\` & App Shell routes | [\`src/hooks/useOfflineCatalogFallback.ts\`](src/hooks/useOfflineCatalogFallback.ts) serves IndexedDB volumes in Catalog; uncached books dim with \`Not Downloaded\` badges | Downloaded volumes read & search 100% offline; uncached triggers cleanly disable with clear offline guidance. |`,
    '| **7. Web Worker Initialization or Runtime Error** | `worker.onerror` or `Worker === undefined` in [`src/hooks/reader/useGutenbergParserWorker.ts`](src/hooks/reader/useGutenbergParserWorker.ts) | Automatic fallback on worker construction failure or `worker.onerror` | Executes `parseGutenbergChapters` & `calculateVolumePageSpread` synchronously via `useMemo` on the main thread | Focus Reader segments chapters and renders pages smoothly even in restricted WebViews. |',
    '| **8. Font-Size or Viewport Reflow Shifting Bookmark Line** | `useRowBookmarkController` (`attemptedBookmarkLayout` / `resolvedBookmarkSpan`) & `resolveTextRowSpanInElement` in [`src/hooks/reader/useRowBookmarkController.ts`](src/hooks/reader/useRowBookmarkController.ts) & [`src/lib/reader-bookmark-geometry.ts`](src/lib/reader-bookmark-geometry.ts) | Canonical text-span matching (`findCanonicalTextSpan`) + binary-searched DOM `Range` client rects | Re-anchors `bookmarkRow` to the exact sentence (`bookmarkText`) across font sizes (`12px–36px`) and column widths | Reader silk bookmark and scroll position stay locked to the exact passage across devices and display tweaks. |',
    `| **9. Concurrent Multi-Tab, Strict-Mode Mount, Catalog Burst or Offline Cloud Sync Mutations** | \`inFlightInitialUserCheck\` + \`authTransitionSeq\` (\`useAuthStore\`), \`createUserSyncController\` / \`coalesceInFlightByUser\` (across \`sync-utils.ts\` and store sync engines), \`inFlightAllFellowAnnotationSyncs\` / \`inFlightBookFellowAnnotationSyncs\` in [\`src/lib/fellow-marginalia-sync.ts\`](src/lib/fellow-marginalia-sync.ts), \`outboxFlushController\` & \`bookshelfSyncController\` in [\`src/lib/bookshelf-outbox.ts\`](src/lib/bookshelf-outbox.ts), and per-key \`inFlight\` Promise coalescing in [\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) | Per-user active Promise identity reuse (\`p1 === p2\`), \`MAX_DIRTY_RERUNS\`-bounded mid-flight \`dirty*Users\` follow-up passes (\`onDirtyCapped\` cooldown invalidation in \`sync-primitives.ts\`), SQLSTATE \`22*\`/\`23*\` permanent poison-pill outbox eviction, surgical entity-scoped failure rollbacks preserving concurrent updates & completed deletes (\`useFellowshipStore\`), \`PASSIVE_SYNC_COOLDOWN_MS\` (\`${Math.round(runtimeSpec.hooks.passiveSyncCooldownMs / 1000)}s\` mount/token), \`lastSyncTimeRef\` (\`${Math.round(runtimeSpec.hooks.visibilitySyncCooldownMs / 1000)}s\` \`visibilitychange\` cooldown), \`2,000ms\` \`reading_progress\` debounce, \`5,000ms\` \`symposium_sessions\` debounce, & \`flushAllPendingWritesBeforeSignOut\` pre-sign-out flush | Deduplicates overlapping catalog/DB/marginalia queries and mount/token-refresh/tab-focus syncs, flushes dirty edits & debounced writes across all 7 synced stores prior to sign-out, queues offline mutations in \`localStorage\` outboxes with tombstones, applies fail-closed surgical optimistic rollbacks, & replays cleanly on \`online\` | Zero duplicate Supabase queries, zero lost mid-debounce edits on sign-out, zero duplicate shelf items, and zero phantom social invites, clobbered concurrent updates, or resurrected deleted books/circles. |`,
    '| **10. CLI Sync Timeout (`57014`), Hung SPARQL, Feed Throttle / Rsync Fault, RDF Outage, or R2 State Fault** | Error/code inspection in [`scripts/sync-gutenberg-catalog.js`](scripts/sync-gutenberg-catalog.js), [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js), [`scripts/ingest-translations.js`](scripts/ingest-translations.js), [`scripts/sync-r2-assets.js`](scripts/sync-r2-assets.js), & [`scripts/sync-featured-quotes.js`](scripts/sync-featured-quotes.js) | Sticky catalog write chunks (`100 -> 50 -> 25`), `rsync` `--list-only` freshness ranking (`ftp.ibiblio.org` ↔ `aleph.gutenberg.org`) + `< 64 KB/s` throttle failover past `45s` + operand-guarded multi-host retries (`assertSafeRsyncOperand`, `--`, `isRsyncTransportError`), `6 GiB`/`2 MiB` RDF streaming limits + `tarProc.kill()`, pre-read `stat.size` & per-pass `--max-size=` bounds, `45s` `WIKIDATA_SPARQL_TIMEOUT_MS`, bisected `upsertTranslationBatchesWithRetry` (`250 -> 25` transient / `1` non-transient) + fail-closed `filterValidCatalogBookIds`, & failure-ratio exit gates (`shouldFailR2SyncRun`, `shouldFailFeaturedQuotesRun`) | Verifies exact archive byte count & HTML guards before Supabase writes; preserves cached/DB `copyright: true` flags and defers brand-new unverified rows via `reconcileBatchWithoutRdfRights` during RDF outages; protects `_meta/r2-sync-state.json.gz` via read-fail guards + union merges + `try ... finally` checkpoints; falls back to `wikidata-translations-cache.json` cleanly | Weekly 78,000-book catalog, R2 asset deltas, quotes, and translations recover deterministically without silent copyright downgrades or corrupted cooldowns. |',
    '| **11. Edge Quote Pool Gateway Unavailable (`GET /api/books?pool=quotes` -> `HTTP 503`)** | `!result` when `queryOptions.pool === "quotes"` in [`src/app/api/books/route.ts`](src/app/api/books/route.ts) & [`src/hooks/queries/useBooks.ts`](src/hooks/queries/useBooks.ts) | Returns `503` with `Cache-Control: no-store, max-age=0` (never falling back to unquoted fallback data or poisoning Edge CDN cache) | `fetchQuoteEnrichedBooks` cascades from Edge `/api/books?pool=quotes` -> Direct Client Supabase -> `localStorage` (`bookarium-quote-enriched-books-v1`) -> Static Curated Anthology (`FEATURED_HERO_BOOKS` & `LITERARY_QUOTES`) | 3D Hero Book, Classic of the Day, and Words That Shaped Humanity render authentic literary quotes with zero empty states or text swaps. |',
    '| **12. Cross-Device PKCE Reset / Deletion Link or Spoofed / Expired / Replayed `?recovery=true`** | PKCE exchange error with `isRecoveryRedirectPath(next)` / `isConfirmDeletionRedirectPath(next)` in [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts) & [`src/lib/auth-recovery.ts`](src/lib/auth-recovery.ts) (`isRecoverySessionAmrVerified`, `readConsumedRecoverySentAt`) | Strict `3600s` recovery TTL + `10s` clock skew; cross-tab single-use `bookarium-consumed-recovery` (`localStorage` 2h TTL + memory) check before honoring `recovery` | Routes PKCE misses to `/?auth_notice=recovery_cross_device` (opening `AuthModal` in `forgot_password`) or `/?auth_notice=deletion_cross_device` (opening `AuthModal` with same-browser deletion guidance); `verifyPasswordRecoverySession()` refreshes `getUser()` and invokes `clearRecoveryParamInUrl` when unverified, expired, or consumed | Cross-device reset and deletion links provide clear same-browser/resubmit guidance, while spoofed or stale `/account?recovery=true` tabs fail closed to `Current Password` re-auth. |',
    '| **13. Remotely Revoked Session, Cleared Auth Cookie, Interrupted Reload Cleanup, or AWS `18.x` IP Attribution** | [`src/stores/useAuthStore.ts`](src/stores/useAuthStore.ts) (`verifyActiveSessionValidity`, `verifyActiveCloudSession`, `resetClientAuthState` & `reconcileClientSessionOrigin`) + `STORAGE_KEYS.PENDING_STORE_CLEANUP` wired in [`src/app/providers.tsx`](src/app/providers.tsx), [`src/lib/sync-utils.ts`](src/lib/sync-utils.ts) & [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts) | Coalesced `10,000ms` cooldown on `online`/`visible` focus and `60,000ms` visible-only interval (`verifyActiveSessionValidity`), pre-sync cookie check (`verifyActiveCloudSession`), & boot marker scan (`initializeAuth`) | Tears down local state atomically via coalesced `resetClientAuthState` (`scope: "local"`, finishing `clearLocalUserStores({ wipeDeviceStorage: false })` before committing `user: null`) on `400/401/403 session_not_found` or cleared cookies (`!session && !hasSupabaseAuthCookie()`), stamps/flushes `bookarium-pending-store-cleanup` on reload (preserving guest & offline `offline_books`), and reconciles `bookarium-client-ip-sync` (`maxAge=120`) + `sanitizeForwardedUserAgent` | Revoked sessions and expired/cleared auth cookies reset cleanly with zero stranded bookshelf/favorites/notes behind `user: null`, surviving offline drops & reloads while attributing real browser IP/UA cleanly. |',
    '| **14. Post-Sync Vercel Edge Cache Purge Transient Fault, Downstream Chain Error, or Unset Secrets** | `parsePurgeCliArgs` & `purgeVercelEdgeCache` in [`scripts/purge-vercel-cache.js`](scripts/purge-vercel-cache.js) paired with `continue-on-error: true` + `if: always()` in `catalog-sync.yml` & `--purge-tags-file` across `r2-sync.yml` | Bounded retry backoff (`maxRetries: 2` default, `0..5`) on `429` (`Retry-After`), `5xx`, and network faults; fault-isolated downstream chaining (`r2_sync`, `trans_sync`, `quotes_sync`) with final `Verify Downstream Step Outcomes` check | Exits cleanly (`exit 0`) with a skip notice when `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` are unset; still purges succeeded upstream tags (`catalog,quotes,translations[,covers,book-content]`) when one sibling step fails; recovers selectively via manual `.github/workflows/cache-purge.yml` | Forks and keyless CI runs complete without errors, while live deployments invalidate stale data, cover, and plain-text Edge tags automatically or on demand. |',
    `| **15. Oversized / Malformed Rich Archive or Exceeded Device Offline Storage Cap** | \`parseRichArchive()\` (\`MAX_ARCHIVE_COMPRESSED_BYTES = ${runtimeSpec.r2.maxArchiveMb} MiB\`, \`${runtimeSpec.epub.maxUnpackedMb} MiB\` unpacked, \`${runtimeSpec.epub.maxEntryCount.toLocaleString('en-US')}\` entries, \`500\` \`MAX_ARCHIVE_SPINE_ITEMS\`) in [\`src/lib/epub/epub-reader.ts\`](src/lib/epub/epub-reader.ts), \`useRichBookArchive\` + \`offline-storage.ts\` (\`offlineStorageLimitMb\`, \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\` default) | Pre-decompression \`fflate\` filter rejects zip bombs, stored-entry size mismatches, duplicate entries, Windows drive paths, & traversals before inflating; namespace-scoped DOM sanitizer + raster magic-byte sniffing reject unsafe SVG/HTML tags & blobs; \`verifyLocalBookCopyrightAccess\` enforces \`HTTP 451\` locally; & \`saveOfflineBook\` pre-checks \`offlineStorageLimitMb\` (\`OfflineStorageLimitError\`) & origin quota before saving \`archiveBlob\` | Unpacks safely via namespace-scoped \`DOMParser\` JSX allowlist, skips unsupported non-prose SVG/MathML tags cleanly, revokes extracted \`blob:\` URLs on unmount, blocks jurisdiction-protected local archives fail-closed, and prompts reader quota controls on \`OfflineStorageLimitError\` | Oversized, restricted, or hostile EPUB/HTML-ZIP files fail cleanly with actionable errors and zero XSS or IndexedDB quota corruption. |`,
    '',
    '---',
    '',
    '## 🚀 Deployment, Edge Caching & Operational Topology',
    '',
    '> **Infrastructure & Hosting Reference**: For the end-to-end **Infrastructure-to-User communication topology** (secret isolation, Edge CDN vs. direct RLS paths), `Mode 0`–`Mode 2` deployment profiles, Free vs. Paid provider quotas, and hard platform coding guardrails, see [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md).',
    '',
    `### 1. Edge Routing, Regional Compute Pinning (\`${runtimeSpec.vercel.region}\`) & Autonomous Cron Topology`,
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph GlobalClients ["Global Reader Devices"]',
    '        Client["🌍 Browser / Installed PWA\\n(Desktop, Tablet, Mobile)"]',
    '    end',
    '',
    '    subgraph VercelEdgeNetwork ["Vercel Global Edge Network (PoPs Worldwide)"]',
    '        EdgeProxy["🛡️ src/proxy.ts, src/lib/csp.ts & next.config.ts\\n• Scanner Fast-404, 24-Bot 403 & Geo-IP Extraction (x-vercel-ip-country)\\n• Strict 128-bit Nonce CSP on (app) Routes + Path-Scoped (public) ISR CSP\\n• Excludes /api/books/content & 6 (public) Hub Prefixes • 7 OWASP Headers"]',
    `        EdgeCDN["⚡ Vercel Edge CDN SWR Cache\\n• Vercel-Cache-Tag: catalog, quotes, translations, covers, book-content, book:{id}, cover:{id}, book-og\\n• Multi-tier SWR caching (12h quotes • 24h catalog/text/archive/OG • 7d translations • 30d covers; see Diagram 13)"]`,
    '    end',
    '',
    `    subgraph USCompute ["Pinned EU-West Compute & Data Region (Dublin — ${runtimeSpec.vercel.region})"]`,
    `        Serverless["⚙️ Next.js Serverless Functions (vercel.json: ${runtimeSpec.vercel.region}, /api/**/*.ts maxDuration: ${runtimeSpec.vercel.apiMaxDurationSec}s; /translations, /covers, /og/books, /auth/callback: 15s)\\n• / • /genres* • /collections* • /authors* • /eras* • /popular* • /languages/* • /api/books* • /api/profiles/card • /covers/[file] • /og/* • /auth/callback\\n• In-Memory ${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h Metadata LRU (${runtimeSpec.caches.maxMetadataCacheEntries.toLocaleString('en-US')} entries), ${runtimeSpec.caches.maxCachedBooks}-Book Text LRU & Rate Limiters"]`,
    `        SupabaseUS[("🗄️ Supabase PostgreSQL (Co-Located eu-west-1 • anon: 3s / auth: 8s)\\n• ${dbCatalog.tables.length} RLS Tables • ${dbCatalog.indexes.length} B-Tree/GIN Indexes • ${dbCatalog.functions.length} Functions / Guards")]`,
    '        CloudflareR2US[("☁️ Cloudflare R2 Private Bucket\\n(Zero-Egress covers/*.jpg, books/*.txt.gz, *.epub & *.html.zip)")]',
    '        GutenbergUS["🏛️ Official PG rsync Hosts\\n(ftp.ibiblio.org ↔ aleph.gutenberg.org • CLI Only)"]',
    '    end',
    '',
    '    subgraph GitHubOps ["GitHub Actions Autonomous CI/CD & Data Operations (see Diagram 8 for 11-Workflow Matrix)"]',
    '        QualityOps["🛡️ Quality, Security & Release Gates\\n(ci.yml • codeql.yml • dependency-review.yml • release.yml)"]',
    '        DataSyncOps["🕒 Catalog, R2, Translation & Quote Pipelines\\n(catalog-sync.yml • r2-sync.yml • translations-sync.yml • quotes-sync.yml)"]',
    '        UtilityOps["🔍 Tag Refresher, R2 Content Scan & Edge Purge\\n(catalog-tag-sync.yml • r2-content-scan.yml • cache-purge.yml)"]',
    '        GitHubRepo[("📦 GitHub Repo & Releases\\n(master • v* Tags • catalog-cache Release)")]',
    '    end',
    '',
    '    Client --> EdgeProxy',
    '    EdgeProxy --> EdgeCDN',
    '    EdgeCDN -->|"Cache Miss / Revalidate"| Serverless',
    '    Serverless <-->|"<50ms Co-Located Query"| SupabaseUS',
    '    Serverless <-->|"AWS SigV4 Private Reads"| CloudflareR2US',
    '    QualityOps -->|"Gates PRs, SARIF & v* Releases"| GitHubRepo',
    '    DataSyncOps -->|"Upserts Catalog, FRBR & Quotes"| SupabaseUS',
    '    DataSyncOps -->|"Official Feeds & Assets (rsync)"| GutenbergUS',
    '    DataSyncOps <-->|"R2 Delta Sync & Strict R2 Quotes"| CloudflareR2US',
    '    DataSyncOps -.->|"SWR invalidates mutated tags (book:{id}/cover:{id} surgical)"| EdgeCDN',
    '    UtilityOps -->|"Advances catalog-cache Snapshot Tag"| GitHubRepo',
    '    UtilityOps -.->|"Read-Only R2 Content Integrity Scan"| CloudflareR2US',
    '    UtilityOps -.->|"Selective Manual Edge Tag Purge"| EdgeCDN',
    '```',
    '',
    '### 2. Multi-Tier Caching, Supabase Egress Shielding & Cloudflare R2 Cover/Text Serving',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph L1_L2_Client ["L1 & L2: Browser Memory, LocalStorage & IndexedDB"]',
    `        L1Query["L1: TanStack Query & Virtual Page LRU\\n• Windowed Sub-Pages (8/16 books in 0ms) & Aligned ${runtimeSpec.caches.bookContentCacheTtlMin}m Text staleTime/gcTime\\n• Country-Keyed Translations & ${runtimeSpec.caches.maxPaginationCacheEntries}-Entry Paginated Slice Cache"]`,
    `        L2Local["L2A: localStorage Persistent Caches\\n• bookarium-quote-enriched-books-v1 (${runtimeSpec.queryLimits.defaultQuotePoolLimit}-book 2-spread pool • ${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h TTL)\\n• bookarium-extracted-passages-v1 (${runtimeSpec.caches.maxExtractedPassages}-book dynamic quotes • ${runtimeSpec.caches.extractedPassagesTtlDays}d LRU, read-only reuse, useHasMounted() SSR-safe)"]`,
    `        L2IDB["L2B: IndexedDB (${runtimeSpec.caches.offlineDbName} v${runtimeSpec.caches.offlineDbVersion}) & SW (${swMeta.cacheName})\\n• Human-Downloaded offline_books (.txt + archiveBlob, ${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB cap) + cover_cache LRU (${runtimeSpec.caches.maxCachedCovers} covers / ${runtimeSpec.caches.coverCacheTtlDays}d TTL)\\n• 0ms SPA Memory Cache + force-cache HTTP Warming -> /covers/{id}.jpg (R2)"]`,
    '    end',
    '',
    '    subgraph L3_VercelEdge ["L3: Vercel Global Edge CDN & Asset Proxy Cache"]',
    `        EdgeQuotePool["GET /api/books?pool=quotes\\n• max-age=${runtimeSpec.routeCache.booksQuotePool.maxAge}, s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge} (${Math.round(runtimeSpec.routeCache.booksQuotePool.sMaxAge / 3600)}h), swr=${runtimeSpec.routeCache.booksQuotePool.swr}\\n• Vercel-Cache-Tag: quotes (purged on sync)\\n• Vary: Accept-Encoding (Global Shared) • ~44 KB/day Egress"]`,
    `        EdgeCatalog["GET /api/books (10-Col Catalog) & /api/books/taxonomies\\n• max-age=${runtimeSpec.routeCache.booksSearch.maxAge}, s-maxage=${runtimeSpec.routeCache.booksSearch.sMaxAge} (${Math.round(runtimeSpec.routeCache.booksSearch.sMaxAge / 3600)}h), swr=${runtimeSpec.routeCache.booksSearch.swr}\\n• Vercel-Cache-Tag: catalog or catalog,quotes\\n• Vary: ${runtimeSpec.routeCache.translations.vary} (/api/books) / Accept-Encoding (/taxonomies)"]`,
    `        EdgeDeepQuotes["GET /api/books?include_restricted_metadata=true (7d Metadata Lookup)\\n• max-age=${runtimeSpec.routeCache.booksLookup.maxAge}, s-maxage=${runtimeSpec.routeCache.booksLookup.sMaxAge} (${Math.round(runtimeSpec.routeCache.booksLookup.sMaxAge / 86400)}d), swr=${runtimeSpec.routeCache.booksLookup.swr}\\n• Vercel-Cache-Tag: catalog or catalog,quotes • Vary: Accept-Encoding • ~99% Edge Hit Rate"]`,
    `        EdgeTranslations["GET /api/books/translations\\n• max-age=${runtimeSpec.routeCache.translations.maxAge}, s-maxage=${runtimeSpec.routeCache.translations.sMaxAge} (${Math.round(runtimeSpec.routeCache.translations.sMaxAge / 86400)}d), swr=${runtimeSpec.routeCache.translations.swr}\\n• Vercel-Cache-Tag: translations • Vary: ${runtimeSpec.routeCache.translations.vary}"]`,
    `        EdgeTextCard["GET /api/books/content (Text [ReadableStream UTF-8], EPUB/HTML-ZIP — No type=card) & /og/books/[file]\\n• max-age=${runtimeSpec.routeCache.contentCard.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCard.sMaxAge} (${Math.round(runtimeSpec.routeCache.contentCard.sMaxAge / 3600)}h), swr=${runtimeSpec.routeCache.contentCard.swr} (+ 307 Canonical ?s= Redirect • /og/site.png Static 7d)\\n• Vercel-Cache-Tag: book-content,book:{id} / book-og,book:{id} • Life+100 Vary: Accept-Encoding Collapse"]`,
    `        EdgeCoverProxy["GET /covers/[file] & /api/books/content?type=cover\\n• max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge} (${Math.round(runtimeSpec.routeCache.contentCover.sMaxAge / 86400)}d), swr=${runtimeSpec.routeCache.contentCover.swr}\\n• Vercel-Cache-Tag: covers • Vary: Accept-Encoding • Strict R2 (404 on miss)"]`,
    `        EdgeProfileCard["GET /api/profiles/card (Scholar OG PNG • 307 Canonical ?s= Redirect)\\n• Public: max-age=${runtimeSpec.routeCache.profileCardPublic.maxAge}, s-maxage=${runtimeSpec.routeCache.profileCardPublic.sMaxAge} (${Math.round(runtimeSpec.routeCache.profileCardPublic.sMaxAge / 3600)}h), swr=${runtimeSpec.routeCache.profileCardPublic.swr}\\n• Isolate-Cached Neutral Fallback: max-age=${runtimeSpec.routeCache.profileCardNeutral.maxAge} (${Math.round(runtimeSpec.routeCache.profileCardNeutral.maxAge / 3600)}h), s-maxage=${runtimeSpec.routeCache.profileCardNeutral.sMaxAge} (${Math.round(runtimeSpec.routeCache.profileCardNeutral.sMaxAge / 3600)}h) + 300s Data Cache • Vary: Accept-Encoding"]`,
    '    end',
    '',
    `    subgraph L4_Serverless ["L4: Pinned EU-West (${runtimeSpec.vercel.region}) Serverless / globalThis Caches"]`,
    `        MetaLRU["metadata-cache.ts, jurisdiction-gate.ts & bounded-lru.ts (globalThis LRU)\\n• ${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h TTL / ${runtimeSpec.caches.maxMetadataCacheEntries.toLocaleString('en-US')}-Book Lifespan LRU (pre-warmed by book-hydrator.ts)\\n• Jurisdictional HTTP 451 Gatekeeper + Life+100 Global-PD Vary Collapse"]`,
    `        TextLRU["bookContentLruCache & og-card-renderer.ts (globalThis BoundedLruCache)\\n• ${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h TTL / ${runtimeSpec.caches.maxCachedBooks}-Book Text LRU (<= ${(runtimeSpec.caches.maxCacheableBookChars / 1000000).toFixed(1)}M chars) + __bookariumBookCardPngLru\\n• Concurrent R2 & Satori Promise Coalescing (coalesceInFlight)"]`,
    `        HealthCache["supabase-provider.ts & book-hydrator.ts (globalThis LRUs)\\n• ${Math.round(runtimeSpec.queryLimits.catalogCacheTtlMs / 60000)}m / ${runtimeSpec.queryLimits.maxCatalogCacheEntries}-Entry Catalog & Translation LRUs + 500-Entry 10m clientBookHydrationCache\\n• JurisdictionRule-Keyed Search, Global Quote Pool & HTTP 503 no-store Guard"]`,
    `        SsrRouteCaches["SSR Home, 24h (public) ISR Hubs, Reader, Profile & Sitemap Caches (unstable_cache 24h + globalThis LRUs)\\n• server-data-cache.ts: Unified bookarium-reader-book-v3 (0 negative writes), Top-${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')} Sitemap, SSR Home & (public) ISR Hubs\\n• __bookariumServerMetadataCache, Taxonomy Lookup Maps & 5m TTL __bookariumConfirmedNotFoundIds\\n• __bookariumServerProfileCache (${runtimeSpec.caches.profileCacheTtlMin}m TTL / ${runtimeSpec.caches.maxProfileCacheEntries}-Entry Public Handle LRU)"]`,
    '    end',
    '',
    '    subgraph L5_Origins ["L5: Primary Origins (Supabase PostgreSQL & Cloudflare R2)"]',
    `        SupaOrigin[("🗄️ Supabase PostgreSQL (public.books & book_translations)\\n• (select auth.uid()) InitPlan RLS & ${dbCatalog.indexes.length} B-Tree/GIN Indexes\\n• PostgREST quote0:quotes->0, quote1:quotes->1 Slicing")]`,
    '        R2Origin[("☁️ Cloudflare R2 Private Storage\\n(covers/{id}.jpg • books/{id}.txt.gz • .epub • .html.zip • AWS SigV4)")]',
    '    end',
    '',
    '    L1Query -->|"Miss"| L2Local',
    '    L1Query -->|"Offline / Saved"| L2IDB',
    '    L2Local -->|"12h Expired"| EdgeQuotePool',
    '    L1Query -->|"Catalog Search"| EdgeCatalog',
    '    L1Query -->|"Open 3D Book / Preview"| EdgeDeepQuotes',
    '    L1Query -->|"Language / Editions"| EdgeTranslations',
    '    L1Query -.->|"SSR Route Nav (/, /genres*, /collections*, /authors*, /eras*, /popular*, /languages*, /read/[id], /u/[username])"| SsrRouteCaches',
    '    SsrRouteCaches -->|"ISR 24h / Profile Cache Miss"| SupaOrigin',
    '    L1Query -.->|"Social OG Card / Scholar Avatar"| EdgeProfileCard',
    '    EdgeProfileCard -->|"Miss (Public Profile / Neutral Fallback)"| SupaOrigin',
    '    L2IDB -->|"Uncached Text / Archive"| EdgeTextCard',
    '    L2IDB -->|"Uncached Cover"| EdgeCoverProxy',
    '    EdgeQuotePool -->|"Miss (2x/day Global)"| HealthCache',
    '    EdgeCatalog -->|"Miss (24h per Query)"| HealthCache',
    '    EdgeDeepQuotes -->|"Miss (7d per Book)"| HealthCache',
    '    EdgeTranslations -->|"Miss (7d per Work)"| HealthCache',
    '    HealthCache --> SupaOrigin',
    '    EdgeTextCard -->|"Miss"| MetaLRU',
    '    MetaLRU --> TextLRU',
    '    TextLRU -->|"Tier 1: Strict Private R2 .txt.gz, .epub & .html.zip (Zero PG Fallback)"| R2Origin',
    '    EdgeCoverProxy -->|"Strict R2 Cover (404 on miss)"| R2Origin',
    '```',
    '',
    '### 3. 5-Layer Caching & TTL Hierarchy Matrix',
    '',
    '| Cache Layer | Storage / Execution Location | Cached Artifacts & Scope | TTL & Eviction Policy | Partitioning & Consistency Key |',
    '| :--- | :--- | :--- | :--- | :--- |',
    `| **L1: Browser In-Memory** | TanStack React Query v5 (\`QueryClient\`), \`book-hydrator.ts\` (\`clientBookHydrationCache\`), & \`pagination.ts\` | Windowed catalog sub-pages, 10m / 500-entry \`clientBookHydrationCache\`, predictive next-page prefetches, aligned \`${runtimeSpec.caches.bookContentCacheTtlMin}m\` \`useBookContent\` & \`useRichBookArchive\` (\`staleTime\` & \`gcTime\`), \`effectiveCountry\`-keyed translations, and paginated chapter slices (revoking raster \`blob:\` URLs cleanly on volume change/unmount) | Session memory (\`staleTime\`, aligned \`gcTime\`, 10m / 500 LRU + \`clearPaginationCache()\`) | Query keys scoped by \`['books', params, effectiveCountry]\`, \`['book-content', canonicalUrlKey, bookId, effectiveCountry]\`, \`['rich-book-archive', bookId, format, effectiveCountry]\`, \`['db-book-translations', currentBookId, effectiveCountry]\`, & \`['ast-book-translations', currentBookId, searchQuery, effectiveCountry]\` |`,
    `| **L2: Browser Persistent** | \`localStorage\` (${stores.length - 1} persisted stores incl. \`bookshelfViewMode\` + \`offlineStorageLimitMb\` + \`bookarium-quote-enriched-books-v1\` + \`bookarium-extracted-passages-v1\`), \`IndexedDB\` (\`${runtimeSpec.caches.offlineDbName}\` v${runtimeSpec.caches.offlineDbVersion}: \`offline_books\` + \`cover_cache\`), \`CacheStorage\` (\`${swMeta.cacheName}\`) | User collections/outboxes, unabridged \`.txt\` & binary \`archiveBlob\` (\`epub\`/\`html_zip\`) offline volumes enforced against device-local \`offlineStorageLimitMb\` (\`OfflineStorageLimitError\`, default \`${runtimeSpec.stores.defaultOfflineStorageLimitMb} MiB\`), ${runtimeSpec.queryLimits.defaultQuotePoolLimit}-volume (\`DEFAULT_QUOTE_POOL_LIMIT = ${runtimeSpec.queryLimits.defaultQuotePoolLimit}\`) rotating quote pool (\`${Math.round(runtimeSpec.queryLimits.quotePoolCacheTtlMs / 3600000)}h\` fresh), read-only \`>= 3\`-spread reuse of ${runtimeSpec.caches.extractedPassagesTtlDays}-day \`bookarium-extracted-passages-v1\` (\`${runtimeSpec.caches.maxExtractedPassages}\` books max), single-tx dual-store \`getOfflineBookCover\` + \`{ cache: "force-cache" }\` R2-backed cover LRU (\`${runtimeSpec.caches.maxCachedCovers}\` covers max, \`${runtimeSpec.caches.coverCacheTtlDays}d\` TTL via \`offline-storage.ts\`), and PWA App Shell (\`${swMeta.cacheName}\`) | Persistent across restarts; device \`maxStorageBytes\` pre-check & origin quota safety in \`saveOfflineBook\`; \`${runtimeSpec.caches.coverCacheTtlDays}d\` TTL / \`${runtimeSpec.caches.maxExtractedPassages}\` passage & \`${runtimeSpec.caches.maxCachedCovers}\` cover LRU bounds; SW \`activate\` prunes old caches | Origin-locked; IndexedDB texts & \`archiveBlob\` editions verified against active jurisdiction on read |`,
    `| **L3: Vercel Edge CDN** | Global Edge PoP HTTP Cache (\`Cache-Control\` & \`Vercel-Cache-Tag\`) | \`GET /api/books\` (\`max-age=${runtimeSpec.routeCache.booksSearch.maxAge}, s-maxage=${runtimeSpec.routeCache.booksSearch.sMaxAge}, swr=${runtimeSpec.routeCache.booksSearch.swr}\` country-filtered search & plain \`?ids=...&has_quotes=true\`, tag \`catalog\`/\`catalog,quotes\`; \`max-age=${runtimeSpec.routeCache.booksQuotePool.maxAge}, s-maxage=${runtimeSpec.routeCache.booksQuotePool.sMaxAge}, swr=${runtimeSpec.routeCache.booksQuotePool.swr}\` \`?pool=quotes\`, tag \`quotes\`; \`max-age=${runtimeSpec.routeCache.booksLookup.maxAge}, s-maxage=${runtimeSpec.routeCache.booksLookup.sMaxAge}, swr=${runtimeSpec.routeCache.booksLookup.swr}\` strictly \`include_restricted_metadata=true\`, tag \`catalog\`/\`catalog,quotes\`); \`GET /api/books/taxonomies\` (\`max-age=3600, s-maxage=86400, swr=604800\`, tag \`catalog\`; \`?author_slug=\` \`s-maxage=300\` on real authors with \`stats: null\` / \`s-maxage=86400\` on populated or missing slugs); \`GET /api/books/content\` (decompressed UTF-8 text & \`epub\`/\`html_zip\`, legacy \`type=card\` retired) & \`/og/books/[file]\` (\`max-age=${runtimeSpec.routeCache.contentCard.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCard.sMaxAge}, swr=${runtimeSpec.routeCache.contentCard.swr}\`, tag \`book-content\` on text & archives) + static \`public/og/site.png\` (\`max-age=86400, s-maxage=604800, swr=86400\`); \`GET /covers/[file]\` & \`/api/books/content?type=cover\` (\`max-age=${runtimeSpec.routeCache.contentCover.maxAge}, s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}\`, tag \`covers\`); \`GET /api/profiles/card\` (\`max-age=${runtimeSpec.routeCache.profileCardPublic.maxAge}, s-maxage=${runtimeSpec.routeCache.profileCardPublic.sMaxAge}, swr=${runtimeSpec.routeCache.profileCardPublic.swr}\` public / \`max-age=${runtimeSpec.routeCache.profileCardNeutral.maxAge}, s-maxage=${runtimeSpec.routeCache.profileCardNeutral.sMaxAge}, swr=${runtimeSpec.routeCache.profileCardNeutral.swr}\` neutral); \`/translations\` (\`max-age=${runtimeSpec.routeCache.translations.maxAge}, s-maxage=${runtimeSpec.routeCache.translations.sMaxAge}, swr=${runtimeSpec.routeCache.translations.swr}\`, tag \`translations\`); 13 \`(public)\` ISR discovery hubs (\`revalidate=86400\`, \`MAX_HUB_PAGE = 2\`); & \`/sitemap.xml\` (\`revalidate=86400\`, top \`${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')}\` IDs + bounded hubs) | ${Math.round(runtimeSpec.routeCache.booksQuotePool.sMaxAge / 3600)}h fresh (Quote Pool); ${Math.round(runtimeSpec.routeCache.contentCard.sMaxAge / 3600)}h fresh / ${Math.round(runtimeSpec.routeCache.contentCard.swr / 86400)}d SWR (Catalog, Taxonomies, \`(public)\` ISR Hubs, Content & Archives, \`HTTP 451\`, \`/og/books/[file]\`, & \`/api/profiles/card\`); 7d CDN (\`/og/site.png\` static PNG); ${Math.round(runtimeSpec.routeCache.contentCover.sMaxAge / 86400)}d browser+Edge / ${Math.round(runtimeSpec.routeCache.contentCover.swr / 86400)}d SWR (Covers \`/covers/[file]\` & \`type=cover\`); ${Math.round(runtimeSpec.routeCache.translations.sMaxAge / 86400)}d fresh (\`include_restricted_metadata=true\` & Translations); instant CI \`dangerously-delete-by-tags\` purge | \`Vary: Accept-Encoding\` (Quote Pool, Taxonomies, Restricted-Metadata, \`type=cover\`, \`/covers/[file]\`, \`/og/site.png\`, \`/api/profiles/card\`, & \`Life+100\`-cleared \`/content\` + \`/og/books/[file]\`) / \`Vary: ${runtimeSpec.routeCache.translations.vary}\` (Catalog, \`/translations\`, & borderline works) |`,
    `| **L4: Serverless & \`globalThis\` Caches** | Node.js Serverless Instance (\`${runtimeSpec.vercel.region}\`) & Next.js Data Cache | Contributor lifespans via \`BoundedLruCache\` / \`getSharedBookMetadataCache\` ([\`src/app/api/books/content/metadata-cache.ts\`](src/app/api/books/content/metadata-cache.ts) + \`bounded-lru.ts\`), ${runtimeSpec.caches.maxCachedBooks}-book text LRU (\`__bookariumContentLruCache\`), 5m / 8-entry \`__bookariumTaxonomiesCache\` & 5m / 64-entry \`__bookariumAuthorStatsCache\` ([\`src/app/api/books/taxonomies/route.ts\`](src/app/api/books/taxonomies/route.ts)), Satori OG PNG caches (\`__bookariumBookCardPngLru\` in \`og-card-renderer.ts\`, & \`__bookariumNeutralScholarCardBytes\` in \`profile-card-render.ts\`) & in-flight \`coalesceInFlight\` coalescing ([\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), \`cover-asset.ts\`, \`jurisdiction-gate.ts\`, & \`asset-renders.ts\`), ${Math.round(runtimeSpec.queryLimits.catalogCacheTtlMs / 60000)}m / ${runtimeSpec.queryLimits.maxCatalogCacheEntries}-entry global Quote Pool & \`jurisdictionRule\`-normalized catalog/translations LRUs + 60s healthcheck, 24h \`__bookariumTranslationIndexCache\` / \`bookarium-translation-index-v1\` (\`tags: ['translations']\`, \`10,000\`-row cap eliminating per-ID \`book_translations\` misses in \`resolveBookTranslationClusterEditions\`), \`createOptionalDataCache\` 24h \`unstable_cache\` across unified \`/read/[id]\` \`bookarium-reader-book-v3\` (book+cover+rawTranslations, zero negative-ID writes), SSR \`/\`, \`(public)\` ISR hubs & top-${runtimeSpec.cli.sitemapTopBooksLimit.toLocaleString('en-US')} \`sitemap.ts\`, and \`globalThis\` SSR anchors \`__bookariumServerMetadataCache\` / \`5m\` TTL \`__bookariumConfirmedNotFoundIds\` / taxonomy lookup maps ([\`src/app/(app)/read/[id]/reader-layout-utils.ts\`](<src/app/(app)/read/[id]/reader-layout-utils.ts>)) + \`__bookariumServerProfileCache\` ([\`src/app/(app)/u/[username]/profile-layout-utils.ts\`](<src/app/(app)/u/[username]/profile-layout-utils.ts>)) | \`${Math.round(runtimeSpec.queryLimits.catalogCacheTtlMs / 60000)}m\` / \`${runtimeSpec.queryLimits.maxCatalogCacheEntries}\` entries (Catalog & Translations LRUs); \`24h\` / \`10,000\`-row cap (\`bookarium-translation-index-v1\`); \`5m\` / \`8\` entries (\`__bookariumTaxonomiesCache\`) & \`5m\` / \`64\` entries (\`__bookariumAuthorStatsCache\`); \`${runtimeSpec.caches.profileCacheTtlMin}m\` / \`${runtimeSpec.caches.maxProfileCacheEntries}\` max entries (\`serverProfileCache\`); \`${runtimeSpec.caches.maxServerMetadataEntries}\` max entries LRU (\`serverMetadataCache\` / \`5m\` TTL \`confirmedNotFoundIds\`); \`${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h\` taxonomy map LRUs; \`${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h\` / \`${runtimeSpec.caches.maxMetadataCacheEntries.toLocaleString('en-US')}\` max entries (Metadata LRU); \`64\`-entry \`__bookariumBookCardPngLru\`; \`${Math.round(runtimeSpec.caches.metadataCacheTtlMs / 3600000)}h\` / \`${runtimeSpec.caches.maxCachedBooks}\` max books (\`bookContentLruCache\`); \`60s\` TTL (Healthcheck); \`24h\` ISR + \`unstable_cache\` | Keyed by normalized query + \`jurisdictionRule\` / global Quote Pool, \`[bookId, jurisdictionRule]\`, \`bookarium-translation-index-v1\`, \`bookarium-ssr-home-catalog-v4\`, \`bookarium-genre-hub-books-v2\`, \`bookarium-catalog-taxonomies-v1\`, \`bookarium-collection-hub-books-v1\`, \`bookarium-author-hub-books-v1\`, \`bookarium-era-hub-books-v1\`, \`bookarium-popular-hub-books-v1\`, \`bookarium-language-hub-books-v1\`, \`bookarium-reader-related-v1\`, \`bookarium-reader-book-v3\`, \`bookarium-sitemap-top-books-v3\`, or \`bookarium-public-scholar-card\` (no negative writes) |`,
    `| **L5: Cloud Object Storage, DB & Seeds** | Private Cloudflare R2, Supabase PostgreSQL & \`supabase/seed_*.sql\` | Pre-seeded R2 \`covers/<id>.jpg\`, \`books/<id>.txt.gz\`, \`books/<id>.epub\`, & \`books/<id>.html.zip\`, \`78,000+\` catalog rows (\`public.books\`), Two-Tier Bounded Quote Pool (\`<= ${runtimeSpec.cli.quotePopularPoolSize + runtimeSpec.cli.quoteRecentPoolSize}\` books in \`public.books.quotes\`), FRBR clusters (\`public.book_translations\`), and offline Wikidata cache | R2 served via SigV4 (\`s-maxage=${runtimeSpec.routeCache.contentCover.sMaxAge}\` covers / \`${runtimeSpec.routeCache.contentText.sMaxAge}\` texts & archives); PostgreSQL catalog updated weekly via GitHub Actions | R2 bucket \`covers/\` + \`books/\` prefix keys; Supabase indexed by ${dbCatalog.indexes.length} explicit B-Tree & GIN \`search_vector\` indexes |`,
    '',
    '### 4. Runtime Performance Budgets, Thresholds & Hardware-Tier Adaptation Matrix',
    '',
    '| Subsystem / Parameter | Configured Threshold / Budget | Governing Module | Architectural Rationale |',
    '| :--- | :--- | :--- | :--- |',
    `| **Hardware Performance Tiers (\`high\` / \`medium\` / \`low\`)** | \`high\`: >${runtimeSpec.performanceTier.mediumMaxCores} cores & >${runtimeSpec.performanceTier.mediumMaxMemoryGb}GB RAM; \`medium\`: <=${runtimeSpec.performanceTier.mediumMaxCores} cores or <=${runtimeSpec.performanceTier.mediumMaxMemoryGb}GB RAM; \`low\`: <=${runtimeSpec.performanceTier.lowMaxCores} cores or <=${runtimeSpec.performanceTier.lowMaxMemoryGb}GB RAM (\`prefers-reduced-motion\` disables \`allowHeavyMotion\` independently without downgrading \`tier\` or \`enablePrefetching\`) | [\`src/hooks/usePerformanceTier.ts\`](src/hooks/usePerformanceTier.ts) | Scales 3D cover animations, navbar underline physics, and transition complexity to guarantee 60fps across devices. |`,
    `| **Virtual Page Density** | \`${runtimeSpec.parser.charsPerPageBase.toLocaleString('en-US')} chars/page\` (scaled dynamically by \`fontSize\`) | [\`src/lib/gutenberg/pagination.ts\`](src/lib/gutenberg/pagination.ts) | Prevents DOM bloat on 1,200-page masterworks by rendering only the active virtual page spread in \`Paginated\` mode. |`,
    `| **Reading Streak & Idle Immersion Guard** | \`5 minutes\` daily threshold • \`${runtimeSpec.hooks.readingIdleTimeoutMs.toLocaleString('en-US')}ms\` (${Math.round(runtimeSpec.hooks.readingIdleTimeoutMs / 60000)}-min) visual idle cutoff (bypassed during active TTS) • \`${Math.round(runtimeSpec.hooks.readingFlushIntervalMs / 1000)}s\` batch flush cadence (+ \`pagehide\`/unmount flush; pause-only on \`visibilitychange\`) | [\`src/hooks/useReadingTimer.ts\`](src/hooks/useReadingTimer.ts), [\`src/hooks/reader/useReaderHabitTelemetry.ts\`](src/hooks/reader/useReaderHabitTelemetry.ts), [\`src/lib/reading-analytics.ts\`](src/lib/reading-analytics.ts) | Ensures reading streaks reflect genuine literary immersion while crediting hands-free Read-Aloud listening and avoiding tab-switch DB write bursts. |`,
    '| **Tactile Spine Tap & Pull-Out Choreography** | `120ms` micro-lead flush recessed-alcove pull-forward enlargement (`-translate-y-1 scale-[1.07]` `cubic-bezier(0.22, 1, 0.36, 1)` drawing inclined volumes forward along their resting lean backed by stationary `::before` wedge hit-buffers to eliminate cursor-escape jitter while `isActive` draws straight to `0°` and hover preview cards stay `0°` plumb) | [`src/components/presentation/BookshelfRack.tsx`](src/components/presentation/BookshelfRack.tsx), [`src/components/presentation/bookshelf/BookshelfSpine.tsx`](src/components/presentation/bookshelf/BookshelfSpine.tsx), [`src/config/spine-styles.ts`](src/config/spine-styles.ts) | Allows readers to visually witness flush-packed (`1px` seam) fine-press volumes nestled in built-in `.shelf-wall-recess` alcoves above uninterrupted `.shelf-wood-ledge` timber sills across `8` Light/Dark/Sepia CSS-variable swatches, genre-driven `5`-material finishes (`vellum`, `laid-paper`, `buckram`, `canvas`, `leather` w/ adjacent swatch & texture de-duplication), `4` binding finishes, `3.5px` cover/page depth slivers, and plumb inspection cards at zero resting network load (`ShelfBookCoverPreview` mounts lazily on hover/focus or modal open). |',
    `| **Universal Ambient Dock Inactivity Idle Dimming** | \`${runtimeSpec.hooks.dockIdleTimeoutMs.toLocaleString('en-US')}ms\` scroll/touch idle timeout -> \`opacity-30 hover:opacity-100 focus-within:opacity-100\` (<\`180ms\` wake) | [\`src/components/presentation/CollectionBottomDock.tsx\`](src/components/presentation/CollectionBottomDock.tsx), [\`src/components/account/AccountBottomDock.tsx\`](src/components/account/AccountBottomDock.tsx), [\`src/components/compendium/CompendiumBottomDock.tsx\`](src/components/compendium/CompendiumBottomDock.tsx), [\`src/components/presentation/StickyCatalogToolbar.tsx\`](src/components/presentation/StickyCatalogToolbar.tsx) | Keeps navigation controls 1 tap away across all screen sizes and page heights while resting unobtrusively without blocking reading real estate. |`,
    '| **Catalog Filter Bar Flush Viewport Docking** | Exact `123px` (`7.6875rem`) clearance: `65px` (Navbar) + `(100dvh - 123px)` (Hero) + `58px` (Toolbar) = `100dvh` | [`src/components/presentation/HeroSearch.tsx`](src/components/presentation/HeroSearch.tsx), [`src/components/presentation/StickyCatalogToolbar.tsx`](src/components/presentation/StickyCatalogToolbar.tsx) | Guarantees the catalog filter bar sits 100% flush on the bottom viewport fold without clipping or detached gaps across desktop and tablet viewports. |',
    '| **Tactile Multi-Touch & Curl Lock Suppression** | Non-passive `{ passive: false }` 2-finger `touchmove`, `14px` horizontal curl lock (`isInteractiveCurlActiveRef`), & WebKit `gesturestart` `preventDefault()` | [`src/hooks/reader/useReaderGestures.ts`](src/hooks/reader/useReaderGestures.ts), [`src/components/reader/ReaderSurface.tsx`](src/components/reader/ReaderSurface.tsx) | Disambiguates in-app tactile typography zoom and horizontal `3D Flip` sheet curls from native browser canvas scrolling/magnification on tactile screens. |',
    `| **Global Stylized Cursor Tooltip Delay** | \`${runtimeSpec.hooks.tooltipDelayMs}ms\` hover delay (\`0ms\` instant on Favorite/Bookshelf action buttons) | [\`src/hooks/useCursorTooltip.ts\`](src/hooks/useCursorTooltip.ts), [\`src/components/ui/CursorTooltip.tsx\`](src/components/ui/CursorTooltip.tsx) | Eliminates accidental tooltip flicker during normal mouse traversal while providing instant feedback on primary actions. |`,
    '| **Debounced Cloud Sync & Pre-Sign-Out Flush Coalescing** | `2,000ms` debounce window (`reading_progress`), `5,000ms` mid-book debounce (`symposium_sessions` via `SYMPOSIUM_PROGRESS_DEBOUNCE_MS`, immediate `100%`/exit flush), `500ms` default / `0ms` immediate (`profiles.preferences`), & unified 7-store `flushAllPendingWritesBeforeSignOut` before sign-out | [`src/lib/reader-cloud-sync.ts`](src/lib/reader-cloud-sync.ts), [`src/lib/fellowship-cloud-sync.ts`](src/lib/fellowship-cloud-sync.ts), [`src/lib/preferences-sync.ts`](src/lib/preferences-sync.ts), [`src/lib/sync-utils.ts`](src/lib/sync-utils.ts) | Prevents rapid page flips, slider drags, or pinch-zoom frames from flooding Supabase PostgREST while guaranteeing pending edits flush safely before sign-out. |',
    `| **API Sliding-Window Rate Limiters (\`globalThis\`)** | \`booksApiRateLimiter\`: \`${runtimeSpec.rateLimits.booksApi} req/min\` (\`/api/books\`, \`/api/books/taxonomies\`, \`/api/books/translations\`) • \`bookContentRateLimiter\`: \`${runtimeSpec.rateLimits.bookContent} req/min\` (verified same-origin text & archives) • \`bookContentUnverifiedRateLimiter\`: \`${runtimeSpec.rateLimits.bookContentUnverified} req/min\` (contextless text & archives) • \`bookCardRateLimiter\`: \`${runtimeSpec.rateLimits.bookCard} req/min\` (\`type=card\`, \`/og/books/[file]\`) • \`bookCoverRateLimiter\`: \`${runtimeSpec.rateLimits.bookCover} req/min\` (\`type=cover\`, \`/covers/[file]\`) • \`profileCardRateLimiter\`: \`${runtimeSpec.rateLimits.profileCard} req/min\` (\`/api/profiles/card\`) • \`authCallbackRateLimiter\`: \`${runtimeSpec.rateLimits.authCallback} req/min\` (\`/auth/callback\`) via IPv6 \`/64\` normalized keys + companion Vercel WAF IP rules | [\`src/lib/rate-limiter.ts\`](src/lib/rate-limiter.ts), [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), [\`src/app/api/profiles/card/route.ts\`](src/app/api/profiles/card/route.ts), [\`src/app/auth/callback/route.ts\`](src/app/auth/callback/route.ts) | Mode-scoped \`globalThis\` buckets with MRU tail refresh protect serverless compute and private R2 reads from scraping or OG compute abuse without starving text readers during cover/card bursts (keeping Vercel Attack Challenge Mode off). |`,
  );

  switchBucket('securityAndFellowship');
  lines.push(
    '## 🔐 Environment Variable, Config & Security Trust-Zone Dependency Map',
    '',
    '### 1. AST-Extracted Environment Variable Binding Matrix (`.env.example` <-> Codebase AST)',
    '',
    'Programmatically extracted from [`.env.example`](.env.example) (variable names only — zero secret values) and cross-referenced via Babel AST against all consuming modules in `src/`, `next.config.ts`, `scripts/`, and `.github/workflows/`:',
    '',
    '| Environment Variable | Exposure & Security Scope | Unconfigured / Local Fallback & Operator Notes | Architectural Purpose | AST-Verified Consuming Modules |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const envItem of envCatalog) {
    const consumersFormatted =
      envItem.consumers.length > 0
        ? envItem.consumers.map((c) => `[\`${c}\`](${c})`).join(', ')
        : '_Template / Runtime Environment_';
    lines.push(
      `| **\`${envItem.name}\`** | ${envItem.scope} | ${envItem.fallback} | ${envItem.purpose} | ${consumersFormatted} |`
    );
  }

  lines.push(
    '',
    '### 2. Security Trust Zones & Intra-Procedural Request-Taint Topology (`Sources -> Sanitizers -> Sinks`)',
    '',
    'Enforced continuously by [`scripts/eslint-rules/bookarium-security.js`](scripts/eslint-rules/bookarium-security.js) (`Pass 0.75` & `Pass 6`) and [`scripts/verify-build.js`](scripts/verify-build.js) (`Pass 0.5`):',
    '',
    '| Untrusted Input Source (Taint Origin) | Trust Boundary Transition | Canonical Sanitizer / Validator Module | Enforced Security Invariants | Protected Downstream Sink |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **Public API Query Params, Fetch Metadata, Format URLs & SW `CACHE_URLS`** | Browser / Edge -> `/api/books/**` & `public/sw.js` | [`src/lib/api-utils.ts`](src/lib/api-utils.ts) (`hasUnexpectedQueryParams`, `buildApiSecurityHeaders`, `isHttpsRequest`, `guardContentAssetRequest`, `isDisallowedRawTextBotUserAgent`), [`src/lib/catalog/query-parser.ts`](src/lib/catalog/query-parser.ts) (`parseCatalogQuery`), [`src/lib/utils.ts`](src/lib/utils.ts) (`sanitizeBookFormatUrl`) & [`public/sw.js`](public/sw.js) (`sanitizePrecacheUrl`) | Strict per-route allowlists (`400 no-store`), `403 no-store` browser Fetch Metadata deeplink/cross-site isolation across text & covers plus raw-text scraper UA/dest blocks (`type=card`, headerless crawlers & same-origin `<img>` exempt, untouched `Vary`), `https:`-only format links (optional `blob:` on `coverImage`), same-origin non-`/auth/`/non-`/api/`/non-`/covers/`/non-`/og/` bounded `CACHE_URLS` (`<= 100`), `CORP` & `copyright=false` | `SupabaseCatalogProvider`, `BookCard`, `CACHE_NAME` & `next/og` |',
    '| **Private Cloudflare R2 Object Request (`covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`)** | `/api/books/content` -> Cloudflare R2 | [`src/lib/r2-client.ts`](src/lib/r2-client.ts) (`isAllowedR2EndpointUrl`, `getR2Config`, `signR2GetRequest`, `fetchR2CoverBytes`, `fetchR2BookText`, `fetchR2BookArchiveStream`, `headR2AvailableArchiveFormat`) | Strictly server-only `R2_*` credentials, regex-locked account/bucket identifiers, `AWS4-HMAC-SHA256`, `redirect: \'manual\'`, strict `2 MB` JPEG (`FF D8 FF`) cover, bounded `15 MB` gzip `maxOutputLength`, & bounded `25 MiB` (`MAX_R2_ARCHIVE_BYTES`) archive caps with `PK\\x03\\x04` magic-byte verification, `Content-Disposition: attachment`, & sandboxed CSP (`503`/`404` fail-closed; zero runtime PG fallback) | `NextResponse` in `/api/books/content` |',
    '| **Auth Callback & Client Navigation Redirect (`?next=`, `origin`, `x-forwarded-host`, `?recovery=`, `document.referrer`)** | External OAuth / Magic Link / Recovery / Client Query -> `/auth/callback`, `/account` & `router.push`/`replace` | [`src/lib/redirect-sanitizer.ts`](src/lib/redirect-sanitizer.ts) (`sanitizeRedirectPath`, `resolveCanonicalAuthOrigin`, `isRecoveryRedirectPath`, `stripRecoveryFromRedirectPath`), [`src/lib/auth-recovery.ts`](src/lib/auth-recovery.ts) (`isRecoverySessionAmrVerified`) & [`scripts/eslint-rules/bookarium-security.js`](scripts/eslint-rules/bookarium-security.js) (`no-tainted-request-sink`) | Rejects `//`, `http:`, `javascript:`, backslash tricks, and foreign hosts; locks non-local redirect origins to `SITE_CONFIG.SITE_URL` (`NEXT_PUBLIC_SITE_URL` -> normalized `VERCEL_PROJECT_PRODUCTION_URL` fallback); tracks client `useSearchParams()` / `document.referrer` into `router.push()`/`replace()` (exempting static `/path` & `ROUTES.*` prefixes); strips `?recovery=true` on non-recovery flows and enforces JWT `amr` + `3600s` TTL + single-use consumption | `NextResponse.redirect()` in `/auth/callback`, client `useRouter()` navigation, & `AccountSecuritySection` password update mode |',
    '| **Forwarded Browser `User-Agent` Header (`req.headers.get("user-agent")`)** | Incoming HTTP Request -> SSR Auth Client & Edge Refresh | [`src/lib/supabase/client.ts`](src/lib/supabase/client.ts) (`sanitizeForwardedUserAgent`) | Strips CR/LF/control header-injection characters, trims whitespace, and clamps strings to `512` chars (`undefined` if empty) without importing `next/headers` into Edge middleware | Outbound `User-Agent` headers in `src/lib/supabase/server.ts`, `src/lib/supabase/middleware.ts`, & `/auth/callback` |',
    `| **Persisted Cloud Preferences & Dynamic Object Keys (\`profiles.preferences\`)** | Cloud / Local Storage -> Client State Hydration | [\`src/lib/preferences-sync.ts\`](src/lib/preferences-sync.ts) (\`sanitizePreferencesSnapshot\`) & [\`scripts/eslint-rules/bookarium-security.js\`](scripts/eslint-rules/bookarium-security.js) (\`no-tainted-request-sink\`) | Strict ${runtimeSpec.stores.preferencesKeyCount}-key schema normalization, finite range clamping, and prototype-pollution key rejection (\`__proto__\`, \`constructor\`, \`prototype\`) | Zustand Stores (\`usePreferencesStore\`, \`useReaderStore\`, \`useThemeStore\`, \`useAnnotationStore\`) |`,
    '| **Privileged Server Credentials (`SUPABASE_SERVICE_ROLE_KEY`, `R2_*`)** | Node.js CLI / Edge / R2 -> Client Bundle Guard | [`scripts/verify-build.js`](scripts/verify-build.js) (`Pass 0.5`), [`scripts/lib/sast-validators.js`](scripts/lib/sast-validators.js) & `no-client-server-boundary-violation` | Transitive Babel AST import graph and literal checks block `src/lib/supabase/server.ts`, `src/lib/r2-client.ts`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `NEXT_PUBLIC_R2_*` exposure in `"use client"` bundles | Isolated strictly to `scripts/**/*.js` CLI & server-only `src/lib/r2-client.ts` |',
    '| **Fellowship Participant Mutations, Privacy RPCs & Profile Locks (`reader_circles`, `symposium_sessions`, `profiles`, `invite_rate_limit_events`)** | Direct Client PostgREST -> Supabase DB | [`supabase/schema.sql`](supabase/schema.sql) (`enforce_fellowship_update_guard`, `enforce_invite_rate_limit`, `enforce_pinned_accolade_limit`, `cascade_delete_symposium_on_circle_removal`, `enforce_profile_immutability`, `invite_scholar_by_username`, `get_fellow_profiles`, `get_own_profile`, `get_public_profile_by_username`, `get_public_reading_habits`, `request_account_deletion_challenge`, 9-table `enforce_user_row_quota`, 1D array & payload `CHECK` constraints) | Locks relational keys, monotonic state transitions (including dual-`100` progress gating for `active -> completed`), acceptance authority, immutable `profiles.{id, created_at, deletion_requested_at}` on `INSERT`/`UPDATE`, `14`-column `GRANT UPDATE` + revoked direct `profiles` `INSERT`/`DELETE`, & `profiles.preferences` (`15`-column `GRANT SELECT`); enforces `status = \'pending\'`, target `is_public = true`, & accepted-circle `EXISTS` checks on `reader_circles` / `symposium_sessions` inserts; enforces append-only `10/15m` global & `3/15m` per-target invite throttles across RPC & direct `INSERT` (`uid:` key) while stripping unaccepted non-public handles/`display_name` oracles; revokes trigger RPC execution; clamps 1D arrays, 3-pin accolades, & finite `NaN`-free position/text bounds | `public.reader_circles`, `public.symposium_sessions`, `public.profiles`, `public.reading_progress`, `public.user_reading_habits`, `public.user_accolades`, `public.invite_rate_limit_events` |',
    '',
    '### 3. Authentication, Password Recovery, Session Revocation & Origin Security Flow',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph EdgeAuthGate ["1. Edge Proxy, CSP Nonces & SSR Refresh Isolation (src/proxy.ts • csp.ts • middleware.ts)"]',
    '        AuthProxy["🛡️ src/proxy.ts & src/lib/csp.ts\\n• Scanner Fast-404, 24-Bot 403 & Scrubs x-nonce / x-bookarium-*\\n• Per-Request 128-bit Nonce CSP on (app) Routes (Skips /api/books/content, /covers/*, /og/* & (public) ISR Hubs)\\n• Skips Auth Refresh on Public/rsc=1"]',
    '        AuthUpdate["🔄 updateSession (src/lib/supabase/middleware.ts)\\n• Blocks Raced Empty Cookie Deletions (Max-Age=0 Guard)\\n• Forwards Sanitized UA & Stamps bookarium-client-ip-sync (120s)"]',
    '    end',
    '',
    '    subgraph CallbackAndRecovery ["2. Login-CSRF Interstitial, Auth Callback, Bot Defense & Fail-Closed AMR"]',
    '        AuthBot["🤖 AuthModal, EmailSentView, TurnstileChallengePanel & Account\\n• Nonce-Aware Managed TurnstileWidget (single-use captchaToken)\\n• Off-Screen website_url Honeypot Field"]',
    '        AuthCallback["🔑 GET/POST /auth/callback & /auth/verify\\n• GET ?token_hash -> 307 no-store /auth/verify (Anti-Login-CSRF)\\n• /auth/verify: no-store + Referrer-Policy: no-referrer\\n• Same-Origin CSRF-Checked POST verifyOtp + GET PKCE Exchange\\n• resolveCanonicalAuthOrigin + sanitizeRedirectPath (Control-Char Guard)"]',
    '        AuthRecovery["🔒 src/lib/auth-recovery.ts (Fail-Closed AMR)\\n• isRecoverySessionAmrVerified (3600s) & isDeletionSessionAmrVerified (1800s)\\n• bookarium-consumed-recovery Single-Use Marker\\n• Cross-Device PKCE -> recovery_cross_device / deletion_cross_device"]',
    '    end',
    '',
    '    subgraph SessionLifecycle ["3. Active Session Verification, Revocation & Crash-Safe Teardown"]',
    '        AuthSessionGuard["⚡ useAuthStore, auth-profile-sync.ts & auth-credentials-actions.ts\\n• prepareStoreForAuthenticatedUser Cross-Account Barrier + get_own_profile()\\n• verifyActiveSessionValidity (60s Visible Poll / 10s Cooldown)\\n• requestPasswordReauthentication() + reauthNonce Update Guard"]',
    '        AuthDeviceSync["📡 useAccountSecurityActions, useAccountSessionsManager, AccountActiveSessionsCard & Supabase RPCs\\n• public.get_active_sessions() & revoke_user_session()\\n• BroadcastChannel: bookarium-sessions-sync (inc. device-wipe)\\n• CustomEvent: bookarium:auth-token-refreshed"]',
    `        AuthTeardown["🧹 Atomic Teardown & Rule 9 Account Deletion\\n• flushAllPendingWritesBeforeSignOut + resetClientAuthState (SW Cache Eviction)\\n• Standard Sign-Out / Revoke -> Scope local, Keeps offline_books & Guest Theme\\n• request_account_deletion_challenge() + Atomic delete_current_user() (30m AMR + ${dbCatalog.userScopedTables.length || 12} Tables + Full Wipe)"]`,
    '    end',
    '',
    '    AuthProxy -->|"Document & /account Requests With sb-*"| AuthUpdate',
    '    AuthBot -->|"Sign-In / Sign-Up / Reset / Resend"| AuthCallback',
    '    AuthUpdate -->|"Rotated Cookie + 120s IP Sync"| AuthSessionGuard',
    '    AuthCallback -->|"Recovery / Deletion OTP / PKCE"| AuthRecovery',
    '    AuthCallback -->|"Authenticated Session"| AuthSessionGuard',
    '    AuthRecovery -.->|"Strips Spoofed/Expired Recovery"| AuthSessionGuard',
    '    AuthSessionGuard <-->|"Inspect / Revoke Device Sessions"| AuthDeviceSync',
    '    AuthSessionGuard -->|"400/401/403 Revoked or Cleared Cookie"| AuthTeardown',
    '    AuthDeviceSync -->|"Sibling Tab Revocation / Token Refresh"| AuthSessionGuard',
    '```',
    '',
    '---',
    '',
    '## 🤝 Literary Fellowship, Symposium Pacts & Marginalia Guard Topology',
    '',
    '### 1. Reader Circles, Symposium Lifecycle, Fellow Marginalia & Trigger Guards',
    '',
    '```mermaid',
    'flowchart TD',
    '    subgraph FellowshipDiscovery ["1. Discovery, Rate-Limited Invites & Anti-Enumeration"]',
    '        FelUI["🏛️ AccountPublicProfileSection & AccountSymposiumSection (totalPendingCount)\\n• View/Edit Scholar Profile + Sent/Incoming Invites + Stacked Symposiums\\n• Navbar Account Menu: Account (Verify Pill), Fellowship/Invitations (99+ / 9+ Trigger), Public Profile, Sign Out\\n• PublicProfileView Accept/Cancel/Per-Book Symposiums + ReaderShareModal Read Together"]',
    '        FelLookup["🔎 invite_scholar_by_username() & get_fellow_profiles() RPCs\\n• Authenticated-Only Security Definer (SET search_path = \'\') Returning (id, username, display_name, is_public)\\n• Unified uid:{uuid} 10/15m (3/Target) Throttle + Masked Unaccepted Private Handles"]',
    `        FelProfileLRU["🌐 /u/[username], public-profile-queries.ts, get_public_profile_by_username() & get_public_reading_habits()\\n• ${runtimeSpec.caches.profileCacheTtlMin}m TTL / ${runtimeSpec.caches.maxProfileCacheEntries}-Entry serverProfileCache LRU + usePublicScholarProfile\\n• Toggle-Gated Public Habits RPC & Collapses Private/Missing -> private_or_missing"]`,
    '    end',
    '',
    '    subgraph DualStoreOrchestration ["2. Dual-Store Live Profile Hydration & Marginalia Reconciliation"]',
    '        FelStores["🤝 useFellowshipStore & fellowship-cloud-sync.ts\\n• Lean Relational Writes + get_fellow_profiles() Batch Hydration\\n• hydrateReaderCircleRow / hydrateSymposiumSessionRow + Offline Fallback\\n• 5,000ms Debounced Progress + 15,000ms Cooldown + coalesceInFlightByUser"]',
    '        FelAnnot["🔖 useAnnotationStore, annotation-cloud-sync.ts & fellow-marginalia-sync.ts\\n• buildFellowScholarsMap & resolveFellowIdentityMap\\n• reconcileFellowAnnotationsWithSymposiums & Prune\\n• ReaderAnnotationsDrawer + Spoiler Shield Isolation"]',
    '    end',
    '',
    '    subgraph DatabaseGuards ["3. PostgreSQL Row Triggers, Undirected Uniqueness & Scoped Marginalia RLS"]',
    '        FelTriggers["🛡️ Triggers, Quotas & Pair Uniqueness (supabase/schema.sql)\\n• Monotonic enforce_fellowship_update_guard (Dual-100 Completion) + enforce_invite_rate_limit\\n• enforce_profile_immutability (INSERT/UPDATE), enforce_pinned_accolade_limit & 9-Table Row Quota\\n• unique_reader_circles_pair, unique_symposium_sessions_pair & idx_invite_rate_limit_events"]',
    '        FelRLS[("🗄️ RLS Tables & Erasure Cascade\\n• profiles (15-Col SELECT, 14-Col UPDATE, 0 Client INSERT/DELETE)\\n• reader_circles (target is_public INSERT) / symposium_sessions Participant RLS\\n• user_annotations SELECT (active/completed) & 30m AMR delete_current_user()")]',
    '    end',
    '',
    '    FelUI -->|"Invite by Handle"| FelLookup',
    '    FelUI -->|"Public Sanctuary Toggle"| FelProfileLRU',
    '    FelLookup -->|"Verified Minimal Identity"| FelStores',
    '    FelStores <-->|"Upsert Progress & Guarded Mutations"| FelTriggers',
    '    FelTriggers -->|"Enforced Mutations"| FelRLS',
    '    FelStores -->|"Symposium Active / Ended Events"| FelAnnot',
    '    FelAnnot <-->|"Scoped Fellow Highlight SELECT"| FelRLS',
    '```',
  );

  switchBucket('nodeAndCli');
  lines.push(
    '## 🟢 Node.js Runtime, Dependency Stack & Supply-Chain Governance',
    ''
  );

  const nodeEcosystem = extractNodeEcosystemCatalog(rootDir, testHarness.totalSuites);
  const activeNodeMajor = Number.parseInt(String(runtimeSpec.engines?.nodeMajor || '24'), 10) || 24;
  lines.push(
    `Bookarium executes on **Node.js \`${nodeEcosystem.engines.node || '>=24.0.0'}\`** with **npm \`${nodeEcosystem.engines.npm || '>=10.0.0'}\`** (Node ${activeNodeMajor} LTS recommended). All dependency versions are programmatically synchronized from \`package.json\` via AST compilation (Rule 2):`,
    '',
    '| Package | Live Version | Classification & Tier | Architectural Responsibility in Bookarium |',
    '| :--- | :--- | :--- | :--- |'
  );

  for (const pkg of nodeEcosystem.packages) {
    lines.push(`| **\`${pkg.name}\`** | \`${pkg.version}\` | ${pkg.tier} | ${pkg.purpose} |`);
  }

  lines.push(
    '',
    '---',
    '',
    '## 🛠️ Node.js CLI & Automation Scripts Catalog (`scripts/`)',
    '',
    'Comprehensive inventory of standalone Node.js automation, ingestion, and verification modules in `scripts/`:',
    '',
    '| Script Module | File Path | Primary Invocation | Core Node.js APIs & Engines | Architectural Responsibility |',
    '| :--- | :--- | :--- | :--- | :--- |'
  );

  for (const s of nodeScripts) {
    lines.push(`| **\`${s.name}\`** | [\`${s.file}\`](${s.file}) | ${s.npmCommand} | ${s.nodeApis} | ${s.responsibility} |`);
  }

  switchBucket('hubFooter');
  lines.push(
    '## 🛡️ 7-Gateway Quality Engine Architecture',
    '',
    'Bookarium enforces a deterministic 7-stage quality assurance pipeline (`scripts/verify-build.js` via `npm run verify`) gating all releases and commits:',
    '',
    '| Gateway Pass | Stage Name | Target & Tooling | Enforcement & Governance |',
    '| :--- | :--- | :--- | :--- |',
    '| **Pass 0.5** | Secrets, File/Path, AST Env & Transitive Graph Scanner | Secret regex, JWT decoder, `.env.example` & Babel AST env/client-privilege/import-graph analyzers | Zero live keys/JWTs, forbidden files, undocumented bracket/destructured/aliased `process.env.*` vars, client `SUPABASE_SERVICE_ROLE_KEY`, or transitive client->server imports |',
    `| **Pass 0.75** | 7-Pillar SAST, Lockfile, Workflow & Full AST Suite | Lockfile SRI/registry/GPL-AGPL license check, SHA-pinned/permissions workflow scanner, \`npm audit\`, ${getSecurityPluginRuleCount()}-rule AST taint engine, SQL RLS, plus \`sast-validators.js\` Babel AST API/Redirect/Public-Domain/Rule-9/SW/Header auditors | Enforces lockfile SHA-512/registry integrity & offline GPL/AGPL copyleft ban, 40-char commit-SHA & \`permissions:\` GitHub Actions hardening, 0 High/Critical CVEs, standalone AST coverage across \`src/\`, \`scripts/\`, \`public/sw.js\`, & \`next.config.ts\` (with explicit \`ast-parse-error\` reporting), server + client \`router.push()\`/\`replace()\` taint, Pillar-3 XSS/eval deduplication, API route limiter/manual-redirect checks, PostgreSQL RLS + AST Rule-9 teardown parity, AST \`public/sw.js\` guards, and AST-verified \`X-Frame-Options: DENY\` / \`object-src 'none'\` CSP headers |`,
    '| **Pass 1** | TypeScript Strict Compilation | `tsc --noEmit` | Strict type safety across all components, stores, hooks, and types |',
    '| **Pass 2** | MSW Server & React Query Validation | `vitest run src/hooks/queries src/app/api` | Validates edge proxy routes, rate limiters, and TanStack Query hooks against MSW |',
    `| **Pass 3** | Unit & Integration Test Suites | \`vitest run --coverage\` | Tiered ${runtimeSpec.coverageThresholds.lines}/${runtimeSpec.coverageThresholds.statements}/${runtimeSpec.coverageThresholds.functions}/${runtimeSpec.coverageThresholds.branches}% coverage floor across all co-located suites |`,
    '| **Pass 4** | Living AST Documentation Sync | `docs:sync` toolchain | Auto-generates living `ARCHITECTURE.md` hub, `7` `docs/architecture/*.md` subsystem specs, `SECURITY.md` (`<!-- BEGIN:security-architecture -->`), `GUTENBERG_PARSER.md`, `SYSTEM_CONTRACTS.md`, `ROADMAP.md`, `CHANGELOG.md`, and `QUALITY_AUDIT_REPORT.md` |',
    `| **Pass 5** | ADR, Schema, Inventory, Doc Parity & Test Co-Location | Markdown/SQL/TS AST & filesystem co-location verification | Validates contiguous ADR sequence & 4-field schema, ${REQUIRED_GOVERNANCE_DOCS.length} mandatory governance docs, bidirectional \`docs/ARCHITECTURE.md\`<->\`docs/architecture/*.md\` TOC & corpus parity, circular \`SECURITY.md\` symbol/table/feed parity (\`auditSecurityDocumentationParity\`), dynamic \`/privacy\`/\`/terms\`/\`/copyright\`/\`AccountDeleteModal\` technical & erasure parity (\`auditLegalDocumentationParity\`), 0 broken Mermaid diagrams (\`validateMermaidDiagramsInMarkdown\`), \`@scope\`/\`@invariant\`/\`@adr\` behavioral contracts across ${PROTECTED_CONTRACTED_MODULES.length} Tier-1..Tier-4 protected modules + bidirectional \`docs/SYSTEM_CONTRACTS.md\` heading/count parity, semantic command/metric/workflow-count parity, dead-path & \`${GENERATOR_LOOKUP_MAP_COUNT}\`-map orphaned generator lookup key checks, placeholder-prose guards, 1:1 \`src/\`<->architecture corpus inventory, 1:1 SQL<->TS schema parity, 0 circular/parse-error/layer-violation/orphan modules, and 100% 1:1 co-located \`.test.ts(x)\` suites across \`src/\` & CLI/AST scripts |`,
    `| **Pass 6** | Code Quality, Custom AST Security Lint & Dead Code Audit | \`eslint . --max-warnings 0\` (\`bookarium-security\`) & Knip | Zero ESLint errors or warnings across Next.js, TypeScript, and ${getSecurityPluginRuleCount()} custom AST/taint security rules (\`src/\`, \`scripts/\`, \`public/sw.js\`, \`next.config.ts\` audited via Pass 0.75); zero dead files/exports |`,
    '| **Pass 7** | Production Application Build & Live HTTP Smoke Probe | `next build` + `.next/routes-manifest.json` + loopback `next start` probe | Optimized production Next.js bundle compilation within byte budget, compiled security header parity (`X-Frame-Options: DENY`, `object-src \'none\'`, `frame-ancestors \'none\'`), and live runtime HTTP verification of headers, `400` SSRF/param blocking, and origin-locked `/auth/callback` redirects |',
    '',
    '---',
    '',
    '## 🔒 Verification & Compliance',
    '',
    'This architecture document is verified deterministically by **Pass 4 of the 7-Gateway Quality Engine** (`npm run verify`).',
    ''
  );

  const cleanSlice = (arr) => {
    const copy = [...(arr || [])];
    while (copy.length > 0 && (copy[copy.length - 1] === '' || copy[copy.length - 1] === '---')) {
      copy.pop();
    }
    while (copy.length > 0 && (copy[0] === '' || copy[0] === '---')) {
      copy.shift();
    }
    return copy;
  };

  const joinSections = (...bucketKeys) => {
    const combined = [];
    for (let i = 0; i < bucketKeys.length; i++) {
      const part = typeof bucketKeys[i] === 'string'
        ? cleanSlice(sliceBuckets.get(bucketKeys[i]))
        : cleanSlice(bucketKeys[i]);
      if (part.length === 0) continue;
      if (combined.length > 0) {
        combined.push('', '---', '');
      }
      combined.push(...part);
    }
    return combined;
  };

  const tocLines = [
    '## 📚 Modular Subsystem Architecture Directory',
    '',
    'Every subsystem matrix, temporal sequence flow, security boundary, and AST dependency catalog is compiled deterministically into focused documents under `docs/architecture/` while this entrypoint retains the global **Diagram 1** system overview:',
    '',
    '| Subsystem Reference Document | Diagrams Included | Architectural Coverage |',
    '| :--- | :--- | :--- |',
    ...ARCH_SUBDOC_SPECS.map(
      (spec) => `| [**${spec.title}**](architecture/${spec.slug}) | ${spec.diagrams} | ${spec.summary} |`
    ),
  ];

  const rawIndexMarkdown =
    joinSections('hubIntro', tocLines, 'hubFooter').join('\n') + '\n';
  const indexContent = relativizeArchitectureLinks(rawIndexMarkdown, 'docs/ARCHITECTURE.md');

  const buildSubdoc = (spec, bodyLines) => {
    const headerLines = [
      `# ${spec.title} — Bookarium`,
      '',
      `> **Auto-Generated Living Architecture Slice** • [← Back to Architecture Hub](../ARCHITECTURE.md)  `,
      `> **Last Synchronized**: \`${timestamp}\`  `,
      `> **Topology Health**: \`${graph.size}\` Modules Analyzed • \`${totalLinks}\` Static Linkages • \`${circularHealth.cycleCount}\` Circular Dependencies • \`${layerViolations.length}\` Layer Violations • \`${orphans.length}\` Orphaned Modules`,
      '',
      '---',
      '',
      ...bodyLines,
      '',
      '---',
      '',
      '> *Compiled from Source AST by [`scripts/generate-architecture-matrix.js`](../../scripts/generate-architecture-matrix.js) — [← Return to Architecture Hub](../ARCHITECTURE.md).*',
    ];
    return relativizeArchitectureLinks(headerLines.join('\n') + '\n', spec.file);
  };

  const readerHeadingPrefix = [
    '## 🏛️ Focus Reader, Typography & Continue Reading Architecture',
    '',
    ...cleanSlice(sliceBuckets.get('readerDiagramsAndState')),
  ];

  const subdocBodies = new Map([
    ['docs/architecture/reader-components-and-state.md', joinSections(readerHeadingPrefix, 'configsAndTypes')],
    ['docs/architecture/event-bus-and-runtime-flows.md', joinSections('eventBusAndFlows')],
    ['docs/architecture/routes-hooks-and-engines.md', joinSections('routesHooksDomain', 'workersAndProxy', 'seoAndMetadata')],
    ['docs/architecture/database-and-pipelines.md', joinSections('pipelinesAndDb')],
    ['docs/architecture/integrations-failure-and-ops.md', joinSections('integrationsFailureOps')],
    ['docs/architecture/security-and-fellowship.md', joinSections('securityAndFellowship')],
    ['docs/architecture/ast-topology-and-tooling.md', joinSections('testingRepoAst', 'nodeAndCli', 'workspaceConfig')],
  ]);

  const subFiles = new Map();
  for (const spec of ARCH_SUBDOC_SPECS) {
    const bodyLines = subdocBodies.get(spec.file) || [];
    subFiles.set(spec.file, buildSubdoc(spec, bodyLines));
  }

  const combinedContent = [indexContent, ...subFiles.values()].join('\n\n');
  return { indexContent, subFiles, combinedContent };
}

function syncReadmeArchitectureDiagrams({ indexContent, combinedContent }) {
  const readmePath = path.join(rootDir, 'README.md');
  if (!fs.existsSync(readmePath)) return;

  // Extract Diagram 1 (End-to-End System Context & Data Flow) from the hub document
  const startMarker = '### 1. End-to-End System Context & Data Flow';
  const startIdx = indexContent.indexOf(startMarker);
  let diagram1Block = '';
  if (startIdx !== -1) {
    const mermaidStart = indexContent.indexOf('```mermaid', startIdx);
    const mermaidEnd = indexContent.indexOf('```', mermaidStart + 10);
    if (mermaidStart !== -1 && mermaidEnd !== -1) {
      diagram1Block = indexContent.slice(mermaidStart, mermaidEnd + 3);
    }
  }

  // Count total diagrams across docs/ARCHITECTURE.md + docs/architecture/*.md
  const totalArchDiagrams = (combinedContent.match(/```mermaid/g) || []).length;

  const swMeta = extractServiceWorkerMetadata(rootDir);
  const directoryRows = [
    '| # | Architectural Diagram | Primary Layer & Subsystem | Living Architecture Specification |',
    '|---|---|---|---|',
    '| **1** | **End-to-End System Context & Data Flow** | Global System Context, Edge Proxy & Client SPA | [docs/ARCHITECTURE.md#1-end-to-end-system-context--data-flow](docs/ARCHITECTURE.md#1-end-to-end-system-context--data-flow) |',
    '| **2** | **Focus Reader State & Typography Engine** | Reader Runtime, Web Speech & Virtual Pagination | [docs/architecture/reader-components-and-state.md#2-focus-reader-state--typography-engine](docs/architecture/reader-components-and-state.md#2-focus-reader-state--typography-engine) |',
    '| **3** | **Bookmarks & Continue Reading Ledger Architecture** | Offline Ledger, Row Snap & Metadata Curation | [docs/architecture/reader-components-and-state.md#3-bookmarks--continue-reading-ledger-architecture](docs/architecture/reader-components-and-state.md#3-bookmarks--continue-reading-ledger-architecture) |',
    '| **4** | **Cross-Store, Worker & DOM Event Bus Diagram** | Reactivity, Custom Events & Worker IPC | [docs/architecture/event-bus-and-runtime-flows.md#1-cross-store-worker--dom-event-bus-diagram](docs/architecture/event-bus-and-runtime-flows.md#1-cross-store-worker--dom-event-bus-diagram) |',
    '| **5** | **Cold Launch & 7-Store Cloud Reconciliation** | Edge Geo-IP, Hydration & RLS Outbox Replay | [docs/architecture/event-bus-and-runtime-flows.md#1-cold-launch-edge-geo-ip-resolution-hydration--7-store-cloud-outbox-reconciliation](docs/architecture/event-bus-and-runtime-flows.md#1-cold-launch-edge-geo-ip-resolution-hydration--7-store-cloud-outbox-reconciliation) |',
    '| **6** | **Focus Reader Launch & R2 Stream** | HTTP 451 Gatekeeping, Cloudflare R2 & Worker AST | [docs/architecture/event-bus-and-runtime-flows.md#2-focus-reader-launch-jurisdictional-gatekeeping-http-451-cloudflare-r2-streaming--worker-ast](docs/architecture/event-bus-and-runtime-flows.md#2-focus-reader-launch-jurisdictional-gatekeeping-http-451-cloudflare-r2-streaming--worker-ast) |',
    `| **7** | **Offline Mutation Queueing & Reconnect Replay** | PWA App Shell ${swMeta.versionLabel}, IndexedDB & Outbox Queue | [docs/architecture/event-bus-and-runtime-flows.md#3-offline-mutation-queueing-adaptive-offline-catalog--reconnect-outbox-replay](docs/architecture/event-bus-and-runtime-flows.md#3-offline-mutation-queueing-adaptive-offline-catalog--reconnect-outbox-replay) |`,
    '| **8** | **GitHub Actions & Database Ingestion Topology** | Cron Pipelines, Concurrency Locks, Feeds & Service-Role Upserts | [docs/architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology](docs/architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology) |',
    '| **9** | **Hermetic Testing, MSW v3 & V8 Coverage Pipeline** | 4-Tier Test Suites, AST Taint & 7 Gateways | [docs/architecture/ast-topology-and-tooling.md#1-hermetic-testing-msw-v3-interception-sastowasp--v8-coverage-pipeline](docs/architecture/ast-topology-and-tooling.md#1-hermetic-testing-msw-v3-interception-sastowasp--v8-coverage-pipeline) |',
    '| **10** | **External Integration Topology Diagram** | Cloudflare R2, Supabase, CLI Mirror Feeds & Timeouts | [docs/architecture/integrations-failure-and-ops.md#1-external-integration-topology-diagram](docs/architecture/integrations-failure-and-ops.md#1-external-integration-topology-diagram) |',
    '| **11** | **Multi-Tier Failover & Self-Healing Decision Diagram** | Circuit Breakers, Strict R2 Delivery & Worker Fallback | [docs/architecture/integrations-failure-and-ops.md#1-multi-tier-failover--self-healing-decision-diagram](docs/architecture/integrations-failure-and-ops.md#1-multi-tier-failover--self-healing-decision-diagram) |',
    `| **12** | **Edge Routing, Regional Compute & Cron Topology** | Vercel Edge PoPs, ${runtimeSpec.vercel.region} Serverless & Weekly Cron | [docs/architecture/integrations-failure-and-ops.md#1-edge-routing-regional-compute-pinning-${runtimeSpec.vercel.region}--autonomous-cron-topology](docs/architecture/integrations-failure-and-ops.md#1-edge-routing-regional-compute-pinning-${runtimeSpec.vercel.region}--autonomous-cron-topology) |`,
    '| **13** | **Multi-Tier Caching, Egress Shielding & R2 Serving** | 5-Layer Cache Hierarchy, Edge TTLs & Cloudflare R2 Cover/Text Proxy | [docs/architecture/integrations-failure-and-ops.md#2-multi-tier-caching-supabase-egress-shielding--cloudflare-r2-covertext-serving](docs/architecture/integrations-failure-and-ops.md#2-multi-tier-caching-supabase-egress-shielding--cloudflare-r2-covertext-serving) |',
    '| **14** | **Auth, Password Recovery, Session Revocation & Origin Flow** | Edge Refresh Bypass, PKCE/OTP, JWT AMR & Pre-Null Teardown | [docs/architecture/security-and-fellowship.md#3-authentication-password-recovery-session-revocation--origin-security-flow](docs/architecture/security-and-fellowship.md#3-authentication-password-recovery-session-revocation--origin-security-flow) |',
    '| **15** | **Literary Fellowship, Symposium & Marginalia Guard Topology** | Reader Circles, Symposiums, Fellow Highlights & DB Triggers | [docs/architecture/security-and-fellowship.md#1-reader-circles-symposium-lifecycle-fellow-marginalia--trigger-guards](docs/architecture/security-and-fellowship.md#1-reader-circles-symposium-lifecycle-fellow-marginalia--trigger-guards) |',
    '| **16** | **Technical SEO Crawler Routing & Structured Metadata** | Crawler vs. rsc=1 Bypass, /covers/, /og/books/, Sitemap & Schema.org | [docs/architecture/routes-hooks-and-engines.md#1-technical-seo-crawler-routing-and-structured-metadata-architecture](docs/architecture/routes-hooks-and-engines.md#1-technical-seo-crawler-routing-and-structured-metadata-architecture) |',
    '| **17** | **Multi-Format Rich Archive Lifecycle & Cross-Conversion** | R2 Pass 3 Fallback, Edge Stream, archiveBlob, Pure-JSX AST & EPUB/HTML Export | [docs/architecture/reader-components-and-state.md#17-multi-format-rich-archive-lifecycle--cross-conversion](docs/architecture/reader-components-and-state.md#17-multi-format-rich-archive-lifecycle--cross-conversion) |',
  ];

  const replacementBlock = [
    '<!-- BEGIN:architecture-diagrams -->',
    '## 🏛️ System Architecture',
    '',
    '> For the modular architecture hub (`Diagram 1` + Subsystem TOC linking all 7 `docs/architecture/` specifications with `Diagrams 2–17`, C4 models, temporal sequence workflows, and failure recovery trees), see [**docs/ARCHITECTURE.md**](docs/ARCHITECTURE.md).',
    '',
    '### 1. End-to-End System Context & Data Flow',
    '',
    diagram1Block,
    '',
    '---',
    '',
    `### 📚 Living Architecture Directory (${totalArchDiagrams} Interactive Diagrams)`,
    '',
    directoryRows.join('\n'),
    '<!-- END:architecture-diagrams -->',
  ].join('\n');

  const readmeContent = fs.readFileSync(readmePath, 'utf-8');
  const updatedReadme = readmeContent.replace(
    /<!-- BEGIN:architecture-diagrams -->[\s\S]*?<!-- END:architecture-diagrams -->/,
    replacementBlock
  );

  if (updatedReadme !== readmeContent) {
    fs.writeFileSync(readmePath, updatedReadme, 'utf-8');
  }
}

function syncSecurityArchitectureDocument() {
  const securityPath = path.join(rootDir, 'SECURITY.md');
  if (!fs.existsSync(securityPath)) return;

  let eslintRuleNames = [];
  try {
    const securityPlugin = require('./eslint-rules/bookarium-security');
    const rulesObj =
      (securityPlugin && (securityPlugin.rules || securityPlugin.bookariumSecurityPlugin?.rules)) || {};
    eslintRuleNames = Object.keys(rulesObj);
  } catch {
    eslintRuleNames = [];
  }

  const sastModule = require('./lib/sast-validators');
  const sastExports = Object.keys(sastModule);
  const sastConstants = sastExports.filter((name) => /^[A-Z0-9_]+$/.test(name));
  const sastValidators = sastExports.filter((name) => !/^[A-Z0-9_]+$/.test(name));

  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const schemaText = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, 'utf-8') : '';
  const sqlEntities = extractSqlSchemaEntities(schemaText);
  const publicTableList = sqlEntities.tableNames.map((name) => `\`public.${name}\``);
  if (sqlEntities.hasMigrationLedger) {
    publicTableList.push('`supabase_migrations.schema_migrations`');
  }
  const publicTableCount = sqlEntities.tableNames.length;
  const totalDbTableCount = publicTableCount + (sqlEntities.hasMigrationLedger ? 1 : 0);

  const formattedRules = eslintRuleNames.map((rule) => `\`${rule}\``).join(', ');
  const formattedValidators = sastValidators.map((fn) => `\`${fn}\``).join(', ');
  const formattedConstants = sastConstants.map((c) => `\`${c}\``).join(', ');
  const userLinkedTablesList =
    sqlEntities.userScopedTables && sqlEntities.userScopedTables.length > 0
      ? sqlEntities.userScopedTables.map((name) => `\`${name}\``).join(', ')
      : '`invite_rate_limit_events`, `symposium_sessions`, `reader_circles`, `user_accolades`, `user_annotations`, `reading_progress`, `user_favorites`, `user_book_curation`, `user_reading_habits`, `bookshelf_items`, `bookshelves`, `profiles`';
  const userLinkedCount =
    sqlEntities.userScopedTables && sqlEntities.userScopedTables.length > 0
      ? sqlEntities.userScopedTables.length
      : 12;
  const requiredHeadersList = Array.isArray(sastModule.REQUIRED_SECURITY_HEADERS)
    ? sastModule.REQUIRED_SECURITY_HEADERS.map((h) => `\`${h}\``).join(', ')
    : '';

  const blockLines = [
    '<!-- BEGIN:security-architecture -->',
    '## Security Architecture & Core Safeguards',
    '',
    'Bookarium incorporates multi-layered security controls designed into its architecture and synchronized deterministically from live source AST (`scripts/generate-architecture-matrix.js` via `npm run docs:sync`) and enforced in `Pass 5` (`auditSecurityDocumentationParity`):',
    '',
    '> **Visual Security Architecture Diagrams**: For live AST-synced Mermaid flowcharts covering Edge CSP nonces, Login-CSRF `/auth/verify`, fail-closed JWT `amr` recovery/deletion, Fellowship RPC guards, and external trust boundaries, see [**Security Trust Zones & Fellowship Topology**](docs/architecture/security-and-fellowship.md) and [**External Integrations, Failure Modes & Edge Ops**](docs/architecture/integrations-failure-and-ops.md).',
    '',
    '1. **Zero Secret Footprint, Trojan Source Defense, Env Parity & Transitive Boundary Isolation (Pass 0.5 Scanner)**:',
    '   - Automated pre-commit scanning (`scripts/verify-build.js`) prevents accidental commits of API keys, RSA/EC/OpenSSH private keys, GitHub PATs (`github_pat_` & `ghp_`), Supabase tokens (`sbp_`, `sbs_`, `sb_secret_`), Cloudflare R2 / AWS S3 credentials (`AKIA`/`ASIA`, `r2_access_key_id`, `r2_secret_access_key`), OpenAI/Anthropic (`sk-proj-`, `sk-ant-`), Google Cloud/Gemini (`AIza`), npm (`npm_`), Vercel (`vercel_`), and Stripe (`sk_live_`, `rk_live_`) tokens, Base64URL-decoded Supabase `service_role` JWTs, Slack/Discord webhooks, PostgreSQL connection strings with embedded credentials, Unicode Trojan Source bidirectional overrides (`CVE-2021-42574`) and hidden zero-width control characters, tracked `.env*`/`.pem`/`.key` files, oversized binaries (`> 5 MB`), undocumented `NEXT_PUBLIC_*` / `NEXT_PUBLIC_R2_*` variables (`validateEnvAndPrivilegeBoundariesAst` against `.env.example`, blocking `SUPABASE_SERVICE_ROLE_KEY`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in client modules), or direct/transitive client$\\to$server AST dependency leaks (`src/lib/supabase/server.ts`, `src/lib/supabase/middleware.ts`, `src/lib/r2-client.ts`, `next/headers`, `fs`, `child_process`, `zlib`, `net`, `tls`).',
    `2. **7-Pillar OWASP Pre-Commit SAST, Supply-Chain License SCA & ${eslintRuleNames.length}-Rule AST Taint Suite (Pass 0.75 & Pass 7)**:`,
    `   - Automated pre-commit gates (\`npm run security:audit\`, \`scripts/lib/sast-validators.js\`, and \`scripts/eslint-rules/bookarium-security.js\`) enforce seven security pillars alongside a custom ${eslintRuleNames.length}-rule ESLint & Babel AST engine (${eslintRuleNames.length - 2} security/taint rules + 2 engineering/policy governance rules, reported distinctly from \`Pass 5\` documentation/governance checks):`,
    '     1. **Supply-Chain Lockfile Sanity, Offline Copyleft License SCA, Workflow Integrity & CVE Audit**: Enforces `package-lock.json` `lockfileVersion >= 3`, mandatory `sha512-` SRI integrity digests and `https://registry.npmjs.org/` resolution origins on all non-bundled entries (exempting only workspace links and `inBundle`/`bundled` children beneath verified registry+SRI ancestors), `package.json` specifier synchronization, offline `BANNED_PACKAGE_LICENSES` (`GPL`/`AGPL` copyleft detection matching PR `dependency-review.yml`), lockfile `hasInstallScript` allowlisting (`ALLOWED_LOCKFILE_INSTALL_SCRIPT_PACKAGES`), and blocks unauthorized lifecycle hooks including `\'dependencies\'` (`validatePackageLockAndLifecycle`); scans `.github/workflows/*.yml` and `.github/dependabot.yml` for explicit read-only top-level `permissions:` (banning `write-all` and top-level write scopes), 40-char immutable commit-SHA `uses:` pinning, `persist-credentials: false` on every `actions/checkout`, anti-`pull_request_target` write safety, `set -euo pipefail` + `limit=0` validation on sync workflows, full-span `${{ ... }}` untrusted context & comment-resilient YAML block-scalar `run:` shell interpolation safety (including `format`/`toJSON`, `needs.*.outputs`, `github.ref`, & `inputs.*`), per-job zero-checkout `gh` CLI `--repo`/`GH_REPO` scoping, `always() && !cancelled()` guards, `catalog-sync.yml` `refs/heads/master` + `--require-checksum` checks, `release.yml` read-only `verify` vs zero-checkout `contents: write` `publish` job isolation, and Dependabot `cooldown` (`>= 1d`) (`validateGitHubWorkflowSecurity`); and runs both fail-closed runtime `npm audit --omit=dev --audit-level=high` and blocking full-tree `npm audit --audit-level=high` (`0` High/Critical CVEs across runtime & devDependencies, plus `moderate` dev visibility checks).',
    '     2. **API Route Rate Limiting, Per-Method Guard & R2/SSRF Boundary (`validateApiRoutesSecurityAst`, `validateR2ClientSecurityAst`, paired with `no-unsafe-fetch`, `no-client-server-boundary-violation`, & `no-secret-env-or-public-route-leak`)**: Verifies per-HTTP-method `RateLimiter.check()` across function, HOF, and `ExportSpecifier` handlers, `isGlobalFetchCall`, and control-flow-dominating `isAllowedR2EndpointUrl()` guards with zero tainted `fetch()` targets across public API routes plus strict R2-only upstream endpoint verification (`redirect: \'manual\'`, banning runtime Project Gutenberg and mirror host literals across `/api/books/content` and `src/lib/r2-client.ts` via `validateR2ClientSecurityAst`), paired with Pillar 4 ESLint AST rules banning `gutendex.com` / `copyright=true` / direct PG fetches (`enforce-gutenberg-and-copyright-policy`), enforcing per-handler `buildApiSecurityHeaders()` (with no cross-handler bleed), rejecting client/response `{ ...process.env }` spreads (excluding CLI `scripts/`), enforcing `sameSite`/`secure` cookies across function and arrow route handlers, and `@/lib/server-rsc-nav` / `node:http(s)` client isolation (`ADR-080`, `ADR-084`).',
    '     3. **DOM XSS, Reverse Tabnabbing, ReDoS, Double-Escaping & CLI Execution Guard (`no-dangerous-execution`, `no-unsafe-dom-injection`)**: Blocks `eval()`, `new Function()`, string-based `setTimeout`/`setInterval`, non-`false` `shell:` options (`{ shell: true }`, `{ shell: \'/bin/sh\' }`) and raw shell spawns in `src/` and `scripts/` (requiring shell-free `spawn(..., { shell: false })` + `sanitizeLocalDevUrl` in `scripts/open-browser.js`), catastrophic backtracking ReDoS regex literals and static `new RegExp()` literals (`CWE-1333`), `dangerouslySetInnerHTML`, `.innerHTML =`, `.outerHTML =`, `iframe.srcdoc`, `.setAttribute(\'srcdoc\'|\'href\'|\'src\', ...)`, `document.write()`, `.insertAdjacentHTML()`, `.createContextualFragment()`, `.setHTMLUnsafe()`/`.parseHTMLUnsafe()`, `DOMParser.parseFromString` outside `epub-reader.ts` (and `image/svg+xml` everywhere), chained XML/HTML entity `.replace()` double-escaping and double-unescaping (`CWE-116` / `js/double-escaping`), static, TS-cast/constant-folded, and dynamic JSX `href`/`src` URI scheme expressions (`javascript:`/`vbscript:`/`data:text/html,`), `<a target="_blank">` / `window.open(..., \'_blank\')` missing `noopener`/`noreferrer` (`CWE-1022`), and wildcard `postMessage(data, \'*\')` (`CWE-345`), while `sanitizeBookFormatUrl()` constrains client format URLs (`extractBookFormats`) to `https:` (plus opt-in `blob:` exclusively for offline cover previews).',
    '     4. **Open Redirect Sanitization, Categorized Sanitizers, Server/Client/CLI Request Taint & Gutenberg Policy AST Guards (`no-unvalidated-redirect`, `no-tainted-request-sink`, `enforce-gutenberg-and-copyright-policy`)**: Enforces literal-first scoped `sanitizeRedirectPath` and `resolveCanonicalAuthOrigin` (`src/lib/redirect-sanitizer.ts`, `validateRedirectRoutesAst`) across `redirect()`, `permanentRedirect()`, and `Location` headers; performs flow-sensitive AST taint tracking with reassignment eviction, compound-assignment taint propagation, recursive pattern destructuring (`extractPatternBindingNames`), and De Morgan `&&`/`||` guard soundness across server request sources (`request params`, `searchParams.get/getAll()`, `request.headers.get()`, `cookies.get/getAll()`, `request.formData()/formData.get()`, `request.json()`), client navigation sources (`useSearchParams().get()`, `window.location.{href,search,hash,pathname}`, `document.referrer` -> `router.push()`/`replace()` & JSX `href`/`src`/`action`/`formAction` exempting static non-protocol-relative `/path` and `ROUTES.*` prefixes), and CLI `scripts/` `process.argv` inputs (to `shell`, `\'local-dev-url\'`-narrowed `spawn(..., { shell: false })` args, global/alias/optional-chaining `fetch`, `new Request()`, Node `https.get`/`http.get`, `redirect`/`Location`, `DOMParser.parseFromString`, PostgREST `.or()`/`.filter()` `CWE-943`, dynamic `new RegExp()` `CWE-1333`, and external navigation while exempting local CLI flags passed to `fs` paths/computed keys) using categorized sanitizer sets with array/conditional sanitizer intersection (`getNodeSanitizedSinks`); and runs `enforce-gutenberg-and-copyright-policy` to block literal/template/concatenated `fetch()` calls targeting Project Gutenberg hosts across `src/**` & non-test `scripts/**` and enforce 78k-row `public.books` index invariants.',
    '     5. **MIT License & Public Domain (`copyright=false`) Verification**: Verifies `package.json` MIT licensing and validates `copyright !== true` public domain filtering on catalog hooks via Babel AST (`validatePublicDomainFilterAst`).',
    `     6. **PostgreSQL Row Level Security (RLS), Column-Locked Preferences, Privacy-Scoped RPCs, Trigger Isolation & 4-Layer Rule 9 Teardown Parity**: Statically verifies via comment-stripped SQL parsing (\`validateSqlSchemaSecurity\`, \`stripSqlComments\`, \`extractSqlFunctions\`) \`ENABLE ROW LEVEL SECURITY\` across all ${totalDbTableCount} database tables (${publicTableCount} public tables + \`supabase_migrations.schema_migrations\`), explicit 15-column \`GRANT SELECT\` and 14-column \`GRANT UPDATE\` on \`public.profiles\` (with revoked direct \`INSERT\`/\`DELETE\` privileges, locking \`public.profiles.preferences\` & \`deletion_requested_at\` paired with \`public.get_own_profile()\` & index-aligned \`public.get_public_profile_by_username(TEXT)\`), 100% DDL/policy/trigger idempotency (\`CREATE TABLE IF NOT EXISTS\`, \`CREATE INDEX IF NOT EXISTS\`, \`DROP POLICY IF EXISTS\`, \`DROP TRIGGER IF EXISTS\`), \`(select auth.uid())\` \`InitPlan\` scalar subquery wrapping (\`0003_auth_rls_initplan\`) and single-permissive-policy-per-action consolidation (\`0006_multiple_permissive_policies\`), strict non-\`SELECT\` permissive write-RLS isolation (including policies omitting \`FOR\` and requiring exclusive \`TO service_role\`, plus \`status = 'pending'\` + target \`is_public = true\` and accepted-circle \`EXISTS\` checks on \`reader_circles\` / \`symposium_sessions\` inserts), \`SET search_path = ''\` (including trailing attribute clauses and \`$tag$\` delimiters) and \`REVOKE EXECUTE ... FROM PUBLIC, anon\` across all \`SECURITY DEFINER\` functions (including \`public.get_own_profile()\`, 1D-validated privacy-scoped \`public.get_fellow_profiles(UUID[])\`, append-only \`public.invite_rate_limit_events\`-backed \`public.invite_scholar_by_username(TEXT)\` with unified \`uid:<uuid>\` keys, \`public.request_account_deletion_challenge()\`, toggle-gated \`public.get_public_reading_habits(UUID)\` & \`public.get_public_profile_by_username(TEXT)\`, challenge-bound 30-min JWT \`amr\`-gated \`public.delete_current_user()\`, and owner-scoped session RPCs \`public.get_active_sessions()\` with SQL-level IP masking and \`public.revoke_user_session(UUID)\`), full PostgREST RPC revocation (\`REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated\`) across all \`RETURNS TRIGGER\` functions in \`supabase/schema.sql\`, monotonic participant column-lock & dual-100 completion, rate-limit, pinned-accolade & cascade triggers (\`public.enforce_fellowship_update_guard()\`, \`public.enforce_invite_rate_limit()\`, \`public.enforce_pinned_accolade_limit()\`, \`public.cascade_delete_symposium_on_circle_removal()\`, \`public.enforce_profile_immutability()\` on \`INSERT\`/\`UPDATE\`), 9-table advisory-locked per-user row quota triggers (\`public.enforce_user_row_quota()\`), 1D \`array_ndims\`/\`cardinality\` & finite \`NaN\`-free payload/position ceiling \`CHECK\` constraints (\`chk_reading_progress_bounds\`), AST call-graph Rule 9 teardown parity (\`validateRule9AuthStoreParityAst\`, enforcing fail-closed atomic \`delete_current_user()\` error checks, explicit 14-col/per-action outbox payload allowlists in \`auth-payload-utils.ts\` / \`bookshelf-outbox.ts\` / \`annotation-cloud-sync.ts\`, \`prepareStoreForAuthenticatedUser\` cross-account isolation, device/quote/SW Cache Storage cleanup, and local-only \`clearGuestDeviceData()\`), and 1:1 table/column parity with \`src/types/database.types.ts\` (\`Pass 5\`).`,
    `     7. **OWASP HTTP Security Headers, Dual-Layout CSP Boundary, Proxy/Auth AST Guard, Compiled Manifest Parity, Live Loopback HTTP Probe & Service Worker AST Guard**: Verifies all ${Array.isArray(sastModule.REQUIRED_SECURITY_HEADERS) ? sastModule.REQUIRED_SECURITY_HEADERS.length : 7} hardened security headers (${requiredHeadersList}) with absent \`X-Powered-By\` (\`poweredByHeader: false\`) and exact Supabase \`connect-src\` origin pinning, CSP \`object-src 'none'\`, \`frame-ancestors 'none'\`, \`form-action 'self'\`, \`base-uri 'self'\`, \`worker-src 'self' blob:\`, \`!isDev && isHttps\`-gated \`upgrade-insecure-requests\`, zero production \`'unsafe-inline'\` in \`script-src\` on \`/(.*)\` and all \`(app)\` routes (path-scoped \`publicIsrCspHeader\` restricted strictly to the 6 zero-auth \`(public)\` ISR hub prefixes), non-inverted \`isDev\`-gated \`unsafe-eval\` stripping, \`!isDev\` HSTS, and \`X-Frame-Options: DENY\` in both \`next.config.ts\` (\`validateNextConfigSecurityHeadersAst\`) and \`src/lib/csp.ts\` (\`validateCspBuilderAst\`), Edge proxy/opt-in geo/auth-cookie hardening rejecting hardcoded falsy \`secure\` attributes (\`validateProxyAndAuthHardeningAst\`), compiled \`.next/routes-manifest.json\` parity (\`validateNextBuildHeaderManifest\` in \`Pass 7\`), live loopback \`127.0.0.1\` \`next start\` response probing (\`validateLiveHttpSecurityResponse\` verifying runtime OWASP headers, absent \`X-Powered-By\`, per-request cryptographic CSP nonce rotation on \`/\`, \`/privacy\`, \`/terms\`, & \`/auth/verify\`, nonce-free \`(public)\` ISR hub & API caching, \`403\` Fetch Metadata anti-deeplink/cross-site rejections on \`/api/books/content\` & \`/covers/*\`, \`400\` legacy \`type=card\` / SSRF / param / invalid-ID rejections, \`/auth/verify\` \`no-store\` + \`no-referrer\` headers, \`307\` canonical \`?s=\` redirects, and \`no-store\` + \`CORP: same-origin\` origin-locked \`/auth/callback\` redirects), and Babel AST verification of \`public/sw.js\` (\`validateServiceWorkerSecurity\`).`,
    '3. **Continuous Cloud Code Scanning & PR Supply-Chain Review (GitHub CodeQL & Dependency Review)**:',
    '   - [`.github/workflows/codeql.yml`](.github/workflows/codeql.yml) (`push`/`pull_request` on `main`/`master`/`dev` + `cron: 30 1 * * 1`) continuously analyzes `javascript-typescript` and `actions` workflows into GitHub Security SARIF alerts, while [`.github/workflows/dependency-review.yml`](.github/workflows/dependency-review.yml) gates PRs against high/critical dependency CVEs and incompatible copyleft (`GPL`/`AGPL`) licenses.',
    '4. **PostgreSQL Row Level Security (RLS)**:',
    `   - Cloud synchronization utilizes Supabase PostgreSQL with strict RLS policies (\`(select auth.uid()) = user_id\`, participant isolation, and read-only public catalog policies) across all ${totalDbTableCount} database tables: ${publicTableList.join(', ')}. Users cannot read, mutate, or delete private records belonging to other accounts.`,
    '5. **Public Domain Integrity & Safe Ingestion**:',
    '   - All catalog queries strictly enforce `copyright=false`. Ingested Gutenberg texts are parsed through isolated Web Workers and sanitized reflow algorithms to guard against script injection (XSS), while weekly catalog ingestion (`scripts/sync-gutenberg-catalog.js`, `scripts/lib/gutenberg-rsync.js`) uses official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`pg_catalog.csv.gz` & `rdf-files.tar.bz2` only, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic port-873 `rsync` failover (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`, `--list-only` `expectedBytes` checks, `30s` CI progress heartbeats, `< 64 KB/s` throttle failover), `MAX_RDF_UNCOMPRESSED_BYTES` (`6 GiB`) / `MAX_RDF_LINE_BYTES` (`2 MiB`) + `tarProc.kill()` streaming bounds, fail-closed `tar`/`rsync` exit status, strict integer flag parsing, wire `SHA-256` digests, and companion `.sha256` sidecars (`crypto.timingSafeEqual`).',
    '6. **Offline-First Data Isolation**:',
    '   - Stored books, notes, and reading positions reside in client-side browser storage (`localStorage` and `IndexedDB`) and are never exposed to untrusted third-party trackers or ad networks.',
    '7. **Automated Validator, Policy & Custom ESLint Rule Inventory (AST-Synced)**:',
    `   - **${eslintRuleNames.length} Custom ESLint & Babel AST Rules (\`scripts/eslint-rules/bookarium-security.js\`)**: ${formattedRules}.`,
    `   - **${sastValidators.length} Stateless SAST / Parity Validators (\`scripts/lib/sast-validators.js\`)**: ${formattedValidators}.`,
    `   - **${sastConstants.length} Enforced Security Policy Constants**: ${formattedConstants}.`,
    '',
    '---',
    '',
    '## 🛡️ Enterprise Defense-in-Depth & Resiliency Matrix',
    '',
    'Bookarium implements a comprehensive defense-in-depth model across the edge, serverless runtime, CI/CLI ingestion pipelines, and offline client layers:',
    '',
    '| Security Vector | Implementation & File Path | Protection Mechanism |',
    '|---|---|---|',
    `| **Sliding-Window Rate Limiting** | [\`src/lib/rate-limiter.ts\`](src/lib/rate-limiter.ts) & [\`src/lib/api-utils.ts\`](src/lib/api-utils.ts) | Zero-dependency \`globalThis\`-anchored sliding-window rate limiters with MRU tail refresh and IPv6 \`/64\` prefix normalization (\`getRateLimitClientKey\`) isolating serverless compute, Supabase Auth, and private Cloudflare R2 reads by endpoint mode (\`booksApiRateLimiter\`: ${runtimeSpec.rateLimits.booksApi} req/min on \`/api/books\`, \`/api/books/taxonomies\`, and \`/api/books/translations\`; \`bookContentRateLimiter\`: ${runtimeSpec.rateLimits.bookContent} req/min on verified same-origin \`/api/books/content\` text & archives; \`bookContentUnverifiedRateLimiter\`: ${runtimeSpec.rateLimits.bookContentUnverified} req/min on contextless raw text & archives; \`bookCardRateLimiter\`: ${runtimeSpec.rateLimits.bookCard} req/min on \`/og/books/[file]\` \`next/og\`; \`bookCoverRateLimiter\`: ${runtimeSpec.rateLimits.bookCover} req/min on \`type=cover\` & \`/covers/[file]\`; \`profileCardRateLimiter\`: ${runtimeSpec.rateLimits.profileCard} req/min on \`/api/profiles/card\`; \`authCallbackRateLimiter\`: ${runtimeSpec.rateLimits.authCallback} req/min on \`/auth/callback\`), with automatic 30s GC + \`>= 10s\` throttled capacity eviction, fail-closed rightmost-hop IP extraction, \`429 Too Many Requests\` (\`Cache-Control: no-store, max-age=0\` + \`Retry-After\`), and companion Vercel Dashboard Firewall / WAF rules. |`,
    `| **${eslintRuleNames.length}-Rule ESLint & Babel AST Request-Taint Engine** | [\`scripts/eslint-rules/bookarium-security.js\`](scripts/eslint-rules/bookarium-security.js) & [\`scripts/verify-build.js\`](scripts/verify-build.js) | Dual-engine static security analyzer running continuously in ESLint 10 (\`npm run lint\`) and standalone Babel AST verification across \`src/\`, \`scripts/**/*.{js,cjs}\`, \`public/sw.js\`, and root JS/TS config files (\`npm run security:audit\`, with explicit \`ast-parse-error\` reporting), enforcing all ${eslintRuleNames.length} custom rules (${formattedRules}) across server, client (\`useSearchParams()\`/\`window.location\`/\`document.referrer\` -> \`router.push\`/\`replace\` & JSX navigation/src), and CLI (\`process.argv\`, non-\`false\` \`shell:\` ban, \`'local-dev-url'\`-narrowed \`spawn\`, Node \`https.get\`/\`http.get\`) paths with reassignment eviction, De Morgan guard soundness, & array/conditional sanitizer intersection. |`,
    '| **Stateless Babel AST Validators, Offline Copyleft SCA & Circular Security Doc Parity** | [`scripts/lib/sast-validators.js`](scripts/lib/sast-validators.js) & [`scripts/lib/sast-validators.test.ts`](scripts/lib/sast-validators.test.ts) | Isolated pure validators tested adversarially in Vitest enforcing offline `package-lock.json` `GPL`/`AGPL` copyleft & non-bundled SRI detection (`BANNED_PACKAGE_LICENSES`, `BANNED_LIFECYCLE_HOOKS` incl. `\'dependencies\'`), AST env/API (dominance + HOF/specifier handlers)/redirect/public-domain/Rule-9/SW/header/workflow/SQL/hook checks, `Pass 7` compiled routes-manifest & live `127.0.0.1` `next start` HTTP/redirect probe verification (`validateLiveHttpSecurityResponse`), and fail-closed `Pass 5` circular parity across `SECURITY.md` (`auditSecurityDocumentationParity`). |',
    '| **Catalog Feed HTTPS Primary, `rsync` Failover & Snapshot `.sha256` Integrity** | [`scripts/sync-gutenberg-catalog.js`](scripts/sync-gutenberg-catalog.js), [`scripts/lib/gutenberg-rsync.js`](scripts/lib/gutenberg-rsync.js) & [`.github/workflows/catalog-sync.yml`](.github/workflows/catalog-sync.yml) | Acquires strictly the 2 official bulk feed archives (`pg_catalog.csv.gz`, `rdf-files.tar.bz2`) via `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic `rsync` `::gutenberg-epub/feeds/` failover (`ftp.ibiblio.org` -> `aleph.gutenberg.org`, `--list-only --no-motd` freshness ranking, `30s` CI progress heartbeats, `< 64 KB/s` throttle failover past `45s`), bounds RDF decompression (`6 GiB` total / `2 MiB` line + `tarProc.kill()`), validates strict integer `--limit=`/`--batch-size=` flags and Markdown-escaped step summaries, fails closed on non-zero `tar`/`rsync` exit codes so damaged/incomplete archives never parse or partially mutate Supabase, logs wire `SHA-256` digests & active transport to `$GITHUB_STEP_SUMMARY`, preserves cached/live-DB `copyright: true` flags and defers unverified brand-new rows during total RDF outages (`reconcileBatchWithoutRdfRights`), and protects `catalog-cache` GitHub Release snapshots with atomic `.sha256` sidecars, `--require-checksum`, `refs/heads/master` branch guards, and `crypto.timingSafeEqual` verification. |',
    '| **Authoritative Catalog & Cloud Outage Immunity** | [`src/lib/catalog/`](src/lib/catalog/), [`src/lib/r2-client.ts`](src/lib/r2-client.ts), [`src/stores/useBookshelfStore.ts`](src/stores/useBookshelfStore.ts) & [`src/lib/bookshelf-cloud-sync.ts`](src/lib/bookshelf-cloud-sync.ts) | Primary Supabase PostgreSQL catalog (`public.books`) with bundled curated archive fallback (`src/lib/catalog/curated-fallback.ts`) when unconfigured, fail-closed `HTTP 503` protection against degraded CDN caching, and strict private Cloudflare R2 asset streaming (`covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, failing closed with `404`/`503` and zero runtime Project Gutenberg fallback or browser cover hotlinking). Reading positions, bookmarks, audio telemetry, account profiles, annotations, and downloaded texts/archives remain 100% functional offline via IndexedDB and local Zustand storage, with automatic `online` event reconciliation (`flushOutbox`). |',
    '| **HTTP Security Headers & Dual-Layout CSP Boundary** | [`next.config.ts`](next.config.ts), [`src/lib/csp.ts`](src/lib/csp.ts) & [`src/proxy.ts`](src/proxy.ts) | Enforces `poweredByHeader: false` (`X-Powered-By` stripped) and strict zero-`\'unsafe-inline\'` production `script-src` Content-Security-Policy on `/(.*)` and all `(app)` routes with per-request 128-bit cryptographic nonces (`\'nonce-<base64>\' \'strict-dynamic\'`), while path-scoping `publicIsrCspHeader` (`script-src \'self\' \'unsafe-inline\'`, zero prod `\'unsafe-eval\'`, `object-src \'none\'`, `frame-ancestors \'none\'`) strictly to the 6 cookie-free zero-auth `(public)` ISR discovery hub prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`) alongside `COOP: same-origin`, HSTS (`max-age=63072000; includeSubDomains; preload`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, and `Permissions-Policy`. |',
    '| **Public Auth Bot & Abuse Defense (Turnstile & Honeypot)** | [`src/components/auth/TurnstileChallengePanel.tsx`](src/components/auth/TurnstileChallengePanel.tsx), [`src/components/auth/TurnstileWidget.tsx`](src/components/auth/TurnstileWidget.tsx), [`src/components/auth/AuthModal.tsx`](src/components/auth/AuthModal.tsx), [`src/components/auth/EmailSentView.tsx`](src/components/auth/EmailSentView.tsx), [`src/components/account/AccountDeleteModal.tsx`](src/components/account/AccountDeleteModal.tsx), [`src/components/account/AccountPasswordFormCard.tsx`](src/components/account/AccountPasswordFormCard.tsx), [`src/components/account/AccountIdentityCard.tsx`](src/components/account/AccountIdentityCard.tsx), [`src/app/(app)/auth/confirm-deletion/page.tsx`](<src/app/(app)/auth/confirm-deletion/page.tsx>) & [`src/stores/useAuthStore.ts`](src/stores/useAuthStore.ts) | Shared zero-dependency lazy-loaded Cloudflare Turnstile Managed CAPTCHA panel (`TurnstileChallengePanel` / `TurnstileWidget`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `render=explicit`, automatic single-use token reset on submission/view change, zero scripts/UI rendered when blank) protecting `AuthModal` (sign-in, sign-up, magic link, forgot-password), `EmailSentView` resends, `AccountPasswordFormCard` password updates & reset emails, `AccountIdentityCard` verification resends, `AccountDeleteModal`, and `/auth/confirm-deletion` resend confirmation while forwarding `captchaToken` verification across all 5 public Supabase GoTrue endpoints (`signInWithPassword`, `signUpWithPassword`, `signInWithOtp`, `resetPasswordForEmail`, `resendVerificationEmail`), paired with an off-screen `website_url` Honeypot input (`tabIndex={-1}`, `aria-hidden="true"`) in `AuthModal` that silently blocks automated form-filling bots. |',
    `| **SSRF, R2 SigV4 & CLI Feed Bounding** | [\`src/app/api/books/content/route.ts\`](src/app/api/books/content/route.ts), [\`src/lib/r2-client.ts\`](src/lib/r2-client.ts), [\`scripts/lib/r2-sigv4.js\`](scripts/lib/r2-sigv4.js), [\`scripts/sync-gutenberg-catalog.js\`](scripts/sync-gutenberg-catalog.js), [\`scripts/sync-r2-assets.js\`](scripts/sync-r2-assets.js), [\`scripts/scan-r2-content.js\`](scripts/scan-r2-content.js), [\`scripts/ingest-translations.js\`](scripts/ingest-translations.js) & [\`scripts/sync-featured-quotes.js\`](scripts/sync-featured-quotes.js) | Server-only and CI AWS SigV4 R2 requests (\`R2_ACCOUNT_ID\`/\`R2_BUCKET_NAME\` regex validation, \`assertValidR2ConfigIfPresent\` partial/malformed fail-fast, read-fail/union-merged \`_meta/r2-sync-state.json.gz\` protection with \`unrecoverableTexts\` rich-fallback cooldown separation, \`isAllowedR2EndpointUrl\`, \`redirect: 'manual'\`, pre-read \`stat.size\` checks & per-pass \`--max-size=\` rsync caps across \`MAX_R2_COVER_BYTES\`, \`MAX_RSYNC_TEXT_WIRE_BYTES = 32 MiB\`, & \`MAX_R2_ARCHIVE_BYTES\`, bounded \`${runtimeSpec.r2.maxBookMb} MB\` gzip \`maxOutputLength\`, \`${runtimeSpec.r2.maxArchiveMb} MiB\` \`MAX_R2_ARCHIVE_BYTES\` w/ \`PK\\x03\\x04\` magic-byte verification & \`${Math.round(runtimeSpec.r2.archiveStreamIdleTimeoutMs / 1000)}s\` idle timeout, \`${runtimeSpec.r2.maxCoverMb} MB\` JPEG \`FF D8 FF\` cover ceiling, Read-Only Vercel vs bucket-scoped Read/Write CI token separation, \`RICH_FALLBACK_BATCH_SIZE = ${runtimeSpec.cli.r2RichFallbackBatchSize}\`, plus zero-\`npm ci\` literal \`indexOf\` R2 \`.txt.gz\` integrity auditing & Markdown-escaped summaries), operand-guarded shell-free targeted \`spawn('rsync', ..., { shell: false })\` (\`assertSafeRsyncOperand\`, \`--\` separators, \`['--', 'rsync', ...]\` WSL boundary) with strict host/filename allowlists (\`RSYNC_HOSTS\`, \`isAllowedRsyncFeedFile\`, \`resolveFeedRsyncRemoteSpec\`, \`${Math.round(runtimeSpec.cli.feedThrottleWarmupMs / 1000)}s\` throttle warmup) and zero HTTP/HTTPS PG requests, fail-closed \`filterValidCatalogBookIds\`, and strict \`copyright !== true\` upload ban + \`${Math.round(runtimeSpec.cli.r2MinActiveForPrune / 1000)}k\`-book withdrawn delete guard. |`,
    `| **API Query Allowlisting, Bounds & CORP / Fetch Metadata Isolation** | [\`src/lib/api-utils.ts\`](src/lib/api-utils.ts), [\`src/lib/catalog/query-parser.ts\`](src/lib/catalog/query-parser.ts), [\`src/lib/catalog/supabase-query-builder.ts\`](src/lib/catalog/supabase-query-builder.ts), [\`src/lib/catalog/catalog-mappers.ts\`](src/lib/catalog/catalog-mappers.ts) & [\`src/lib/catalog/supabase-provider.ts\`](src/lib/catalog/supabase-provider.ts) | Strict per-route query parameter allowlists (\`hasUnexpectedQueryParams\` across \`/api/books\`, \`/api/books/taxonomies\` [\`kind\` or mutually exclusive \`author_slug\` matching \`/^[a-z0-9-]{1,80}$/\`], \`/api/books/translations\`, \`/api/books/content\` [\`id\`, \`type\` only — legacy \`type=card\` retired -> \`400 no-store\`], rejecting unknown params and production \`?country=\` with \`400 no-store\`), numeric/length caps, \`nosniff\`, \`Cross-Origin-Resource-Policy\` (\`cross-origin\` exclusively for \`/og/books/[file]\`, \`/og/site.png\`, and \`/api/profiles/card\` OpenGraph PNGs; \`same-origin\` across catalog JSON, taxonomies JSON, translations JSON, text/archive streams, cover proxies, and error responses), and W3C Fetch Metadata anti-deeplink, cross-site & raw-text scraper UA isolation (\`guardContentAssetRequest\` + \`isDisallowedRawTextBotUserAgent\` -> \`403 no-store\` without mutating \`Vary\`). |`,
    '| **Open Redirect, Login-CSRF & Canonical Auth Origin Defense** | [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts), [`src/app/(app)/auth/verify/page.tsx`](<src/app/(app)/auth/verify/page.tsx>) & [`src/lib/redirect-sanitizer.ts`](src/lib/redirect-sanitizer.ts) | Path sanitization (`sanitizeRedirectPath`) guaranteeing OAuth and magic-link redirect paths strictly originate from trusted relative roots while rejecting ASCII control chars (`/%09/`, `%0a`, `%0d`), backslashes, and WHATWG URL origin escapes, paired with `authCallbackRateLimiter`, `512`-char token caps, Login-CSRF protection routing bare `GET /auth/callback?token_hash=...` (`307 no-store`) through a zero-inline-script `/auth/verify` confirmation form (`Cache-Control: no-store, max-age=0`, `Referrer-Policy: no-referrer`) backed by same-origin `Origin`/`Sec-Fetch-Site`-checked `POST /auth/callback`, and canonical origin normalization (`resolveCanonicalAuthOrigin` blocking loopback origins on Vercel/configured production, `buildAuthRedirectUrl`) so protected Vercel preview URLs never leak into outgoing confirmation emails. |',
    '| **Next.js Edge Session Proxy & Protocol-Aware Cookies** | [`src/proxy.ts`](src/proxy.ts), [`src/lib/csp.ts`](src/lib/csp.ts), [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts), [`src/lib/api-utils.ts`](src/lib/api-utils.ts) & [`src/lib/supabase/client.ts`](src/lib/supabase/client.ts) | Lightweight edge proxy excluding stateless CDN/API routes (`/covers/*`, `/og/*`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`) and all 6 read-only `(public)` ISR hub prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`) via `config.matcher`, fast-rejecting CMS/webshell/secret scanner probes (`isScannerProbePathname` -> cacheable `404`) and all `24` disallowed scraper bots (`isDisallowedScraperBotUserAgent` -> cacheable `403` `s-maxage=86400`), scrubbing client-supplied `x-nonce`/`x-bookarium-*` headers, stamping per-request 128-bit CSP nonces strictly on matched `(app)` HTML document navigations, enforcing `guardContentAssetRequest` directly inside `/covers/[file]` and `/api/books/content`, conditionally stamping `bookarium-geo-country` only on non-prefetch, non-bot HTML routes when changed, and invoking `@supabase/ssr` `updateSession` with `sanitizeForwardedUserAgent` and protocol-aware `Secure` cookies. |',
    `| **ReDoS & Main Thread Protection** | [\`src/lib/gutenberg/\`](src/lib/gutenberg/) & [\`src/lib/gutenberg-parser.ts\`](src/lib/gutenberg-parser.ts) | Non-backtracking linear-time regular expressions (bounded trailing newlines/whitespace and non-overlapping quote quantifiers across \`segmentation.ts\` & \`passages.ts\`) and bounded passage analysis window (default ${runtimeSpec.parser.passageScanBytes.toLocaleString('en-US')} characters, expanding up to ${(900 * 1024).toLocaleString('en-US')} when \`maxPassages > 5\`) eliminating regular expression denial of service (ReDoS) and event loop freezing on massive multi-megabyte classical tomes. |`,
    `| **Client-Side EPUB / HTML Archive Sanitization, Export CSP & Zip-Bomb Defense** | [\`src/lib/epub/epub-reader.ts\`](src/lib/epub/epub-reader.ts), [\`src/lib/epub/export-rich-formats.ts\`](src/lib/epub/export-rich-formats.ts), [\`src/lib/gutenberg/export-html.ts\`](src/lib/gutenberg/export-html.ts), [\`src/lib/gutenberg/export-shared.ts\`](src/lib/gutenberg/export-shared.ts), [\`src/lib/utils.ts\`](src/lib/utils.ts) & [\`src/components/reader/EpubContentRenderer.tsx\`](src/components/reader/EpubContentRenderer.tsx) | Pre-decompression \`fflate\` filter bounds enforce \`${runtimeSpec.epub.maxCompressedMb} MiB\` compressed / \`${runtimeSpec.epub.maxUnpackedMb} MiB\` unpacked / \`${runtimeSpec.epub.maxEntryCount.toLocaleString('en-US')}\`-entry / \`500\`-spine limits, stored-entry size integrity, duplicate check, and Windows drive/traversal rejection before inflation; namespace-scoped (\`html\`/\`svg\`/\`math\`) \`DOMParser\` allowlist enforces strict \`xmlns\`, safe \`fill\`/\`stroke\` hex/color literals (banning \`url(...)\`), drops stray HTML \`<title>\`, scopes \`epub-\` IDs/\`#href\`s to \`containerRef\`, renders pure React JSX AST nodes (zero \`dangerouslySetInnerHTML\`, \`<script>\`, \`<iframe>\`, \`on*\`, \`@font-face\`, external HTTP media, or \`image/svg+xml\` \`blob:\` URLs), pairs magic-byte raster sniffing (\`detectRasterImageMimeType\`) + strict \`resolveBookCoverUrl\` URI validation, embeds \`<meta http-equiv="Content-Security-Policy">\` in standalone \`.html\` exports, and enforces \`evaluateLocalBookCopyright\` / \`verifyLocalBookCopyrightAccess\` across offline archives and exports. |`,
    `| **Relational Data Purge, Remote Session Revocation & Account Deletion** | [\`src/stores/useAuthStore.ts\`](src/stores/useAuthStore.ts), [\`src/lib/sync-utils.ts\`](src/lib/sync-utils.ts), [\`src/lib/auth-profile-sync.ts\`](src/lib/auth-profile-sync.ts), [\`src/lib/auth-credentials-actions.ts\`](src/lib/auth-credentials-actions.ts), [\`src/lib/auth-recovery.ts\`](src/lib/auth-recovery.ts) & [\`src/app/providers.tsx\`](src/app/providers.tsx) | Pre-sign-out 7-store flush (\`flushAllPendingWritesBeforeSignOut\`), \`prepareStoreForAuthenticatedUser\` cross-account isolation (\`waitForActiveLocalStoreCleanup\`), \`MIN_PASSWORD_LENGTH = 8\` & \`requestPasswordReauthentication()\`/\`reauthNonce\` password/email-update verification + atomic RPC-first cascading cleanup across all ${userLinkedCount} user-linked PostgreSQL tables (${userLinkedTablesList}) via fail-closed \`public.delete_current_user()\` enforcing a fresh (\`<= 30 min\`) signed JWT \`amr\` \`'otp'\`/\`'magiclink'\` check (\`isDeletionSessionAmrVerified\`) and \`auth.users\`/\`storage.objects\` erasure, offline pre-guards, minimized \`bookarium-auth-profile\` \`localStorage\` PII (\`sanitizePersistedAuthUser()\`), cross-device deletion callback notice (\`/?auth_notice=deletion_cross_device\`), best-effort post-cascade \`{ scope: 'global' }\` session revocation (distinct from single-browser default \`signOut('local')\`, \`{ scope: 'others' }\` peer revocation via \`auth-credentials-actions.ts\`, owner-scoped \`public.get_active_sessions()\`/\`public.revoke_user_session(UUID)\` controls, and automatic visible-tab/focus/reconnect \`verifyActiveSessionValidity\` teardown on \`403 session_not_found\`), guest \`clearGuestDeviceData()\` device reset on \`/account\` (\`device-wipe\` \`BroadcastChannel\`), and complete erasure of \`useAuthStore\` session/profile state plus all 8 local user/preference Zustand stores (\`useBookshelfStore\`, \`useAnnotationStore\`, \`useHabitsStore\`, \`useAccoladesStore\`, \`useFellowshipStore\`, \`useReaderStore\`, \`usePreferencesStore\`, \`useThemeStore\`, preserving guest theme on standard non-wipe sign-outs while clearing authenticated \`customDefaults\`/\`speechVoiceURI\`) (preserving \`useJurisdictionStore\`), \`bookarium-app-shell-*\` Cache Storage, IndexedDB offline volumes, and local quote caches. |`,
    '| **Anti-Enumeration Scholar Sanctuaries** | [`src/components/profile/PrivateProfileNotice.tsx`](src/components/profile/PrivateProfileNotice.tsx), [`src/app/(app)/u/[username]/page.tsx`](<src/app/(app)/u/[username]/page.tsx>), [`src/app/(app)/u/[username]/layout.tsx`](<src/app/(app)/u/[username]/layout.tsx>) & [`src/app/api/profiles/card/route.ts`](src/app/api/profiles/card/route.ts) | Strict opt-in privacy default (`is_public = false`), unified "Scholar Sanctuary Not Found" state & neutral generic Bookarium OpenGraph PNG fallback preventing user enumeration across private and non-existent handles (`503 no-store` on transient DB unavailability), strict whitespace-checked unpadded Base64URL handle-salted `?s=` profile card tokens (`decodeProfileCardShareToken`), and zero-PII exposure ensuring emails and auth credentials are never queried or rendered. |',
    '| **Jurisdictional Copyright & Geo-IP Resolution** | [`src/lib/country-resolver.ts`](src/lib/country-resolver.ts) & [`src/lib/copyright-engine.ts`](src/lib/copyright-engine.ts) | Strict territorial copyright compliance enforcing U.S. 17 U.S.C. § 304 (`<= 1930`), Life+70 (EU/UK/CA/AU), Life+80 (CO/ES/GQ/GT/HN/VC/WS incl. Life+75 conservative), and Life+100 (MX/CI/JM incl. Life+95 conservative) rules with fail-closed author longevity heuristics. In production, Vercel edge IP headers (`x-vercel-ip-country`) and opt-in `TRUST_CLOUDFLARE_HEADERS`-gated `cf-ipcountry` strictly gate catalog filtering (`GLOBAL` normalized on `?pool=quotes`/`include_restricted_metadata=true`, coordinated with dynamic `resolveVaryCountryHeader()`) and return `HTTP 451 Unavailable For Legal Reasons` (`s-maxage=86400`, country-varied; or `503 no-store` on `consumeBookMetadataStatus` `unavailable`) for protected text, archive, and card streams. In local development, automatically infers developer\'s physical country via System Timezone (`Europe/Bucharest` $\\rightarrow$ `RO` / Life+70) with optional `.env.local` (`DEV_COUNTRY=XX`) and browser query override (`?country=XX`) support. |',
    '<!-- END:security-architecture -->',
  ].join('\n');

  const securityContent = fs.readFileSync(securityPath, 'utf-8');
  const markerRegex = /<!-- BEGIN:security-architecture -->[\s\S]*?<!-- END:security-architecture -->/;
  if (!markerRegex.test(securityContent)) {
    throw new Error(
      'SECURITY.md is missing "<!-- BEGIN:security-architecture -->" / "<!-- END:security-architecture -->" markers.'
    );
  }
  const updatedSecurity = securityContent.replace(markerRegex, () => blockLines);
  const normalizeEol = (s) => String(s || '').replace(/\r\n/g, '\n');
  if (normalizeEol(updatedSecurity) === normalizeEol(securityContent)) {
    console.log('✔ [IDEMPOTENT] SECURITY.md security architecture unchanged. Preserving existing file.');
  } else {
    fs.writeFileSync(securityPath, updatedSecurity, 'utf-8');
    console.log('✔ [SUCCESS] AST-synced SECURITY.md security architecture updated successfully.');
  }
}

function syncWorkflowRunbookDocument() {
  const actionsDocPath = path.join(rootDir, 'docs', 'GITHUB_ACTIONS.md');
  if (!fs.existsSync(actionsDocPath)) return;

  const { workflows, dependabotUpdates } = extractWorkflowSpecCatalog(rootDir);
  if (workflows.length === 0) return;

  const workflowDisplayOrder = [
    'catalog-sync.yml',
    'catalog-tag-sync.yml',
    'r2-sync.yml',
    'r2-content-scan.yml',
    'translations-sync.yml',
    'quotes-sync.yml',
    'cache-purge.yml',
    'ci.yml',
    'codeql.yml',
    'dependency-review.yml',
    'release.yml',
  ];

  const sortedWorkflows = [...workflows].sort((a, b) => {
    const ia = workflowDisplayOrder.indexOf(a.filename);
    const ib = workflowDisplayOrder.indexOf(b.filename);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return compareCodepoint(a.filename, b.filename);
  });

  const secretOrder = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'R2_ACCOUNT_ID',
    'R2_BUCKET_NAME',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'GUTENBERG_CONTACT_EMAIL',
    'VERCEL_API_TOKEN',
    'VERCEL_PROJECT_ID',
    'VERCEL_TEAM_ID',
  ];
  const sortSecrets = (list) =>
    [...list].sort((a, b) => {
      const ia = secretOrder.indexOf(a);
      const ib = secretOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return compareCodepoint(a, b);
    });

  const workflowRunbookMeta = {
    'catalog-sync.yml': {
      requiredSecrets: [
        'NEXT_PUBLIC_SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'R2_ACCOUNT_ID',
        'R2_BUCKET_NAME',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
      ],
      starredSecrets: ['R2_SECRET_ACCESS_KEY'],
      appendBuiltinToken: true,
    },
    'catalog-tag-sync.yml': {
      requiredNoneLabel: 'Built-in `GITHUB_TOKEN`',
    },
    'r2-sync.yml': {
      dispatchOnlyNote: 'Manual Backfill',
      requiredSecrets: ['R2_ACCOUNT_ID', 'R2_BUCKET_NAME', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
      starredSecrets: ['R2_SECRET_ACCESS_KEY'],
      appendBuiltinToken: true,
    },
    'r2-content-scan.yml': {
      dispatchOnlyNote: 'Manual Read Audit',
      noNpmCiNote: '~5s',
      requiredSecrets: ['R2_ACCOUNT_ID', 'R2_BUCKET_NAME', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
      starredSecrets: ['R2_SECRET_ACCESS_KEY'],
    },
    'quotes-sync.yml': {
      dispatchOnlyNote: 'Manual Override',
      requiredSecrets: [
        'NEXT_PUBLIC_SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'R2_ACCOUNT_ID',
        'R2_BUCKET_NAME',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
      ],
    },
    'translations-sync.yml': {
      dispatchOnlyNote: 'Manual Override',
      requiredSecrets: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
    },
    'cache-purge.yml': {
      dispatchOnlyNote: 'Selective Purge',
      noNpmCiNote: '~5s',
      requiredSecrets: ['VERCEL_API_TOKEN', 'VERCEL_PROJECT_ID'],
      starredSecrets: ['VERCEL_API_TOKEN', 'VERCEL_PROJECT_ID'],
    },
    'ci.yml': {
      requiredNoneLabel: '**None** *(Zero keys)*',
    },
    'codeql.yml': {
      noNpmCiNote: 'Native CodeQL',
      requiredNoneLabel: '**None** *(Public Repo)*',
    },
    'dependency-review.yml': {
      noNpmCiNote: 'GitHub Graph',
      requiredNoneLabel: '**None** *(Public Repo)*',
    },
    'release.yml': {
      dispatchHint: ' (`tag`)',
      requiredNoneLabel: 'Built-in `GITHUB_TOKEN`',
    },
  };

  const weekdayNames = [
    'Sundays',
    'Mondays',
    'Tuesdays',
    'Wednesdays',
    'Thursdays',
    'Fridays',
    'Saturdays',
    'Sundays',
  ];
  const formatCronDescription = (cronExpr) => {
    const parts = String(cronExpr || '').trim().split(/\s+/);
    if (parts.length !== 5) return '';
    const [minute, hour, dom, mon, dow] = parts;
    if (dom === '*' && mon === '*' && /^[0-7]$/.test(dow) && /^\d+$/.test(hour) && /^\d+$/.test(minute)) {
      const dayLabel = weekdayNames[Number(dow)];
      return ` (${dayLabel} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} UTC)`;
    }
    return '';
  };

  const formatWorkflowTriggersCell = (wf, meta) => {
    const parts = [];
    const hasPushBranches = wf.pushBranches.length > 0;
    const hasPrBranches = wf.pullRequestBranches.length > 0;
    const hasPushTags = wf.pushTags.length > 0;

    if (hasPushBranches && hasPrBranches && wf.pushBranches.join(',') === wf.pullRequestBranches.join(',')) {
      parts.push(`\`push\` & \`pull_request\` on ${wf.pushBranches.map((b) => `\`${b}\``).join(', ')}`);
    } else {
      if (hasPushTags) {
        parts.push(`\`push\` tags ${wf.pushTags.map((t) => `\`${t}\``).join(', ')}`);
      }
      if (hasPushBranches) {
        parts.push(`\`push\` on ${wf.pushBranches.map((b) => `\`${b}\``).join(', ')}`);
      }
      if (hasPrBranches) {
        parts.push(`\`pull_request\` on ${wf.pullRequestBranches.map((b) => `\`${b}\``).join(', ')}`);
      }
    }

    if (wf.cron) {
      parts.push(`\`cron: ${wf.cron}\`${formatCronDescription(wf.cron)}`);
    }

    if (wf.hasWorkflowDispatch) {
      if (parts.length === 0) {
        const note = meta.dispatchOnlyNote ? ` *(${meta.dispatchOnlyNote})*` : '';
        parts.push(`\`workflow_dispatch\` only${note}`);
      } else {
        parts.push(`\`workflow_dispatch\`${meta.dispatchHint || ''}`);
      }
    }

    return parts.join('<br>+ ');
  };

  const formatPermissionsCell = (wf) => {
    const hasTop = wf.topPermissions.length > 0;
    const hasJob = wf.jobPermissions.length > 0;
    if (hasTop && hasJob) {
      return `Top: ${wf.topPermissions.map((p) => `\`${p}\``).join(', ')}<br>Job: ${wf.jobPermissions.map((p) => `\`${p}\``).join(', ')}`;
    }
    if (hasTop) return wf.topPermissions.map((p) => `\`${p}\``).join(', ');
    if (hasJob) return wf.jobPermissions.map((p) => `\`${p}\``).join(', ');
    return '—';
  };

  const formatConcurrencyCell = (wf) => {
    if (!wf.concurrencyGroup) return '—';
    const isPrCancel = String(wf.concurrencyCancelInProgress || '').includes('pull_request');
    return `\`${wf.concurrencyGroup}\`${isPrCancel ? ' *(PR cancel)*' : ''}`;
  };

  const formatNpmCiCell = (wf, meta) => {
    if (wf.usesNpmCi) return 'Yes';
    return `**No** *(${meta.noNpmCiNote || '~5s'})*`;
  };

  const formatSecretsCells = (wf, meta) => {
    const externalSecrets = wf.secrets.filter((s) => s !== 'GITHUB_TOKEN');
    const reqSet = new Set(meta.requiredSecrets || []);
    const starSet = new Set(meta.starredSecrets || []);
    const requiredList = sortSecrets(externalSecrets.filter((s) => reqSet.has(s)));
    const optionalList = sortSecrets(externalSecrets.filter((s) => !reqSet.has(s)));

    const formatSecretToken = (name) => `\`${name}\`${starSet.has(name) ? '\\*' : ''}`;

    let requiredCell;
    if (requiredList.length > 0) {
      const reqLines = requiredList.map(formatSecretToken);
      if (meta.appendBuiltinToken) reqLines.push('+ built-in `GITHUB_TOKEN`');
      requiredCell = reqLines.join('<br>');
    } else {
      requiredCell = meta.requiredNoneLabel || '—';
    }

    const optionalCell = optionalList.length > 0 ? optionalList.map(formatSecretToken).join('<br>') : '—';
    return { requiredCell, optionalCell };
  };

  const matrixRows = sortedWorkflows.map((wf) => {
    const meta = workflowRunbookMeta[wf.filename] || {};
    const triggersCell = formatWorkflowTriggersCell(wf, meta);
    const permissionsCell = formatPermissionsCell(wf);
    const concurrencyCell = formatConcurrencyCell(wf);
    const distinctTimeouts = Array.isArray(wf.jobTimeouts) && wf.jobTimeouts.length > 0 ? [...new Set(wf.jobTimeouts)] : wf.timeoutMinutes ? [wf.timeoutMinutes] : [];
    const timeoutCell = distinctTimeouts.length > 0 ? distinctTimeouts.map((m) => `\`${m}m\``).join(' / ') : '—';
    const npmCiCell = formatNpmCiCell(wf, meta);
    const { requiredCell, optionalCell } = formatSecretsCells(wf, meta);
    return `| **${wf.name}** | [\`${wf.file}\`](../${wf.file}) | ${triggersCell} | ${permissionsCell} | ${concurrencyCell} | ${timeoutCell} | ${npmCiCell} | ${requiredCell} | ${optionalCell} |`;
  });

  const workflowsMatrixBlock = [
    '<!-- BEGIN:workflows-matrix -->',
    `Bookarium maintains **${workflows.length}** GitHub Actions workflows (validated 1:1 against [\`.github/workflows/\`](../.github/workflows) by **Pass 5** in [\`scripts/verify-build.js\`](../scripts/verify-build.js)):`,
    '',
    '| Workflow Name | File | Triggers & Exact Schedule | Permissions | Concurrency Lock | Timeout | `npm ci` | Required Secrets | Optional Secrets |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...matrixRows,
    '<!-- END:workflows-matrix -->',
  ].join('\n');

  const npmDep = dependabotUpdates.find((u) => u.ecosystem === 'npm');
  const actionsDep = dependabotUpdates.find((u) => u.ecosystem === 'github-actions');
  const dependabotRow = `| **Dependabot** | [\`.github/dependabot.yml\`](../.github/dependabot.yml) | Automated \`${npmDep?.interval || 'weekly'}\` PRs targeting \`${npmDep?.targetBranch || 'master'}\` with 3-day release \`cooldown\` for \`npm\` dependencies (\`open-pull-requests-limit: ${npmDep?.openPullRequestsLimit ?? 5}\`, \`${npmDep?.prefix || 'chore(deps)'}\`) and \`github-actions\` commit-SHA updates (\`open-pull-requests-limit: ${actionsDep?.openPullRequestsLimit ?? 3}\`, \`${actionsDep?.prefix || 'chore(ci)'}\`). |`;

  const actionGroups = new Map();
  for (const wf of sortedWorkflows) {
    for (const act of wf.actions) {
      const normalizedRepo = act.repo.startsWith('github/codeql-action/')
        ? 'github/codeql-action/*'
        : act.repo;
      const key = `${normalizedRepo}@${act.sha}`;
      if (!actionGroups.has(key)) {
        actionGroups.set(key, {
          repo: normalizedRepo,
          sha: act.sha,
          versionTag: act.versionTag,
          workflows: new Set(),
        });
      }
      actionGroups.get(key).workflows.add(wf.filename);
    }
  }

  const formatPinLabel = (entry) =>
    `\`${entry.repo}@${entry.sha}\`${entry.versionTag ? ` (\`${entry.versionTag}\`)` : ''}`;
  const findGroupEntries = (repoName) =>
    [...actionGroups.values()].filter((g) => g.repo === repoName);

  const actionPinRows = [dependabotRow];
  const handledActionRepos = new Set();

  const checkoutEntries = findGroupEntries('actions/checkout');
  if (checkoutEntries.length > 0) {
    handledActionRepos.add('actions/checkout');
    const checkoutWfs = new Set(checkoutEntries.flatMap((e) => [...e.workflows]));
    const depthZeroWfs = sortedWorkflows
      .filter((w) => w.usesFetchDepthZero)
      .map((w) => `\`${w.filename}\``);
    const omittedWfs = sortedWorkflows
      .filter((w) => !checkoutWfs.has(w.filename))
      .map((w) => `\`${w.filename}\``);
    const details = [];
    if (depthZeroWfs.length > 0) details.push(`\`fetch-depth: 0\` in ${depthZeroWfs.join(', ')} for tag/changelog extraction`);
    if (omittedWfs.length > 0) details.push(`omitted in ${omittedWfs.join(', ')}`);
    const suffix = details.length > 0 ? ` (${details.join('; ')})` : '';
    actionPinRows.push(
      `| **Checkout Action** | ${checkoutEntries.map(formatPinLabel).join('<br>')} | Used across \`${checkoutWfs.size}\` workflows${suffix}. |`
    );
  }

  const setupNodeEntries = findGroupEntries('actions/setup-node');
  if (setupNodeEntries.length > 0) {
    handledActionRepos.add('actions/setup-node');
    const setupNodeWfs = sortedWorkflows.filter((w) =>
      setupNodeEntries.some((e) => e.workflows.has(w.filename))
    );
    const nodeVersions = [
      ...new Set(setupNodeWfs.map((w) => w.nodeVersion).filter(Boolean)),
    ].sort(compareCodepoint);
    const noCacheWfs = setupNodeWfs
      .filter((w) => !w.usesNpmCache)
      .map((w) => `\`${w.filename}\``);
    const noCacheClause =
      noCacheWfs.length > 0
        ? ` (enables \`cache: 'npm'\` except ${noCacheWfs.join(' and ')}, which need zero npm dependencies)`
        : '';
    actionPinRows.push(
      `| **Node.js Setup** | ${setupNodeEntries.map(formatPinLabel).join('<br>')} | Pins \`node-version: '${nodeVersions[0] || runtimeSpec.engines.nodeMajor}'\` across ${setupNodeWfs.length} Node.js workflows${noCacheClause}. |`
    );
  }

  const codeqlEntries = findGroupEntries('github/codeql-action/*');
  if (codeqlEntries.length > 0) {
    handledActionRepos.add('github/codeql-action/*');
    const codeqlWfs = [...new Set(codeqlEntries.flatMap((e) => [...e.workflows]))]
      .sort(compareCodepoint)
      .map((f) => `\`${f}\``);
    actionPinRows.push(
      `| **CodeQL Action (\`init\` / \`analyze\`)** | ${codeqlEntries.map(formatPinLabel).join('<br>')} | Executes multi-target \`javascript-typescript\` and \`actions\` SARIF analysis inside ${codeqlWfs.join(', ')}. |`
    );
  }

  const depReviewEntries = findGroupEntries('actions/dependency-review-action');
  if (depReviewEntries.length > 0) {
    handledActionRepos.add('actions/dependency-review-action');
    const depWfs = [...new Set(depReviewEntries.flatMap((e) => [...e.workflows]))]
      .sort(compareCodepoint)
      .map((f) => `\`${f}\``);
    actionPinRows.push(
      `| **Dependency Review Action** | ${depReviewEntries.map(formatPinLabel).join('<br>')} | Enforces \`high\` CVE and \`GPL\`/\`AGPL\` license checks on PR dependency changes inside ${depWfs.join(', ')}. |`
    );
  }

  const releaseEntries = findGroupEntries('softprops/action-gh-release');
  if (releaseEntries.length > 0) {
    handledActionRepos.add('softprops/action-gh-release');
    const relWfs = [...new Set(releaseEntries.flatMap((e) => [...e.workflows]))]
      .sort(compareCodepoint)
      .map((f) => `\`${f}\``);
    actionPinRows.push(
      `| **Release Publisher** | ${releaseEntries.map(formatPinLabel).join('<br>')} | Publishes GitHub Releases from extracted \`CHANGELOG.md\` notes inside ${relWfs.join(', ')}. |`
    );
  }

  const extraEntries = [...actionGroups.values()]
    .filter((g) => !handledActionRepos.has(g.repo))
    .sort((a, b) => compareCodepoint(`${a.repo}@${a.sha}`, `${b.repo}@${b.sha}`));
  for (const extra of extraEntries) {
    const usedIn = [...extra.workflows].sort(compareCodepoint).map((f) => `\`${f}\``).join(', ');
    actionPinRows.push(
      `| **\`${extra.repo}\`** | ${formatPinLabel(extra)} | Pinned SHA action executed inside ${usedIn}. |`
    );
  }

  const actionsPinsBlock = [
    '<!-- BEGIN:actions-pins -->',
    '| Component | Configuration / Pin | Scope & Schedule |',
    '| :--- | :--- | :--- |',
    ...actionPinRows,
    '',
    `> **Workflow Security Posture (Pass 0.75 Enforced)**: All ${workflows.length} workflows declare explicit least-privilege read-only top-level \`permissions:\` (forbidding \`write-all\`, scoping \`contents: write\` strictly per job—e.g., \`release.yml\` read-only \`verify\` vs. zero-checkout \`publish\` and \`catalog-tag-sync.yml\` \`sync_tag\`), pin every external \`uses:\` step to a 40-character immutable commit SHA (\`/@[0-9a-f]{40}$/\`), set \`persist-credentials: false\` on every \`actions/checkout\` step (passing \`--repo\` / \`GH_REPO\` explicitly in zero-checkout \`gh\` jobs and pairing \`always()\` conditions with \`!cancelled()\`), enforce a 3-day release \`cooldown\` in \`.github/dependabot.yml\`, run \`npm ci --ignore-scripts\` where npm dependencies are installed, forbid combining \`pull_request_target\` with write permissions, and bind values via \`env:\` instead of directly interpolating \`\${{ ... }}\` (\`github.event.*\`, \`inputs.*\`, \`needs.*.outputs\`, \`github.ref\`) inside comment-resilient \`run:\` shell blocks (including YAML chomping block scalars \`|-\`/\`>-\`).`,
    '<!-- END:actions-pins -->',
  ].join('\n');

  const rawActionsDoc = fs.readFileSync(actionsDocPath, 'utf-8');
  const matrixRegex = /<!-- BEGIN:workflows-matrix -->[\s\S]*?<!-- END:workflows-matrix -->/;
  const pinsRegex = /<!-- BEGIN:actions-pins -->[\s\S]*?<!-- END:actions-pins -->/;
  if (!matrixRegex.test(rawActionsDoc) || !pinsRegex.test(rawActionsDoc)) {
    throw new Error(
      'docs/GITHUB_ACTIONS.md is missing "<!-- BEGIN:workflows-matrix -->" or "<!-- BEGIN:actions-pins -->" markers.'
    );
  }

  let updatedActionsDoc = rawActionsDoc.replace(matrixRegex, () => workflowsMatrixBlock);
  updatedActionsDoc = updatedActionsDoc.replace(pinsRegex, () => actionsPinsBlock);

  const normalizeEol = (s) => String(s || '').replace(/\r\n/g, '\n');
  if (normalizeEol(updatedActionsDoc) === normalizeEol(rawActionsDoc)) {
    console.log('✔ [IDEMPOTENT] docs/GITHUB_ACTIONS.md workflow & pin tables unchanged. Preserving existing file.');
  } else {
    fs.writeFileSync(actionsDocPath, normalizeEol(updatedActionsDoc), 'utf-8');
    console.log('✔ [SUCCESS] AST/YAML-synced docs/GITHUB_ACTIONS.md workflow & pin tables updated successfully.');
  }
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

const { indexContent, subFiles } = generateMarkdown();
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
let changedSubdocCount = 0;
const effectiveAllContents = [hubResult.effectiveContent];
for (const [subRel, subContent] of subFiles.entries()) {
  const subResult = writeArchitectureFileIdempotent(subRel, subContent);
  if (subResult.changed) changedSubdocCount++;
  effectiveAllContents.push(subResult.effectiveContent);
}

syncReadmeArchitectureDiagrams({
  indexContent: hubResult.effectiveContent,
  combinedContent: effectiveAllContents.join('\n\n'),
});
syncSecurityArchitectureDocument();
syncWorkflowRunbookDocument();

if (!hubResult.changed && changedSubdocCount === 0) {
  console.log(
    `✔ [IDEMPOTENT] docs/ARCHITECTURE.md + ${subFiles.size} docs/architecture/*.md AST unchanged. Preserving existing files.`
  );
} else {
  console.log(
    `✔ [SUCCESS] Comprehensive AST-driven docs/ARCHITECTURE.md hub + ${subFiles.size} docs/architecture/*.md specs generated successfully.`
  );
}
