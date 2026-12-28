/**
 * @module src/lib/in-book-search
 * @scope Paginated full-book text search engine (`searchInBook`) supporting exact regex phrase matches, `WeakMap`-cached per-page normalized indexes, and canonical typography/diacritic-insensitive fallback (`findAllCanonicalTextSpans`).
 * @invariant Short-circuit queries shorter than 2 trimmed characters to empty results, cache per-chapter lowercased and lazy-normalized page strings in a `WeakMap<ChapterSection[], ...>` keyed by `chapters` reference so repeated keystrokes skip full-volume string normalization while GC frees closed books cleanly, evaluate exact regex matches on each page before canonical fallback without zero-width infinite loops, and stop immediately once `maxResults` is reached while preserving `chapterPage` and `globalPage` coordinates.
 * @rationale Separating primary regex hits from normalized curly-quote/diacritic fallback and caching normalized page indexes prevents duplicate per-page results and keeps reader search responsive across multi-hundred-page volumes.
 * @adr ADR-017, ADR-019
 */

import type { ChapterSection } from '@/lib/gutenberg-parser';
import { getCharsPerPage, paginateChapterContent } from '@/lib/gutenberg-parser';
import { findAllCanonicalTextSpans } from '@/lib/reader-annotator';
import { normalizeSearchText } from '@/lib/smart-search';

interface CachedSearchPageEntry {
  lower: string;
  norm?: string;
}

const chapterPageIndexCache = new WeakMap<
  ChapterSection[],
  Map<number, CachedSearchPageEntry[][]>
>();

function getCachedChapterPageEntries(
  chapters: ChapterSection[],
  fontSizeKey: number,
  cIdx: number,
  pages: string[]
): CachedSearchPageEntry[] {
  let byFont = chapterPageIndexCache.get(chapters);
  if (!byFont) {
    byFont = new Map<number, CachedSearchPageEntry[][]>();
    chapterPageIndexCache.set(chapters, byFont);
  }
  let chapterEntries = byFont.get(fontSizeKey);
  if (!chapterEntries) {
    chapterEntries = [];
    byFont.set(fontSizeKey, chapterEntries);
  }
  let pageEntries = chapterEntries[cIdx];
  if (!pageEntries || pageEntries.length !== pages.length) {
    pageEntries = pages.map((pageText) => ({
      lower: pageText ? pageText.toLowerCase() : '',
    }));
    chapterEntries[cIdx] = pageEntries;
  }
  return pageEntries;
}

export interface BookSearchMatch {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  chapterDisplayTitle: string;
  chapterPage: number;
  globalPage: number;
  snippetBefore: string;
  matchedText: string;
  snippetAfter: string;
}

export interface InBookSearchResult {
  query: string;
  totalMatches: number;
  matches: BookSearchMatch[];
  matchedChapterCount: number;
}

/**
 * Escapes special regex characters in a query string.
 */
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Searches for a query string across all chapters and virtual pages of a book.
 * Utilizes Unicode normalization for diacritic-insensitive and case-insensitive matching,
 * while extracting original-cased excerpts with surrounding context.
 */
