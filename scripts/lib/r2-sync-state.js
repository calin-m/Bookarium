/**
 * @module scripts/lib/r2-sync-state
 * @scope Private Cloudflare R2 inventory scanning, object PUT/DELETE wrappers, and `_meta/r2-sync-state.json.gz` cooldown persistence helpers extracted from `scripts/sync-r2-assets.js`: `MAX_R2_STATE_BYTES`, `BOOK_OBJECT_KEY_REGEX`, `SYNC_STATE_OBJECT_KEY`, `scanR2BookInventory`, `putR2Object`, `deleteR2Object`, `pruneExpiredStateEntries`, `readR2SyncState`, `mergeMissingTimestampMaps`, `mergeR2SyncStates`, `clearBookTextCooldowns`, `writeR2SyncState`.
 * @invariant Leaf module with zero sibling imports and zero `exec`/`execSync`; enforces `MAX_R2_STATE_BYTES` (`8 MiB`), `redirect: 'manual'` SigV4 requests, 90-day missing-asset TTL pruning, and race-safe union merging (`mergeR2SyncStates`) so transient read errors never wipe cooldown state.
 * @rationale Keeps Lock #1 scalar literal declarations physically in `scripts/sync-r2-assets.js` while isolating R2 object state management for direct hermetic unit testing.
 * @adr ADR-080, ADR-083, ADR-084, ADR-085, ADR-089
 */

const zlib = require('zlib');
const {
  R2_DEFAULT_TIMEOUT_MS,
  sha256Hex,
  signR2Request,
  readBoundedBuffer,
  fetchR2WithTimeout,
  listR2PrefixKeys,
} = require('./r2-sigv4');

const MAX_R2_STATE_BYTES = 8 * 1024 * 1024;
const DEFAULT_STATE_RECHECK_DAYS = 90;

const BOOK_OBJECT_KEY_REGEX = /^books\/(\d+)\.(txt\.gz|epub|html\.zip)$/;

async function scanR2BookInventory(r2Config, options = {}) {
  const result = await listR2PrefixKeys(r2Config, 'books/', options);
  const ids = new Set();
  const txtIds = new Set();
  const epubIds = new Set();
  const htmlZipIds = new Set();
  const keysById = new Map();

  for (const obj of result.objects || []) {
    const m = String(obj.key || '').match(BOOK_OBJECT_KEY_REGEX);
    if (!m || !m[1]) continue;
    const id = parseInt(m[1], 10);
    if (!Number.isInteger(id) || id <= 0) continue;
    ids.add(id);
    const ext = m[2];
    if (ext === 'txt.gz') txtIds.add(id);
    else if (ext === 'epub') epubIds.add(id);
    else if (ext === 'html.zip') htmlZipIds.add(id);
    const list = keysById.get(id) || [];
    list.push(obj.key);
    keysById.set(id, list);
  }

  return {
    ids,
    txtIds,
    epubIds,
    htmlZipIds,
    keysById,
    keyCount: result.keyCount,
    apiCalls: result.apiCalls,
  };
}

async function putR2Object(config, key, bodyBuffer, contentType, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = options.timeoutMs || R2_DEFAULT_TIMEOUT_MS;
  const payloadHash = sha256Hex(bodyBuffer);
  const signed = signR2Request({
    config,
    method: 'PUT',
    key,
    payloadHash,
    contentType,
  });

  const { response, clearTimer } = await fetchR2WithTimeout({
    url: signed.url,
    method: 'PUT',
    headers: signed.headers,
    body: bodyBuffer,
    fetchFn,
    timeoutMs,
  });

  try {
    if (response.body && typeof response.body.cancel === 'function') {
      await response.body.cancel().catch(() => {});
    }
    if (!response.ok) {
      throw new Error(`R2 PutObject (${key}) returned HTTP ${response.status}`);
    }
    return { key, bytes: bodyBuffer.byteLength };
  } finally {
    clearTimer?.();
  }
}

async function deleteR2Object(config, key, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = options.timeoutMs || R2_DEFAULT_TIMEOUT_MS;
  const signed = signR2Request({
    config,
    method: 'DELETE',
    key,
  });

  const { response, clearTimer } = await fetchR2WithTimeout({
    url: signed.url,
    method: 'DELETE',
    headers: signed.headers,
    fetchFn,
    timeoutMs,
  });

  try {
    if (response.body && typeof response.body.cancel === 'function') {
      await response.body.cancel().catch(() => {});
    }
    if (response.status !== 404 && !response.ok) {
      throw new Error(`R2 DeleteObject (${key}) returned HTTP ${response.status}`);
    }
    return { key, deleted: true };
  } finally {
    clearTimer?.();
  }
}

