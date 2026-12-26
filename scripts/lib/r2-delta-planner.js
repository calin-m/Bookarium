/**
 * @module scripts/lib/r2-delta-planner
 * @scope Catalog snapshot/Supabase loading, delta queue planning, and PG rich-fallback eligibility helpers extracted from `scripts/sync-r2-assets.js`: `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, `readCatalogSnapshotFile`, `fetchCatalogFromSupabase`, `buildR2DeltaPlan`, `hasEligiblePgRichFallback`.
 * @invariant Leaf module with zero sibling imports and zero `exec`/`execSync`; enforces `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES` (`128 MiB`), `copyright !== true` filtering, fail-closed unverified manual `--ids`, `PRIORITY_HERO_BOOK_ID_SET` + `download_count DESC` prioritization, and the 50,000-row withdrawn safety floor.
 * @rationale Keeps Lock #1 scalar literal declarations physically in `scripts/sync-r2-assets.js` while isolating pure delta-planning logic for deterministic testing.
 * @adr ADR-080, ADR-083, ADR-084, ADR-085, ADR-089
 */

const crypto = require('crypto');
const fs = require('fs');
const zlib = require('zlib');
const { PRIORITY_HERO_BOOK_ID_SET } = require('./cli-common');
const { sha256Hex } = require('./r2-sigv4');

const MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES = 128 * 1024 * 1024;
const DEFAULT_PLANNER_MAX_PRUNE_PER_RUN = 500;
const DEFAULT_PLANNER_MIN_ACTIVE_CATALOG = 50_000;

function readCatalogSnapshotFile(cacheFilePath, fsImpl = fs, logger = console, options = {}) {
  if (!cacheFilePath || !fsImpl.existsSync(cacheFilePath)) {
    return null;
  }

  const rawBuf = fsImpl.readFileSync(cacheFilePath);
  const shaPath = `${cacheFilePath}.sha256`;
  if (fsImpl.existsSync(shaPath)) {
    const shaMatch = fsImpl.readFileSync(shaPath, 'utf8').match(/^\s*([a-f0-9]{64})(?:\s|$)/i);
    const expectedHex = shaMatch ? shaMatch[1].toLowerCase() : null;
    const actualHex = sha256Hex(rawBuf);
    if (
      !expectedHex ||
      !crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(actualHex, 'hex'))
    ) {
      if (logger) {
        logger.warn(
          `  ⚠ Security Warning: Snapshot cache SHA-256 verification failed for ${cacheFilePath}; falling back to Supabase catalog.`
        );
      }
      return null;
    }
  } else if (options.requireChecksum) {
    if (logger) {
      logger.warn(
        `  ⚠ Security Warning: Missing mandatory .sha256 sidecar (${shaPath}); refusing unverified snapshot cache.`
      );
    }
    return null;
  }

  const jsonStr = cacheFilePath.endsWith('.gz')
    ? zlib
        .gunzipSync(rawBuf, { maxOutputLength: MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES })
        .toString('utf8')
    : rawBuf.toString('utf8');
  const parsed = JSON.parse(jsonStr);
  const rawBooks = Array.isArray(parsed)
    ? parsed
    : parsed && Array.isArray(parsed.books)
      ? parsed.books
      : [];

  return rawBooks
    .filter((b) => b && Number.isInteger(b.id) && b.id > 0)
    .map((b) => ({
      id: b.id,
      title: b.title || `Gutenberg #${b.id}`,
      copyright: Boolean(b.copyright),
      media_type: b.media_type || 'Text',
      download_count: typeof b.download_count === 'number' ? b.download_count : 0,
      content_format: typeof b.content_format === 'string' ? b.content_format : 'txt',
      pg_formats: Array.isArray(b.pg_formats) ? b.pg_formats : null,
    }));
}

