/**
 * @module src/lib/compendium-utils
 * @scope Pure client+server reference utilities for `/compendium`: author bibliography partitioning (`partitionAuthorBibliography`), in-memory lifespan contemporaries matching (`findAuthorContemporaries`), directory filtering & sorting (`filterAndSortCompendiumAuthors`, `filterAndSortTaxonomies`), chronological century bucketing (`buildAuthorTimelineBuckets`), 4-rule regional-conglomerate Public Domain Passport evaluation (`buildPublicDomainPassport`), pure author statistics aggregation (`buildAuthorStatsSnapshot`), and academic citation formatting (`buildAcademicCitations`).
 * @invariant Contain zero React, component, hook, network, or server-only imports; canonicalize contributor names strictly via `normalizeAuthorSlug` (`src/lib/seo-hubs.ts`) so nobility/parenthetical variants match `public.catalog_taxonomies.slug`; evaluate all four copyright statutes (`US_PUBLIC_DOMAIN`, `LIFE_70`, `LIFE_80`, `LIFE_100`) and regional conglomerate membership exclusively via `src/lib/copyright-engine.ts` (`getCountryMembershipContext`, preserving conglomerate labels alongside `userMembershipLabel`); compute author statistics strictly from already-loaded in-memory data with explicit `isSampled` flagging; and emit deterministic non-empty citation strings across `mla`, `apa`, `chicago`, and `bibtex`.
 * @rationale Keeping bibliography partitioning, lifespan overlap calculations, statutory passport generation, author statistics aggregation, and citation synthesis pure and testable in isolation lets `/compendium` run directory exploration, author charts, and Book Dossier rendering with zero redundant database queries.
 * @adr ADR-036, ADR-093
 */

import type { CatalogBook } from '@/types/book.types';
import type { AuthorFullStats, CatalogTaxonomyItem } from '@/types/catalog.types';
import {
  getCountryMembershipContext,
  getJurisdictionRuleDescription,
  getJurisdictionTermYears,
  isBookPublicDomainInJurisdiction,
  isNonAuthorContributor,
  normalizeCountryCode,
  parseLifespansFromName,
  type JurisdictionRule,
} from '@/lib/copyright-engine';
import { formatAuthorDisplayName, normalizeAuthorSlug } from '@/lib/seo-hubs';

export type CompendiumAuthorSort =
  | 'books_desc'
  | 'name_asc'
  | 'name_desc'
  | 'birth_asc'
  | 'death_desc';

export type CompendiumTaxonomySort = 'books_desc' | 'name_asc' | 'name_desc';

export interface CompendiumAuthorFilters {
  query?: string;
  letter?: string;
  eraStart?: number;
  eraEnd?: number;
  minBooks?: number;
  sort?: CompendiumAuthorSort;
}

export interface AuthorBibliographyPartition {
  worksByAuthor: CatalogBook[];
  relatedWorks: CatalogBook[];
}

export interface PublicDomainPassportEntry {
  rule: JurisdictionRule;
  representativeCountry: string;
  label: string;
  statutoryBasis: string;
  isAllowed: boolean;
  isUserJurisdiction: boolean;
  userMembershipLabel?: string;
  latestDeathYear: number | null;
  enteredPublicDomainYear: number | null;
  publicDomainYear?: number;
  reason?: string;
}

export interface PublicDomainPassport {
  userCountry: string;
  userRule: JurisdictionRule;
  userMembershipLabel: string;
  latestDeathYear: number | null;
  anchorContributorLabel?: string;
  entries: PublicDomainPassportEntry[];
}

export interface AcademicCitations {
  mla: string;
  apa: string;
  chicago: string;
  bibtex: string;
}

export interface CompendiumTimelineBucket {
  id: string;
  label: string;
  rangeLabel: string;
  startYear: number;
  endYear: number;
  authors: CatalogTaxonomyItem[];
}

const TIMELINE_BUCKET_DEFS: ReadonlyArray<{
  id: string;
  label: string;
  rangeLabel: string;
  startYear: number;
  endYear: number;
  match: (anchorYear: number) => boolean;
}> = [
  { id: 'antiquity', label: 'Antiquity', rangeLabel: 'Before 500 CE', startYear: -800, endYear: 499, match: (y) => y < 500 },
  { id: 'medieval', label: 'Medieval Era', rangeLabel: '500–1499', startYear: 500, endYear: 1499, match: (y) => y >= 500 && y <= 1499 },
  { id: 'c16', label: '16th Century', rangeLabel: '1500–1599', startYear: 1500, endYear: 1599, match: (y) => y >= 1500 && y <= 1599 },
  { id: 'c17', label: '17th Century', rangeLabel: '1600–1699', startYear: 1600, endYear: 1699, match: (y) => y >= 1600 && y <= 1699 },
  { id: 'c18', label: '18th Century', rangeLabel: '1700–1799', startYear: 1700, endYear: 1799, match: (y) => y >= 1700 && y <= 1799 },
  { id: 'c19', label: '19th Century', rangeLabel: '1800–1899', startYear: 1800, endYear: 1899, match: (y) => y >= 1800 && y <= 1899 },
  { id: 'c20', label: '20th Century', rangeLabel: '1900+', startYear: 1900, endYear: 1960, match: (y) => y >= 1900 },
];

