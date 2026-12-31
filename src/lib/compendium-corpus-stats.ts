/**
 * @module src/lib/compendium-corpus-stats
 * @scope Pure client+server macro archive observatory rollup engine (`buildCorpusStatsSnapshot`) and snapshot contracts for `/compendium?tab=observatory`, combining weekly full-corpus `CorpusFullStats` (`kind = 'corpus', slug = 'global'`) with an instant in-memory directory-index fallback synthesized from `CatalogTaxonomiesResponse`.
 * @invariant Contain zero React, component, hook, network, or `compendium-utils.ts` imports; prefer weekly pre-aggregated `CorpusFullStats` when `version === 1 && totalVolumes > 0` and fall back deterministically to `taxonomies` (`sourceMode: 'directory_fallback'`) without fabricating zero clearances; link verified `topAuthors` against `allAuthors` using `normalizeAuthorSlug`; order centuries chronologically via `buildEraBars`; and delegate shared rollup math to `src/lib/compendium-stats-helpers.ts`.
 * @rationale Keeping macro archive statistics pure and leaf-scoped isolates `/compendium`'s Archive Observatory from runtime `GROUP BY` scans and lets offline or pre-sync visitors explore instant catalog insights.
 * @adr ADR-036, ADR-093
 */

import type { CatalogTaxonomyItem, CorpusFullStats } from '@/types/catalog.types';
import { normalizeAuthorSlug } from '@/lib/seo-hubs';
import {
  buildClearanceMetersFromFullStats,
  buildEraBars,
  buildFormatSlices,
  buildLanguageSlices,
  buildPopularityBars,
  type StatsClearanceItem,
  type StatsPopularityBar,
  type StatsProportionSlice,
  type StatsRankedBar,
} from './compendium-stats-helpers';

export interface CorpusStatsAuthorBar extends StatsRankedBar {
  name: string;
  slug: string | null;
  rawAuthorValue: string | null;
  reads: number;
}

export interface CorpusStatsSnapshot {
  sourceMode: 'full_catalog' | 'directory_fallback';
  totalVolumes: number;
  totalReads: number;
  datedAuthorsCount: number;
  distinctLanguagesCount: number;
  totalCollectionsCount: number;
  popularityBars: StatsPopularityBar[];
  topAuthorBars: CorpusStatsAuthorBar[];
  subjectBars: StatsRankedBar[];
  centuryBars: StatsRankedBar[];
  formatSlices: StatsProportionSlice[];
  languageSlices: StatsProportionSlice[];
  clearanceMeters: StatsClearanceItem[];
}

