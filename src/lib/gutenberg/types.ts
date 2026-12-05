/**
 * @module src/lib/gutenberg/types
 * @scope Shared TypeScript interfaces (`ChapterSection`, `DynamicBookPassage`) and AST-parsed heuristic thresholds (`GUTENBERG_PARSER_CONFIG`) for Gutenberg parsing, pagination, and quote extraction.
 * @invariant Export `GUTENBERG_PARSER_CONFIG` as a frozen `as const` literal dictionary so `ast-parser.js` and `generate-parser-docs.js` extract single-source parser/pagination/quote bounds without hardcoded drift.
 * @rationale Keeping structural types and numeric parser bounds isolated in a zero-dependency module prevents circular imports across worker, passage, reflow, and segmentation engines.
 * @adr ADR-017, ADR-074, ADR-081
 */

export interface ChapterSection {
  id: number;
  title: string;
  displayTitle: string;
  content: string;
  startPageNumber: number;
  pageCount: number;
  pages?: string[];
}

export const GUTENBERG_PARSER_CONFIG = {
  CHARS_PER_PAGE_BASE: 5600,
  MIN_CHARS_PER_PAGE: 1200,
  TOC_MAX_HEADING_LENGTH: 180,
  TOC_ANALYTICAL_MAX_LENGTH: 2000,
  TOC_SEARCH_WINDOW_BYTES: 45000,
  TOC_CLUSTER_BODY_THRESHOLD: 25000,
  ESTIMATED_WORDS_PER_MINUTE: 200,
  HEADER_SCAN_BYTES: 5000,
  PASSAGE_SCAN_BYTES: 120_000,
  TOC_SLICE_BYTES: 4000,
  ANTHOLOGY_MIN_DISTANCE_CHARS: 1000,
  MIN_PARAGRAPH_LENGTH: 35,
  MAX_PARAGRAPH_LENGTH: 800,
  MIN_PASSAGE_LETTERS: 25,
  MIN_ALPHABETIC_DENSITY: 0.5,
  MIN_QUOTE_LENGTH: 15,
  MIN_QUOTE_LETTERS: 15,
  DEFAULT_QUOTE_MAX_LEN: 220,
} as const;

export interface DynamicBookPassage {
  chapterLabel: string;
  openingLine: string;
  secondaryQuote?: string;
  leftPageQuote2?: string;
  quoteExcerpt: string;
  rightPageQuote2?: string;
  tertiaryQuote?: string;
  commentary?: string;
}

