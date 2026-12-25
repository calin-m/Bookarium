/**
 * @module src/app/(public)/genres/page
 * @scope Build-time static canonical SEO directory listing all `32` public-domain literary genres (`GENRE_HUBS`) and `20` classic languages (`LANGUAGE_HUBS`) with `CollectionPage` + `BreadcrumbList` Schema.org JSON-LD.
 * @invariant Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, expose every curated genre slug and BCP-47 language code directly as crawlable `<Link>` elements inside static HTML, bind canonical `/genres` plus `/og/site.png` social metadata, and emit strict XSS-safe `serializeJsonLd` scripts via React text children.
 * @rationale Providing a single Edge-cached indexable collection directory anchors internal PageRank distribution across all 52 topical hubs with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-090, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Compass, Globe } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  GENRE_HUBS,
  LANGUAGE_HUBS,
  buildDiscoveryHubStructuredData,
} from '@/lib/seo-hubs';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Footer } from '@/components/presentation/Footer';

const DIRECTORY_TITLE = `Browse Free Classic Books by Genre & Language`;
export const revalidate = false;
const DIRECTORY_DESCRIPTION = `Explore 32 literary genres and 20 classic languages in Bookarium's 78,000+ public domain library. Read classic books free online or download EPUB, HTML & plain text.`;

export const metadata: Metadata = {
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  alternates: {
    canonical: ROUTES.GENRES,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${DIRECTORY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: DIRECTORY_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.GENRES}`,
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

export default function GenresDirectoryPage() {
  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: DIRECTORY_TITLE,
    description: DIRECTORY_DESCRIPTION,
    canonicalPath: ROUTES.GENRES,
    breadcrumbLabel: 'Genres & Languages',
    includeDirectoryBreadcrumb: false,
    items: [
      ...GENRE_HUBS.map((hub) => ({
        name: hub.h1,
        url: `${SITE_CONFIG.SITE_URL}${ROUTES.GENRE(hub.slug)}`,
      })),
      ...LANGUAGE_HUBS.map((hub) => ({
        name: hub.h1,
        url: `${SITE_CONFIG.SITE_URL}${ROUTES.LANGUAGE(hub.code)}`,
      })),
    ],
  });

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="genres-breadcrumb-jsonld">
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
              <BrandLogo idPrefix="genres-nav" className="w-6 h-6" />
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
          <section className="space-y-3 pb-6 border-b border-border">
            <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
              Public Domain Collections • {GENRE_HUBS.length} Genres • {LANGUAGE_HUBS.length} Languages
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold tracking-tight text-balance">
              {DIRECTORY_TITLE}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed font-sans">
              {DIRECTORY_DESCRIPTION}
            </p>
            <nav aria-label="Discovery directories" className="flex flex-wrap gap-2 pt-1">
              <Link
                href={ROUTES.COLLECTIONS}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Reading Lists & Categories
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

          <section aria-labelledby="genres-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="genres-heading" className="text-xl sm:text-2xl font-serif font-bold">
                Literary Genres & Subjects
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {GENRE_HUBS.map((hub) => (
                <Link
                  key={hub.slug}
                  href={ROUTES.GENRE(hub.slug)}
                  prefetch={false}
                  className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1 group"
                >
                  <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                    {hub.label}
                  </span>
                  <span className="text-xs text-muted-foreground font-mono block">
                    Read {hub.label} free online →
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section aria-labelledby="languages-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="languages-heading" className="text-xl sm:text-2xl font-serif font-bold">
                World Languages
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {LANGUAGE_HUBS.map((hub) => (
                <Link
                  key={hub.code}
                  href={ROUTES.LANGUAGE(hub.code)}
                  prefetch={false}
                  className="p-3.5 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors flex items-center justify-between gap-2 group"
                >
                  <span className="font-sans text-sm font-medium group-hover:text-primary transition-colors">
                    {hub.label}
                  </span>
                  <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground">
                    {hub.code}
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
