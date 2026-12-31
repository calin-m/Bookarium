/**
 * @module src/app/(public)/genres/[slug]/page/[page]/page
 * @scope 7d ISR bounded paginated Genre Hub slice (`/genres/[slug]/page/[page]`, pages `2..MAX_HUB_PAGE`) extending genre discovery beyond the top 32 popularity-ranked works.
 * @invariant Export `dynamicParams = false`, `generateStaticParams` (`GENRE_HUBS` × `2..MAX_HUB_PAGE`), and `revalidate = 604800`, remain free of `cookies()`/`headers()`/`force-dynamic`, validate `slug` against `getGenreHubBySlug` and numeric `page <= MAX_HUB_PAGE` ahead of DB I/O (`notFound()`), permanently redirect `page === 1` to `ROUTES.GENRE(hub.slug)` (also handled at Edge via `next.config.ts` `308`), project only matching `verifiedAuthors` via `pickVerifiedAuthorsForBooks`, query canonical `'US'` catalog lists, and reject empty trailing slices (`notFound()`).
 * @rationale Bounded 24h Edge-cached path pagination deepens topical crawl coverage without opening `?page=` query strings or incurring per-hit Fluid CPU.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { serializeJsonLd } from '@/lib/csp';
import { sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
import {
  GENRE_HUBS,
  MAX_HUB_PAGE,
  buildDiscoveryHubStructuredData,
  buildDiscoveryPageMetadata,
  getGenreHubBySlug,
  parseBoundedHubPage,
  pickVerifiedAuthorsForBooks,
} from '@/lib/seo-hubs';
import {
  SSR_HUB_BOOK_LIMIT,
  fetchCatalogTaxonomiesByKind,
  fetchGenreHubBooks,
} from '@/lib/catalog/seo-hub-data';
import { DiscoveryHubView } from '@/components/presentation/DiscoveryHubView';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const revalidate = 604800;

export function generateStaticParams(): Array<{ slug: string; page: string }> {
  const params: Array<{ slug: string; page: string }> = [];
  for (const hub of GENRE_HUBS) {
    for (let page = 2; page <= MAX_HUB_PAGE; page++) {
      params.push({ slug: hub.slug, page: String(page) });
    }
  }
  return params;
}

interface GenrePaginatedPageProps {
  params: Promise<{ slug: string; page: string }>;
}

export async function generateMetadata({
  params,
}: GenrePaginatedPageProps): Promise<Metadata> {
  const { slug, page: rawPage } = await params;
  const parsedPage = parseBoundedHubPage(rawPage);
  const hub = parsedPage ? getGenreHubBySlug(slug) : null;

  if (!hub || !parsedPage || parsedPage <= 1) {
    return {
      title: 'Genre Page Not Found',
      robots: { index: false, follow: false },
    };
  }

  return buildDiscoveryPageMetadata({
    title: `${hub.h1} — Page ${parsedPage} | ${SITE_CONFIG.NAME}`,
    useAbsoluteTitle: true,
    description: `Page ${parsedPage} of classic ${hub.label} public domain books on ${SITE_CONFIG.NAME}. Read free online or download EPUB & plain text.`,
    canonicalPath: ROUTES.GENRE_PAGE(hub.slug, parsedPage),
    ogAlt: `${hub.h1} — Page ${parsedPage}`,
  });
}

export default async function GenrePaginatedPage({ params }: GenrePaginatedPageProps) {
  const { slug, page: rawPage } = await params;
  const parsedPage = parseBoundedHubPage(rawPage);
  if (!parsedPage) {
    notFound();
  }

  const hub = getGenreHubBySlug(slug);
  if (!hub) {
    notFound();
  }

  if (parsedPage === 1) {
    permanentRedirect(sanitizeRedirectPath(ROUTES.GENRE(hub.slug)));
  }

  const [books, verifiedAuthors] = await Promise.all([
    fetchGenreHubBooks(hub.slug, 'US', parsedPage),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const matchedVerifiedAuthors = pickVerifiedAuthorsForBooks(books, verifiedAuthors);

  if (books.length === 0) {
    notFound();
  }

  const pageTitle = `${hub.h1} — Page ${parsedPage}`;
  const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
    name: pageTitle,
    description: hub.metaDescription,
    canonicalPath: ROUTES.GENRE_PAGE(hub.slug, parsedPage),
    breadcrumbLabel: `${hub.label} (Page ${parsedPage})`,
    items: books.map((book) => ({
      name: book.title,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`,
    })),
  });

  const siblingLinks = GENRE_HUBS.slice(0, 12).map((entry) => ({
    href: ROUTES.GENRE(entry.slug),
    label: entry.label,
    isCurrent: entry.slug === hub.slug,
  }));

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id="genre-page-breadcrumb-jsonld">
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>
      <DiscoveryHubView
        hubType="genre"
        eyebrow={`Genre Collection • ${hub.label} • Page ${parsedPage}`}
        title={pageTitle}
        description={hub.introCopy}
        books={books}
        filterCatalogHref={`/?topic=${encodeURIComponent(hub.topicId)}`}
        filterCatalogLabel={`Filter All ${hub.label} Books`}
        siblingLinks={siblingLinks}
        verifiedAuthors={matchedVerifiedAuthors}
        pagination={{
          currentPage: parsedPage,
          maxPage: MAX_HUB_PAGE,
          hasNextPage: books.length >= SSR_HUB_BOOK_LIMIT && parsedPage < MAX_HUB_PAGE,
          basePath: ROUTES.GENRE(hub.slug),
        }}
      />
    </>
  );
}
