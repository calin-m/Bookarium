/**
 * @module src/app/(public)/authors/page
 * @scope 24h ISR canonical SEO directory listing verified classic public-domain authors from `public.catalog_taxonomies` (`kind = 'author'`) alongside lifespan dates and readable book counts.
 * @invariant Export `revalidate = 86400`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('author')` via 24h `unstable_cache` with deterministic Mode-0 `CURATED_AUTHOR_TAXONOMIES` fallback, expose crawlable `<Link href="/authors/[slug]">` cards in ISR HTML, and emit strict XSS-safe Schema.org `CollectionPage` + `BreadcrumbList` scripts.
 * @rationale Providing an Edge-cached author index distributes PageRank across verified contributors (`>= 3` readable volumes) with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-080, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Feather } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  buildDiscoveryHubStructuredData,
  formatAuthorDisplayName,
} from '@/lib/seo-hubs';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Footer } from '@/components/presentation/Footer';

const DIRECTORY_TITLE = 'Classic Public Domain Authors & Literary Giants';
export const revalidate = 86400;
const DIRECTORY_DESCRIPTION =
  'Browse canonical authors across world literature—from Jane Austen, Mary Shelley, and Charles Dickens to Dostoyevsky, Jules Verne, and Plato—free to read online on Bookarium.';

export const metadata: Metadata = {
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  alternates: {
    canonical: ROUTES.AUTHORS,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${DIRECTORY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: DIRECTORY_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.AUTHORS}`,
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

function formatLifespan(birthYear?: number | null, deathYear?: number | null): string | null {
  if (typeof birthYear === 'number' && typeof deathYear === 'number') {
    return `${birthYear}–${deathYear}`;
  }
  if (typeof deathYear === 'number') {
    return `d. ${deathYear}`;
  }
  if (typeof birthYear === 'number') {
    return `b. ${birthYear}`;
  }
  return null;
}

export default async function AuthorsDirectoryPage() {
  const authors = await fetchCatalogTaxonomiesByKind('author');

  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: DIRECTORY_TITLE,
    description: DIRECTORY_DESCRIPTION,
    canonicalPath: ROUTES.AUTHORS,
    breadcrumbLabel: 'Classic Authors',
    includeDirectoryBreadcrumb: false,
    items: authors.slice(0, 64).map((author) => ({
      name: formatAuthorDisplayName(author.label) || author.label,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.AUTHOR(author.slug)}`,
    })),
  });

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="authors-breadcrumb-jsonld">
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
              <BrandLogo idPrefix="authors-nav" className="w-6 h-6" />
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

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
          <section className="space-y-4 pb-6 border-b border-border">
            <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
              Author Index • {authors.length} Verified Literary Contributors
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
                href={ROUTES.COLLECTIONS}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Reading Lists & Categories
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

          <section aria-labelledby="authors-grid-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <Feather className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="authors-grid-heading" className="text-xl sm:text-2xl font-serif font-bold">
                Read Works by Author
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {authors.map((author) => {
                const displayName = formatAuthorDisplayName(author.label) || author.label;
                const lifespan = formatLifespan(author.birth_year, author.death_year);
                return (
                  <Link
                    key={author.slug}
                    href={ROUTES.AUTHOR(author.slug)}
                    prefetch={false}
                    className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1.5 group"
                  >
                    <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                      {displayName}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono block">
                      {lifespan ? `${lifespan} • ` : ''}
                      {author.book_count.toLocaleString('en-US')} free books →
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        </main>

        <Footer />
      </div>
    </>
  );
}
