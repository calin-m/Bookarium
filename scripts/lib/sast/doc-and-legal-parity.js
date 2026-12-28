/**
 * @module scripts/lib/sast/doc-and-legal-parity
 * @scope Layer-1 security and legal documentation parity auditors exporting `auditSecurityDocumentationParity` and `auditLegalDocumentationParity`.
 * @invariant Verify circular symbol/table/feed coverage in `SECURITY.md` and dynamic `/privacy`, `/terms`, `/copyright`, and `AccountDeleteModal` technical/erasure disclosure alignment, importing AST parsing downward solely from `./ast-utils`.
 * @rationale Keeping documentation parity rules isolated from code/header SAST engines simplifies maintenance while preserving exact Pass 5 enforcement.
 * @adr ADR-073, ADR-080, ADR-081
 */

const { parseSecurityModuleAst } = require('./ast-utils');

/**
 * Validates circular symbol, PostgreSQL RLS table count, and feed-integrity
 * parity inside `SECURITY.md` against live ESLint/SAST/SQL exports.
 */
function auditSecurityDocumentationParity({
  securityMarkdown,
  eslintRuleNames = [],
  sastValidatorExports = [],
  expectedDbTableCount = 0,
  syncCatalogText = '',
} = {}) {
  const violations = [];
  if (typeof securityMarkdown !== 'string' || securityMarkdown.trim().length === 0) {
    return ['SECURITY.md is missing or empty.'];
  }

  const beginMarker = '<!-- BEGIN:security-architecture -->';
  const endMarker = '<!-- END:security-architecture -->';
  const beginIdx = securityMarkdown.indexOf(beginMarker);
  const endIdx = securityMarkdown.indexOf(endMarker);
  if (beginIdx === -1 || endIdx === -1 || endIdx <= beginIdx) {
    violations.push(
      'SECURITY.md is missing valid "<!-- BEGIN:security-architecture -->" / "<!-- END:security-architecture -->" compiled markers (run "npm run docs:sync").'
    );
  } else {
    const compiledSlice = securityMarkdown.slice(beginIdx + beginMarker.length, endIdx).trim();
    if (compiledSlice.length === 0) {
      violations.push(
        'SECURITY.md security-architecture compiled block is empty (run "npm run docs:sync").'
      );
    }
  }

  for (const ruleName of eslintRuleNames) {
    if (ruleName && !securityMarkdown.includes(ruleName)) {
      violations.push(
        `Security documentation drift in SECURITY.md: active ESLint rule "${ruleName}" is undocumented (run "npm run docs:sync").`
      );
    }
  }

  for (const exportName of sastValidatorExports) {
    if (exportName && !securityMarkdown.includes(exportName)) {
      violations.push(
        `Security documentation drift in SECURITY.md: exported SAST symbol "${exportName}" is undocumented (run "npm run docs:sync").`
      );
    }
  }

  if (typeof expectedDbTableCount === 'number' && expectedDbTableCount > 0) {
    const tableCountMatched =
      securityMarkdown.includes(`all ${expectedDbTableCount} database tables`) ||
      securityMarkdown.includes(`all ${expectedDbTableCount} PostgreSQL tables`) ||
      securityMarkdown.includes(`${expectedDbTableCount} RLS-enabled PostgreSQL tables`);
    if (!tableCountMatched) {
      violations.push(
        `Security documentation drift in SECURITY.md: expected RLS table count matching ${expectedDbTableCount} schema tables (run "npm run docs:sync").`
      );
    }
  }

  if (
    typeof syncCatalogText === 'string' &&
    /sha256/i.test(syncCatalogText) &&
    (/expectedBytes/i.test(syncCatalogText) || /--list-only/.test(syncCatalogText))
  ) {
    for (const token of ['sync-gutenberg-catalog.js', '.sha256', 'expectedBytes']) {
      if (!securityMarkdown.includes(token)) {
        violations.push(
          `Security documentation drift in SECURITY.md: feed/snapshot integrity safeguard "${token}" missing (run "npm run docs:sync").`
        );
      }
    }
  }

  return violations;
}

/**
 * Strips JSX, block, and line comments via Babel AST when valid module syntax is supplied
 * (preserving URLs inside string/JSX literals), falling back strictly to block-comment
 * stripping for partial snippet inputs.
 */