const PASSPORT_REPRESENTATIVES: ReadonlyArray<{
  rule: JurisdictionRule;
  country: string;
  label: string;
}> = [
  { rule: 'US_PUBLIC_DOMAIN', country: 'US', label: 'United States & Territories' },
  { rule: 'LIFE_70', country: 'FR', label: 'EU-27, UK, Canada & Default (Life + 70)' },
  { rule: 'LIFE_80', country: 'CO', label: 'Life + 75 / 80 Jurisdictions (Life + 80)' },
  { rule: 'LIFE_100', country: 'MX', label: 'Life + 95 / 100 Jurisdictions (Life + 100)' },
];

/**
 * Partitions an FTS `/api/books?search=<author>` batch into exact works authored by `targetAuthorName`
 * versus secondary mentions, biographies, or anthologies matching the same search tokens.
 */
export function partitionAuthorBibliography(
  books: readonly CatalogBook[],
  targetAuthorName: string
): AuthorBibliographyPartition {
  const targetSlug = normalizeAuthorSlug(targetAuthorName);
  if (!targetSlug) {
    return { worksByAuthor: [], relatedWorks: [...books] };
  }

  const worksByAuthor: CatalogBook[] = [];
  const relatedWorks: CatalogBook[] = [];

  for (const book of books) {
    const authors = Array.isArray(book.authors) ? book.authors : [];
    const isExactMatch = authors.some(
      (author) => author?.name && normalizeAuthorSlug(author.name) === targetSlug
    );
    if (isExactMatch) {
      worksByAuthor.push(book);
    } else {
      relatedWorks.push(book);
    }
  }

  return { worksByAuthor, relatedWorks };
}

/**
 * Finds verified literary contemporaries whose recorded lifespans overlap with `targetAuthor`
 * purely in memory over `public.catalog_taxonomies` (`kind = 'author'`).
 */
export function findAuthorContemporaries(
  targetAuthor: CatalogTaxonomyItem | null | undefined,
  allAuthors: readonly CatalogTaxonomyItem[],
  limit = 8
): CatalogTaxonomyItem[] {
  if (!targetAuthor || limit <= 0) return [];
  const targetBirth = targetAuthor.birth_year;
  const targetDeath = targetAuthor.death_year;
  if (typeof targetBirth !== 'number' || typeof targetDeath !== 'number') {
    return [];
  }

  const targetSlug = targetAuthor.slug.toLowerCase();
  const overlapping = allAuthors.filter((candidate) => {
    if (candidate.slug.toLowerCase() === targetSlug) return false;
    if (typeof candidate.birth_year !== 'number' || typeof candidate.death_year !== 'number') {
      return false;
    }
    return candidate.birth_year <= targetDeath && candidate.death_year >= targetBirth;
  });

  return overlapping
    .sort((a, b) => {
      const aMid = ((a.birth_year ?? 0) + (a.death_year ?? 0)) / 2;
      const bMid = ((b.birth_year ?? 0) + (b.death_year ?? 0)) / 2;
      const tMid = (targetBirth + targetDeath) / 2;
      const diff = Math.abs(aMid - tMid) - Math.abs(bMid - tMid);
      if (diff !== 0) return diff;
      return b.book_count - a.book_count;
    })
    .slice(0, limit);
}

/**
 * Extracts the first uppercase A–Z letter of an author's canonical display name for jump-bar filtering.
 */
export function getAuthorInitialLetter(author: Pick<CatalogTaxonomyItem, 'label'>): string {
  const display = formatAuthorDisplayName(author.label) || author.label;
  const normalized = display
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  const firstChar = normalized[0] ?? '';
  return /^[A-Z]$/.test(firstChar) ? firstChar : '#';
}

/**
 * Filters and sorts pre-aggregated `catalog_taxonomies` authors purely in client memory.
 */
