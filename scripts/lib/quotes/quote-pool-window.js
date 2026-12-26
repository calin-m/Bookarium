/**
 * @module scripts/lib/quotes/quote-pool-window
 * @scope Two-Tier Bounded Quote Pool scheduling, primary-key discovery, candidate blending, diff-file loading, and Option-A out-of-window pruning extracted from `scripts/sync-featured-quotes.js`: `DEFAULT_RECENT_BATCH_RATIO`, `PRUNE_CHUNK_SIZE`, `computeRandomDelayMs`, `computeScheduleWindowMs`, `evaluateScheduleGate`, `fetchQuotedBookIds`, `fetchAllQuotedBookIds`, `resolveBookMetadataByIds`, `blendTwoTierCandidates`, `computeOutOfWindowPrunePlan`, `pruneOutOfWindowBookQuotes`, `scanTwoTierPools`, `resolveManualRunTiers`, `loadQuoteDiffFile`, `fetchCandidateBooksFromSupabase`.
 * @invariant Leaf module with zero sibling imports and zero `child_process` or PG `fetch()`; keeps Rule 9 SQL primary-key/partial-index bounds verbatim, excludes `copyright === true` rows across all pool scans, and uses local defaults matching the Lock #1 literals retained in `scripts/sync-featured-quotes.js`.
 * @rationale Separates complex Supabase pool-window math and diff loading from quote prose extraction and CLI runner orchestration.
 * @adr ADR-074, ADR-080, ADR-083, ADR-084, ADR-085, ADR-087
 */

const fs = require('fs');
const { PRIORITY_HERO_BOOK_IDS, PRIORITY_HERO_BOOK_ID_SET } = require('../cli-common');

const DEFAULT_WINDOW_POPULAR_POOL_SIZE = 500;
const DEFAULT_WINDOW_RECENT_POOL_SIZE = 64;
const DEFAULT_RECENT_BATCH_RATIO = 0.2;
const DEFAULT_WINDOW_MAX_PRUNE_PER_RUN = 2000;
const PRUNE_CHUNK_SIZE = 25;

/**
 * Computes a randomized floating-point delay in milliseconds between [minSec, maxSec]
 * (default 8.0s to 16.0s) so mirror requests never exhibit fixed robotic intervals.
 */
function computeRandomDelayMs(minSec = 8, maxSec = 16, rng = Math.random) {
  const low = Math.max(0, Math.min(minSec, maxSec));
  const high = Math.max(low, Math.max(minSec, maxSec));
  const randomSeconds = low + rng() * (high - low);
  return Math.round(randomSeconds * 1000);
}

/**
 * Deterministically computes a randomized float schedule window in milliseconds
 * between [minHours, maxHours] (default 1.0h to 2.0h, with minutes & seconds)
 * seeded by the last batch's `updated_at` timestamp so stateless cron checks
 * agree on the exact target wakeup time without wasting GitHub runner minutes.
 */
function computeScheduleWindowMs(seedTimestampIso, minHours = 1, maxHours = 2) {
  const seedStr = String(seedTimestampIso || 'default-seed');
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unitFloat = (hash >>> 0) / 4294967295;
  const low = Math.max(1, Math.min(minHours, maxHours));
  const high = Math.max(low, Math.max(minHours, maxHours));
  const windowHours = low + unitFloat * (high - low);
  return Math.round(windowHours * 3600 * 1000);
}

/**
 * Evaluates whether the randomized 1.0h–2.0h cooldown window has elapsed when
 * invoked with the manual `--schedule-gate` flag (scheduled weekly Sunday runs chain
 * directly inside `catalog-sync.yml`, while standalone `quotes-sync.yml` dispatches manually).
 * Queries `books_pkey` via `.in('id', chunk).neq('quotes', '[]')` across the
 * candidate pool IDs (`idx_books_readable_download_count` + `books_pkey`) so PostgreSQL
 * never performs a 78,000-row table scan.
 */
