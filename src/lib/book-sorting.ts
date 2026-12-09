/**
 * @module src/lib/book-sorting
 * @scope Pure bookshelf and favorites sorting/filtering utilities, desktop vs. mobile drawer preset partitioning, and downloaded offline blob overlay merging.
 * @invariant Keep `'favorites'` in desktop `BOOKSHELF_BASE_SORT_OPTIONS` while omitting it from mobile `BOOKSHELF_DRAWER_SORT_OPTIONS` so `CollectionFilterDrawer` renders Favorites as a composable monochrome `filter` switch (`Saved ∩ Favorited`).
 * @invariant Overlay locally cached IndexedDB `blob:` cover URLs onto `formats['image/jpeg']` via `mergeDownloadedShelfBooks`, preserving `savedBooks` order first (filtered by `isBookOffline`) followed by any additional offline volumes.
 * @rationale Decoupling drawer filter state from sort ordering lets mobile users combine Favorites with any shelf, `Downloaded` scope, or sort direction without duplicating presets or mutating desktop dropdown ergonomics.
 * @adr ADR-062, ADR-066, ADR-071, ADR-080
 */

import type { CatalogBook } from '@/types/book.types';
import { cleanBookTitle } from '@/lib/book-metadata';
import { formatAuthorNames } from '@/lib/utils';
import type { SortOption } from '@/components/presentation/CollectionSortDropdown';

export type BookshelfSortOption =
  | 'recent'
  | 'recent_asc'
  | 'title_asc'
  | 'title_desc'
  | 'author_asc'
  | 'author_desc'
  | 'progress_desc'
  | 'progress_asc'
  | 'downloaded'
  | 'favorites';

export type FavoritesSortOption =
  | 'recent'
  | 'recent_asc'
  | 'title_asc'
  | 'title_desc'
  | 'author_asc'
  | 'author_desc'
  | 'downloads_desc'
  | 'downloads_asc'
  | 'downloaded';

export const BOOKSHELF_SORT_OPTIONS: SortOption[] = [
  { value: 'recent', label: 'Date Added (Newest)' },
  { value: 'recent_asc', label: 'Date Added (Oldest)' },
  { value: 'title_asc', label: 'Title (A → Z)' },
  { value: 'title_desc', label: 'Title (Z → A)' },
  { value: 'author_asc', label: 'Author (A → Z)' },
  { value: 'author_desc', label: 'Author (Z → A)' },
  { value: 'progress_desc', label: 'Progress (High → Low)' },
  { value: 'progress_asc', label: 'Progress (Low → High)' },
  { value: 'downloaded', label: 'Downloaded' },
  { value: 'favorites', label: 'Favorites' },
];

export const FAVORITES_SORT_OPTIONS: SortOption[] = [
  { value: 'recent', label: 'Date Added (Newest)' },
  { value: 'recent_asc', label: 'Date Added (Oldest)' },
  { value: 'title_asc', label: 'Title (A → Z)' },
  { value: 'title_desc', label: 'Title (Z → A)' },
  { value: 'author_asc', label: 'Author (A → Z)' },
  { value: 'author_desc', label: 'Author (Z → A)' },
  { value: 'downloads_desc', label: 'Popularity (High → Low)' },
  { value: 'downloads_asc', label: 'Popularity (Low → High)' },
  { value: 'downloaded', label: 'Downloaded' },
];

export type BookSortBaseField =
  | 'recent'
  | 'title'
  | 'author'
  | 'progress'
  | 'popularity'
  | 'downloaded'
  | 'favorites';

export const BOOKSHELF_BASE_SORT_OPTIONS: SortOption[] = [
  { value: 'recent', label: 'Date Added' },
  { value: 'title', label: 'Title' },
  { value: 'author', label: 'Author' },
  { value: 'progress', label: 'Progress' },
  { value: 'downloaded', label: 'Downloaded' },
  { value: 'favorites', label: 'Favorites' },
];

export const BOOKSHELF_DRAWER_SORT_OPTIONS: SortOption[] =
  BOOKSHELF_BASE_SORT_OPTIONS.filter((opt) => opt.value !== 'favorites');

export const FAVORITES_BASE_SORT_OPTIONS: SortOption[] = [
  { value: 'recent', label: 'Date Added' },
  { value: 'title', label: 'Title' },
  { value: 'author', label: 'Author' },
  { value: 'popularity', label: 'Popularity' },
  { value: 'downloaded', label: 'Downloaded' },
];

