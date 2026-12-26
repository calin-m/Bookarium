/**
 * @module scripts/lib/catalog/taxonomy-aggregator
 * @scope Pure off-database taxonomy normalization, author stats aggregation, and Supabase sync helpers extracted from `scripts/sync-gutenberg-catalog.js`: `MIN_TAXONOMY_BOOK_COUNT`, `MAX_AUTHOR_TAXONOMIES`, `normalizeTaxonomySlug`, `formatTaxonomyLabel`, `buildCatalogTaxonomyRows`, `syncCatalogTaxonomies`.
 * @invariant Zero Node built-in or sibling imports (Supabase client is injected into `syncCatalogTaxonomies`); enforces `MIN_TAXONOMY_BOOK_COUNT` (`3`), `MAX_AUTHOR_TAXONOMIES` (`500`), 2-pass bounded author `stats` JSONB generation, and safe stale-row pruning skip on scoped runs.
 * @rationale Keeps heavy 78k-row category, reading-list, and author aggregations pure, dependency-free, and directly testable without database or filesystem fixtures.
 * @adr ADR-040, ADR-080, ADR-087, ADR-089, ADR-091
 */

const MIN_TAXONOMY_BOOK_COUNT = 3;

const MAX_AUTHOR_TAXONOMIES = 500;

const AUTHOR_LINEAGE_SUFFIX_RE = /^(?:jr\.?|sr\.?|père|fils|ii|iii|iv|v)$/i;

const AUTHOR_NOBILITY_SUFFIX_RE = /^(?:graf|comte|baron|sir|saint|st\.?)$/i;

const AUTHOR_NOISE_RE =
  /^(?:anonymous|various|unknown|et al\.?|editor|translator|illustrator|compiler)$|\b(?:project gutenberg|united states\.|great britain\.|department of|bureau of|committee on|board of)\b/i;

function normalizeTaxonomySlug(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  return rawText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function formatTaxonomyLabel(kind, rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';
  if (kind === 'category') {
    const stripped = trimmed.replace(/^(?:category|categories):\s*/i, '').trim();
    const parenStripped = stripped.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*-\s*modern$/i, '').trim();
    return parenStripped || stripped;
  }
  if (kind === 'reading_list') {
    if (/^banned books from\b/i.test(trimmed)) return 'Banned Books';
    if (/^best books ever listings$/i.test(trimmed)) return 'Best Books Ever';
    return trimmed;
  }
  // author
  const withoutParens = trimmed
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/[,;]+$/, '')
    .trim();
  if (!withoutParens.includes(',')) return withoutParens;
  const parts = withoutParens
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    const last = parts[parts.length - 1];
    if (AUTHOR_LINEAGE_SUFFIX_RE.test(last)) {
      const suffix = parts.pop();
      return `${parts.slice(1).join(' ')} ${parts[0]}, ${suffix}`.replace(/\s+/g, ' ').trim();
    }
    if (AUTHOR_NOBILITY_SUFFIX_RE.test(last)) {
      parts.pop();
    }
  }
  return parts.reverse().join(' ').replace(/\s+/g, ' ').trim();
}

const NON_AUTHOR_ROLE_RE = /(?:\[|\()(?:illustrator|photographer|engraver|artist|decorator|calligrapher|ill\.|photo\.)(?:\]|\))/i;

const MAX_AUTHOR_STATS_TOP_WORKS = 10;

const MAX_AUTHOR_STATS_TOP_SUBJECTS = 8;

const MAX_AUTHOR_STATS_TOP_BOOKSHELVES = 6;

const MAX_AUTHOR_STATS_LANGUAGES = 10;

const MAX_HUMAN_LONGEVITY_YEARS = 100;

