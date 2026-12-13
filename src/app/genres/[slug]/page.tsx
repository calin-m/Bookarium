/**
 * @module src/app/genres/[slug]/page
 * @scope Indexable dynamic Server Component hub (`/genres/[slug]`) rendering top popularity-ranked public-domain titles for each of the `32` `GENRE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
 * @invariant Validate `slug` strictly against `getGenreHubBySlug` (`notFound()` ahead of database or cache I/O), resolve reader country defensively via `resolveSsrRequestCountry`, query `fetchGenreHubBooks(hub.slug, country)` through 24h `unstable_cache`, and emit canonical `/genres/<slug>` metadata with `/og/site.png` social previews.
 * @rationale Exposing static/clean URL genre hubs bypasses the faceted `?topic=` crawler block safely within Supabase free-tier query bounds while capturing category-intent search traffic.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090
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
} from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchGenreHubBooks,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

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

  const initialCountry = await resolveSsrRequestCountry();
  const [books, verifiedAuthors] = await Promise.all([
    fetchGenreHubBooks(hub.slug, initialCountry, 1),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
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
        verifiedAuthors={verifiedAuthors}
        pagination={{
          currentPage: 1,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT,
          buildPageHref: (targetPage) =>
            targetPage <= 1 ? ROUTES.GENRE(hub.slug) : ROUTES.GENRE_PAGE(hub.slug, targetPage),
        }}
      />
    </>
  );
}