/**
 * Resolves a composite Bookshelf or Favorites sort key from a base field and direction.
 */
export function resolveBookSortKey(
  baseField: string,
  direction: 'asc' | 'desc'
): BookshelfSortOption | FavoritesSortOption {
  switch (baseField) {
    case 'title':
      return direction === 'asc' ? 'title_asc' : 'title_desc';
    case 'author':
      return direction === 'asc' ? 'author_asc' : 'author_desc';
    case 'progress':
      return direction === 'asc' ? 'progress_asc' : 'progress_desc';
    case 'popularity':
      return direction === 'asc' ? 'downloads_asc' : 'downloads_desc';
    case 'downloaded':
      return 'downloaded';
    case 'favorites':
      return 'favorites';
    case 'recent':
    default:
      return direction === 'asc' ? 'recent_asc' : 'recent';
  }
}

/**
 * Decomposes a composite sort key into its base field and direction.
 */
export function decomposeBookSortKey(sortKey: string): {
  baseField: BookSortBaseField;
  direction: 'asc' | 'desc';
  isDirectionDisabled: boolean;
} {
  if (sortKey === 'recent') {
    return { baseField: 'recent', direction: 'desc', isDirectionDisabled: false };
  }
  if (sortKey === 'recent_asc') {
    return { baseField: 'recent', direction: 'asc', isDirectionDisabled: false };
  }
  if (sortKey === 'downloaded') {
    return { baseField: 'downloaded', direction: 'desc', isDirectionDisabled: true };
  }
  if (sortKey === 'favorites') {
    return { baseField: 'favorites', direction: 'desc', isDirectionDisabled: true };
  }
  if (sortKey === 'downloads_desc') {
    return { baseField: 'popularity', direction: 'desc', isDirectionDisabled: false };
  }
  if (sortKey === 'downloads_asc') {
    return { baseField: 'popularity', direction: 'asc', isDirectionDisabled: false };
  }
  if (sortKey.startsWith('title_')) {
    return {
      baseField: 'title',
      direction: sortKey === 'title_asc' ? 'asc' : 'desc',
      isDirectionDisabled: false,
    };
  }
  if (sortKey.startsWith('author_')) {
    return {
      baseField: 'author',
      direction: sortKey === 'author_asc' ? 'asc' : 'desc',
      isDirectionDisabled: false,
    };
  }
  if (sortKey.startsWith('progress_')) {
    return {
      baseField: 'progress',
      direction: sortKey === 'progress_asc' ? 'asc' : 'desc',
      isDirectionDisabled: false,
    };
  }
  return { baseField: 'recent', direction: 'desc', isDirectionDisabled: false };
}

/**
 * Pure sorting engine for book collections (Bookshelf, Favorites).
 * Handles alphabetical title sorting, natural author names, reading progress, and download counts.
 */
export function sortBooks(
  books: CatalogBook[],
  sortBy: string,
  readingProgress?: Record<number, number>
): CatalogBook[] {
  if (!books || books.length <= 1) return books ? [...books] : [];
  const list = [...books];

  switch (sortBy) {
    case 'title_asc':
      return list.sort((a, b) => {
        const titleA = cleanBookTitle(a.title);
        const titleB = cleanBookTitle(b.title);
        return titleA.localeCompare(titleB, undefined, { sensitivity: 'base' });
      });

    case 'title_desc':
      return list.sort((a, b) => {
        const titleA = cleanBookTitle(a.title);
        const titleB = cleanBookTitle(b.title);
        return titleB.localeCompare(titleA, undefined, { sensitivity: 'base' });
      });

    case 'author_asc':
      return list.sort((a, b) => {
        const authorA = a.authors ? formatAuthorNames(a.authors) : '';
        const authorB = b.authors ? formatAuthorNames(b.authors) : '';
        return authorA.localeCompare(authorB, undefined, { sensitivity: 'base' });
      });

    case 'author_desc':
      return list.sort((a, b) => {
        const authorA = a.authors ? formatAuthorNames(a.authors) : '';
        const authorB = b.authors ? formatAuthorNames(b.authors) : '';
        return authorB.localeCompare(authorA, undefined, { sensitivity: 'base' });
      });

    case 'progress_desc':
      return list.sort((a, b) => {
        const progA = readingProgress?.[a.id] ?? 0;
        const progB = readingProgress?.[b.id] ?? 0;
        return progB - progA;
      });

    case 'progress_asc':
      return list.sort((a, b) => {
        const progA = readingProgress?.[a.id] ?? 0;
        const progB = readingProgress?.[b.id] ?? 0;
        return progA - progB;
      });

    case 'downloads_desc':
      return list.sort((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0));

    case 'downloads_asc':
      return list.sort((a, b) => (a.download_count ?? 0) - (b.download_count ?? 0));

    case 'recent_asc':
      return list.reverse();

    case 'downloaded':
    case 'favorites':
    case 'recent':
    default:
      return list;
  }
}

