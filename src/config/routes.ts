/**
 * Centralized Route Registry for Bookarium
 * Provides type-safe internal route builders, view targets, and canonical paths.
 *
 * @module src/config/routes
 * @scope Single source of truth (`ROUTES`) for static navigation views, info & legal pages (`ABOUT`, `CONTACT`, `PRIVACY`, `TERMS`, `COPYRIGHT`), indexable discovery hubs (`GENRES`, `GENRE`, `GENRE_PAGE`, `COLLECTIONS`, `COLLECTION`, `COLLECTION_PAGE`, `AUTHORS`, `AUTHOR`, `ERAS`, `ERA`, `POPULAR`, `POPULAR_PAGE`, `LANGUAGE`, `COMPENDIUM`, `COMPENDIUM_AUTHOR`, `COMPENDIUM_COLLECTION`, `COMPENDIUM_BOOK`), parameterized reader/sanctuary builders (`READ`, `PUBLIC_PROFILE`), clean image gateways (`COVER_ASSET`, `OG_BOOK_CARD`, `OG_SITE_CARD`), and internal API routes (`API_BOOKS`, `API_TAXONOMIES`, `API_CONTENT`, `API_DICTIONARY`, `API_PROFILE_CARD`, `API_PROFILE_DIRECTORY`, `API_PROFILE_REVALIDATE`, `API_CLIENT_ERRORS`).
 * @invariant Normalize and URL-encode handles and hub params in `PUBLIC_PROFILE`, `GENRE`, `COLLECTION`, `AUTHOR`, `ERA`, `LANGUAGE`, `COMPENDIUM_AUTHOR`, `COMPENDIUM_COLLECTION`, and `COMPENDIUM_BOOK`, bound paginated route builders cleanly, keep `/covers/<id>.jpg`, `/og/books/<id>.png`, and `/og/site.png` synchronized with root crawler handlers, and map `'catalog'` cleanly to `'/'` inside `VIEW`.
 * @rationale Centralizing route templates prevents broken internal links across App Router transitions, crawlers, discovery hubs, share cards, and ESLint open-redirect exemptions (`no-tainted-request-sink`).
 * @adr ADR-016, ADR-080, ADR-082, ADR-090, ADR-091, ADR-093
 */

export const ROUTES = {
  HOME: '/',
  CATALOG: '/',
  GENRES: '/genres',
  COLLECTIONS: '/collections',
  AUTHORS: '/authors',
  ERAS: '/eras',
  POPULAR: '/popular',
  COMPENDIUM: '/compendium',
  ACCOUNT: '/account',
  PROFILE: '/account',
  CONFIRM_DELETION: '/auth/confirm-deletion',
  AUTH_CALLBACK: '/auth/callback',
  AUTH_VERIFY: '/auth/verify',
  ABOUT: '/about',
  CONTACT: '/contact',
  PRIVACY: '/privacy',
  TERMS: '/terms',
  COPYRIGHT: '/copyright',

  // View Clean Path Targets (FAVORITES retained as legacy alias -> Bookshelf Favorites shelf)
  BOOKSHELF: '/bookshelf',
  FAVORITES: '/favorites',
  NOTEBOOK: '/notebook',
  BOOKMARKS: '/bookmarks',

  // Dynamic Route Builders
  READ: (id: number | string) => `/read/${id}` as const,
  GENRE: (slug: string) => `/genres/${encodeURIComponent(slug.trim().toLowerCase())}` as const,
  GENRE_PAGE: (slug: string, page: number) =>
    `/genres/${encodeURIComponent(slug.trim().toLowerCase())}/page/${page}` as const,
  COLLECTION: (slug: string) =>
    `/collections/${encodeURIComponent(slug.trim().toLowerCase())}` as const,
  COLLECTION_PAGE: (slug: string, page: number) =>
    `/collections/${encodeURIComponent(slug.trim().toLowerCase())}/page/${page}` as const,
  AUTHOR: (slug: string) => `/authors/${encodeURIComponent(slug.trim().toLowerCase())}` as const,
  COMPENDIUM_AUTHOR: (author: string) =>
    `/compendium?author=${encodeURIComponent(author.trim())}` as const,
  COMPENDIUM_COLLECTION: (slug: string) =>
    `/compendium?collection=${encodeURIComponent(slug.trim().toLowerCase())}` as const,
  COMPENDIUM_BOOK: (bookId: number | string) =>
    `/compendium?book=${encodeURIComponent(String(bookId).trim())}` as const,
  ERA: (slug: string) => `/eras/${encodeURIComponent(slug.trim().toLowerCase())}` as const,
  POPULAR_PAGE: (page: number) => `/popular/page/${page}` as const,
  LANGUAGE: (code: string) => `/languages/${encodeURIComponent(code.trim().toLowerCase())}` as const,
  PUBLIC_PROFILE: (username: string) => `/u/${encodeURIComponent(username.toLowerCase().trim())}` as const,
  COVER_ASSET: (id: number | string) => `/covers/${id}.jpg` as const,
  OG_BOOK_CARD: (id: number | string, shareToken?: string | null) =>
    `/og/books/${id}.png${shareToken ? `?s=${encodeURIComponent(shareToken)}` : ''}`,
  OG_SITE_CARD: '/og/site.png',
  VIEW: (view: 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks') =>
    (view === 'catalog' ? '/' : (`/${view}` as const)),

  // API Proxy Routes
  API_BOOKS: '/api/books',
  API_TAXONOMIES: '/api/books/taxonomies',
  API_CONTENT: '/api/books/content',
  API_DICTIONARY: '/api/dictionary',
  API_PROFILE_CARD: '/api/profiles/card',
  API_PROFILE_DIRECTORY: '/api/profiles/directory',
  API_PROFILE_REVALIDATE: '/api/profiles/revalidate',
  API_CLIENT_ERRORS: '/api/client-errors',
} as const;

