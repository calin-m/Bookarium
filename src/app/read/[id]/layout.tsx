/**
 * @module src/app/read/[id]/layout
 * @scope Server layout generating canonical `/read/[id]` SEO metadata, OpenGraph/Twitter reading cards, Schema.org `Book` + `BreadcrumbList` JSON-LD, and copyright/missing-ID `noindex` directives.
 * @invariant Skip DB and R2 cover probes on client-side App Router transitions (`isClientSideNavigation`), gate `checkBookCoverAvailable` strictly on `Boolean(!isClientTransition && bookData)` so missing-ID `notFound()` paths never trigger R2 `HEAD` egress, validate `?s=` share tokens via `decodeReadingCardShareToken`, emit `noindex` on US-copyrighted, invalid, or confirmed-missing volumes, and bind `/og/books/<id>.png` as primary social fallback with verified `/covers/<id>.jpg` artwork.
 * @rationale Sharing `React.cache(fetchBookData)` with `page.tsx` and gating R2 `HEAD` checks on confirmed books delivers rich social/SERP cards with zero duplicate DB queries or scanner-driven R2 probe bursts.
 * @adr ADR-016, ADR-036, ADR-080, ADR-082, ADR-086
 */

import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { formatReaderDocumentTitle, resolveBookMetadata } from '@/lib/book-metadata';
import { serializeJsonLd } from '@/lib/csp';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { decodeReadingCardShareToken } from '@/lib/reading-card-export';
import {
  serverMetadataCache,
  isClientSideNavigation,
  isConfirmedMissingBook,
  fetchBookData,
  checkBookCoverAvailable,
  buildReaderSeoMetadataPayload,
  type ReaderSeoPerson,
} from './reader-layout-utils';

interface ReaderLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

function toSchemaPerson(person: ReaderSeoPerson) {
  return {
    '@type': 'Person',
    name: person.name,
    ...(person.birthDate ? { birthDate: person.birthDate } : {}),
    ...(person.deathDate ? { deathDate: person.deathDate } : {}),
  };
}

const MAX_READER_BOOK_ID = 10_000_000;

function parseStrictReaderBookId(rawId: string): number | null {
  const trimmed = rawId.trim();
  if (!/^\d{1,8}$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_READER_BOOK_ID) {
    return null;
  }
  return parsed;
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
  const isClientTransition = await isClientSideNavigation();
  const bookData = (!isClientTransition || serverMetadataCache.has(bookId))
    ? await fetchBookData(bookId)
    : null;

  const meta = resolveBookMetadata({
    id: bookId,
    booksData: bookData ? { count: 1, next: null, previous: null, results: [bookData] } : null,
  });

  const readerTitle = formatReaderDocumentTitle(meta.title, meta.displayAuthor);
  const seo = buildReaderSeoMetadataPayload(meta, bookId, bookData?.formats, bookData);
  const hasVerifiedCover = !isClientTransition && bookData
    ? await checkBookCoverAvailable(bookId)
    : false;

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

  const cardImageUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.OG_BOOK_CARD(bookId, validShareToken)}`;
  const coverImageUrl = hasVerifiedCover
    ? `${SITE_CONFIG.SITE_URL}${ROUTES.COVER_ASSET(bookId)}`
    : null;

  const shouldNoIndex =
    !isClientTransition &&
    ((bookData && seo.isUsRestricted) || (!bookData && isConfirmedMissingBook(bookId)));

  const ogImages = [
    {
      url: cardImageUrl,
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
  ];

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
      locale: 'en_US',
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.READ(bookId)}`,
      siteName: SITE_CONFIG.NAME,
      title: readerTitle,
      description: seo.ogDescription,
      ...(seo.authorNames.length > 0 ? { authors: seo.authorNames } : {}),
      tags: seo.genres,
      images: ogImages,
    },
    twitter: {
      card: 'summary_large_image',
      title: readerTitle,
      description: seo.ogDescription,
      images: [cardImageUrl],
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
    const isClientTransition = await isClientSideNavigation();
    const bookData = (!isClientTransition || serverMetadataCache.has(bookId))
      ? await fetchBookData(bookId)
      : null;

    const meta = resolveBookMetadata({
      id: bookId,
      booksData: bookData ? { count: 1, next: null, previous: null, results: [bookData] } : null,
    });

    const seo = buildReaderSeoMetadataPayload(meta, bookId, bookData?.formats, bookData);
    const hasVerifiedCover = !isClientTransition && bookData
    ? await checkBookCoverAvailable(bookId)
    : false;
    const verifiedCoverUrl = hasVerifiedCover
      ? `${SITE_CONFIG.SITE_URL}${ROUTES.COVER_ASSET(bookId)}`
      : null;
    const fallbackCardUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.OG_BOOK_CARD(bookId)}`;
    const primarySchemaImage = verifiedCoverUrl
      ? {
          '@type': 'ImageObject',
          url: verifiedCoverUrl,
          width: 800,
          height: 1200,
        }
      : {
          '@type': 'ImageObject',
          url: fallbackCardUrl,
          width: CARD_DIMENSIONS.width,
          height: CARD_DIMENSIONS.height,
        };
    const canonicalReaderUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(bookId)}`;

    const authorSchema =
      seo.authorsMeta.length > 1
        ? seo.authorsMeta.map(toSchemaPerson)
        : toSchemaPerson(seo.authorsMeta[0] || { name: meta.displayAuthor });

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
                ? seo.translatorsMeta.map(toSchemaPerson)
                : toSchemaPerson(seo.translatorsMeta[0]),
          }
        : {}),
      ...(encodingSchemas ? { encoding: encodingSchemas } : {}),
      inLanguage: meta.languages || ['en'],
      isAccessibleForFree: true,
      license: 'https://creativecommons.org/publicdomain/mark/1.0/',
      url: canonicalReaderUrl,
      sameAs: seo.gutenbergUrl,
      image: primarySchemaImage,
      thumbnailUrl: verifiedCoverUrl || fallbackCardUrl,
      publisher: {
        '@type': 'Organization',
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
        bookFormat: 'https://schema.org/EBook',
        inLanguage: meta.languages || ['en'],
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

    breadcrumbJsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: SITE_CONFIG.NAME,
          item: SITE_CONFIG.SITE_URL,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: meta.title,
          item: canonicalReaderUrl,
        },
      ],
    };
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