async function evaluateScheduleGate(supabase, options, nowMs = Date.now()) {
  if (!options.scheduleGate || !supabase) {
    return { allowed: true, elapsedHours: null, requiredWindowHours: null };
  }

  const candidateIdSet = new Set(PRIORITY_HERO_BOOK_IDS);
  if (Array.isArray(options._scannedPoolIds)) {
    for (const id of options._scannedPoolIds) {
      if (Number.isInteger(id)) candidateIdSet.add(id);
    }
  } else {
    const idScanCols = [
      { col: 'download_count', limit: 200 },
      { col: 'id', limit: 64 },
    ];
    for (const scan of idScanCols) {
      const idSelect = supabase.from('books').select('id');
      if (idSelect && typeof idSelect.order === 'function') {
        const ordered = idSelect.order(scan.col, { ascending: false });
        if (ordered && typeof ordered.limit === 'function') {
          const { data: idRows } = await ordered.limit(scan.limit);
          if (Array.isArray(idRows)) {
            for (const r of idRows) {
              if (r && Number.isInteger(r.id)) candidateIdSet.add(r.id);
            }
          }
        }
      }
    }
  }

  const candidateIds = Array.from(candidateIdSet);
  const CHUNK_SIZE = 200;
  const rows = [];

  for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
    const chunk = candidateIds.slice(i, i + CHUNK_SIZE);
    const baseSelect = supabase.from('books').select('updated_at');
    let chunkData = null;

    if (baseSelect && typeof baseSelect.in === 'function') {
      const inQuery = baseSelect.in('id', chunk);
      const finalQuery =
        inQuery && typeof inQuery.neq === 'function'
          ? inQuery.neq('quotes', '[]')
          : inQuery;
      const res = await finalQuery;
      chunkData = res && res.data;
    } else if (baseSelect && typeof baseSelect.neq === 'function') {
      const neqQuery = baseSelect.neq('quotes', '[]');
      const ordered =
        neqQuery && typeof neqQuery.order === 'function'
          ? neqQuery.order('download_count', { ascending: false })
          : neqQuery;
      const finalQuery =
        ordered && typeof ordered.limit === 'function' ? ordered.limit(200) : ordered;
      const res = await finalQuery;
      chunkData = res && res.data;
      i = candidateIds.length;
    }

    if (Array.isArray(chunkData)) {
      rows.push(...chunkData);
    } else if (chunkData) {
      rows.push(chunkData);
    }
  }

  let latestUpdatedIso = null;
  let lastUpdatedMs = -Infinity;
  for (const row of rows) {
    if (row && row.updated_at) {
      const parsed = Date.parse(row.updated_at);
      if (Number.isFinite(parsed) && parsed > lastUpdatedMs) {
        lastUpdatedMs = parsed;
        latestUpdatedIso = row.updated_at;
      }
    }
  }

  if (!latestUpdatedIso || !Number.isFinite(lastUpdatedMs)) {
    return { allowed: true, elapsedHours: null, requiredWindowHours: null };
  }

  const requiredWindowMs = computeScheduleWindowMs(
    latestUpdatedIso,
    options.minIntervalHours,
    options.maxIntervalHours
  );
  const elapsedMs = Math.max(0, nowMs - lastUpdatedMs);

  return {
    allowed: elapsedMs >= requiredWindowMs,
    elapsedHours: Number((elapsedMs / 3600000).toFixed(2)),
    requiredWindowHours: Number((requiredWindowMs / 3600000).toFixed(2)),
  };
}

/**
 * Fetches book IDs in `public.books` that currently have populated quotes (`quotes <> '[]'::jsonb`).
 * Always scopes queries by Primary Key (`books_pkey`) in chunks of 200 IDs
 * (`.in('id', chunk).neq('quotes', '[]')`) across the candidate window IDs so PostgreSQL
 * performs <2ms B-Tree Primary Key lookups and never scans the 78,000-row table.
 */
async function fetchQuotedBookIds(supabase, scopedIds = null) {
  if (!supabase) return new Set();

  let targetIds = [];
  if (scopedIds instanceof Set || Array.isArray(scopedIds)) {
    targetIds = Array.from(scopedIds).filter((id) => Number.isInteger(id) && id > 0);
  }

  if (targetIds.length === 0) {
    const discovered = new Set(PRIORITY_HERO_BOOK_IDS);
    const scans = [
      { col: 'download_count', limit: 1000 },
      { col: 'id', limit: 320 },
    ];
    for (const scan of scans) {
      const scanSelect = supabase.from('books').select('id');
      if (scanSelect && typeof scanSelect.order === 'function') {
        const ordered = scanSelect.order(scan.col, { ascending: false });
        if (ordered && typeof ordered.limit === 'function') {
          const { data: rows } = await ordered.limit(scan.limit);
          if (Array.isArray(rows)) {
            for (const r of rows) {
              if (r && Number.isInteger(r.id)) discovered.add(r.id);
            }
          }
        }
      }
    }
    targetIds = Array.from(discovered);
  }

  const quotedIdSet = new Set();
  const CHUNK_SIZE = 200;

  for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
    const chunk = targetIds.slice(i, i + CHUNK_SIZE);
    const selectBuilder = supabase.from('books').select('id');

    if (selectBuilder && typeof selectBuilder.in === 'function') {
      const inQuery = selectBuilder.in('id', chunk);
      const hasChainedNeq = inQuery && typeof inQuery.neq === 'function';
      const finalQuery = hasChainedNeq ? inQuery.neq('quotes', '[]') : inQuery;
      const { data, error } = await finalQuery;
      if (error) throw new Error(error.message);
      if (Array.isArray(data)) {
        for (const r of data) {
          if (!r || !Number.isInteger(r.id)) continue;
          if (!hasChainedNeq && Array.isArray(r.quotes) && r.quotes.length === 0) continue;
          quotedIdSet.add(r.id);
        }
      }
    } else if (selectBuilder && typeof selectBuilder.neq === 'function') {
      let query = selectBuilder.neq('quotes', '[]');
      if (query && typeof query.order === 'function') {
        const ordered = query.order('download_count', { ascending: false });
        query = ordered && typeof ordered.limit === 'function' ? ordered.limit(2000) : ordered;
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      if (Array.isArray(data)) {
        for (const r of data) {
          if (r && Number.isInteger(r.id)) quotedIdSet.add(r.id);
        }
      }
      break;
    }
  }

  return quotedIdSet;
}

/**
 * Fetches all currently quoted book IDs and their `download_count` across the database
 * via partial index `idx_books_with_quotes_popular` (`WHERE quotes <> '[]'::jsonb`)
 * in paginated ranges, so cold starts and standalone `quotes-sync.yml` runs always
 * discover 100% of out-of-window surplus without scanning unquoted 78k rows.
 *
 * Returns `null` when the provided Supabase builder does not expose top-level `.select().neq()`,
 * allowing minimal unit-test mocks to fall back cleanly to `fetchQuotedBookIds()`.
 */
