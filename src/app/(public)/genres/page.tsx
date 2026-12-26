/**
 * @module src/app/(public)/genres/page
 * @scope Build-time static canonical SEO directory listing all `32` public-domain literary genres (`GENRE_HUBS`) and `20` classic languages (`LANGUAGE_HUBS`) with `CollectionPage` + `BreadcrumbList` Schema.org JSON-LD.
 * @invariant Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, expose every curated genre slug and BCP-47 language code directly as crawlable `<Link>` elements inside static HTML, bind canonical `/genres` plus `/og/site.png` social metadata, and emit strict XSS-safe `serializeJsonLd` scripts via React text children.
 * @rationale Providing a single Edge-cached indexable collection directory anchors internal PageRank distribution across all 52 topical hubs with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-090, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { Compass, Globe } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import {
  GENRE_HUBS,
  LANGUAGE_HUBS,
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
} from '@/lib/seo-hubs';
import { DiscoveryDirectoryShell } from '@/components/presentation/DiscoveryDirectoryShell';

const DIRECTORY_TITLE = `Browse Free Classic Books by Genre & Language`;
export const revalidate = false;
const DIRECTORY_DESCRIPTION = `Explore 32 literary genres and 20 classic languages in Bookarium's 78,000+ public domain library. Read classic books free online or download EPUB, HTML & plain text.`;

export const metadata: Metadata = buildDiscoveryPageMetadata({
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  canonicalPath: ROUTES.GENRES,
});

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
    <DiscoveryDirectoryShell
      currentRoute={ROUTES.GENRES}
      brandLogoIdPrefix="genres-nav"
      eyebrow={`Public Domain Collections • ${GENRE_HUBS.length} Genres • ${LANGUAGE_HUBS.length} Languages`}
      title={DIRECTORY_TITLE}
      description={DIRECTORY_DESCRIPTION}
      collectionJsonLd={collectionJsonLd}
      breadcrumbJsonLd={breadcrumbJsonLd}
      breadcrumbScriptId="genres-breadcrumb-jsonld"
    >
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
    </DiscoveryDirectoryShell>
  );
}
