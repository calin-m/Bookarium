/**
 * @module scripts/lib/ast/contracts-catalog
 * @scope Layer-1 behavioral contract extractor exporting `TIER_1_CONTRACTED_MODULES`, `TIER_2_CONTRACTED_MODULES`, `TIER_3_CONTRACTED_MODULES`, `TIER_4_CONTRACTED_MODULES`, `PROTECTED_CONTRACTED_MODULES`, `CONTRACT_LAYER_ORDER`, `parseJsDocContractTags`, and `extractBehavioralContractsCatalog` across `src/`, `scripts/`, `next.config.ts`, and `public/sw.js`.
 * @invariant Preserve exact Tier-1..Tier-4 protected module lists (`PROTECTED_CONTRACTED_MODULES.length` = `320` total modules), reject placeholder contract values via `PLACEHOLDER_CONTRACT_VALUE_RE`, sort outputs with `compareCodepoint`, and import downward solely from `./dependency-graph` and `../cli-common`.
 * @rationale Extracting JSDoc contract parsing and protection-tier registries isolates contract taxonomy rules cleanly behind the `ast-parser.js` facade.
 * @adr ADR-079, ADR-080, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
const { compareCodepoint } = require('../cli-common');
const { getAllSourceFiles, collectScriptFiles, parseModuleAstCached } = require('./dependency-graph');

const TIER_1_CONTRACTED_MODULES = [
  'next.config.ts',
  'public/sw.js',
  'src/proxy.ts',
  'src/app/api/books/route.ts',
  'src/app/api/books/taxonomies/route.ts',
  'src/app/api/books/content/route.ts',
  'src/app/api/dictionary/route.ts',
  'src/app/api/profiles/card/route.ts',
  'src/app/api/profiles/directory/route.ts',
  'src/app/api/profiles/revalidate/route.ts',
  'src/app/api/client-errors/route.ts',
  'src/lib/server-error-reporter.ts',
  'src/lib/api-utils.ts',
  'src/lib/catalog/query-parser.ts',
  'src/lib/r2-client.ts',
  'src/lib/copyright-engine.ts',
  'src/lib/catalog/supabase-provider.ts',
  'src/lib/catalog/translation-cluster-index.ts',
  'src/lib/book-sorting.ts',
  'src/lib/offline-storage.ts',
  'src/lib/offline-cover-cache.ts',
  'src/lib/sync-utils.ts',
  'src/stores/useAuthStore.ts',
  'src/stores/useReaderStore.ts',
  'scripts/sync-gutenberg-catalog.js',
  'scripts/sync-r2-assets.js',
  'scripts/lib/r2-sigv4.js',
  'scripts/sync-featured-quotes.js',
  'src/lib/bounded-lru.ts',
  'src/lib/sync-primitives.ts',
  'src/lib/catalog/supabase-query-builder.ts',
  'src/lib/catalog/catalog-mappers.ts',
  'src/lib/epub/epub-reader.ts',
  'src/lib/epub/epub-pagination.ts',
  'src/lib/epub/export-rich-formats.ts',
  'scripts/lib/gutenberg-rsync.js',
  'src/app/auth/callback/route.ts',
];

const TIER_2_CONTRACTED_MODULES = [
  'src/app/(app)/layout.tsx',
  'src/app/(public)/layout.tsx',
  'src/app/providers.tsx',
  'src/app/(app)/u/[username]/page.tsx',
  'src/app/(app)/auth/verify/page.tsx',
  'src/app/(app)/auth/confirm-deletion/page.tsx',
  'src/components/auth/TurnstileWidget.tsx',
  'src/stores/useBookshelfStore.ts',
  'src/stores/useFellowshipStore.ts',
  'src/stores/useAnnotationStore.ts',
  'src/stores/useHabitsStore.ts',
  'src/stores/useAccoladesStore.ts',
  'src/stores/useJurisdictionStore.ts',
  'src/stores/usePreferencesStore.ts',
  'src/stores/useThemeStore.ts',
  'src/lib/bookshelf-cloud-sync.ts',
  'src/lib/annotation-cloud-sync.ts',
  'src/lib/fellowship-cloud-sync.ts',
  'src/lib/reader-cloud-sync.ts',
  'src/lib/preferences-sync.ts',
  'src/lib/auth-recovery.ts',
  'src/lib/csp.ts',
  'src/lib/redirect-sanitizer.ts',
  'src/lib/rate-limiter.ts',
  'src/lib/share-card-primitives.ts',
  'src/lib/profile-card-export.ts',
  'src/lib/reading-card-export.ts',
  'src/lib/auth-payload-utils.ts',
  'src/lib/auth-profile-sync.ts',
  'src/lib/auth-credentials-actions.ts',
  'src/lib/bookshelf-outbox.ts',
  'src/lib/bookshelf-shelf-crud.ts',
  'src/lib/fellow-marginalia-sync.ts',
  'src/lib/public-profile-queries.ts',
  'src/components/pwa/ServiceWorkerRegister.tsx',
  'src/app/(public)/privacy/page.tsx',
  'src/app/(public)/terms/page.tsx',
  'src/app/(public)/copyright/page.tsx',
  'src/app/api/books/content/jurisdiction-gate.ts',
  'src/components/account/AccountDeleteModal.tsx',
  'src/lib/content-advisory.ts',
  'src/components/reader/EpubContentRenderer.tsx',
  'src/components/account/AccountGuestWorkspace.tsx',
  'src/components/account/AccountPasswordFormCard.tsx',
  'src/components/account/AccountActiveSessionsCard.tsx',
  'src/components/account/AccountConnectedAccountsCard.tsx',
  'src/components/account/ConnectedAccountPreferencesSection.tsx',
  'src/hooks/useOfflineCatalogFallback.ts',
  'src/components/presentation/AppShellChromeProvider.tsx',
  'src/lib/fellowship-mutations.ts',
  'src/instrumentation.ts',
  'src/lib/client-error-reporter.ts',
  'src/lib/markdown-negotiation.ts',
  'src/app/(public)/about/page.tsx',
  'src/app/(public)/contact/page.tsx',
  'src/app/(app)/page.tsx',
  'src/app/(app)/account/page.tsx',
];

const TIER_3_CONTRACTED_MODULES = [
  'src/hooks/useOfflineBooks.ts',
  'src/hooks/queries/useBooks.ts',
  'src/hooks/queries/useCatalogTaxonomies.ts',
  'src/hooks/queries/useBookContent.ts',
  'src/hooks/queries/useRichBookArchive.ts',
  'src/hooks/queries/useBookTranslations.ts',
  'src/hooks/useAccountSecurityActions.ts',
  'src/hooks/useAccountSessionsManager.ts',
  'src/hooks/useNetworkStatus.ts',
  'src/hooks/useBookPassageShuffle.ts',
  'src/hooks/useCollectionAutoHeal.ts',
  'src/hooks/useOfflineCoverImage.ts',
  'src/hooks/usePerformanceTier.ts',
  'src/hooks/useReadingTimer.ts',
  'src/lib/supabase/client.ts',
  'src/lib/supabase/server.ts',
  'src/lib/supabase/middleware.ts',
  'src/lib/server-rsc-nav.ts',
  'src/lib/password.ts',
  'src/lib/session-device-parser.ts',
  'src/app/robots.ts',
  'src/app/sitemap.ts',
  'src/app/(app)/read/[id]/layout.tsx',
  'src/app/(app)/u/[username]/layout.tsx',
  'src/app/(app)/compendium/page.tsx',
  'src/lib/compendium-utils.ts',
  'src/lib/compendium-stats-helpers.ts',
  'src/lib/compendium-author-stats.ts',
  'src/lib/compendium-collection-stats.ts',
  'src/lib/compendium-corpus-stats.ts',
  'src/app/covers/[file]/route.ts',
  'src/app/og/books/[file]/route.ts',
  'src/app/api/books/content/cover-asset.ts',
  'src/app/(public)/genres/page.tsx',
  'src/app/(public)/genres/[slug]/page.tsx',
  'src/app/(public)/genres/[slug]/page/[page]/page.tsx',
  'src/app/(public)/languages/[code]/page.tsx',
  'src/app/(public)/collections/page.tsx',
  'src/app/(public)/collections/[slug]/page.tsx',
  'src/app/(public)/collections/[slug]/page/[page]/page.tsx',
  'src/app/(public)/authors/page.tsx',
  'src/app/(public)/authors/[slug]/page.tsx',
  'src/app/(public)/eras/page.tsx',
  'src/app/(public)/eras/[slug]/page.tsx',
  'src/app/(public)/popular/page.tsx',
  'src/app/(public)/popular/page/[page]/page.tsx',
  'src/lib/seo-hubs.ts',
  'src/lib/catalog/seo-hub-data.ts',
  'src/app/api/books/content/asset-renders.ts',
  'src/app/api/books/translations/route.ts',
  'src/app/api/books/content/metadata-cache.ts',
  'src/app/(app)/read/[id]/reader-layout-utils.ts',
  'src/app/(app)/u/[username]/profile-layout-utils.ts',
  'src/lib/country-resolver.ts',
  'src/lib/safe-storage.ts',
  'src/lib/book-metadata.ts',
  'src/lib/server-data-cache.ts',
  'src/config/site-config.ts',
  'src/config/routes.ts',
  'src/lib/utils.ts',
  'src/lib/adapters/book.adapter.ts',
  'src/lib/reading-analytics.ts',
  'src/hooks/useHasMounted.ts',
  'src/hooks/useBookCopyright.ts',
  'src/app/api/profiles/card/profile-card-render.ts',
  'src/lib/og-card-renderer.ts',
  'src/lib/catalog/book-hydrator.ts',
  'src/hooks/usePublicScholarProfile.ts',
  'src/components/auth/TurnstileChallengePanel.tsx',
  'src/lib/accolades-engine.ts',
  'src/lib/gutenberg/metadata.ts',
  'src/lib/book-tags.ts',
  'src/lib/speech-utils.ts',
  'src/lib/catalog/curated-fallback.ts',
  'src/lib/in-book-search.ts',
  'src/lib/notebook-sorting.ts',
  'src/components/reader/BookReaderClient.tsx',
  'src/hooks/reader/useReaderBookIdentity.ts',
  'src/hooks/reader/useReaderTextSelection.ts',
  'src/components/reader/ReaderAnnotatedProse.tsx',
  'src/components/reader/ReaderErrorView.tsx',
  'src/lib/gutenberg/types.ts',
  'src/components/account/ConnectedAccountSecuritySection.tsx',
  'src/components/reader/ReaderOverlaysHost.tsx',
  'src/hooks/reader/useReaderSpeechOrchestrator.ts',
  'src/hooks/reader/useReaderPageCurlController.ts',
  'src/hooks/reader/useSpeechSafeBandAutoscroll.ts',
  'src/app/(app)/loading.tsx',
  'src/app/global-not-found.tsx',
  'src/hooks/useAuthModalController.ts',
  'src/hooks/useCatalogWindowedPagination.ts',
  'src/hooks/useHourlyClock.ts',
  'src/hooks/useNotebookViewController.ts',
  'src/hooks/usePublicProfileFellowshipActions.ts',
  'src/components/layout/PublicShellClient.tsx',
];

const TIER_4_CONTRACTED_MODULES = [
  'src/lib/gutenberg-parser.ts',
  'src/lib/gutenberg/segmentation.ts',
  'src/lib/gutenberg/pagination.ts',
  'src/lib/gutenberg/passages.ts',
  'src/lib/gutenberg/reflow.ts',
  'src/lib/gutenberg/export-shared.ts',
  'src/lib/gutenberg/export-html.ts',
  'src/lib/gutenberg/export-epub.ts',
  'src/workers/gutenberg.worker.ts',
  'src/lib/reader-annotator.ts',
  'src/lib/reader-selection-bounds.ts',
  'src/lib/reader-bookmark-geometry.ts',
  'src/hooks/reader/useReaderSession.ts',
  'src/lib/reader-session-coordinates.ts',
  'src/hooks/reader/useContinueReadingLedger.ts',
  'src/hooks/reader/useReaderGestures.ts',
  'src/hooks/reader/useGutenbergParserWorker.ts',
  'src/hooks/reader/useReaderHabitTelemetry.ts',
  'src/components/reader/ReaderSurface.tsx',
  'src/components/reader/ReaderPageCurlOverlay.tsx',
  'src/components/account/AccountTypographySubPanel.tsx',
  'src/types/book.types.ts',
  'src/types/database.types.ts',
  'src/config/featured-books.ts',
  'src/config/reader-themes.ts',
  'src/config/reader-config.ts',
  'src/lib/scroll-utils.ts',
  'src/components/ui/Button.tsx',
  'src/components/ui/Modal.tsx',
  'src/components/ui/CursorTooltip.tsx',
  'src/components/ui/ConfirmActionModal.tsx',
  'src/components/ui/Select.tsx',
  'src/components/presentation/Navbar.tsx',
  'src/components/motion/motion-config.ts',
  'src/config/annotation-tokens.ts',
  'src/types/accolades.types.ts',
  'src/config/views.config.ts',
  'src/lib/smart-search.ts',
  'src/components/ui/Input.tsx',
  'src/components/ui/AmbientSanctuaryGlow.tsx',
  'scripts/approval-gate.js',
  'scripts/verify-build.js',
  'scripts/ingest-catalog.js',
  'scripts/ingest-translations.js',
  'scripts/purge-vercel-cache.js',
  'scripts/scan-r2-content.js',
  'scripts/eslint-rules/bookarium-security.js',
  'scripts/lib/ast-parser.js',
  'scripts/lib/cli-common.js',
  'scripts/lib/cli-progress.js',
  'scripts/lib/sast-validators.js',
  'src/lib/tab-scrubber.ts',
  'src/hooks/useOfflineToggleConfirm.ts',
  'src/hooks/reader/useReaderCloudSync.ts',
  'src/hooks/useDialogFocusTrap.ts',
  'src/hooks/useCopyFeedback.ts',
  'src/components/ui/ThemeIcon.tsx',
  'src/components/ui/SegmentedControl.tsx',
  'src/components/reader/ReaderDrawerShell.tsx',
  'src/components/presentation/DownloadDrawer.tsx',
  'src/lib/book-export-runner.ts',
  'src/config/api-endpoints.ts',
  'src/components/ui/Skeleton.tsx',
  'src/lib/cover-palette.ts',
  'src/hooks/useCoverPalette.ts',
  'scripts/plan-impact.js',
  'scripts/lib/architecture/diagrams.js',
  'scripts/lib/architecture/doc-syncers.js',
  'scripts/lib/architecture/slice-builders.js',
  'scripts/lib/ast/dependency-graph.js',
  'scripts/lib/ast/runtime-spec-extractor.js',
  'scripts/lib/ast/architecture-catalogs.js',
  'scripts/lib/ast/contracts-catalog.js',
  'scripts/lib/ast/cross-boundary-coupling.js',
  'scripts/lib/sast/ast-utils.js',
  'scripts/lib/sast/supply-chain-and-workflows.js',
  'scripts/lib/sast/headers-csp-and-sw.js',
  'scripts/lib/sast/runtime-boundaries.js',
  'scripts/lib/sast/doc-and-legal-parity.js',
  'scripts/lib/verify/pass05-secret-scanner.js',
  'scripts/lib/verify/sql-security-validator.js',
  'scripts/lib/verify/live-server-probe.js',
  'scripts/lib/verify/pass5-schema-and-graph.js',
  'scripts/lib/verify/pass5-docs-and-architecture.js',
  'scripts/lib/verify/pass5-release-and-freshness.js',
  'scripts/eslint-rules/network-and-redirect-rules.js',
  'scripts/eslint-rules/dom-exec-and-taint-rules.js',
  'scripts/eslint-rules/boundary-policy-and-test-rules.js',
  'scripts/lib/catalog/rdf-csv-parsers.js',
  'scripts/lib/catalog/snapshot-cache.js',
  'scripts/lib/catalog/taxonomy-aggregator.js',
  'scripts/lib/catalog/format-reconciler.js',
  'scripts/lib/r2-sync-state.js',
  'scripts/lib/r2-delta-planner.js',
  'scripts/lib/r2-sync-reporting.js',
  'scripts/lib/quotes/quote-extractor.js',
  'scripts/lib/quotes/quote-pool-window.js',
  'scripts/lib/quotes/quote-reporting.js',
  'scripts/cut-release.js',
  'src/lib/preferences-cross-tab.ts',
  'src/components/account/AccountLibraryDefaultsSubPanel.tsx',
  'scripts/eslint-rules/security-taint-helpers.js',
  'scripts/lib/mermaid-validator.js',
  'scripts/lib/schema-workflow-parser.js',
  'scripts/open-browser.js',
  'src/components/account/AccountWorkspaceSkeleton.tsx',
  'src/components/account/OfflineStorageLimitCard.tsx',
  'src/components/auth/AuthPasswordFields.tsx',
  'src/components/compendium/CompendiumAcademicCitations.tsx',
  'src/components/compendium/CompendiumArchiveObservatory.tsx',
  'src/components/compendium/CompendiumArchivePanels.tsx',
  'src/components/compendium/CompendiumAuthorBibliographyView.tsx',
  'src/components/compendium/CompendiumAuthorStats.tsx',
  'src/components/compendium/CompendiumBookDossier.tsx',
  'src/components/compendium/CompendiumBottomDock.tsx',
  'src/components/compendium/CompendiumChartPrimitives.tsx',
  'src/components/compendium/CompendiumClient.tsx',
  'src/components/compendium/CompendiumCollectionStats.tsx',
  'src/components/compendium/CompendiumCollectionView.tsx',
  'src/components/compendium/CompendiumDirectoryFilterBar.tsx',
  'src/components/compendium/CompendiumDossierActionRail.tsx',
  'src/components/compendium/CompendiumFilterDrawer.tsx',
  'src/components/compendium/CompendiumPublicDomainPassport.tsx',
  'src/components/presentation/BookCardTopicPills.tsx',
  'src/components/presentation/BookIdCopyChip.tsx',
  'src/components/presentation/BookStatusBadge.tsx',
  'src/components/presentation/DiscoveryDirectoryShell.tsx',
  'src/components/presentation/DiscoveryHubView.tsx',
  'src/components/presentation/HomeClient.tsx',
  'src/components/profile/PublicProfileHeaderCard.tsx',
  'src/components/ui/CompendiumAuthorLinks.tsx',
];

const PROTECTED_CONTRACTED_MODULES = [
  ...TIER_1_CONTRACTED_MODULES,
  ...TIER_2_CONTRACTED_MODULES,
  ...TIER_3_CONTRACTED_MODULES,
  ...TIER_4_CONTRACTED_MODULES,
];

const CONTRACT_LAYER_ORDER = [
  'Edge Proxy & API Routes',
  'Domain Engines & Adapters',
  'State Stores (Zustand)',
  'React Hooks & Queries',
  'Web Workers',
  'App Router Pages & Layouts',
  'UI & Feature Components',
  'Config & Type Contracts',
  'CLI Pipelines & Governance',
];

/**
 * Classifies a repository file path into its architectural contract layer.
 */
