#!/usr/bin/env node

/**
 * Bookarium — Vercel Edge Cache Tag Purge Script
 *
 * Invalidates Vercel Edge CDN cached responses (`Vercel-Cache-Tag`: `catalog`, `quotes`,
 * `translations`, `covers`, `book-content`) immediately after GitHub Actions catalog, R2, quote,
 * translation, or manual purge workflows execute.
 *
 * Safe by default: if `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` are not configured
 * (e.g. local runs or community forks), logs a skip notice and exits cleanly with status 0.
 *
 * @module scripts/purge-vercel-cache
 * @scope Post-ingestion and R2 CDN invalidation CLI purging tagged Vercel Edge Cache and Next.js Data Cache entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`, `book-og`, `books-metadata`, `sitemap`, `taxonomies`, and surgical `book:<id>`/`cover:<id>` tags).
 * @invariant Exit with status `0` cleanly (`skipped: true`) whenever `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` is absent or `--dry-run` is active, so community forks and credential-free local runs never fail.
 * @invariant Allowlist cache tag formats strictly against `VALID_TAG_REGEX`, enforce `ALLOWED_PURGE_TARGETS` (`production` | `preview`), default to SWR `invalidate-by-tags` (opt-in `--hard-delete` for `dangerously-delete-by-tags`), chunk requests at `MAX_TAGS_PER_PURGE_REQUEST = 16`, apply bounded `Retry-After` / exponential retries (`<= 5` retries) on `429`/`5xx`, and log unified `H2` status markdown (`## 🧹 Vercel Edge Cache Purge`) to `$GITHUB_STEP_SUMMARY`.
 * @rationale Prevents stale Vercel Edge cache entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`) after Sunday catalog/R2/quote/translation syncs or manual R2 overwrites/deletions while preserving zero-key fork safety and explicit CI observability.
 * @adr ADR-080, ADR-083, ADR-085
 */

const fs = require('fs');
const { escapeMarkdownCell, appendStepSummaryBestEffort } = require('./lib/cli-common');

const VERCEL_EDGE_CACHE_INVALIDATE_ENDPOINT =
  'https://api.vercel.com/v1/edge-cache/invalidate-by-tags';
const VERCEL_EDGE_CACHE_HARD_DELETE_ENDPOINT =
  'https://api.vercel.com/v1/edge-cache/dangerously-delete-by-tags';
const VERCEL_EDGE_CACHE_PURGE_ENDPOINT = VERCEL_EDGE_CACHE_INVALIDATE_ENDPOINT;
const DEFAULT_CACHE_TAGS = ['catalog', 'quotes', 'translations'];
const DEFAULT_PURGE_TARGET = 'production';
const ALLOWED_PURGE_TARGETS = new Set(['production', 'preview']);
const VALID_TAG_REGEX = /^[a-z0-9][a-z0-9:_-]{0,63}$/i;
const MAX_TAGS_PER_PURGE_REQUEST = 16;
const PURGE_REQUEST_TIMEOUT_MS = 15_000;

/**
 * Parses CLI flags (`--tags=a,b`, `--target=production|preview`, `--hard-delete`, `--dry-run`, `--max-retries=N`).
 */
function parsePurgeCliArgs(argv = []) {
  const options = {
    tags: [...DEFAULT_CACHE_TAGS],
    target: DEFAULT_PURGE_TARGET,
    hardDelete: false,
    dryRun: false,
    maxRetries: 2,
  };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--hard-delete') {
      options.hardDelete = true;
    } else if (arg.startsWith('--tags=')) {
      const rawTags = arg.slice('--tags='.length);
      const parsedTags = [];
      const seen = new Set();
      for (const part of rawTags.split(',')) {
        const tag = part.trim();
        if (tag && VALID_TAG_REGEX.test(tag) && !seen.has(tag)) {
          seen.add(tag);
          parsedTags.push(tag);
        }
      }
      options.tags = parsedTags;
    } else if (arg.startsWith('--target=')) {
      const targetVal = arg.slice('--target='.length).trim().toLowerCase();
      if (ALLOWED_PURGE_TARGETS.has(targetVal)) {
        options.target = targetVal;
      }
    } else if (arg.startsWith('--max-retries=')) {
      const retriesVal = parseInt(arg.slice('--max-retries='.length).trim(), 10);
      if (Number.isInteger(retriesVal) && retriesVal >= 0 && retriesVal <= 5) {
        options.maxRetries = retriesVal;
      }
    }
  }

  return options;
}