/**
 * Merges and deduplicates downloaded books across `savedBooks` and `offlineBooks`,
 * preserving `savedBooks` order first followed by any additional offline volumes.
 */
export function mergeDownloadedShelfBooks(
  savedBooks: CatalogBook[],
  offlineBooks: CatalogBook[],
  isBookOffline: (id: number) => boolean
): CatalogBook[] {
  const map = new Map<number, CatalogBook>();
  for (const b of savedBooks) {
    if (isBookOffline(b.id)) {
      map.set(b.id, b);
    }
  }
  for (const b of offlineBooks) {
    if (!isBookOffline(b.id)) continue;
    const existing = map.get(b.id);
    if (!existing) {
      map.set(b.id, b);
      continue;
    }
    const offlineCover = b.formats?.['image/jpeg'];
    if (offlineCover && offlineCover.startsWith('blob:')) {
      map.set(b.id, {
        ...existing,
        formats: {
          ...existing.formats,
          'image/jpeg': offlineCover,
        },
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Resolves the active bookshelf metadata (`defaultShelf`, `currentActiveShelfId`, `activeShelf`,
 * `isViewingDownloaded`, `isViewingGeneral`) across General, Downloaded, and custom named shelves.
 */
export function resolveBookshelfViewState<TShelf extends { id: string; is_default?: boolean }>({
  cloudBookshelves,
  activeBookshelfId,
  downloadedShelfId,
}: {
  cloudBookshelves: ReadonlyArray<TShelf>;
  activeBookshelfId?: string | null;
  downloadedShelfId: string;
}): {
  defaultShelf: TShelf | undefined;
  currentActiveShelfId: string | undefined;
  activeShelf: TShelf | undefined;
  isViewingDownloaded: boolean;
  isViewingGeneral: boolean;
} {
  const defaultShelf = cloudBookshelves.find((s) => s.is_default) || cloudBookshelves[0];
  const currentActiveShelfId = activeBookshelfId || defaultShelf?.id;
  const isViewingDownloaded = currentActiveShelfId === downloadedShelfId;
  const isViewingGeneral =
    !isViewingDownloaded && (defaultShelf ? currentActiveShelfId === defaultShelf.id : true);
  const activeShelf =
    cloudBookshelves.find((s) => s.id === currentActiveShelfId) || defaultShelf;

  return {
    defaultShelf,
    currentActiveShelfId,
    activeShelf,
    isViewingDownloaded,
    isViewingGeneral,
  };
}

/**
 * Filters a book collection to only the books assigned to a specific custom shelf ID.
 */
export function filterCustomShelfBooks(
  books: CatalogBook[],
  cloudBookshelfItems: ReadonlyArray<{ bookshelf_id: string; book_id: number }>,
  currentActiveShelfId?: string | null
): CatalogBook[] {
  const currentShelfBookIds = new Set(
    cloudBookshelfItems
      .filter((item) => item.bookshelf_id === currentActiveShelfId)
      .map((item) => item.book_id)
  );
  return books.filter((b) => currentShelfBookIds.has(b.id));
}

/**
 * Chunks a list of books into physical shelf rows bounded by `shelfCapacity`, filling sequentially
 * or balancing evenly across compact catalog rows.
 */
export function chunkBooksIntoShelfRows<T>(
  books: ReadonlyArray<T>,
  shelfCapacity: number,
  balanceCompactRows: boolean = true
): T[][] {
  if (books.length === 0) return [];
  const capacity = Math.max(1, Math.floor(shelfCapacity));

  if (!balanceCompactRows || books.length <= capacity) {
    const sequential: T[][] = [];
    for (let i = 0; i < books.length; i += capacity) {
      sequential.push(books.slice(i, i + capacity));
    }
    return sequential;
  }

  const targetShelves = Math.ceil(books.length / capacity);
  const balancedCapacity = Math.ceil(books.length / targetShelves);
  const balanced: T[][] = [];
  for (let i = 0; i < books.length; i += balancedCapacity) {
    balanced.push(books.slice(i, i + balancedCapacity));
  }
  return balanced;
}