function classifyContractLayer(relPath) {
  if (relPath.startsWith('scripts/')) return 'CLI Pipelines & Governance';
  if (relPath === 'public/sw.js' || relPath.startsWith('src/workers/')) return 'Web Workers';
  if (relPath === 'next.config.ts') return 'Config & Type Contracts';
  if (
    relPath === 'src/proxy.ts' ||
    relPath === 'src/instrumentation.ts' ||
    relPath.startsWith('src/app/api/') ||
    /^src\/app\/(?:.*\/)?route\.[jt]sx?$/.test(relPath)
  ) {
    return 'Edge Proxy & API Routes';
  }
  if (relPath.startsWith('src/app/')) return 'App Router Pages & Layouts';
  if (relPath.startsWith('src/stores/')) return 'State Stores (Zustand)';
  if (relPath.startsWith('src/lib/')) return 'Domain Engines & Adapters';
  if (relPath.startsWith('src/hooks/')) return 'React Hooks & Queries';
  if (relPath.startsWith('src/components/')) return 'UI & Feature Components';
  return 'Config & Type Contracts';
}

const PLACEHOLDER_CONTRACT_VALUE_RE = /^(?:tbd|todo|placeholder|none|n\/a|\.\.\.|-+)$/i;

/**
 * Parses @scope, @invariant, @rationale/@why, and @adr tags from a JSDoc comment body.
 */