/**
 * Constructs the canonical Vercel Edge Cache invalidation/deletion URL with encoded query parameters.
 */
function buildVercelCachePurgeUrl(projectId, teamId = '', options = {}) {
  const cleanProjectId = typeof projectId === 'string' ? projectId.trim() : '';
  if (!cleanProjectId) {
    throw new Error('VERCEL_PROJECT_ID is required to build Vercel Edge Cache purge URL.');
  }

  const endpoint = options.hardDelete
    ? VERCEL_EDGE_CACHE_HARD_DELETE_ENDPOINT
    : VERCEL_EDGE_CACHE_INVALIDATE_ENDPOINT;
  const url = new URL(endpoint);
  url.searchParams.set('projectIdOrName', cleanProjectId);

  const cleanTeamId = typeof teamId === 'string' ? teamId.trim() : '';
  if (cleanTeamId) {
    url.searchParams.set('teamId', cleanTeamId);
  }

  return url.toString();
}

/**
 * Best-effort append of the Edge Cache Purge status block to `$GITHUB_STEP_SUMMARY`.
 */
function appendPurgeStepSummary(filePath, markdown, logger = console, fsImpl = fs) {
  return appendStepSummaryBestEffort(filePath, markdown, {
    logger,
    logPrefix: '[Edge Cache Purge]',
    fsImpl,
    trailingNewline: true,
  });
}

function buildStepSummaryMarkdown({ statusLabel, tags, target, details }) {
  return [
    '## 🧹 Vercel Edge Cache Purge',
    '',
    `| Field | Value |`,
    `|---|---|`,
    `| Status | ${escapeMarkdownCell(statusLabel)} |`,
    `| Tags | ${tags.map((t) => `\`${escapeMarkdownCell(t)}\``).join(', ')} |`,
    `| Target | \`${escapeMarkdownCell(target)}\` |`,
    `| Details | ${escapeMarkdownCell(details)} |`,
    '',
  ].join('\n');
}

function computeRetryDelayMs(response, attempt, baseRetryDelayMs) {
  if (baseRetryDelayMs <= 0) return 0;
  const retryAfterHeader =
    response && response.headers && typeof response.headers.get === 'function'
      ? response.headers.get('retry-after')
      : null;
  if (retryAfterHeader) {
    const retryAfterSec = parseFloat(retryAfterHeader);
    if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
      return Math.min(Math.max(Math.round(retryAfterSec * 1000), 100), 30_000);
    }
  }
  return baseRetryDelayMs * Math.pow(2, attempt);
}

/**
 * Purges matching `Vercel-Cache-Tag` entries on Vercel's Edge CDN using bounded retry/backoff
 * for transient `429` or `5xx` responses.
 */
