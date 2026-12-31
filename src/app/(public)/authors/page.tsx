/**
 * @module src/app/(public)/authors/page
 * @scope 7d ISR canonical SEO directory listing verified classic public-domain authors from `public.catalog_taxonomies` (`kind = 'author'`) alongside lifespan dates and readable book counts.
 * @invariant Export `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, query `fetchCatalogTaxonomiesByKind('author')` via 24h `unstable_cache` with deterministic Mode-0 `CURATED_AUTHOR_TAXONOMIES` fallback, expose crawlable `<Link href="/authors/[slug]">` cards in ISR HTML, and emit strict XSS-safe Schema.org `CollectionPage` + `BreadcrumbList` scripts.
 * @rationale Providing an Edge-cached author index distributes PageRank across verified contributors (`>= 3` readable volumes) with zero per-hit Fluid CPU.
 * @adr ADR-016, ADR-080, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { Feather } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { formatAuthorLifespan } from '@/lib/book-metadata';
import {
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
  formatAuthorDisplayName,
} from '@/lib/seo-hubs';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import { DiscoveryDirectoryShell } from '@/components/presentation/DiscoveryDirectoryShell';

const DIRECTORY_TITLE = 'Classic Public Domain Authors & Literary Giants';
export const revalidate = 604800;
const DIRECTORY_DESCRIPTION =
  'Browse canonical authors across world literature—from Jane Austen, Mary Shelley, and Charles Dickens to Dostoyevsky, Jules Verne, and Plato—free to read online on Bookarium.';

export const metadata: Metadata = buildDiscoveryPageMetadata({
  title: DIRECTORY_TITLE,
  description: DIRECTORY_DESCRIPTION,
  canonicalPath: ROUTES.AUTHORS,
});

function formatLifespan(birthYear?: number | null, deathYear?: number | null): string | null {
  return formatAuthorLifespan(birthYear, deathYear);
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
    <DiscoveryDirectoryShell
      currentRoute={ROUTES.AUTHORS}
      brandLogoIdPrefix="authors-nav"
      eyebrow={`Author Index • ${authors.length} Verified Literary Contributors`}
      title={DIRECTORY_TITLE}
      description={DIRECTORY_DESCRIPTION}
      collectionJsonLd={collectionJsonLd}
      breadcrumbJsonLd={breadcrumbJsonLd}
      breadcrumbScriptId="authors-breadcrumb-jsonld"
      mainSpacingClass="space-y-10"
      heroSpacingClass="space-y-4"
    >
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
    </DiscoveryDirectoryShell>
  );
}