function parseJsDocContractTags(commentValue) {
  const lines = String(commentValue || '').split(/\r?\n/);
  const scopeParts = [];
  const invariants = [];
  const rationales = [];
  const adrs = [];
  const emptyTagIssues = [];

  let activeTag = null;
  let activeIndex = -1;
  let hasAnyContractTag = false;
  let hasModuleHint = false;
  let insideFence = false;

  const commitIfEmpty = () => {
    if (activeTag === 'scope' && scopeParts[activeIndex] !== undefined) {
      const val = scopeParts[activeIndex].trim();
      if (!val || PLACEHOLDER_CONTRACT_VALUE_RE.test(val)) {
        emptyTagIssues.push('Empty or placeholder @scope tag');
      }
    } else if (activeTag === 'invariant' && invariants[activeIndex] !== undefined) {
      const val = invariants[activeIndex].trim();
      if (!val || PLACEHOLDER_CONTRACT_VALUE_RE.test(val)) {
        emptyTagIssues.push('Empty or placeholder @invariant tag');
      }
    } else if (activeTag === 'rationale' && rationales[activeIndex] !== undefined) {
      const val = rationales[activeIndex].trim();
      if (!val || PLACEHOLDER_CONTRACT_VALUE_RE.test(val)) {
        emptyTagIssues.push('Empty or placeholder @rationale/@why tag');
      }
    } else if (activeTag === 'adr') {
      emptyTagIssues.push('Empty or invalid @adr tag (expected ADR-XXX)');
    }
  };

  const extractAdrTokens = (rawText) => {
    const found = String(rawText || '').match(/\bADR-\d{3}\b/g);
    if (!found) return [];
    return found;
  };

  for (const rawLine of lines) {
    const cleaned = rawLine.replace(/^\s*\* ?/, '').trim();
    if (cleaned.startsWith('```')) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;

    if (!cleaned) {
      commitIfEmpty();
      activeTag = null;
      activeIndex = -1;
      continue;
    }

    const tagMatch = cleaned.match(/^@([a-zA-Z0-9_-]+)(?:\s+(.*))?$/);
    if (tagMatch) {
      commitIfEmpty();
      const tag = tagMatch[1].toLowerCase();
      const remainder = (tagMatch[2] || '').trim();

      if (tag === 'module' || tag === 'file' || tag === 'fileoverview') {
        hasModuleHint = true;
        activeTag = null;
        activeIndex = -1;
        continue;
      }

      if (tag === 'scope') {
        hasAnyContractTag = true;
        scopeParts.push(remainder);
        activeTag = 'scope';
        activeIndex = scopeParts.length - 1;
      } else if (tag === 'invariant') {
        hasAnyContractTag = true;
        invariants.push(remainder);
        activeTag = 'invariant';
        activeIndex = invariants.length - 1;
      } else if (tag === 'rationale' || tag === 'why') {
        hasAnyContractTag = true;
        rationales.push(remainder);
        activeTag = 'rationale';
        activeIndex = rationales.length - 1;
      } else if (tag === 'adr') {
        hasAnyContractTag = true;
        const parsedAdrs = extractAdrTokens(remainder);
        adrs.push(...parsedAdrs);
        activeTag = parsedAdrs.length === 0 ? 'adr' : 'adr-has-tokens';
        activeIndex = adrs.length - 1;
      } else {
        activeTag = null;
        activeIndex = -1;
      }
      continue;
    }

    if (!activeTag) continue;

    if (activeTag === 'scope') {
      scopeParts[activeIndex] = `${scopeParts[activeIndex]} ${cleaned}`.trim();
    } else if (activeTag === 'invariant') {
      invariants[activeIndex] = `${invariants[activeIndex]} ${cleaned}`.trim();
    } else if (activeTag === 'rationale') {
      rationales[activeIndex] = `${rationales[activeIndex]} ${cleaned}`.trim();
    } else if (activeTag === 'adr' || activeTag === 'adr-has-tokens') {
      const parsedAdrs = extractAdrTokens(cleaned);
      if (parsedAdrs.length > 0) {
        adrs.push(...parsedAdrs);
        activeTag = 'adr-has-tokens';
      }
    }
  }

  commitIfEmpty();

  const normalizedScope = scopeParts.map((s) => s.trim()).filter(Boolean).join(' ');
  return {
    hasAnyContractTag,
    hasModuleHint,
    scope: normalizedScope,
    invariants: invariants.map((s) => s.trim()).filter(Boolean),
    rationales: rationales.map((s) => s.trim()).filter(Boolean),
    adrs: Array.from(new Set(adrs)),
    emptyTagIssues: Array.from(new Set(emptyTagIssues)),
  };
}

