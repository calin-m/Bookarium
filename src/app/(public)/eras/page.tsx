/**
 * @module src/app/(public)/eras/page
 * @scope Build-time static canonical SEO directory listing all `6` historical `ERA_HUBS` spanning Classical Antiquity through the Early 20th Century with canonical links and Schema.org structured data.
 * @invariant Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, render every `ERA_HUBS` slice directly as crawlable `<Link href="/eras/[slug]">` cards in static HTML without dynamic runtime DB scans, linking cross-directory into `/genres`, `/collections`, `/authors`, and `/popular`.
 * @rationale Edge-cached chronological hubs match educational/curriculum search queries cleanly with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Hourglass } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { ERA_HUBS, buildDiscoveryHubStructuredData } from '@/lib/seo-hubs';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Footer } from '@/components/presentation/Footer';

const DIRECTORY_TITLE = 'Explore Classic Literature by Historical Era';
export const revalidate = false;
const DIRECTORY_DESCRIPTION =
  'Trace public domain writing across six chronological eras—from Classical Antiquity and Medieval chronicles through the Renaissance, Enlightenment, Victorian Age, and early 20th century.';

export const metadata: Metadata = {
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  alternates: {
    canonical: ROUTES.ERAS,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${DIRECTORY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: DIRECTORY_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.ERAS}`,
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

export default function ErasDirectoryPage() {
  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: DIRECTORY_TITLE,
    description: DIRECTORY_DESCRIPTION,
    canonicalPath: ROUTES.ERAS,
    breadcrumbLabel: 'Historical Eras',
    includeDirectoryBreadcrumb: false,
    items: ERA_HUBS.map((era) => ({
      name: era.h1,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.ERA(era.slug)}`,
    })),
  });

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="eras-breadcrumb-jsonld">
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
              <BrandLogo idPrefix="eras-nav" className="w-6 h-6" />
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
              Literary Chronology • {ERA_HUBS.length} Historical Eras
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
                href={ROUTES.AUTHORS}
                prefetch={false}
                className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
              >
                Classic Authors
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

          <section aria-labelledby="eras-grid-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <Hourglass className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 id="eras-grid-heading" className="text-xl sm:text-2xl font-serif font-bold">
                Literary Periods
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {ERA_HUBS.map((era) => (
                <Link
                  key={era.slug}
                  href={ROUTES.ERA(era.slug)}
                  prefetch={false}
                  className="p-5 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-2 group"
                >
                  <span className="text-[11px] font-mono uppercase tracking-wider text-primary block">
                    {era.startYear}–{era.endYear}
                  </span>
                  <span className="font-serif font-bold text-lg block group-hover:text-primary transition-colors">
                    {era.label}
                  </span>
                  <p className="text-xs text-muted-foreground font-sans line-clamp-2 leading-relaxed">
                    {era.introCopy}
                  </p>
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
