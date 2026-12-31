/**
 * @module src/lib/compendium-collection-stats
 * @scope Pure client+server collection statistics aggregation engine (`buildCollectionStatsSnapshot`) and snapshot contracts for `/compendium?collection=<slug>` inline Reading Lists and Archive Categories, synthesizing popularity bars, linked top-author rankings, subject distributions, chronological era spreads, format/language donuts, and 4-statute clearance meters purely in memory.
 * @invariant Contain zero React, component, hook, network, or `compendium-utils.ts` imports; prefer weekly pre-aggregated `CollectionFullStats` when `version === 1 && totalVolumes > 0` and fall back gracefully to loaded `books` (`limit: 48`) with explicit `isSampled` flagging; link verified `topAuthors` against `allAuthors` using `normalizeAuthorSlug` so clicking verified contributors navigates in-SPA; and delegate shared rollup math to `src/lib/compendium-stats-helpers.ts`.
 * @rationale Mirroring `compendium-author-stats.ts` as a focused leaf module enables zero-schema Reading List & Category analytics with clean unidirectional dependencies and targeted unit testing.
 * @adr ADR-036, ADR-093
 */

import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem, CollectionFullStats } from '@/types/catalog.types';
import { isNonAuthorContributor } from '@/lib/copyright-engine';
import { formatAuthorDisplayName, normalizeAuthorSlug } from '@/lib/seo-hubs';
import {
  buildClearanceMetersFromBooks,
  buildClearanceMetersFromFullStats,
  buildEraBars,
  buildFormatSlices,
  buildLanguageSlices,
  buildPopularityBars,
  buildRankedBars,
  type StatsClearanceItem,
  type StatsPopularityBar,
  type StatsProportionSlice,
  type StatsRankedBar,
} from './compendium-stats-helpers';

export interface CollectionStatsAuthorBar extends StatsRankedBar {
  name: string;
  slug: string | null;
  rawAuthorValue: string | null;
  reads: number;
}

export interface CollectionStatsSnapshot {
  sourceMode: 'full_catalog' | 'sample';
  totalIndexedVolumes: number;
  totalReads: number;
  loadedWorksCount: number;
  catalogRank: { rank: number; total: number } | null;
  uniqueAuthorsCount: number;
  distinctLanguagesCount: number;
  isSampled: boolean;
  popularityBars: StatsPopularityBar[];
  topAuthorBars: CollectionStatsAuthorBar[];
  subjectBars: StatsRankedBar[];
  eraBars: StatsRankedBar[];
  formatSlices: StatsProportionSlice[];
  languageSlices: StatsProportionSlice[];
  clearanceMeters: StatsClearanceItem[];
}

function classifySampleBookEraId(book: CatalogBook): string | null {
  const deathYears: number[] = [];
  const birthYears: number[] = [];
  for (const author of book.authors ?? []) {
    if (typeof author.death_year === 'number' && Number.isFinite(author.death_year)) {
      deathYears.push(author.death_year);
    }
    if (typeof author.birth_year === 'number' && Number.isFinite(author.birth_year)) {
      birthYears.push(author.birth_year);
    }
  }
  const maxDeath = deathYears.length > 0 ? Math.max(...deathYears) : null;
  const minBirth = birthYears.length > 0 ? Math.min(...birthYears) : null;
  const anchor = maxDeath !== null ? maxDeath : minBirth !== null ? minBirth + 45 : null;
  if (anchor === null) return null;
  if (anchor < 500) return 'antiquity';
  if (anchor < 1500) return 'medieval';
  if (anchor < 1600) return 'c16';
  if (anchor < 1700) return 'c17';
  if (anchor < 1800) return 'c18';
  if (anchor < 1900) return 'c19';
  return 'c20';
}

