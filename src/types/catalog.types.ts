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
  pool?: 'quotes';
  country: string; // ISO 3166-1 alpha-2, mandatory for legal jurisdiction
  includeRestrictedMetadata?: boolean;
}

export type TaxonomyKind = 'category' | 'reading_list' | 'author';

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

