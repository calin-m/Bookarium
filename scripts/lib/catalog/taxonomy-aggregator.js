/**
 * @module scripts/lib/catalog/taxonomy-aggregator
 * @scope Pure off-database taxonomy normalization, author & collection stats aggregation, fixed Genre/Language/Era hub counts (`HUB_GENRE_DEFS`, `HUB_LANGUAGE_DEFS`, `HUB_ERA_DEFS`), and Supabase sync helpers extracted from `scripts/sync-gutenberg-catalog.js`: `MIN_TAXONOMY_BOOK_COUNT`, `MAX_AUTHOR_TAXONOMIES`, `normalizeTaxonomySlug`, `formatTaxonomyLabel`, `classifyEraBucketId`, `buildCatalogTaxonomyRows`, `syncCatalogTaxonomies`.
 * @invariant Zero Node built-in or sibling imports (Supabase client is injected into `syncCatalogTaxonomies`); enforces `MIN_TAXONOMY_BOOK_COUNT` (`3`), `MAX_AUTHOR_TAXONOMIES` (`500`), 2-pass bounded `stats` JSONB generation for winning top-`MAX_AUTHOR_TAXONOMIES` authors (incl. uncapped `distinctLanguages`) plus all winning `category` and `reading_list` collections (`topWorks: 10`, `topAuthors: 10`, `topSubjects: 8`, `eras`, `formats`, `languages: 10`, `distinctLanguages`, `uniqueAuthors`, `clearance`), emits all `58` fixed hub count rows (`32` `genre`, `20` `language`, `6` `era`, `stats: null`) matching `GENRE_FACETS`, `CATALOG_LANGUAGES`, and `LITERARY_ERAS` 1:1 plus `1` global `kind = 'corpus', slug = 'global'` snapshot row, and skips stale-row pruning on scoped runs.
 * @rationale Keeps heavy 78k-row category, reading-list, author, and fixed hub aggregations pure, dependency-free, and directly testable without database or filesystem fixtures.
 * @adr ADR-040, ADR-080, ADR-087, ADR-089, ADR-091, ADR-093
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

const MAX_COLLECTION_STATS_TOP_WORKS = 10;

const MAX_COLLECTION_STATS_TOP_AUTHORS = 10;

const MAX_COLLECTION_STATS_TOP_SUBJECTS = 8;

const MAX_COLLECTION_STATS_LANGUAGES = 10;

const MAX_HUMAN_LONGEVITY_YEARS = 100;

// Fixed hub registries mirroring src/config/catalog-filters.ts 1:1 (verified by taxonomy-aggregator.test.ts)
const HUB_GENRE_DEFS = [
  { slug: 'fiction', topicId: 'fiction', label: 'Fiction', searchTerms: ['fiction'] },
  { slug: 'science-fiction', topicId: 'science fiction', label: 'Science Fiction & Fantasy', searchTerms: ['science fiction', 'fantasy'] },
  { slug: 'mystery', topicId: 'mystery', label: 'Mystery & Detective Fiction', searchTerms: ['mystery', 'detective'] },
  { slug: 'gothic', topicId: 'gothic', label: 'Gothic & Horror Fiction', searchTerms: ['gothic', 'horror'] },
  { slug: 'romance', topicId: 'romance', label: 'Romance & Love Stories', searchTerms: ['romance', 'love stories'] },
  { slug: 'historical-fiction', topicId: 'historical fiction', label: 'Historical Fiction', searchTerms: ['historical fiction'] },
  { slug: 'short-stories', topicId: 'short stories', label: 'Short Stories', searchTerms: ['short stories'] },
  { slug: 'adventure', topicId: 'adventure', label: 'Adventure & Sea Stories', searchTerms: ['adventure', 'sea stories'] },
  { slug: 'children', topicId: 'children', label: "Children's Literature", searchTerms: ['children'] },
  { slug: 'poetry', topicId: 'poetry', label: 'Poetry', searchTerms: ['poetry'] },
  { slug: 'drama', topicId: 'drama', label: 'Drama & Plays', searchTerms: ['drama', 'plays'] },
  { slug: 'philosophy', topicId: 'philosophy', label: 'Philosophy & Ethics', searchTerms: ['philosophy', 'ethics'] },
  { slug: 'history', topicId: 'history', label: 'History', searchTerms: ['history'] },
  { slug: 'biography', topicId: 'biography', label: 'Biographies & Memoirs', searchTerms: ['biography', 'autobiography', 'memoirs'] },
  { slug: 'religion', topicId: 'religion', label: 'Religion & Spirituality', searchTerms: ['religion', 'theology'] },
  { slug: 'mythology', topicId: 'mythology', label: 'Mythology & Folklore', searchTerms: ['mythology', 'folklore'] },
  { slug: 'science', topicId: 'science', label: 'Science & Nature', searchTerms: ['science', 'nature'] },
  { slug: 'humor', topicId: 'humor', label: 'Humor & Satire', searchTerms: ['humor', 'satire'] },
  { slug: 'essays', topicId: 'essays', label: 'Essays, Letters & Speeches', searchTerms: ['essays', 'letters', 'speeches'] },
  { slug: 'politics', topicId: 'politics', label: 'Politics, Society & Law', searchTerms: ['politics', 'law'] },
  { slug: 'economics', topicId: 'economics', label: 'Economics & Commerce', searchTerms: ['economics', 'commerce'] },
  { slug: 'psychology', topicId: 'psychology', label: 'Psychology & Mind', searchTerms: ['psychology'] },
  { slug: 'art', topicId: 'art', label: 'Art, Architecture & Music', searchTerms: ['art', 'architecture', 'music'] },
  { slug: 'travel', topicId: 'travel', label: 'Travel, Geography & Voyages', searchTerms: ['travel', 'voyages'] },
  { slug: 'classics', topicId: 'classics', label: 'Classical Antiquity', searchTerms: ['classics'] },
  { slug: 'war', topicId: 'war', label: 'War & Military History', searchTerms: ['war', 'military'] },
  { slug: 'western', topicId: 'western', label: 'Western Stories', searchTerms: ['western'] },
  { slug: 'fairy-tales', topicId: 'fairy tales', label: 'Fairy Tales & Fables', searchTerms: ['fairy tales', 'fables'] },
  { slug: 'medicine', topicId: 'medicine', label: 'Medicine & Health', searchTerms: ['medicine'] },
  { slug: 'astronomy', topicId: 'astronomy', label: 'Astronomy & Space', searchTerms: ['astronomy'] },
  { slug: 'mathematics', topicId: 'mathematics', label: 'Mathematics & Logic', searchTerms: ['mathematics', 'logic'] },
  { slug: 'cookery', topicId: 'cookery', label: 'Cookery & Domestic Arts', searchTerms: ['cookery'] },
];

const HUB_LANGUAGE_DEFS = [
  { slug: 'en', raw_value: 'en', label: 'English' },
  { slug: 'fr', raw_value: 'fr', label: 'French (Français)' },
  { slug: 'de', raw_value: 'de', label: 'German (Deutsch)' },
  { slug: 'es', raw_value: 'es', label: 'Spanish (Español)' },
  { slug: 'it', raw_value: 'it', label: 'Italian (Italiano)' },
  { slug: 'la', raw_value: 'la', label: 'Latin (Lingua Latina)' },
  { slug: 'el', raw_value: 'el', label: 'Ancient & Modern Greek' },
  { slug: 'pt', raw_value: 'pt', label: 'Portuguese (Português)' },
  { slug: 'nl', raw_value: 'nl', label: 'Dutch (Nederlands)' },
  { slug: 'ru', raw_value: 'ru', label: 'Russian (Русский)' },
  { slug: 'zh', raw_value: 'zh', label: 'Chinese (中文)' },
  { slug: 'ro', raw_value: 'ro', label: 'Romanian (Română)' },
  { slug: 'fi', raw_value: 'fi', label: 'Finnish (Suomi)' },
  { slug: 'sv', raw_value: 'sv', label: 'Swedish (Svenska)' },
  { slug: 'da', raw_value: 'da', label: 'Danish (Dansk)' },
  { slug: 'pl', raw_value: 'pl', label: 'Polish (Polski)' },
  { slug: 'hu', raw_value: 'hu', label: 'Hungarian (Magyar)' },
  { slug: 'ca', raw_value: 'ca', label: 'Catalan (Català)' },
  { slug: 'eo', raw_value: 'eo', label: 'Esperanto' },
  { slug: 'ja', raw_value: 'ja', label: 'Japanese (日本語)' },
];

const HUB_ERA_DEFS = [
  { slug: 'antiquity', label: 'Antiquity (Pre-500 CE)', startYear: -800, endYear: 500 },
  { slug: 'middle-ages', label: 'Middle Ages (500–1400 CE)', startYear: 500, endYear: 1400 },
  { slug: 'renaissance', label: 'Renaissance & Early Modern (1400–1650)', startYear: 1400, endYear: 1650 },
  { slug: 'enlightenment', label: 'Enlightenment & Reason (1650–1800)', startYear: 1650, endYear: 1800 },
  { slug: 'victorian', label: '19th Century Victorian & Romantic (1800–1900)', startYear: 1800, endYear: 1900 },
  { slug: 'early-20th', label: 'Early 20th Century (1900–1928)', startYear: 1900, endYear: 1928 },
];

const COMPILED_HUB_GENRE_MATCHERS = HUB_GENRE_DEFS.map((def) => ({
  def,
  regex: new RegExp(
    `\\b(?:${def.searchTerms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
    'i'
  ),
}));

const HUB_LANGUAGE_CODE_SET = new Set(HUB_LANGUAGE_DEFS.map((def) => def.slug));

function classifyEraBucketId(book) {
  if (!book) return null;
  const death = Number.isFinite(book.max_author_death_year) ? book.max_author_death_year : null;
  const birth = Number.isFinite(book.min_author_birth_year) ? book.min_author_birth_year : null;
  const anchor = death !== null ? death : birth !== null ? birth + 45 : null;
  if (anchor === null) return null;
  if (anchor < 500) return 'antiquity';
  if (anchor < 1500) return 'medieval';
  if (anchor < 1600) return 'c16';
  if (anchor < 1700) return 'c17';
  if (anchor < 1800) return 'c18';
  if (anchor < 1900) return 'c19';
  return 'c20';
}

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

function pushTopWork(works, item, limit) {
  if (works.length < limit) {
    works.push(item);
    return;
  }
  let worstIdx = 0;
  for (let i = 1; i < works.length; i++) {
    if (
      works[i].downloadCount < works[worstIdx].downloadCount ||
      (works[i].downloadCount === works[worstIdx].downloadCount && works[i].id > works[worstIdx].id)
    ) {
      worstIdx = i;
    }
  }
  if (
    item.downloadCount > works[worstIdx].downloadCount ||
    (item.downloadCount === works[worstIdx].downloadCount && item.id < works[worstIdx].id)
  ) {
    works[worstIdx] = item;
  }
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
    distinctLanguages: existing.languageCounts.size,
    topWorks,
    topSubjects,
    topBookshelves,
    formats,
    languages,
    authorship: { ...existing.authorship },
    clearance: { ...existing.clearance },
  };
}

function finalizeCollectionStatsPayload(existing) {
  const topWorks = existing.works
    .sort((a, b) => b.downloadCount - a.downloadCount || a.id - b.id)
    .slice(0, MAX_COLLECTION_STATS_TOP_WORKS);
  const topAuthors = Array.from(existing.authorCounts.values())
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.reads - a.reads ||
        a.name.localeCompare(b.name)
    )
    .slice(0, MAX_COLLECTION_STATS_TOP_AUTHORS)
    .map((entry) => ({
      name: entry.name,
      slug: entry.slug,
      count: entry.count,
      reads: entry.reads,
    }));
  const topSubjects = Array.from(existing.subjectCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, MAX_COLLECTION_STATS_TOP_SUBJECTS);
  const eras = {};
  for (const [eraId, count] of Object.entries(existing.eras)) {
    if (count > 0) eras[eraId] = count;
  }
  const formats = {};
  for (const [fmt, count] of Object.entries(existing.formats)) {
    if (count > 0) formats[fmt] = count;
  }
  const languages = {};
  for (const [code, count] of Array.from(existing.languageCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_COLLECTION_STATS_LANGUAGES)) {
    languages[code] = count;
  }
  return {
    version: 1,
    totalVolumes: existing.book_count,
    totalReads: existing.totalDownloads,
    uniqueAuthors: existing.authorCounts.size,
    distinctLanguages: existing.languageCounts.size,
    topWorks,
    topAuthors,
    topSubjects,
    eras,
    formats,
    languages,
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
  const genreCounts = new Map(HUB_GENRE_DEFS.map((def) => [def.slug, 0]));
  const languageHubCounts = new Map(HUB_LANGUAGE_DEFS.map((def) => [def.slug, 0]));
  const eraHubCounts = new Map(HUB_ERA_DEFS.map((def) => [def.slug, 0]));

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

    // Fixed hub counts (languages, eras, genres) in Pass 1
    const seenHubLangs = new Set();
    for (const rawLang of Array.isArray(book.languages) ? book.languages : []) {
      if (typeof rawLang !== 'string') continue;
      const code = rawLang.trim().toLowerCase();
      if (code && HUB_LANGUAGE_CODE_SET.has(code) && !seenHubLangs.has(code)) {
        seenHubLangs.add(code);
        languageHubCounts.set(code, (languageHubCounts.get(code) || 0) + 1);
      }
    }

    if (
      Number.isFinite(book.min_author_birth_year) &&
      Number.isFinite(book.max_author_death_year)
    ) {
      for (const era of HUB_ERA_DEFS) {
        if (
          book.min_author_birth_year <= era.endYear &&
          book.max_author_death_year >= era.startYear
        ) {
          eraHubCounts.set(era.slug, (eraHubCounts.get(era.slug) || 0) + 1);
        }
      }
    }

    const haystackParts = [];
    if (typeof book.title === 'string' && book.title) haystackParts.push(book.title);
    for (const rawSubj of Array.isArray(book.subjects) ? book.subjects : []) {
      if (typeof rawSubj === 'string' && rawSubj) haystackParts.push(rawSubj);
    }
    for (const rawShelf of rawShelves) {
      if (typeof rawShelf === 'string' && rawShelf && !/^browsing:/i.test(rawShelf)) {
        haystackParts.push(rawShelf);
      }
    }
    if (haystackParts.length > 0) {
      const haystack = haystackParts.join(' ');
      for (const matcher of COMPILED_HUB_GENRE_MATCHERS) {
        if (matcher.regex.test(haystack)) {
          genreCounts.set(matcher.def.slug, (genreCounts.get(matcher.def.slug) || 0) + 1);
        }
      }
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

  const finalizedCategories = finalizeKind(categoryMap, 1);
  const finalizedReadingLists = finalizeKind(readingListMap, minReadableCount);
  const finalizedAuthors = finalizeKind(authorMap, minReadableCount, maxAuthors);

  const winningAuthorSlugByKey = new Map();
  const winningAuthorStatsByKey = new Map();
  for (const row of finalizedAuthors) {
    const key = row.label.toLowerCase();
    const base = authorMap.get(key);
    if (!base) continue;
    winningAuthorSlugByKey.set(key, row.slug);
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

  const createCollectionAcc = (base) => ({
    book_count: base.book_count,
    totalDownloads: base.totalDownloads,
    works: [],
    authorCounts: new Map(),
    subjectCounts: new Map(),
    eras: {},
    formats: {},
    languageCounts: new Map(),
    clearance: { us: 0, life70: 0, life80: 0, life100: 0 },
  });

  const winningCategoryStatsByRaw = new Map();
  for (const row of finalizedCategories) {
    const base = categoryMap.get(row.raw_value);
    if (base) winningCategoryStatsByRaw.set(row.raw_value, createCollectionAcc(base));
  }

  const winningListStatsByRaw = new Map();
  for (const row of finalizedReadingLists) {
    const base = readingListMap.get(row.raw_value);
    if (base) winningListStatsByRaw.set(row.raw_value, createCollectionAcc(base));
  }

  const corpusAcc = {
    totalVolumes: 0,
    totalReads: 0,
    works: [],
    authorCounts: new Map(),
    subjectCounts: new Map(),
    centuries: {},
    formats: {},
    languageCounts: new Map(),
    clearance: { us: 0, life70: 0, life80: 0, life100: 0 },
  };

  // Pass 2: Accumulate full-corpus stats for winning authors, categories, reading lists, and global corpus
  for (const book of books) {
    if (!book || book.copyright === true || book.content_format === 'none') {
      continue;
    }

    const authorInfo = resolveAuthorKey(book);
    const authorStatsAcc = authorInfo ? winningAuthorStatsByKey.get(authorInfo.key) : null;
    const rawShelves = Array.isArray(book.bookshelves) ? book.bookshelves : [];

    const matchedCollectionAccs = [];
    if (winningCategoryStatsByRaw.size > 0 || winningListStatsByRaw.size > 0) {
      const seenCat = new Set();
      const seenList = new Set();
      for (const rawShelf of rawShelves) {
        if (typeof rawShelf !== 'string') continue;
        const shelf = rawShelf.trim();
        if (!shelf || /^browsing:/i.test(shelf)) continue;
        if (/^(?:category|categories):/i.test(shelf)) {
          if (seenCat.has(shelf)) continue;
          seenCat.add(shelf);
          const acc = winningCategoryStatsByRaw.get(shelf);
          if (acc) matchedCollectionAccs.push(acc);
        } else {
          if (seenList.has(shelf)) continue;
          seenList.add(shelf);
          const acc = winningListStatsByRaw.get(shelf);
          if (acc) matchedCollectionAccs.push(acc);
        }
      }
    }

    const downloadWeight = Number.isFinite(book.download_count) ? Math.max(0, book.download_count) : 0;
    const workItem =
      Number.isInteger(book.id) && book.id > 0
        ? {
            id: book.id,
            title: String(book.title || `Volume #${book.id}`).replace(/\s+/g, ' ').trim().slice(0, 180),
            downloadCount: downloadWeight,
          }
        : null;

    const uniqueSubjects = [];
    const seenSubjects = new Set();
    for (const rawSubj of Array.isArray(book.subjects) ? book.subjects : []) {
      if (typeof rawSubj !== 'string') continue;
      const cleaned = rawSubj.replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      const subjKey = cleaned.toLowerCase();
      if (seenSubjects.has(subjKey)) continue;
      seenSubjects.add(subjKey);
      uniqueSubjects.push({ key: subjKey, label: cleaned });
    }

    const fmt = typeof book.content_format === 'string' && book.content_format ? book.content_format : 'txt';
    const uniqueLangs = [];
    const seenLangs = new Set();
    for (const rawLang of Array.isArray(book.languages) ? book.languages : []) {
      if (typeof rawLang !== 'string') continue;
      const langCode = rawLang.trim().toLowerCase();
      if (!langCode || seenLangs.has(langCode)) continue;
      seenLangs.add(langCode);
      uniqueLangs.push(langCode);
    }

    const cleared70 = isBookClearedForTerm(book, 70, currentYear);
    const cleared80 = isBookClearedForTerm(book, 80, currentYear);
    const cleared100 = isBookClearedForTerm(book, 100, currentYear);
    const eraId = classifyEraBucketId(book);
    const linkedAuthorSlug = authorInfo
      ? winningAuthorSlugByKey.get(authorInfo.key) || null
      : null;

    // Global corpus rollup
    corpusAcc.totalVolumes++;
    corpusAcc.totalReads += downloadWeight;
    if (workItem) {
      pushTopWork(corpusAcc.works, workItem, MAX_COLLECTION_STATS_TOP_WORKS);
    }
    if (authorInfo) {
      const prevAuth = corpusAcc.authorCounts.get(authorInfo.key);
      if (prevAuth) {
        prevAuth.count++;
        prevAuth.reads += downloadWeight;
      } else {
        corpusAcc.authorCounts.set(authorInfo.key, {
          name: authorInfo.displayLabel,
          slug: linkedAuthorSlug,
          count: 1,
          reads: downloadWeight,
        });
      }
    }
    for (const subj of uniqueSubjects) {
      const prevSubj = corpusAcc.subjectCounts.get(subj.key);
      corpusAcc.subjectCounts.set(subj.key, {
        label: prevSubj ? prevSubj.label : subj.label,
        count: (prevSubj ? prevSubj.count : 0) + 1,
      });
    }
    if (eraId) {
      corpusAcc.centuries[eraId] = (corpusAcc.centuries[eraId] || 0) + 1;
    }
    corpusAcc.formats[fmt] = (corpusAcc.formats[fmt] || 0) + 1;
    for (const langCode of uniqueLangs) {
      corpusAcc.languageCounts.set(langCode, (corpusAcc.languageCounts.get(langCode) || 0) + 1);
    }
    corpusAcc.clearance.us++;
    if (cleared70) corpusAcc.clearance.life70++;
    if (cleared80) corpusAcc.clearance.life80++;
    if (cleared100) corpusAcc.clearance.life100++;

    if (!authorStatsAcc && matchedCollectionAccs.length === 0) {
      continue;
    }

    if (authorStatsAcc && authorInfo) {
      if (workItem) {
        pushTopWork(authorStatsAcc.works, workItem, MAX_AUTHOR_STATS_TOP_WORKS);
      }
      for (const subj of uniqueSubjects) {
        const prevSubj = authorStatsAcc.subjectCounts.get(subj.key);
        authorStatsAcc.subjectCounts.set(subj.key, {
          label: prevSubj ? prevSubj.label : subj.label,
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
        const prevShelf = authorStatsAcc.shelfCounts.get(shelfKey);
        authorStatsAcc.shelfCounts.set(shelfKey, {
          label: prevShelf ? prevShelf.label : cleaned,
          count: (prevShelf ? prevShelf.count : 0) + 1,
        });
      }
      authorStatsAcc.formats[fmt] = (authorStatsAcc.formats[fmt] || 0) + 1;
      for (const langCode of uniqueLangs) {
        authorStatsAcc.languageCounts.set(
          langCode,
          (authorStatsAcc.languageCounts.get(langCode) || 0) + 1
        );
      }
      const primaryAuthorsList = authorInfo.authors.filter(
        (a) => a && typeof a.name === 'string' && a.name.trim() && !NON_AUTHOR_ROLE_RE.test(a.name)
      );
      if (Array.isArray(book.translators) && book.translators.length > 0) {
        authorStatsAcc.authorship.translated++;
      }
      if (primaryAuthorsList.length > 1) {
        authorStatsAcc.authorship.coAuthored++;
      } else {
        authorStatsAcc.authorship.solo++;
      }
      authorStatsAcc.clearance.us++;
      if (cleared70) authorStatsAcc.clearance.life70++;
      if (cleared80) authorStatsAcc.clearance.life80++;
      if (cleared100) authorStatsAcc.clearance.life100++;
    }

    if (matchedCollectionAccs.length > 0) {
      for (const colAcc of matchedCollectionAccs) {
        if (workItem) {
          pushTopWork(colAcc.works, workItem, MAX_COLLECTION_STATS_TOP_WORKS);
        }
        if (authorInfo) {
          const prevAuth = colAcc.authorCounts.get(authorInfo.key);
          if (prevAuth) {
            prevAuth.count++;
            prevAuth.reads += downloadWeight;
          } else {
            colAcc.authorCounts.set(authorInfo.key, {
              name: authorInfo.displayLabel,
              slug: linkedAuthorSlug,
              count: 1,
              reads: downloadWeight,
            });
          }
        }
        for (const subj of uniqueSubjects) {
          const prevSubj = colAcc.subjectCounts.get(subj.key);
          colAcc.subjectCounts.set(subj.key, {
            label: prevSubj ? prevSubj.label : subj.label,
            count: (prevSubj ? prevSubj.count : 0) + 1,
          });
        }
        if (eraId) {
          colAcc.eras[eraId] = (colAcc.eras[eraId] || 0) + 1;
        }
        colAcc.formats[fmt] = (colAcc.formats[fmt] || 0) + 1;
        for (const langCode of uniqueLangs) {
          colAcc.languageCounts.set(langCode, (colAcc.languageCounts.get(langCode) || 0) + 1);
        }
        colAcc.clearance.us++;
        if (cleared70) colAcc.clearance.life70++;
        if (cleared80) colAcc.clearance.life80++;
        if (cleared100) colAcc.clearance.life100++;
      }
    }
  }

  for (const row of finalizedAuthors) {
    const statsAcc = winningAuthorStatsByKey.get(row.label.toLowerCase());
    if (statsAcc) {
      row.stats = finalizeAuthorStatsPayload(statsAcc);
    }
  }
  for (const row of finalizedCategories) {
    const statsAcc = winningCategoryStatsByRaw.get(row.raw_value);
    if (statsAcc) {
      row.stats = finalizeCollectionStatsPayload(statsAcc);
    }
  }
  for (const row of finalizedReadingLists) {
    const statsAcc = winningListStatsByRaw.get(row.raw_value);
    if (statsAcc) {
      row.stats = finalizeCollectionStatsPayload(statsAcc);
    }
  }

  const finalizedGenres = HUB_GENRE_DEFS.map((def) => {
    const count = genreCounts.get(def.slug) || 0;
    return {
      kind: 'genre',
      slug: def.slug,
      raw_value: def.topicId,
      label: def.label,
      book_count: count,
      us_book_count: count,
      birth_year: null,
      death_year: null,
      stats: null,
      updated_at: updatedAt,
    };
  });

  const finalizedLanguages = HUB_LANGUAGE_DEFS.map((def) => {
    const count = languageHubCounts.get(def.slug) || 0;
    return {
      kind: 'language',
      slug: def.slug,
      raw_value: def.raw_value,
      label: def.label,
      book_count: count,
      us_book_count: count,
      birth_year: null,
      death_year: null,
      stats: null,
      updated_at: updatedAt,
    };
  });

  const finalizedEras = HUB_ERA_DEFS.map((def) => {
    const count = eraHubCounts.get(def.slug) || 0;
    return {
      kind: 'era',
      slug: def.slug,
      raw_value: def.slug,
      label: def.label,
      book_count: count,
      us_book_count: count,
      birth_year: def.startYear,
      death_year: def.endYear,
      stats: null,
      updated_at: updatedAt,
    };
  });

  const datedAuthorsCount = finalizedAuthors.filter(
    (a) => typeof a.birth_year === 'number' || typeof a.death_year === 'number'
  ).length;
  const corpusFormats = {};
  for (const [fmt, count] of Object.entries(corpusAcc.formats)) {
    if (count > 0) corpusFormats[fmt] = count;
  }
  const corpusLanguages = {};
  for (const [code, count] of Array.from(corpusAcc.languageCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_COLLECTION_STATS_LANGUAGES)) {
    corpusLanguages[code] = count;
  }
  const corpusRow = {
    kind: 'corpus',
    slug: 'global',
    raw_value: 'archive',
    label: 'Bookarium Archive',
    book_count: corpusAcc.totalVolumes,
    us_book_count: corpusAcc.totalVolumes,
    birth_year: null,
    death_year: null,
    stats: {
      version: 1,
      totalVolumes: corpusAcc.totalVolumes,
      totalReads: corpusAcc.totalReads,
      datedAuthorsCount,
      distinctLanguages: corpusAcc.languageCounts.size,
      topWorks: corpusAcc.works
        .sort((a, b) => b.downloadCount - a.downloadCount || a.id - b.id)
        .slice(0, 10),
      topAuthors: Array.from(corpusAcc.authorCounts.values())
        .sort((a, b) => b.count - a.count || b.reads - a.reads || a.name.localeCompare(b.name))
        .slice(0, 10)
        .map((entry) => ({
          name: entry.name,
          slug: entry.slug,
          count: entry.count,
          reads: entry.reads,
        })),
      topSubjects: Array.from(corpusAcc.subjectCounts.values())
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, 10),
      centuries: { ...corpusAcc.centuries },
      formats: corpusFormats,
      languages: corpusLanguages,
      clearance: { ...corpusAcc.clearance },
    },
    updated_at: updatedAt,
  };

  return [
    ...finalizedCategories,
    ...finalizedReadingLists,
    ...finalizedAuthors,
    ...finalizedGenres,
    ...finalizedLanguages,
    ...finalizedEras,
    corpusRow,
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
  HUB_GENRE_DEFS,
  HUB_LANGUAGE_DEFS,
  HUB_ERA_DEFS,
  normalizeTaxonomySlug,
  formatTaxonomyLabel,
  classifyEraBucketId,
  buildCatalogTaxonomyRows,
  syncCatalogTaxonomies,
};