export function buildCollectionStatsSnapshot(input: {
  books: readonly CatalogBook[];
  collectionTaxonomy: CatalogTaxonomyItem | null;
  siblingCollections: readonly CatalogTaxonomyItem[];
  allAuthors: readonly CatalogTaxonomyItem[];
  fullStats?: CollectionFullStats | null;
  currentYear?: number;
}): CollectionStatsSnapshot {
  const {
    books,
    collectionTaxonomy,
    siblingCollections,
    allAuthors,
    fullStats = null,
    currentYear = new Date().getFullYear(),
  } = input;

  const hasFullStats = Boolean(fullStats && fullStats.version === 1 && fullStats.totalVolumes > 0);
  const loadedWorksCount = hasFullStats ? fullStats!.totalVolumes : books.length;
  const totalIndexedVolumes = hasFullStats
    ? fullStats!.totalVolumes
    : (collectionTaxonomy?.book_count ?? books.length);
  const totalReads = hasFullStats
    ? fullStats!.totalReads
    : books.reduce(
        (sum, book) => sum + (typeof book.download_count === 'number' ? book.download_count : 0),
        0
      );

  let catalogRank: { rank: number; total: number } | null = null;
  if (collectionTaxonomy && siblingCollections.length > 0) {
    const sortedSiblings = [...siblingCollections].sort(
      (a, b) => b.book_count - a.book_count || a.label.localeCompare(b.label)
    );
    const idx = sortedSiblings.findIndex(
      (item) => item.slug.toLowerCase() === collectionTaxonomy.slug.toLowerCase()
    );
    if (idx >= 0) {
      catalogRank = { rank: idx + 1, total: sortedSiblings.length };
    }
  }

  const authorLookupBySlug = new Map<string, CatalogTaxonomyItem>();
  for (const author of allAuthors) {
    if (author.slug) authorLookupBySlug.set(author.slug.toLowerCase(), author);
  }

  let popularityBars: StatsPopularityBar[] = [];
  let topAuthorBars: CollectionStatsAuthorBar[] = [];
  let subjectBars: StatsRankedBar[] = [];
  let eraBars: StatsRankedBar[] = [];
  let formatSlices: StatsProportionSlice[] = [];
  let languageSlices: StatsProportionSlice[] = [];
  let uniqueAuthorsCount = 0;
  let distinctLanguagesCount = 0;
  let clearanceMeters: StatsClearanceItem[] = [];

  if (hasFullStats && fullStats) {
    popularityBars = buildPopularityBars(fullStats.topWorks, 10);

    const slicedAuthors = fullStats.topAuthors.slice(0, 10);
    const maxAuthorCount = slicedAuthors[0]?.count ?? 0;
    topAuthorBars = slicedAuthors.map((entry) => {
      const slugCandidate = entry.slug?.toLowerCase() || normalizeAuthorSlug(entry.name);
      const matchedTaxonomy = slugCandidate ? authorLookupBySlug.get(slugCandidate) : undefined;
      return {
        name: entry.name,
        label: entry.name,
        slug: matchedTaxonomy?.slug ?? entry.slug ?? null,
        rawAuthorValue: matchedTaxonomy ? matchedTaxonomy.raw_value || matchedTaxonomy.label : null,
        count: entry.count,
        reads: entry.reads,
        percentOfMax: maxAuthorCount > 0 ? Math.round((entry.count / maxAuthorCount) * 100) : 0,
      };
    });

    const maxSubj = fullStats.topSubjects[0]?.count ?? 0;
    subjectBars = fullStats.topSubjects.slice(0, 8).map((item) => ({
      label: item.label,
      count: item.count,
      percentOfMax: maxSubj > 0 ? Math.round((item.count / maxSubj) * 100) : 0,
    }));

    eraBars = buildEraBars(fullStats.eras);
    formatSlices = buildFormatSlices(Object.entries(fullStats.formats));

    const langRollup = buildLanguageSlices(Object.entries(fullStats.languages));
    languageSlices = langRollup.slices;
    distinctLanguagesCount =
      typeof fullStats.distinctLanguages === 'number' && fullStats.distinctLanguages >= langRollup.distinctCount
        ? fullStats.distinctLanguages
        : langRollup.distinctCount;
    uniqueAuthorsCount = Math.max(0, fullStats.uniqueAuthors);
    clearanceMeters = buildClearanceMetersFromFullStats(fullStats.clearance, fullStats.totalVolumes);
  } else {
    const sortedByReads = [...books]
      .sort((a, b) => (b.download_count || 0) - (a.download_count || 0) || a.id - b.id)
      .map((book) => ({
        id: book.id,
        title: book.title,
        downloadCount: book.download_count || 0,
      }));
    popularityBars = buildPopularityBars(sortedByReads, 10);

    const authorCounts = new Map<
      string,
      { name: string; slug: string | null; rawAuthorValue: string | null; count: number; reads: number }
    >();
    const subjectCounts = new Map<string, { label: string; count: number }>();
    const formatCounts = new Map<string, number>();
    const languageCounts = new Map<string, number>();
    const eraCounts: Record<string, number> = {};

    for (const book of books) {
      const readsWeight = typeof book.download_count === 'number' ? Math.max(0, book.download_count) : 0;
      const primaryAuthors = (book.authors ?? []).filter(
        (a) => a?.name && !isNonAuthorContributor(a.name)
      );
      const firstAuthor = primaryAuthors[0];
      if (firstAuthor?.name) {
        const displayLabel = formatAuthorDisplayName(firstAuthor.name) || firstAuthor.name.trim();
        const slugCandidate = normalizeAuthorSlug(displayLabel);
        const key = slugCandidate || displayLabel.toLowerCase();
        const matchedTaxonomy = slugCandidate ? authorLookupBySlug.get(slugCandidate) : undefined;
        const prev = authorCounts.get(key);
        if (prev) {
          prev.count += 1;
          prev.reads += readsWeight;
        } else {
          authorCounts.set(key, {
            name: displayLabel,
            slug: matchedTaxonomy?.slug ?? null,
            rawAuthorValue: matchedTaxonomy ? matchedTaxonomy.raw_value || matchedTaxonomy.label : null,
            count: 1,
            reads: readsWeight,
          });
        }
      }

      const uniqueSubjects = new Set<string>();
      for (const rawSubject of book.subjects ?? []) {
        const cleaned = rawSubject.replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        if (uniqueSubjects.has(key)) continue;
        uniqueSubjects.add(key);
        const prevSubj = subjectCounts.get(key);
        subjectCounts.set(key, {
          label: prevSubj?.label ?? cleaned,
          count: (prevSubj?.count ?? 0) + 1,
        });
      }

      const eraId = classifySampleBookEraId(book);
      if (eraId) {
        eraCounts[eraId] = (eraCounts[eraId] || 0) + 1;
      }

      const fmt = book.content_format ?? 'txt';
      formatCounts.set(fmt, (formatCounts.get(fmt) ?? 0) + 1);

      const uniqueLangs = new Set(
        (book.languages ?? []).map((lang) => lang.trim().toLowerCase()).filter(Boolean)
      );
      for (const lang of uniqueLangs) {
        languageCounts.set(lang, (languageCounts.get(lang) ?? 0) + 1);
      }
    }

    uniqueAuthorsCount = authorCounts.size;
    const sortedAuthors = Array.from(authorCounts.values())
      .sort((a, b) => b.count - a.count || b.reads - a.reads || a.name.localeCompare(b.name))
      .slice(0, 10);
    const maxAuthorCount = sortedAuthors[0]?.count ?? 0;
    topAuthorBars = sortedAuthors.map((entry) => ({
      name: entry.name,
      label: entry.name,
      slug: entry.slug,
      rawAuthorValue: entry.rawAuthorValue,
      count: entry.count,
      reads: entry.reads,
      percentOfMax: maxAuthorCount > 0 ? Math.round((entry.count / maxAuthorCount) * 100) : 0,
    }));

    subjectBars = buildRankedBars(subjectCounts, 8);
    eraBars = buildEraBars(eraCounts);
    formatSlices = buildFormatSlices(Array.from(formatCounts.entries()));

    const langRollup = buildLanguageSlices(Array.from(languageCounts.entries()));
    languageSlices = langRollup.slices;
    distinctLanguagesCount = langRollup.distinctCount;

    clearanceMeters = buildClearanceMetersFromBooks(books, currentYear);
  }

  return {
    sourceMode: hasFullStats ? 'full_catalog' : 'sample',
    totalIndexedVolumes,
    totalReads,
    loadedWorksCount,
    catalogRank,
    uniqueAuthorsCount,
    distinctLanguagesCount,
    isSampled: hasFullStats ? false : totalIndexedVolumes > loadedWorksCount,
    popularityBars,
    topAuthorBars,
    subjectBars,
    eraBars,
    formatSlices,
    languageSlices,
    clearanceMeters,
  };
}
