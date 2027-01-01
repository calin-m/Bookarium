/**
 * AST Parser Engine - Bookarium (Governance Rule 2)
 *
 * Programmatically inspects source code AST via Babel to provide a single
 * source of truth for architecture matrices, component catalogs, store schemas,
 * and dependency topologies with mathematical zero-drift.
 *
 * @module scripts/lib/ast-parser
 * @scope Central Babel 8 AST, SQL, YAML & config static analysis facade owning `workerRoleMap`, `roleMap`, and `varMetaMap` while re-exporting dependency graph, runtime spec, architecture catalog, behavioral contract, cross-boundary coupling, SQL/workflow, and Mermaid helpers from `scripts/lib/ast/{dependency-graph,runtime-spec-extractor,architecture-catalogs,contracts-catalog,cross-boundary-coupling}.js`, `scripts/lib/schema-workflow-parser.js`, and `scripts/lib/mermaid-validator.js`.
 * @invariant Separate runtime edges from `_(type)_` edges cleanly (`analyzeDependencyGraph`) with OS-independent codepoint sorting (`compareCodepoint`) across dependency graphs, cross-boundary catalogs, and pending contract queues, detect import cycles (`hasCycles` strictly matches `cycles.length > 0`), normalize LF byte counts for text assets (`getDeterministicTextOrBinaryBytes`), classify all Next.js App Router HTTP `route.ts` handlers alongside `src/proxy.ts` under `'Edge Proxy & API Routes'`, resolve `process.env`, defaulted parameter (`env = process.env`/`loadEnv`), and local `loadEnv()` variable bindings cleanly across `scripts/` (`collectScriptFiles`), extract declared constants/thresholds/triggers read-only from configs/sources/workflows (`extractRuntimeSpecConstants`, `extractWorkflowTriggerBranches`, `extractWorkflowSpecCatalog`), and surface Babel syntax parse failures (`getAstParseErrors`) rather than silently swallowing broken modules.
 * @invariant Audit all `generate-architecture-matrix.js` and `ast-parser.js` lookup registries (`GENERATOR_LOOKUP_MAP_COUNT` registries via `findOrphanedGeneratorLookupKeys`), walk `scripts/` recursively in `collectScriptFiles` (excluding `data/`, `node_modules/`, and dot-directories) while capturing relative JSON imports in `analyzeScriptsDependencyGraph` (`dataRequires`), load the hub-and-subdoc living architecture, contracts, and decisions corpora deterministically (`loadArchitectureCorpus` spanning `docs/ARCHITECTURE.md` and `docs/architecture/*.md`; `loadContractsCorpus` spanning `docs/SYSTEM_CONTRACTS.md` and `docs/contracts/*.md`; `loadDecisionsCorpus` spanning `docs/DECISIONS.md`, active `docs/decisions/*.md` slices, and `docs/decisions/archive/*.md` tombstones returning `activeAdrSet`/`archivedAdrSet` with `Math.max`-derived `latestAdrId`), reject fatal Mermaid subgraph cycles, unquoted special-char edge labels, HTML-swallowed tags, undeclared endpoints, and strictly orphan nodes via quote-aware linear tokenization (`validateMermaidDiagramsInMarkdown` / `splitMermaidEdgeChainSegments`), enforce placeholder guards in JSDoc contract tags (`parseJsDocContractTags`), and expose `PROTECTED_CONTRACTED_MODULES` (`TIER_1`..`TIER_4`).
 * @rationale Providing one shared AST engine across `docs:sync` generators and `Pass 5` guarantees that architecture diagrams, contract docs, schema parity, and CI verification never diverge on different parsers or regexes.
 * @adr ADR-079, ADR-081, ADR-084
 */

const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverseModule = require('@babel/traverse');
const traverse = traverseModule.default || traverseModule;
const { compareCodepoint } = require('./cli-common');
const { validateMermaidDiagramsInMarkdown } = require('./mermaid-validator');
const {
  extractSqlSchemaEntities,
  extractWorkflowTriggerBranches,
  extractWorkflowSpecCatalog,
} = require('./schema-workflow-parser');
const {
  getDeterministicTextOrBinaryBytes,
  getAllSourceFiles,
  resolveImportPath,
  analyzeDependencyGraph,
  detectCircularDependencies,
  getAstParseErrors,
  detectLayerViolations,
  detectOrphanedModules,
  collectScriptFiles,
  analyzeScriptsDependencyGraph,
} = require('./ast/dependency-graph');
const {
  extractComponentCatalog,
  extractStoreCatalog,
  extractApiAndHookCatalog,
  extractDomainUtilitiesCatalog,
  extractConfigurationCatalog,
  extractTypeCatalog,
  extractServiceWorkerMetadata,
  extractWorkerCatalog: extractWorkerCatalogBase,
  extractTestsFromSourceAst,
  extractTestHarnessCatalog,
  extractTestHarnessAstDependencies,
  extractPublicAssetsCatalog: extractPublicAssetsCatalogBase,
  extractDeclaredEnvVarNames,
  extractEnvironmentDependencyCatalog: extractEnvironmentDependencyCatalogBase,
} = require('./ast/architecture-catalogs');
const {
  TIER_1_CONTRACTED_MODULES,
  TIER_2_CONTRACTED_MODULES,
  TIER_3_CONTRACTED_MODULES,
  TIER_4_CONTRACTED_MODULES,
  PROTECTED_CONTRACTED_MODULES,
  CONTRACT_LAYER_ORDER,
  parseJsDocContractTags,
  extractBehavioralContractsCatalog,
} = require('./ast/contracts-catalog');
const { extractCrossBoundaryCouplingCatalog } = require('./ast/cross-boundary-coupling');
const { extractRuntimeSpecConstants } = require('./ast/runtime-spec-extractor');

