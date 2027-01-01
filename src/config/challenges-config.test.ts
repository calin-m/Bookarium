import { describe, expect, it } from 'vitest';
import {
  SEASONAL_CHALLENGES,
  getSeasonalChallengeById,
  resolveActiveSeason,
} from './challenges-config';

describe('challenges-config', () => {
  it('defines four quarterly zero-UGC seasonal anthologies targeting 3 volumes each', () => {
    expect(SEASONAL_CHALLENGES).toHaveLength(4);
    const seasons = new Set(SEASONAL_CHALLENGES.map((c) => c.season));
    expect(seasons).toEqual(new Set(['winter', 'spring', 'summer', 'autumn']));
    for (const challenge of SEASONAL_CHALLENGES) {
      expect(challenge.targetCount).toBe(3);
      expect(challenge.accoladeId).toBe('seasonal-anthologist');
      expect(challenge.picks.length).toBeGreaterThanOrEqual(4);
      expect(challenge.matchKeywords.length).toBeGreaterThan(0);
    }
  });

  it('resolves the active calendar season cleanly across all 12 months', () => {
    expect(resolveActiveSeason(new Date(2027, 0, 15))).toBe('winter');
    expect(resolveActiveSeason(new Date(2027, 1, 15))).toBe('winter');
    expect(resolveActiveSeason(new Date(2027, 2, 15))).toBe('spring');
    expect(resolveActiveSeason(new Date(2027, 3, 15))).toBe('spring');
    expect(resolveActiveSeason(new Date(2027, 4, 15))).toBe('spring');
    expect(resolveActiveSeason(new Date(2027, 5, 15))).toBe('summer');
    expect(resolveActiveSeason(new Date(2027, 6, 15))).toBe('summer');
    expect(resolveActiveSeason(new Date(2027, 7, 15))).toBe('summer');
    expect(resolveActiveSeason(new Date(2027, 8, 15))).toBe('autumn');
    expect(resolveActiveSeason(new Date(2027, 9, 15))).toBe('autumn');
    expect(resolveActiveSeason(new Date(2027, 10, 15))).toBe('autumn');
    expect(resolveActiveSeason(new Date(2027, 11, 15))).toBe('winter');
  });

  it('looks up anthology definitions by SeasonalChallengeId', () => {
    expect(getSeasonalChallengeById('winter-gothic-hearth')?.season).toBe('winter');
    expect(getSeasonalChallengeById('autumn-antiquity-canon')?.season).toBe('autumn');
  });
});