function stripJsxAndScriptComments(source) {
  if (typeof source !== 'string' || source.length === 0) return '';
  const { ast, error } = parseSecurityModuleAst(source, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
  if (!error && ast && Array.isArray(ast.comments) && ast.comments.length > 0) {
    const comments = [...ast.comments].sort((a, b) => a.start - b.start);
    let out = '';
    let cursor = 0;
    for (const c of comments) {
      if (typeof c.start === 'number' && typeof c.end === 'number' && c.start >= cursor) {
        out += source.slice(cursor, c.start);
        cursor = c.end;
      }
    }
    out += source.slice(cursor);
    return out;
  }
  return source.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}|\/\*[\s\S]*?\*\//g, '');
}

/**
 * Validates dynamic technical/legal parity across `/privacy`, `/copyright`, and `AccountDeleteModal`
 * against live Service Worker, IndexedDB cache, Edge CDN TTL, cookie, and sync script specs.
 */
function auditLegalDocumentationParity({
  privacySource = '',
  termsSource,
  copyrightSource = '',
  deleteModalSource = '',
  swCacheName = '',
  maxCachedCovers = 0,
  coverCacheTtlDays = 0,
  defaultOfflineStorageLimitMb = 0,
  cdnTextSeconds = 0,
  cdnCoverSeconds = 0,
  requiredCookies = [
    'bookarium-geo-country',
    'bookarium-theme-preference',
    'bookarium-auth-hint',
    'bookarium-client-ip-sync',
    'sb-*-auth-token',
  ],
  forbiddenLegacyPatterns = [
    { label: 'until at least 2026', regex: /until at least 2026/i },
    { label: 'Standard Ebooks', regex: /Standard Ebooks/i },
    { label: 'Open Cultural Preservation Partners', regex: /Open Cultural Preservation Partners/i },
    { label: 'gutenberg.readingroo.ms', regex: /gutenberg\.readingroo\.ms/i },
    { label: 'aleph.pglaf.org', regex: /aleph\.pglaf\.org/i },
    { label: 'gutenberg.pglaf.org', regex: /gutenberg\.pglaf\.org/i },
    { label: 'fallback HTTP mirrors', regex: /fallback HTTP mirrors/i },
  ],
} = {}) {
  const violations = [];
  const cleanPrivacySource = stripJsxAndScriptComments(privacySource);
  const cleanCopyrightSource = stripJsxAndScriptComments(copyrightSource);
  const cleanDeleteModalSource = stripJsxAndScriptComments(deleteModalSource);

  if (typeof privacySource !== 'string' || privacySource.trim().length === 0) {
    violations.push('src/app/(public)/privacy/page.tsx is missing or empty.');
  } else {
    if (swCacheName && !cleanPrivacySource.includes(swCacheName)) {
      violations.push(
        `Privacy documentation drift in src/app/(public)/privacy/page.tsx: missing active Service Worker cache name "${swCacheName}".`
      );
    }
    if (
      maxCachedCovers > 0 &&
      !new RegExp(`\\b${maxCachedCovers}\\s+covers\\b`, 'i').test(cleanPrivacySource)
    ) {
      violations.push(
        `Privacy documentation drift in src/app/(public)/privacy/page.tsx: expected cover_cache bound "${maxCachedCovers} covers" matching MAX_CACHED_COVERS.`
      );
    }
    if (coverCacheTtlDays > 0 && !cleanPrivacySource.includes(`${coverCacheTtlDays}-day`)) {
      violations.push(
        `Privacy documentation drift in src/app/(public)/privacy/page.tsx: expected "${coverCacheTtlDays}-day" cover_cache TTL matching COVER_CACHE_TTL_MS.`
      );
    }
    if (
      defaultOfflineStorageLimitMb > 0 &&
      !new RegExp(`\\b${defaultOfflineStorageLimitMb}\\s*MiB\\b`, 'i').test(cleanPrivacySource)
    ) {
      violations.push(
        `Privacy documentation drift in src/app/(public)/privacy/page.tsx: expected default offline storage cap "${defaultOfflineStorageLimitMb} MiB" matching DEFAULT_OFFLINE_STORAGE_LIMIT_MB.`
      );
    }
    for (const cookieName of requiredCookies) {
      if (cookieName && !cleanPrivacySource.includes(cookieName)) {
        violations.push(
          `Privacy documentation drift in src/app/(public)/privacy/page.tsx: active cookie "${cookieName}" is undocumented.`
        );
      }
    }
    for (const requiredToken of [
      'Vercel Web Analytics',
      'offline_books',
      'cover_cache',
      'Clear All Local Data',
    ]) {
      if (!cleanPrivacySource.includes(requiredToken)) {
        violations.push(
          `Privacy documentation drift in src/app/(public)/privacy/page.tsx: missing required disclosure "${requiredToken}".`
        );
      }
    }
    if (/Infrastructure Partners/i.test(cleanPrivacySource)) {
      violations.push(
        'Privacy documentation drift in src/app/(public)/privacy/page.tsx: found retired/implied endorsement claim "Infrastructure Partners".'
      );
    }
  }

  if (typeof copyrightSource !== 'string' || copyrightSource.trim().length === 0) {
    violations.push('src/app/(public)/copyright/page.tsx is missing or empty.');
  } else {
    if (cdnTextSeconds > 0 && !cleanCopyrightSource.includes(String(cdnTextSeconds))) {
      violations.push(
        `Copyright documentation drift in src/app/(public)/copyright/page.tsx: missing Edge CDN text TTL "${cdnTextSeconds}".`
      );
    }
    if (cdnCoverSeconds > 0 && !cleanCopyrightSource.includes(String(cdnCoverSeconds))) {
      violations.push(
        `Copyright documentation drift in src/app/(public)/copyright/page.tsx: missing Edge CDN cover TTL "${cdnCoverSeconds}".`
      );
    }
    if (
      maxCachedCovers > 0 &&
      !new RegExp(`\\b${maxCachedCovers}\\s+covers\\b`, 'i').test(cleanCopyrightSource)
    ) {
      violations.push(
        `Copyright documentation drift in src/app/(public)/copyright/page.tsx: expected cover_cache bound "${maxCachedCovers} covers".`
      );
    }
    if (coverCacheTtlDays > 0 && !cleanCopyrightSource.includes(`${coverCacheTtlDays}-day`)) {
      violations.push(
        `Copyright documentation drift in src/app/(public)/copyright/page.tsx: expected "${coverCacheTtlDays}-day" cover_cache TTL.`
      );
    }
    for (const requiredToken of [
      'offline_books',
      'cover_cache',
      'bookarium-geo-country',
      'ftp.ibiblio.org',
      'aleph.gutenberg.org',
      'gutenberg-epub/feeds',
      'cache/epub/feeds',
      'Bookarium-Gatekeeper/1.0',
      '/og/books/[file]',
      'Project Gutenberg Literary Archive Foundation',
      'not officially affiliated',
    ]) {
      if (!cleanCopyrightSource.includes(requiredToken)) {
        violations.push(
          `Copyright documentation drift in src/app/(public)/copyright/page.tsx: missing required compliance detail "${requiredToken}".`
        );
      }
    }
    for (const legacy of forbiddenLegacyPatterns) {
      if (legacy?.regex && legacy.regex.test(cleanCopyrightSource)) {
        violations.push(
          `Copyright documentation drift in src/app/(public)/copyright/page.tsx: found retired/stale claim "${legacy.label}".`
        );
      }
    }
  }

  if (typeof deleteModalSource !== 'string' || deleteModalSource.trim().length === 0) {
    violations.push('src/components/account/AccountDeleteModal.tsx is missing or empty.');
  } else {
    for (const token of ['same browser', 'offline downloads']) {
      if (!cleanDeleteModalSource.toLowerCase().includes(token.toLowerCase())) {
        violations.push(
          `Deletion modal drift in src/components/account/AccountDeleteModal.tsx: missing user safeguard "${token}".`
        );
      }
    }
  }

  if (termsSource !== undefined) {
    const cleanTermsSource = stripJsxAndScriptComments(termsSource);
    if (typeof termsSource !== 'string' || termsSource.trim().length === 0) {
      violations.push('src/app/(public)/terms/page.tsx is missing or empty.');
    } else {
      for (const requiredToken of [
        'SITE_CONFIG.TOS_VERSION',
        'ROUTES.PRIVACY',
        'ROUTES.COPYRIGHT',
        'PGLAF',
        '13 years of age',
      ]) {
        if (!cleanTermsSource.includes(requiredToken)) {
          violations.push(
            `Terms documentation drift in src/app/(public)/terms/page.tsx: missing required clause "${requiredToken}".`
          );
        }
      }
    }
  }

  return violations;
}

module.exports = {
  auditSecurityDocumentationParity,
  auditLegalDocumentationParity,
};