function extractWorkerCatalog(srcDir) {
  const workerRoleMap = {
    'gutenberg.worker':
      'Dedicated off-thread Web Worker parsing raw Project Gutenberg plain-text AST, calculating chapter segmentation boundaries, and computing fluid paginated layouts without blocking the UI thread.',
  };
  return extractWorkerCatalogBase(srcDir, workerRoleMap);
}

function extractPublicAssetsCatalog(rootDir) {
  const swMeta = extractServiceWorkerMetadata(rootDir);
  const roleMap = {
    'public/sw.js': `PWA Service Worker (\`${swMeta.cacheName}\`) managing bounded same-origin \`CACHE_URLS\` App Shell precaching, static asset discovery, and offline route navigation fallback.`,
    'public/favicon.ico': 'Multi-resolution 32-bit RGBA binary icon container (`16×16`, `32×32`, `48×48`) with soaring book brand emblem for browser tabs.',
    'public/icon.svg': 'Scalable vector soaring book brand emblem with 3-tiered page depths, sunlit amber peaks, core terracotta arches, and deep burnt outer wings.',
    'public/icons/apple-touch-icon.png': 'High-DPI iOS / iPadOS Home Screen Web Clip icon (`512×512` PNG).',
    'public/icons/icon-192.png': 'Standard PWA Web App Manifest home screen icon (`192×192` PNG, `purpose: "any"`).',
    'public/icons/icon-512.png': 'High-DPI PWA splash screen and desktop application icon (`512×512` PNG, `purpose: "any"`).',
    'public/icons/icon-1024.png': 'Ultra-High-DPI tablet PWA splash screen and application icon (`1024×1024` PNG, `purpose: "any"`).',
    'public/icons/icon-maskable-192.png': 'Android adaptive launcher maskable icon with safe-zone padding (`192×192` PNG, `purpose: "maskable"`).',
    'public/icons/icon-maskable-512.png': 'High-DPI Android adaptive launcher maskable icon (`512×512` PNG, `purpose: "maskable"`).',
    'public/og/site.png': 'Static `1200×630` OpenGraph and Twitter Summary Large Image social preview PNG served straight from Edge CDN with zero serverless invocations.',
    'public/llms.txt': 'Static machine-readable AI agent directory and when-to-use guide (`llmstxt.org` format) served directly from Vercel Edge CDN with zero serverless invocations.',
  };
  return extractPublicAssetsCatalogBase(rootDir, roleMap);
}

