/**
 * @module src/app/(public)/collections/page
 * @scope 7d ISR canonical SEO directory listing Project Gutenberg Curated Reading Lists and Main Categories from `public.catalog_taxonomies` with live book counts and cross-links to `/genres`, `/authors`, `/eras`, and `/popular`.
 * @invariant Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('reading_list')` and `fetchCatalogTaxonomiesByKind('category')` cleanly through 24h `unstable_cache` with curated Mode-0 fallback, expose crawlable `<Link href="/collections/[slug]">` cards in ISR HTML, and serialize Schema.org `CollectionPage` + `BreadcrumbList` via `serializeJsonLd`.
 * @rationale Giving Project Gutenberg's Reading Lists and Main Categories an Edge-cached indexable directory distributes authority evenly across curated collections with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-080, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { BookMarked, Layers } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import {
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
} from '@/lib/seo-hubs';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import { DiscoveryDirectoryShell } from '@/components/presentation/DiscoveryDirectoryShell';

const DIRECTORY_TITLE = 'Curated Reading Lists & Literature Categories';
export const revalidate = 604800;
const DIRECTORY_DESCRIPTION =
  'Browse curated Project Gutenberg reading lists, prize winners, Nobel selections, and subject categories free online on Bookarium. Instant browser reading and offline EPUB downloads.';

export const metadata: Metadata = buildDiscoveryPageMetadata({
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  canonicalPath: ROUTES.COLLECTIONS,
});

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
    <DiscoveryDirectoryShell
      currentRoute={ROUTES.COLLECTIONS}
      brandLogoIdPrefix="collections-nav"
      eyebrow={`Archive Discovery • ${readingLists.length} Reading Lists • ${categories.length} Categories`}
      title={DIRECTORY_TITLE}
      description={DIRECTORY_DESCRIPTION}
      collectionJsonLd={collectionJsonLd}
      breadcrumbJsonLd={breadcrumbJsonLd}
      breadcrumbScriptId="collections-breadcrumb-jsonld"
      heroSpacingClass="space-y-4"
    >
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
    </DiscoveryDirectoryShell>
  );
}
