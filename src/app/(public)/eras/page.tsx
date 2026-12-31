/**
 * @module src/app/(public)/eras/page
 * @scope Build-time static canonical SEO directory listing all `6` historical `ERA_HUBS` spanning Classical Antiquity through the Early 20th Century with canonical links and Schema.org structured data.
 * @invariant Export `revalidate = false` (zero runtime DB dependency), remain free of `cookies()`/`headers()`/`force-dynamic`, render every `ERA_HUBS` slice directly as crawlable `<Link href="/eras/[slug]">` cards in static HTML without dynamic runtime DB scans, linking cross-directory into `/genres`, `/collections`, `/authors`, and `/popular`.
 * @rationale Edge-cached chronological hubs match educational/curriculum search queries cleanly with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { Hourglass } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import {
  ERA_HUBS,
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
  formatEraYearRange,
} from '@/lib/seo-hubs';
import { DiscoveryDirectoryShell } from '@/components/presentation/DiscoveryDirectoryShell';

const DIRECTORY_TITLE = 'Explore Classic Literature by Historical Era';
export const revalidate = false;
const DIRECTORY_DESCRIPTION =
  'Trace public domain writing across six chronological eras—from Classical Antiquity and Medieval chronicles through the Renaissance, Enlightenment, Victorian Age, and early 20th century.';

export const metadata: Metadata = buildDiscoveryPageMetadata({
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  canonicalPath: ROUTES.ERAS,
});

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
    <DiscoveryDirectoryShell
      currentRoute={ROUTES.ERAS}
      brandLogoIdPrefix="eras-nav"
      eyebrow={`Literary Chronology • ${ERA_HUBS.length} Historical Eras`}
      title={DIRECTORY_TITLE}
      description={DIRECTORY_DESCRIPTION}
      collectionJsonLd={collectionJsonLd}
      breadcrumbJsonLd={breadcrumbJsonLd}
      breadcrumbScriptId="eras-breadcrumb-jsonld"
      mainSpacingClass="space-y-10"
      heroSpacingClass="space-y-4"
    >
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
                    {formatEraYearRange(era.startYear, era.endYear)}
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
    </DiscoveryDirectoryShell>
  );
}