async function fetchCatalogFromSupabase(supabase, options = {}) {
  const rows = [];
  if (Array.isArray(options.ids) && options.ids.length > 0) {
    const { data, error } = await supabase
      .from('books')
      .select('id, title, copyright, download_count, content_format')
      .in('id', options.ids);
    if (error) throw new Error(`Supabase catalog lookup failed: ${error.message}`);
    return (data || []).map((r) => ({
      id: r.id,
      title: r.title || `Gutenberg #${r.id}`,
      copyright: Boolean(r.copyright),
      media_type: 'Text',
      download_count: typeof r.download_count === 'number' ? r.download_count : 0,
      content_format: typeof r.content_format === 'string' ? r.content_format : 'txt',
      pg_formats: null,
    }));
  }

  let cursorId = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('books')
      .select('id, title, copyright, download_count, content_format')
      .gt('id', cursorId)
      .order('id', { ascending: true })
      .limit(pageSize);

    if (error) throw new Error(`Supabase catalog scan failed: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const r of data) {
      if (Number.isInteger(r.id) && r.id > 0) {
        rows.push({
          id: r.id,
          title: r.title || `Gutenberg #${r.id}`,
          copyright: Boolean(r.copyright),
          media_type: 'Text',
          download_count: typeof r.download_count === 'number' ? r.download_count : 0,
          content_format: typeof r.content_format === 'string' ? r.content_format : 'txt',
          pg_formats: null,
        });
        if (r.id > cursorId) cursorId = r.id;
      }
    }
    if (data.length < pageSize) break;
  }

  return rows;
}

