import { describe, it, expect } from 'vitest';
import {
  deriveShelfTasteProfile,
  rankShelfRecommendations,
  MAX_SHELF_RECOMMENDATIONS,
} from './shelf-recommendations';
import type { CatalogBook } from '@/types/book.types';

function makeBook(overrides: Partial<CatalogBook>): CatalogBook {
  return {
    id: 1,
    title: 'Sample Volume',
    authors: [{ name: 'Author One', birth_year: 1800, death_year: 1870 }],
    translators: [],
    subjects: ['Fiction'],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 1000,
    ...overrides,
  };
}

describe('shelf-recommendations', () => {
  it('returns null when shelf and favorites are empty or only contain negatively rated books', () => {
    expect(
      deriveShelfTasteProfile({
        savedBooks: [],
        favoriteBooks: [],
        favoriteBookIds: [],
        bookRatings: {},
        bookStatuses: {},
      })
    ).toBeNull();

    expect(
      deriveShelfTasteProfile({
        savedBooks: [makeBook({ id: 10, subjects: ['Gothic fiction'] })],
        favoriteBooks: [],
        favoriteBookIds: [],
        bookRatings: { 10: 1 },
        bookStatuses: {},
      })
    ).toBeNull();
  });

  it('infers top 2 canonical GENRE_HUBS facets with engagement weighting and <=2 star dampening', () => {
    const gothicFav = makeBook({
      id: 84,
      title: 'Frankenstein',
      authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
      subjects: ['Gothic fiction', 'Monsters -- Fiction'],
    });
    const sciFiBook = makeBook({
      id: 35,
      title: 'The Time Machine',
      authors: [{ name: 'Wells, H. G.', birth_year: 1866, death_year: 1946 }],
      subjects: ['Science fiction', 'Time travel'],
    });
    const hatedRomance = makeBook({
      id: 99,
      title: 'Unwanted Romance',
      subjects: ['Romance', 'Love stories'],
    });

    const profile = deriveShelfTasteProfile({
      savedBooks: [gothicFav, sciFiBook, hatedRomance],
      favoriteBooks: [gothicFav],
      favoriteBookIds: [84],
      bookRatings: { 84: 5, 35: 4, 99: 2 },
      bookStatuses: { 84: 'finished', 35: 'currently_reading' },
    });

    expect(profile).not.toBeNull();
    expect(profile!.primaryGenre.slug).toBe('gothic');
    expect(profile!.secondaryGenre?.slug).toBe('science-fiction');
    expect(profile!.excludedBookIds.has(84)).toBe(true);
    expect(profile!.excludedBookIds.has(35)).toBe(true);
    expect(profile!.excludedBookIds.has(99)).toBe(true);
  });

  it('excludes known volumes, caps repeated authors at 2, and breaks ties deterministically by id ASC', () => {
    const seed = makeBook({
      id: 84,
      authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
      subjects: ['Gothic fiction', 'Monsters'],
    });
    const profile = deriveShelfTasteProfile({
      savedBooks: [seed],
      favoriteBooks: [],
      favoriteBookIds: [],
      bookRatings: { 500: 4 },
      bookStatuses: { 600: 'finished', 700: 'currently_reading' },
    });

    const candidates: CatalogBook[] = [
      seed,
      makeBook({ id: 500, title: 'Rated Book' }),
      makeBook({ id: 600, title: 'Finished Book' }),
      makeBook({ id: 700, title: 'Reading Book' }),
      makeBook({ id: 101, title: 'Shelley A', authors: [{ name: 'Shelley, Mary' }], subjects: ['Gothic fiction'], download_count: 5000 }),
      makeBook({ id: 102, title: 'Shelley B', authors: [{ name: 'Shelley, Mary' }], subjects: ['Gothic fiction'], download_count: 4000 }),
      makeBook({ id: 103, title: 'Shelley C', authors: [{ name: 'Shelley, Mary' }], subjects: ['Gothic fiction'], download_count: 3000 }),
      makeBook({ id: 205, title: 'Tie B', authors: [{ name: 'Bram Stoker' }], subjects: ['Gothic fiction'], download_count: 1000 }),
      makeBook({ id: 201, title: 'Tie A', authors: [{ name: 'Edgar Allan Poe' }], subjects: ['Gothic fiction'], download_count: 1000 }),
    ];

    const ranked = rankShelfRecommendations(candidates, profile, MAX_SHELF_RECOMMENDATIONS);
    const ids = ranked.map((r) => r.book.id);

    expect(ids).not.toContain(84);
    expect(ids).not.toContain(500);
    expect(ids).not.toContain(600);
    expect(ids).not.toContain(700);
    // Max 2 books by Mary Shelley
    expect(ids.filter((id) => [101, 102, 103].includes(id))).toEqual([101, 102]);
    // Tie between 201 and 205 broken deterministically by id ASC
    expect(ids.indexOf(201)).toBeLessThan(ids.indexOf(205));
    expect(ranked[0].reason).toContain('Shelley, Mary');
  });
});