function isBookClearedForTerm(book, termYears, currentYear) {
  if (!book || book.copyright === true) return false;
  const maxDeath = Number.isFinite(book.max_author_death_year) ? book.max_author_death_year : null;
  if (maxDeath !== null) {
    return currentYear >= maxDeath + termYears + 1;
  }
  const minBirth = Number.isFinite(book.min_author_birth_year) ? book.min_author_birth_year : null;
  if (minBirth !== null) {
    return minBirth <= currentYear - termYears - MAX_HUMAN_LONGEVITY_YEARS - 1;
  }
  return false;
}

function finalizeAuthorStatsPayload(existing) {
  const topWorks = existing.works
    .sort((a, b) => b.downloadCount - a.downloadCount || a.id - b.id)
    .slice(0, MAX_AUTHOR_STATS_TOP_WORKS);
  const topSubjects = Array.from(existing.subjectCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, MAX_AUTHOR_STATS_TOP_SUBJECTS);
  const topBookshelves = Array.from(existing.shelfCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, MAX_AUTHOR_STATS_TOP_BOOKSHELVES);
  const formats = {};
  for (const [fmt, count] of Object.entries(existing.formats)) {
    if (count > 0) formats[fmt] = count;
  }
  const languages = {};
  for (const [code, count] of Array.from(existing.languageCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_AUTHOR_STATS_LANGUAGES)) {
    languages[code] = count;
  }
  return {
    version: 1,
    totalVolumes: existing.book_count,
    totalReads: existing.totalDownloads,
    topWorks,
    topSubjects,
    topBookshelves,
    formats,
    languages,
    authorship: { ...existing.authorship },
    clearance: { ...existing.clearance },
  };
}

