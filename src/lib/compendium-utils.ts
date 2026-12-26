/**
 * @module src/lib/compendium-utils
 * @scope Pure client+server reference utilities for `/compendium`: author bibliography partitioning (`partitionAuthorBibliography`), in-memory lifespan contemporaries matching (`findAuthorContemporaries`), directory filtering & sorting (`filterAndSortCompendiumAuthors`, `filterAndSortTaxonomies`), chronological century bucketing (`buildAuthorTimelineBuckets`), 4-rule regional-conglomerate Public Domain Passport evaluation (`buildPublicDomainPassport`), and academic citation formatting (`buildAcademicCitations`) — re-exporting pure author statistics aggregation (`buildAuthorStatsSnapshot` and `AuthorStats*` types) from `src/lib/compendium-author-stats.ts`.
 * @invariant Contain zero React, component, hook, network, or server-only imports; canonicalize contributor names strictly via `normalizeAuthorSlug` (`src/lib/seo-hubs.ts`) so nobility/parenthetical variants match `public.catalog_taxonomies.slug`; evaluate all four copyright statutes (`US_PUBLIC_DOMAIN`, `LIFE_70`, `LIFE_80`, `LIFE_100`) and regional conglomerate membership exclusively via `src/lib/copyright-engine.ts` (`getCountryMembershipContext`, preserving conglomerate labels alongside `userMembershipLabel`); delegate author statistics aggregation and `PASSPORT_REPRESENTATIVES` to `src/lib/compendium-author-stats.ts`; and emit deterministic non-empty citation strings across `mla`, `apa`, `chicago`, and `bibtex`.
 * @rationale Keeping bibliography partitioning, lifespan overlap calculations, statutory passport generation, and citation synthesis pure and testable in isolation — with author statistics rolled up in `compendium-author-stats.ts` — lets `/compendium` run directory exploration, author charts, and Book Dossier rendering with zero redundant database queries.
 * @adr ADR-036, ADR-093
 */

import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';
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
import {
  PASSPORT_REPRESENTATIVES,
  buildAuthorStatsSnapshot,
  type AuthorStatsPopularityBar,
  type AuthorStatsRankedBar,
  type AuthorStatsProportionSlice,
  type AuthorStatsClearanceItem,
  type AuthorStatsTimelineRow,
  type AuthorStatsSnapshot,
} from './compendium-author-stats';

export {
  buildAuthorStatsSnapshot,
  type AuthorStatsPopularityBar,
  type AuthorStatsRankedBar,
  type AuthorStatsProportionSlice,
  type AuthorStatsClearanceItem,
  type AuthorStatsTimelineRow,
  type AuthorStatsSnapshot,
};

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
