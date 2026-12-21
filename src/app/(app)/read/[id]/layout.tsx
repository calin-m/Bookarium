/**
 * @module src/app/(app)/read/[id]/layout
 * @scope Server layout generating canonical `/read/[id]` SEO metadata, OpenGraph/Twitter reading cards, Schema.org `Book` + 3-tier `BreadcrumbList` JSON-LD, and copyright/missing-ID `noindex` directives.
 * @invariant Delegate SSR metadata and cover probing to `resolveReaderLayoutContext(bookId)` (which skips DB, taxonomy, translation, and R2 cover probes on client-side App Router transitions via `isClientSideNavigation` and gates extended SSR queries strictly on confirmed public-domain books so missing-ID `notFound()` paths never trigger R2 `HEAD` egress), validate `?s=` share tokens via `decodeReadingCardShareToken`, emit `noindex` and suppress `Book`/`BreadcrumbList` JSON-LD and `hreflang` alternates on US-copyrighted, invalid, `content_format === 'none'`, or confirmed-missing volumes via `isReaderBookNoIndex`, emit verified `Person.url` on matching author hubs and deduplicated BCP-47 `alternates.languages`, map `openGraph.locale` dynamically via `seo.openGraphLocale`, emit `/og/books/<id>.png?s=<token>` (`summary_large_image`) strictly when a valid `?s=` share token is present while defaulting unshared `openGraph.images`/`twitter` to verified `/covers/<id>.jpg` (`twitter.card = 'summary'`) or static `/og/site.png` (`summary_large_image`), and fall back JSON-LD `Book.image`/`thumbnailUrl` to static `/og/site.png` when coverless.
 * @rationale Sharing `React.cache(resolveReaderRequestBook)` and `React.cache(resolveReaderLayoutContext)` across `generateMetadata`, layout rendering, and `page.tsx` eliminates duplicate navigation/metadata work, avoids triggering Satori `/og/books/<id>.png` renders on unshared URL previews or `robots.ts`-disallowed JSON-LD fallbacks, and links volumes cleanly into author and language hubs.
 * @adr ADR-016, ADR-036, ADR-080, ADR-082, ADR-086, ADR-089, ADR-090, ADR-091, ADR-092
 */

import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { formatReaderDocumentTitle } from '@/lib/book-metadata';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { decodeReadingCardShareToken } from '@/lib/reading-card-export';
import {
  buildHreflangAlternates,
  parseStrictReaderBookId,
  resolveReaderLayoutContext,
  type ReaderSeoPerson,
} from './reader-layout-utils';
import type { CatalogBook } from '@/types/book.types';

function isReaderBookNoIndex(
  isClientTransition: boolean,
  bookData: CatalogBook | null,
  isUsRestricted: boolean,
  isConfirmedMissing: boolean
): boolean {
  return Boolean(
    !isClientTransition &&
      ((bookData && (isUsRestricted || bookData.content_format === 'none')) ||
        (!bookData && isConfirmedMissing))
  );
}

function normalizeSchemaLanguages(languages?: string[]): string | string[] {
  const cleaned = (languages || []).filter((lang) => typeof lang === 'string' && lang.trim().length > 0);
  if (cleaned.length === 0) return 'en';
  if (cleaned.length === 1) return cleaned[0];
  return cleaned;
}

interface ReaderLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

