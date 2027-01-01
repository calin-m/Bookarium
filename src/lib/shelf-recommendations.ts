/**
 * @module src/lib/shelf-recommendations
 * @scope Pure keyless bookshelf taste-profile and client-side re-ranking engine (`deriveShelfTasteProfile`, `rankShelfRecommendations`, `MAX_SHELF_RECOMMENDATIONS`) mapping saved, favorite, rated, and read volumes to at most 2 canonical `GENRE_HUBS` `topicId`s and excluding already-known books locally.
 * @invariant Contain zero network, database, or store imports; map genre facets strictly through `resolvePrimaryGenreHubForBook` so outbound catalog fetches remain confined to the 32 canonical single-facet `topic=` keys (`32 × 4 = 128` global Edge CDN keys); dampen affinity for `<= 2★` ratings; exclude every saved, favorite, rated, finished, and currently-reading book ID client-side; cap same-author results at 2 per strip; and break score ties deterministically by `book.id ASC`.
 * @rationale Computing affinity weights and exclusions strictly in the browser unlocks personalized "What to Read Next?" suggestions with zero AI API keys, zero new database tables, and near-100% shared Edge CDN cache hits.
 * @adr ADR-038, ADR-080, ADR-090
 */

import {
  resolvePrimaryGenreHubForBook,
  type GenreHubDefinition,
} from '@/lib/seo-hubs';
import type { CatalogBook, ReadingStatus } from '@/types/book.types';

export const MAX_SHELF_RECOMMENDATIONS = 8;
const MAX_PER_AUTHOR = 2;

export interface ShelfTasteProfileInput {
  savedBooks: CatalogBook[];
  favoriteBooks: CatalogBook[];
  favoriteBookIds: number[];
  bookRatings: Record<number, number>;
  bookStatuses: Record<number, ReadingStatus>;
}

export interface ShelfTasteProfile {
  primaryGenre: GenreHubDefinition;
  secondaryGenre: GenreHubDefinition | null;
  excludedBookIds: Set<number>;
  preferredTokens: Map<string, number>;
  preferredAuthors: Map<string, number>;
  preferredLanguages: Map<string, number>;
}

export interface RankedShelfRecommendation {
  book: CatalogBook;
  score: number;
  reason: string;
}

function normalizeToken(raw: string): string {
  return raw.trim().toLowerCase();
}

function normalizeAuthorKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function computeBookWeight(
  bookId: number,
  isFavorite: boolean,
  rating: number | undefined,
  status: ReadingStatus | undefined
): number {
  let weight = 1;
  if (isFavorite) weight += 2.5;
  if (status === 'finished') weight += 1.5;
  else if (status === 'currently_reading') weight += 1.0;

  if (typeof rating === 'number' && Number.isFinite(rating)) {
    if (rating >= 5) weight += 3.0;
    else if (rating === 4) weight += 2.0;
    else if (rating === 3) weight += 0.5;
    else if (rating <= 2) weight -= 3.5;
  }

  return weight;
}

function collectNormalizedTokens(book: CatalogBook): string[] {
  const seen = new Set<string>();
  for (const raw of [...(book.subjects || []), ...(book.bookshelves || [])]) {
    if (typeof raw !== 'string') continue;
    const cleaned = normalizeToken(raw.replace(/^category:\s*/i, ''));
    if (cleaned.length >= 3) seen.add(cleaned);
  }
  return Array.from(seen);
}

/**
 * Derives a compact client-side taste profile from the reader's shelf, favorites, ratings, and statuses.
 * Returns `null` when no positively weighted book yields a canonical `GENRE_HUBS` facet.
 */
