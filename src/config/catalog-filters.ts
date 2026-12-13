/**
 * Centralized Catalog Filters, Historical Eras, Languages, and Facets for Bookarium
 * Single source of truth across Search, Hero, Catalog Toolbar, and Advanced Filter Drawer.
 * Aligned with Project Gutenberg's official Category, Reading List, Subject, Language, and Format taxonomy.
 */

import type { CatalogTaxonomyItem } from '@/types/catalog.types';

export interface EraOption {
  id: string;
  label: string;
  start?: number;
  end?: number;
}

export interface SortOption {
  value: 'popular' | 'descending' | 'ascending' | '';
  label: string;
}

export interface GenreFacet {
  id: string;
  label: string;
  searchTerms?: readonly string[];
}

export interface LanguageOption {
  value: string;
  label: string;
}

export interface FormatFilter {
  value: string;
  label: string;
}

export const INITIAL_VISIBLE_FACET_COUNT = 13;
export const INITIAL_VISIBLE_LANGUAGE_COUNT = 13;

export const LITERARY_ERAS: EraOption[] = [
  { id: '', label: 'All Historical Eras' },
  { id: 'antiquity', label: 'Antiquity (Pre-500 CE)', start: -800, end: 500 },
  { id: 'middle-ages', label: 'Middle Ages (500–1400 CE)', start: 500, end: 1400 },
  { id: 'renaissance', label: 'Renaissance & Early Modern (1400–1650)', start: 1400, end: 1650 },
  { id: 'enlightenment', label: 'Enlightenment & Reason (1650–1800)', start: 1650, end: 1800 },
  { id: 'victorian', label: '19th Century Victorian & Romantic (1800–1900)', start: 1800, end: 1900 },
  { id: 'early-20th', label: 'Early 20th Century (1900–1928)', start: 1900, end: 1928 },
];

export const SORT_OPTIONS: SortOption[] = [
  { value: 'descending', label: 'Newest Releases (Latest eBook #)' },
  { value: 'popular', label: 'Most Popular (Downloads)' },
  { value: 'ascending', label: 'Oldest Releases (eBook #1 First)' },
];

export const GENRE_FACETS: GenreFacet[] = [
  { id: '', label: 'All Genres & Categories' },
  // Primary 12 Genres & Categories (shown by default)
  { id: 'fiction', label: 'Fiction' },
  { id: 'science fiction', label: 'Science Fiction & Fantasy', searchTerms: ['science fiction', 'fantasy'] },
  { id: 'mystery', label: 'Mystery & Detective Fiction', searchTerms: ['mystery', 'detective'] },
  { id: 'gothic', label: 'Gothic & Horror Fiction', searchTerms: ['gothic', 'horror'] },
  { id: 'romance', label: 'Romance & Love Stories', searchTerms: ['romance', 'love stories'] },
  { id: 'historical fiction', label: 'Historical Fiction' },
  { id: 'short stories', label: 'Short Stories' },
  { id: 'adventure', label: 'Adventure & Sea Stories', searchTerms: ['adventure', 'sea stories'] },
  { id: 'children', label: "Children's Literature" },
  { id: 'poetry', label: 'Poetry' },
  { id: 'drama', label: 'Drama & Plays', searchTerms: ['drama', 'plays'] },
  { id: 'philosophy', label: 'Philosophy & Ethics', searchTerms: ['philosophy', 'ethics'] },
  // Extended Genre Taxonomy (20 categories)
  { id: 'history', label: 'History' },
  { id: 'biography', label: 'Biographies & Memoirs', searchTerms: ['biography', 'autobiography', 'memoirs'] },
  { id: 'religion', label: 'Religion & Spirituality', searchTerms: ['religion', 'theology'] },
  { id: 'mythology', label: 'Mythology & Folklore', searchTerms: ['mythology', 'folklore'] },
  { id: 'science', label: 'Science & Nature', searchTerms: ['science', 'nature'] },
  { id: 'humor', label: 'Humor & Satire', searchTerms: ['humor', 'satire'] },
  { id: 'essays', label: 'Essays, Letters & Speeches', searchTerms: ['essays', 'letters', 'speeches'] },
  { id: 'politics', label: 'Politics, Society & Law', searchTerms: ['politics', 'law'] },
  { id: 'economics', label: 'Economics & Commerce', searchTerms: ['economics', 'commerce'] },
  { id: 'psychology', label: 'Psychology & Mind' },
  { id: 'art', label: 'Art, Architecture & Music', searchTerms: ['art', 'architecture', 'music'] },
  { id: 'travel', label: 'Travel, Geography & Voyages', searchTerms: ['travel', 'voyages'] },
  { id: 'classics', label: 'Classical Antiquity' },
  { id: 'war', label: 'War & Military History', searchTerms: ['war', 'military'] },
  { id: 'western', label: 'Western Stories' },
  { id: 'fairy tales', label: 'Fairy Tales & Fables', searchTerms: ['fairy tales', 'fables'] },
  { id: 'medicine', label: 'Medicine & Health' },
  { id: 'astronomy', label: 'Astronomy & Space' },
  { id: 'mathematics', label: 'Mathematics & Logic', searchTerms: ['mathematics', 'logic'] },
  { id: 'cookery', label: 'Cookery & Domestic Arts' },
];