function extractEnvironmentDependencyCatalog(rootDir, srcDir) {
  const varMetaMap = {
    NEXT_PUBLIC_SITE_URL: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Normalized fallback chain: `NEXT_PUBLIC_SITE_URL` -> `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL` -> SSR-only `VERCEL_PROJECT_PRODUCTION_URL` -> `https://bookarium.vercel.app` (`SITE_CONFIG.SITE_URL` / `SITE_CONFIG.SITE_HOST`).',
      purpose: 'Canonical origin for OpenGraph metadata, `sitemap.xml`, `robots.txt`, shareable book links, reading card host footers, and PKCE auth callback validation.',
    },
    NEXT_PUBLIC_SUPABASE_URL: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Offline-First Guest Preview & Tests: Catalog degrades safely to the bundled Curated Archive fallback (`curated-fallback.ts`); offline books and personal collections persist locally in `localStorage` & `IndexedDB` (full 78k+ online catalog & cloud sync require a Supabase project).',
      purpose: 'Supabase project URL for PostgreSQL catalog queries (`public.books`), FRBR translations, SSR auth cookies, and 7-store cloud sync.',
    },
    NEXT_PUBLIC_SUPABASE_ANON_KEY: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Offline-First Guest Preview & Tests: Cloud sync and auth modals gracefully disable live network calls when unconfigured.',
      purpose: 'Public anonymous JWT key scoped strictly by PostgreSQL Row-Level Security (`ENABLE ROW LEVEL SECURITY` across all 16 tables: 15 `public.*` + `supabase_migrations.schema_migrations`).',
    },
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Optional: `TurnstileWidget` renders nothing (zero external scripts or UI) and `AuthModal`, `EmailSentView`, `/account` recovery/verification, `AccountDeleteModal`, and `/auth/confirm-deletion` flows submit directly when unconfigured in local development or offline setups.',
      purpose: 'Public Cloudflare Turnstile site key mounting a shared Managed bot-protection widget (`TurnstileWidget.tsx`) across `AuthModal`, `EmailSentView` resends, reveal-on-click `/account` password reset & verification resend flows, `AccountDeleteModal`, and `/auth/confirm-deletion`, forwarding single-use `captchaToken` verification to Supabase Auth.',
    },
    NEXT_PUBLIC_LEGAL_CONTACT_FORM: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Falls back to the repository GitHub Issue Tracker (`SITE_CONFIG.GITHUB_REPO` / `/issues` on `/copyright`) on `/copyright`, `/privacy`, and `/terms`.',
      purpose: 'Optional external intake URL for confidential territorial copyright, privacy, Terms of Service, or DMCA inquiries.',
    },
    NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Optional: Omit or leave blank to skip emitting the Google site verification `<meta>` tag (`resolveGoogleSiteVerification`).',
      purpose: 'Google Search Console ownership verification token resolved via `src/config/site-config.ts` and emitted into root layout metadata.',
    },
    NEXT_PUBLIC_GITHUB_REPO: {
      scope: 'Public Browser & Edge SSR (`NEXT_PUBLIC_*`)',
      fallback: 'Auto-detected from local Git config, `GITHUB_REPOSITORY` (CI), or `VERCEL_GIT_REPO_*` (Vercel).',
      purpose: 'Public repository URL displayed in the Navbar GitHub button, Footer links, and DMCA issue intake.',
    },
    SUPABASE_SERVICE_ROLE_KEY: {
      scope: 'CLI & CI Secret Only (`Client-Forbidden` via Pass 0.5 & AST Rule)',
      fallback: 'CLI ingestion scripts fall back to `NEXT_PUBLIC_SUPABASE_ANON_KEY` or emit offline SQL seed artifacts (`supabase/seed_*.sql`).',
      purpose: 'Privileged service-role credential used exclusively by offline Node.js CLI pipelines (`catalog:sync`, `translations:sync`, `quotes:sync`) for bulk catalog/translation/quote upserts and state reads.',
    },
    DEV_COUNTRY: {
      scope: 'Edge Proxy & Server Route Development Override',
      fallback: 'Production uses `x-vercel-ip-country` (when `VERCEL === "1"`) or `cf-ipcountry` (when `VERCEL !== "1"` and `TRUST_CLOUDFLARE_HEADERS="true"`, mapping `T1`/`A1`/`A2` explicitly to `"XX"` `LIFE_70`) -> `bookarium-geo-country` cookie -> `US` default (IANA timezone inference is strictly dev-only).',
      purpose: 'ISO 3166-1 alpha-2 country override (`US`, `GB`, `DE`, `MX`, `ES`) for local testing of multi-jurisdictional copyright rules (`Life+70`, `Life+80`, `Life+100`).',
    },
    TRUST_CLOUDFLARE_HEADERS: {
      scope: 'Optional Reverse-Proxy Trust Flag (Non-Vercel Deployments)',
      fallback: 'Default unset (`false`): ignores `cf-ipcountry` and `cf-connecting-ip` headers so clients behind Vercel or untrusted proxies cannot spoof client IP or jurisdiction.',
      purpose: 'When set to `"true"` outside Vercel (`VERCEL !== "1"`), opts into reading Cloudflare `cf-ipcountry` and `cf-connecting-ip` headers and appends `cf-ipcountry` to CDN `Vary` headers via `resolveVaryCountryHeader()`.',
    },
    TRUST_X_REAL_IP: {
      scope: 'Optional Reverse-Proxy Trust Flag (Non-Vercel Deployments)',
      fallback: 'Default unset (`false`): ignores `x-real-ip` when deriving rate-limiter keys (`getClientIp`), falling back to `TRUSTED_PROXY_HOPS`-indexed `x-forwarded-for`.',
      purpose: 'When set to `"true"` outside Vercel (`VERCEL !== "1"`), opts into reading a proxy-overwritten `x-real-ip` header in `src/lib/api-utils.ts`.',
    },
    TRUSTED_PROXY_HOPS: {
      scope: 'Optional Multi-Hop Reverse-Proxy Depth (Non-Vercel Deployments)',
      fallback: 'Default unset (`1`): reads the rightmost `x-forwarded-for` entry in `getClientIp()` and ignores `x-forwarded-host`/`x-forwarded-proto` in `resolveTrustedRequestOrigin()` outside Vercel.',
      purpose: 'Positive integer (`1..10`) selecting the Nth-from-right trusted `x-forwarded-for` / `x-forwarded-host` / `x-forwarded-proto` hop outside Vercel (`VERCEL !== "1"`) across both `getClientIp()` and `resolveTrustedRequestOrigin()` same-origin CSRF validation (`POST /auth/callback`, `POST /api/profiles/revalidate`).',
    },
    GUTENBERG_CONTACT_EMAIL: {
      scope: 'CLI Catalog, Translation & Config Pipelines (Optional)',
      fallback: 'Omitted: Automated `User-Agent` headers cleanly identify via the public repository URL without exposing private emails.',
      purpose: 'Optional maintainer contact email appended to outgoing `User-Agent` headers for Wikidata SPARQL (`Bookarium-Gatekeeper/1.0`), `ingest-catalog.js`, and shared `SITE_CONFIG` builders (`buildDescriptiveUserAgent`).',
    },
    ERROR_ALERT_WEBHOOK_URL: {
      scope: 'Server-Only Runtime Alert Webhook (`Client-Forbidden` via Pass 0.5 & AST Rule)',
      fallback: 'Omitted: Errors continue logging as sanitized single-line JSON to server runtime logs (`console.error`) with zero failed requests.',
      purpose: 'Optional public HTTPS webhook endpoint (Discord, Slack, ntfy) invoked best-effort via Next.js `after()` inside `src/lib/server-error-reporter.ts` with hard per-isolate throttling (`<= 1` / fingerprint / `15m`, `<= 3` / `15m` global, `1.5s` timeout).',
    },
    BOOKARIUM_REPO_URL: {
      scope: 'CLI Pipelines & Config Attribution (Optional)',
      fallback: 'Overridden by `NEXT_PUBLIC_GITHUB_REPO`; otherwise auto-detected from `GITHUB_REPOSITORY` (CI/cron), `VERCEL_GIT_REPO_*` (Vercel), or `NEXT_PUBLIC_SITE_URL`.',
      purpose: 'Explicit repository URL override used for open-source attribution and `User-Agent` contact headers.',
    },
    VERCEL_API_TOKEN: {
      scope: 'GitHub Actions Cache Purge CLI (Optional CI)',
      fallback: 'None (when unset, `scripts/purge-vercel-cache.js` cleanly skips Edge cache invalidation with exit code 0).',
      purpose: 'Authenticates `POST https://api.vercel.com/v1/edge-cache/invalidate-by-tags?projectIdOrName={projectId}` (default SWR) or `dangerously-delete-by-tags` (`--hard-delete`) at the end of catalog, quote, translation, and conditional `r2-sync.yml` CI workflows and via standalone manual `.github/workflows/cache-purge.yml` runs to purge stale `Vercel-Cache-Tag` entries (`16` tags/request max).',
    },
    VERCEL_PROJECT_ID: {
      scope: 'GitHub Actions Cache Purge CLI (Optional CI)',
      fallback: 'None (required together with `VERCEL_API_TOKEN` for Edge tag invalidation; skips gracefully when omitted).',
      purpose: 'Identifies the target Vercel project (`prj_...` or project name) for Edge Data/CDN cache tag invalidation in `scripts/purge-vercel-cache.js`.',
    },
    VERCEL_TEAM_ID: {
      scope: 'GitHub Actions Cache Purge CLI (Optional CI)',
      fallback: 'Omitted when targeting a non-team personal scope; include when deploying under a Vercel team or Hobby personal team.',
      purpose: 'Appends `&teamId=...` to the Vercel tag-purge API request in `scripts/purge-vercel-cache.js` when targeting a team-owned Vercel project.',
    },
    R2_ACCOUNT_ID: {
      scope: 'Server-Only & CI Runtime Environment Variable (Vercel, GitHub Actions Secrets & `.env.local`)',
      fallback: 'Required in production for online covers, plain-text books, and `.epub`/`.html.zip` fallback archives. When any `R2_*` variable is omitted locally or in tests, `/api/books/content?type=cover` returns `404` (`dark typographic cover` fallback), uncached plain text and archive requests fail closed with `HTTP 503` (zero runtime PG fallback), CI R2 sync/scan skips cleanly (`exit 0`), and `quotes:sync` fails fast on missing credentials (strict R2-only). *Operator note: Full 78k+ R2 storage exceeds Cloudflare R2 10 GB free-tier allowance.*',
      purpose: 'Cloudflare account identifier building the private R2 S3 endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` inside `src/lib/r2-client.ts`, `scripts/lib/r2-sigv4.js`, `scripts/sync-gutenberg-catalog.js`, `scripts/sync-featured-quotes.js`, `scripts/sync-r2-assets.js`, and `scripts/scan-r2-content.js`.',
    },
    R2_BUCKET_NAME: {
      scope: 'Server-Only & CI Runtime Environment Variable (Vercel, GitHub Actions Secrets & `.env.local`)',
      fallback: 'Omitted in local UI/test runs (`isR2Configured() === false`); online cover/text/archive endpoints fail closed (`404`/`503`) until R2 is configured.',
      purpose: 'Private Cloudflare R2 bucket name (`bookarium-assets`) storing `covers/<id>.jpg`, `books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, and `_meta/r2-sync-state.json.gz`.',
    },
    R2_ACCESS_KEY_ID: {
      scope: 'Server-Only & CI R2 S3 Credential (Vercel Read-Only Recommended, GitHub Secrets Read/Write & `.env.local`)',
      fallback: 'Omitted in local UI/test runs (`isR2Configured() === false`); online cover/text endpoints fail closed (`404`/`503`) until R2 is configured.',
      purpose: 'S3 API access key ID used strictly server-side and in CI/CLI pipelines for AWS SigV4 signed `GET` / `ListObjectsV2` (`r2-client.ts`, `r2-sigv4.js`, `sync-gutenberg-catalog.js`, `sync-featured-quotes.js`, `scan-r2-content.js`) and `ListObjectsV2`/`PutObject`/`DeleteObject` (`sync-r2-assets.js`).',
    },
    R2_SECRET_ACCESS_KEY: {
      scope: 'Server-Only & CI Signing Secret (Vercel Read-Only Recommended, GitHub Secrets Read/Write & `.env.local`)',
      fallback: 'Omitted in local UI/test runs (`isR2Configured() === false`); online cover/text endpoints fail closed (`404`/`503`) until R2 is configured.',
      purpose: 'HMAC-SHA256 signing secret paired with `R2_ACCESS_KEY_ID` to sign AWS Signature V4 requests to private Cloudflare R2 storage inside `src/lib/r2-client.ts`, `scripts/lib/r2-sigv4.js`, `scripts/sync-gutenberg-catalog.js`, `scripts/sync-r2-assets.js`, `scripts/scan-r2-content.js`, and `scripts/sync-featured-quotes.js`.',
    },
    R2_READ_ACCESS_KEY_ID: {
      scope: 'Optional Read-Only CI Secret (GitHub Actions `quotes-sync.yml`, `r2-content-scan.yml`, & `catalog-sync.yml` `catalog_sync` / `quotes_sync`)',
      fallback: 'Falls back to `R2_ACCESS_KEY_ID` when unset.',
      purpose: 'Optional bucket-scoped Object Read-only S3 access key preferred by read-only R2 steps (`quotes-sync.yml`, `r2-content-scan.yml`, `catalog-sync.yml` `catalog_sync` preflight and `quotes_sync` steps) to isolate read-only operations from write-capable R2 tokens.',
    },
    R2_READ_SECRET_ACCESS_KEY: {
      scope: 'Optional Read-Only CI Signing Secret (GitHub Actions `quotes-sync.yml`, `r2-content-scan.yml`, & `catalog-sync.yml` `catalog_sync` / `quotes_sync`)',
      fallback: 'Falls back to `R2_SECRET_ACCESS_KEY` when unset.',
      purpose: 'Optional HMAC-SHA256 signing secret paired with `R2_READ_ACCESS_KEY_ID` for read-only CI R2 workflows, falling back to `R2_SECRET_ACCESS_KEY` when unset.',
    },
    NODE_ENV: {
      scope: 'Framework & Build-Time Runtime Constant',
      fallback: 'Set automatically by Next.js / Node.js (`development`, `production`, `test`).',
      purpose: 'Strips `unsafe-eval` from production Content-Security-Policy (`next.config.ts`, `src/proxy.ts`), enables `Strict-Transport-Security`, activates `public/sw.js` registration, and gates dev overrides.',
    },
  };
  return extractEnvironmentDependencyCatalogBase(rootDir, srcDir, varMetaMap);
}

