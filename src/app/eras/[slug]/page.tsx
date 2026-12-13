/**
 * @module src/app/eras/[slug]/page
 * @scope Indexable dynamic Server Component hub (`/eras/[slug]`) rendering popularity-ranked public-domain works across each of the `6` `ERA_HUBS` periods alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
 * @invariant Validate `slug` strictly against `getEraHubBySlug` (`notFound()` ahead of database or cache I/O), resolve reader country defensively via `resolveSsrRequestCountry`, query `fetchEraHubBooks(hub.slug, country)` aligned with `idx_books_author_birth_year`/`idx_books_author_death_year` under 24h `unstable_cache`, and link verified authors.
 * @rationale Clean chronological URLs turn Bookarium's existing historical lifespan index into organic entry points without opening crawlable `?era=` query strings.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  ERA_HUBS,
  buildDiscoveryHubStructuredData,
  getEraHubBySlug,
} from '@/lib/seo-hubs';
import {
  fetchCatalogTaxonomiesByKind,
  fetchEraHubBooks,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

interface EraHubPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: EraHubPageProps): Promise<Metadata> {
  const { slug } = await params;
  const hub = getEraHubBySlug(slug);

  if (!hub) {
    return {
      title: 'Historical Era Not Found',
      robots: { index: false, follow: false },
    };
  }

  const canonicalPath = ROUTES.ERA(hub.slug);
  return {
    title: {
      absolute: hub.metaTitle,
    },
    description: hub.metaDescription,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: 'website',
      locale: 'en_US',
      siteName: SITE_CONFIG.NAME,
      title: hub.metaTitle,
      description: hub.metaDescription,
      url: `${SITE_CONFIG.SITE_URL}${canonicalPath}`,
      images: [
        {
          url: ROUTES.OG_SITE_CARD,
          width: CARD_DIMENSIONS.width,
          height: CARD_DIMENSIONS.height,
          alt: hub.h1,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: hub.metaTitle,
      description: hub.metaDescription,
      images: [ROUTES.OG_SITE_CARD],
    },
  };
}

export default async function EraHubPage({ params }: EraHubPageProps) {
  const { slug } = await params;
  const hub = getEraHubBySlug(slug);

  if (!hub) {
    notFound();
  }

  const initialCountry = await resolveSsrRequestCountry();
  const [books, verifiedAuthors] = await Promise.all([
    fetchEraHubBooks(hub.slug, initialCountry),
    fetchCatalogTaxonomiesByKind('author'),
  ]);

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: hub.h1,
    description: hub.metaDescription,
    canonicalPath: ROUTES.ERA(hub.slug),
    breadcrumbLabel: hub.label,
    parentBreadcrumb: { name: 'Historical Eras', path: ROUTES.ERAS },
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = ERA_HUBS.map((entry) => ({
    href: ROUTES.ERA(entry.slug),
    label: entry.label,
    isCurrent: entry.slug === hub.slug,
  }));

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="era-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="era"
        eyebrow={`Historical Era • ${hub.startYear}–${hub.endYear}`}
        title={hub.h1}
        description={hub.introCopy}
        books={books}
        directoryHref={ROUTES.ERAS}
        directoryLabel="Historical Eras"
        filterCatalogHref={`/?era=${encodeURIComponent(hub.slug)}`}
        filterCatalogLabel={`Filter ${hub.label} in Catalog`}
        siblingLinks={siblingLinks}
        verifiedAuthors={verifiedAuthors}
      />
    </>
  );
}