function toSchemaPerson(
  person: ReaderSeoPerson,
  authorHub?: { slug: string; name: string } | null
) {
  const matchesHub =
    authorHub &&
    person.name.trim().toLowerCase() === authorHub.name.trim().toLowerCase();
  return {
    '@type': 'Person',
    name: person.name,
    ...(person.birthDate ? { birthDate: person.birthDate } : {}),
    ...(person.deathDate ? { deathDate: person.deathDate } : {}),
    ...(matchesHub
      ? { url: `${SITE_CONFIG.SITE_URL}${ROUTES.AUTHOR(authorHub.slug)}` }
      : {}),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const bookId = parseStrictReaderBookId(id);

  if (!bookId) {
    return {
      title: {
        absolute: `${SITE_CONFIG.NAME} | ${SITE_CONFIG.READER_NAME}`,
      },
      description: 'Read unabridged public domain literature freely on Bookarium.',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  // Fast-path: Skip outbound network calls on client-side router navigations to guarantee 0ms transitions
  const {
    isClientTransition,
    bookData,
    isConfirmedMissing,
    meta,
    seo,
    hasVerifiedCover,
    translations,
  } = await resolveReaderLayoutContext(bookId);

  const readerTitle = formatReaderDocumentTitle(meta.title, meta.displayAuthor);

  let validShareToken: string | null = null;
  try {
    const headersList = await headers();
    const rawToken = headersList.get('x-bookarium-share-token');
    if (rawToken && decodeReadingCardShareToken(bookId, rawToken)) {
      validShareToken = rawToken;
    }
  } catch {
    // Non-blocking fallback outside request context
  }

  const siteCardImageUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.OG_SITE_CARD}`;
  const coverImageUrl = hasVerifiedCover
    ? `${SITE_CONFIG.SITE_URL}${ROUTES.COVER_ASSET(bookId)}`
    : null;
  const shareCardImageUrl = validShareToken
    ? `${SITE_CONFIG.SITE_URL}${ROUTES.OG_BOOK_CARD(bookId, validShareToken)}`
    : null;

  const shouldNoIndex = isReaderBookNoIndex(
    isClientTransition,
    bookData,
    seo.isUsRestricted,
    isConfirmedMissing
  );

  const ogImages = shareCardImageUrl
    ? [
        {
          url: shareCardImageUrl,
          width: CARD_DIMENSIONS.width,
          height: CARD_DIMENSIONS.height,
          alt: `${meta.title} — Bookarium Reading Card`,
        },
        ...(coverImageUrl
          ? [
              {
                url: coverImageUrl,
                width: 800,
                height: 1200,
                alt: `${meta.title} cover`,
              },
            ]
          : []),
      ]
    : coverImageUrl
      ? [
          {
            url: coverImageUrl,
            width: 800,
            height: 1200,
            alt: `${meta.title} cover`,
          },
        ]
      : [
          {
            url: siteCardImageUrl,
            width: CARD_DIMENSIONS.width,
            height: CARD_DIMENSIONS.height,
            alt: `${meta.title} — ${SITE_CONFIG.NAME}`,
          },
        ];

  const twitterCard: 'summary' | 'summary_large_image' =
    !shareCardImageUrl && coverImageUrl ? 'summary' : 'summary_large_image';
  const twitterImageUrl = shareCardImageUrl ?? coverImageUrl ?? siteCardImageUrl;

  const hreflangAlternates = buildHreflangAlternates(
    bookId,
    meta.languages,
    translations,
    shouldNoIndex || isClientTransition
  );

  return {
    title: {
      absolute: readerTitle,
    },
    description: seo.description,
    keywords: seo.keywords,
    ...(seo.authorNames.length > 0
      ? { authors: seo.authorNames.map((name) => ({ name })) }
      : {}),
    alternates: {
      canonical: ROUTES.READ(bookId),
      ...(hreflangAlternates ? { languages: hreflangAlternates } : {}),
    },
    ...(shouldNoIndex
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
    openGraph: {
      type: 'book',
      locale: seo.openGraphLocale,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(bookId)}`,
      siteName: SITE_CONFIG.NAME,
      title: readerTitle,
      description: seo.ogDescription,
      ...(seo.authorNames.length > 0 ? { authors: seo.authorNames } : {}),
      tags: seo.genres,
      images: ogImages,
    },
    twitter: {
      card: twitterCard,
      title: readerTitle,
      description: seo.ogDescription,
      images: [twitterImageUrl],
    },
  };
}