/**
 * Extracts ObjectExpression literal keys from matching top-level or nested const/let/var initializers.
 */
function extractObjectLiteralKeysByVariable(filePath, targetNames) {
  const result = new Map(targetNames.map((n) => [n, []]));
  if (!fs.existsSync(filePath)) return { keysByVar: result, parseError: null };

  const code = fs.readFileSync(filePath, 'utf-8');
  let ast;
  try {
    ast = parser.parse(code, {
      sourceType: 'unambiguous',
      allowReturnOutsideFunction: true,
      plugins: ['jsx'],
    });
  } catch (err) {
    return {
      keysByVar: result,
      parseError: err instanceof Error ? err.message : String(err),
    };
  }

  const targetSet = new Set(targetNames);
  traverse(ast, {
    VariableDeclarator({ node }) {
      if (
        node.id?.type === 'Identifier' &&
        targetSet.has(node.id.name) &&
        node.init?.type === 'ObjectExpression'
      ) {
        const list = [];
        for (const prop of node.init.properties) {
          if (prop.type !== 'ObjectProperty') continue;
          const k =
            prop.key.type === 'Identifier'
              ? prop.key.name
              : prop.key.type === 'StringLiteral'
                ? prop.key.value
                : null;
          if (k) list.push(k);
        }
        result.set(node.id.name, list);
      }
    },
  });

  return { keysByVar: result, parseError: null };
}