async function fetchAllQuotedBookIds(supabase) {
  if (!supabase || typeof supabase.from !== 'function') return null;

  const probeBuilder = supabase.from('books').select('id, download_count');
  if (!probeBuilder || typeof probeBuilder.neq !== 'function') {
    return null;
  }

  const PAGE_SIZE = 1000;
  const MAX_PAGES = 20;
  const ids = new Set();
  const downloadCounts = new Map();

  for (let page = 0; page < MAX_PAGES; page++) {
    const selectBuilder =
      page === 0 ? probeBuilder : supabase.from('books').select('id, download_count');
    const neqQuery = selectBuilder.neq('quotes', '[]');
    const hasRange = neqQuery && typeof neqQuery.range === 'function';
    const finalQuery = hasRange
      ? neqQuery.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
      : neqQuery;

    const { data, error } = await finalQuery;
    if (error) throw new Error(error.message);
    if (!Array.isArray(data) || data.length === 0) break;

    for (const row of data) {
      if (!row || !Number.isInteger(row.id)) continue;
      ids.add(row.id);
      if (typeof row.download_count === 'number' && Number.isFinite(row.download_count)) {
        downloadCounts.set(row.id, row.download_count);
      } else if (!downloadCounts.has(row.id)) {
        downloadCounts.set(row.id, 0);
      }
    }

    if (!hasRange || data.length < PAGE_SIZE) break;
  }

  return { ids, downloadCounts };
}

/**
 * Resolves missing `{ title, download_count }` metadata for out-of-window book IDs
 * in 200-ID Primary-Key `.in('id', chunk)` batches so run reports show real titles
 * and Option A ranks surplus accurately by `download_count`.
 */
async function resolveBookMetadataByIds(supabase, ids) {
  const metadataById = new Map();
  if (!supabase || typeof supabase.from !== 'function' || !Array.isArray(ids) || ids.length === 0) {
    return metadataById;
  }

  const probeSelect = supabase.from('books').select('id, title, download_count');
  if (!probeSelect || typeof probeSelect.in !== 'function') {
    return metadataById;
  }

  const CHUNK_SIZE = 200;
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const selectBuilder =
      i === 0 ? probeSelect : supabase.from('books').select('id, title, download_count');
    if (!selectBuilder || typeof selectBuilder.in !== 'function') break;
    const { data, error } = await selectBuilder.in('id', chunk);
    if (error) throw new Error(error.message);
    if (Array.isArray(data)) {
      for (const row of data) {
        if (!row || !Number.isInteger(row.id)) continue;
        metadataById.set(row.id, {
          title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : null,
          downloadCount:
            typeof row.download_count === 'number' && Number.isFinite(row.download_count)
              ? row.download_count
              : null,
        });
      }
    }
  }

  return metadataById;
}

/**
 * Blends candidate books from Tier 1 (Top Popular by `download_count DESC`) and
 * Tier 2 (Rolling Most Recent by `id DESC`) using an 80/20 split (e.g., 40 Popular + 10 Recent
 * for a 50-book batch), automatically backfilling from the other tier when one tier has
 * fewer unpopulated books remaining.
 */
function blendTwoTierCandidates(popularRows = [], recentRows = [], options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 50;
  const force = Boolean(options.force);
  const quotedIds = options.quotedIds instanceof Set ? options.quotedIds : null;

  const popularPoolIds = new Set();
  const recentPoolIds = new Set();
  const allowedPoolIds = new Set();
  for (const row of popularRows) {
    if (row && Number.isInteger(row.id)) {
      popularPoolIds.add(row.id);
      allowedPoolIds.add(row.id);
    }
  }
  for (const row of recentRows) {
    if (row && Number.isInteger(row.id)) {
      recentPoolIds.add(row.id);
      allowedPoolIds.add(row.id);
    }
  }

  const needsQuotes = (row) => {
    if (!row || !Number.isInteger(row.id)) return false;
    if (force) return true;
    if (Array.isArray(row.quotes) && row.quotes.length > 0) return false;
    if (quotedIds && quotedIds.has(row.id)) return false;
    return true;
  };

  const promotedIds =
    options.promotedIds instanceof Set
      ? options.promotedIds
      : options._promotedIds instanceof Set
        ? options._promotedIds
        : null;

  const unpopulatedPopular = popularRows
    .filter(needsQuotes)
    .sort((a, b) => {
      const aHero = PRIORITY_HERO_BOOK_ID_SET.has(a.id) ? 1 : 0;
      const bHero = PRIORITY_HERO_BOOK_ID_SET.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      if (promotedIds && promotedIds.size > 0) {
        const aProm = promotedIds.has(a.id) ? 1 : 0;
        const bProm = promotedIds.has(b.id) ? 1 : 0;
        if (aProm !== bProm) return bProm - aProm;
      }
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    });
  const popularQueueIds = new Set(unpopulatedPopular.map((r) => r.id));
  const unpopulatedRecent = recentRows
    .filter((r) => needsQuotes(r) && !popularQueueIds.has(r.id))
    .sort((a, b) => {
      if (promotedIds && promotedIds.size > 0) {
        const aProm = promotedIds.has(a.id) ? 1 : 0;
        const bProm = promotedIds.has(b.id) ? 1 : 0;
        if (aProm !== bProm) return bProm - aProm;
      }
      return 0;
    });

  const recentTarget =
    limit <= 1 || unpopulatedRecent.length === 0
      ? 0
      : Math.min(limit, Math.max(1, Math.round(limit * DEFAULT_RECENT_BATCH_RATIO)));
  const popularTarget = Math.max(0, limit - recentTarget);

  const selectedPopular = unpopulatedPopular.slice(0, popularTarget);
  const selectedRecent = unpopulatedRecent.slice(0, recentTarget);

  if (selectedPopular.length < popularTarget && unpopulatedRecent.length > selectedRecent.length) {
    const deficit = popularTarget - selectedPopular.length;
    selectedRecent.push(
      ...unpopulatedRecent.slice(selectedRecent.length, selectedRecent.length + deficit)
    );
  } else if (
    selectedRecent.length < recentTarget &&
    unpopulatedPopular.length > selectedPopular.length
  ) {
    const deficit = recentTarget - selectedRecent.length;
    selectedPopular.push(
      ...unpopulatedPopular.slice(selectedPopular.length, selectedPopular.length + deficit)
    );
  }

  const candidates = [...selectedPopular, ...selectedRecent].slice(0, limit);
  // Tier provenance per selected book (backfilled books keep the tier of the pool they came from)
  const candidateTiers = new Map();
  for (const cand of candidates) {
    candidateTiers.set(cand.id, popularQueueIds.has(cand.id) ? 'top' : 'recent');
  }

  return {
    candidates,
    popularPoolIds,
    recentPoolIds,
    allowedPoolIds,
    candidateTiers,
  };
}

