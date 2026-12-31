/**
 * @module src/app/(public)/popular/page
 * @scope 7d ISR canonical SEO flagship hub (`/popular`) showcasing the most widely read canonical `'US'` public-domain books ordered by `download_count DESC` via `idx_books_readable_download_count` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
 * @invariant Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchPopularBooks('US', 1)` under 24h `unstable_cache`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, link sibling discovery hubs and `/popular/page/2`, and verify credited authors.
 * @rationale Edge-caching the flagship `/popular` hub serves broad head queries at CDN speed with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import {
  GENRE_HUBS,
  MAX_HUB_PAGE,
  POPULAR_HUB,
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
  pickVerifiedAuthorsForBooks,
} from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchPopularBooks,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const revalidate = 604800;

export const metadata: Metadata = buildDiscoveryPageMetadata({
  title: POPULAR_HUB.metaTitle,
  useAbsoluteTitle: true,
  description: POPULAR_HUB.metaDescription,
  canonicalPath: ROUTES.POPULAR,
  ogAlt: POPULAR_HUB.h1,
});

export default async function PopularBooksPage() {
  const [books, verifiedAuthors] = await Promise.all([
    fetchPopularBooks('US', 1),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: POPULAR_HUB.h1,
    description: POPULAR_HUB.metaDescription,
    canonicalPath: ROUTES.POPULAR,
    breadcrumbLabel: POPULAR_HUB.label,
    includeDirectoryBreadcrumb: false,
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = [
    { href: ROUTES.COLLECTIONS, label: 'Reading Lists' },
    { href: ROUTES.AUTHORS, label: 'Classic Authors' },
    { href: ROUTES.ERAS, label: 'Historical Eras' },
    ...GENRE_HUBS.slice(0, 8).map((entry) => ({
      href: ROUTES.GENRE(entry.slug),
      label: entry.label,
    })),
  ];

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="popular-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="popular"
        eyebrow="Global Readership • Most Downloaded Classics"
        title={POPULAR_HUB.h1}
        description={POPULAR_HUB.introCopy}
        books={books}
        directoryHref={ROUTES.POPULAR}
        directoryLabel="Most Popular"
        hideDirectoryBreadcrumb
        filterCatalogHref="/?sort=popular"
        filterCatalogLabel="Open Full Popular Catalog"
        siblingLinks={siblingLinks}
        verifiedAuthors={matchedVerifiedAuthors}
        pagination={{
          currentPage: 1,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT && 1 < MAX_HUB_PAGE,
          basePath: ROUTES.POPULAR,
        }}
      />
    </>
  );
}
