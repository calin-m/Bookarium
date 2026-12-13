import { notFound } from 'next/navigation';
import { BookReaderClient } from '@/components/reader/BookReaderClient';
import { isBookPublicDomainInJurisdiction } from '@/lib/copyright-engine';
import { resolvePrimaryGenreHubForBook, resolveVerifiedAuthorHub } from '@/lib/seo-hubs';
import {
  fetchRelatedBooksForReader,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import {
  parseStrictReaderBookId,
  resolveReaderLayoutContext,
  resolveReaderRequestBook,
  type ReaderCollectionLink,
} from './reader-layout-utils';
import type { RelationalTranslationOption } from '@/lib/catalog/supabase-provider';

export default async function BookReaderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const bookId = parseStrictReaderBookId(id);

  if (!bookId) {
    notFound();
  }

  const { isClientTransition, bookData, isConfirmedMissing } =
    await resolveReaderRequestBook(bookId);

  if (isConfirmedMissing) {
    notFound();
  }

  const matchedGenreHub = bookData
    ? resolvePrimaryGenreHubForBook(bookData.subjects, bookData.bookshelves)
    : null;
  const primaryGenreHub = matchedGenreHub
    ? { slug: matchedGenreHub.slug, label: matchedGenreHub.label }
    : null;

  let relatedBooks: Array<{ id: number; title: string; author: string }> = [];
  let primaryAuthorHub: { slug: string; name: string } | null = bookData
    ? resolveVerifiedAuthorHub(bookData.authors)
    : null;
  let collectionLinks: ReaderCollectionLink[] = [];
  let ssrTranslations: Array<{
    bookId: number;
    title: string;
    languageCode: string;
    isOriginal: boolean;
  }> = [];

  if (!isClientTransition && bookData && bookData.content_format !== 'none') {
    const requestCountry = await resolveSsrRequestCountry();
    if (isBookPublicDomainInJurisdiction(bookData, requestCountry).isAllowed) {
      const [fetchedRelated, layoutContext] = await Promise.all([
        fetchRelatedBooksForReader(bookId, matchedGenreHub?.slug ?? null, requestCountry),
        resolveReaderLayoutContext(bookId),
      ]);
      relatedBooks = fetchedRelated;
      if (layoutContext.seo.primaryAuthorHub) {
        primaryAuthorHub = {
          slug: layoutContext.seo.primaryAuthorHub.slug,
          name: layoutContext.seo.primaryAuthorHub.name,
        };
      }
      collectionLinks = layoutContext.collectionLinks;
      ssrTranslations = (layoutContext.translations as RelationalTranslationOption[])
        .filter((ed) => ed.bookId !== bookId)
        .map((ed) => ({
          bookId: ed.bookId,
          title: ed.title,
          languageCode: ed.languageCode,
          isOriginal: ed.isOriginal,
        }));
    }
  }

  return (
    <BookReaderClient
      initialBook={bookData}
      primaryGenreHub={primaryGenreHub}
      primaryAuthorHub={primaryAuthorHub}
      collectionLinks={collectionLinks}
      ssrTranslations={ssrTranslations}
      relatedBooks={relatedBooks}
    />
  );
}
