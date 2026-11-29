/**
 * @module src/config/views.config
 * @scope Primary view navigation config (`NAV_ITEMS`, `NAVBAR_VIEW_CONFIG`), collection view strategies (`VIEW_CONTENT_CONFIG`), and search bar typewriter presets (`TypewriterPlaceholderConfig`, `CATALOG_SEARCH_TYPEWRITER`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`, `READER_SEARCH_TYPEWRITER`, `READER_TOC_TYPEWRITER`).
 * @invariant Keep `NAV_ITEMS` view keys and `VIEW_CONTENT_CONFIG` strategies declarative without hardcoded dynamic counts, include `#ID` as a cycling keyword across every global and personal collection typewriter preset (`CATALOG_SEARCH_TYPEWRITER`, `bookshelf`, `favorites`, `BOOKMARKS_SEARCH_TYPEWRITER`, `NOTEBOOK_SEARCH_TYPEWRITER`, `NOTEBOOK_MOBILE_SEARCH_TYPEWRITER`, `HIGHLIGHT_BIO_SEARCH_TYPEWRITER`), and supply compact mobile prefixes where desktop prefixes exceed small-screen widths.
 * @rationale Centralizing navigation metadata, view copy strategies, and typewriter placeholder specs eliminates divergent placeholder copy and hardcoded conditional ternaries across pages, toolbars, and mobile drawers.
 * @adr ADR-008, ADR-079, ADR-080, ADR-081
 */

import { Compass, Library, Heart, Highlighter, Bookmark, type LucideIcon } from 'lucide-react';
import { LIBRARY_THEMES } from '@/config/library-tokens';
import type { SortOption } from '@/config/catalog-filters';

export type NavViewId = 'catalog' | 'bookshelf' | 'favorites' | 'notebook' | 'bookmarks';
export type ViewId = NavViewId | 'account';

export interface NavItemConfig {
  readonly id: NavViewId;
  readonly label: string;
  readonly title: string;
  readonly icon: LucideIcon;
  readonly countKey?: 'savedCount' | 'favoriteCount' | 'annotationCount' | 'activeReadingCount';
  readonly themeKey: 'catalog' | 'bookshelf' | 'favorites' | 'notebook' | 'bookmarks';
}

export const NAV_ITEMS: readonly NavItemConfig[] = [
  {
    id: 'catalog',
    label: 'Catalog',
    title: 'Catalog',
    icon: Compass,
    themeKey: 'catalog',
  },
  {
    id: 'bookshelf',
    label: 'Bookshelf',
    title: 'Bookshelf',
    icon: Library,
    countKey: 'savedCount',
    themeKey: 'bookshelf',
  },
  {
    id: 'favorites',
    label: 'Favorites',
    title: 'Favorites',
    icon: Heart,
    countKey: 'favoriteCount',
    themeKey: 'favorites',
  },
  {
    id: 'notebook',
    label: 'Notebook',
    title: 'Notebook',
    icon: Highlighter,
    countKey: 'annotationCount',
    themeKey: 'notebook',
  },
  {
    id: 'bookmarks',
    label: 'Bookmarks',
    title: 'Bookmarks',
    icon: Bookmark,
    countKey: 'activeReadingCount',
    themeKey: 'bookmarks',
  },
] as const;

export const NAVBAR_VIEW_CONFIG: Record<ViewId, { label: string; activeColor: string }> = {
  catalog: { label: 'Catalog', activeColor: LIBRARY_THEMES.catalog.navActiveText },
  bookshelf: { label: 'Bookshelf', activeColor: LIBRARY_THEMES.bookshelf.navActiveText },
  favorites: { label: 'Favorites', activeColor: LIBRARY_THEMES.favorites.navActiveText },
  notebook: { label: 'Notebook', activeColor: LIBRARY_THEMES.notebook.navActiveText },
  bookmarks: { label: 'Bookmarks', activeColor: LIBRARY_THEMES.bookmarks.navActiveText },
  account: { label: 'Account', activeColor: 'text-primary' },
};

export interface TypewriterPlaceholderConfig {
  readonly prefix: string;
  readonly compactPrefix?: string;
  readonly terms: readonly string[];
  readonly suffix?: string;
}

export const CATALOG_SEARCH_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search 70,000+ books by ',
  compactPrefix: 'Search by ',
  terms: ['title', 'author', 'subject', '#ID'],
};