export function buildCorpusStatsSnapshot(input: {
  fullStats?: CorpusFullStats | null;
  authors: readonly CatalogTaxonomyItem[];
  readingLists: readonly CatalogTaxonomyItem[];
  categories: readonly CatalogTaxonomyItem[];
  languages?: readonly CatalogTaxonomyItem[];
  eras?: readonly CatalogTaxonomyItem[];
}): CorpusStatsSnapshot {
  const {
    fullStats = null,
    authors,
    readingLists,
    categories,
    languages = [],
    eras = [],
  } = input;

  const totalCollectionsCount = readingLists.length + categories.length;
  const authorLookupBySlug = new Map<string, CatalogTaxonomyItem>();
  for (const author of authors) {
    if (author.slug) authorLookupBySlug.set(author.slug.toLowerCase(), author);
  }

  const hasFullStats = Boolean(fullStats && fullStats.version === 1 && fullStats.totalVolumes > 0);
  if (hasFullStats && fullStats) {
    const popularityBars = buildPopularityBars(fullStats.topWorks, 10);

    const slicedAuthors = fullStats.topAuthors.slice(0, 10);
    const maxAuthorCount = slicedAuthors[0]?.count ?? 0;
    const topAuthorBars: CorpusStatsAuthorBar[] = slicedAuthors.map((entry) => {
      const slugCandidate = entry.slug?.toLowerCase() || normalizeAuthorSlug(entry.name);
      const matched = slugCandidate ? authorLookupBySlug.get(slugCandidate) : undefined;
      return {
        name: entry.name,
        label: entry.name,
        slug: matched?.slug ?? entry.slug ?? null,
        rawAuthorValue: matched ? matched.raw_value || matched.label : null,
        count: entry.count,
        reads: entry.reads,
        percentOfMax: maxAuthorCount > 0 ? Math.round((entry.count / maxAuthorCount) * 100) : 0,
      };
    });

    const maxSubj = fullStats.topSubjects[0]?.count ?? 0;
    const subjectBars: StatsRankedBar[] = fullStats.topSubjects.slice(0, 10).map((item) => ({
      label: item.label,
      count: item.count,
      percentOfMax: maxSubj > 0 ? Math.round((item.count / maxSubj) * 100) : 0,
    }));

    const centuryBars = buildEraBars(fullStats.centuries);
    const formatSlices = buildFormatSlices(Object.entries(fullStats.formats));
    const langRollup = buildLanguageSlices(Object.entries(fullStats.languages));
    const distinctLanguagesCount =
      typeof fullStats.distinctLanguages === 'number' &&
      fullStats.distinctLanguages >= langRollup.distinctCount
        ? fullStats.distinctLanguages
        : langRollup.distinctCount;
    const clearanceMeters = buildClearanceMetersFromFullStats(
      fullStats.clearance,
      fullStats.totalVolumes
    );

    return {
      sourceMode: 'full_catalog',
      totalVolumes: fullStats.totalVolumes,
      totalReads: fullStats.totalReads,
      datedAuthorsCount: fullStats.datedAuthorsCount,
      distinctLanguagesCount,
      totalCollectionsCount,
      popularityBars,
      topAuthorBars,
      subjectBars,
      centuryBars,
      formatSlices,
      languageSlices: langRollup.slices,
      clearanceMeters,
    };
  }

  // Instant directory-index fallback (pre-sync or offline)
  const datedAuthorsCount = authors.filter(
    (a) => typeof a.birth_year === 'number' || typeof a.death_year === 'number'
  ).length;
  const langEntries: Array<[string, number]> = languages
    .filter((l) => l.book_count > 0)
    .map((l) => [l.slug, l.book_count]);
  const langRollup = buildLanguageSlices(langEntries);
  const totalFromLanguages = langEntries.reduce((sum, [, n]) => sum + n, 0);
  const totalFromCategories = categories.reduce((sum, item) => sum + Math.max(0, item.book_count), 0);

  const sortedAuthors = [...authors]
    .sort((a, b) => b.book_count - a.book_count || a.label.localeCompare(b.label))
    .slice(0, 10);
  const maxAuthorCount = sortedAuthors[0]?.book_count ?? 0;
  const topAuthorBars: CorpusStatsAuthorBar[] = sortedAuthors.map((author) => ({
    name: author.label,
    label: author.label,
    slug: author.slug,
    rawAuthorValue: author.raw_value || author.label,
    count: author.book_count,
    reads: 0,
    percentOfMax: maxAuthorCount > 0 ? Math.round((author.book_count / maxAuthorCount) * 100) : 0,
  }));

  const maxEraCount = eras.reduce((max, era) => Math.max(max, era.book_count), 0);
  const centuryBars: StatsRankedBar[] = eras
    .filter((era) => era.book_count > 0)
    .map((era) => ({
      label: era.label,
      count: era.book_count,
      percentOfMax: maxEraCount > 0 ? Math.round((era.book_count / maxEraCount) * 100) : 0,
    }));

  return {
    sourceMode: 'directory_fallback',
    totalVolumes: totalFromLanguages || totalFromCategories,
    totalReads: 0,
    datedAuthorsCount,
    distinctLanguagesCount: langRollup.distinctCount,
    totalCollectionsCount,
    popularityBars: [],
    topAuthorBars,
    subjectBars: [],
    centuryBars,
    formatSlices: [],
    languageSlices: langRollup.slices,
    clearanceMeters: [],
  };
}