export function filterAndSortCompendiumAuthors(
  authors: readonly CatalogTaxonomyItem[],
  filters: CompendiumAuthorFilters = {}
): CatalogTaxonomyItem[] {
  const cleanQuery = (filters.query ?? '').trim().toLowerCase();
  const cleanLetter = (filters.letter ?? '').trim().toUpperCase();
  const minBooks = typeof filters.minBooks === 'number' && filters.minBooks > 0 ? filters.minBooks : 0;
  const hasEraStart = typeof filters.eraStart === 'number';
  const hasEraEnd = typeof filters.eraEnd === 'number';
  const sort = filters.sort ?? 'books_desc';

  const filtered = authors.filter((author) => {
    if (minBooks > 0 && author.book_count < minBooks) return false;
    if (cleanQuery) {
      const display = (formatAuthorDisplayName(author.label) || author.label).toLowerCase();
      const raw = (author.raw_value || '').toLowerCase();
      if (!display.includes(cleanQuery) && !raw.includes(cleanQuery)) return false;
    }
    if (cleanLetter && getAuthorInitialLetter(author) !== cleanLetter) {
      return false;
    }
    if (hasEraStart || hasEraEnd) {
      const birth = author.birth_year;
      const death = author.death_year;
      if (typeof birth !== 'number' && typeof death !== 'number') return false;
      const effBirth = typeof birth === 'number' ? birth : (death as number);
      const effDeath = typeof death === 'number' ? death : (birth as number);
      if (hasEraStart && effDeath < (filters.eraStart as number)) return false;
      if (hasEraEnd && effBirth > (filters.eraEnd as number)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    const aName = formatAuthorDisplayName(a.label) || a.label;
    const bName = formatAuthorDisplayName(b.label) || b.label;
    switch (sort) {
      case 'name_asc':
        return aName.localeCompare(bName);
      case 'name_desc':
        return bName.localeCompare(aName);
      case 'birth_asc': {
        const aBirth = typeof a.birth_year === 'number' ? a.birth_year : Number.POSITIVE_INFINITY;
        const bBirth = typeof b.birth_year === 'number' ? b.birth_year : Number.POSITIVE_INFINITY;
        return aBirth - bBirth || aName.localeCompare(bName);
      }
      case 'death_desc': {
        const aDeath = typeof a.death_year === 'number' ? a.death_year : Number.NEGATIVE_INFINITY;
        const bDeath = typeof b.death_year === 'number' ? b.death_year : Number.NEGATIVE_INFINITY;
        return bDeath - aDeath || aName.localeCompare(bName);
      }
      case 'books_desc':
      default:
        return b.book_count - a.book_count || aName.localeCompare(bName);
    }
  });
}

/**
 * Filters and sorts Reading Lists or Main Categories purely in client memory.
 */
export function filterAndSortTaxonomies(
  items: readonly CatalogTaxonomyItem[],
  options: { query?: string; sort?: CompendiumTaxonomySort } = {}
): CatalogTaxonomyItem[] {
  const cleanQuery = (options.query ?? '').trim().toLowerCase();
  const sort = options.sort ?? 'books_desc';

  const filtered = cleanQuery
    ? items.filter(
        (item) =>
          item.label.toLowerCase().includes(cleanQuery) ||
          item.raw_value.toLowerCase().includes(cleanQuery)
      )
    : [...items];

  return filtered.sort((a, b) => {
    switch (sort) {
      case 'name_asc':
        return a.label.localeCompare(b.label);
      case 'name_desc':
        return b.label.localeCompare(a.label);
      case 'books_desc':
      default:
        return b.book_count - a.book_count || a.label.localeCompare(b.label);
    }
  });
}

function resolveLatestContributorAnchor(book: CatalogBook): {
  deathYear: number | null;
  contributorLabel?: string;
} {
  const contributors: Array<{ name?: string; death_year?: number | null; role: 'author' | 'translator' }> = [
    ...(Array.isArray(book.authors) ? book.authors.map((a) => ({ ...a, role: 'author' as const })) : []),
    ...(Array.isArray(book.translators)
      ? book.translators.map((t) => ({ ...t, role: 'translator' as const }))
      : []),
  ];
  let latest: number | null = null;
  let contributorLabel: string | undefined;

  for (const person of contributors) {
    const rawName = person?.name ?? '';
    if (!rawName || isNonAuthorContributor(rawName)) continue;
    const deathYear =
      typeof person.death_year === 'number'
        ? person.death_year
        : parseLifespansFromName(rawName).deathYear;
    if (typeof deathYear === 'number' && Number.isFinite(deathYear)) {
      if (latest === null || deathYear > latest) {
        latest = deathYear;
        const display = formatAuthorDisplayName(rawName) || rawName;
        contributorLabel = `${display} (${person.role})`;
      }
    }
  }

  return { deathYear: latest, ...(contributorLabel ? { contributorLabel } : {}) };
}

/**
 * Computes a 4-rule multi-jurisdictional Public Domain Passport (`US`, `Life+70`, `Life+80`, `Life+100`)
 * preserving regional conglomerate labels alongside the visitor's specific membership badge.
 */
export function buildPublicDomainPassport(
  book: CatalogBook,
  userCountry?: string | null,
  currentYear: number = new Date().getFullYear()
): PublicDomainPassport {
  const normalizedCountry = normalizeCountryCode(userCountry);
  const membership = getCountryMembershipContext(normalizedCountry);
  const userRule = membership.rule;
  const anchor = resolveLatestContributorAnchor(book);
  const latestDeathYear = anchor.deathYear;

  const entries: PublicDomainPassportEntry[] = PASSPORT_REPRESENTATIVES.map((rep) => {
    const isUser = rep.rule === userRule;
    const targetCountry = isUser ? normalizedCountry : rep.country;
    const evaluation = isBookPublicDomainInJurisdiction(book, targetCountry, currentYear);
    const termYears = getJurisdictionTermYears(rep.rule);
    const enteredYear =
      rep.rule !== 'US_PUBLIC_DOMAIN' && latestDeathYear !== null
        ? latestDeathYear + termYears + 1
        : null;

    return {
      rule: rep.rule,
      representativeCountry: targetCountry,
      label: rep.label,
      statutoryBasis: getJurisdictionRuleDescription(rep.rule, targetCountry),
      isAllowed: evaluation.isAllowed,
      isUserJurisdiction: isUser,
      ...(isUser ? { userMembershipLabel: membership.membershipLabel } : {}),
      latestDeathYear,
      enteredPublicDomainYear: evaluation.isAllowed ? enteredYear : null,
      ...(typeof evaluation.publicDomainYear === 'number'
        ? { publicDomainYear: evaluation.publicDomainYear }
        : {}),
      ...(evaluation.reason ? { reason: evaluation.reason } : {}),
    };
  });

  return {
    userCountry: normalizedCountry,
    userRule,
    userMembershipLabel: membership.membershipLabel,
    latestDeathYear,
    ...(anchor.contributorLabel ? { anchorContributorLabel: anchor.contributorLabel } : {}),
    entries,
  };
}

function getPrimaryAuthorDisplay(book: CatalogBook): {
  display: string;
  raw: string;
  surname: string;
} {
  const raw = book.authors?.[0]?.name?.trim() || 'Anonymous';
  const display = formatAuthorDisplayName(raw) || raw;
  const parts = display.split(/\s+/).filter(Boolean);
  const surname = parts.length > 0 ? parts[parts.length - 1] : display;
  return { display, raw, surname };
}

function toBibtexKey(surname: string, bookId: number): string {
  const clean = surname
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return `${clean || 'work'}_pg${bookId}`;
}

function escapeBibtexValue(value: string): string {
  return value.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Generates pure scholarly citations (`MLA`, `APA`, `Chicago`, `BibTeX`) for a public-domain edition.
 */
export function buildAcademicCitations(
  book: CatalogBook,
  canonicalUrl: string
): AcademicCitations {
  const { display, raw, surname } = getPrimaryAuthorDisplay(book);
  const title = (book.title || `Volume #${book.id}`).replace(/\s+/g, ' ').trim();
  const translatorDisplay = book.translators?.[0]?.name
    ? formatAuthorDisplayName(book.translators[0].name)
    : '';
  const mlaAuthor = raw.includes(',') ? raw : display;
  const mlaTranslator = translatorDisplay ? ` Translated by ${translatorDisplay}.` : '';
  const apaTranslator = translatorDisplay ? ` (${translatorDisplay}, Trans.).` : '';
  const chicagoTranslator = translatorDisplay ? ` Translated by ${translatorDisplay}.` : '';
  const yearNote = 'n.d.';
  const archiveLabel = `Bookarium / Project Gutenberg Archive #${book.id}`;
  const bibKey = toBibtexKey(surname, book.id);
  const bibTranslator = translatorDisplay
    ? `,\n  translator = {${escapeBibtexValue(translatorDisplay)}}`
    : '';

  return {
    mla: `${mlaAuthor}. *${title}*.${mlaTranslator} ${archiveLabel}, ${canonicalUrl}.`,
    apa: `${mlaAuthor} (${yearNote}). *${title}*.${apaTranslator} ${archiveLabel}. ${canonicalUrl}`,
    chicago: `${mlaAuthor}. *${title}*.${chicagoTranslator} ${archiveLabel}. ${canonicalUrl}.`,
    bibtex: `@book{${bibKey},\n  author = {${escapeBibtexValue(mlaAuthor)}},\n  title = {${escapeBibtexValue(title)}}${bibTranslator},\n  note = {${escapeBibtexValue(archiveLabel)}},\n  url = {${canonicalUrl}}\n}`,
  };
}

export interface AuthorStatsPopularityBar {
  id: number;
  title: string;
  downloadCount: number;
  percentOfMax: number;
}

export interface AuthorStatsRankedBar {
  label: string;
  count: number;
  percentOfMax: number;
}

export interface AuthorStatsProportionSlice {
  key: string;
  label: string;
  count: number;
  percent: number;
}

export interface AuthorStatsClearanceItem {
  rule: JurisdictionRule;
  label: string;
  clearedCount: number;
  restrictedCount: number;
  totalCount: number;
  percent: number;
  restrictedPercent: number;
}

export interface AuthorStatsTimelineRow {
  slug: string;
  rawValue: string;
  label: string;
  startYear: number;
  endYear: number;
  birthYear: number | null;
  deathYear: number | null;
  isPrimary: boolean;
  isEstimatedStart: boolean;
  isEstimatedEnd: boolean;
}

export interface AuthorStatsSnapshot {
  sourceMode: 'full_catalog' | 'sample';
  totalIndexedVolumes: number;
  usClearedVolumes: number | null;
  loadedWorksCount: number;
  relatedWorksCount: number;
  sampleReadsTotal: number;
  catalogRank: { rank: number; total: number } | null;
  distinctLanguagesCount: number;
  isSampled: boolean;
  popularityBars: AuthorStatsPopularityBar[];
  subjectBars: AuthorStatsRankedBar[];
  bookshelfBars: AuthorStatsRankedBar[];
  formatSlices: AuthorStatsProportionSlice[];
  languageSlices: AuthorStatsProportionSlice[];
  authorshipSplit: {
    solo: number;
    coAuthored: number;
    translated: number;
  };
  clearanceMeters: AuthorStatsClearanceItem[];
  lifespanTimeline: {
    minYear: number;
    maxYear: number;
    rows: AuthorStatsTimelineRow[];
    statutoryReleases: Array<{
      rule: 'LIFE_70' | 'LIFE_80' | 'LIFE_100';
      label: string;
      year: number;
    }>;
  } | null;
}

function getLanguageDisplayLabel(rawCode: string): string {
  const code = rawCode.trim().toLowerCase();
  if (!code) return 'Unknown';
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const displayNames = new Intl.DisplayNames(['en'], { type: 'language' });
      const resolved = displayNames.of(code);
      if (resolved) return resolved;
    }
  } catch {
    // Graceful fallback to uppercase code
  }
  return code.toUpperCase();
}

const FORMAT_DISPLAY_NAMES: Record<string, string> = {
  txt: 'Plain Text',
  epub: 'EPUB',
  html_zip: 'Illustrated HTML',
  none: 'Metadata Only',
};

function buildLanguageSlices(entries: Array<[string, number]>): {
  slices: AuthorStatsProportionSlice[];
  distinctCount: number;
} {
  const sortedLangs = entries
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const langTotal = sortedLangs.reduce((sum, [, n]) => sum + n, 0);
  const topLangs = sortedLangs.slice(0, 5);
  const otherLangCount = sortedLangs.slice(5).reduce((sum, [, n]) => sum + n, 0);
  const slices: AuthorStatsProportionSlice[] = [
    ...topLangs.map(([code, count]) => ({
      key: code,
      label: getLanguageDisplayLabel(code),
      count,
      percent: langTotal > 0 ? Math.round((count / langTotal) * 100) : 0,
    })),
    ...(otherLangCount > 0
      ? [
          {
            key: 'other',
            label: `Other (${sortedLangs.length - 5})`,
            count: otherLangCount,
            percent: langTotal > 0 ? Math.round((otherLangCount / langTotal) * 100) : 0,
          },
        ]
      : []),
  ];
  return { slices, distinctCount: sortedLangs.length };
}

function buildRankedBars(
  counts: Map<string, { label: string; count: number }>,
  limit: number
): AuthorStatsRankedBar[] {
  const sorted = Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
  const maxCount = sorted[0]?.count ?? 0;
  return sorted.map((item) => ({
    label: item.label,
    count: item.count,
    percentOfMax: maxCount > 0 ? Math.round((item.count / maxCount) * 100) : 0,
  }));
}

function buildClearanceMeter(
  rule: JurisdictionRule,
  label: string,
  clearedCount: number,
  totalCount: number
): AuthorStatsClearanceItem {
  const safeTotal = Math.max(0, totalCount);
  const safeCleared = Math.max(0, Math.min(clearedCount, safeTotal));
  const restrictedCount = Math.max(0, safeTotal - safeCleared);
  const percent = safeTotal > 0 ? Math.round((safeCleared / safeTotal) * 100) : 0;
  const restrictedPercent = safeTotal > 0 ? Math.max(0, 100 - percent) : 0;
  return {
    rule,
    label,
    clearedCount: safeCleared,
    restrictedCount,
    totalCount: safeTotal,
    percent,
    restrictedPercent,
  };
}

/**
 * Computes author statistics strictly in memory (`0` R2 downloads), preferring weekly
 * full-corpus `fullStats` when available and falling back seamlessly to the loaded `limit: 48` sample.
 */
export function buildAuthorStatsSnapshot(input: {
  worksByAuthor: readonly CatalogBook[];
  relatedWorksCount: number;
  authorTaxonomy: CatalogTaxonomyItem | null;
  allAuthors: readonly CatalogTaxonomyItem[];
  contemporaries: readonly CatalogTaxonomyItem[];
  authorDisplayName: string;
  fullStats?: AuthorFullStats | null;
  currentYear?: number;
}): AuthorStatsSnapshot {
  const {
    worksByAuthor,
    relatedWorksCount,
    authorTaxonomy,
    allAuthors,
    contemporaries,
    authorDisplayName,
    fullStats = null,
    currentYear = new Date().getFullYear(),
  } = input;

  const hasFullStats = Boolean(fullStats && fullStats.version === 1 && fullStats.totalVolumes > 0);
  const loadedWorksCount = hasFullStats ? fullStats!.totalVolumes : worksByAuthor.length;
  const totalIndexedVolumes = hasFullStats
    ? fullStats!.totalVolumes
    : (authorTaxonomy?.book_count ?? worksByAuthor.length);
  const usClearedVolumes = hasFullStats
    ? fullStats!.clearance.us
    : typeof authorTaxonomy?.us_book_count === 'number'
      ? authorTaxonomy.us_book_count
      : null;
  const sampleReadsTotal = hasFullStats
    ? fullStats!.totalReads
    : worksByAuthor.reduce(
        (sum, book) => sum + (typeof book.download_count === 'number' ? book.download_count : 0),
        0
      );

  let catalogRank: { rank: number; total: number } | null = null;
  if (authorTaxonomy && allAuthors.length > 0) {
    const sorted = [...allAuthors].sort(
      (a, b) => b.book_count - a.book_count || a.label.localeCompare(b.label)
    );
    const idx = sorted.findIndex((a) => a.slug.toLowerCase() === authorTaxonomy.slug.toLowerCase());
    if (idx >= 0) {
      catalogRank = { rank: idx + 1, total: sorted.length };
    }
  }

  let popularityBars: AuthorStatsPopularityBar[] = [];
  let subjectBars: AuthorStatsRankedBar[] = [];
  let bookshelfBars: AuthorStatsRankedBar[] = [];
  let formatSlices: AuthorStatsProportionSlice[] = [];
  let languageSlices: AuthorStatsProportionSlice[] = [];
  let distinctLanguagesCount = 0;
  let authorshipSplit = { solo: 0, coAuthored: 0, translated: 0 };
  let clearanceMeters: AuthorStatsClearanceItem[] = [];

  if (hasFullStats && fullStats) {
    const maxReads = fullStats.topWorks[0]?.downloadCount || 0;
    popularityBars =
      maxReads > 0
        ? fullStats.topWorks.slice(0, 10).map((work) => ({
            id: work.id,
            title: work.title,
            downloadCount: work.downloadCount || 0,
            percentOfMax: Math.round(((work.downloadCount || 0) / maxReads) * 100),
          }))
        : [];

    const maxSubj = fullStats.topSubjects[0]?.count ?? 0;
    subjectBars = fullStats.topSubjects.slice(0, 8).map((item) => ({
      label: item.label,
      count: item.count,
      percentOfMax: maxSubj > 0 ? Math.round((item.count / maxSubj) * 100) : 0,
    }));

    const maxShelf = fullStats.topBookshelves[0]?.count ?? 0;
    bookshelfBars = fullStats.topBookshelves.slice(0, 6).map((item) => ({
      label: item.label,
      count: item.count,
      percentOfMax: maxShelf > 0 ? Math.round((item.count / maxShelf) * 100) : 0,
    }));

    const formatEntries = Object.entries(fullStats.formats).filter(([, n]) => n > 0);
    const formatTotal = formatEntries.reduce((sum, [, n]) => sum + n, 0);
    formatSlices = formatEntries
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([key, count]) => ({
        key,
        label: FORMAT_DISPLAY_NAMES[key] ?? key.toUpperCase(),
        count,
        percent: formatTotal > 0 ? Math.round((count / formatTotal) * 100) : 0,
      }));

    const langRollup = buildLanguageSlices(Object.entries(fullStats.languages));
    distinctLanguagesCount = langRollup.distinctCount;
    languageSlices = langRollup.slices;

    authorshipSplit = { ...fullStats.authorship };
    const clearanceByRule: Record<JurisdictionRule, number> = {
      US_PUBLIC_DOMAIN: fullStats.clearance.us,
      LIFE_70: fullStats.clearance.life70,
      LIFE_80: fullStats.clearance.life80,
      LIFE_100: fullStats.clearance.life100,
    };
    clearanceMeters = PASSPORT_REPRESENTATIVES.map((rep) =>
      buildClearanceMeter(rep.rule, rep.label, clearanceByRule[rep.rule], fullStats.totalVolumes)
    );
  } else {
    // Popularity horizontal bars (top 10 by download_count)
    const sortedByReads = [...worksByAuthor]
      .sort((a, b) => (b.download_count || 0) - (a.download_count || 0) || a.id - b.id)
      .slice(0, 10);
    const maxReads = sortedByReads[0]?.download_count || 0;
    popularityBars =
      maxReads > 0
        ? sortedByReads.map((book) => ({
            id: book.id,
            title: book.title,
            downloadCount: book.download_count || 0,
            percentOfMax: Math.round(((book.download_count || 0) / maxReads) * 100),
          }))
        : [];

    // Subjects, bookshelves, formats, languages, authorship split
    const subjectCounts = new Map<string, { label: string; count: number }>();
    const shelfCounts = new Map<string, { label: string; count: number }>();
    const formatCounts = new Map<string, number>();
    const languageCounts = new Map<string, number>();
    let solo = 0;
    let coAuthored = 0;
    let translated = 0;

    for (const book of worksByAuthor) {
      const uniqueSubjects = new Set<string>();
      for (const rawSubject of book.subjects ?? []) {
        const cleaned = rawSubject.replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (uniqueSubjects.has(key)) continue;
        uniqueSubjects.add(key);
        const existing = subjectCounts.get(key);
        subjectCounts.set(key, {
          label: existing?.label ?? cleaned,
          count: (existing?.count ?? 0) + 1,
        });
      }

      const uniqueShelves = new Set<string>();
      for (const rawShelf of book.bookshelves ?? []) {
        const cleaned = rawShelf.replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (uniqueShelves.has(key)) continue;
        uniqueShelves.add(key);
        const existing = shelfCounts.get(key);
        shelfCounts.set(key, {
          label: existing?.label ?? cleaned,
          count: (existing?.count ?? 0) + 1,
        });
      }

      const fmt = book.content_format ?? 'txt';
      formatCounts.set(fmt, (formatCounts.get(fmt) ?? 0) + 1);

      const uniqueLangs = new Set(
        (book.languages ?? []).map((lang) => lang.trim().toLowerCase()).filter(Boolean)
      );
      for (const lang of uniqueLangs) {
        languageCounts.set(lang, (languageCounts.get(lang) ?? 0) + 1);
      }

      const primaryAuthors = (book.authors ?? []).filter(
        (a) => a?.name && !isNonAuthorContributor(a.name)
      );
      const hasTranslator = Array.isArray(book.translators) && book.translators.length > 0;
      if (hasTranslator) translated += 1;
      if (primaryAuthors.length > 1) {
        coAuthored += 1;
      } else {
        solo += 1;
      }
    }

    subjectBars = buildRankedBars(subjectCounts, 8);
    bookshelfBars = buildRankedBars(shelfCounts, 6);

    const formatTotal = Array.from(formatCounts.values()).reduce((sum, n) => sum + n, 0);
    formatSlices = Array.from(formatCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([key, count]) => ({
        key,
        label: FORMAT_DISPLAY_NAMES[key] ?? key.toUpperCase(),
        count,
        percent: formatTotal > 0 ? Math.round((count / formatTotal) * 100) : 0,
      }));

    const langRollup = buildLanguageSlices(Array.from(languageCounts.entries()));
    distinctLanguagesCount = langRollup.distinctCount;
    languageSlices = langRollup.slices;

    authorshipSplit = { solo, coAuthored, translated };
    clearanceMeters = PASSPORT_REPRESENTATIVES.map((rep) => {
      let clearedCount = 0;
      for (const book of worksByAuthor) {
        if (isBookPublicDomainInJurisdiction(book, rep.country, currentYear).isAllowed) {
          clearedCount += 1;
        }
      }
      return buildClearanceMeter(rep.rule, rep.label, clearedCount, worksByAuthor.length);
    });
  }

  // Lifespan & contemporaries Gantt timeline
  const timelineCandidates: Array<{ item: CatalogTaxonomyItem; isPrimary: boolean }> = [];
  if (
    authorTaxonomy &&
    (typeof authorTaxonomy.birth_year === 'number' || typeof authorTaxonomy.death_year === 'number')
  ) {
    timelineCandidates.push({ item: authorTaxonomy, isPrimary: true });
  }
  for (const peer of contemporaries.slice(0, 8)) {
    if (typeof peer.birth_year === 'number' || typeof peer.death_year === 'number') {
      timelineCandidates.push({ item: peer, isPrimary: false });
    }
  }

  let lifespanTimeline: AuthorStatsSnapshot['lifespanTimeline'] = null;
  if (timelineCandidates.length > 0) {
    const rows: AuthorStatsTimelineRow[] = timelineCandidates.map(({ item, isPrimary }) => {
      const birthYear = typeof item.birth_year === 'number' ? item.birth_year : null;
      const deathYear = typeof item.death_year === 'number' ? item.death_year : null;
      const isEstimatedStart = birthYear === null;
      const isEstimatedEnd = deathYear === null;
      const startYear = birthYear !== null ? birthYear : (deathYear as number) - 45;
      const endYear = deathYear !== null ? deathYear : (birthYear as number) + 45;
      return {
        slug: item.slug,
        rawValue: item.raw_value || item.label,
        label: isPrimary
          ? authorDisplayName || formatAuthorDisplayName(item.label) || item.label
          : formatAuthorDisplayName(item.label) || item.label,
        startYear,
        endYear: Math.max(startYear, endYear),
        birthYear,
        deathYear,
        isPrimary,
        isEstimatedStart,
        isEstimatedEnd,
      };
    });

    const primaryDeath =
      authorTaxonomy && typeof authorTaxonomy.death_year === 'number'
        ? authorTaxonomy.death_year
        : null;
    const statutoryReleases: Array<{
      rule: 'LIFE_70' | 'LIFE_80' | 'LIFE_100';
      label: string;
      year: number;
    }> =
      primaryDeath !== null
        ? [
            { rule: 'LIFE_70', label: 'Life+70', year: primaryDeath + 71 },
            { rule: 'LIFE_80', label: 'Life+80', year: primaryDeath + 81 },
            { rule: 'LIFE_100', label: 'Life+100', year: primaryDeath + 101 },
          ]
        : [];

    const allStarts = rows.map((r) => r.startYear);
    const allEnds = [...rows.map((r) => r.endYear), ...statutoryReleases.map((s) => s.year)];
    const rawMin = Math.min(...allStarts);
    const rawMax = Math.max(...allEnds);
    const padding = Math.max(5, Math.round((rawMax - rawMin) * 0.04));

    lifespanTimeline = {
      minYear: rawMin - padding,
      maxYear: rawMax + padding,
      rows,
      statutoryReleases,
    };
  }

  return {
    sourceMode: hasFullStats ? 'full_catalog' : 'sample',
    totalIndexedVolumes,
    usClearedVolumes,
    loadedWorksCount,
    relatedWorksCount,
    sampleReadsTotal,
    catalogRank,
    distinctLanguagesCount,
    isSampled: hasFullStats ? false : totalIndexedVolumes > loadedWorksCount,
    popularityBars,
    subjectBars,
    bookshelfBars,
    formatSlices,
    languageSlices,
    authorshipSplit,
    clearanceMeters,
    lifespanTimeline,
  };
}