/**
 * Loads the modular living architecture hub (`docs/ARCHITECTURE.md`) and all
 * subsystem files under `docs/architecture/*.md` in deterministic codepoint order.
 */
function loadArchitectureCorpus(rootDirPath) {
  const indexRel = 'docs/ARCHITECTURE.md';
  const indexAbs = path.join(rootDirPath, indexRel);
  const indexExists = fs.existsSync(indexAbs);
  const indexContent = indexExists ? fs.readFileSync(indexAbs, 'utf-8') : '';

  const subDirAbs = path.join(rootDirPath, 'docs', 'architecture');
  const subDocs = [];
  if (fs.existsSync(subDirAbs) && fs.statSync(subDirAbs).isDirectory()) {
    const entries = fs
      .readdirSync(subDirAbs, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .sort((a, b) => compareCodepoint(a.name, b.name));
    for (const entry of entries) {
      const relPath = `docs/architecture/${entry.name}`;
      const absPath = path.join(subDirAbs, entry.name);
      subDocs.push({
        name: entry.name,
        relPath,
        absPath,
        content: fs.readFileSync(absPath, 'utf-8'),
      });
    }
  }

  const allDocs = indexExists
    ? [{ name: 'ARCHITECTURE.md', relPath: indexRel, absPath: indexAbs, content: indexContent }, ...subDocs]
    : [...subDocs];
  const combinedContent = allDocs.map((d) => d.content).join('\n\n');

  return {
    indexRel,
    indexExists,
    indexContent,
    subDocs,
    allDocs,
    combinedContent,
  };
}

/**
 * Loads the modular living behavioral contracts hub (`docs/SYSTEM_CONTRACTS.md`) and all
 * layer slice files under `docs/contracts/*.md` in deterministic codepoint order.
 */
function loadContractsCorpus(rootDirPath) {
  const indexRel = 'docs/SYSTEM_CONTRACTS.md';
  const indexAbs = path.join(rootDirPath, indexRel);
  const indexExists = fs.existsSync(indexAbs);
  const indexContent = indexExists ? fs.readFileSync(indexAbs, 'utf-8') : '';

  const subDirAbs = path.join(rootDirPath, 'docs', 'contracts');
  const subDocs = [];
  if (fs.existsSync(subDirAbs) && fs.statSync(subDirAbs).isDirectory()) {
    const entries = fs
      .readdirSync(subDirAbs, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .sort((a, b) => compareCodepoint(a.name, b.name));
    for (const entry of entries) {
      const relPath = `docs/contracts/${entry.name}`;
      const absPath = path.join(subDirAbs, entry.name);
      subDocs.push({
        name: entry.name,
        relPath,
        absPath,
        content: fs.readFileSync(absPath, 'utf-8'),
      });
    }
  }

  const allDocs = indexExists
    ? [{ name: 'SYSTEM_CONTRACTS.md', relPath: indexRel, absPath: indexAbs, content: indexContent }, ...subDocs]
    : [...subDocs];
  const combinedContent = allDocs.map((d) => d.content).join('\n\n');

  return {
    indexRel,
    indexExists,
    indexContent,
    subDocs,
    allDocs,
    combinedContent,
  };
}

/**
 * Loads `docs/DECISIONS.md`, active slices under `docs/decisions/*.md`, and archived
 * slices under `docs/decisions/archive/*.md` in deterministic codepoint order,
 * returning combined `adrs`/`validAdrSet` alongside `activeAdrSet`/`archivedAdrSet`
 * and computing `latestAdrId` via `Math.max` rather than array length.
 */
function loadDecisionsCorpus(rootDirPath) {
  const indexRel = 'docs/DECISIONS.md';
  const indexAbs = path.join(rootDirPath, indexRel);
  const indexExists = fs.existsSync(indexAbs);
  const indexContent = indexExists ? fs.readFileSync(indexAbs, 'utf-8') : '';

  const readMarkdownDir = (absDir, relPrefix, archived) => {
    const out = [];
    if (fs.existsSync(absDir) && fs.statSync(absDir).isDirectory()) {
      const entries = fs
        .readdirSync(absDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
        .sort((a, b) => compareCodepoint(a.name, b.name));
      for (const entry of entries) {
        const relPath = `${relPrefix}/${entry.name}`;
        const absPath = path.join(absDir, entry.name);
        out.push({
          name: entry.name,
          relPath,
          absPath,
          archived,
          content: fs.readFileSync(absPath, 'utf-8'),
        });
      }
    }
    return out;
  };

  const subDirAbs = path.join(rootDirPath, 'docs', 'decisions');
  const subDocs = readMarkdownDir(subDirAbs, 'docs/decisions', false);
  const archiveDocs = readMarkdownDir(path.join(subDirAbs, 'archive'), 'docs/decisions/archive', true);

  const allDocs = [
    ...(indexExists
      ? [{ name: 'DECISIONS.md', relPath: indexRel, absPath: indexAbs, archived: false, content: indexContent }]
      : []),
    ...subDocs,
    ...archiveDocs,
  ];
  const combinedContent = allDocs.map((d) => d.content).join('\n\n');

  const adrs = [];
  for (const doc of allDocs) {
    const blocks = doc.content.split(/(?=^## ADR-\d+:)/m).filter((b) => /^## ADR-\d+:/.test(b));
    for (const block of blocks) {
      const headingMatch = block.match(/^## (ADR-(\d+):\s*([^\r\n]+))/);
      if (!headingMatch) continue;
      const num = parseInt(headingMatch[2], 10);
      const id = `ADR-${String(num).padStart(3, '0')}`;
      const statusMatch = block.match(/^-\s*\*\*Status\*\*:\s*([^\r\n]*)/m);
      const statusLine = statusMatch ? statusMatch[1].trim() : '';
      const isRetired = /^Retired\b/i.test(statusLine);
      adrs.push({
        num,
        id,
        heading: headingMatch[1].trim(),
        title: headingMatch[3].trim(),
        statusLine,
        isRetired,
        archived: doc.archived,
        block,
        relPath: doc.relPath,
      });
    }
  }

  adrs.sort((a, b) => a.num - b.num || compareCodepoint(a.relPath, b.relPath));

  const validAdrSet = new Set();
  const retiredAdrSet = new Set();
  const activeAdrs = [];
  const archivedAdrs = [];
  const activeAdrSet = new Set();
  const archivedAdrSet = new Set();
  let maxNum = 0;
  for (const entry of adrs) {
    if (entry.num > 0) {
      validAdrSet.add(entry.id);
      if (entry.isRetired) {
        retiredAdrSet.add(entry.id);
      }
      if (entry.archived) {
        archivedAdrs.push(entry);
        archivedAdrSet.add(entry.id);
      } else {
        activeAdrs.push(entry);
        activeAdrSet.add(entry.id);
      }
      if (entry.num > maxNum) {
        maxNum = entry.num;
      }
    }
  }

  const latestAdrId = maxNum > 0 ? `ADR-${String(maxNum).padStart(3, '0')}` : null;

  return {
    indexRel,
    indexExists,
    indexContent,
    subDocs,
    archiveDocs,
    allDocs,
    combinedContent,
    adrs,
    activeAdrs,
    archivedAdrs,
    adrCount: adrs.length,
    maxNum,
    latestAdrId,
    validAdrSet,
    retiredAdrSet,
    activeAdrSet,
    archivedAdrSet,
  };
}

const REQUIRED_GOVERNANCE_DOCS = Object.freeze([
  'README.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'DEVELOPMENT.md',
  'LICENSE',
  'AGENTS.md',
  '.agents/AGENTS.md',
  '.env.example',
  'supabase/schema.sql',
  'docs/ARCHITECTURE.md',
  'docs/DECISIONS.md',
  'docs/GITHUB_ACTIONS.md',
  'docs/GUTENBERG_PARSER.md',
  'docs/INFRASTRUCTURE.md',
  'docs/SYSTEM_CONTRACTS.md',
  'docs/QUALITY_AUDIT_REPORT.md',
  'ROADMAP.md',
  'CHANGELOG.md',
]);

const MATRIX_GENERATOR_LOOKUP_MAP_NAMES = Object.freeze([
  'scriptMetaMap',
  'utilityDescriptions',
  'purposeMap',
  'overridePurposeMap',
  'storeMap',
  'writeAuthMap',
  'descMap',
  'indexDescMap',
  'functionMetaMap',
  'signalMetaMap',
  'workflowResponsibilityMap',
]);

const AST_PARSER_LOOKUP_MAP_NAMES = Object.freeze([
  'varMetaMap',
  'workerRoleMap',
  'roleMap',
]);

const GENERATOR_LOOKUP_MAP_COUNT =
  MATRIX_GENERATOR_LOOKUP_MAP_NAMES.length + AST_PARSER_LOOKUP_MAP_NAMES.length;

/**
 * Audits generator lookup maps across generate-architecture-matrix.js and ast-parser.js
 * to detect stale keys whose modules, scripts, dependencies, workflows, SQL entities,
 * signals, workers, public assets, or environment variables were removed or renamed.
 */
function findOrphanedGeneratorLookupKeys(rootDir, srcDir, options = {}) {
  const orphans = [];

  const checkAgainstSet = (mapName, file, keys, validSet, reason) => {
    for (const k of keys || []) {
      if (!validSet.has(k)) {
        orphans.push({ mapName, file, key: k, reason });
      }
    }
  };

  const checkAgainstDisk = (mapName, file, keys, reason) => {
    for (const k of keys || []) {
      if (!fs.existsSync(path.join(rootDir, k))) {
        orphans.push({ mapName, file, key: k, reason });
      }
    }
  };

  const matrixRel = 'scripts/generate-architecture-matrix.js';
  const matrixAbs = path.join(rootDir, matrixRel);
  if (fs.existsSync(matrixAbs)) {
    const { keysByVar, parseError } = extractObjectLiteralKeysByVariable(
      matrixAbs,
      MATRIX_GENERATOR_LOOKUP_MAP_NAMES
    );
    if (parseError) {
      orphans.push({
        mapName: 'AST_PARSE',
        file: matrixRel,
        key: matrixRel,
        reason: `Failed to parse generator lookup maps: ${parseError}`,
      });
    } else {
      const utilitiesSet = new Set(extractDomainUtilitiesCatalog(srcDir).map((u) => u.name));

      checkAgainstDisk(
        'scriptMetaMap',
        matrixRel,
        keysByVar.get('scriptMetaMap'),
        'Script file no longer exists on disk.'
      );
      checkAgainstSet(
        'utilityDescriptions',
        matrixRel,
        keysByVar.get('utilityDescriptions'),
        utilitiesSet,
        'Domain utility no longer exists in src/lib/ or src/app/.'
      );

      const pkgPath = path.join(rootDir, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        const depsSet = new Set([
          ...Object.keys(pkg.dependencies || {}),
          ...Object.keys(pkg.devDependencies || {}),
          ...Object.keys(pkg.overrides || {}),
        ]);
        checkAgainstSet(
          'purposeMap',
          matrixRel,
          keysByVar.get('purposeMap'),
          depsSet,
          'Package is no longer listed in package.json dependencies, devDependencies, or overrides.'
        );
        checkAgainstSet(
          'overridePurposeMap',
          matrixRel,
          keysByVar.get('overridePurposeMap'),
          new Set(Object.keys(pkg.overrides || {})),
          'Override key is no longer listed in package.json overrides.'
        );
      }

      const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
      if (fs.existsSync(schemaPath)) {
        const sqlEntities = extractSqlSchemaEntities(fs.readFileSync(schemaPath, 'utf-8'));
        const tablesSet = new Set(sqlEntities.tableNames);
        const indexesSet = new Set(sqlEntities.indexes.map((i) => i.name));
        const functionsSet = new Set(sqlEntities.functions.map((f) => f.rawName));

        checkAgainstSet(
          'storeMap',
          matrixRel,
          keysByVar.get('storeMap'),
          tablesSet,
          'SQL table no longer exists in supabase/schema.sql.'
        );
        checkAgainstSet(
          'writeAuthMap',
          matrixRel,
          keysByVar.get('writeAuthMap'),
          tablesSet,
          'SQL table no longer exists in supabase/schema.sql.'
        );
        checkAgainstSet(
          'descMap',
          matrixRel,
          keysByVar.get('descMap'),
          tablesSet,
          'SQL table no longer exists in supabase/schema.sql.'
        );
        checkAgainstSet(
          'indexDescMap',
          matrixRel,
          keysByVar.get('indexDescMap'),
          indexesSet,
          'SQL index no longer exists in supabase/schema.sql.'
        );
        checkAgainstSet(
          'functionMetaMap',
          matrixRel,
          keysByVar.get('functionMetaMap'),
          functionsSet,
          'SQL stored function no longer exists in supabase/schema.sql.'
        );
      }

      const signalKeys = keysByVar.get('signalMetaMap') || [];
      if (signalKeys.length > 0) {
        const crossBoundary =
          options?.crossBoundaryCatalog ||
          extractCrossBoundaryCouplingCatalog(srcDir, rootDir);
        const liveSignalsSet = new Set(
          crossBoundary.signalChannels.map((s) => `${s.kind}:${s.name}`)
        );
        checkAgainstSet(
          'signalMetaMap',
          matrixRel,
          signalKeys,
          liveSignalsSet,
          'Cross-boundary signal channel is no longer emitted or subscribed in src/.'
        );
      }

      const workflowsDir = path.join(rootDir, '.github', 'workflows');
      if (fs.existsSync(workflowsDir)) {
        const wfFilesSet = new Set(
          fs
            .readdirSync(workflowsDir)
            .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
        );
        checkAgainstSet(
          'workflowResponsibilityMap',
          matrixRel,
          keysByVar.get('workflowResponsibilityMap'),
          wfFilesSet,
          'GitHub Actions workflow file no longer exists in .github/workflows/.'
        );
      }
    }
  }

  const astParserRel = 'scripts/lib/ast-parser.js';
  const astParserAbs = path.join(rootDir, astParserRel);
  if (fs.existsSync(astParserAbs)) {
    const envSet = new Set([
      ...extractDeclaredEnvVarNames(rootDir),
      'NODE_ENV',
    ]);
    const { keysByVar, parseError } = extractObjectLiteralKeysByVariable(
      astParserAbs,
      AST_PARSER_LOOKUP_MAP_NAMES
    );
    if (parseError) {
      orphans.push({
        mapName: 'AST_PARSE',
        file: astParserRel,
        key: astParserRel,
        reason: `Failed to parse AST lookup maps: ${parseError}`,
      });
    } else {
      checkAgainstSet(
        'varMetaMap',
        astParserRel,
        keysByVar.get('varMetaMap'),
        envSet,
        'Environment variable is absent from .env.example and active consumers.'
      );
      const workersSet = new Set(
        extractWorkerCatalog(srcDir)
          .filter((w) => w.file.startsWith('src/workers/'))
          .map((w) => w.name)
      );
      checkAgainstSet(
        'workerRoleMap',
        astParserRel,
        keysByVar.get('workerRoleMap'),
        workersSet,
        'Web Worker file no longer exists in src/workers/.'
      );
      checkAgainstDisk(
        'roleMap',
        astParserRel,
        keysByVar.get('roleMap'),
        'Public/icon asset file no longer exists on disk.'
      );
    }
  }

  return orphans.sort(
    (a, b) => compareCodepoint(a.mapName, b.mapName) || compareCodepoint(a.key, b.key)
  );
}

module.exports = {
  compareCodepoint,
  getDeterministicTextOrBinaryBytes,
  getAllSourceFiles,
  resolveImportPath,
  analyzeDependencyGraph,
  detectCircularDependencies,
  getAstParseErrors,
  detectLayerViolations,
  detectOrphanedModules,
  collectScriptFiles,
  analyzeScriptsDependencyGraph,
  extractCrossBoundaryCouplingCatalog,
  TIER_1_CONTRACTED_MODULES,
  TIER_2_CONTRACTED_MODULES,
  TIER_3_CONTRACTED_MODULES,
  TIER_4_CONTRACTED_MODULES,
  PROTECTED_CONTRACTED_MODULES,
  CONTRACT_LAYER_ORDER,
  parseJsDocContractTags,
  extractBehavioralContractsCatalog,
  extractObjectLiteralKeysByVariable,
  findOrphanedGeneratorLookupKeys,
  validateMermaidDiagramsInMarkdown,
  extractComponentCatalog,
  extractStoreCatalog,
  extractApiAndHookCatalog,
  extractDomainUtilitiesCatalog,
  extractConfigurationCatalog,
  extractTypeCatalog,
  extractServiceWorkerMetadata,
  extractWorkerCatalog,
  extractTestsFromSourceAst,
  extractSqlSchemaEntities,
  extractTestHarnessCatalog,
  extractTestHarnessAstDependencies,
  extractPublicAssetsCatalog,
  extractEnvironmentDependencyCatalog,
  extractWorkflowTriggerBranches,
  extractWorkflowSpecCatalog,
  extractRuntimeSpecConstants,
  REQUIRED_GOVERNANCE_DOCS,
  GENERATOR_LOOKUP_MAP_COUNT,
  loadArchitectureCorpus,
  loadContractsCorpus,
  loadDecisionsCorpus,
};