/**
 * Pure Option-A Dual-Window Out-of-Window Prune Planner (`Top 500 Popular` + `Rolling 64 Most Recent`):
 * - Tier 1 (`Popular 500`): Computes `popularDeficit = max(0, popularPoolIds.size - quotedPopularInPoolCount)`
 *   after new upserts complete. When `Top 500` is still backfilling (`popularDeficit > 0`), retains the
 *   `popularDeficit` most-popular demoted books (`download_count DESC, id DESC`) as a symmetric 1-for-1 cushion
 *   so live quotes stay full (~564), queuing the least-popular surplus (`download_count ASC, id ASC`) first.
 *   Once `Top 500` hits 100%, `popularDeficit = 0` and 100% of demoted Popular books are pruned.
 * - Tier 2 (`Recent 64`): Keeps the newest `recentCap` (`64`) quoted Recent books (`id DESC`) and
 *   queues older cycled-out Recent books (`slice(recentCap)`) for pruning.
 */
function computeOutOfWindowPrunePlan({
  currentQuotedIds = new Set(),
  popularPoolIds = new Set(),
  recentPoolIds = null,
  minRecentHorizonId = null,
  demotedIds = null,
  recentCap = DEFAULT_WINDOW_RECENT_POOL_SIZE,
  downloadCounts = null,
  maxPrunePerRun = DEFAULT_WINDOW_MAX_PRUNE_PER_RUN,
} = {}) {
  const quotedSet = currentQuotedIds instanceof Set ? currentQuotedIds : new Set();
  const topSet = popularPoolIds instanceof Set ? popularPoolIds : new Set();
  const recSet = recentPoolIds instanceof Set ? recentPoolIds : null;
  const demotedSet =
    demotedIds instanceof Set ? demotedIds : Array.isArray(demotedIds) ? new Set(demotedIds) : null;
  const dlMap = downloadCounts instanceof Map ? downloadCounts : null;

  let quotedPopularInPoolCount = 0;
  for (const id of topSet) {
    if (quotedSet.has(id)) quotedPopularInPoolCount++;
  }
  const popularDeficit = Math.max(0, topSet.size - quotedPopularInPoolCount);

  const demotedPopularCandidates = [];
  const quotedRecentIds = [];

  for (const id of quotedSet) {
    if (!Number.isInteger(id) || topSet.has(id)) continue;
    if (demotedSet && demotedSet.has(id) && !(recSet && recSet.has(id))) {
      demotedPopularCandidates.push(id);
      continue;
    }
    const isRecentCandidate =
      (recSet && recSet.has(id)) || minRecentHorizonId === null || id >= minRecentHorizonId;

    if (isRecentCandidate) {
      quotedRecentIds.push(id);
    } else {
      demotedPopularCandidates.push(id);
    }
  }

  quotedRecentIds.sort((a, b) => b - a);
  const staleRecentIds = quotedRecentIds.slice(Math.max(0, recentCap));

  const getDownloads = (id) => {
    if (!dlMap) return 0;
    const val = dlMap.get(id);
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  };

  // Sort demoted candidates descending by popularity so top `popularDeficit` are retained cleanly
  demotedPopularCandidates.sort((a, b) => getDownloads(b) - getDownloads(a) || b - a);
  const deferredCount = Math.min(popularDeficit, demotedPopularCandidates.length);
  const deferredPopularIds = demotedPopularCandidates.slice(0, deferredCount);

  // Prune remaining surplus least-popular first (`download_count ASC, id ASC`)
  const stalePopularIds = demotedPopularCandidates.slice(deferredCount).reverse();

  const allEligibleEntries = [
    ...stalePopularIds.map((id) => ({
      id,
      cause: 'demoted-popular',
      downloadCount: getDownloads(id),
    })),
    ...staleRecentIds.map((id) => ({
      id,
      cause: 'cycled-recent',
      downloadCount: getDownloads(id),
    })),
  ];

  const cap =
    typeof maxPrunePerRun === 'number' && maxPrunePerRun > 0
      ? maxPrunePerRun
      : DEFAULT_WINDOW_MAX_PRUNE_PER_RUN;
  const selectedEntries = allEligibleEntries.slice(0, cap);

  return {
    staleIds: selectedEntries.map((e) => e.id),
    selectedEntries,
    stalePopularIds,
    staleRecentIds,
    deferredPopularIds,
    eligibleCount: allEligibleEntries.length,
    remainingBacklogCount: Math.max(0, allEligibleEntries.length - selectedEntries.length),
    deferredCount,
    popularDeficit,
    quotedPopularInPoolCount,
  };
}

