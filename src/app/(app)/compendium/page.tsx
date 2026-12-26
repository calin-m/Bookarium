/**
 * @module src/app/(app)/compendium/page
 * @scope Async Server Component entrypoint for `/compendium` hydrating 24h `unstable_cache`-backed `public.catalog_taxonomies` (`author`, `reading_list`, `category`) into the interactive `<CompendiumClient />` Reference Atlas under strict per-request nonce CSP.
 * @invariant Skip redundant SSR taxonomy queries on client-side App Router RSC transitions (`isClientSideNavigation()`), wrap `<CompendiumClient />` in `<Suspense>` with a `150ms`-delayed in-content fallback beneath the persistent `<Navbar />` shell for `useSearchParams()`, inherit full `<Providers>` and SSR jurisdiction hydration from `(app)/layout.tsx`, and degrade gracefully to `initialTaxonomies={null}` whenever Supabase is unconfigured or unavailable.
 * @rationale Placing `/compendium` under `(app)` keeps strict CSP nonces, React Query, `GlobalTitleTooltip`, and live country resolution active while 24h Data Caching keeps origin database load negligible.
 * @adr ADR-090, ADR-092, ADR-093
 */

import React, { Suspense } from 'react';
import { CompendiumClient } from '@/components/compendium/CompendiumClient';
import { isClientSideNavigation } from '@/lib/server-rsc-nav';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import type { CatalogTaxonomiesResponse } from '@/types/catalog.types';

function CompendiumLoadingFallback() {
  return (
    <div
      data-testid="compendium-loading-skeleton"
      className="min-h-[60dvh] flex-1 bg-background text-foreground flex items-center justify-center p-8 animate-delayed-loading motion-reduce:animate-none"
    >
      <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
        Loading Literary Compendium…
      </p>
    </div>
  );
}

export default async function CompendiumPage() {
  const isClientTransition = await isClientSideNavigation();
  let initialTaxonomies: CatalogTaxonomiesResponse | null = null;

  if (!isClientTransition) {
    try {
      const [authors, readingLists, categories] = await Promise.all([
        fetchCatalogTaxonomiesByKind('author'),
        fetchCatalogTaxonomiesByKind('reading_list'),
        fetchCatalogTaxonomiesByKind('category'),
      ]);
      initialTaxonomies = {
        authors,
        readingLists,
        categories,
        source: 'supabase',
      };
    } catch {
      initialTaxonomies = null;
    }
  }

  return (
    <Suspense fallback={<CompendiumLoadingFallback />}>
      <CompendiumClient initialTaxonomies={initialTaxonomies} />
    </Suspense>
  );
}
