/**
 * Canonical Types & Contracts for Multi-Provider Book Catalog Architecture
 * Bookarium (Strangler Fig Pattern)
 */

import type { CatalogBook } from './book.types';
import type { JurisdictionRule } from '@/lib/copyright-engine';

export interface CatalogQueryOptions {
  search?: string;
  topic?: string;
  bookshelf?: string;
  languages?: string[];
  page: number;
  limit: number;
  authorYearStart?: number;
  authorYearEnd?: number;
  sort?: 'popular' | 'descending' | 'ascending' | '';
  mimeType?: string;
  ids?: string;
  hasQuotes?: boolean;
  includeQuotes?: boolean;
  pool?: 'quotes';
  country: string; // ISO 3166-1 alpha-2, mandatory for legal jurisdiction
  includeRestrictedMetadata?: boolean;
}

export type TaxonomyKind =
  | 'category'
  | 'reading_list'
  | 'author'
  | 'genre'
  | 'language'
  | 'era'
  | 'corpus';

export interface CatalogTaxonomyItem {
  kind: TaxonomyKind;
  slug: string;
  raw_value: string;
  label: string;
  book_count: number;
  us_book_count: number;
  birth_year?: number | null;
  death_year?: number | null;
}

export interface CatalogTaxonomiesResponse {
  categories: CatalogTaxonomyItem[];
  readingLists: CatalogTaxonomyItem[];
  authors: CatalogTaxonomyItem[];
  genres?: CatalogTaxonomyItem[];
  languages?: CatalogTaxonomyItem[];
  eras?: CatalogTaxonomyItem[];
  source: 'supabase' | 'cache';
}

export interface AuthorFullStats {
  version: 1;
  totalVolumes: number;
  totalReads: number;
  distinctLanguages?: number;
  topWorks: Array<{ id: number; title: string; downloadCount: number }>;
  topSubjects: Array<{ label: string; count: number }>;
  topBookshelves: Array<{ label: string; count: number }>;
  formats: Record<string, number>;
  languages: Record<string, number>;
  authorship: {
    solo: number;
    coAuthored: number;
    translated: number;
  };
  clearance: {
    us: number;
    life70: number;
    life80: number;
    life100: number;
  };
}

export interface AuthorStatsResponse {
  slug: string;
  stats: AuthorFullStats | null;
  source: 'supabase' | 'cache';
}

export interface CollectionFullStats {
  version: 1;
  totalVolumes: number;
  totalReads: number;
  uniqueAuthors: number;
  distinctLanguages: number;
  topWorks: Array<{ id: number; title: string; downloadCount: number }>;
  topAuthors: Array<{ name: string; slug: string | null; count: number; reads: number }>;
  topSubjects: Array<{ label: string; count: number }>;
  eras: Record<string, number>;
  formats: Record<string, number>;
  languages: Record<string, number>;
  clearance: {
    us: number;
    life70: number;
    life80: number;
    life100: number;
  };
}

export interface CollectionStatsResponse {
  kind: 'category' | 'reading_list';
  slug: string;
  stats: CollectionFullStats | null;
  source: 'supabase' | 'cache';
}

export interface CorpusFullStats {
  version: 1;
  totalVolumes: number;
  totalReads: number;
  datedAuthorsCount: number;
  distinctLanguages: number;
  topWorks: Array<{ id: number; title: string; downloadCount: number }>;
  topAuthors: Array<{ name: string; slug: string | null; count: number; reads: number }>;
  topSubjects: Array<{ label: string; count: number }>;
  centuries: Record<string, number>;
  formats: Record<string, number>;
  languages: Record<string, number>;
  clearance: {
    us: number;
    life70: number;
    life80: number;
    life100: number;
  };
}

export interface CorpusStatsResponse {
  stats: CorpusFullStats | null;
  source: 'supabase' | 'cache';
}

export interface CatalogQueryResult {
  count: number;
  next: string | null;
  previous: string | null;
  results: CatalogBook[];
  source: 'supabase' | 'cache';
  latencyMs: number;
  clientCountry: string;
  jurisdictionRule: JurisdictionRule;
  totalFiltered?: number;
}

export class CatalogProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly source: 'supabase' | 'cache' = 'supabase'
  ) {
    super(message);
    this.name = 'CatalogProviderError';
  }
}

export interface ICatalogProvider {
  readonly name: 'supabase';
  searchBooks(options: CatalogQueryOptions): Promise<CatalogQueryResult>;
  isHealthy(): Promise<boolean>;
}

