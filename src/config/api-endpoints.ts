/**
 * @module src/config/api-endpoints
 * @scope Single-source internal Next.js App Router API route path registry (`API_ENDPOINTS`).
 * @invariant Expose immutable `as const` relative `/api/*` endpoint paths (`INTERNAL_API_BOOKS`, `INTERNAL_API_TAXONOMIES`, `INTERNAL_API_CONTENT`, `INTERNAL_API_DICTIONARY`) with zero external Project Gutenberg or third-party host URLs.
 * @rationale Centralizing internal API proxy paths guarantees consistent client fetches and strictly routes text/cover delivery through self-hosted `/api/books/content` Cloudflare R2 handlers.
 * @adr ADR-007, ADR-082, ADR-084, ADR-091
 */

export const API_ENDPOINTS = {
  // Internal Next.js App Router API Proxies
  INTERNAL_API_BOOKS: '/api/books',
  INTERNAL_API_TAXONOMIES: '/api/books/taxonomies',
  INTERNAL_API_CONTENT: '/api/books/content',
  INTERNAL_API_DICTIONARY: '/api/dictionary',
} as const;
