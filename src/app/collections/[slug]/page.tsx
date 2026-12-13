/**
 * @module src/app/collections/[slug]/page
 * @scope Indexable dynamic Server Component hub (`/collections/[slug]`) rendering popularity-ranked public-domain volumes for verified PG Reading Lists & Main Categories alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
 * @invariant Validate `slug` strictly against `resolveCollectionTaxonomyBySlug` (`notFound()` ahead of book queries), resolve reader country defensively via `resolveSsrRequestCountry`, query `fetchCollectionHubBooks(item.raw_value, country, 1)` under 24h `unstable_cache`, and link `/collections/[slug]/page/2` when additional titles exist.
 * @rationale Exposing clean crawlable URLs for PG Curated Reading Lists and Categories captures long-tail list-intent queries without opening faceted query-string traps.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { MAX_HUB_PAGE, buildDiscoveryHubStructuredData } from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchCollectionHubBooks,
  resolveCollectionTaxonomyBySlug,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

interface CollectionHubPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: CollectionHubPageProps): Promise<Metadata> {
  const { slug } = await params;
  const taxonomy = await resolveCollectionTaxonomyBySlug(slug);

  if (!taxonomy) {
    return {
      title: 'Collection Not Found',
      robots: { index: false, follow: false },
    };
  }

  const canonicalPath = ROUTES.COLLECTION(taxonomy.slug);
  const metaTitle = `Free ${taxonomy.label} Books Online — Read Public Domain Classics | ${SITE_CONFIG.NAME}`;
  const metaDescription = `Browse the ${taxonomy.label} collection (${taxonomy.book_count.toLocaleString('en-US')} public domain books). Read unabridged classics free online or save offline on ${SITE_CONFIG.NAME}.`;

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
          alt: `${taxonomy.label} Free Classics`,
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

export default async function CollectionHubPage({ params }: CollectionHubPageProps) {
  const { slug } = await params;
  const taxonomy = await resolveCollectionTaxonomyBySlug(slug);

  if (!taxonomy) {
    notFound();
  }

  const initialCountry = await resolveSsrRequestCountry();
  const [books, siblingTaxonomies, verifiedAuthors] = await Promise.all([
    fetchCollectionHubBooks(taxonomy.raw_value, initialCountry, 1),
    fetchCatalogTaxonomiesByKind(taxonomy.kind),
    fetchCatalogTaxonomiesByKind('author'),
  ]);

  const title = `Free ${taxonomy.label} Books Online`;
  const kindLabel =
    taxonomy.kind === 'reading_list' ? 'Curated Reading List' : 'Archive Category';
  const description = `Explore public domain titles in "${taxonomy.label}" (${taxonomy.book_count.toLocaleString('en-US')} indexed classics)—ready to read free online in browser or offline.`;

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: title,
    description,
    canonicalPath: ROUTES.COLLECTION(taxonomy.slug),
    breadcrumbLabel: taxonomy.label,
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
      <script type="application/ld+json" id="collection-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="collection"
        eyebrow={`${kindLabel} • ${taxonomy.label}`}
        title={title}
        description={description}
        books={books}
        directoryHref={ROUTES.COLLECTIONS}
        directoryLabel="Reading Lists & Categories"
        filterCatalogHref={`/?bookshelf=${encodeURIComponent(taxonomy.raw_value)}`}
        filterCatalogLabel={`Filter "${taxonomy.label}" in Catalog`}
        siblingLinks={siblingLinks}
        verifiedAuthors={verifiedAuthors}
        pagination={{
          currentPage: 1,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT,
          buildPageHref: (targetPage) =>
            targetPage <= 1
              ? ROUTES.COLLECTION(taxonomy.slug)
              : ROUTES.COLLECTION_PAGE(taxonomy.slug, targetPage),
        }}
      />
    </>
  );
}
