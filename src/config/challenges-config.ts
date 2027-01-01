/**
 * @module src/config/challenges-config
 * @scope Curated, zero-UGC quarterly seasonal reading anthology definitions (`SEASONAL_CHALLENGES`), calendar season resolver (`resolveActiveSeason`), and lookup helper (`getSeasonalChallengeById`).
 * @invariant Keep all 4 seasonal anthologies strictly grounded in verified public-domain classics (`targetCount: 3` per season) with deterministic month-to-season mapping (`resolveActiveSeason`) and zero remote fetch or user-generated content dependencies.
 * @rationale Static curated anthologies deliver Milestone 13 reading challenges offline and at zero database/Edge quota while honoring ADR-033 zero-UGC moderation hygiene.
 * @adr ADR-033, ADR-097
 */

import type { AccoladeId } from '@/types/accolades.types';

export type SeasonKey = 'winter' | 'spring' | 'summer' | 'autumn';

export type SeasonalChallengeId =
  | 'winter-gothic-hearth'
  | 'spring-enlightenment-dawn'
  | 'summer-maritime-odysseys'
  | 'autumn-antiquity-canon';

export interface SeasonalChallengeBookPick {
  id: number;
  title: string;
  author: string;
}

export interface SeasonalChallengeDefinition {
  id: SeasonalChallengeId;
  season: SeasonKey;
  title: string;
  subtitle: string;
  latinMotto: string;
  monthsLabel: string;
  targetCount: number;
  accoladeId: AccoladeId;
  matchKeywords: readonly string[];
  matchEras: readonly string[];
  picks: readonly SeasonalChallengeBookPick[];
}

export const SEASONAL_CHALLENGES: readonly SeasonalChallengeDefinition[] = [
  {
    id: 'winter-gothic-hearth',
    season: 'winter',
    title: 'Gothic Hearth & Midnight Lore',
    subtitle: 'Candlelit mysteries, romantic shadows, and fireside uncanny tales.',
    latinMotto: 'Lux in Tenebris',
    monthsLabel: 'Dec – Feb',
    targetCount: 3,
    accoladeId: 'seasonal-anthologist',
    matchKeywords: ['gothic', 'horror', 'ghost', 'mystery', 'vampire', 'supernatural', 'detective'],
    matchEras: ['victorian'],
    picks: [
      { id: 84, title: 'Frankenstein; Or, The Modern Prometheus', author: 'Mary Shelley' },
      { id: 345, title: 'Dracula', author: 'Bram Stoker' },
      { id: 43, title: 'Strange Case of Dr. Jekyll and Mr. Hyde', author: 'Robert Louis Stevenson' },
      { id: 174, title: 'The Picture of Dorian Gray', author: 'Oscar Wilde' },
      { id: 768, title: 'Wuthering Heights', author: 'Emily Brontë' },
      { id: 1661, title: 'The Adventures of Sherlock Holmes', author: 'Arthur Conan Doyle' },
    ],
  },
  {
    id: 'spring-enlightenment-dawn',
    season: 'spring',
    title: 'Enlightenment & Botanical Dawn',
    subtitle: 'Wit, correspondence, natural wonder, and sharp social observation.',
    latinMotto: 'Ver Novum',
    monthsLabel: 'Mar – May',
    targetCount: 3,
    accoladeId: 'seasonal-anthologist',
    matchKeywords: ['nature', 'botany', 'courtship', 'pastoral', 'satire', 'enlightenment', 'essay', 'garden'],
    matchEras: ['enlightenment'],
    picks: [
      { id: 1342, title: 'Pride and Prejudice', author: 'Jane Austen' },
      { id: 11, title: "Alice's Adventures in Wonderland", author: 'Lewis Carroll' },
      { id: 45, title: 'Anne of Green Gables', author: 'L. M. Montgomery' },
      { id: 1260, title: 'Jane Eyre', author: 'Charlotte Brontë' },
      { id: 1080, title: 'A Modest Proposal', author: 'Jonathan Swift' },
      { id: 161, title: 'Sense and Sensibility', author: 'Jane Austen' },
    ],
  },
  {
    id: 'summer-maritime-odysseys',
    season: 'summer',
    title: 'Voyages & Maritime Odysseys',
    subtitle: 'Open seas, uncharted islands, speculative expeditions, and high adventure.',
    latinMotto: 'Navigare Necesse Est',
    monthsLabel: 'Jun – Aug',
    targetCount: 3,
    accoladeId: 'seasonal-anthologist',
    matchKeywords: ['voyage', 'sea', 'ocean', 'island', 'adventure', 'pirate', 'ship', 'travel', 'science fiction'],
    matchEras: ['early-20th'],
    picks: [
      { id: 2701, title: 'Moby-Dick; Or, The Whale', author: 'Herman Melville' },
      { id: 120, title: 'Treasure Island', author: 'Robert Louis Stevenson' },
      { id: 164, title: 'Twenty Thousand Leagues under the Sea', author: 'Jules Verne' },
      { id: 35, title: 'The Time Machine', author: 'H. G. Wells' },
      { id: 36, title: 'The War of the Worlds', author: 'H. G. Wells' },
      { id: 1727, title: 'The Odyssey', author: 'Homer' },
    ],
  },
  {
    id: 'autumn-antiquity-canon',
    season: 'autumn',
    title: 'Antiquity & Fireside Canon',
    subtitle: 'Enduring philosophy, epic verse, and foundational moral dramas.',
    latinMotto: 'Ad Fontes',
    monthsLabel: 'Sep – Nov',
    targetCount: 3,
    accoladeId: 'seasonal-anthologist',
    matchKeywords: ['philosophy', 'classical', 'antiquity', 'ethics', 'history', 'tragedy', 'epic', 'stoic'],
    matchEras: ['antiquity', 'middle-ages', 'renaissance'],
    picks: [
      { id: 1497, title: 'The Republic', author: 'Plato' },
      { id: 2680, title: 'Meditations', author: 'Marcus Aurelius' },
      { id: 6130, title: 'The Iliad', author: 'Homer' },
      { id: 1232, title: 'The Prince', author: 'Niccolò Machiavelli' },
      { id: 2554, title: 'Crime and Punishment', author: 'Fyodor Dostoevsky' },
      { id: 98, title: 'A Tale of Two Cities', author: 'Charles Dickens' },
    ],
  },
] as const;

export function resolveActiveSeason(date: Date = new Date()): SeasonKey {
  const month = date.getMonth(); // 0 = Jan .. 11 = Dec
  if (month === 11 || month === 0 || month === 1) return 'winter';
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  return 'autumn';
}

export function getSeasonalChallengeById(
  id: SeasonalChallengeId
): SeasonalChallengeDefinition | undefined {
  return SEASONAL_CHALLENGES.find((challenge) => challenge.id === id);
}
