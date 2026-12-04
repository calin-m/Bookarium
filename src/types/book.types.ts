/**
 * Canonical Domain & Catalog DTO Types for Project Gutenberg Entities
 *
 * @module src/types/book.types
 * @scope Core domain TypeScript contracts (`Author`, `BookContentFormat`, `BookPassage`, `CatalogBook`, `CatalogResponse`, `ReadingStatus`, `BookCuration`, `Book`, `LedgerFilter`, `ActiveReadingVolume`).
 * @invariant Preserve optional contributor lifespan bounds (`birth_year`, `death_year`) on `Author`, nullable PostgreSQL `copyright` flags and `BookContentFormat` format discriminators on `CatalogBook` and `Book`, and finite progress/bookmark coordinates on `ActiveReadingVolume`.
 * @rationale Keeping provider DTOs (`CatalogBook`) and UI entities (`Book`) strictly typed in one dependency-free contract file enables bidirectional adapters and multi-jurisdictional evaluation without circular imports.
 * @adr ADR-036, ADR-071, ADR-087, ADR-088
 */

export interface Author {
  name: string;
  birth_year?: number | null;
  death_year?: number | null;
}

export type BookContentFormat = 'txt' | 'epub' | 'html_zip' | 'none';

export interface BookPassage {
  chapterLabel: string;
  openingLine: string;
  secondaryQuote?: string;
  leftPageQuote2?: string;
  quoteExcerpt: string;
  rightPageQuote2?: string;
  tertiaryQuote?: string;
  commentary?: string;
}

export interface CatalogBook {
  id: number;
  title: string;
  authors: Author[];
  translators: Author[];
  subjects: string[];
  bookshelves: string[];
  languages: string[];
  copyright: boolean | null;
  media_type: string;
  formats: Record<string, string>;
  download_count: number;
  content_format?: BookContentFormat;
  quotes?: BookPassage[];
}

export interface CatalogResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: CatalogBook[];
  source?: 'cache' | 'supabase';
  latencyMs?: number;
  clientCountry?: string;
  jurisdictionRule?: string;
  totalFiltered?: number;
}

export type ReadingStatus = 'want_to_read' | 'currently_reading' | 'finished';

export interface BookCuration {
  bookId: number;
  rating: number | null;
  readingStatus: ReadingStatus | null;
  ratedAt?: string;
  statusUpdatedAt?: string;
}

/**
 * Provider-agnostic Canonical Domain Entity for a Book
 */
export interface Book {
  id: number;
  title: string;
  authors: string[];
  authorDetails?: Author[];
  translators?: Author[];
  copyright?: boolean | null;
  isRestrictedInJurisdiction?: boolean;
  subjects: string[];
  languages: string[];
  coverUrl: string | null;
  epubUrl: string | null;
  htmlUrl: string | null;
  txtUrl: string | null;
  contentFormat?: BookContentFormat;
  downloadCount: number;
}

export type LedgerFilter = 'all' | 'in_progress' | 'completed' | 'on_hold' | 'downloaded';
export type LedgerItemStatus = 'in_progress' | 'completed' | 'on_hold';

/**
 * Reading coordinate representation for an active volume in the reading ledger
 */
export interface ActiveReadingVolume {
  book: Book;
  progressPercent: number;
  lastReadAt: string;
  chapterIndex: number;
  chapterPage: number;
  globalPage: number;
  bookmarkRow?: number;
  bookmarkText?: string;
  status: LedgerItemStatus;
  bookmarksCount: number;
  lastPassageSnippet?: string;
}