export function searchInBook(
  chapters: ChapterSection[] | undefined | null,
  rawQuery: string | undefined | null,
  fontSize: number = 18,
  maxResults: number = 100
): InBookSearchResult {
  const trimmed = (rawQuery || '').trim();
  const normalizedQuery = normalizeSearchText(trimmed);

  if (!chapters || chapters.length === 0 || !trimmed || normalizedQuery.length < 2) {
    return {
      query: trimmed,
      totalMatches: 0,
      matches: [],
      matchedChapterCount: 0,
    };
  }

  const charsPerPage = getCharsPerPage(fontSize);
  const matches: BookSearchMatch[] = [];
  const matchedChapterIndices = new Set<number>();

  const escapedQuery = escapeRegExp(trimmed);
  const regex = new RegExp(escapedQuery, 'gi');
  const lowerQuery = trimmed.toLowerCase();

  for (let cIdx = 0; cIdx < chapters.length; cIdx++) {
    const chapter = chapters[cIdx];
    if (!chapter || !chapter.content) continue;

    const pages = chapter.pages && chapter.pages.length > 0
      ? chapter.pages
      : paginateChapterContent(chapter.content, charsPerPage);
    const cachedPageEntries = getCachedChapterPageEntries(chapters, charsPerPage, cIdx, pages);

    const startGlobalPage = chapter.startPageNumber || 1;

    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      const pageText = pages[pIdx];
      if (!pageText) continue;

      const pageEntry = cachedPageEntries[pIdx];
      const hasDirectLowerHit = pageEntry.lower.includes(lowerQuery);
      let match: RegExpExecArray | null;
      regex.lastIndex = 0;

      // 1. Direct Regex Search (Preserves exact phrase & casing; gated by cached lowercased fast-reject)
      let foundOnPage = false;
      while (hasDirectLowerHit && (match = regex.exec(pageText)) !== null) {
        foundOnPage = true;
        const matchIndex = match.index;
        const matchLength = match[0].length;

        const snippetStart = Math.max(0, matchIndex - 50);
        const snippetEnd = Math.min(pageText.length, matchIndex + matchLength + 50);

        const rawBefore = pageText.slice(snippetStart, matchIndex);
        const rawMatched = pageText.slice(matchIndex, matchIndex + matchLength);
        const rawAfter = pageText.slice(matchIndex + matchLength, snippetEnd);

        matches.push({
          id: `match-${cIdx}-${pIdx}-${matchIndex}`,
          chapterIndex: cIdx,
          chapterTitle: chapter.title,
          chapterDisplayTitle: chapter.displayTitle || chapter.title,
          chapterPage: pIdx + 1,
          globalPage: startGlobalPage + pIdx,
          snippetBefore: (snippetStart > 0 ? '… ' : '') + rawBefore,
          matchedText: rawMatched,
          snippetAfter: rawAfter + (snippetEnd < pageText.length ? ' …' : ''),
        });

        matchedChapterIndices.add(cIdx);

        if (matches.length >= maxResults) {
          return {
            query: trimmed,
            totalMatches: matches.length,
            matches,
            matchedChapterCount: matchedChapterIndices.size,
          };
        }

        // Prevent infinite loops on zero-width matches
        if (regex.lastIndex === matchIndex) {
          regex.lastIndex++;
        }
      }

      // 2. Canonical Typography & Diacritic-Insensitive Fallback
      if (!foundOnPage) {
        const canonicalSpans = findAllCanonicalTextSpans(pageText, trimmed);
        if (canonicalSpans.length > 0) {
          for (const span of canonicalSpans) {
            const snippetStart = Math.max(0, span.start - 50);
            const snippetEnd = Math.min(pageText.length, span.end + 50);

            matches.push({
              id: `match-canon-${cIdx}-${pIdx}-${span.start}`,
              chapterIndex: cIdx,
              chapterTitle: chapter.title,
              chapterDisplayTitle: chapter.displayTitle || chapter.title,
              chapterPage: pIdx + 1,
              globalPage: startGlobalPage + pIdx,
              snippetBefore: (snippetStart > 0 ? '… ' : '') + pageText.slice(snippetStart, span.start),
              matchedText: pageText.slice(span.start, span.end),
              snippetAfter: pageText.slice(span.end, snippetEnd) + (snippetEnd < pageText.length ? ' …' : ''),
            });

            matchedChapterIndices.add(cIdx);
            if (matches.length >= maxResults) {
              return {
                query: trimmed,
                totalMatches: matches.length,
                matches,
                matchedChapterCount: matchedChapterIndices.size,
              };
            }
          }
          continue;
        }

        if (pageEntry.norm === undefined) {
          pageEntry.norm = normalizeSearchText(pageText);
        }
        const normPage = pageEntry.norm;
        const normMatchIndex = normPage.indexOf(normalizedQuery);

        if (normMatchIndex !== -1) {
          // Approximate position in original page
          const ratio = normMatchIndex / Math.max(1, normPage.length);
          const approxIndex = Math.min(pageText.length - 1, Math.floor(pageText.length * ratio));
          const snippetStart = Math.max(0, approxIndex - 40);
          const snippetEnd = Math.min(pageText.length, approxIndex + trimmed.length + 40);

          matches.push({
            id: `match-norm-${cIdx}-${pIdx}-${normMatchIndex}`,
            chapterIndex: cIdx,
            chapterTitle: chapter.title,
            chapterDisplayTitle: chapter.displayTitle || chapter.title,
            chapterPage: pIdx + 1,
            globalPage: startGlobalPage + pIdx,
            snippetBefore: (snippetStart > 0 ? '… ' : '') + pageText.slice(snippetStart, approxIndex),
            matchedText: pageText.slice(approxIndex, approxIndex + trimmed.length),
            snippetAfter: pageText.slice(approxIndex + trimmed.length, snippetEnd) + (snippetEnd < pageText.length ? ' …' : ''),
          });

          matchedChapterIndices.add(cIdx);

          if (matches.length >= maxResults) {
            return {
              query: trimmed,
              totalMatches: matches.length,
              matches,
              matchedChapterCount: matchedChapterIndices.size,
            };
          }
        }
      }
    }
  }

  return {
    query: trimmed,
    totalMatches: matches.length,
    matches,
    matchedChapterCount: matchedChapterIndices.size,
  };
}

