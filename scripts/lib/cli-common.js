/**
 * @module scripts/lib/cli-common
 * @scope Shared zero-dependency Node 24 CLI primitives consolidating `compareCodepoint()`, `.env` resolution, origin/User-Agent construction, Markdown escaping, GitHub Step Summary writes, Berne `computeLifespanBounds()`, and `PRIORITY_HERO_BOOK_IDS`.
 * @invariant Use solely Node 24 built-ins (`fs`, `path`, `child_process`) with zero third-party `npm` dependencies so CI workflows running without `npm ci` (`cache-purge.yml`, `r2-content-scan.yml`) execute cleanly; provide deterministic locale-free `compareCodepoint()` sorting; probe git remotes strictly via `spawnSync('git', ['config', '--get', 'remote.origin.url'], { shell: false })`; preserve Berne Art. 7bis indeterminate bounds in `computeLifespanBounds`; and keep `appendStepSummary` / `appendStepSummaryBestEffort` newline and logging contracts exact.
 * @rationale Eliminates verbatim CLI helper duplication across 7 automation scripts and breaks cross-runner imports between `sync-featured-quotes.js` and `sync-r2-assets.js`.
 * @adr ADR-081
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

/**
 * Canonical 27 Hero & Editorial Classic Book IDs (`FEATURED_HERO_BOOKS` in `src/config/featured-books.ts`).
 * Prioritized first ahead of `download_count DESC` so classics and Quote Pool volumes populate R2 first.
 */
const PRIORITY_HERO_BOOK_IDS = [
  1342, 84, 2701, 64317, 11, 174, 1661, 345, 98, 35, 2600, 135, 2554, 1260,
  768, 5200, 43, 1184, 1232, 132, 2680, 1727, 514, 2147, 164, 205, 76,
];
const PRIORITY_HERO_BOOK_ID_SET = new Set(PRIORITY_HERO_BOOK_IDS);

/**
 * OS-independent UTF-16 codepoint string comparator ensuring identical ordering
 * across Windows NTFS and Linux ext4/overlay filesystems regardless of locale.
 */
function compareCodepoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Loads `.env.local` then `.env` into a merged environment map without overriding
 * variables already present in `process.env`.
 */
function loadEnv(rootDir = path.resolve(__dirname, '../..')) {
  const envFiles = ['.env.local', '.env'];
  const env = { ...process.env };

  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      content.split('\n').forEach((line) => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const m = trimmed.match(/^([A-Z0-9_]+)=(.*)$/);
          if (m && !env[m[1]]) {
            let val = m[2].trim();
            if (
              (val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))
            ) {
              val = val.slice(1, -1);
            }
            env[m[1]] = val;
          }
        }
      });
    }
  }
  return env;
}

/**
 * Escapes Markdown table metacharacters and line breaks inside summary cells.
 */