/**
 * Post-batch Dual-Window (`Top 500 Popular` + `Rolling 64 Most Recent`) Option-A auto-pruning.
 * Executes `UPDATE` statements in chunks of 25 IDs (with a brief 50ms yield past chunk #20)
 * and resolves book titles so pruned entries appear in Console, `Tier Progress`, and `Books Processed`.
 */
async function pruneOutOfWindowBookQuotes(
  supabase,
  popularPoolIds,
  options = {},
  logger = console
) {
  const emptyResult = {
    prunedCount: 0,
    prunedIds: [],
    prunedBooks: [],
    eligibleCount: 0,
    remainingBacklogCount: 0,
    deferredCount: 0,
    popularDeficit: 0,
  };

  if (
    !supabase ||
    !(popularPoolIds instanceof Set) ||
    popularPoolIds.size === 0 ||
    (options.ids && options.ids.length > 0)
  ) {
    return emptyResult;
  }

  const downloadCounts = new Map(
    options._quotedDownloadCounts instanceof Map ? options._quotedDownloadCounts : []
  );

  let currentQuotedIds;
  if (options._quotedIds instanceof Set) {
    currentQuotedIds = new Set(options._quotedIds);
  } else if (options._allQuotedIds instanceof Set) {
    currentQuotedIds = new Set(options._allQuotedIds);
  } else {
    const fullScan = await fetchAllQuotedBookIds(supabase);
    if (fullScan) {
      currentQuotedIds = new Set(fullScan.ids);
      for (const [id, dl] of fullScan.downloadCounts.entries()) {
        if (!downloadCounts.has(id)) downloadCounts.set(id, dl);
      }
    } else {
      currentQuotedIds = await fetchQuotedBookIds(supabase, options._scannedPoolIds);
    }
  }

  if (options.newlyQuotedIds instanceof Set) {
    for (const id of options.newlyQuotedIds) {
      if (Number.isInteger(id)) currentQuotedIds.add(id);
    }
  }

  if (currentQuotedIds.size === 0) {
    return emptyResult;
  }

  const recentCap =
    typeof options.recentPool === 'number' && options.recentPool >= 0
      ? options.recentPool
      : DEFAULT_WINDOW_RECENT_POOL_SIZE;

  const recentPoolIds =
    options.recentPoolIds instanceof Set
      ? options.recentPoolIds
      : options._recentPoolIds instanceof Set
        ? options._recentPoolIds
        : null;
  const minRecentHorizonId =
    typeof options.minRecentHorizonId === 'number'
      ? options.minRecentHorizonId
      : typeof options._minRecentHorizonId === 'number'
        ? options._minRecentHorizonId
        : null;

  const demotedIds =
    options.demotedIds instanceof Set
      ? options.demotedIds
      : options._demotedIds instanceof Set
        ? options._demotedIds
        : Array.isArray(options.demotedIds)
          ? new Set(options.demotedIds)
          : null;

  const maxPrunePerRun =
    typeof options.maxPrunePerRun === 'number' && options.maxPrunePerRun > 0
      ? options.maxPrunePerRun
      : DEFAULT_WINDOW_MAX_PRUNE_PER_RUN;

  // Hydrate missing download_count / title metadata for out-of-window candidates so Option A
  // preserves the most-popular cushion accurately even when mocks lack top-level `.select().neq()`.
  const outOfWindowIds = [];
  for (const id of currentQuotedIds) {
    if (Number.isInteger(id) && !popularPoolIds.has(id) && !downloadCounts.has(id)) {
      outOfWindowIds.push(id);
    }
  }

  const knownMetaById = new Map(
    options._knownBooksById instanceof Map ? options._knownBooksById : []
  );

  if (outOfWindowIds.length > 0 && options._quotedIds === undefined) {
    const resolvedMeta = await resolveBookMetadataByIds(supabase, outOfWindowIds);
    for (const [id, meta] of resolvedMeta.entries()) {
      if (meta.downloadCount !== null) {
        downloadCounts.set(id, meta.downloadCount);
      }
      if (meta.title) {
        knownMetaById.set(id, meta.title);
      }
    }
  }

  const plan = computeOutOfWindowPrunePlan({
    currentQuotedIds,
    popularPoolIds,
    recentPoolIds,
    minRecentHorizonId,
    demotedIds,
    recentCap,
    downloadCounts,
    maxPrunePerRun,
  });

  if (plan.staleIds.length === 0) {
    if (plan.deferredCount > 0) {
      logger.log(
        `[Prune] Deferred ${plan.deferredCount} most-popular demoted book(s) as symmetric 1-for-1 cushion while Top ${options.popularPool || DEFAULT_WINDOW_POPULAR_POOL_SIZE} backfills (${plan.popularDeficit} slot(s) remaining).`
      );
    }
    return {
      prunedCount: 0,
      prunedIds: [],
      prunedBooks: [],
      eligibleCount: plan.eligibleCount,
      remainingBacklogCount: plan.remainingBacklogCount,
      deferredCount: plan.deferredCount,
      popularDeficit: plan.popularDeficit,
    };
  }

  // Ensure titles are resolved for selected pruned entries
  const missingTitleIds = plan.staleIds.filter((id) => !knownMetaById.has(id));
  if (missingTitleIds.length > 0) {
    const titleMeta = await resolveBookMetadataByIds(supabase, missingTitleIds);
    for (const [id, meta] of titleMeta.entries()) {
      if (meta.title) knownMetaById.set(id, meta.title);
    }
  }

  logger.log(
    `[Prune] Resetting quotes on ${plan.staleIds.length} out-of-window book(s) (${plan.stalePopularIds.length} demoted Popular + ${plan.staleRecentIds.length} cycled-out Recent beyond newest ${recentCap}; Top ${
      options.popularPool || DEFAULT_WINDOW_POPULAR_POOL_SIZE
    } Popular protected${
      plan.deferredCount > 0
        ? `; ${plan.deferredCount} most-popular demoted retained as backfill cushion`
        : ''
    }).`
  );

  if (!options.dryRun) {
    const sleepFn =
      typeof options.sleepFn === 'function'
        ? options.sleepFn
        : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const nowIso = new Date().toISOString();
    for (let i = 0; i < plan.staleIds.length; i += PRUNE_CHUNK_SIZE) {
      if (i >= 20 * PRUNE_CHUNK_SIZE) {
        await sleepFn(50);
      }
      const chunk = plan.staleIds.slice(i, i + PRUNE_CHUNK_SIZE);
      const { error: updateErr } = await supabase
        .from('books')
        .update({
          quotes: [],
          updated_at: nowIso,
        })
        .in('id', chunk);
      if (updateErr) throw new Error(updateErr.message);
    }
  }

  const prunedBooks = plan.selectedEntries.map((entry, idx) => {
    const title = knownMetaById.get(entry.id) || `Gutenberg Volume #${entry.id}`;
    const causeLabel = entry.cause === 'demoted-popular' ? 'Demoted Popular' : 'Cycled Recent';
    logger.log(
      `[Prune ${idx + 1}/${plan.selectedEntries.length} · ${causeLabel}] #${entry.id} "${title}": quotes cleared${options.dryRun ? ' (dry run)' : ''}.`
    );
    return {
      id: entry.id,
      title,
      cause: entry.cause,
      downloadCount: entry.downloadCount,
    };
  });

  return {
    prunedCount: plan.staleIds.length,
    prunedIds: plan.staleIds,
    prunedBooks,
    eligibleCount: plan.eligibleCount,
    remainingBacklogCount: plan.remainingBacklogCount,
    deferredCount: plan.deferredCount,
    popularDeficit: plan.popularDeficit,
  };
}

