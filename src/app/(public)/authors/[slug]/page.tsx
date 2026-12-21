/**
 * @module src/app/(public)/authors/[slug]/page
 * @scope 24h ISR indexable Server Component author bibliography hub (`/authors/[slug]`) rendering popularity-ranked canonical `'US'` public-domain works for verified `catalog_taxonomies` contributors alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` JSON-LD.
 * @invariant Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` strictly against `resolveAuthorTaxonomyBySlug` (`notFound()` ahead of `public.books` search), query `fetchAuthorHubBooks(author.slug, displayName, 'US')` backed by `idx_books_search_vector` (`authors` tokens) + strict author slug filtering, and serve canonical `/authors/[slug]` metadata.
 * @rationale Serving canonical US bibliographies under 24h Edge-cached ISR captures author-specific search intent with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  buildDiscoveryHubStructuredData,
  formatAuthorDisplayName,
} from '@/lib/seo-hubs';
import {
  fetchAuthorHubBooks,
  fetchCatalogTaxonomiesByKind,
  resolveAuthorTaxonomyBySlug,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const revalidate = 86400;

interface AuthorHubPageProps {
  params: Promise<{ slug: string }>;
}

function formatLifespanSuffix(birthYear?: number | null, deathYear?: number | null): string {
  if (typeof birthYear === 'number' && typeof deathYear === 'number') {
    return ` (${birthYear}–${deathYear})`;
  }
  if (typeof deathYear === 'number') {
    return ` (d. ${deathYear})`;
  }
  return '';
}

export async function generateMetadata({
  params,
}: AuthorHubPageProps): Promise<Metadata> {
  const { slug } = await params;
  const author = await resolveAuthorTaxonomyBySlug(slug);

  if (!author) {
    return {
      title: 'Author Not Found',
      robots: { index: false, follow: false },
    };
  }

  const displayName = formatAuthorDisplayName(author.label) || author.label;
  const canonicalPath = ROUTES.AUTHOR(author.slug);
  const metaTitle = `Free Books by ${displayName} Online — Read Public Domain Classics | ${SITE_CONFIG.NAME}`;
  const metaDescription = `Read ${author.book_count.toLocaleString('en-US')} free public domain books by ${displayName}${formatLifespanSuffix(author.birth_year, author.death_year)} online or offline on ${SITE_CONFIG.NAME}.`;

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
          alt: `Free Books by ${displayName}`,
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

export default async function AuthorHubPage({ params }: AuthorHubPageProps) {
  const { slug } = await params;
  const author = await resolveAuthorTaxonomyBySlug(slug);

  if (!author) {
    notFound();
  }

  const displayName = formatAuthorDisplayName(author.label) || author.label;
  const lifespan = formatLifespanSuffix(author.birth_year, author.death_year);
  const [books, allAuthors] = await Promise.all([
    fetchAuthorHubBooks(author.slug, displayName, 'US'),
    fetchCatalogTaxonomiesByKind('author'),
  ]);

  const title = `Free Books by ${displayName} Online`;
  const description = `Explore public domain classics authored by ${displayName}${lifespan}—unabridged editions ready for distraction-free browser reading or offline archiving.`;

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: title,
    description,
    canonicalPath: ROUTES.AUTHOR(author.slug),
    breadcrumbLabel: displayName,
    parentBreadcrumb: { name: 'Classic Authors', path: ROUTES.AUTHORS },
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = allAuthors.slice(0, 12).map((entry) => ({
    href: ROUTES.AUTHOR(entry.slug),
    label: formatAuthorDisplayName(entry.label) || entry.label,
    isCurrent: entry.slug === author.slug,
  }));

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="author-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="author"
        eyebrow={`Author Bibliography • ${displayName}${lifespan}`}
        title={title}
        description={description}
        books={books}
        directoryHref={ROUTES.AUTHORS}
        directoryLabel="Classic Authors"
        filterCatalogHref={`/?search=${encodeURIComponent(displayName)}`}
        filterCatalogLabel={`Search All Works by ${displayName}`}
        siblingLinks={siblingLinks}
      />
    </>
  );
}