async function purgeVercelEdgeCache(customOptions = {}, deps = {}) {
  const options = {
    tags: [...DEFAULT_CACHE_TAGS],
    target: DEFAULT_PURGE_TARGET,
    dryRun: false,
    maxRetries: 2,
    retryDelayMs: 1000,
    ...customOptions,
  };

  const tags = Array.isArray(options.tags)
    ? Array.from(
        new Set(
          options.tags
            .map((t) => String(t || '').trim())
            .filter((t) => VALID_TAG_REGEX.test(t))
        )
      )
    : [];

  if (tags.length === 0) {
    throw new Error('At least one valid cache tag must be specified for Vercel Edge cache purge.');
  }

  const target = ALLOWED_PURGE_TARGETS.has(options.target)
    ? options.target
    : DEFAULT_PURGE_TARGET;

  const env = deps.env || {
    VERCEL_API_TOKEN: process.env.VERCEL_API_TOKEN,
    VERCEL_PROJECT_ID: process.env.VERCEL_PROJECT_ID,
    VERCEL_TEAM_ID: process.env.VERCEL_TEAM_ID,
    GITHUB_ACTIONS: process.env.GITHUB_ACTIONS,
    GITHUB_REF: process.env.GITHUB_REF,
  };

  const token = typeof env.VERCEL_API_TOKEN === 'string' ? env.VERCEL_API_TOKEN.trim() : '';
  const projectId =
    typeof env.VERCEL_PROJECT_ID === 'string' ? env.VERCEL_PROJECT_ID.trim() : '';
  const teamId = typeof env.VERCEL_TEAM_ID === 'string' ? env.VERCEL_TEAM_ID.trim() : '';

  const fetchFn = deps.fetchFn || globalThis.fetch;
  const sleepFn =
    deps.sleepFn || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const logger = deps.logger || console;
  const fsImpl = deps.fsImpl || fs;
  const stepSummaryPath =
    deps.stepSummaryPath !== undefined ? deps.stepSummaryPath : process.env.GITHUB_STEP_SUMMARY;

  if (!token || !projectId) {
    const details =
      'VERCEL_API_TOKEN or VERCEL_PROJECT_ID not configured — skipped cleanly.';
    if (
      env.GITHUB_ACTIONS === 'true' &&
      env.GITHUB_REF === 'refs/heads/master'
    ) {
      const warnFn =
        typeof logger.warn === 'function' ? logger.warn.bind(logger) : logger.log.bind(logger);
      warnFn(
        '::warning::Skipping Vercel Edge cache purge on master because VERCEL_API_TOKEN or VERCEL_PROJECT_ID is unset.'
      );
    }
    logger.log(`[Edge Cache Purge] Skipped — ${details}`);
    appendPurgeStepSummary(
      stepSummaryPath,
      buildStepSummaryMarkdown({
        statusLabel: 'Skipped (Unconfigured)',
        tags,
        target,
        details,
      }),
      logger,
      fsImpl
    );
    return {
      purged: false,
      skipped: true,
      reason: 'not-configured',
      tags,
      target,
      attempts: 0,
    };
  }

  const hardDelete = Boolean(options.hardDelete);
  const endpoint = hardDelete
    ? VERCEL_EDGE_CACHE_HARD_DELETE_ENDPOINT
    : VERCEL_EDGE_CACHE_INVALIDATE_ENDPOINT;
  const purgeUrl = buildVercelCachePurgeUrl(projectId, teamId, { hardDelete });

  if (options.dryRun) {
    const details = `Dry run enabled — target endpoint verified (${endpoint}; project/team IDs redacted).`;
    logger.log(
      `[Edge Cache Purge] Dry run — would ${hardDelete ? 'hard-delete' : 'invalidate (SWR)'} tags [${tags.join(', ')}] on target "${target}".`
    );
    appendPurgeStepSummary(
      stepSummaryPath,
      buildStepSummaryMarkdown({
        statusLabel: 'Dry Run (Skipped)',
        tags,
        target,
        details,
      }),
      logger,
      fsImpl
    );
    return {
      purged: false,
      skipped: true,
      reason: 'dry-run',
      tags,
      target,
      hardDelete,
      url: purgeUrl,
      attempts: 0,
    };
  }

  if (typeof fetchFn !== 'function') {
    throw new Error('Global fetch API is unavailable in this Node.js runtime.');
  }

  const maxRetries =
    Number.isInteger(options.maxRetries) && options.maxRetries >= 0 ? options.maxRetries : 2;
  const baseRetryDelayMs =
    typeof options.retryDelayMs === 'number' && options.retryDelayMs >= 0
      ? options.retryDelayMs
      : 1000;

  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : PURGE_REQUEST_TIMEOUT_MS;

  const tagBatches = [];
  for (let i = 0; i < tags.length; i += MAX_TAGS_PER_PURGE_REQUEST) {
    tagBatches.push(tags.slice(i, i + MAX_TAGS_PER_PURGE_REQUEST));
  }

  let lastError = null;
  let totalAttempts = 0;
  let lastStatus = 200;

  for (let batchIdx = 0; batchIdx < tagBatches.length; batchIdx++) {
    const batchTags = tagBatches[batchIdx];
    let batchSucceeded = false;
    let batchAttempts = 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      batchAttempts = attempt + 1;
      totalAttempts++;
      let response = null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        response = await fetchFn(purgeUrl, {
          method: 'POST',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'Bookarium-EdgeCache-Purge/1.0',
          },
          body: JSON.stringify({ tags: batchTags, target }),
        });

        if (response && response.ok) {
          lastStatus = response.status;
          batchSucceeded = true;
          break;
        }

        const status = response ? response.status : 0;
        let responseBody = '';
        if (response && typeof response.text === 'function') {
          try {
            responseBody = String(await response.text()).replace(/\s+/g, ' ').trim().slice(0, 300);
          } catch {
            responseBody = '';
          }
        }

        const isRetryableStatus = status === 429 || status >= 500;
        const errMsg = `Vercel Edge Cache purge failed with HTTP ${status}${responseBody ? `: ${responseBody}` : ''}`;
        lastError = new Error(errMsg);

        if (isRetryableStatus && attempt < maxRetries) {
          const delayMs = computeRetryDelayMs(response, attempt, baseRetryDelayMs);
          logger.log(
            `[Edge Cache Purge] Transient HTTP ${status} on batch ${batchIdx + 1}/${tagBatches.length} attempt ${batchAttempts}/${maxRetries + 1}; retrying in ${delayMs}ms...`
          );
          if (delayMs > 0) {
            await sleepFn(delayMs);
          }
          continue;
        }

        break;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxRetries) {
          const delayMs = baseRetryDelayMs > 0 ? baseRetryDelayMs * Math.pow(2, attempt) : 0;
          logger.log(
            `[Edge Cache Purge] Network error on batch ${batchIdx + 1}/${tagBatches.length} attempt ${batchAttempts}/${maxRetries + 1} (${lastError.message}); retrying in ${delayMs}ms...`
          );
          if (delayMs > 0) {
            await sleepFn(delayMs);
          }
          continue;
        }
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!batchSucceeded) {
      totalAttempts = Math.max(totalAttempts, batchAttempts);
      break;
    }

    if (batchIdx === tagBatches.length - 1) {
      const details = `HTTP ${lastStatus} (${hardDelete ? 'hard-delete' : 'SWR invalidate'}) across ${tagBatches.length} batch(es) after ${totalAttempts} attempt(s).`;
      logger.log(
        `[Edge Cache Purge] ${hardDelete ? 'Hard-deleted' : 'Invalidated'} tags [${tags.join(', ')}] on "${target}" (${details}).`
      );
      appendPurgeStepSummary(
        stepSummaryPath,
        buildStepSummaryMarkdown({
          statusLabel: hardDelete ? 'Hard-Deleted' : 'Purged',
          tags,
          target,
          details,
        }),
        logger,
        fsImpl
      );
      return {
        purged: true,
        skipped: false,
        status: lastStatus,
        tags,
        target,
        hardDelete,
        url: purgeUrl,
        attempts: totalAttempts,
      };
    }
  }

  const failMessage = lastError ? lastError.message : 'Unknown Edge Cache purge failure';
  logger.error(`[Edge Cache Purge] Failed: ${failMessage}`);
  appendPurgeStepSummary(
    stepSummaryPath,
    buildStepSummaryMarkdown({
      statusLabel: 'Failed',
      tags,
      target,
      details: failMessage,
    }),
    logger,
    fsImpl
  );
  throw new Error(failMessage);
}

/* v8 ignore start */
if (require.main === module) {
  const cliOptions = parsePurgeCliArgs(process.argv.slice(2));
  purgeVercelEdgeCache(cliOptions)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`Fatal error in purge-vercel-cache: ${err.message}`);
      process.exit(1);
    });
}
/* v8 ignore stop */

module.exports = {
  VERCEL_EDGE_CACHE_PURGE_ENDPOINT,
  VERCEL_EDGE_CACHE_INVALIDATE_ENDPOINT,
  VERCEL_EDGE_CACHE_HARD_DELETE_ENDPOINT,
  MAX_TAGS_PER_PURGE_REQUEST,
  DEFAULT_CACHE_TAGS,
  DEFAULT_PURGE_TARGET,
  parsePurgeCliArgs,
  buildVercelCachePurgeUrl,
  appendPurgeStepSummary,
  purgeVercelEdgeCache,
};
