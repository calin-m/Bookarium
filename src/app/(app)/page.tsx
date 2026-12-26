/**
 * @module src/app/(app)/page
 * @scope Async Server Component root entry hydrating 24h-cached initial public-domain catalog cards (`fetchSsrHomeCatalogData`) into `HomeClient` while respecting regional copyright statutes (`resolveSsrRequestCountry`) and RSC navigation fast-paths (`isClientSideNavigation`).
 * @invariant Resolve client jurisdiction defensively via `resolveSsrRequestCountry`, skip redundant SSR Supabase lookups during App Router RSC client transitions (`isClientSideNavigation`), and degrade gracefully to `initialCatalogData={null}` when Supabase is unconfigured or unavailable so `/` always returns HTTP `200` and delegates seamlessly to `HomeClient`.
 * @rationale Server-hydrating the default page-1 catalog grid puts crawlable `<Link href="/read/[id]">` volume cards and genre links directly into initial SSR HTML for search crawlers with zero client layout flicker or database egress amplification.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090
 */

import { HomeClient } from '@/components/presentation/HomeClient';
import { isClientSideNavigation } from '@/lib/server-rsc-nav';
import {
  fetchSsrHomeCatalogData,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';

export default async function HomePage() {
  const isClientTransition = await isClientSideNavigation();
  if (isClientTransition) {
    return <HomeClient initialCatalogData={null} />;
  }

  const initialCountry = await resolveSsrRequestCountry();
  const initialCatalogData = await fetchSsrHomeCatalogData(initialCountry);
  return <HomeClient initialCatalogData={initialCatalogData} />;
}