const TOPIC_EXPANSION_MAP = new Map<string, readonly string[]>(
  GENRE_FACETS.filter((facet) => Boolean(facet.id)).map((facet) => [
    facet.id.toLowerCase(),
    facet.searchTerms && facet.searchTerms.length > 0 ? facet.searchTerms : [facet.id],
  ])
);

/**
 * Expands comma-separated topic tokens using multi-term `searchTerms` definitions
 * (e.g. `'science fiction'` -> `['science fiction', 'fantasy']`) while preserving caller tokens.
 */
export function expandTopicTokens(topicCsv: string | null | undefined): string[] {
  if (!topicCsv || !topicCsv.trim()) return [];
  const rawTokens = topicCsv
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  const expanded: string[] = [];
  const seen = new Set<string>();
  for (const token of rawTokens) {
    const terms = TOPIC_EXPANSION_MAP.get(token) ?? [token];
    for (const term of terms) {
      const normalized = term.trim().toLowerCase();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        expanded.push(normalized);
      }
    }
  }
  return expanded;
}

/**
 * Mode-0 / offline curated fallback rows mirrored into `public.catalog_taxonomies`
 * whenever Supabase is unconfigured or empty. Live production instances serve full weekly PG lists.
 */
export const CURATED_CATEGORY_TAXONOMIES: readonly CatalogTaxonomyItem[] = [
  { kind: 'category', slug: 'literature', raw_value: 'Category: Literature', label: 'Literature', book_count: 14, us_book_count: 14 },
  { kind: 'category', slug: 'novels', raw_value: 'Category: Novels', label: 'Novels', book_count: 12, us_book_count: 12 },
  { kind: 'category', slug: 'british-literature', raw_value: 'Category: British Literature', label: 'British Literature', book_count: 9, us_book_count: 9 },
  { kind: 'category', slug: 'science-fiction-fantasy', raw_value: 'Category: Science-Fiction & Fantasy', label: 'Science-Fiction & Fantasy', book_count: 4, us_book_count: 4 },
  { kind: 'category', slug: 'crime-thrillers-and-mystery', raw_value: 'Category: Crime, Thrillers and Mystery', label: 'Crime, Thrillers & Mystery', book_count: 3, us_book_count: 3 },
  { kind: 'category', slug: 'history', raw_value: 'Category: History - Modern (1750+)', label: 'History', book_count: 4, us_book_count: 4 },
];

export const CURATED_READING_LIST_TAXONOMIES: readonly CatalogTaxonomyItem[] = [
  { kind: 'reading_list', slug: 'harvard-classics', raw_value: 'Harvard Classics', label: 'Harvard Classics', book_count: 68, us_book_count: 68 },
  { kind: 'reading_list', slug: 'best-books-ever-listings', raw_value: 'Best Books Ever Listings', label: 'Best Books Ever', book_count: 42, us_book_count: 42 },
  { kind: 'reading_list', slug: 'gothic-fiction', raw_value: 'Gothic Fiction', label: 'Gothic Fiction', book_count: 24, us_book_count: 24 },
  { kind: 'reading_list', slug: 'detective-fiction', raw_value: 'Detective Fiction', label: 'Detective Fiction', book_count: 18, us_book_count: 18 },
  { kind: 'reading_list', slug: 'banned-books', raw_value: "Banned Books from Anne Haight's list", label: 'Banned Books', book_count: 15, us_book_count: 15 },
  { kind: 'reading_list', slug: 'historical-fiction', raw_value: 'Historical Fiction', label: 'Historical Fiction', book_count: 20, us_book_count: 20 },
  { kind: 'reading_list', slug: 'science-fiction', raw_value: 'Science Fiction', label: 'Science Fiction', book_count: 16, us_book_count: 16 },
  { kind: 'reading_list', slug: 'adventure', raw_value: 'Adventure', label: 'Adventure', book_count: 22, us_book_count: 22 },
];

