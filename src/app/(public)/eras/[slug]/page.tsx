/**
 * @module src/app/(public)/eras/[slug]/page
 * @scope 24h ISR indexable Server Component hub (`/eras/[slug]`) rendering popularity-ranked canonical `'US'` public-domain works across each of the `6` `ERA_HUBS` periods alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
 * @invariant Export `dynamicParams = false`, `generateStaticParams` (`ERA_HUBS`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `getEraHubBySlug` (`notFound()` ahead of database or cache I/O), query `fetchEraHubBooks(hub.slug, 'US')` aligned with `idx_books_author_birth_year`/`idx_books_author_death_year` under 24h `unstable_cache`, and project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`.
 * @rationale Serving canonical US chronological hubs under 24h Edge-cached ISR removes per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091, ADR-092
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
  pickVerifiedAuthorsForBooks,
} from '@/lib/seo-hubs';
import {
  fetchCatalogTaxonomiesByKind,
  fetchEraHubBooks,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const revalidate = 86400;

export function generateStaticParams(): Array<{ slug: string }> {
  return ERA_HUBS.map((hub) => ({ slug: hub.slug }));
}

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

  const [books, verifiedAuthors] = await Promise.all([
    fetchEraHubBooks(hub.slug, 'US'),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);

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
        verifiedAuthors={matchedVerifiedAuthors}
      />
    </>
  );
}
