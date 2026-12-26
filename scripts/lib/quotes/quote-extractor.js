/**
 * @module scripts/lib/quotes/quote-extractor
 * @scope Pure text boilerplate stripping, quote wrapping, spread extraction, sentinel building, deduplication, and SQL seed generation extracted from `scripts/sync-featured-quotes.js`: `stripBoilerplateAndSplitParagraphs`, `wrapCleanQuote`, `extractBookQuoteSpreads`, `buildSentinelQuoteSpread`, `mergeDistinctQuoteSpreads`, `buildSqlQuoteSeedStatement`.
 * @invariant Pure zero-dependency leaf module with zero network, filesystem, or `child_process` access; preserves 1-item sentinel fallback (`buildSentinelQuoteSpread`) when unabridged text yields zero extractable spreads.
 * @rationale Isolates deterministic prose parsing and quote formatting logic for ultra-fast unit testing without Supabase or R2 fixtures.
 * @adr ADR-074, ADR-080, ADR-083, ADR-084
 */

/**
 * Strips Project Gutenberg boilerplate headers/footers and extracts clean narrative paragraphs.
 */
function stripBoilerplateAndSplitParagraphs(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];

  let body = rawText.replace(/\r\n/g, '\n');
  const startMatch = body.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (startMatch && typeof startMatch.index === 'number') {
    body = body.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = body.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (endMatch && typeof endMatch.index === 'number') {
    body = body.slice(0, endMatch.index);
  }

  return body
    .split(/\n\s*\n+/)
    .map((p) =>
      p
        .replace(
          /^\s*(?:(?:CHAPTER|Chapter|BOOK|Book|ACT|Act|SCENE|Scene|CANTO|Canto|PART|Part|LETTER|Letter|STAVE|Stave)\s+(?:[IVXLCDM\d]+|[A-Za-z]+)\b(?::\s*[^\n.!?]{1,60})?\s*)/i,
          ''
        )
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((p) => {
      if (p.length < 75 || p.length > 750) return false;
      if (/^(?:chapter|book|canto|act|scene|part|volume|contents|illustration)\b/i.test(p)) {
        return false;
      }
      if (
        /\b(?:distributed proofreading|transcriber(?:'s)? note|pgdp\.net|produced by|project gutenberg|all rights reserved|copyright)\b/i.test(
          p
        )
      ) {
        return false;
      }
      if (/[-_=*~]{4,}/.test(p)) return false;
      const letters = p.match(/[\p{L}]/gu) || [];
      if (letters.length < 40) return false;
      const nonSpace = p.replace(/\s+/g, '');
      return nonSpace.length > 0 && letters.length / nonSpace.length >= 0.65;
    });
}

function wrapCleanQuote(text, maxLen = 220) {
  const cleaned = String(text || '')
    .replace(/^[“"'\s*\-_~=\.#\/\\|:;+]+|[”"'\s*\-_~=\.#\/\\|:;+]+$/g, '')
    .trim();
  if (!cleaned) return '';

  const budget = Math.max(20, maxLen - 2);
  if (cleaned.length <= budget) {
    return `“${cleaned}”`;
  }

  const windowStr = cleaned.slice(0, budget);
  const minSentenceEnd = Math.max(45, Math.floor(budget * 0.4));

  // 1. Prefer ending at a natural sentence boundary (. ! ?) within the upper 60% of the budget
  let bestSentenceEnd = -1;
  const sentenceRegex = /[.!?]+(?=["'”’)\]]*(?:\s|$))/g;
  let match;
  while ((match = sentenceRegex.exec(windowStr)) !== null) {
    const endPos = match.index + match[0].length;
    if (endPos >= minSentenceEnd) {
      bestSentenceEnd = endPos;
    }
  }

  if (bestSentenceEnd > 0) {
    const sentenceBody = windowStr
      .slice(0, bestSentenceEnd)
      .replace(/[“"']+$/g, '')
      .trim();
    return `“${sentenceBody}”`;
  }

  // 2. Fallback to nearest whole-word space boundary so a word is never sliced in half
  const wordSlice = cleaned.slice(0, budget - 1);
  const lastSpace = wordSlice.lastIndexOf(' ');
  const baseCut =
    lastSpace >= Math.floor(budget * 0.5) ? wordSlice.slice(0, lastSpace) : wordSlice;
  const tidyWord = baseCut.replace(/[,;:\-—–\s“"']+$/g, '').trim();
  return `“${tidyWord}…”`;
}

/**
 * Extracts 10–16 distinct multi-quote spreads (`BookPassage[]`) from raw book text.
 */
function extractBookQuoteSpreads(rawText, book, targetCount = 14) {
  const desiredCount = Math.min(16, Math.max(10, targetCount));
  const paragraphs = stripBoilerplateAndSplitParagraphs(rawText);
  if (paragraphs.length < 4) return [];

  const spreads = [];
  const usedOpeningSet = new Set();
  const maxSpreads = Math.min(desiredCount, Math.max(1, Math.floor(paragraphs.length / 4)));

  for (let i = 0; i < maxSpreads; i++) {
    const startIdx = Math.floor((i * Math.max(0, paragraphs.length - 4)) / Math.max(1, maxSpreads - 1));
    const windowParas = paragraphs.slice(startIdx, startIdx + 8);
    const distinctWindow = windowParas.filter(
      (p) => !usedOpeningSet.has(p.slice(0, 60).toLowerCase())
    );
    const pool = distinctWindow.length >= 4 ? distinctWindow : windowParas;
    if (pool.length < 2) continue;

    usedOpeningSet.add(pool[0].slice(0, 60).toLowerCase());
    const romanLabels = [
      'I',
      'II',
      'III',
      'IV',
      'V',
      'VI',
      'VII',
      'VIII',
      'IX',
      'X',
      'XI',
      'XII',
      'XIII',
      'XIV',
      'XV',
      'XVI',
    ];
    const numeral = romanLabels[i] || String(i + 1);

    spreads.push({
      chapterLabel: `Passage ${numeral} • ${book.title}`,
      openingLine: wrapCleanQuote(pool[0], 220),
      secondaryQuote: pool[1] ? wrapCleanQuote(pool[1], 175) : undefined,
      leftPageQuote2: pool[2] ? wrapCleanQuote(pool[2], 140) : undefined,
      quoteExcerpt: wrapCleanQuote(pool[3] || pool[1] || pool[0], 220),
      rightPageQuote2: pool[4] ? wrapCleanQuote(pool[4], 175) : undefined,
      tertiaryQuote: pool[5] ? wrapCleanQuote(pool[5], 140) : undefined,
      commentary: `Extracted from the unabridged Project Gutenberg edition (Vol. #${book.id}).`,
    });
  }

  return spreads;
}

/**
 * Builds a 1-item bibliographic sentinel spread when a volume has no extractable narrative
 * paragraphs or 404s across all mirrors, so `quotes` is no longer `'[]'::jsonb` and the
 * volume is never re-queried in an endless loop on future runs.
 */
function buildSentinelQuoteSpread(book) {
  const authorName =
    Array.isArray(book.authors) && book.authors[0]?.name
      ? book.authors[0].name
      : 'Classic Author';
  return {
    chapterLabel: `Archival Edition • Vol. #${book.id}`,
    openingLine: `“${book.title} — preserved in the Project Gutenberg Literary Archive.”`,
    quoteExcerpt: `“Unabridged public domain edition by ${authorName} (Vol. #${book.id}).”`,
    commentary: `Bibliographic sentinel record for Vol. #${book.id}.`,
  };
}

/**
 * Upsert-only merge: preserves existing valid spreads and appends newly discovered spreads up to `maxCount`.
 */
function mergeDistinctQuoteSpreads(existingQuotes, newSpreads, maxCount = 16) {
  const existingValid = Array.isArray(existingQuotes)
    ? existingQuotes.filter(
        (q) =>
          q &&
          typeof q === 'object' &&
          typeof q.openingLine === 'string' &&
          typeof q.quoteExcerpt === 'string'
      )
    : [];

  const seenKeys = new Set(
    existingValid.map((q) =>
      `${q.openingLine.slice(0, 50).toLowerCase()}|${q.quoteExcerpt.slice(0, 50).toLowerCase()}`
    )
  );

  const merged = [...existingValid];
  for (const spread of newSpreads || []) {
    if (merged.length >= maxCount) break;
    const key = `${String(spread.openingLine || '')
      .slice(0, 50)
      .toLowerCase()}|${String(spread.quoteExcerpt || '')
      .slice(0, 50)
      .toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      merged.push(spread);
    }
  }

  return merged.slice(0, maxCount);
}

/**
 * Generates an idempotent SQL seed statement for updating `public.books.quotes`.
 */
function buildSqlQuoteSeedStatement(bookId, quotesArray) {
  const safeId = Number(bookId);
  if (!Number.isInteger(safeId) || safeId <= 0) {
    throw new RangeError(`Invalid book ID for SQL quote seed statement: ${bookId}`);
  }
  const jsonLiteral = JSON.stringify(quotesArray || [])
    .replace(/\0/g, '')
    .replace(/'/g, "''");
  return `UPDATE public.books SET quotes = '${jsonLiteral}'::jsonb, updated_at = NOW() WHERE id = ${safeId};`;
}

module.exports = {
  stripBoilerplateAndSplitParagraphs,
  wrapCleanQuote,
  extractBookQuoteSpreads,
  buildSentinelQuoteSpread,
  mergeDistinctQuoteSpreads,
  buildSqlQuoteSeedStatement,
};