/**
 * Read-only Two-Tier pool scan shared by automatic batches and manual `--ids` tier labelling:
 * Tier 1 (`Top 500 Popular` via `idx_books_readable_download_count` + Priority Hero IDs) and
 * Tier 2 (`Rolling 64 Most Recent` via `books_pkey (id DESC)`). Never writes to the database.
 */
async function scanTwoTierPools(supabase, options) {
  const popularPoolLimit = options.popularPool || DEFAULT_WINDOW_POPULAR_POOL_SIZE;
  const recentPoolLimit =
    typeof options.recentPool === 'number' ? options.recentPool : DEFAULT_WINDOW_RECENT_POOL_SIZE;

  const isEligibleCatalogBook = (row) =>
    row &&
    Number.isInteger(row.id) &&
    row.copyright !== true &&
    (!row.media_type || row.media_type === 'Text') &&
    (!row.content_format || row.content_format === 'txt');

  const isEligibleEnglishBook = (row) =>
    isEligibleCatalogBook(row) &&
    (!Array.isArray(row.languages) ||
      row.languages.length === 0 ||
      row.languages.includes('en'));

  const popularScanLimit = Math.max(popularPoolLimit * 2, 1000);
  let popularQuery = supabase
    .from('books')
    .select('id, title, authors, translators, subjects, languages, copyright, download_count, content_format');
  if (popularQuery && typeof popularQuery.eq === 'function') {
    popularQuery = popularQuery.eq('copyright', false);
  }
  if (popularQuery && typeof popularQuery.neq === 'function') {
    popularQuery = popularQuery.neq('content_format', 'none');
  }
  const { data: popularRaw, error: popularErr } = await popularQuery
    .order('download_count', { ascending: false })
    .limit(popularScanLimit);

  if (popularErr) throw new Error(popularErr.message);

  let heroRaw = [];
  const heroSelectQuery = supabase
    .from('books')
    .select('id, title, authors, translators, subjects, languages, copyright, download_count, content_format');
  if (heroSelectQuery && typeof heroSelectQuery.in === 'function') {
    const { data: heroRows, error: heroErr } = await heroSelectQuery.in(
      'id',
      PRIORITY_HERO_BOOK_IDS
    );
    if (heroErr) throw new Error(heroErr.message);
    if (Array.isArray(heroRows)) {
      heroRaw = heroRows.filter((r) => r && PRIORITY_HERO_BOOK_ID_SET.has(r.id));
    }
  }

  const allScannedIds = new Set(PRIORITY_HERO_BOOK_IDS);
  for (const row of [...heroRaw, ...(popularRaw || [])]) {
    if (row && Number.isInteger(row.id)) {
      allScannedIds.add(row.id);
    }
  }

  const combinedPopularMap = new Map();
  for (const row of [...heroRaw, ...(popularRaw || [])]) {
    if (isEligibleEnglishBook(row) && !combinedPopularMap.has(row.id)) {
      combinedPopularMap.set(row.id, row);
    }
  }

  const popularData = Array.from(combinedPopularMap.values())
    .sort((a, b) => {
      const aHero = PRIORITY_HERO_BOOK_ID_SET.has(a.id) ? 1 : 0;
      const bHero = PRIORITY_HERO_BOOK_ID_SET.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    })
    .slice(0, popularPoolLimit);

  let recentData = [];
  let minRecentHorizonId = null;
  if (recentPoolLimit > 0) {
    const recentScanLimit = Math.max(recentPoolLimit * 5, 320);
    const { data: recRows, error: recErr } = await supabase
      .from('books')
      .select('id, title, authors, translators, subjects, languages, copyright, download_count, content_format')
      .order('id', { ascending: false })
      .limit(recentScanLimit);
    if (recErr) throw new Error(recErr.message);
    const validRecentScanIds = (recRows || [])
      .map((r) => r && r.id)
      .filter((id) => Number.isInteger(id));
    for (const id of validRecentScanIds) {
      allScannedIds.add(id);
    }
    if (validRecentScanIds.length > 0) {
      const maxRecentId = Math.max(...validRecentScanIds);
      minRecentHorizonId = Math.max(
        1,
        Math.min(Math.min(...validRecentScanIds), maxRecentId - 5000)
      );
    }
    recentData = (recRows || []).filter(isEligibleCatalogBook).slice(0, recentPoolLimit);
  }

  return { popularData, recentData, allScannedIds, minRecentHorizonId };
}