/**
 * Formats a concise AST parameter list for exported functions/callables.
 */
function formatCallableParamList(params = []) {
  return params
    .map((param) => {
      if (!param) return 'arg';
      if (param.type === 'Identifier') return param.name;
      if (param.type === 'AssignmentPattern' && param.left?.type === 'Identifier') {
        return `${param.left.name}?`;
      }
      if (param.type === 'ObjectPattern') return '{ ... }';
      if (param.type === 'ArrayPattern') return '[ ... ]';
      if (param.type === 'RestElement' && param.argument?.type === 'Identifier') {
        return `...${param.argument.name}`;
      }
      return 'arg';
    })
    .join(', ');
}

/**
 * Returns true if a top-level statement is strictly a CommonJS require binding.
 */
function isCommonJsRequireStatement(stmt) {
  if (!stmt || stmt.type !== 'VariableDeclaration') return false;
  return (
    Array.isArray(stmt.declarations) &&
    stmt.declarations.length > 0 &&
    stmt.declarations.every(
      (decl) =>
        decl.init &&
        ((decl.init.type === 'CallExpression' && decl.init.callee?.name === 'require') ||
          (decl.init.type === 'MemberExpression' &&
            decl.init.object?.type === 'CallExpression' &&
            decl.init.object.callee?.name === 'require'))
    )
  );
}

