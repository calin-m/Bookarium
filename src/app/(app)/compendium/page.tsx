/**
 * @module src/app/(app)/compendium/page
 * @scope Async Server Component entrypoint for `/compendium` hydrating 24h `unstable_cache`-backed `public.catalog_taxonomies` (`author`, `reading_list`, `category`, `genre`, `language`, `era`) into the interactive `<CompendiumClient />` Reference Atlas under strict per-request nonce CSP.
 * @invariant Skip redundant SSR taxonomy queries on client-side App Router RSC transitions (`isClientSideNavigation()`) and anonymous Service Worker shell precaches (`isServiceWorkerPrecacheRequest()`), wrap `<CompendiumClient />` in `<Suspense>` with a `150ms`-delayed in-content fallback beneath the persistent `<Navbar />` shell for `useSearchParams()`, inherit full `<Providers>` and SSR jurisdiction hydration from `(app)/layout.tsx`, and degrade gracefully to `initialTaxonomies={null}` whenever Supabase is unconfigured or unavailable.
 * @rationale Placing `/compendium` under `(app)` keeps strict CSP nonces, React Query, `GlobalTitleTooltip`, and live country resolution active while 24h Data Caching keeps origin database load negligible.
 * @adr ADR-090, ADR-092, ADR-093
 */

import React, { Suspense } from 'react';
import { CompendiumClient } from '@/components/compendium/CompendiumClient';
import {
  isClientSideNavigation,
  isServiceWorkerPrecacheRequest,
} from '@/lib/server-rsc-nav';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import type { CatalogTaxonomiesResponse } from '@/types/catalog.types';
import { Skeleton } from '@/components/ui/Skeleton';

function CompendiumLoadingFallback() {
  return (
    <div
      role="status"
      data-testid="compendium-loading-skeleton"
      className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-8 animate-delayed-loading motion-reduce:animate-none"
    >
      <span className="sr-only">Loading Literary Compendium…</span>
      <div className="flex flex-col items-center space-y-3">
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-9 w-64 sm:w-80" />
        <Skeleton className="h-4 w-72 sm:w-96" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {Array.from({ length: 8 }, (_, idx) => (
          <Skeleton key={idx} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default async function CompendiumPage() {
  const [isClientTransition, isSwPrecache] = await Promise.all([
    isClientSideNavigation(),
    isServiceWorkerPrecacheRequest(),
  ]);
  let initialTaxonomies: CatalogTaxonomiesResponse | null = null;

  if (!isClientTransition && !isSwPrecache) {
    try {
      const [authors, readingLists, categories, genres, languages, eras] = await Promise.all([
        fetchCatalogTaxonomiesByKind('author'),
        fetchCatalogTaxonomiesByKind('reading_list'),
        fetchCatalogTaxonomiesByKind('category'),
        fetchCatalogTaxonomiesByKind('genre'),
        fetchCatalogTaxonomiesByKind('language'),
        fetchCatalogTaxonomiesByKind('era'),
      ]);
      initialTaxonomies = {
        authors,
        readingLists,
        categories,
        genres,
        languages,
        eras,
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