function buildCatalogTaxonomyRows(booksIterable, options = {}) {
  const minReadableCount = Number.isInteger(options.minReadableCount)
    ? options.minReadableCount
    : MIN_TAXONOMY_BOOK_COUNT;
  const maxAuthors = Number.isInteger(options.maxAuthors)
    ? options.maxAuthors
    : MAX_AUTHOR_TAXONOMIES;
  const updatedAt = options.updatedAt || new Date().toISOString();
  const currentYear = Number.isInteger(options.currentYear)
    ? options.currentYear
    : new Date().getFullYear();

  // Materialize single-use iterators (e.g. Map.prototype.values()) once so Pass 2 is safe
  const books = Array.isArray(booksIterable) ? booksIterable : Array.from(booksIterable || []);

  const categoryMap = new Map();
  const readingListMap = new Map();
  const authorMap = new Map();

  const resolveAuthorKey = (book) => {
    const authors = Array.isArray(book.authors) ? book.authors : [];
    const primaryAuthor = authors[0];
    if (!primaryAuthor || typeof primaryAuthor.name !== 'string') return null;
    const rawAuthor = primaryAuthor.name.trim();
    const displayLabel = formatTaxonomyLabel('author', rawAuthor);
    if (
      !rawAuthor ||
      rawAuthor.length > 80 ||
      displayLabel.length < 2 ||
      !/[a-z]/i.test(displayLabel) ||
      AUTHOR_NOISE_RE.test(rawAuthor) ||
      AUTHOR_NOISE_RE.test(displayLabel)
    ) {
      return null;
    }
    return { key: displayLabel.toLowerCase(), rawAuthor, displayLabel, primaryAuthor, authors };
  };

  // Pass 1: Aggregate category/list counts and lean author metadata (zero per-author stats Maps)
  for (const book of books) {
    if (!book || book.copyright === true || book.content_format === 'none') {
      continue;
    }

    const downloadWeight = Number.isFinite(book.download_count) ? Math.max(0, book.download_count) : 0;
    const rawShelves = Array.isArray(book.bookshelves) ? book.bookshelves : [];
    const seenCategoriesForBook = new Set();
    const seenListsForBook = new Set();

    for (const rawShelf of rawShelves) {
      if (typeof rawShelf !== 'string') continue;
      const shelf = rawShelf.trim();
      if (!shelf || /^browsing:/i.test(shelf)) continue;

      if (/^(?:category|categories):/i.test(shelf)) {
        if (seenCategoriesForBook.has(shelf)) continue;
        seenCategoriesForBook.add(shelf);
        const existing = categoryMap.get(shelf) || {
          kind: 'category',
          raw_value: shelf,
          label: formatTaxonomyLabel('category', shelf),
          book_count: 0,
          us_book_count: 0,
          birth_year: null,
          death_year: null,
          totalDownloads: 0,
        };
        existing.book_count++;
        existing.us_book_count++;
        existing.totalDownloads += downloadWeight;
        categoryMap.set(shelf, existing);
      } else {
        if (seenListsForBook.has(shelf)) continue;
        seenListsForBook.add(shelf);
        const existing = readingListMap.get(shelf) || {
          kind: 'reading_list',
          raw_value: shelf,
          label: formatTaxonomyLabel('reading_list', shelf),
          book_count: 0,
          us_book_count: 0,
          birth_year: null,
          death_year: null,
          totalDownloads: 0,
        };
        existing.book_count++;
        existing.us_book_count++;
        existing.totalDownloads += downloadWeight;
        readingListMap.set(shelf, existing);
      }
    }

    const authorInfo = resolveAuthorKey(book);
    if (authorInfo) {
      const { key, rawAuthor, displayLabel, primaryAuthor } = authorInfo;
      const existing = authorMap.get(key) || {
        kind: 'author',
        raw_value: rawAuthor,
        label: displayLabel,
        book_count: 0,
        us_book_count: 0,
        birth_year: Number.isInteger(primaryAuthor.birth_year) ? primaryAuthor.birth_year : null,
        death_year: Number.isInteger(primaryAuthor.death_year) ? primaryAuthor.death_year : null,
        totalDownloads: 0,
      };
      existing.book_count++;
      existing.us_book_count++;
      existing.totalDownloads += downloadWeight;
      if (existing.birth_year === null && Number.isInteger(primaryAuthor.birth_year)) {
        existing.birth_year = primaryAuthor.birth_year;
      }
      if (existing.death_year === null && Number.isInteger(primaryAuthor.death_year)) {
        existing.death_year = primaryAuthor.death_year;
      }
      authorMap.set(key, existing);
    }
  }

  const finalizeKind = (entries, minCount, maxCount = null) => {
    const sorted = Array.from(entries.values())
      .filter((entry) => entry.book_count >= minCount && entry.label)
      .sort(
        (a, b) =>
          b.book_count - a.book_count ||
          b.totalDownloads - a.totalDownloads ||
          a.label.localeCompare(b.label)
      );
    const bounded = maxCount ? sorted.slice(0, maxCount) : sorted;
    const usedSlugs = new Set();
    const out = [];
    for (const item of bounded) {
      const baseSlug = normalizeTaxonomySlug(item.label || item.raw_value);
      if (!baseSlug) continue;
      let candidate = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(candidate)) {
        candidate = `${baseSlug.slice(0, 74)}-${suffix++}`;
      }
      usedSlugs.add(candidate);
      out.push({
        kind: item.kind,
        slug: candidate,
        raw_value: item.raw_value,
        label: item.label,
        book_count: item.book_count,
        us_book_count: item.us_book_count,
        birth_year: item.birth_year,
        death_year: item.death_year,
        stats: null,
        updated_at: updatedAt,
      });
    }
    return out;
  };

  const finalizedAuthors = finalizeKind(authorMap, minReadableCount, maxAuthors);
  const winningAuthorStatsByKey = new Map();
  for (const row of finalizedAuthors) {
    const key = row.label.toLowerCase();
    const base = authorMap.get(key);
    if (!base) continue;
    winningAuthorStatsByKey.set(key, {
      book_count: base.book_count,
      totalDownloads: base.totalDownloads,
      works: [],
      subjectCounts: new Map(),
      shelfCounts: new Map(),
      formats: {},
      languageCounts: new Map(),
      authorship: { solo: 0, coAuthored: 0, translated: 0 },
      clearance: { us: 0, life70: 0, life80: 0, life100: 0 },
    });
  }

  // Pass 2: Accumulate full-corpus stats strictly for the winning top-N author rows
  if (winningAuthorStatsByKey.size > 0) {
    for (const book of books) {
      if (!book || book.copyright === true || book.content_format === 'none') {
        continue;
      }
      const authorInfo = resolveAuthorKey(book);
      if (!authorInfo) continue;
      const statsAcc = winningAuthorStatsByKey.get(authorInfo.key);
      if (!statsAcc) continue;

      const downloadWeight = Number.isFinite(book.download_count) ? Math.max(0, book.download_count) : 0;
      const rawShelves = Array.isArray(book.bookshelves) ? book.bookshelves : [];

      if (Number.isInteger(book.id) && book.id > 0) {
        statsAcc.works.push({
          id: book.id,
          title: String(book.title || `Volume #${book.id}`).replace(/\s+/g, ' ').trim().slice(0, 180),
          downloadCount: downloadWeight,
        });
      }
      const uniqueSubjects = new Set();
      for (const rawSubj of Array.isArray(book.subjects) ? book.subjects : []) {
        if (typeof rawSubj !== 'string') continue;
        const cleaned = rawSubj.replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const subjKey = cleaned.toLowerCase();
        if (uniqueSubjects.has(subjKey)) continue;
        uniqueSubjects.add(subjKey);
        const prevSubj = statsAcc.subjectCounts.get(subjKey);
        statsAcc.subjectCounts.set(subjKey, {
          label: prevSubj ? prevSubj.label : cleaned,
          count: (prevSubj ? prevSubj.count : 0) + 1,
        });
      }
      const uniqueShelves = new Set();
      for (const rawBookShelf of rawShelves) {
        if (typeof rawBookShelf !== 'string') continue;
        const cleaned = rawBookShelf.replace(/\s+/g, ' ').trim();
        if (!cleaned || /^browsing:/i.test(cleaned)) continue;
        const shelfKey = cleaned.toLowerCase();
        if (uniqueShelves.has(shelfKey)) continue;
        uniqueShelves.add(shelfKey);
        const prevShelf = statsAcc.shelfCounts.get(shelfKey);
        statsAcc.shelfCounts.set(shelfKey, {
          label: prevShelf ? prevShelf.label : cleaned,
          count: (prevShelf ? prevShelf.count : 0) + 1,
        });
      }
      const fmt = typeof book.content_format === 'string' && book.content_format ? book.content_format : 'txt';
      statsAcc.formats[fmt] = (statsAcc.formats[fmt] || 0) + 1;

      const uniqueLangs = new Set();
      for (const rawLang of Array.isArray(book.languages) ? book.languages : []) {
        if (typeof rawLang !== 'string') continue;
        const langCode = rawLang.trim().toLowerCase();
        if (!langCode || uniqueLangs.has(langCode)) continue;
        uniqueLangs.add(langCode);
        statsAcc.languageCounts.set(langCode, (statsAcc.languageCounts.get(langCode) || 0) + 1);
      }

      const primaryAuthorsList = authorInfo.authors.filter(
        (a) => a && typeof a.name === 'string' && a.name.trim() && !NON_AUTHOR_ROLE_RE.test(a.name)
      );
      if (Array.isArray(book.translators) && book.translators.length > 0) {
        statsAcc.authorship.translated++;
      }
      if (primaryAuthorsList.length > 1) {
        statsAcc.authorship.coAuthored++;
      } else {
        statsAcc.authorship.solo++;
      }

      statsAcc.clearance.us++;
      if (isBookClearedForTerm(book, 70, currentYear)) statsAcc.clearance.life70++;
      if (isBookClearedForTerm(book, 80, currentYear)) statsAcc.clearance.life80++;
      if (isBookClearedForTerm(book, 100, currentYear)) statsAcc.clearance.life100++;
    }

    for (const row of finalizedAuthors) {
      const statsAcc = winningAuthorStatsByKey.get(row.label.toLowerCase());
      if (statsAcc) {
        row.stats = finalizeAuthorStatsPayload(statsAcc);
      }
    }
  }

  return [
    ...finalizeKind(categoryMap, 1),
    ...finalizeKind(readingListMap, minReadableCount),
    ...finalizedAuthors,
  ];
}