/**
 * Extracts symbol metadata (name, kind, signature, exported) for a declaration node.
 */
function describeDeclarationSymbol(node, cjsExportsSet) {
  if (!node) return null;
  let exported = false;
  let inner = node;

  if (node.type === 'ExportNamedDeclaration') {
    exported = true;
    inner = node.declaration;
  } else if (node.type === 'ExportDefaultDeclaration') {
    exported = true;
    inner = node.declaration;
  }

  if (!inner) return null;

  if (inner.type === 'FunctionDeclaration') {
    const name = inner.id?.name || 'default';
    return {
      name,
      kind: 'function',
      signature: `${inner.async ? 'async ' : ''}(${formatCallableParamList(inner.params)})`,
      exported: exported || cjsExportsSet.has(name),
    };
  }
  if (inner.type === 'ClassDeclaration') {
    const name = inner.id?.name || 'default';
    return {
      name,
      kind: 'class',
      signature: `class ${name}`,
      exported: exported || cjsExportsSet.has(name),
    };
  }
  if (inner.type === 'TSInterfaceDeclaration') {
    const name = inner.id?.name || 'Interface';
    return {
      name,
      kind: 'interface',
      signature: `interface ${name}`,
      exported,
    };
  }
  if (inner.type === 'TSTypeAliasDeclaration') {
    const name = inner.id?.name || 'Type';
    return {
      name,
      kind: 'type',
      signature: `type ${name}`,
      exported,
    };
  }
  if (inner.type === 'VariableDeclaration' && inner.declarations?.length > 0) {
    const decl = inner.declarations[0];
    const name = decl.id?.name || 'constant';
    let signature = 'const';
    if (decl.init?.type === 'ArrowFunctionExpression' || decl.init?.type === 'FunctionExpression') {
      signature = `${decl.init.async ? 'async ' : ''}(${formatCallableParamList(decl.init.params)})`;
    }
    return {
      name,
      kind: 'const',
      signature,
      exported: exported || cjsExportsSet.has(name),
    };
  }
  return null;
}

