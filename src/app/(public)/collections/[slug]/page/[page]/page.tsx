/**
 * @module src/app/(public)/collections/[slug]/page/[page]/page
 * @scope 24h ISR paginated collection discovery slice (`/collections/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`) enforcing clean canonical pagination while permanently redirecting `/page/1` and rejecting empty/out-of-range slices with `404`.
 * @invariant Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, redirect `page === '1'` permanently to `ROUTES.COLLECTION(taxonomy.slug)`, reject non-numeric pages, invalid slugs, or `page > MAX_HUB_PAGE` ahead of DB queries (`notFound()`), query canonical `'US'` catalog lists, and call `notFound()` when a trailing page returns zero books.
 * @rationale Bounding pagination via Edge-cached path segments exposes deep collection titles cleanly to search crawlers with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  MAX_HUB_PAGE,
  buildDiscoveryHubStructuredData,
  pickVerifiedAuthorsForBooks,
} from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchCollectionHubBooks,
  resolveCollectionTaxonomyBySlug,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const revalidate = 86400;

interface CollectionPaginatedPageProps {
  params: Promise<{ slug: string; page: string }>;
}

function parseBoundedPage(rawPage: string): number | null {
  if (!/^\d+$/.test(rawPage.trim())) return null;
  const parsed = Number.parseInt(rawPage, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_HUB_PAGE) return null;
  return parsed;
}

export async function generateMetadata({
  params,
}: CollectionPaginatedPageProps): Promise<Metadata> {
  const { slug, page: rawPage } = await params;
  const parsedPage = parseBoundedPage(rawPage);
  const taxonomy = parsedPage ? await resolveCollectionTaxonomyBySlug(slug) : null;

  if (!taxonomy || !parsedPage || parsedPage <= 1) {
    return {
      title: 'Collection Page Not Found',
      robots: { index: false, follow: false },
    };
  }

  const canonicalPath = ROUTES.COLLECTION_PAGE(taxonomy.slug, parsedPage);
  const metaTitle = `Free ${taxonomy.label} Books — Page ${parsedPage} | ${SITE_CONFIG.NAME}`;
  const metaDescription = `Page ${parsedPage} of public domain classics in "${taxonomy.label}" on ${SITE_CONFIG.NAME}. Read free online in your browser or save offline.`;

  return {
    title: {
      absolute: metaTitle,
    },
    description: metaDescription,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: 'website',
      locale: 'en_US',
      siteName: SITE_CONFIG.NAME,
      title: metaTitle,
      description: metaDescription,
      url: `${SITE_CONFIG.SITE_URL}${canonicalPath}`,
      images: [
        {
          url: ROUTES.OG_SITE_CARD,
          width: CARD_DIMENSIONS.width,
          height: CARD_DIMENSIONS.height,
          alt: `${taxonomy.label} — Page ${parsedPage}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: metaTitle,
      description: metaDescription,
      images: [ROUTES.OG_SITE_CARD],
    },
  };
}

export default async function CollectionPaginatedPage({
  params,
}: CollectionPaginatedPageProps) {
  const { slug, page: rawPage } = await params;
  const parsedPage = parseBoundedPage(rawPage);
  if (!parsedPage) {
    notFound();
  }

  const taxonomy = await resolveCollectionTaxonomyBySlug(slug);
  if (!taxonomy) {
    notFound();
  }

  if (parsedPage === 1) {
    permanentRedirect(sanitizeRedirectPath(ROUTES.COLLECTION(taxonomy.slug)));
  }

  const [books, siblingTaxonomies, verifiedAuthors] = await Promise.all([
    fetchCollectionHubBooks(taxonomy.raw_value, 'US', parsedPage),
    fetchCatalogTaxonomiesByKind(taxonomy.kind),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);

  if (books.length === 0) {
    notFound();
  }

  const title = `Free ${taxonomy.label} Books Online — Page ${parsedPage}`;
  const kindLabel =
    taxonomy.kind === 'reading_list' ? 'Curated Reading List' : 'Archive Category';
  const description = `Continue browsing public domain works in "${taxonomy.label}" (Page ${parsedPage} of ${MAX_HUB_PAGE}).`;
  const canonicalPath = ROUTES.COLLECTION_PAGE(taxonomy.slug, parsedPage);

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: title,
    description,
    canonicalPath,
    breadcrumbLabel: `${taxonomy.label} (Page ${parsedPage})`,
    parentBreadcrumb: { name: 'Reading Lists & Categories', path: ROUTES.COLLECTIONS },
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = siblingTaxonomies.slice(0, 12).map((entry) => ({
    href: ROUTES.COLLECTION(entry.slug),
    label: entry.label,
    isCurrent: entry.slug === taxonomy.slug,
  }));

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="collection-page-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="collection"
        eyebrow={`${kindLabel} • Page ${parsedPage}`}
        title={title}
        description={description}
        books={books}
        directoryHref={ROUTES.COLLECTIONS}
        directoryLabel="Reading Lists & Categories"
        filterCatalogHref={`/?bookshelf=${encodeURIComponent(taxonomy.raw_value)}`}
        filterCatalogLabel={`Filter "${taxonomy.label}" in Catalog`}
        siblingLinks={siblingLinks}
        verifiedAuthors={matchedVerifiedAuthors}
        pagination={{
          currentPage: parsedPage,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT && parsedPage < MAX_HUB_PAGE,
          basePath: ROUTES.COLLECTION(taxonomy.slug),
        }}
      />
    </>
  );
}