export default async function BookReaderLayout({ children, params }: ReaderLayoutProps) {
  const { id } = await params;
  const bookId = parseStrictReaderBookId(id);
  let bookJsonLd: Record<string, unknown> | null = null;
  let breadcrumbJsonLd: Record<string, unknown> | null = null;

  if (bookId) {
    // For client-side transitions, avoid blocking layout rendering on remote metadata lookups
    const { isClientTransition, bookData, isConfirmedMissing, meta, seo, hasVerifiedCover } =
      await resolveReaderLayoutContext(bookId);
    const shouldNoIndex = isReaderBookNoIndex(
      isClientTransition,
      bookData,
      seo.isUsRestricted,
      isConfirmedMissing
    );

    if (!shouldNoIndex) {
      const verifiedCoverUrl = hasVerifiedCover
        ? `${SITE_CONFIG.SITE_URL}${ROUTES.COVER_ASSET(bookId)}`
        : null;
      const fallbackSiteCardUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.OG_SITE_CARD}`;
      const primarySchemaImage = verifiedCoverUrl
        ? {
            '@type': 'ImageObject',
            url: verifiedCoverUrl,
            width: 800,
            height: 1200,
          }
        : {
            '@type': 'ImageObject',
            url: fallbackSiteCardUrl,
            width: CARD_DIMENSIONS.width,
            height: CARD_DIMENSIONS.height,
          };
      const canonicalReaderUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(bookId)}`;
      const schemaLanguage = normalizeSchemaLanguages(meta.languages);

      const authorSchema =
        seo.authorsMeta.length > 1
          ? seo.authorsMeta.map((p) => toSchemaPerson(p, seo.primaryAuthorHub))
          : toSchemaPerson(
              seo.authorsMeta[0] || { name: meta.displayAuthor },
              seo.primaryAuthorHub
            );

      const encodingSchemas =
        seo.availableFormats.length > 0
          ? seo.availableFormats.map((encodingFormat) => ({
              '@type': 'MediaObject',
              encodingFormat,
            }))
          : undefined;

      bookJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Book',
        name: meta.title,
        description: seo.description,
        abstract: seo.ogDescription,
        identifier: `gutenberg:${bookId}`,
        bookFormat: 'https://schema.org/EBook',
        author: authorSchema,
        ...(seo.translatorsMeta.length > 0
          ? {
              translator:
                seo.translatorsMeta.length > 1
                  ? seo.translatorsMeta.map((p) => toSchemaPerson(p))
                  : toSchemaPerson(seo.translatorsMeta[0]),
            }
          : {}),
        ...(encodingSchemas ? { encoding: encodingSchemas } : {}),
        inLanguage: schemaLanguage,
        isAccessibleForFree: true,
        license: 'https://creativecommons.org/publicdomain/mark/1.0/',
        url: canonicalReaderUrl,
        sameAs: seo.gutenbergUrl,
        image: primarySchemaImage,
        thumbnailUrl: verifiedCoverUrl || fallbackSiteCardUrl,
        publisher: {
          '@type': 'Organization',
          '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
          name: SITE_CONFIG.NAME,
          url: SITE_CONFIG.SITE_URL,
        },
        isBasedOn: {
          '@type': 'CreativeWork',
          name: 'Project Gutenberg',
          url: seo.gutenbergUrl,
        },
        workExample: {
          '@type': 'Book',
          name: meta.title,
          author: authorSchema,
          bookFormat: 'https://schema.org/EBook',
          inLanguage: schemaLanguage,
          isAccessibleForFree: true,
          url: canonicalReaderUrl,
          ...(encodingSchemas ? { encoding: encodingSchemas } : {}),
          potentialAction: {
            '@type': 'ReadAction',
            target: {
              '@type': 'EntryPoint',
              urlTemplate: canonicalReaderUrl,
              actionPlatform: [
                'https://schema.org/DesktopWebPlatform',
                'https://schema.org/MobileWebPlatform',
              ],
            },
            expectsAcceptanceOf: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
              availability: 'https://schema.org/InStock',
            },
          },
        },
        genre: seo.genres,
        keywords: seo.genres.join(', '),
      };

      const breadcrumbItems: Array<Record<string, unknown>> = [
        {
          '@type': 'ListItem',
          position: 1,
          name: SITE_CONFIG.NAME,
          item: SITE_CONFIG.SITE_URL,
        },
      ];

      if (seo.primaryGenreHub) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: 2,
          name: seo.primaryGenreHub.label,
          item: `${SITE_CONFIG.SITE_URL}${ROUTES.GENRE(seo.primaryGenreHub.slug)}`,
        });
      }

      breadcrumbItems.push({
        '@type': 'ListItem',
        position: breadcrumbItems.length + 1,
        name: meta.title,
        item: canonicalReaderUrl,
      });

      breadcrumbJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems,
      };
    }
  }

  return (
    <>
      {bookJsonLd && (
        <script
          type="application/ld+json"
        >
          {serializeJsonLd(bookJsonLd)}
        </script>
      )}
      {breadcrumbJsonLd && (
        <script
          type="application/ld+json"
          id="reader-breadcrumb-jsonld"
        >
          {serializeJsonLd(breadcrumbJsonLd)}
        </script>
      )}
      {children}
    </>
  );
}
