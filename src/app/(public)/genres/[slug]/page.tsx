/**
 * @module src/app/(public)/genres/[slug]/page
 * @scope 24h ISR indexable Server Component hub (`/genres/[slug]`) rendering top popularity-ranked canonical `'US'` public-domain titles for each of the `32` `GENRE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
 * @invariant Export `dynamicParams = false`, `generateStaticParams` (`GENRE_HUBS`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `getGenreHubBySlug` (`notFound()` ahead of database or cache I/O), query `fetchGenreHubBooks(hub.slug, 'US', 1)` through 24h `unstable_cache`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, guard page-1 `hasNextPage` against `MAX_HUB_PAGE`, and emit canonical `/genres/<slug>` metadata with `/og/site.png` social previews.
 * @rationale Serving canonical US public-domain lists under 24h Edge-cached ISR bypasses `?topic=` crawler blocks and eliminates per-request Fluid CPU while `/read/[id]` and `/api/books/content` remain the strict per-country `HTTP 451` enforcement boundary.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  GENRE_HUBS,
  MAX_HUB_PAGE,
  buildDiscoveryHubStructuredData,
  getGenreHubBySlug,
  pickVerifiedAuthorsForBooks,
} from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchGenreHubBooks,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const revalidate = 86400;

export function generateStaticParams(): Array<{ slug: string }> {
  return GENRE_HUBS.map((hub) => ({ slug: hub.slug }));
}

interface GenreHubPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: GenreHubPageProps): Promise<Metadata> {
  const { slug } = await params;
  const hub = getGenreHubBySlug(slug);

  if (!hub) {
    return {
      title: 'Genre Collection Not Found',
      robots: { index: false, follow: false },
    };
  }

  const canonicalPath = ROUTES.GENRE(hub.slug);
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

export default async function GenreHubPage({ params }: GenreHubPageProps) {
  const { slug } = await params;
  const hub = getGenreHubBySlug(slug);

  if (!hub) {
    notFound();
  }

  const [books, verifiedAuthors] = await Promise.all([
    fetchGenreHubBooks(hub.slug, 'US', 1),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);
  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: hub.h1,
    description: hub.metaDescription,
    canonicalPath: ROUTES.GENRE(hub.slug),
    breadcrumbLabel: hub.label,
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = GENRE_HUBS.slice(0, 12).map((entry) => ({
    href: ROUTES.GENRE(entry.slug),
    label: entry.label,
    isCurrent: entry.slug === hub.slug,
  }));

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="genre-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="genre"
        eyebrow={`Genre Collection • ${hub.label}`}
        title={hub.h1}
        description={hub.introCopy}
        books={books}
        filterCatalogHref={`/?topic=${encodeURIComponent(hub.topicId)}`}
        filterCatalogLabel={`Filter All ${hub.label} Books`}
        siblingLinks={siblingLinks}
        verifiedAuthors={matchedVerifiedAuthors}
        pagination={{
          currentPage: 1,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT && 1 < MAX_HUB_PAGE,
          basePath: ROUTES.GENRE(hub.slug),
        }}
      />
    </>
  );
}
