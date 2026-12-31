/**
 * @module src/app/(public)/popular/page/[page]/page
 * @scope 7d ISR paginated slice (`/popular/page/[page]`, pages `2..MAX_HUB_PAGE`) extending most-popular canonical `'US'` public-domain rankings.
 * @invariant Export `dynamicParams = false`, `generateStaticParams` (`2..MAX_HUB_PAGE`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate numeric `page <= MAX_HUB_PAGE` ahead of DB I/O (`notFound()`), permanently redirect `/popular/page/1` to `/popular` (also handled at Edge via `next.config.ts` `308`), project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and return `notFound()` when a page is empty.
 * @rationale Bounded Edge-cached paginated slices distribute crawl discovery cleanly without exposing `?page=` query strings or incurring per-hit Fluid CPU.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
import {
  GENRE_HUBS,
  MAX_HUB_PAGE,
  POPULAR_HUB,
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
  parseBoundedHubPage,
  pickVerifiedAuthorsForBooks,
} from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchPopularBooks,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const revalidate = 604800;

export function generateStaticParams(): Array<{ page: string }> {
  const params: Array<{ page: string }> = [];
  for (let page = 2; page <= MAX_HUB_PAGE; page++) {
    params.push({ page: String(page) });
  }
  return params;
}

interface PopularPaginatedPageProps {
  params: Promise<{ page: string }>;
}

export async function generateMetadata({
  params,
}: PopularPaginatedPageProps): Promise<Metadata> {
  const { page: rawPage } = await params;
  const parsedPage = parseBoundedHubPage(rawPage);

  if (!parsedPage || parsedPage <= 1) {
    return {
      title: 'Popular Page Not Found',
      robots: { index: false, follow: false },
    };
  }

  return buildDiscoveryPageMetadata({
    title: `${POPULAR_HUB.h1} — Page ${parsedPage} | ${SITE_CONFIG.NAME}`,
    useAbsoluteTitle: true,
    description: `Page ${parsedPage} of the most popular public domain books on ${SITE_CONFIG.NAME}. Read free online or offline.`,
    canonicalPath: ROUTES.POPULAR_PAGE(parsedPage),
    ogAlt: `${POPULAR_HUB.h1} — Page ${parsedPage}`,
  });
}

export default async function PopularPaginatedPage({
  params,
}: PopularPaginatedPageProps) {
  const { page: rawPage } = await params;
  const parsedPage = parseBoundedHubPage(rawPage);

  if (!parsedPage) {
    notFound();
  }
  if (parsedPage === 1) {
    permanentRedirect(sanitizeRedirectPath(ROUTES.POPULAR));
  }

  const [books, verifiedAuthors] = await Promise.all([
    fetchPopularBooks('US', parsedPage),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);

  if (books.length === 0) {
    notFound();
  }

  const pageTitle = `${POPULAR_HUB.h1} — Page ${parsedPage}`;
  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: pageTitle,
    description: POPULAR_HUB.metaDescription,
    canonicalPath: ROUTES.POPULAR_PAGE(parsedPage),
    breadcrumbLabel: `Page ${parsedPage}`,
    parentBreadcrumb: { name: POPULAR_HUB.label, path: ROUTES.POPULAR },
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
      <script type="application/ld+json" id="popular-page-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="popular"
        eyebrow={`Global Readership • Page ${parsedPage}`}
        title={pageTitle}
        description={POPULAR_HUB.introCopy}
        books={books}
        directoryHref={ROUTES.POPULAR}
        directoryLabel="Most Popular"
        filterCatalogHref="/?sort=popular"
        filterCatalogLabel="Open Full Popular Catalog"
        siblingLinks={siblingLinks}
        verifiedAuthors={matchedVerifiedAuthors}
        pagination={{
          currentPage: parsedPage,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT && parsedPage < MAX_HUB_PAGE,
          basePath: ROUTES.POPULAR,
        }}
      />
    </>
  );
}
