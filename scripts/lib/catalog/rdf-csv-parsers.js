/**
 * @module scripts/lib/catalog/rdf-csv-parsers
 * @scope Streaming Project Gutenberg CSV/RDF archive parsers and contributor/format normalizers extracted from `scripts/sync-gutenberg-catalog.js`: `MAX_RDF_UNCOMPRESSED_BYTES`, `MAX_RDF_LINE_BYTES`, `MAX_CSV_UNCOMPRESSED_BYTES`, `parseYear`, `parseContributors`, `normalizeCsvRow`, `isRdfCopyrightedNotice`, `resolveEffectiveBookFormat`, `parseRdfCatalogSignalsStream`, `parseRdfDownloadCountsStream`, `isFileLeadingBytesHtml`, `computeFileSha256Hex`, `parseCsvStreamRecords`, `parseRdfArchiveFile`, `parseCsvArchiveFile`.
 * @invariant Leaf module with zero sibling imports and zero `exec`/`execSync` (spawns `tar` strictly with `{ shell: false }`); enforces `MAX_RDF_UNCOMPRESSED_BYTES`, `MAX_RDF_LINE_BYTES`, and `MAX_CSV_UNCOMPRESSED_BYTES` streaming caps, HTML outage leading-byte rejection, wire SHA-256 verification, and fail-closed public-domain `isRdfCopyrightedNotice` clearance (rejecting negated public-domain and mixed copyright assertions).
 * @rationale Isolates pure archive/stream parsing from feed acquisition, Supabase diff/upsert orchestration, and CLI entrypoints for fast hermetic testing and clarity.
 * @adr ADR-040, ADR-073, ADR-080, ADR-083, ADR-084, ADR-085, ADR-087, ADR-089
 */

const crypto = require('crypto');
const fs = require('fs');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { computeLifespanBounds } = require('../cli-common');
const { MAX_R2_BOOK_BYTES, MAX_R2_ARCHIVE_BYTES } = require('../r2-sigv4');

function parseYear(val) {
  if (!val) return null;
  const clean = val.replace('?', '').trim();
  const isBce = clean.toUpperCase().includes('BCE');
  const num = parseInt(clean, 10);
  if (!Number.isInteger(num) || isNaN(num)) return null;
  return isBce ? -num : num;
}

function parseContributors(rawString) {
  if (!rawString || !rawString.trim()) return { authors: [], translators: [] };

  const parts = rawString.split(';').map((s) => s.trim()).filter(Boolean);
  const authors = [];
  const translators = [];

  for (let str of parts) {
    let isTranslator = false;
    let isNonAuthor = false;
    const roleMatch = str.match(/\s*\[([^\]]+)\]\s*$/);
    if (roleMatch) {
      const role = roleMatch[1].trim().toLowerCase();
      str = str.substring(0, str.length - roleMatch[0].length).trim();
      if (role.includes('translator')) {
        isTranslator = true;
      } else if (
        role.includes('illustrator') ||
        role.includes('photographer') ||
        role.includes('engraver') ||
        role.includes('artist') ||
        role.includes('decorator') ||
        role.includes('calligrapher')
      ) {
        isNonAuthor = true;
      }
    }

    let name = str;
    let birth_year = null;
    let death_year = null;

    // 1. Full span: ", 1775-1817" or ", 428? BCE-348? BCE"
    const spanMatch = str.match(/,\s*(\d{1,4}\??(?:\s*BCE)?)\s*-\s*(\d{1,4}\??(?:\s*BCE)?)$/i);
    if (spanMatch) {
      name = str.substring(0, str.length - spanMatch[0].length).trim();
      birth_year = parseYear(spanMatch[1]);
      death_year = parseYear(spanMatch[2]);
    } else {
      // 2. Death only: ", d. 1920", ", died 1920", ", -1920"
      const deathMatch = str.match(/,\s*(?:d\.|died|-)\s*(\d{1,4}\??(?:\s*BCE)?)$/i);
      if (deathMatch) {
        name = str.substring(0, str.length - deathMatch[0].length).trim();
        death_year = parseYear(deathMatch[1]);
      } else {
        // 3. Birth only: ", b. 1850", ", born 1850", ", 1850-"
        const birthMatch = str.match(/,\s*(?:(?:b\.|born)\s*(\d{1,4}\??(?:\s*BCE)?)|(\d{1,4}\??(?:\s*BCE)?)\s*-)$/i);
        if (birthMatch) {
          name = str.substring(0, str.length - birthMatch[0].length).trim();
          birth_year = parseYear(birthMatch[1] || birthMatch[2]);
        }
      }
    }

    const person = {
      name,
      birth_year: Number.isInteger(birth_year) ? birth_year : null,
      death_year: Number.isInteger(death_year) ? death_year : null,
    };

    if (isTranslator) {
      translators.push(person);
    } else if (!isNonAuthor) {
      authors.push(person);
    }
  }

  return { authors, translators };
}

