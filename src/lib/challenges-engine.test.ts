import { describe, expect, it } from 'vitest';
import { SEASONAL_CHALLENGES } from '@/config/challenges-config';
import type { CatalogBook } from '@/types/book.types';
import {
  determineBookEra,
  doesBookMatchChallenge,
  evaluateSeasonalChallenges,
} from './challenges-engine';

function makeBook(overrides: Partial<CatalogBook> & { id: number; title: string }): CatalogBook {
  return {
    authors: [],
    translators: [],
    subjects: [],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 100,
    ...overrides,
  };
}

describe('challenges-engine', () => {
  const winter = SEASONAL_CHALLENGES.find((c) => c.season === 'winter')!;

  it('matches books by curated PG ID, historical era, or keyword', () => {
    expect(doesBookMatchChallenge(makeBook({ id: 84, title: 'Frankenstein' }), winter)).toBe(true);
    expect(
      doesBookMatchChallenge(
        makeBook({
          id: 99999,
          title: 'Unlisted Mystery',
          authors: [{ name: 'Victorian Author', birth_year: 1820, death_year: 1880 }],
        }),
        winter
      )
    ).toBe(true);
    expect(
      doesBookMatchChallenge(
        makeBook({
          id: 88888,
          title: 'The Ghostly Manor',
          subjects: ['Ghost stories'],
        }),
        winter
      )
    ).toBe(true);
    expect(
      doesBookMatchChallenge(
        makeBook({
          id: 77777,
          title: 'Ancient Farming Treatise',
          authors: [{ name: 'Cato', birth_year: -234, death_year: -149 }],
        }),
        winter
      )
    ).toBe(false);
  });

  it('computes completed vs in-progress counts, deduplicates IDs, and flags completed challenges', () => {
    const frankenstein = makeBook({ id: 84, title: 'Frankenstein' });
    const dracula = makeBook({ id: 345, title: 'Dracula' });
    const jekyll = makeBook({ id: 43, title: 'Jekyll and Hyde' });
    const dorian = makeBook({ id: 174, title: 'Dorian Gray' });

    const summary = evaluateSeasonalChallenges({
      savedBooks: [frankenstein, frankenstein, dracula, jekyll, dorian],
      bookStatuses: { 84: 'finished', 345: 'currently_reading', 43: 'finished' },
      readingProgress: { 345: 45, 174: 100 },
      now: new Date(2027, 0, 10),
    });

    expect(summary.activeSeason).toBe('winter');
    const winterProgress = summary.challenges.find((c) => c.challenge.season === 'winter')!;
    expect(winterProgress.isActiveSeason).toBe(true);
    expect(winterProgress.completedBookIds).toEqual([84, 43, 174]);
    expect(winterProgress.inProgressBookIds).toEqual([345]);
    expect(winterProgress.completedCount).toBe(3);
    expect(winterProgress.percent).toBe(100);
    expect(winterProgress.isCompleted).toBe(true);
    expect(summary.completedChallengesCount).toBeGreaterThanOrEqual(1);
  });

  it('classifies eras cleanly from author dates and subject fallbacks', () => {
    expect(
      determineBookEra(
        makeBook({
          id: 1497,
          title: 'The Republic',
          authors: [{ name: 'Plato', birth_year: -428, death_year: -348 }],
        })
      )
    ).toBe('antiquity');
    expect(
      determineBookEra(
        makeBook({
          id: 500,
          title: 'Medieval Tales',
          subjects: ['Medieval history'],
        })
      )
    ).toBe('middle-ages');
  });
});