async function syncCatalogTaxonomies(supabase, taxonomyRows, options = {}) {
  const isDryRun = Boolean(options.isDryRun);
  const pruneStale = options.pruneStale !== false;
  const logger = options.logger || null;
  if (isDryRun || !supabase || !Array.isArray(taxonomyRows) || taxonomyRows.length === 0) {
    return { upsertedCount: 0, prunedCount: 0 };
  }

  let upsertedCount = 0;
  for (let i = 0; i < taxonomyRows.length; i += 200) {
    const chunk = taxonomyRows.slice(i, i + 200);
    const { error } = await supabase
      .from('catalog_taxonomies')
      .upsert(chunk, { onConflict: 'kind,slug', ignoreDuplicates: false });
    if (error) {
      throw new Error(`Failed upserting catalog_taxonomies batch: ${error.message}`);
    }
    upsertedCount += chunk.length;
  }

  let prunedCount = 0;
  if (pruneStale) {
    const PAGE_SIZE = 1000;
    const MAX_TAXONOMY_ROWS = 10_000;
    const existingRows = [];
    for (let offset = 0; offset < MAX_TAXONOMY_ROWS; offset += PAGE_SIZE) {
      const baseQuery = supabase
        .from('catalog_taxonomies')
        .select('kind, slug');
      const orderedQuery =
        typeof baseQuery.order === 'function'
          ? baseQuery.order('kind', { ascending: true }).order('slug', { ascending: true })
          : baseQuery;
      const isPaginated = typeof orderedQuery.range === 'function';
      const { data: pageRows, error: fetchError } = isPaginated
        ? await orderedQuery.range(offset, offset + PAGE_SIZE - 1)
        : await orderedQuery;
      if (fetchError) {
        throw new Error(`Failed listing existing catalog_taxonomies rows: ${fetchError.message}`);
      }
      const page = Array.isArray(pageRows) ? pageRows : [];
      existingRows.push(...page);
      if (!isPaginated || page.length < PAGE_SIZE) break;
    }
    const activeKeys = new Set(taxonomyRows.map((row) => `${row.kind}:${row.slug}`));
    const staleByKind = new Map();
    for (const existing of existingRows || []) {
      if (!existing || !existing.kind || !existing.slug) continue;
      if (!activeKeys.has(`${existing.kind}:${existing.slug}`)) {
        const list = staleByKind.get(existing.kind) || [];
        list.push(existing.slug);
        staleByKind.set(existing.kind, list);
      }
    }
    for (const [kind, slugs] of staleByKind.entries()) {
      for (let i = 0; i < slugs.length; i += 200) {
        const batch = slugs.slice(i, i + 200);
        const { error: deleteError } = await supabase
          .from('catalog_taxonomies')
          .delete()
          .eq('kind', kind)
          .in('slug', batch);
        if (deleteError) {
          throw new Error(`Failed pruning stale ${kind} taxonomies: ${deleteError.message}`);
        }
        prunedCount += batch.length;
      }
    }
  }

  if (logger) {
    logger.log(
      `  ✔ Taxonomies synced: ${upsertedCount.toLocaleString()} active row(s)${prunedCount > 0 ? `, ${prunedCount.toLocaleString()} stale row(s) pruned` : ''}.`
    );
  }
  return { upsertedCount, prunedCount };
}

module.exports = {
  MIN_TAXONOMY_BOOK_COUNT,
  MAX_AUTHOR_TAXONOMIES,
  normalizeTaxonomySlug,
  formatTaxonomyLabel,
  buildCatalogTaxonomyRows,
  syncCatalogTaxonomies,
};