const SYNC_STATE_OBJECT_KEY = '_meta/r2-sync-state.json.gz';

function pruneExpiredStateEntries(entries, nowMs, recheckDays = DEFAULT_STATE_RECHECK_DAYS) {
  const ttlMs = Math.max(1, recheckDays) * 86_400_000;
  const next = Object.create(null);
  let pruned = 0;
  for (const [id, iso] of Object.entries(entries || {})) {
    const ts = Date.parse(iso);
    if (Number.isFinite(ts) && nowMs - ts < ttlMs) {
      next[id] = iso;
    } else {
      pruned++;
    }
  }
  return { entries: next, pruned };
}

async function readR2SyncState(config, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = options.timeoutMs || R2_DEFAULT_TIMEOUT_MS;
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const recheckDays = options.recheckDays || DEFAULT_STATE_RECHECK_DAYS;
  const empty = {
    version: 1,
    updatedAt: null,
    missingCovers: {},
    missingTexts: {},
    oversizedTexts: {},
    unrecoverableTexts: {},
    dirty: false,
    apiCalls: 1,
    readFailed: false,
    existedRemotely: false,
  };

  const signed = signR2Request({
    config,
    method: 'GET',
    key: SYNC_STATE_OBJECT_KEY,
  });

  let clearTimer = null;
  try {
    const req = await fetchR2WithTimeout({
      url: signed.url,
      method: 'GET',
      headers: signed.headers,
      fetchFn,
      timeoutMs,
    });
    const { response, controller } = req;
    clearTimer = req.clearTimer || null;
    if (response.status === 404) {
      if (response.body && typeof response.body.cancel === 'function') {
        await response.body.cancel().catch(() => {});
      }
      return empty;
    }
    if (!response.ok) {
      if (response.body && typeof response.body.cancel === 'function') {
        await response.body.cancel().catch(() => {});
      }
      return { ...empty, readFailed: true };
    }
    const gzBuf = await readBoundedBuffer(response, MAX_R2_STATE_BYTES, controller);
    if (!gzBuf) {
      return { ...empty, readFailed: true };
    }
    const raw = zlib.gunzipSync(gzBuf, { maxOutputLength: MAX_R2_STATE_BYTES }).toString('utf8');
    const parsed = JSON.parse(raw);
    const coversRes = pruneExpiredStateEntries(parsed?.missingCovers, nowMs, recheckDays);
    const textsRes = pruneExpiredStateEntries(parsed?.missingTexts, nowMs, recheckDays);
    const oversizedRes = pruneExpiredStateEntries(parsed?.oversizedTexts, nowMs, recheckDays);
    const unrecoverableRes = pruneExpiredStateEntries(parsed?.unrecoverableTexts, nowMs, recheckDays);

    return {
      version: 1,
      updatedAt: parsed?.updatedAt || null,
      missingCovers: coversRes.entries,
      missingTexts: textsRes.entries,
      oversizedTexts: oversizedRes.entries,
      unrecoverableTexts: unrecoverableRes.entries,
      dirty:
        coversRes.pruned > 0 ||
        textsRes.pruned > 0 ||
        oversizedRes.pruned > 0 ||
        unrecoverableRes.pruned > 0,
      apiCalls: 1,
      readFailed: false,
      existedRemotely: true,
    };
  } catch {
    return { ...empty, readFailed: true };
  } finally {
    clearTimer?.();
  }
}

function mergeMissingTimestampMaps(baseEntries = {}, incomingEntries = {}, clearedSet = new Set()) {
  const merged = {};
  const addEntry = (idKey, iso) => {
    if (!/^\d{1,8}$/.test(idKey)) return;
    if (clearedSet && clearedSet.has(idKey)) return;
    const incomingTs = Date.parse(iso);
    if (!Number.isFinite(incomingTs)) return;
    const existingTs = merged[idKey] ? Date.parse(merged[idKey]) : -Infinity;
    if (incomingTs > existingTs) {
      merged[idKey] = iso;
    }
  };

  for (const [idKey, iso] of Object.entries(baseEntries || {})) {
    addEntry(idKey, iso);
  }
  for (const [idKey, iso] of Object.entries(incomingEntries || {})) {
    addEntry(idKey, iso);
  }
  return merged;
}