function escapeMarkdownCell(val) {
  return String(val === undefined || val === null ? '' : val)
    .replace(/[\\|`<>[\]]/g, '\\$&')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

/**
 * Appends `reportMarkdown` verbatim to `stepSummaryPath` when both are non-empty.
 */
function appendStepSummary(stepSummaryPath, reportMarkdown, fsImpl = fs) {
  if (!stepSummaryPath || !reportMarkdown) return false;
  fsImpl.appendFileSync(stepSummaryPath, reportMarkdown, 'utf8');
  return true;
}

/**
 * Best-effort append to `$GITHUB_STEP_SUMMARY` with optional trailing newline and
 * non-throwing error logging.
 */
function appendStepSummaryBestEffort(filePath, markdown, options = {}) {
  const {
    logger = console,
    logPrefix = '[Step Summary]',
    fsImpl = fs,
    trailingNewline = true,
  } = options;
  if (!filePath) return false;
  try {
    const payload = trailingNewline ? `${markdown}\n` : markdown;
    fsImpl.appendFileSync(filePath, payload, 'utf8');
    return true;
  } catch (err) {
    logger.error(`${logPrefix} Could not write GitHub step summary: ${err.message}`);
    return false;
  }
}

/**
 * Computes conservative Berne Convention lifespan bounds (`maxDeath`, `minBirth`) from
 * author and translator arrays, returning `maxDeath: null` when any contributor lacks dates.
 */
function computeLifespanBounds(authors = [], translators = []) {
  const people = [...authors, ...translators];
  if (people.length === 0) return { maxDeath: null, minBirth: null };

  let hasUnverifiedContributor = false;
  let maxDeath = null;
  let minBirth = null;

  for (const person of people) {
    if (!person) continue;
    const death = typeof person.death_year === 'number' ? person.death_year : null;
    const birth = typeof person.birth_year === 'number' ? person.birth_year : null;

    if (death === null && birth === null) {
      hasUnverifiedContributor = true;
    }

    if (death !== null) {
      maxDeath = maxDeath === null ? death : Math.max(maxDeath, death);
    } else if (birth !== null) {
      // Conservative human longevity heuristic (birth + 100)
      const estimatedDeath = birth + 100;
      maxDeath = maxDeath === null ? estimatedDeath : Math.max(maxDeath, estimatedDeath);
    }

    if (birth !== null) {
      minBirth = minBirth === null ? birth : Math.min(minBirth, birth);
    }
  }

  // Under Berne Convention Art. 7bis, joint authorship copyright is measured from the
  // death of the last surviving author. If any contributor's lifespan is completely unlisted,
  // the volume cannot be verified as public domain in Life+70/80/100, so maxDeath is indeterminate (null).
  if (hasUnverifiedContributor) {
    maxDeath = null;
  }

  return { maxDeath, minBirth };
}

/**
 * Resolves canonical site origin fallback from environment variables.
 */
function resolveSiteOriginFallback(env = process.env) {
  const candidates = [
    env.NEXT_PUBLIC_SITE_URL,
    env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    const withProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      const parsed = new URL(withProtocol);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid URL candidate
    }
  }
  return 'https://bookarium.vercel.app';
}

/**
 * Resolves the sanitized project repository or fallback site URL for HTTP User-Agent identification.
 */
function resolveRepositoryOrSiteUrl(env = process.env) {
  const directRepo = (env.NEXT_PUBLIC_GITHUB_REPO || env.BOOKARIUM_REPO_URL || '').trim();
  if (directRepo) {
    return directRepo;
  }
  if (env.GITHUB_REPOSITORY) {
    return `https://github.com/${env.GITHUB_REPOSITORY.trim().replace(/^\/+|\/+$/g, '')}`;
  }
  if (env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG) {
    return `https://github.com/${env.VERCEL_GIT_REPO_OWNER.trim()}/${env.VERCEL_GIT_REPO_SLUG.trim()}`;
  }
  try {
    const gitResult = spawnSync('git', ['config', '--get', 'remote.origin.url'], {
      encoding: 'utf8',
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const raw = gitResult.status === 0 ? String(gitResult.stdout || '').trim() : '';
    if (raw) {
      const normalized = raw.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '');
      try {
        const parsed = new URL(normalized);
        parsed.username = '';
        parsed.password = '';
        return parsed.toString().replace(/\/$/, '');
      } catch {
        return normalized.replace(/\/\/[^/@]+@/, '//');
      }
    }
  } catch {
    // Git CLI unavailable — fall back cleanly below
  }
  return resolveSiteOriginFallback(env);
}

/**
 * Formats a descriptive User-Agent header (`<productToken> (+<url>[; <email>])`).
 */
function formatBookariumUserAgent(productToken, env = process.env) {
  const originUrl = resolveRepositoryOrSiteUrl(env);
  const email = (env.GUTENBERG_CONTACT_EMAIL || '').trim();
  const contactPart = email ? `+${originUrl}; ${email}` : `+${originUrl}`;
  return `${productToken} (${contactPart})`;
}

module.exports = {
  PRIORITY_HERO_BOOK_IDS,
  PRIORITY_HERO_BOOK_ID_SET,
  compareCodepoint,
  loadEnv,
  escapeMarkdownCell,
  appendStepSummary,
  appendStepSummaryBestEffort,
  computeLifespanBounds,
  resolveSiteOriginFallback,
  resolveRepositoryOrSiteUrl,
  formatBookariumUserAgent,
};