export const CURATED_AUTHOR_TAXONOMIES: readonly CatalogTaxonomyItem[] = [
  { kind: 'author', slug: 'jane-austen', raw_value: 'Austen, Jane', label: 'Jane Austen', book_count: 1, us_book_count: 1, birth_year: 1775, death_year: 1817 },
  { kind: 'author', slug: 'mary-wollstonecraft-shelley', raw_value: 'Shelley, Mary Wollstonecraft', label: 'Mary Wollstonecraft Shelley', book_count: 1, us_book_count: 1, birth_year: 1797, death_year: 1851 },
  { kind: 'author', slug: 'charles-dickens', raw_value: 'Dickens, Charles', label: 'Charles Dickens', book_count: 2, us_book_count: 2, birth_year: 1812, death_year: 1870 },
  { kind: 'author', slug: 'arthur-conan-doyle', raw_value: 'Doyle, Arthur Conan', label: 'Arthur Conan Doyle', book_count: 2, us_book_count: 2, birth_year: 1859, death_year: 1930 },
  { kind: 'author', slug: 'herman-melville', raw_value: 'Melville, Herman', label: 'Herman Melville', book_count: 1, us_book_count: 1, birth_year: 1819, death_year: 1891 },
  { kind: 'author', slug: 'mark-twain', raw_value: 'Twain, Mark', label: 'Mark Twain', book_count: 1, us_book_count: 1, birth_year: 1835, death_year: 1910 },
  { kind: 'author', slug: 'lewis-carroll', raw_value: 'Carroll, Lewis', label: 'Lewis Carroll', book_count: 1, us_book_count: 1, birth_year: 1832, death_year: 1898 },
  { kind: 'author', slug: 'bram-stoker', raw_value: 'Stoker, Bram', label: 'Bram Stoker', book_count: 1, us_book_count: 1, birth_year: 1847, death_year: 1912 },
  { kind: 'author', slug: 'leo-tolstoy', raw_value: 'Tolstoy, Leo, graf', label: 'Leo Tolstoy', book_count: 1, us_book_count: 1, birth_year: 1828, death_year: 1910 },
  { kind: 'author', slug: 'fyodor-dostoyevsky', raw_value: 'Dostoyevsky, Fyodor', label: 'Fyodor Dostoyevsky', book_count: 1, us_book_count: 1, birth_year: 1821, death_year: 1881 },
];

export const HERO_POPULAR_TOPICS: GenreFacet[] = [
  { id: '', label: 'All Classics' },
  { id: 'fiction', label: 'Fiction' },
  { id: 'science fiction', label: 'Sci-Fi & Fantasy' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'gothic', label: 'Gothic & Horror' },
  { id: 'children', label: "Children's Literature" },
  { id: 'poetry', label: 'Poetry' },
  { id: 'drama', label: 'Drama & Plays' },
  { id: 'philosophy', label: 'Philosophy' },
  { id: 'history', label: 'History' },
  { id: 'biography', label: 'Biographies' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'science', label: 'Science' },
];

export const CATALOG_LANGUAGES: LanguageOption[] = [
  { value: '', label: 'All Languages' },
  // Primary 12 Project Gutenberg Languages (shown by default)
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French (Français)' },
  { value: 'de', label: 'German (Deutsch)' },
  { value: 'es', label: 'Spanish (Español)' },
  { value: 'it', label: 'Italian (Italiano)' },
  { value: 'la', label: 'Latin (Lingua Latina)' },
  { value: 'el', label: 'Ancient & Modern Greek' },
  { value: 'pt', label: 'Portuguese (Português)' },
  { value: 'nl', label: 'Dutch (Nederlands)' },
  { value: 'ru', label: 'Russian (Русский)' },
  { value: 'zh', label: 'Chinese (中文)' },
  { value: 'ro', label: 'Romanian (Română)' },
  // Extended Top Project Gutenberg Languages (8 languages)
  { value: 'fi', label: 'Finnish (Suomi)' },
  { value: 'sv', label: 'Swedish (Svenska)' },
  { value: 'da', label: 'Danish (Dansk)' },
  { value: 'pl', label: 'Polish (Polski)' },
  { value: 'hu', label: 'Hungarian (Magyar)' },
  { value: 'ca', label: 'Catalan (Català)' },
  { value: 'eo', label: 'Esperanto' },
  { value: 'ja', label: 'Japanese (日本語)' },
];

export const FORMAT_FILTERS: FormatFilter[] = [
  { value: '', label: 'All E-Book Formats' },
  { value: 'application/epub+zip', label: 'EPUB (Download)' },
  { value: 'application/x-mobipocket-ebook', label: 'Kindle (MOBI)' },
  { value: 'text/plain; charset=utf-8', label: 'Plain Text (UTF-8)' },
  { value: 'text/html', label: 'HTML Archive (Download)' },
];
