/**
 * @module src/lib/compendium-stats-helpers
 * @scope Pure leaf statistical helper primitives shared by `/compendium` author and collection analytics engines (`PASSPORT_REPRESENTATIVES`, `FORMAT_DISPLAY_NAMES`, `getLanguageDisplayLabel`, `buildLanguageSlices`, `buildFormatSlices`, `buildRankedBars`, `buildPopularityBars`, `buildClearanceMeter`, `buildClearanceMetersFromFullStats`, `buildClearanceMetersFromBooks`, `resolveCollectionEraLabel`, `buildEraBars`).
 * @invariant Contain zero React, component, hook, network, or sibling compendium-utils imports; evaluate copyright regimes exclusively via `PASSPORT_REPRESENTATIVES` and `isBookPublicDomainInJurisdiction`; clamp cleared/restricted percentages deterministically within `[0, 100]`; cap language donuts at 5 named entries plus an `Other (N)` rollup while returning the uncapped `distinctCount`; and order era bars chronologically from `antiquity` through `c20`.
 * @rationale Centralizing shared rollup math and statutory representative constants eliminates drift between `compendium-author-stats.ts` and `compendium-collection-stats.ts` with a strictly unidirectional leaf dependency graph.
 * @adr ADR-036, ADR-093
 */

import type { CatalogBook } from '@/types/book.types';
import {
  isBookPublicDomainInJurisdiction,
  type JurisdictionRule,
} from '@/lib/copyright-engine';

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

export const FORMAT_DISPLAY_NAMES: Record<string, string> = {
  txt: 'Plain Text',
  epub: 'EPUB',
  html_zip: 'Illustrated HTML',
  none: 'Metadata Only',
};

const COLLECTION_ERA_ORDER: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'antiquity', label: 'Antiquity' },
  { id: 'medieval', label: 'Medieval' },
  { id: 'c16', label: '16th Century' },
  { id: 'c17', label: '17th Century' },
  { id: 'c18', label: '18th Century' },
  { id: 'c19', label: '19th Century' },
  { id: 'c20', label: '20th Century+' },
];

const COLLECTION_ERA_LABEL_MAP = new Map<string, string>(
  COLLECTION_ERA_ORDER.map((entry) => [entry.id, entry.label])
);

export interface StatsPopularityBar {
  id: number;
  title: string;
  downloadCount: number;
  percentOfMax: number;
}

export interface StatsRankedBar {
  label: string;
  count: number;
  percentOfMax: number;
}

export interface StatsProportionSlice {
  key: string;
  label: string;
  count: number;
  percent: number;
}

export interface StatsClearanceItem {
  rule: JurisdictionRule;
  label: string;
  clearedCount: number;
  restrictedCount: number;
  totalCount: number;
  percent: number;
  restrictedPercent: number;
}

export function getLanguageDisplayLabel(rawCode: string): string {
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

export function buildLanguageSlices(entries: Array<[string, number]>): {
  slices: StatsProportionSlice[];
  distinctCount: number;
} {
  const sortedLangs = entries
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const langTotal = sortedLangs.reduce((sum, [, n]) => sum + n, 0);
  const topLangs = sortedLangs.slice(0, 5);
  const otherLangCount = sortedLangs.slice(5).reduce((sum, [, n]) => sum + n, 0);
  const slices: StatsProportionSlice[] = [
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

export function buildFormatSlices(entries: Array<[string, number]>): StatsProportionSlice[] {
  const filtered = entries.filter(([, n]) => n > 0);
  const total = filtered.reduce((sum, [, n]) => sum + n, 0);
  return filtered
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => ({
      key,
      label: FORMAT_DISPLAY_NAMES[key] ?? key.toUpperCase(),
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    }));
}

export function buildRankedBars(
  counts: Map<string, { label: string; count: number }>,
  limit: number
): StatsRankedBar[] {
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

export function buildPopularityBars(
  works: ReadonlyArray<{ id: number; title: string; downloadCount: number }>,
  limit = 10
): StatsPopularityBar[] {
  const sliced = works.slice(0, limit);
  const maxReads = sliced[0]?.downloadCount || 0;
  if (maxReads <= 0) return [];
  return sliced.map((work) => ({
    id: work.id,
    title: work.title,
    downloadCount: work.downloadCount || 0,
    percentOfMax: Math.round(((work.downloadCount || 0) / maxReads) * 100),
  }));
}

export function buildClearanceMeter(
  rule: JurisdictionRule,
  label: string,
  clearedCount: number,
  totalCount: number
): StatsClearanceItem {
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

export function buildClearanceMetersFromFullStats(
  clearance: { us: number; life70: number; life80: number; life100: number },
  totalVolumes: number
): StatsClearanceItem[] {
  const byRule: Record<JurisdictionRule, number> = {
    US_PUBLIC_DOMAIN: clearance.us,
    LIFE_70: clearance.life70,
    LIFE_80: clearance.life80,
    LIFE_100: clearance.life100,
  };
  return PASSPORT_REPRESENTATIVES.map((rep) =>
    buildClearanceMeter(rep.rule, rep.label, byRule[rep.rule], totalVolumes)
  );
}

export function buildClearanceMetersFromBooks(
  books: readonly CatalogBook[],
  currentYear: number
): StatsClearanceItem[] {
  return PASSPORT_REPRESENTATIVES.map((rep) => {
    let clearedCount = 0;
    for (const book of books) {
      if (isBookPublicDomainInJurisdiction(book, rep.country, currentYear).isAllowed) {
        clearedCount += 1;
      }
    }
    return buildClearanceMeter(rep.rule, rep.label, clearedCount, books.length);
  });
}

export function resolveCollectionEraLabel(eraId: string): string {
  return COLLECTION_ERA_LABEL_MAP.get(eraId) ?? eraId;
}

export function buildEraBars(eraCounts: Record<string, number>): StatsRankedBar[] {
  const present = COLLECTION_ERA_ORDER.map((era) => ({
    label: era.label,
    count: Math.max(0, Number(eraCounts[era.id] || 0)),
  })).filter((item) => item.count > 0);
  const maxCount = present.reduce((max, item) => Math.max(max, item.count), 0);
  return present.map((item) => ({
    label: item.label,
    count: item.count,
    percentOfMax: maxCount > 0 ? Math.round((item.count / maxCount) * 100) : 0,
  }));
}