/**
 * Best-effort tier labelling for manual `--ids` runs: reuses the read-only Two-Tier pool scan so each
 * requested book can be reported as `top`, `recent`, or `outside`, and so the Tier Progress table can be
 * printed. Only sets reporting metadata (`_manualRun` blocks pruning); never changes which IDs are processed.
 */
async function resolveManualRunTiers(supabase, options, requestedIds) {
  options._manualRun = true;
  try {
    const { popularData, recentData, allScannedIds } = await scanTwoTierPools(supabase, options);
    const popularPoolIds = new Set(popularData.map((r) => r.id));
    const recentPoolIds = new Set(recentData.map((r) => r.id));
    const quotedIds = await fetchQuotedBookIds(supabase, allScannedIds);

    const candidateTiers = new Map();
    for (const id of requestedIds) {
      if (popularPoolIds.has(id)) candidateTiers.set(id, 'top');
      else if (recentPoolIds.has(id)) candidateTiers.set(id, 'recent');
      else candidateTiers.set(id, 'outside');
    }

    options._popularPoolIds = popularPoolIds;
    options._recentPoolIds = recentPoolIds;
    options._quotedIds = quotedIds;
    options._candidateTiers = candidateTiers;
  } catch (err) {
    options._tierResolutionError = err && err.message ? err.message : String(err);
  }
}

/**
 * Queries `public.books` for the next batch of candidate volumes to populate with quotes
 * using a Zero-Timeout Index-Aligned ID-First query sequence (<15ms total):
 * 1. Fetches `quotedIds` via `idx_books_with_quotes_popular` (`<2ms`).
 * 2. Scans Tier 1 (`Top 500 Popular`) via `idx_books_readable_download_count` without `content`/`quotes`/GIN filters (`<5ms`).
 * 3. Scans Tier 2 (`Rolling 64 Most Recent`) via Primary Key `books_pkey (id DESC)` without `content`/`quotes`/GIN filters (`<2ms`).
 * 4. Hydrates `quotes` and `content` ONLY for the `<= 50` selected batch IDs via `.in('id', selectedIds)` (`<3ms`).
 */
function loadQuoteDiffFile(diffFilePath, fsImpl = fs) {
  if (!diffFilePath || !fsImpl.existsSync(diffFilePath)) {
    return null;
  }
  try {
    const raw = fsImpl.readFileSync(diffFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      popularData: Array.isArray(parsed.popularData) ? parsed.popularData : null,
      recentData: Array.isArray(parsed.recentData) ? parsed.recentData : null,
      candidatePoolIds: Array.isArray(parsed.candidatePoolIds)
        ? parsed.candidatePoolIds.filter((id) => Number.isInteger(id) && id > 0)
        : [],
      promotedIds: Array.isArray(parsed.promotedIds)
        ? parsed.promotedIds.filter((id) => Number.isInteger(id) && id > 0)
        : [],
      demotedIds: Array.isArray(parsed.demotedIds)
        ? parsed.demotedIds.filter((id) => Number.isInteger(id) && id > 0)
        : [],
      minRecentHorizonId:
        typeof parsed.minRecentHorizonId === 'number' ? parsed.minRecentHorizonId : null,
    };
  } catch {
    return null;
  }
}