/**
 * Collects exported symbol names across TypeScript ES modules and CommonJS scripts.
 */
function collectFileExportNames(ast) {
  const names = new Set();
  const cjsExports = new Set();

  traverse(ast, {
    ExportNamedDeclaration({ node }) {
      if (node.declaration) {
        if (node.declaration.declarations) {
          for (const d of node.declaration.declarations) {
            if (d.id?.name) names.add(d.id.name);
          }
        } else if (node.declaration.id?.name) {
          names.add(node.declaration.id.name);
        }
      }
      if (node.specifiers) {
        for (const s of node.specifiers) {
          if (s.exported?.name) names.add(s.exported.name);
        }
      }
    },
    ExportDefaultDeclaration({ node }) {
      names.add(node.declaration?.id?.name || 'default');
    },
    AssignmentExpression({ node }) {
      if (
        node.left?.type === 'MemberExpression' &&
        node.left.object?.type === 'Identifier' &&
        node.left.object.name === 'module' &&
        node.left.property?.name === 'exports' &&
        node.right?.type === 'ObjectExpression'
      ) {
        for (const prop of node.right.properties) {
          if (prop.type === 'ObjectProperty' && prop.key?.name) {
            names.add(prop.key.name);
            cjsExports.add(prop.key.name);
          }
        }
      }
    },
  });

  return {
    exportsList: Array.from(names),
    cjsExportsSet: cjsExports,
  };
}

