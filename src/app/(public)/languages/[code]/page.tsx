/**
 * @module src/app/(public)/languages/[code]/page
 * @scope 24h ISR indexable Server Component hub (`/languages/[code]`) rendering popularity-ranked canonical `'US'` public-domain titles across `20` `LANGUAGE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
 * @invariant Export `dynamicParams = false`, `generateStaticParams` (`LANGUAGE_HUBS`), and `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `code` strictly against `getLanguageHubByCode` (`notFound()` ahead of database or cache I/O), query `fetchLanguageHubBooks(hub.code, 'US')` through 24h `unstable_cache`, project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, and emit canonical `/languages/<code>` metadata with `/og/site.png` previews.
 * @rationale Serving canonical US multilingual hubs under 24h Edge-cached ISR unlocks non-English organic discovery with zero per-hit Fluid CPU while `/read/[id]` and `/api/books/content` remain strict per-country `HTTP 451` gates.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-092
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  LANGUAGE_HUBS,
  buildDiscoveryHubStructuredData,
  getLanguageHubByCode,
  pickVerifiedAuthorsForBooks,
  resolveOpenGraphLocale,
} from '@/lib/seo-hubs';
import {
  fetchCatalogTaxonomiesByKind,
  fetchLanguageHubBooks,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const revalidate = 86400;

export function generateStaticParams(): Array<{ code: string }> {
  return LANGUAGE_HUBS.map((hub) => ({ code: hub.code }));
}

interface LanguageHubPageProps {
  params: Promise<{ code: string }>;
}

export async function generateMetadata({
  params,
}: LanguageHubPageProps): Promise<Metadata> {
  const { code } = await params;
  const hub = getLanguageHubByCode(code);

  if (!hub) {
    return {
      title: 'Language Collection Not Found',
      robots: { index: false, follow: false },
    };
  }

  const canonicalPath = ROUTES.LANGUAGE(hub.code);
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
      locale: resolveOpenGraphLocale([hub.code]),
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

export default async function LanguageHubPage({ params }: LanguageHubPageProps) {
  const { code } = await params;
  const hub = getLanguageHubByCode(code);

  if (!hub) {
    notFound();
  }

  const [books, verifiedAuthors] = await Promise.all([
    fetchLanguageHubBooks(hub.code, 'US'),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);
  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: hub.h1,
    description: hub.metaDescription,
    canonicalPath: ROUTES.LANGUAGE(hub.code),
    breadcrumbLabel: hub.label,
    inLanguage: hub.code,
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = LANGUAGE_HUBS.slice(0, 12).map((entry) => ({
    href: ROUTES.LANGUAGE(entry.code),
    label: entry.englishName,
    isCurrent: entry.code === hub.code,
  }));

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="language-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="language"
        eyebrow={`Language Edition • ${hub.label}`}
        title={hub.h1}
        description={hub.introCopy}
        books={books}
        filterCatalogHref={`/?languages=${encodeURIComponent(hub.code)}`}
        filterCatalogLabel={`Filter All ${hub.englishName} Books`}
        siblingLinks={siblingLinks}
        verifiedAuthors={matchedVerifiedAuthors}
      />
    </>
  );
}