function normalizeCsvRow(row, rdfSignalsOrCountsMap = null, cachedBook = null) {
  if (!row || row.length < 5) return null;

  const id = parseInt(row[0], 10);
  if (!Number.isInteger(id) || id <= 0) return null;

  const type = (row[1] || '').trim();
  if (type !== 'Text') return null; // Only ingest readable texts, skip audio/sheet music

  const title = (row[3] || '').replace(/\s+/g, ' ').trim();
  if (!title) return null;

  const rawLanguages = (row[4] || 'en').split(';').map((l) => l.trim().toLowerCase()).filter(Boolean);
  const languages = rawLanguages.length > 0 ? rawLanguages : ['en'];

  const { authors, translators } = parseContributors(row[5]);
  const { maxDeath, minBirth } = computeLifespanBounds(authors, translators);

  const subjects = (row[6] || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const bookshelves = (row[8] || '')
    .split(';')
    .map((b) => b.trim())
    .filter(Boolean);

  let downloadCountsMap = null;
  let copyrightedIdsSet = null;
  let predictedFormatsMap = null;
  let pgFormatsMap = null;
  let r2FormatMap = null;
  let r2OversizedSet = null;
  let r2UnrecoverableSet = null;
  if (rdfSignalsOrCountsMap instanceof Map) {
    downloadCountsMap = rdfSignalsOrCountsMap;
  } else if (rdfSignalsOrCountsMap && typeof rdfSignalsOrCountsMap === 'object') {
    if (rdfSignalsOrCountsMap.downloadCounts instanceof Map) {
      downloadCountsMap = rdfSignalsOrCountsMap.downloadCounts;
    }
    if (rdfSignalsOrCountsMap.copyrightedIds instanceof Set) {
      copyrightedIdsSet = rdfSignalsOrCountsMap.copyrightedIds;
    }
    if (rdfSignalsOrCountsMap.predictedFormats instanceof Map) {
      predictedFormatsMap = rdfSignalsOrCountsMap.predictedFormats;
    }
    if (rdfSignalsOrCountsMap.pgFormatsById instanceof Map) {
      pgFormatsMap = rdfSignalsOrCountsMap.pgFormatsById;
    }
    if (rdfSignalsOrCountsMap.r2Formats instanceof Map) {
      r2FormatMap = rdfSignalsOrCountsMap.r2Formats;
    }
    if (rdfSignalsOrCountsMap.r2OversizedIds instanceof Set) {
      r2OversizedSet = rdfSignalsOrCountsMap.r2OversizedIds;
    }
    if (rdfSignalsOrCountsMap.r2UnrecoverableIds instanceof Set) {
      r2UnrecoverableSet = rdfSignalsOrCountsMap.r2UnrecoverableIds;
    }
  }

  const isCopyrighted =
    copyrightedIdsSet instanceof Set
      ? copyrightedIdsSet.has(id)
      : Boolean(cachedBook && cachedBook.copyright === true);

  const pgFormats =
    pgFormatsMap instanceof Map && pgFormatsMap.has(id)
      ? pgFormatsMap.get(id)
      : Array.isArray(cachedBook?.pg_formats)
        ? cachedBook.pg_formats
        : null;

  const contentFormat = resolveEffectiveBookFormat({
    rdfFormat: predictedFormatsMap instanceof Map ? predictedFormatsMap.get(id) || null : null,
    pgFormats,
    r2Format: r2FormatMap instanceof Map ? r2FormatMap.get(id) || null : null,
    r2Oversized: r2OversizedSet instanceof Set ? r2OversizedSet.has(id) : false,
    r2Unrecoverable: r2UnrecoverableSet instanceof Set ? r2UnrecoverableSet.has(id) : false,
    cachedFormat: cachedBook?.content_format || null,
    formatOptions: arguments[3] || null,
  });

  const record = {
    id,
    title,
    authors,
    translators,
    subjects,
    bookshelves,
    languages,
    copyright: isCopyrighted,
    max_author_death_year: maxDeath,
    min_author_birth_year: minBirth,
    content_format: contentFormat,
  };
  if (Array.isArray(pgFormats)) {
    Object.defineProperty(record, '_pgFormats', {
      value: pgFormats,
      enumerable: false,
      configurable: true,
    });
  }

  if (downloadCountsMap instanceof Map && downloadCountsMap.size > 0) {
    const rawCount = downloadCountsMap.get(id);
    record.download_count = typeof rawCount === 'number' && rawCount >= 0 ? rawCount : 0;
  } else if (typeof cachedBook?.download_count === 'number' && cachedBook.download_count >= 0) {
    record.download_count = cachedBook.download_count;
  }

  return record;
}

function isRdfCopyrightedNotice(rawRightsText) {
  if (!rawRightsText || typeof rawRightsText !== 'string') return false;
  const normalized = rawRightsText.replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  // Fail-closed allowlist: reject negated public-domain wording and mixed copyright assertions first
  // using linear-time, lookbehind-free patterns before requiring explicit public-domain wording.
  if (
    /\b(?:not|no\s+longer|never|outside|excluded\s+from)\s+(?:in\s+)?(?:the\s+)?public\s+domain\b/i.test(
      normalized
    )
  ) {
    return true;
  }
  const withoutNonCopyright = normalized.replace(/\b(?:not|no)\s+copyrighted?\b/gi, ' ');
  if (
    /\bcopyrighted\b|\bcopyright\s+(?:\d{4}|by\b|holder\b|notice\b|protected\b|reserved\b|in\b)/i.test(
      withoutNonCopyright
    )
  ) {
    return true;
  }
  return !/\b(?:public\s+domain|not\s+copyrighted)\b/i.test(normalized);
}

function resolveEffectiveBookFormat({
  rdfFormat = null,
  pgFormats = null,
  r2Format = null,
  r2Oversized = false,
  r2Unrecoverable = false,
  cachedFormat = null,
  formatOptions = null,
} = {}) {
  const formatsSet =
    formatOptions?.formats instanceof Set ? formatOptions.formats : new Set(['txt']);
  const autoFallback = formatOptions?.autoFallback !== false;
  const explicitRichRequested = formatsSet.has('epub') || formatsSet.has('html_zip');
  const allowTxt = formatsSet.has('txt');
  const allowEpub = formatsSet.has('epub') || (!explicitRichRequested && autoFallback && allowTxt);
  const allowHtmlZip =
    formatsSet.has('html_zip') || (!explicitRichRequested && autoFallback && allowTxt);

  const isAllowed = (fmt) => {
    if (fmt === 'txt') return allowTxt && !r2Oversized;
    if (fmt === 'epub') return allowEpub;
    if (fmt === 'html_zip') return allowHtmlZip;
    return false;
  };

  if (r2Format && isAllowed(r2Format)) return r2Format;
  if (r2Unrecoverable) return 'none';

  if (rdfFormat) {
    if (rdfFormat === 'none') return 'none';
    if (isAllowed(rdfFormat)) return rdfFormat;
    if (Array.isArray(pgFormats)) {
      if (!r2Oversized && allowTxt && pgFormats.includes('txt')) return 'txt';
      if (allowEpub && pgFormats.includes('epub')) return 'epub';
      if (allowHtmlZip && pgFormats.includes('html_zip')) return 'html_zip';
      return 'none';
    }
    return 'none';
  }

  if (cachedFormat && (cachedFormat === 'none' || isAllowed(cachedFormat))) {
    return cachedFormat;
  }

  return allowTxt ? 'txt' : 'none';
}

function parseRdfCatalogSignalsStream(readableStream, onProgress = null, options = {}) {
  return new Promise((resolve, reject) => {
    const countsMap = new Map();
    const copyrightedIds = new Set();
    const predictedFormats = new Map();
    const pgFormatsById = new Map();
    const maxUncompressedBytes =
      typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
        ? options.maxUncompressedBytes
        : MAX_RDF_UNCOMPRESSED_BYTES;
    const maxLineBytes =
      typeof options.maxLineBytes === 'number' && options.maxLineBytes > 0
        ? options.maxLineBytes
        : MAX_RDF_LINE_BYTES;
    let totalStreamBytes = 0;
    let settled = false;
    const safeReject = (err) => {
      if (settled) return;
      settled = true;
      if (readableStream && typeof readableStream.destroy === 'function') {
        try {
          readableStream.destroy(err);
        } catch {
          // Ignore stream destroy error
        }
      }
      reject(err);
    };
    const safeResolve = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let currentBookId = null;
    let activeRightsCapture = null;
    let currentBookHasFileEntries = false;
    let currentBookCandidates = null;
    let inFileBlock = false;
    let fileAbout = '';
    let fileExtent = null;
    let fileMimes = [];
    let remainder = '';

    const ebookTagRegex = /<pgterms:ebook\s+rdf:about="ebooks\/(\d+)"/i;
    const downloadsTagRegex = /<pgterms:downloads[^>]*>(\d+)<\/pgterms:downloads>/i;
    const inlineRightsRegex = /<dcterms:rights[^>]*>([\s\S]*?)<\/dcterms:rights>/i;
    const openRightsRegex = /<dcterms:rights[^>]*>([\s\S]*)$/i;
    const closeRightsRegex = /<\/dcterms:rights>/i;
    const fileOpenRegex = /<pgterms:file\b[^>]*rdf:about="([^"]*)"/i;
    const extentRegex = /<dcterms:extent[^>]*>(\d+)<\/dcterms:extent>/i;
    const rdfValueRegex = /<rdf:value[^>]*>([^<]+)<\/rdf:value>/i;

    const finalizeFileBlock = () => {
      if (!inFileBlock || !currentBookCandidates) return;
      const mimeLower = fileMimes.map((m) => m.toLowerCase());
      const aboutLower = fileAbout.toLowerCase();
      if (
        mimeLower.some((m) => m.startsWith('text/plain')) ||
        /\.txt(?:\.utf-?8)?$/i.test(aboutLower)
      ) {
        currentBookCandidates.hasTxt = true;
        if (fileExtent === null || fileExtent <= MAX_R2_BOOK_BYTES) {
          currentBookCandidates.txtWithinCap = true;
        }
      } else if (
        mimeLower.some((m) => m.startsWith('application/epub+zip')) ||
        aboutLower.endsWith('.epub')
      ) {
        currentBookCandidates.hasEpub = true;
        if (fileExtent === null || fileExtent <= MAX_R2_ARCHIVE_BYTES) {
          currentBookCandidates.epubWithinCap = true;
        }
      } else if (
        mimeLower.some((m) => m.startsWith('text/html')) ||
        /-h\.zip$/i.test(aboutLower)
      ) {
        currentBookCandidates.hasHtmlZip = true;
        if (fileExtent === null || fileExtent <= MAX_R2_ARCHIVE_BYTES) {
          currentBookCandidates.htmlZipWithinCap = true;
        }
      }
      inFileBlock = false;
      fileAbout = '';
      fileExtent = null;
      fileMimes = [];
    };

    const finalizeEbookFormats = () => {
      if (currentBookId === null || !currentBookHasFileEntries || !currentBookCandidates) return;
      const pgFormats = [];
      if (currentBookCandidates.hasTxt) pgFormats.push('txt');
      if (currentBookCandidates.hasEpub) pgFormats.push('epub');
      if (currentBookCandidates.hasHtmlZip) pgFormats.push('html_zip');
      pgFormatsById.set(currentBookId, pgFormats);

      if (currentBookCandidates.txtWithinCap) {
        predictedFormats.set(currentBookId, 'txt');
      } else if (currentBookCandidates.epubWithinCap) {
        predictedFormats.set(currentBookId, 'epub');
      } else if (currentBookCandidates.htmlZipWithinCap) {
        predictedFormats.set(currentBookId, 'html_zip');
      } else {
        predictedFormats.set(currentBookId, 'none');
      }
    };

    const processLine = (line) => {
      const ebookMatch = line.match(ebookTagRegex);
      if (ebookMatch) {
        const parsedId = parseInt(ebookMatch[1], 10);
        currentBookId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
        activeRightsCapture = null;
        currentBookHasFileEntries = false;
        currentBookCandidates = {
          hasTxt: false,
          hasEpub: false,
          hasHtmlZip: false,
          txtWithinCap: false,
          epubWithinCap: false,
          htmlZipWithinCap: false,
        };
        inFileBlock = false;
        fileAbout = '';
        fileExtent = null;
        fileMimes = [];
      }

      if (currentBookId !== null) {
        const dlMatch = line.match(downloadsTagRegex);
        if (dlMatch) {
          const parsedCount = parseInt(dlMatch[1], 10);
          if (Number.isInteger(parsedCount) && parsedCount >= 0) {
            countsMap.set(currentBookId, parsedCount);
            if (typeof onProgress === 'function' && countsMap.size % 500 === 0) {
              onProgress(countsMap.size);
            }
          }
        }

        const fileOpenMatch = line.match(fileOpenRegex);
        if (fileOpenMatch) {
          currentBookHasFileEntries = true;
          inFileBlock = true;
          fileAbout = fileOpenMatch[1] || '';
          fileExtent = null;
          fileMimes = [];
        }
        if (inFileBlock) {
          const extMatch = line.match(extentRegex);
          if (extMatch) {
            const parsedExt = parseInt(extMatch[1], 10);
            if (Number.isInteger(parsedExt) && parsedExt >= 0) {
              fileExtent = parsedExt;
            }
          }
          const mimeMatch = line.match(rdfValueRegex);
          if (mimeMatch && mimeMatch[1] && fileMimes.length < 32) {
            fileMimes.push(mimeMatch[1].trim());
          }
          if (line.includes('</pgterms:file>')) {
            finalizeFileBlock();
          }
        }

        if (activeRightsCapture !== null) {
          const closeMatch = line.match(closeRightsRegex);
          if (closeMatch) {
            const fullRights = `${activeRightsCapture} ${line.slice(0, closeMatch.index)}`;
            activeRightsCapture = null;
            if (isRdfCopyrightedNotice(fullRights)) {
              copyrightedIds.add(currentBookId);
            }
          } else if (activeRightsCapture.length < 4096) {
            activeRightsCapture = `${activeRightsCapture} ${line}`;
          }
        } else {
          const inlineRightsMatch = line.match(inlineRightsRegex);
          if (inlineRightsMatch) {
            if (isRdfCopyrightedNotice(inlineRightsMatch[1])) {
              copyrightedIds.add(currentBookId);
            }
          } else {
            const openRightsMatch = line.match(openRightsRegex);
            if (openRightsMatch) {
              activeRightsCapture = openRightsMatch[1];
            }
          }
        }
      }

      if (line.includes('</pgterms:ebook>')) {
        finalizeFileBlock();
        finalizeEbookFormats();
        currentBookId = null;
        activeRightsCapture = null;
        currentBookCandidates = null;
      }
    };

    readableStream.on('data', (chunk) => {
      if (settled) return;
      const chunkByteLen = Buffer.isBuffer(chunk) ? chunk.byteLength : Buffer.byteLength(String(chunk), 'utf8');
      totalStreamBytes += chunkByteLen;
      if (totalStreamBytes > maxUncompressedBytes) {
        safeReject(
          new Error(`RDF archive exceeded maximum uncompressed size (${maxUncompressedBytes} bytes).`)
        );
        return;
      }
      const chunkStr = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      if (remainder.length + chunkStr.length > maxLineBytes && !chunkStr.includes('\n')) {
        safeReject(
          new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
        );
        return;
      }
      const text = remainder + chunkStr;
      const lines = text.split('\n');
      remainder = lines.pop() || '';
      if (remainder.length > maxLineBytes) {
        safeReject(
          new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
        );
        return;
      }
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].length > maxLineBytes) {
          safeReject(
            new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
          );
          return;
        }
        processLine(lines[i]);
      }
    });

    readableStream.on('end', () => {
      if (settled) return;
      if (remainder) {
        if (remainder.length > maxLineBytes) {
          safeReject(
            new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
          );
          return;
        }
        processLine(remainder);
        remainder = '';
      }
      safeResolve({
        downloadCounts: countsMap,
        copyrightedIds,
        predictedFormats,
        pgFormatsById,
      });
    });

    readableStream.on('error', safeReject);
  });
}

