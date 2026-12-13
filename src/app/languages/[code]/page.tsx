/**
 * @module src/app/languages/[code]/page
 * @scope Indexable dynamic Server Component hub (`/languages/[code]`) rendering popularity-ranked public-domain titles across `20` `LANGUAGE_HUBS` alongside `CollectionPage`, `ItemList`, and `BreadcrumbList` Schema.org JSON-LD.
 * @invariant Validate `code` strictly against `getLanguageHubByCode` (`notFound()` ahead of database or cache I/O), resolve reader country defensively via `resolveSsrRequestCountry`, query `fetchLanguageHubBooks(hub.code, country)` through 24h `unstable_cache`, and emit canonical `/languages/<code>` metadata with `/og/site.png` previews.
 * @rationale Giving multilingual classics dedicated indexable routes unlocks non-English organic discovery without triggering faceted `?languages=` query-string crawl traps.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090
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
  resolveOpenGraphLocale,
} from '@/lib/seo-hubs';
import {
  fetchCatalogTaxonomiesByKind,
  fetchLanguageHubBooks,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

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

  const initialCountry = await resolveSsrRequestCountry();
  const [books, verifiedAuthors] = await Promise.all([
    fetchLanguageHubBooks(hub.code, initialCountry),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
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
        verifiedAuthors={verifiedAuthors}
      />
    </>
  );
}
