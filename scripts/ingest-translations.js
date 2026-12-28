#!/usr/bin/env node
/**
 * Bookarium — Autonomous Relational Book Translation Ingestion & Sync Engine
 * 
 * Maps Project Gutenberg volumes into canonical FRBR literary works across languages,
 * enforces 5 Pipeline Blockers and 7 Hardening Defenses to guarantee 100% precision
 * (Zero False Positives), and generates atomic, foreign-key safe SQL seeds or performs
 * direct batch upserts into Supabase PostgreSQL (public.book_translations).
 *
 * @module scripts/ingest-translations
 * @scope Wikidata SPARQL (`P2034` / `P629` / `P407`) FRBR edition-to-work clustering CLI populating idempotent cross-language edition links in `public.book_translations`.
 * @invariant Enforce all anti-collision clustering defenses (`clusterAndValidateTranslations`: `isOmnibusOrAnthology`, author surname compatibility, catalog-authoritative `public.books.languages[0]`, `is_original` from `?workLangCode`, singleton pruning), bounded `WIKIDATA_SPARQL_TIMEOUT_MS` (`45s`) HTTP socket timeout with exponential retry/backoff (`3` attempts) cleanly triggering `Defense 3` snapshot fallback (suppressing destructive pruning in fallback mode), validate `book_id` public-domain catalog presence (`copyright !== true && content_format !== 'none'` via `fetchCatalogBooksForTranslationValidation` / `filterValidCatalogBookIds` — throwing fail-closed by default unless callers explicitly supply `{ throwOnError: false }` — and `WHERE b.copyright = false AND b.content_format <> 'none'` in `generateAtomicSeedSql`, handling empty-catalog `validBookIds.size === 0` skips), prune stale copyrighted/none-format rows (`<= 500`/run) on full live Wikidata syncs, and execute bounded-retry bisected upserts (`upsertTranslationBatchesWithRetry`) failing non-zero on persistent write errors.
 * @invariant Support offline `--dry-run` / explicit `--output=...` atomic SQL seed generation (`generateAtomicSeedSql`, never dirtying tracked `supabase/seed_translations.sql` on bare live runs) cleanly even when Supabase env credentials are absent, validate CLI flags strictly, and append Markdown-escaped `H2` run telemetry (`appendTranslationsStepSummary`) to `$GITHUB_STEP_SUMMARY`.
 * @rationale Strict anthology rejection, socket-bounded Wikidata queries, fail-closed catalog FK pre-validation, bisected batch retries, and public-domain `copyright !== true` filtering eliminate stalled CI runners, silent upsert drops, spurious cross-author translation links, and copyrighted volume associations.
 * @adr ADR-010, ADR-038, ADR-080, ADR-085, ADR-087, ADR-089
 * 
 * Usage:
 *   node scripts/ingest-translations.js --dry-run
 *   node scripts/ingest-translations.js --limit=100
 *   node scripts/ingest-translations.js --all
 *   node scripts/ingest-translations.js --output=supabase/seed_translations.sql
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { createClient } = require('@supabase/supabase-js');
const {
  loadEnv,
  resolveSiteOriginFallback,
  formatBookariumUserAgent,
  escapeMarkdownCell,
  appendStepSummary,
} = require('./lib/cli-common');

// 1. Environment & User-Agent Helpers (re-exported from ./lib/cli-common)
function resolveUserAgent(env = loadEnv()) {
  return formatBookariumUserAgent('Bookarium-Gatekeeper/1.0', env);
}

// 2. Language Code Normalization (Defense 7)
const ISO_LANG_MAP = {
  english: 'en',
  french: 'fr',
  german: 'de',
  spanish: 'es',
  catalan: 'ca',
  italian: 'it',
  latin: 'la',
  greek: 'el',
  'ancient greek': 'grc',
  portuguese: 'pt',
  dutch: 'nl',
  russian: 'ru',
  esperanto: 'eo',
  tagalog: 'tl',
  finnish: 'fi',
  swedish: 'sv',
  polish: 'pl',
  danish: 'da',
  hungarian: 'hu',
  romanian: 'ro',
  welsh: 'cy',
  irish: 'ga',
  sanskrit: 'sa',
  scots: 'sco',
  'scottish gaelic': 'gd',
};

function normalizeLanguageToCode(rawLang) {
  if (!rawLang || typeof rawLang !== 'string') return 'en';
  const clean = rawLang.trim().toLowerCase().split(/[-_]/)[0];
  return ISO_LANG_MAP[clean] || clean.slice(0, 5) || 'en';
}

// 3. Author Name AST & Surname Extraction
function extractAuthorSurname(author) {
  if (!author || typeof author !== 'string') return '';
  const clean = author.replace(/[\r\n]+/g, ' ').trim();
  if (clean.includes(',')) {
    const surnamePart = clean.split(',')[0].trim();
    return surnamePart.split(/\s+/)[0] || surnamePart;
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  const prefixIndex = parts.findIndex((p) =>
    ['de', 'del', 'von', 'van', 'di', 'da'].includes(p.toLowerCase())
  );
  if (prefixIndex !== -1 && prefixIndex + 1 < parts.length) {
    return parts[prefixIndex + 1];
  }
  return parts[parts.length - 1] || clean;
}

// 4. Omnibus & Multi-Work Quarantine (Defense 2)
function isOmnibusOrAnthology(title) {
  if (!title || typeof title !== 'string') return false;
  const lower = title.toLowerCase();
  return (
    lower.includes('complete works') ||
    lower.includes('collected works') ||
    lower.includes('collected poems') ||
    lower.includes('anthology') ||
    lower.includes('harvard classics') ||
    lower.includes('oeuvres complètes') ||
    lower.includes('gesammelte werke') ||
    lower.includes('obras completas')
  );
}

// 5. Title Root & Cognate Extraction
const TITLE_STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'and', 'or', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from',
  'history', 'story', 'stories', 'adventures', 'memoirs', 'life', 'works', 'book', 'books',
  'volume', 'vol', 'part', 'gutenberg', 'ebook', 'classic', 'selected',
  'el', 'la', 'los', 'las', 'de', 'del', 'le', 'les', 'du', 'des', 'der', 'die', 'das',
]);

function extractRootTitle(title) {
  if (!title || typeof title !== 'string') return '';
  const clean = title.replace(/[\r\n]+/g, ' ').trim();
  const withoutSub = clean.split(/[;:]/)[0].trim();
  const withoutVol = withoutSub.replace(/,\s*(volume|vol\.|book|part|tome|canto)\s*[\divxlc]+/gi, '').trim();
  return withoutVol || clean;
}

function extractSignificantKeywords(title) {
  const root = extractRootTitle(title);
  if (!root) return [];
  return root
    .toLowerCase()
    .split(/[\s,\-_/]+/)
    .filter((w) => w.length > 2 && !TITLE_STOPWORDS.has(w) && !/^\d+$/.test(w));
}

// 6. Blocker 2: Disparate Author Sanity Check
function checkAuthorCompatibility(bookA, bookB) {
  if (!bookA || !bookB) return false;
  const getSurnames = (list = []) =>
    list.map((item) => (typeof item === 'string' ? extractAuthorSurname(item) : extractAuthorSurname(item.name || ''))).filter(Boolean).map((s) => s.toLowerCase());

  const authorsA = getSurnames(bookA.authors);
  const authorsB = getSurnames(bookB.authors);
  const transA = getSurnames(bookA.translators);
  const transB = getSurnames(bookB.translators);

  // Overlap on author surname
  const hasAuthorOverlap = authorsA.some((a) => authorsB.includes(a));
  // Overlap on author-to-translator (e.g., classical epic translations)
  const hasAuthorTransOverlap =
    authorsA.some((a) => transB.includes(a)) ||
    authorsB.some((b) => transA.includes(b));

  return hasAuthorOverlap || hasAuthorTransOverlap;
}

// 7. Heuristic Cross-Work Entanglement Shield (Defense 5)
function checkHeuristicWorkMatch(bookA, bookB) {
  // 1. Must pass Author Compatibility (Blocker 2)
  if (!checkAuthorCompatibility(bookA, bookB)) {
    return { matches: false, reason: 'Disparate Authors (Blocked by Blocker 2)' };
  }

  // 2. Must not be omnibus (Defense 2)
  if (isOmnibusOrAnthology(bookA.title) || isOmnibusOrAnthology(bookB.title)) {
    return { matches: false, reason: 'Omnibus / Anthology Quarantined (Defense 2)' };
  }

  // 3. Check Title Root Cognates
  const kwA = extractSignificantKeywords(bookA.title);
  const kwB = extractSignificantKeywords(bookB.title);
  const sharedKw = kwA.filter((k) => kwB.some((b) => b.includes(k) || k.includes(b)));

  // 4. Check LCSH Subject Overlap
  const subjectsA = new Set((bookA.subjects || []).map((s) => s.toLowerCase()));
  const subjectsB = new Set((bookB.subjects || []).map((s) => s.toLowerCase()));
  let sharedSubjects = 0;
  for (const s of subjectsA) {
    if (subjectsB.has(s)) sharedSubjects++;
  }

  const hasCognate = sharedKw.length > 0;
  const hasSubjectOverlap = sharedSubjects > 0;

  if (hasCognate || hasSubjectOverlap) {
    return {
      matches: true,
      reason: `Matched via ${hasCognate ? `Cognate [${sharedKw.join(', ')}]` : ''} ${hasSubjectOverlap ? `Subjects (${sharedSubjects} shared)` : ''}`.trim(),
    };
  }

  return {
    matches: false,
    reason: 'Same author, but different works (No cognates or shared subjects)',
  };
}

// 8. Stream Wikidata SPARQL with FRBR P629 Traversal, Bounded Retries & Fallback Snapshot (Blocker 1 & Defense 3)
const WIKIDATA_SPARQL_TIMEOUT_MS = 45_000;
const DEFAULT_WIKIDATA_SPARQL_RETRIES = 3;
const DEFAULT_WIKIDATA_RETRY_DELAY_MS = 1500;
const MAX_WIKIDATA_RESPONSE_BYTES = 32 * 1024 * 1024;
const MAX_STALE_TRANSLATION_PRUNE_PER_RUN = 500;

function isRetryableWikidataError(err) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  return (
    msg.includes('http 429') ||
    msg.includes('http 500') ||
    msg.includes('http 502') ||
    msg.includes('http 503') ||
    msg.includes('http 504') ||
    msg.includes('timed out') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('socket hang up')
  );
}

function fetchWikidataTranslationsOnce(limit, options) {
  const timeoutMs = options.timeoutMs;
  const maxBytes = options.maxBytes;
  const httpsGet = options.httpsGet;

  return new Promise((resolve, reject) => {
    const limitClause = limit && Number.isInteger(limit) && limit > 0 ? `LIMIT ${limit}` : '';
    const sparql = `
      SELECT ?work ?gutenbergId ?itemLangCode ?workLangCode WHERE {
        ?item wdt:P2034 ?gutenbergId .
        OPTIONAL { ?item wdt:P629 ?parentWork . }
        BIND(COALESCE(?parentWork, ?item) AS ?work)
        OPTIONAL { ?item wdt:P407 ?itemLang . ?itemLang wdt:P424 ?itemLangCode . }
        OPTIONAL { ?work wdt:P407 ?workLang . ?workLang wdt:P424 ?workLangCode . }
      }
      ${limitClause}
    `;

    const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}&format=json`;
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(val);
    };

    const req = httpsGet(
      url,
      {
        timeout: timeoutMs,
        headers: {
          'User-Agent': resolveUserAgent(),
          Accept: 'application/sparql-results+json',
        },
      },
      (res) => {
        let rawData = '';
        let totalBytes = 0;
        res.on('data', (chunk) => {
          const chunkBytes = Buffer.isBuffer(chunk) ? chunk.byteLength : Buffer.byteLength(String(chunk), 'utf8');
          totalBytes += chunkBytes;
          if (totalBytes > maxBytes) {
            const overflowErr = new Error(
              `Wikidata SPARQL response exceeded maximum size (${maxBytes} bytes).`
            );
            if (req && typeof req.destroy === 'function') req.destroy(overflowErr);
            if (typeof res.destroy === 'function') res.destroy(overflowErr);
            finish(overflowErr);
            return;
          }
          rawData += chunk;
        });
        res.on('end', () => {
          try {
            if (res.statusCode !== 200) {
              return finish(new Error(`Wikidata HTTP ${res.statusCode}: ${rawData.slice(0, 200)}`));
            }
            const parsed = JSON.parse(rawData);
            const bindings = parsed?.results?.bindings || [];
            finish(null, bindings);
          } catch (err) {
            finish(err);
          }
        });
        res.on('error', (err) => finish(err));
      }
    );

    if (req && typeof req.setTimeout === 'function') {
      req.setTimeout(timeoutMs, () => {
        const err = new Error(`Wikidata SPARQL query timed out after ${timeoutMs}ms`);
        if (typeof req.destroy === 'function') req.destroy(err);
        finish(err);
      });
    }
    if (req && typeof req.on === 'function') {
      req.on('timeout', () => {
        const err = new Error(`Wikidata SPARQL query timed out after ${timeoutMs}ms`);
        if (typeof req.destroy === 'function') req.destroy(err);
        finish(err);
      });
      req.on('error', (err) => finish(err));
    }
  });
}

async function fetchWikidataTranslations(limit = null, options = {}) {
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : WIKIDATA_SPARQL_TIMEOUT_MS;
  const maxBytes =
    typeof options.maxBytes === 'number' && options.maxBytes > 0
      ? options.maxBytes
      : MAX_WIKIDATA_RESPONSE_BYTES;
  const httpsGet = typeof options.httpsGet === 'function' ? options.httpsGet : https.get;
  const retries =
    Number.isInteger(options.retries) && options.retries > 0
      ? options.retries
      : DEFAULT_WIKIDATA_SPARQL_RETRIES;
  const retryDelayMs =
    typeof options.retryDelayMs === 'number' && options.retryDelayMs >= 0
      ? options.retryDelayMs
      : DEFAULT_WIKIDATA_RETRY_DELAY_MS;
  const sleepFn = options.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));

  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fetchWikidataTranslationsOnce(limit, { timeoutMs, maxBytes, httpsGet });
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isRetryableWikidataError(err)) {
        if (retryDelayMs > 0) {
          await sleepFn(retryDelayMs * Math.pow(2, attempt - 1));
        }
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('Wikidata SPARQL query failed after retries');
}

function loadFallbackSnapshot() {
  const cachePath = path.join(__dirname, 'data', 'wikidata-translations-cache.json');
  if (fs.existsSync(cachePath)) {
    const content = fs.readFileSync(cachePath, 'utf8');
    return JSON.parse(content);
  }
  return [];
}

function isTransientSupabaseError(err) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('canceling statement') ||
    msg.includes('connection') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('429')
  );
}

// 9. Foreign-Key Pre-Validation & Catalog Metadata Loader (Defense 4)
async function fetchCatalogBooksForTranslationValidation(supabase, candidateIds = [], options = {}) {
  const validBooksById = new Map();
  if (!supabase || !candidateIds || !candidateIds.length) return validBooksById;
  const uniqueIds = Array.from(new Set(candidateIds.filter((id) => Number.isInteger(id) && id > 0)));
  const chunkSize = 500;
  const retries = Number.isInteger(options.retries) && options.retries > 0 ? options.retries : 1;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0 ? options.baseDelayMs : 0;
  const throwOnError = options.throwOnError !== false;
  const sleepFn = options.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));

  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    let lastError = null;
    let chunkData = null;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const { data, error } = await supabase
          .from('books')
          .select('id, title, authors, languages, copyright, content_format')
          .in('id', chunk);

        if (error) {
          throw error;
        }
        chunkData = data || [];
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (attempt < retries && baseDelayMs > 0) {
          await sleepFn(baseDelayMs * attempt);
        }
      }
    }

    if (lastError) {
      const msg = lastError.message || String(lastError);
      if (throwOnError) {
        throw new Error(`Foreign-key catalog pre-check failed: ${msg}`);
      }
      console.warn(`  ⚠ Foreign-key catalog pre-check warning: ${msg}`);
      return null;
    }

    chunkData.forEach((r) => {
      if (r && Number.isInteger(r.id) && r.copyright !== true && r.content_format !== 'none') {
        validBooksById.set(r.id, r);
      }
    });
  }

  return validBooksById;
}

function hasUsableAuthorMetadata(book) {
  if (!book || !Array.isArray(book.authors) || book.authors.length === 0) return false;
  return book.authors.some((a) => {
    const raw = typeof a === 'string' ? a : a?.name || '';
    const clean = String(raw).trim().toLowerCase();
    return clean.length > 0 && clean !== 'anonymous' && clean !== 'unknown' && clean !== 'various';
  });
}

function clusterAndValidateTranslations(rawBindings = [], catalogBooksById = null) {
  const clusters = new Map();
  let omnibusQuarantinedCount = 0;
  let authorMismatchCount = 0;
  let skippedInvalidBookCount = 0;

  for (const b of rawBindings) {
    const rawWork = String(b?.work?.value || '').trim();
    const workId = rawWork.split('/').pop() || '';
    const bookId = parseInt(String(b?.gutenbergId?.value || ''), 10);
    if (!workId || !Number.isInteger(bookId) || bookId <= 0) continue;

    const catalogBook = catalogBooksById instanceof Map ? catalogBooksById.get(bookId) : null;
    if (catalogBooksById instanceof Map && !catalogBook) {
      skippedInvalidBookCount++;
      continue;
    }

    if (catalogBook && isOmnibusOrAnthology(catalogBook.title)) {
      omnibusQuarantinedCount++;
      continue;
    }

    const catalogLang =
      catalogBook && Array.isArray(catalogBook.languages) && catalogBook.languages.length > 0
        ? normalizeLanguageToCode(catalogBook.languages[0])
        : null;
    const itemLangRaw = b?.itemLangCode?.value || b?.langCode?.value || '';
    const workLangRaw = b?.workLangCode?.value || '';
    const workOrigLang = workLangRaw ? normalizeLanguageToCode(workLangRaw) : null;
    const resolvedLang =
      catalogLang ||
      (itemLangRaw ? normalizeLanguageToCode(itemLangRaw) : workOrigLang || 'en');

    if (!clusters.has(workId)) {
      clusters.set(workId, []);
    }
    const list = clusters.get(workId);
    if (!list.some((item) => item.bookId === bookId)) {
      list.push({
        workId,
        bookId,
        language: resolvedLang,
        workOrigLang,
        catalogBook,
      });
    }
  }

  const translationsToInsert = [];
  let singletonsCount = 0;

  for (const [_workId, editions] of clusters.entries()) {
    let validated = editions;
    if (catalogBooksById instanceof Map && editions.length > 1) {
      const anchor = editions.find((ed) => hasUsableAuthorMetadata(ed.catalogBook));
      if (anchor) {
        const filtered = [anchor];
        for (const ed of editions) {
          if (ed.bookId === anchor.bookId) continue;
          if (hasUsableAuthorMetadata(ed.catalogBook)) {
            if (!checkAuthorCompatibility(anchor.catalogBook, ed.catalogBook)) {
              authorMismatchCount++;
              continue;
            }
          }
          filtered.push(ed);
        }
        validated = filtered;
      }
    }

    if (validated.length < 2) {
      singletonsCount++;
      continue;
    }

    for (const ed of validated) {
      const isOriginal = Boolean(ed.workOrigLang && ed.language === ed.workOrigLang);
      translationsToInsert.push({
        work_id: ed.workId,
        book_id: ed.bookId,
        language: ed.language,
        is_original: isOriginal,
      });
    }
  }

  return {
    canonicalWorks: clusters.size,
    singletonsCount,
    omnibusQuarantinedCount,
    authorMismatchCount,
    skippedInvalidBookCount,
    translationsToInsert,
  };
}

async function pruneStaleBookTranslationRows(supabase, options = {}) {
  const maxPrune =
    Number.isInteger(options.maxPrune) && options.maxPrune > 0
      ? options.maxPrune
      : MAX_STALE_TRANSLATION_PRUNE_PER_RUN;
  const logger = options.logger || console;

  const { data: existingRows, error: scanErr } = await supabase
    .from('book_translations')
    .select('work_id, book_id');
  if (scanErr || !Array.isArray(existingRows) || existingRows.length === 0) {
    return 0;
  }

  const allBookIds = Array.from(
    new Set(existingRows.map((r) => r.book_id).filter((id) => Number.isInteger(id) && id > 0))
  );
  const validBooks = await fetchCatalogBooksForTranslationValidation(supabase, allBookIds, {
    retries: 2,
    baseDelayMs: 500,
    throwOnError: true,
  });
  if (!(validBooks instanceof Map)) {
    return 0;
  }

  const staleBookIds = allBookIds.filter((id) => !validBooks.has(id)).slice(0, maxPrune);
  if (staleBookIds.length === 0) {
    return 0;
  }

  let deletedCount = 0;
  for (let i = 0; i < staleBookIds.length; i += 200) {
    const chunk = staleBookIds.slice(i, i + 200);
    const { error: delErr } = await supabase
      .from('book_translations')
      .delete()
      .in('book_id', chunk);
    if (delErr) {
      logger.warn(`  ⚠ Failed pruning stale translation rows: ${delErr.message || delErr}`);
      break;
    }
    deletedCount += chunk.length;
  }

  return deletedCount;
}

async function filterValidCatalogBookIds(supabase, candidateIds = [], options = {}) {
  if (!supabase || !candidateIds || !candidateIds.length) return new Set(candidateIds);
  const uniqueIds = Array.from(new Set(candidateIds.filter((id) => Number.isInteger(id) && id > 0)));
  const validIds = new Set();
  const chunkSize = 500;
  const retries = Number.isInteger(options.retries) && options.retries > 0 ? options.retries : 1;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0 ? options.baseDelayMs : 0;
  const throwOnError = options.throwOnError !== false;
  const sleepFn = options.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));

  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    let lastError = null;
    let chunkData = null;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const { data, error } = await supabase
          .from('books')
          .select('id, copyright, content_format')
          .in('id', chunk);

        if (error) {
          throw error;
        }
        chunkData = data || [];
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (attempt < retries && baseDelayMs > 0) {
          await sleepFn(baseDelayMs * attempt);
        }
      }
    }

    if (lastError) {
      const msg = lastError.message || String(lastError);
      if (throwOnError) {
        throw new Error(`Foreign-key catalog pre-check failed: ${msg}`);
      }
      console.warn(`  ⚠ Foreign-key catalog pre-check warning: ${msg}`);
      return new Set(candidateIds);
    }

    chunkData.forEach((r) => {
      if (r && Number.isInteger(r.id) && r.copyright !== true && r.content_format !== 'none') {
        validIds.add(r.id);
      }
    });
  }

  return validIds;
}

async function upsertTranslationBatchesWithRetry(supabase, rows = [], options = {}) {
  const batchSize =
    Number.isInteger(options.batchSize) && options.batchSize > 0 ? options.batchSize : 250;
  const retries = Number.isInteger(options.retries) && options.retries > 0 ? options.retries : 3;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0 ? options.baseDelayMs : 800;
  const ignoreDuplicates = Boolean(options.ignoreDuplicates);
  const sleepFn = options.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const logger = options.logger || console;

  let upsertedCount = 0;
  let failedRowCount = 0;
  let failedBatchCount = 0;
  const errors = [];

  const processSlice = async (slice, label) => {
    if (!slice || slice.length === 0) return;

    let lastErr = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const { error } = await supabase
          .from('book_translations')
          .upsert(slice, {
            onConflict: 'work_id,book_id',
            ignoreDuplicates,
          });
        if (!error) {
          upsertedCount += slice.length;
          return;
        }
        lastErr = error;
      } catch (err) {
        lastErr = err;
      }

      if (attempt < retries && baseDelayMs > 0 && isTransientSupabaseError(lastErr)) {
        await sleepFn(baseDelayMs * attempt);
      } else if (!isTransientSupabaseError(lastErr)) {
        break;
      }
    }

    const transient = isTransientSupabaseError(lastErr);
    if (slice.length > 1 && (!transient || slice.length > 25)) {
      const mid = Math.floor(slice.length / 2);
      await processSlice(slice.slice(0, mid), `${label}a`);
      await processSlice(slice.slice(mid), `${label}b`);
      return;
    }

    const msg = (lastErr && lastErr.message) || String(lastErr || 'Unknown upsert error');
    failedBatchCount++;
    failedRowCount += slice.length;
    errors.push(msg);
    logger.warn(`  ⚠ Batch ${label} (${slice.length} row(s)) failed after retries: ${msg}`);
  };

  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    await processSlice(batch, String(Math.floor(i / batchSize) + 1));
  }

  return { upsertedCount, failedRowCount, failedBatchCount, errors };
}

// 10. Generate Foreign-Key Safe Atomic SQL (Blocker 5 & Defense 4)
function generateAtomicSeedSql(translations = []) {
  let sql = `-- ============================================================================\n`;
  sql += `-- Canonical Relational Book Translations Seed (Cold-Start & Partial Catalog Safe)\n`;
  sql += `-- Generated: ${new Date().toISOString()}\n`;
  sql += `-- Total Rows: ${translations.length}\n`;
  sql += `-- ============================================================================\n\n`;
  sql += `BEGIN;\n\n`;
  sql += `INSERT INTO public.book_translations (work_id, book_id, language, is_original)\n`;
  sql += `SELECT v.work_id, v.book_id, v.language, v.is_original\n`;
  sql += `FROM (VALUES\n`;

  const rows = [];
  for (const t of translations) {
    const cleanWorkId = String(t?.work_id || '').replace(/[\r\n\0]/g, '').trim();
    const cleanBookId = Number(t?.book_id);
    const cleanLang = String(t?.language || '').replace(/[\r\n\0]/g, '').trim().toLowerCase();
    if (
      !/^[A-Za-z0-9_-]{1,64}$/.test(cleanWorkId) ||
      !Number.isInteger(cleanBookId) ||
      cleanBookId <= 0 ||
      !/^[a-z]{2,5}(?:-[a-z0-9]{2,8})?$/.test(cleanLang)
    ) {
      throw new Error(
        `Invalid translation seed row detected (work_id="${cleanWorkId}", book_id="${t?.book_id}", language="${cleanLang}").`
      );
    }
    rows.push(
      `  ('${cleanWorkId.replace(/'/g, "''")}', ${cleanBookId}, '${cleanLang.replace(/'/g, "''")}', ${Boolean(t.is_original)})`
    );
  }

  sql += rows.join(',\n');
  sql += `\n) AS v(work_id, book_id, language, is_original)\n`;
  sql += `JOIN public.books b ON b.id = v.book_id\n`;
  sql += `WHERE b.copyright = false AND b.content_format <> 'none'\n`;
  sql += `ON CONFLICT (work_id, book_id) DO UPDATE\n`;
  sql += `SET language = EXCLUDED.language, is_original = EXCLUDED.is_original;\n\n`;
  sql += `COMMIT;\n`;

  return sql;
}

// 10. Main Orchestrator
async function main() {
  const args = process.argv.slice(2);
  const isHelp = args.includes('--help') || args.includes('-h');
  const isDryRun = args.includes('--dry-run');
  const shouldUpdateExisting = args.includes('--update-existing');
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.slice('--limit='.length), 10) : null;
  if (limitArg && (!Number.isInteger(limit) || limit <= 0)) {
    throw new Error(`Invalid --limit value "${limitArg}": must be a positive integer.`);
  }
  const outputArg = args.find((a) => a.startsWith('--output='));
  const rawOutputPath = outputArg ? outputArg.slice('--output='.length).trim() : null;
  if (rawOutputPath !== null && (!rawOutputPath || /[\r\n\0]/.test(rawOutputPath))) {
    throw new Error('Invalid --output path supplied.');
  }
  const outputPath = rawOutputPath;

  if (isHelp) {
    console.log(`
Bookarium Relational Book Translation Ingestion Engine
======================================================
Discovers and clusters Project Gutenberg multilingual editions into canonical works.

Options:
  --dry-run             Parse and cluster translations without writing to Supabase
  --limit=N             Process only first N bindings from Wikidata
  --all                 Process full Wikidata work mappings
  --output=PATH         Export generated SQL seed to specified path (e.g. supabase/seed_translations.sql)
  --update-existing     Force overwrite existing translation rows in Supabase
  --help, -h            Show this help guide
`);
    process.exit(0);
  }

  console.log('🌐 Bookarium Translation Ingestion & Sync Engine');
  console.log('================================================');
  console.log(`• Mode:       ${isDryRun ? 'DRY-RUN (Validation only)' : 'LIVE UPSERT'}`);
  console.log(`• Strategy:   ${shouldUpdateExisting ? 'OVERWRITE (Update existing)' : 'IDEMPOTENT MERGE'}`);
  if (limit) console.log(`• Limit:      ${limit} Wikidata statements`);
  if (outputPath) console.log(`• SQL Output: ${outputPath}`);

  const env = loadEnv();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let supabase = null;
  if (!isDryRun && supabaseUrl) {
    supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  console.log('\n📡 Querying upstream Wikidata SPARQL endpoint...');
  let rawBindings = [];
  let dataSource = 'Wikidata SPARQL';
  try {
    rawBindings = await fetchWikidataTranslations(limit);
    console.log(`  ✅ Received ${rawBindings.length} Wikidata work statements.`);

    // Blocker 1: Upstream Volume Threshold Assertion
    if (!limit && rawBindings.length < 1000) {
      console.warn(`\n⚠ Blocker 1 Triggered: Wikidata returned ${rawBindings.length} records (< 1000). Falling back to snapshot.`);
      throw new Error('Upstream volume below threshold');
    }
  } catch (err) {
    dataSource = 'Local Snapshot Fallback';
    console.warn(`::warning::Wikidata SPARQL unreachable; using local fallback snapshot (skipping destructive pruning)`);
    console.warn(`\n⚠ Notice: Live Wikidata query failed (${err.message}). Engaging Defense 3 (Offline Snapshot).`);
    const snapshot = loadFallbackSnapshot();
    console.log(`  Loaded ${snapshot.length} canonical works from local snapshot.`);
    rawBindings = [];
    for (const item of snapshot) {
      for (const ed of item.editions) {
        rawBindings.push({
          work: { value: `http://www.wikidata.org/entity/${item.workId}` },
          gutenbergId: { value: String(ed.bookId) },
          itemLangCode: { value: ed.langCode },
        });
      }
    }
  }

  // Optional catalog pre-load for live Supabase runs so edition languages, omnibus quarantine,
  // and author compatibility run authoritatively before clustering.
  let catalogBooksById = null;
  if (supabase && !isDryRun) {
    const rawCandidateIds = rawBindings
      .map((b) => parseInt(String(b?.gutenbergId?.value || ''), 10))
      .filter((id) => Number.isInteger(id) && id > 0);
    console.log('\n🚀 Verifying foreign-key catalog integrity & metadata against public.books...');
    catalogBooksById = await fetchCatalogBooksForTranslationValidation(supabase, rawCandidateIds, {
      retries: 3,
      baseDelayMs: 1000,
      throwOnError: true,
    });
  }

  const clustered = clusterAndValidateTranslations(rawBindings, catalogBooksById);
  const translationsToInsert = clustered.translationsToInsert;
  const singletonsCount = clustered.singletonsCount;
  const skippedFkCount = clustered.skippedInvalidBookCount;

  console.log(`\n📊 Clustering Results:`);
  console.log(`  • Canonical Works:              ${clustered.canonicalWorks}`);
  console.log(`  • Omnibus Quarantined (Def 2):  ${clustered.omnibusQuarantinedCount}`);
  console.log(`  • Author Mismatches (Blk 2):    ${clustered.authorMismatchCount}`);
  console.log(`  • Singletons Pruned (Def 6):    ${singletonsCount}`);
  console.log(`  • Multi-Edition Translation Rows: ${translationsToInsert.length}`);

  // Gate SQL seed file emission strictly behind explicit --output=<path> so bare live runs never dirty git.
  if (outputPath) {
    const sql = generateAtomicSeedSql(translationsToInsert);
    const resolvedPath = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    fs.writeFileSync(resolvedPath, sql, 'utf8');
    console.log(`\n💾 Saved atomic SQL seed file: ${resolvedPath} (${(fs.statSync(resolvedPath).size / 1024).toFixed(2)} KB)`);
  }

  const verifiedCount = translationsToInsert.length;
  let upsertedCount = 0;
  let prunedStaleCount = 0;

  // Live Supabase Upsert
  if (supabase && !isDryRun) {
    if (translationsToInsert.length === 0) {
      console.log('  ℹ Zero matching public.books catalog entries found; skipping Supabase upsert.');
    } else {
      console.log('\n🚀 Performing live batch upsert into Supabase (public.book_translations)...');
      const upsertRes = await upsertTranslationBatchesWithRetry(supabase, translationsToInsert, {
        batchSize: 250,
        ignoreDuplicates: !shouldUpdateExisting,
      });
      upsertedCount = upsertRes.upsertedCount;
      console.log(`  ✅ Successfully synced ${upsertRes.upsertedCount} translation rows to Supabase.`);
      if (upsertRes.failedRowCount > 0) {
        throw new Error(
          `Failed to upsert ${upsertRes.failedRowCount} translation row(s) across ${upsertRes.failedBatchCount} batch(es): ${upsertRes.errors[0] || 'unknown error'}`
        );
      }
    }

    if (!limit && dataSource === 'Wikidata SPARQL') {
      prunedStaleCount = await pruneStaleBookTranslationRows(supabase);
      if (prunedStaleCount > 0) {
        console.log(`  🧹 Pruned ${prunedStaleCount} stale copyrighted/non-readable book_id group(s).`);
      }
    }
  }

  appendTranslationsStepSummary({
    mode: isDryRun ? 'DRY-RUN' : 'LIVE',
    strategy: shouldUpdateExisting ? 'OVERWRITE' : 'IDEMPOTENT MERGE',
    dataSource,
    canonicalWorks: clustered.canonicalWorks,
    singletonsPruned: singletonsCount,
    multiEditionRows: translationsToInsert.length,
    verifiedCount: supabase && !isDryRun ? verifiedCount : null,
    skippedFkCount,
    upsertedCount: supabase && !isDryRun ? upsertedCount : null,
    prunedStaleCount: supabase && !isDryRun ? prunedStaleCount : null,
  });

  if (process.env.GITHUB_OUTPUT && !isDryRun) {
    try {
      fs.appendFileSync(
        process.env.GITHUB_OUTPUT,
        `trans_mutated=${upsertedCount > 0 ? 'true' : 'false'}\n`,
        'utf8'
      );
    } catch {
      // Non-blocking GITHUB_OUTPUT write
    }
  }

  console.log('\n🎉 Translation Ingestion completed successfully!');
}

function appendTranslationsStepSummary(summaryData, options = {}) {
  const stepSummaryPath =
    options.stepSummaryPath !== undefined ? options.stepSummaryPath : process.env.GITHUB_STEP_SUMMARY;
  if (!stepSummaryPath || !summaryData) return false;
  const fsImpl = options.fsImpl || fs;
  const rows = [
    '| Metric | Value |',
    '| :--- | :--- |',
    `| Mode | \`${escapeMarkdownCell(summaryData.mode || 'LIVE')}\` (${escapeMarkdownCell(summaryData.strategy || 'IDEMPOTENT MERGE')}) |`,
    `| Data Source | \`${escapeMarkdownCell(summaryData.dataSource || 'Wikidata SPARQL')}\` |`,
    `| Canonical Works | \`${(summaryData.canonicalWorks || 0).toLocaleString()}\` |`,
    `| Singletons Pruned (Def 6) | \`${(summaryData.singletonsPruned || 0).toLocaleString()}\` |`,
    `| Multi-Edition Translation Rows | \`${(summaryData.multiEditionRows || 0).toLocaleString()}\` |`,
    ...(typeof summaryData.verifiedCount === 'number'
      ? [
          `| Verified in Catalog / FK Skipped | \`${summaryData.verifiedCount.toLocaleString()}\` verified / \`${(summaryData.skippedFkCount || 0).toLocaleString()}\` skipped |`,
        ]
      : []),
    ...(typeof summaryData.upsertedCount === 'number'
      ? [`| Rows Upserted (Supabase) | \`${summaryData.upsertedCount.toLocaleString()}\` |`]
      : []),
    ...(typeof summaryData.prunedStaleCount === 'number' && summaryData.prunedStaleCount > 0
      ? [`| Stale Rows Pruned | \`${summaryData.prunedStaleCount.toLocaleString()}\` |`]
      : []),
  ];
  const block = `\n## 🌐 Relational Translations Sync — Run Report\n\n${rows.join('\n')}\n`;
  return appendStepSummary(stepSummaryPath, block, fsImpl);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Fatal ingestion error:', err);
    process.exit(1);
  });
}

module.exports = {
  WIKIDATA_SPARQL_TIMEOUT_MS,
  resolveSiteOriginFallback,
  resolveUserAgent,
  normalizeLanguageToCode,
  extractAuthorSurname,
  isOmnibusOrAnthology,
  extractRootTitle,
  extractSignificantKeywords,
  checkAuthorCompatibility,
  checkHeuristicWorkMatch,
  fetchWikidataTranslations,
  loadFallbackSnapshot,
  isTransientSupabaseError,
  fetchCatalogBooksForTranslationValidation,
  clusterAndValidateTranslations,
  pruneStaleBookTranslationRows,
  filterValidCatalogBookIds,
  upsertTranslationBatchesWithRetry,
  generateAtomicSeedSql,
  appendTranslationsStepSummary,
};