async function parseRdfDownloadCountsStream(readableStream, onProgress = null) {
  const { downloadCounts } = await parseRdfCatalogSignalsStream(readableStream, onProgress);
  return downloadCounts;
}

function isFileLeadingBytesHtml(filePath) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, buf, 0, 512, 0);
    if (bytesRead <= 0) return false;
    const prefix = buf.subarray(0, bytesRead).toString('utf8').trimStart().toLowerCase();
    return prefix.startsWith('<!doctype') || prefix.startsWith('<html');
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close cleanup failure
      }
    }
  }
}

function computeFileSha256Hex(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('end', () => resolve(hash.digest('hex')));
    stream.once('error', reject);
  });
}

function parseCsvStreamRecords(gunzipStream, onRecord, options = {}) {
  return new Promise((resolve, reject) => {
    let inQuotes = false;
    let currentField = '';
    let currentRow = [];
    let isHeader = true;
    const parsedRows = [];
    let settled = false;

    const safeReject = (err) => {
      if (settled) return;
      settled = true;
      if (typeof options.onAbortCleanup === 'function') {
        options.onAbortCleanup();
      }
      reject(err);
    };

    gunzipStream.on('data', (chunk) => {
      const str = chunk.toString('utf8');
      for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (char === '"') {
          if (inQuotes && str[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (char === ',' && !inQuotes) {
          currentRow.push(currentField);
          currentField = '';
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
          if (char === '\r' && str[i + 1] === '\n') {
            i++;
          }
          if (currentRow.length > 0 || currentField.length > 0) {
            currentRow.push(currentField);
            currentField = '';
            if (isHeader) {
              isHeader = false;
            } else {
              parsedRows.push(currentRow);
            }
            currentRow = [];
          }
        } else {
          currentField += char;
        }
      }
    });

    gunzipStream.on('end', async () => {
      const truncationErr =
        typeof options.getTruncationError === 'function' ? options.getTruncationError() : null;
      if (truncationErr) {
        safeReject(truncationErr);
        return;
      }
      if (currentRow.length > 0 || currentField.length > 0) {
        currentRow.push(currentField);
        if (!isHeader) {
          parsedRows.push(currentRow);
        }
      }
      try {
        for (let i = 0; i < parsedRows.length; i++) {
          if (typeof options.shouldStop === 'function' && options.shouldStop()) {
            break;
          }
          const row = parsedRows[i];
          parsedRows[i] = null;
          await onRecord(row);
        }
        if (!settled) {
          settled = true;
          resolve(
            typeof options.buildMetadata === 'function' ? options.buildMetadata() : { downloadedBytes: 0 }
          );
        }
      } catch (err) {
        safeReject(err);
      }
    });

    gunzipStream.once('error', safeReject);
  });
}

const MAX_RDF_UNCOMPRESSED_BYTES = 6 * 1024 * 1024 * 1024;

const MAX_RDF_LINE_BYTES = 2 * 1024 * 1024;

function parseRdfArchiveFile(rdfFilePath, options = {}) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(rdfFilePath) || fs.statSync(rdfFilePath).size === 0) {
      reject(new Error('RDF archive file is empty or missing'));
      return;
    }
    if (isFileLeadingBytesHtml(rdfFilePath)) {
      reject(new Error('RDF archive file contains HTML outage markup instead of bzip2 data'));
      return;
    }

    const totalBytes = fs.statSync(rdfFilePath).size;
    const maxUncompressedBytes =
      typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
        ? options.maxUncompressedBytes
        : MAX_RDF_UNCOMPRESSED_BYTES;
    const maxLineBytes =
      typeof options.maxLineBytes === 'number' && options.maxLineBytes > 0
        ? options.maxLineBytes
        : MAX_RDF_LINE_BYTES;
    const tarProc = (options.spawnFn || spawn)('tar', ['-xOjf', rdfFilePath], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let tarStderr = '';
    tarProc.stderr.on('data', (d) => {
      if (tarStderr.length < 1024) {
        tarStderr += d.toString('utf8');
      }
    });

    const tarExitPromise = new Promise((resolveClose, rejectClose) => {
      tarProc.once('close', (code) => resolveClose(code));
      tarProc.once('error', rejectClose);
    });

    Promise.all([
      parseRdfCatalogSignalsStream(
        tarProc.stdout,
        (count) => {
          if (typeof options.onProgress === 'function') {
            options.onProgress(count, totalBytes, totalBytes);
          }
        },
        { maxUncompressedBytes, maxLineBytes }
      ).catch((streamErr) => {
        try {
          tarProc.kill();
        } catch {
          // Ignore tar kill failure
        }
        throw streamErr;
      }),
      tarExitPromise,
    ])
      .then(([signals, code]) => {
        if (code !== 0) {
          reject(new Error(`tar exited with code ${code}: ${tarStderr.trim() || 'unknown error'}`));
          return;
        }
        if (typeof options.onProgress === 'function') {
          options.onProgress(signals.downloadCounts.size, totalBytes, totalBytes);
        }
        resolve({ ...signals, downloadedBytes: totalBytes });
      })
      .catch((err) => {
        try {
          tarProc.kill();
        } catch {
          // Ignore tar kill failure
        }
        reject(err);
      });
  });
}