/**
 * Extracts structured @scope / @invariant / @rationale / @adr contracts from a single file AST.
 */
function parseSingleFileContract(relPath, absPath) {
  const code = fs.readFileSync(absPath, 'utf-8');
  const isScript = relPath.endsWith('.js');
  const layer = classifyContractLayer(relPath);
  const tier1Set = new Set(TIER_1_CONTRACTED_MODULES);
  const tier2Set = new Set(TIER_2_CONTRACTED_MODULES);
  const tier3Set = new Set(TIER_3_CONTRACTED_MODULES);
  const tier4Set = new Set(TIER_4_CONTRACTED_MODULES);

  let ast;
  try {
    ast = parseModuleAstCached(absPath, code, {
      sourceType: isScript ? 'unambiguous' : 'module',
      allowReturnOutsideFunction: isScript,
      plugins: isScript ? ['jsx'] : ['typescript', 'jsx'],
    });
  } catch (err) {
    return {
      file: relPath,
      layer,
      isTier1Protected: tier1Set.has(relPath),
      isTier2Protected: tier2Set.has(relPath),
      isTier3Protected: tier3Set.has(relPath),
      isTier4Protected: tier4Set.has(relPath),
      hasContract: false,
      moduleContract: null,
      symbolContracts: [],
      exportsList: [],
      emptyTagIssues: [],
      parseError: err instanceof Error ? err.message : String(err),
    };
  }

  const { exportsList, cjsExportsSet } = collectFileExportNames(ast);
  const body = Array.isArray(ast.program?.body) ? ast.program.body : [];
  const firstStatement = body[0] || null;
  const firstExecutableStmt =
    body.find((s) => s.type !== 'ImportDeclaration' && !isCommonJsRequireStatement(s)) || null;

  // Map comment start position -> immediately attached top-level or nested symbol info
  const attachedDeclByCommentStart = new Map();
  const registerLeadingComments = (declNode) => {
    if (isCommonJsRequireStatement(declNode)) return;
    const sym = describeDeclarationSymbol(declNode, cjsExportsSet);
    if (!sym || !Array.isArray(declNode.leadingComments)) return;
    for (const c of declNode.leadingComments) {
      if (c && typeof c.start === 'number') {
        attachedDeclByCommentStart.set(c.start, { sym, node: declNode });
      }
    }
  };

  for (const stmt of body) {
    registerLeadingComments(stmt);
  }

  // Also check nested function declarations attached to leading comments (e.g. CommonJS helpers)
  traverse(ast, {
    FunctionDeclaration({ node }) {
      if (Array.isArray(node.leadingComments)) {
        for (const c of node.leadingComments) {
          if (c && typeof c.start === 'number' && !attachedDeclByCommentStart.has(c.start)) {
            attachedDeclByCommentStart.set(c.start, {
              sym: {
                name: node.id?.name || 'anonymous',
                kind: 'function',
                signature: `${node.async ? 'async ' : ''}(${formatCallableParamList(node.params)})`,
                exported: cjsExportsSet.has(node.id?.name || ''),
              },
              node,
            });
          }
        }
      }
    },
  });

  let moduleContract = null;
  const symbolContracts = [];
  const allEmptyIssues = [];

  const comments = Array.isArray(ast.comments) ? ast.comments : [];
  for (const c of comments) {
    if (!c || c.type !== 'CommentBlock' || !String(c.value || '').startsWith('*')) continue;
    const parsed = parseJsDocContractTags(c.value);
    if (!parsed.hasAnyContractTag) continue;

    for (const issue of parsed.emptyTagIssues) {
      allEmptyIssues.push(issue);
    }

    const attachment = attachedDeclByCommentStart.get(c.start);
    const attachedNode = attachment?.node || null;
    const isBeforeExecutableCode =
      !firstExecutableStmt || c.end < firstExecutableStmt.start;
    const hasBlankLineBeforeAttached =
      Boolean(attachedNode?.loc && c.loc) &&
      attachedNode.loc.start.line - c.loc.end.line >= 2;

    const isModuleHeader =
      parsed.hasModuleHint ||
      (!attachment && isBeforeExecutableCode) ||
      Boolean(attachment && attachedNode === firstStatement && hasBlankLineBeforeAttached);

    if (isModuleHeader) {
      if (!moduleContract) {
        moduleContract = {
          scope: parsed.scope,
          invariants: [...parsed.invariants],
          rationales: [...parsed.rationales],
          adrs: [...parsed.adrs],
        };
      } else {
        if (parsed.scope) {
          moduleContract.scope = moduleContract.scope
            ? `${moduleContract.scope} ${parsed.scope}`
            : parsed.scope;
        }
        moduleContract.invariants.push(...parsed.invariants);
        moduleContract.rationales.push(...parsed.rationales);
        moduleContract.adrs = Array.from(new Set([...moduleContract.adrs, ...parsed.adrs]));
      }
    } else if (attachment?.sym) {
      symbolContracts.push({
        name: attachment.sym.name,
        kind: attachment.sym.kind,
        signature: attachment.sym.signature,
        exported: attachment.sym.exported,
        scope: parsed.scope,
        invariants: parsed.invariants,
        rationales: parsed.rationales,
        adrs: parsed.adrs,
      });
    } else {
      // Unattached block inside file: preserve cleanly at module scope rather than dropping
      if (!moduleContract) {
        moduleContract = {
          scope: parsed.scope,
          invariants: [...parsed.invariants],
          rationales: [...parsed.rationales],
          adrs: [...parsed.adrs],
        };
      } else {
        if (parsed.scope) {
          moduleContract.scope = moduleContract.scope
            ? `${moduleContract.scope} ${parsed.scope}`
            : parsed.scope;
        }
        moduleContract.invariants.push(...parsed.invariants);
        moduleContract.rationales.push(...parsed.rationales);
        moduleContract.adrs = Array.from(new Set([...moduleContract.adrs, ...parsed.adrs]));
      }
    }
  }

  const hasContract = Boolean(moduleContract || symbolContracts.length > 0);
  return {
    file: relPath,
    layer,
    isTier1Protected: tier1Set.has(relPath),
    isTier2Protected: tier2Set.has(relPath),
    isTier3Protected: tier3Set.has(relPath),
    isTier4Protected: tier4Set.has(relPath),
    hasContract,
    moduleContract,
    symbolContracts,
    exportsList,
    emptyTagIssues: Array.from(new Set(allEmptyIssues)),
    parseError: null,
  };
}

