/**
 * @module src/app/(public)/collections/page
 * @scope 24h ISR canonical SEO directory listing Project Gutenberg Curated Reading Lists and Main Categories from `public.catalog_taxonomies` with live book counts and cross-links to `/genres`, `/authors`, `/eras`, and `/popular`.
 * @invariant Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('reading_list')` and `fetchCatalogTaxonomiesByKind('category')` cleanly through 24h `unstable_cache` with curated Mode-0 fallback, expose crawlable `<Link href="/collections/[slug]">` cards in ISR HTML, and serialize Schema.org `CollectionPage` + `BreadcrumbList` via `serializeJsonLd`.
 * @rationale Giving Project Gutenberg's Reading Lists and Main Categories an Edge-cached indexable directory distributes authority evenly across curated collections with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-080, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, BookMarked, Layers } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { buildDiscoveryHubStructuredData } from '@/lib/seo-hubs';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Footer } from '@/components/presentation/Footer';

const DIRECTORY_TITLE = 'Curated Reading Lists & Literature Categories';
export const revalidate = 86400;
const DIRECTORY_DESCRIPTION =
  'Browse curated Project Gutenberg reading lists, prize winners, Nobel selections, and subject categories free online on Bookarium. Instant browser reading and offline EPUB downloads.';

export const metadata: Metadata = {
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  alternates: {
    canonical: ROUTES.COLLECTIONS,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${DIRECTORY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: DIRECTORY_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.COLLECTIONS}`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${DIRECTORY_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${DIRECTORY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: DIRECTORY_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default async function CollectionsDirectoryPage() {
  const [readingLists, categories] = await Promise.all([
    fetchCatalogTaxonomiesByKind('reading_list'),
    fetchCatalogTaxonomiesByKind('category'),
  ]);

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: DIRECTORY_TITLE,
    description: DIRECTORY_DESCRIPTION,
    canonicalPath: ROUTES.COLLECTIONS,
    breadcrumbLabel: 'Reading Lists & Categories',
    includeDirectoryBreadcrumb: false,
    items: [...readingLists, ...categories].slice(0, 64).map((item) => ({
      name: item.label,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.COLLECTION(item.slug)}`,
    })),
  });

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="collections-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>

      <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
        <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
            <Link
              href={ROUTES.HOME}
              prefetch={false}
              className="inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <BrandLogo idPrefix="collections-nav" className="w-6 h-6" />
              <span className="text-lg font-serif font-bold tracking-tight">
                {SITE_CONFIG.LOGO_TEXT}
              </span>
            </Link>

            <Link
              href={ROUTES.HOME}
              prefetch={false}
              className="text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Catalog</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">
          <section className="space-y-4 pb-6 border-b border-border">
            <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
              Archive Discovery • {readingLists.length} Reading Lists • {categories.length} Categories
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold tracking-tight text-balance">
              {DIRECTORY_TITLE}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed font-sans">
              {DIRECTORY_DESCRIPTION}
            </p>
            <nav aria-label="Discovery directories" className="flex flex-wrap gap-2 pt-1">
              <Link
                href={ROUTES.GENRES}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Genres & Languages
              </Link>
              <Link
                href={ROUTES.AUTHORS}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Classic Authors
              </Link>
              <Link
                href={ROUTES.ERAS}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Historical Eras
              </Link>
              <Link
                href={ROUTES.POPULAR}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Most Popular
              </Link>
            </nav>
          </section>

          <section aria-labelledby="reading-lists-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="reading-lists-heading" className="text-xl sm:text-2xl font-serif font-bold">
                Curated Reading Lists
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {readingLists.map((item) => (
                <Link
                  key={item.slug}
                  href={ROUTES.COLLECTION(item.slug)}
                  prefetch={false}
                  className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1.5 group"
                >
                  <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                    {item.label}
                  </span>
                  <span className="text-xs text-muted-foreground font-mono block">
                    {item.book_count.toLocaleString('en-US')} free classics →
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section aria-labelledby="categories-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="categories-heading" className="text-xl sm:text-2xl font-serif font-bold">
                Main Archive Categories
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {categories.map((item) => (
                <Link
                  key={item.slug}
                  href={ROUTES.COLLECTION(item.slug)}
                  prefetch={false}
                  className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1.5 group"
                >
                  <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                    {item.label}
                  </span>
                  <span className="text-xs text-muted-foreground font-mono block">
                    {item.book_count.toLocaleString('en-US')} public domain books →
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </main>

        <Footer />
      </div>
    </>
  );
}