/**
 * Groups dated `catalog_taxonomies` authors chronologically into canonical historical buckets
 * purely in client memory (excluding undated records).
 */
export function buildAuthorTimelineBuckets(
  authors: readonly CatalogTaxonomyItem[],
  options: { query?: string; minBooks?: number } = {}
): CompendiumTimelineBucket[] {
  const cleanQuery = (options.query ?? '').trim().toLowerCase();
  const minBooks = typeof options.minBooks === 'number' && options.minBooks > 0 ? options.minBooks : 0;

  const grouped = new Map<string, CatalogTaxonomyItem[]>();

  for (const author of authors) {
    if (minBooks > 0 && author.book_count < minBooks) continue;
    const birth = author.birth_year;
    const death = author.death_year;
    if (typeof birth !== 'number' && typeof death !== 'number') continue;

    if (cleanQuery) {
      const display = (formatAuthorDisplayName(author.label) || author.label).toLowerCase();
      const raw = (author.raw_value || '').toLowerCase();
      if (!display.includes(cleanQuery) && !raw.includes(cleanQuery)) continue;
    }

    const anchorYear = typeof birth === 'number' ? birth : (death as number) - 45;
    const bucketDef =
      TIMELINE_BUCKET_DEFS.find((def) => def.match(anchorYear)) ??
      TIMELINE_BUCKET_DEFS[TIMELINE_BUCKET_DEFS.length - 1];
    const list = grouped.get(bucketDef.id) ?? [];
    list.push(author);
    grouped.set(bucketDef.id, list);
  }

  return TIMELINE_BUCKET_DEFS.flatMap((def) => {
    const entries = grouped.get(def.id);
    if (!entries || entries.length === 0) return [];
    const sorted = [...entries].sort((a, b) => {
      const aYear = typeof a.birth_year === 'number' ? a.birth_year : (a.death_year as number) - 45;
      const bYear = typeof b.birth_year === 'number' ? b.birth_year : (b.death_year as number) - 45;
      return aYear - bYear || b.book_count - a.book_count;
    });
    return [
      {
        id: def.id,
        label: def.label,
        rangeLabel: def.rangeLabel,
        startYear: def.startYear,
        endYear: def.endYear,
        authors: sorted,
      },
    ];
  });
}