async function fetchCandidateBooksFromSupabase(supabase, options) {
  if (!supabase) {
    if (options.ids && options.ids.length > 0) {
      return options.ids.slice(0, options.limit).map((id) => ({
        id,
        title: `Gutenberg Volume #${id}`,
        authors: [],
        quotes: [],
        content: null,
      }));
    }
    return [];
  }

  if (options.ids && options.ids.length > 0) {
    const requestedIds = options.ids.slice(0, options.limit);
    const { data, error } = await supabase
      .from('books')
      .select('id, title, authors, translators, subjects, languages, copyright, quotes, download_count, content_format')
      .in('id', requestedIds);
    if (error) throw new Error(error.message);
    const byId = new Map((data || []).map((row) => [row.id, row]));
    options._missingIds = requestedIds.filter((id) => !byId.has(id));
    options._skippedCopyrightRows = requestedIds
      .filter((id) => {
        const row = byId.get(id);
        return Boolean(row && row.copyright === true);
      })
      .map((id) => byId.get(id));
    options._skippedCopyrightIds = options._skippedCopyrightRows.map((row) => row.id);
    await resolveManualRunTiers(supabase, options, requestedIds);
    return requestedIds
      .filter((id) => {
        const row = byId.get(id);
        return Boolean(
          row &&
          row.copyright !== true &&
          (!row.content_format || row.content_format === 'txt')
        );
      })
      .map((id) => byId.get(id));
  }

  let popularData = null;
  let recentData = null;
  let allScannedIds = null;
  let minRecentHorizonId = null;

  const diffData = options.diffFile
    ? loadQuoteDiffFile(options.diffFile, options._fsImpl || fs)
    : null;

  if (diffData) {
    if (diffData.promotedIds.length > 0) {
      options._promotedIds = new Set(diffData.promotedIds);
    }
    if (diffData.demotedIds.length > 0) {
      options._demotedIds = new Set(diffData.demotedIds);
    }
  }

  if (
    diffData &&
    Array.isArray(diffData.popularData) &&
    diffData.popularData.length > 0 &&
    Array.isArray(diffData.recentData)
  ) {
    const popularPoolLimit = options.popularPool || DEFAULT_WINDOW_POPULAR_POOL_SIZE;
    const recentPoolLimit =
      typeof options.recentPool === 'number' ? options.recentPool : DEFAULT_WINDOW_RECENT_POOL_SIZE;
    popularData = diffData.popularData.slice(0, popularPoolLimit);
    recentData = diffData.recentData.slice(0, recentPoolLimit);
    minRecentHorizonId = diffData.minRecentHorizonId;
    allScannedIds = new Set([
      ...PRIORITY_HERO_BOOK_IDS,
      ...diffData.candidatePoolIds,
      ...diffData.demotedIds,
      ...popularData.map((r) => r.id),
      ...recentData.map((r) => r.id),
    ]);
  } else {
    const scanned = await scanTwoTierPools(supabase, options);
    popularData = scanned.popularData;
    recentData = scanned.recentData;
    allScannedIds = scanned.allScannedIds;
    minRecentHorizonId = scanned.minRecentHorizonId;
    if (diffData && diffData.demotedIds.length > 0) {
      for (const demotedId of diffData.demotedIds) {
        allScannedIds.add(demotedId);
      }
    }
  }

  const knownBooksById = new Map();
  for (const row of [...(popularData || []), ...(recentData || [])]) {
    if (row && Number.isInteger(row.id) && typeof row.title === 'string' && row.title.trim()) {
      knownBooksById.set(row.id, row.title.trim());
    }
  }

  let quotedIds;
  const fullQuoted = await fetchAllQuotedBookIds(supabase);
  if (fullQuoted) {
    options._allQuotedIds = fullQuoted.ids;
    options._quotedDownloadCounts = fullQuoted.downloadCounts;
    quotedIds = new Set(fullQuoted.ids);
  } else {
    quotedIds = await fetchQuotedBookIds(supabase, allScannedIds);
  }

  const { candidates, popularPoolIds, recentPoolIds, allowedPoolIds, candidateTiers } =
    blendTwoTierCandidates(popularData, recentData, { ...options, quotedIds });
  options._popularPoolIds = popularPoolIds;
  options._recentPoolIds = recentPoolIds;
  options._minRecentHorizonId = minRecentHorizonId;
  options._allowedPoolIds = allowedPoolIds;
  options._quotedIds = quotedIds;
  options._candidateTiers = candidateTiers;
  options._scannedPoolIds = Array.from(allScannedIds);
  options._knownBooksById = knownBooksById;

  if (candidates.length > 0) {
    const candidateIds = candidates.map((c) => c.id);
    const detailQuery = supabase.from('books').select('id, quotes');
    if (detailQuery && typeof detailQuery.in === 'function') {
      const { data: details, error: detailErr } = await detailQuery.in('id', candidateIds);
      if (detailErr) throw new Error(detailErr.message);
      if (Array.isArray(details) && details.length > 0) {
        const detailMap = new Map(details.map((d) => [d.id, d]));
        for (const cand of candidates) {
          const d = detailMap.get(cand.id);
          if (d && d.quotes !== undefined) {
            cand.quotes = d.quotes;
          }
        }
      }
    }
  }

  return candidates;
}

module.exports = {
  DEFAULT_RECENT_BATCH_RATIO,
  PRUNE_CHUNK_SIZE,
  computeRandomDelayMs,
  computeScheduleWindowMs,
  evaluateScheduleGate,
  fetchQuotedBookIds,
  fetchAllQuotedBookIds,
  resolveBookMetadataByIds,
  blendTwoTierCandidates,
  computeOutOfWindowPrunePlan,
  pruneOutOfWindowBookQuotes,
  scanTwoTierPools,
  resolveManualRunTiers,
  loadQuoteDiffFile,
  fetchCandidateBooksFromSupabase,
};