const MAX_CSV_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;

async function parseCsvArchiveFile(csvFilePath, onRecord, options = {}) {
  if (!fs.existsSync(csvFilePath) || fs.statSync(csvFilePath).size === 0) {
    throw new Error('CSV catalog archive file is empty or missing');
  }
  if (isFileLeadingBytesHtml(csvFilePath)) {
    throw new Error('CSV catalog archive file contains HTML outage markup instead of gzip data');
  }
  const downloadedBytes = fs.statSync(csvFilePath).size;
  const maxUncompressedBytes =
    typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
      ? options.maxUncompressedBytes
      : MAX_CSV_UNCOMPRESSED_BYTES;
  const fileStream = fs.createReadStream(csvFilePath);
  const gunzip = zlib.createGunzip();
  let decompressedBytes = 0;
  gunzip.on('data', (chunk) => {
    decompressedBytes += chunk.byteLength;
    if (decompressedBytes > maxUncompressedBytes) {
      const bombErr = new Error(
        `CSV archive exceeded maximum uncompressed size (${maxUncompressedBytes} bytes).`
      );
      fileStream.destroy(bombErr);
      gunzip.destroy(bombErr);
    }
  });
  fileStream.once('error', (err) => gunzip.destroy(err));
  fileStream.pipe(gunzip);

  return parseCsvStreamRecords(gunzip, onRecord, {
    shouldStop: options.shouldStop,
    onAbortCleanup: () => {
      gunzip.destroy();
      fileStream.destroy();
    },
    buildMetadata: () => ({ downloadedBytes }),
  });
}

module.exports = {
  MAX_RDF_UNCOMPRESSED_BYTES,
  MAX_RDF_LINE_BYTES,
  MAX_CSV_UNCOMPRESSED_BYTES,
  parseYear,
  parseContributors,
  normalizeCsvRow,
  isRdfCopyrightedNotice,
  resolveEffectiveBookFormat,
  parseRdfCatalogSignalsStream,
  parseRdfDownloadCountsStream,
  isFileLeadingBytesHtml,
  computeFileSha256Hex,
  parseCsvStreamRecords,
  parseRdfArchiveFile,
  parseCsvArchiveFile,
};