function mergeR2SyncStates(localState, remoteState, clearedKeys = {}, options = {}) {
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const recheckDays = options.recheckDays || DEFAULT_STATE_RECHECK_DAYS;
  const clearedCovers = clearedKeys?.covers instanceof Set ? clearedKeys.covers : new Set();
  const clearedTexts = clearedKeys?.texts instanceof Set ? clearedKeys.texts : new Set();

  const coversClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(remoteState?.missingCovers, localState?.missingCovers, clearedCovers),
    nowMs,
    recheckDays
  ).entries;
  const textsClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(remoteState?.missingTexts, localState?.missingTexts, clearedTexts),
    nowMs,
    recheckDays
  ).entries;
  const oversizedClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(remoteState?.oversizedTexts, localState?.oversizedTexts, clearedTexts),
    nowMs,
    recheckDays
  ).entries;
  const unrecoverableClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(
      remoteState?.unrecoverableTexts,
      localState?.unrecoverableTexts,
      clearedTexts
    ),
    nowMs,
    recheckDays
  ).entries;

  return {
    missingCovers: coversClean,
    missingTexts: textsClean,
    oversizedTexts: oversizedClean,
    unrecoverableTexts: unrecoverableClean,
  };
}

function clearBookTextCooldowns(syncState, clearedKeys, idKey) {
  let dirty = false;
  for (const mapName of ['missingTexts', 'oversizedTexts', 'unrecoverableTexts']) {
    if (syncState[mapName] && Object.prototype.hasOwnProperty.call(syncState[mapName], idKey)) {
      delete syncState[mapName][idKey];
      dirty = true;
    }
  }
  clearedKeys.texts.add(idKey);
  return dirty;
}

async function writeR2SyncState(config, state, options = {}) {
  if (state?.readFailed && !options.forceStateOverwrite) {
    return {
      bytes: 0,
      coverlessCount: Object.keys(state.missingCovers || {}).length,
      skippedReadFailed: true,
      extraApiCalls: 0,
    };
  }

  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const recheckDays = options.recheckDays || DEFAULT_STATE_RECHECK_DAYS;
  let mergedCovers = state?.missingCovers || {};
  let mergedTexts = state?.missingTexts || {};
  let mergedOversized = state?.oversizedTexts || {};
  let mergedUnrecoverable = state?.unrecoverableTexts || {};
  let extraApiCalls = 0;

  if (options.mergeRemote !== false && config && state?.existedRemotely) {
    const latestRemote = await readR2SyncState(config, {
      fetchFn: options.fetchFn,
      nowMs,
      recheckDays,
    });
    extraApiCalls += latestRemote.apiCalls || 0;
    if (!latestRemote.readFailed) {
      const merged = mergeR2SyncStates(state, latestRemote, options.clearedKeys, {
        nowMs,
        recheckDays,
      });
      mergedCovers = merged.missingCovers;
      mergedTexts = merged.missingTexts;
      mergedOversized = merged.oversizedTexts;
      mergedUnrecoverable = merged.unrecoverableTexts;
    }
  }

  const coversClean = pruneExpiredStateEntries(mergedCovers, nowMs, recheckDays).entries;
  const textsClean = pruneExpiredStateEntries(mergedTexts, nowMs, recheckDays).entries;
  const oversizedClean = pruneExpiredStateEntries(mergedOversized, nowMs, recheckDays).entries;
  const unrecoverableClean = pruneExpiredStateEntries(
    mergedUnrecoverable,
    nowMs,
    recheckDays
  ).entries;
  const payload = JSON.stringify({
    version: 1,
    updatedAt: new Date(nowMs).toISOString(),
    missingCovers: coversClean,
    missingTexts: textsClean,
    oversizedTexts: oversizedClean,
    unrecoverableTexts: unrecoverableClean,
  });
  const gzBuf = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 9 });
  await putR2Object(config, SYNC_STATE_OBJECT_KEY, gzBuf, 'application/gzip', options);
  return {
    bytes: gzBuf.byteLength,
    coverlessCount: Object.keys(coversClean).length,
    skippedReadFailed: false,
    extraApiCalls,
  };
}

module.exports = {
  MAX_R2_STATE_BYTES,
  BOOK_OBJECT_KEY_REGEX,
  SYNC_STATE_OBJECT_KEY,
  scanR2BookInventory,
  putR2Object,
  deleteR2Object,
  pruneExpiredStateEntries,
  readR2SyncState,
  mergeMissingTimestampMaps,
  mergeR2SyncStates,
  clearBookTextCooldowns,
  writeR2SyncState,
};