export const BOOKMARKS_SEARCH_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search your bookmarks by ',
  compactPrefix: 'Search bookmarks by ',
  terms: ['title', 'author', 'subject', '#ID'],
};

export const NOTEBOOK_SEARCH_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search notes by ',
  terms: ['quote', 'reflection', 'book title', 'author', '#ID'],
};

export const NOTEBOOK_MOBILE_SEARCH_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search notes by ',
  terms: ['quote', 'reflection', 'title', 'author', '#ID'],
};

export const HIGHLIGHT_BIO_SEARCH_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search highlights by ',
  compactPrefix: 'Search by ',
  terms: ['quote', 'book title', 'author', 'note', '#ID'],
};

export const READER_SEARCH_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search by ',
  terms: ['phrase', 'character', 'quote'],
};

export const READER_TOC_TYPEWRITER: TypewriterPlaceholderConfig = {
  prefix: 'Search ',
  terms: ['chapters', 'sections'],
};

export interface ViewContentStrategy {
  readonly eyebrow: string;
  readonly getTitle: (filters?: {
    search?: string;
    topic?: string;
    era?: string;
    sort?: SortOption['value'];
  }) => string;
  readonly getSubtitle: (params: {
    count: number;
    booksData?: { count: number } | null;
    displayedCount?: number;
  }) => string;
  readonly emptyTitle: string;
  readonly emptyDescription: string;
  readonly collectionName?: 'bookshelf' | 'favorites';
  readonly searchPlaceholder?: string;
  readonly searchTypewriter?: TypewriterPlaceholderConfig;
  readonly clearType?: 'shelf' | 'favorites';
  readonly clearButtonText?: string;
}

const CATALOG_SORT_TITLES: Record<SortOption['value'], string> = {
  descending: 'Recent Books',
  popular: 'Popular Books',
  ascending: 'Oldest Books',
  '': 'Recent Books',
};

export const VIEW_CONTENT_CONFIG: Record<'catalog' | 'bookshelf' | 'favorites', ViewContentStrategy> = {
  catalog: {
    eyebrow: 'SOME QUALITY BOOKS • ZERO COPYRIGHT',
    getTitle: (filters) => {
      if (filters?.search || filters?.topic || filters?.era) {
        return 'Search Catalog';
      }
      return CATALOG_SORT_TITLES[filters?.sort || 'descending'] ?? 'Recent Books';
    },
    getSubtitle: ({ booksData, displayedCount = 0 }) => {
      if (!booksData) {
        return 'Searching Project Gutenberg catalog...';
      }

      const formattedCount = booksData.count.toLocaleString();
      return `Displaying ${displayedCount} of ${formattedCount} public domain volumes`;
    },
    emptyTitle: 'No matching public domain works found',
    emptyDescription:
      'Try adjusting your search keywords, collection facets, or clearing the language/era filter.',
  },
  bookshelf: {
    eyebrow: 'PERSONAL ARCHIVE • PRESERVED LOCALLY',
    getTitle: () => 'Reading Shelf',
    getSubtitle: ({ count }) =>
      `You have ${count} titles preserved on your personal shelf`,
    emptyTitle: 'Your personal shelf is currently empty',
    emptyDescription:
      'Click the bookshelf icon on any volume to place it on your shelf for offline access.',
    collectionName: 'bookshelf',
    searchPlaceholder: 'Search your bookshelf by title, author, subject, or #ID...',
    searchTypewriter: {
      prefix: 'Search your bookshelf by ',
      compactPrefix: 'Search bookshelf by ',
      terms: ['title', 'author', 'subject', '#ID'],
    },
    clearType: 'shelf',
    clearButtonText: 'Clear Shelf',
  },
  favorites: {
    eyebrow: 'CURATED FAVORITES',
    getTitle: () => 'Favorite Works',
    getSubtitle: ({ count }) =>
      `You have ${count} titles in your favorites`,
    emptyTitle: 'No favorite books yet',
    emptyDescription:
      'Click the heart icon on any work to save it to your favorites.',
    collectionName: 'favorites',
    searchPlaceholder: 'Search your favorites by title, author, subject, or #ID...',
    searchTypewriter: {
      prefix: 'Search your favorites by ',
      compactPrefix: 'Search favorites by ',
      terms: ['title', 'author', 'subject', '#ID'],
    },
    clearType: 'favorites',
    clearButtonText: 'Clear Favorites',
  },
};

