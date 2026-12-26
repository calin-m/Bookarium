/**
 * @module src/lib/compendium-author-stats
 * @scope Pure client+server author statistics aggregation engine (`buildAuthorStatsSnapshot`, `PASSPORT_REPRESENTATIVES`) and `AuthorStats*` snapshot contracts for `/compendium` author dossiers, synthesizing popularity bars, ranked subject/bookshelf lists, language/format proportion slices, authorship splits, 4-statute clearance meters, and lifespan Gantt timelines purely in memory.
 * @invariant Contain zero React, component, hook, network, or `compendium-utils.ts` imports; prefer weekly pre-aggregated `AuthorFullStats` when `version === 1 && totalVolumes > 0` and fall back seamlessly to already-loaded `worksByAuthor` (`limit: 48`) with explicit `isSampled` flagging; evaluate all four statutory regimes via `PASSPORT_REPRESENTATIVES` and `isBookPublicDomainInJurisdiction`; and clamp cleared/restricted percentages deterministically within `[0, 100]`.
 * @rationale Extracting author statistics rollup and shared `PASSPORT_REPRESENTATIVES` into a leaf module cuts `compendium-utils.ts` in half with strictly unidirectional imports (`compendium-utils.ts -> compendium-author-stats.ts`) and enables focused unit testing.
 * @adr ADR-036, ADR-093
 */

import type { CatalogBook } from '@/types/book.types';
import type { AuthorFullStats, CatalogTaxonomyItem } from '@/types/catalog.types';
import {
  isBookPublicDomainInJurisdiction,
  isNonAuthorContributor,
  type JurisdictionRule,
} from '@/lib/copyright-engine';
import { formatAuthorDisplayName } from '@/lib/seo-hubs';

export const PASSPORT_REPRESENTATIVES: ReadonlyArray<{
  rule: JurisdictionRule;
  country: string;
  label: string;
}> = [
  { rule: 'US_PUBLIC_DOMAIN', country: 'US', label: 'United States & Territories' },
  { rule: 'LIFE_70', country: 'FR', label: 'EU-27, UK, Canada & Default (Life + 70)' },
  { rule: 'LIFE_80', country: 'CO', label: 'Life + 75 / 80 Jurisdictions (Life + 80)' },
  { rule: 'LIFE_100', country: 'MX', label: 'Life + 95 / 100 Jurisdictions (Life + 100)' },
];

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
