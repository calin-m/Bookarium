/**
 * @module src/lib/challenges-engine
 * @scope Pure deterministic evaluator (`doesBookMatchChallenge`, `evaluateSeasonalChallenges`) scoring user progress across the 4 zero-UGC seasonal reading anthologies.
 * @invariant Evaluate strictly against in-memory `savedBooks`, `bookStatuses`, and `readingProgress` with zero network I/O, deduplicating completed and in-progress book IDs per challenge and ignoring books outside curated picks, `matchKeywords`, or `matchEras`.
 * @rationale Sharing one pure evaluator between `SeasonalChallengesCard` and `buildAccoladeContext` keeps seasonal anthology progress and `'seasonal-anthologist'` accolade unlocks identical offline and across devices.
 * @adr ADR-027, ADR-033, ADR-097
 */

import {
  SEASONAL_CHALLENGES,
  resolveActiveSeason,
  type SeasonKey,
  type SeasonalChallengeDefinition,
} from '@/config/challenges-config';
import type { CatalogBook, ReadingStatus } from '@/types/book.types';

/**
 * Maps author birth/death year or book metadata to a historical literary era.
 */
export function determineBookEra(book: CatalogBook): string | null {
  const author = book.authors?.[0];
  const year = author?.death_year ?? author?.birth_year ?? null;

  if (year !== null) {
    if (year <= 500) return 'antiquity';
    if (year <= 1400) return 'middle-ages';
    if (year <= 1650) return 'renaissance';
    if (year <= 1800) return 'enlightenment';
    if (year <= 1900) return 'victorian';
    return 'early-20th';
  }

  const metadataText = [...(book.subjects || []), ...(book.bookshelves || [])].join(' ').toLowerCase();

  if (metadataText.includes('classical antiquity') || metadataText.includes('greece') || metadataText.includes('rome') || book.languages?.includes('la') || book.languages?.includes('el')) {
    return 'antiquity';
  }
  if (metadataText.includes('middle ages') || metadataText.includes('medieval')) {
    return 'middle-ages';
  }
  if (metadataText.includes('renaissance') || metadataText.includes('early modern')) {
    return 'renaissance';
  }
  if (metadataText.includes('enlightenment') || metadataText.includes('18th century')) {
    return 'enlightenment';
  }
  if (metadataText.includes('19th century') || metadataText.includes('victorian')) {
    return 'victorian';
  }
  if (metadataText.includes('20th century')) {
    return 'early-20th';
  }

  return null;
}

export interface SeasonalChallengeProgress {
  challenge: SeasonalChallengeDefinition;
  isActiveSeason: boolean;
  completedBookIds: number[];
  inProgressBookIds: number[];
  completedCount: number;
  targetCount: number;
  percent: number;
  isCompleted: boolean;
}

export interface EvaluateSeasonalChallengesParams {
  savedBooks?: CatalogBook[];
  bookStatuses?: Record<number, ReadingStatus>;
  readingProgress?: Record<number, number>;
  now?: Date;
}

export interface SeasonalChallengesSummary {
  activeSeason: SeasonKey;
  challenges: SeasonalChallengeProgress[];
  completedChallengesCount: number;
}

export function doesBookMatchChallenge(
  book: CatalogBook,
  challenge: SeasonalChallengeDefinition
): boolean {
  if (!book || typeof book.id !== 'number') return false;

  if (challenge.picks.some((pick) => pick.id === book.id)) {
    return true;
  }

  const era = determineBookEra(book);
  if (era && challenge.matchEras.includes(era)) {
    return true;
  }

  const haystack = [
    book.title || '',
    ...(Array.isArray(book.subjects) ? book.subjects : []),
    ...(Array.isArray(book.bookshelves) ? book.bookshelves : []),
  ]
    .join(' ')
    .toLowerCase();

  if (!haystack) return false;

  return challenge.matchKeywords.some((keyword) => haystack.includes(keyword));
}

export function evaluateSeasonalChallenges(
  params: EvaluateSeasonalChallengesParams
): SeasonalChallengesSummary {
  const {
    savedBooks = [],
    bookStatuses = {},
    readingProgress = {},
    now = new Date(),
  } = params;

  const activeSeason = resolveActiveSeason(now);
  const seenBooks = new Map<number, CatalogBook>();
  for (const book of savedBooks) {
    if (book && typeof book.id === 'number' && !seenBooks.has(book.id)) {
      seenBooks.set(book.id, book);
    }
  }
  const uniqueBooks = Array.from(seenBooks.values());

  let completedChallengesCount = 0;

  const challenges: SeasonalChallengeProgress[] = SEASONAL_CHALLENGES.map((challenge) => {
    const completedIds = new Set<number>();
    const inProgressIds = new Set<number>();

    for (const book of uniqueBooks) {
      if (!doesBookMatchChallenge(book, challenge)) continue;

      const status = bookStatuses[book.id];
      const progress = readingProgress[book.id] ?? 0;

      if (status === 'finished' || progress >= 100) {
        completedIds.add(book.id);
      } else if (status === 'currently_reading' || progress > 0) {
        inProgressIds.add(book.id);
      }
    }

    const completedBookIds = Array.from(completedIds);
    const inProgressBookIds = Array.from(inProgressIds);
    const completedCount = completedBookIds.length;
    const percent = Math.min(100, Math.round((completedCount / challenge.targetCount) * 100));
    const isCompleted = completedCount >= challenge.targetCount;
    if (isCompleted) {
      completedChallengesCount += 1;
    }

    return {
      challenge,
      isActiveSeason: challenge.season === activeSeason,
      completedBookIds,
      inProgressBookIds,
      completedCount,
      targetCount: challenge.targetCount,
      percent,
      isCompleted,
    };
  });

  return {
    activeSeason,
    challenges,
    completedChallengesCount,
  };
}