function buildR2DeltaPlan({
  books = [],
  existingBookIds = new Set(),
  existingTxtIds = null,
  existingEpubIds = null,
  existingHtmlZipIds = null,
  existingBookKeysById = null,
  existingCoverIds = new Set(),
  syncState = { missingCovers: {}, missingTexts: {}, oversizedTexts: {}, unrecoverableTexts: {} },
  options = {},
  isFullCatalog = false,
}) {
  const syncBooks = options.syncBooks !== false;
  const syncCovers = options.syncCovers !== false;
  const formatsSet =
    options.formats instanceof Set ? options.formats : new Set(['txt']);
  const explicitRichRequested = formatsSet.has('epub') || formatsSet.has('html_zip');
  const allowTxt = syncBooks && formatsSet.has('txt');
  const allowEpub =
    syncBooks &&
    (formatsSet.has('epub') || (!explicitRichRequested && options.autoFallback !== false && allowTxt));
  const allowHtmlZip =
    syncBooks &&
    (formatsSet.has('html_zip') || (!explicitRichRequested && options.autoFallback !== false && allowTxt));

  const txtIdsSet = existingTxtIds instanceof Set ? existingTxtIds : existingBookIds;
  const epubIdsSet = existingEpubIds instanceof Set ? existingEpubIds : new Set();
  const htmlZipIdsSet = existingHtmlZipIds instanceof Set ? existingHtmlZipIds : new Set();
  const keysByIdMap =
    existingBookKeysById instanceof Map ? existingBookKeysById : new Map();

  const force = Boolean(options.force);
  const hasExplicitIds = Array.isArray(options.ids) && options.ids.length > 0;
  const recheckMissing = Boolean(options.recheckMissing);
  const pruneWithdrawn = options.pruneWithdrawn !== false;
  const forcePrune = Boolean(options.forcePrune);
  const maxPrune = typeof options.maxPrune === 'number' ? options.maxPrune : DEFAULT_PLANNER_MAX_PRUNE_PER_RUN;
  const limit = typeof options.limit === 'number' && options.limit > 0 ? options.limit : null;

  const activeIds = new Set();
  const copyrightedIds = new Set();
  const eligibleBooks = [];

  for (const row of books) {
    if (!row || !Number.isInteger(row.id) || row.id <= 0) continue;
    activeIds.add(row.id);
    if (row.copyright === true) {
      copyrightedIds.add(row.id);
      continue;
    }
    if (!row.media_type || row.media_type === 'Text') {
      eligibleBooks.push(row);
    }
  }

  let skippedCopyrightIds = [];
  let skippedUnverifiedIds = [];
  let orderedCandidates = [];

  if (Array.isArray(options.ids) && options.ids.length > 0) {
    const byId = new Map(eligibleBooks.map((b) => [b.id, b]));
    for (const reqId of options.ids) {
      if (copyrightedIds.has(reqId)) {
        skippedCopyrightIds.push(reqId);
        continue;
      }
      const verifiedBook = byId.get(reqId);
      if (!verifiedBook) {
        // Fail closed: never synthesize copyright=false for IDs absent from verified catalog metadata
        skippedUnverifiedIds.push(reqId);
        continue;
      }
      orderedCandidates.push(verifiedBook);
    }
  } else {
    orderedCandidates = [...eligibleBooks].sort((a, b) => {
      const aHero = PRIORITY_HERO_BOOK_ID_SET.has(a.id) ? 1 : 0;
      const bHero = PRIORITY_HERO_BOOK_ID_SET.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    });
  }

  let totalMissingTexts = 0;
  let totalMissingCovers = 0;
  let cooldownSkippedTexts = 0;
  let cooldownSkippedCovers = 0;
  let noReadablePgFormatCount = 0;
  let noReadableUnmarkedCount = 0;

  const uploadQueue = [];
  for (const book of orderedCandidates) {
    const idKey = String(book.id);
    const hasTxtInR2 = txtIdsSet.has(book.id);
    const hasEpubInR2 = epubIdsSet.has(book.id);
    const hasHtmlZipInR2 = htmlZipIdsSet.has(book.id);
    const hasRichInR2 = hasEpubInR2 || hasHtmlZipInR2;
    const hasCoverInR2 = existingCoverIds.has(book.id);
    const textCooldown = Boolean(!force && !recheckMissing && syncState?.missingTexts?.[idKey]);
    const coverCooldown = Boolean(!force && !recheckMissing && syncState?.missingCovers?.[idKey]);
    const isKnownOversizedTxt = Boolean(!force && !recheckMissing && syncState?.oversizedTexts?.[idKey]);
    const isKnownUnrecoverable = Boolean(!force && !recheckMissing && syncState?.unrecoverableTexts?.[idKey]);
    const hasPgFormats = Array.isArray(book.pg_formats);
    const hasEligiblePgTxtFormat = !hasPgFormats || book.pg_formats.includes('txt');

    if (!hasTxtInR2 && !hasRichInR2 && hasPgFormats && book.pg_formats.length === 0) {
      noReadablePgFormatCount++;
      if (!syncState?.missingTexts?.[idKey]) {
        noReadableUnmarkedCount++;
      }
    }

    const rawNeedsText =
      allowTxt &&
      (force || (!hasTxtInR2 && !hasRichInR2 && !isKnownOversizedTxt && (recheckMissing || hasEligiblePgTxtFormat)));
    // Anti-150GB bloat guardrail: never bulk-replace existing .txt.gz with rich formats unless explicit --ids + --force
    const canFallbackRich =
      (allowEpub || allowHtmlZip) &&
      (!hasTxtInR2 || (hasExplicitIds && force)) &&
      (force || !hasRichInR2);
    const hasEligiblePgRichFormat =
      !hasPgFormats ||
      (allowEpub && book.pg_formats.includes('epub')) ||
      (allowHtmlZip && book.pg_formats.includes('html_zip'));
    const rawNeedsRichFallback =
      canFallbackRich &&
      (!allowTxt || !hasTxtInR2) &&
      hasEligiblePgRichFormat;

    const rawNeedsCover = syncCovers && (force || !hasCoverInR2);

    const needsText = rawNeedsText && !textCooldown;
    const needsRichFallback = rawNeedsRichFallback && !isKnownUnrecoverable;
    const needsCover = rawNeedsCover && !coverCooldown;

    if (rawNeedsText && textCooldown && !needsRichFallback) cooldownSkippedTexts++;
    if (rawNeedsCover && coverCooldown) cooldownSkippedCovers++;

    if (rawNeedsText) totalMissingTexts++;
    if (rawNeedsCover) totalMissingCovers++;

    if (needsText || needsRichFallback || needsCover) {
      uploadQueue.push({
        id: book.id,
        title: book.title || `Gutenberg #${book.id}`,
        downloadCount: book.download_count || 0,
        pgFormats: hasPgFormats ? book.pg_formats : null,
        needsText,
        needsRichFallback,
        allowEpub,
        allowHtmlZip,
        needsCover,
      });
    }
  }

  const targetedQueue = limit ? uploadQueue.slice(0, limit) : uploadQueue;
  let queuedTextsCount = 0;
  let queuedCoversCount = 0;
  let queuedRichFallbackCount = 0;
  for (const item of targetedQueue) {
    if (item.needsText) queuedTextsCount++;
    if (item.needsCover) queuedCoversCount++;
    if (item.needsRichFallback) queuedRichFallbackCount++;
  }

  const copyrightedDeleteKeys = [];
  const withdrawnDeleteKeys = [];

  if (pruneWithdrawn) {
    const allR2Ids = new Set([
      ...existingBookIds,
      ...txtIdsSet,
      ...epubIdsSet,
      ...htmlZipIdsSet,
      ...existingCoverIds,
    ]);
    const canPruneWithdrawn =
      isFullCatalog && !options.ids && !limit && activeIds.size >= DEFAULT_PLANNER_MIN_ACTIVE_CATALOG;

    const getBookKeysForId = (r2Id) => {
      const mapped = keysByIdMap.get(r2Id);
      if (mapped && mapped.length > 0) return mapped;
      const fallback = [];
      if (existingBookIds.has(r2Id) || txtIdsSet.has(r2Id)) fallback.push(`books/${r2Id}.txt.gz`);
      if (epubIdsSet.has(r2Id)) fallback.push(`books/${r2Id}.epub`);
      if (htmlZipIdsSet.has(r2Id)) fallback.push(`books/${r2Id}.html.zip`);
      return fallback;
    };

    for (const r2Id of allR2Ids) {
      const bookKeys = getBookKeysForId(r2Id);
      if (copyrightedIds.has(r2Id)) {
        for (const k of bookKeys) {
          copyrightedDeleteKeys.push({ id: r2Id, key: k, reason: 'copyrighted' });
        }
        if (existingCoverIds.has(r2Id)) copyrightedDeleteKeys.push({ id: r2Id, key: `covers/${r2Id}.jpg`, reason: 'copyrighted' });
      } else if (canPruneWithdrawn && !activeIds.has(r2Id)) {
        for (const k of bookKeys) {
          withdrawnDeleteKeys.push({ id: r2Id, key: k, reason: 'withdrawn' });
        }
        if (existingCoverIds.has(r2Id)) withdrawnDeleteKeys.push({ id: r2Id, key: `covers/${r2Id}.jpg`, reason: 'withdrawn' });
      }
    }
  }

  let pruneBreakerTriggered = false;
  let effectiveWithdrawnDeletes = withdrawnDeleteKeys;
  if (!forcePrune && withdrawnDeleteKeys.length > maxPrune) {
    pruneBreakerTriggered = true;
    effectiveWithdrawnDeletes = [];
  }

  const deleteTargets = [...copyrightedDeleteKeys, ...effectiveWithdrawnDeletes];

  return {
    eligibleBookCount: eligibleBooks.length,
    existingTextsCount: existingTxtIds instanceof Set ? txtIdsSet.size : existingBookIds.size,
    existingReadableCount: existingBookIds.size,
    existingEpubsCount: epubIdsSet.size,
    existingHtmlZipsCount: htmlZipIdsSet.size,
    existingCoversCount: existingCoverIds.size,
    noReadablePgFormatCount,
    noReadableUnmarkedCount,
    totalMissingTexts,
    totalMissingCovers,
    cooldownSkippedTexts,
    cooldownSkippedCovers,
    queuedTextsCount,
    queuedCoversCount,
    queuedRichFallbackCount,
    skippedCopyrightIds,
    skippedUnverifiedIds,
    uploadQueue: targetedQueue,
    totalQueuedBeforeLimit: uploadQueue.length,
    copyrightedDeleteCount: copyrightedDeleteKeys.length,
    withdrawnCandidateCount: withdrawnDeleteKeys.length,
    pruneBreakerTriggered,
    deleteTargets,
  };
}

function hasEligiblePgRichFallback(item) {
  if (!item || (!item.allowEpub && !item.allowHtmlZip)) return false;
  if (Array.isArray(item.pgFormats)) {
    return (
      (item.allowEpub && item.pgFormats.includes('epub')) ||
      (item.allowHtmlZip && item.pgFormats.includes('html_zip'))
    );
  }
  return true;
}

module.exports = {
  MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES,
  readCatalogSnapshotFile,
  fetchCatalogFromSupabase,
  buildR2DeltaPlan,
  hasEligiblePgRichFallback,
};