export function deriveShelfTasteProfile(input: ShelfTasteProfileInput): ShelfTasteProfile | null {
  const favoriteSet = new Set<number>(input.favoriteBookIds || []);
  for (const fav of input.favoriteBooks || []) {
    favoriteSet.add(fav.id);
  }

  const excludedBookIds = new Set<number>();
  for (const id of favoriteSet) excludedBookIds.add(id);
  for (const book of input.savedBooks || []) excludedBookIds.add(book.id);
  for (const rawId of Object.keys(input.bookRatings || {})) {
    const id = Number(rawId);
    if (Number.isInteger(id) && id > 0) excludedBookIds.add(id);
  }
  for (const [rawId, status] of Object.entries(input.bookStatuses || {})) {
    const id = Number(rawId);
    if (
      Number.isInteger(id) &&
      id > 0 &&
      (status === 'finished' || status === 'currently_reading')
    ) {
      excludedBookIds.add(id);
    }
  }

  const uniqueBooks = new Map<number, CatalogBook>();
  for (const book of [...(input.savedBooks || []), ...(input.favoriteBooks || [])]) {
    if (!uniqueBooks.has(book.id)) {
      uniqueBooks.set(book.id, book);
    }
  }

  if (uniqueBooks.size === 0) return null;

  const genreScores = new Map<string, { hub: GenreHubDefinition; score: number }>();
  const preferredTokens = new Map<string, number>();
  const preferredAuthors = new Map<string, number>();
  const preferredLanguages = new Map<string, number>();

  for (const book of uniqueBooks.values()) {
    const weight = computeBookWeight(
      book.id,
      favoriteSet.has(book.id),
      input.bookRatings?.[book.id],
      input.bookStatuses?.[book.id]
    );
    if (weight <= 0) continue;

    const hub = resolvePrimaryGenreHubForBook(book.subjects, book.bookshelves);
    if (hub) {
      const existing = genreScores.get(hub.slug);
      if (existing) existing.score += weight;
      else genreScores.set(hub.slug, { hub, score: weight });
    }

    for (const token of collectNormalizedTokens(book)) {
      preferredTokens.set(token, (preferredTokens.get(token) ?? 0) + weight);
    }

    for (const author of book.authors || []) {
      const key = normalizeAuthorKey(author.name || '');
      if (key) {
        preferredAuthors.set(key, (preferredAuthors.get(key) ?? 0) + weight);
      }
    }

    for (const lang of book.languages || []) {
      const code = normalizeToken(lang);
      if (code) {
        preferredLanguages.set(code, (preferredLanguages.get(code) ?? 0) + weight);
      }
    }
  }

  const rankedGenres = Array.from(genreScores.values()).sort(
    (a, b) => b.score - a.score || a.hub.slug.localeCompare(b.hub.slug)
  );
  if (rankedGenres.length === 0) return null;

  return {
    primaryGenre: rankedGenres[0].hub,
    secondaryGenre: rankedGenres[1]?.hub ?? null,
    excludedBookIds,
    preferredTokens,
    preferredAuthors,
    preferredLanguages,
  };
}

/**
 * Ranks Edge-fetched single-facet candidates strictly client-side, excluding known volumes,
 * capping repeated authors at 2 per strip, and breaking ties deterministically by `id ASC`.
 */
export function rankShelfRecommendations(
  candidates: CatalogBook[],
  profile: ShelfTasteProfile | null,
  maxItems = MAX_SHELF_RECOMMENDATIONS
): RankedShelfRecommendation[] {
  if (!profile || !Array.isArray(candidates) || candidates.length === 0 || maxItems <= 0) {
    return [];
  }

  const seenIds = new Set<number>();
  const scored: RankedShelfRecommendation[] = [];

  for (const book of candidates) {
    if (!book || profile.excludedBookIds.has(book.id) || seenIds.has(book.id)) continue;
    seenIds.add(book.id);

    let tokenScore = 0;
    let matchedToken = false;
    for (const token of collectNormalizedTokens(book)) {
      const weight = profile.preferredTokens.get(token);
      if (weight) {
        tokenScore += Math.min(weight, 4) * 1.25;
        matchedToken = true;
      }
    }
    tokenScore = Math.min(tokenScore, 12);

    let authorScore = 0;
    let matchedAuthorName: string | null = null;
    for (const author of book.authors || []) {
      const key = normalizeAuthorKey(author.name || '');
      if (key && profile.preferredAuthors.has(key)) {
        authorScore = Math.max(authorScore, 4.5);
        matchedAuthorName = author.name;
      }
    }

    let langScore = 0;
    for (const lang of book.languages || []) {
      if (profile.preferredLanguages.has(normalizeToken(lang))) {
        langScore = 1.5;
        break;
      }
    }

    const popularityScore = Math.log10(Math.max(0, book.download_count || 0) + 1);
    const totalScore = tokenScore + authorScore + langScore + popularityScore;

    const reason = matchedAuthorName
      ? `By ${matchedAuthorName} from your shelf`
      : matchedToken
        ? `Matches your ${profile.primaryGenre.label} shelf`
        : `Popular in ${profile.primaryGenre.label}`;

    scored.push({ book, score: totalScore, reason });
  }

  scored.sort((a, b) => b.score - a.score || a.book.id - b.book.id);

  const authorCounts = new Map<string, number>();
  const result: RankedShelfRecommendation[] = [];

  for (const entry of scored) {
    if (result.length >= maxItems) break;
    const primaryAuthorKey = normalizeAuthorKey(entry.book.authors?.[0]?.name || '');
    if (primaryAuthorKey) {
      const used = authorCounts.get(primaryAuthorKey) ?? 0;
      if (used >= MAX_PER_AUTHOR) continue;
      authorCounts.set(primaryAuthorKey, used + 1);
    }
    result.push(entry);
  }

  return result;
}