/**
 * Scans all executable src/ and scripts/ modules via Babel AST to compile
 * behavioral @scope / @invariant / @rationale / @adr contracts and coverage metrics.
 */
function extractBehavioralContractsCatalog(srcDir, rootDir) {
  const srcFiles = getAllSourceFiles(srcDir).map((abs) => ({
    abs,
    rel: path.relative(rootDir, abs).replace(/\\/g, '/'),
  }));
  const scriptFiles = collectScriptFiles(rootDir);
  const rootEdgeTargets = ['next.config.ts', 'public/sw.js']
    .map((rel) => ({ abs: path.join(rootDir, rel), rel }))
    .filter((entry) => fs.existsSync(entry.abs));
  const allTargets = [...srcFiles, ...scriptFiles, ...rootEdgeTargets].sort((a, b) =>
    compareCodepoint(a.rel, b.rel)
  );

  const modules = [];
  const parseErrors = [];
  const validationIssues = [];

  for (const target of allTargets) {
    const entry = parseSingleFileContract(target.rel, target.abs);
    modules.push(entry);
    if (entry.parseError) {
      parseErrors.push({ file: entry.file, error: entry.parseError });
    }
    for (const issue of entry.emptyTagIssues) {
      validationIssues.push({ file: entry.file, message: issue });
    }
  }

  const byLayerMap = new Map(
    CONTRACT_LAYER_ORDER.map((layer) => [
      layer,
      { layer, total: 0, contracted: 0, pending: 0 },
    ])
  );

  let totalModuleInvariants = 0;
  let totalSymbolContracts = 0;
  let contractedModules = 0;

  for (const mod of modules) {
    const bucket = byLayerMap.get(mod.layer);
    if (bucket) {
      bucket.total += 1;
      if (mod.hasContract) bucket.contracted += 1;
      else bucket.pending += 1;
    }
    if (mod.hasContract) contractedModules += 1;
    if (mod.moduleContract) {
      totalModuleInvariants += mod.moduleContract.invariants.length;
    }
    totalSymbolContracts += mod.symbolContracts.length;
  }

  const totalModules = modules.length;
  const coveragePct =
    totalModules > 0 ? Number(((contractedModules / totalModules) * 100).toFixed(1)) : 0;

  return {
    modules,
    tier1ProtectedModules: [...TIER_1_CONTRACTED_MODULES],
    tier2ProtectedModules: [...TIER_2_CONTRACTED_MODULES],
    tier3ProtectedModules: [...TIER_3_CONTRACTED_MODULES],
    tier4ProtectedModules: [...TIER_4_CONTRACTED_MODULES],
    protectedModules: [...PROTECTED_CONTRACTED_MODULES],
    parseErrors,
    validationIssues,
    summary: {
      totalModules,
      contractedModules,
      uncontractedModules: totalModules - contractedModules,
      totalModuleInvariants,
      totalSymbolContracts,
      coveragePct,
      byLayer: Array.from(byLayerMap.values()),
    },
  };
}

module.exports = {
  TIER_1_CONTRACTED_MODULES,
  TIER_2_CONTRACTED_MODULES,
  TIER_3_CONTRACTED_MODULES,
  TIER_4_CONTRACTED_MODULES,
  PROTECTED_CONTRACTED_MODULES,
  CONTRACT_LAYER_ORDER,
  parseJsDocContractTags,
  extractBehavioralContractsCatalog,
};
