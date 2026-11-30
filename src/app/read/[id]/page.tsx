import { notFound } from 'next/navigation';
import { BookReaderClient } from '@/components/reader/BookReaderClient';
import {
  fetchBookData,
  isClientSideNavigation,
  isConfirmedMissingBook,
  serverMetadataCache,
} from './reader-layout-utils';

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

  const isClientTransition = await isClientSideNavigation();
  const bookData =
    !isClientTransition || serverMetadataCache.has(bookId)
      ? await fetchBookData(bookId)
      : null;

  if (!isClientTransition && !bookData && isConfirmedMissingBook(bookId)) {
    notFound();
  }

  return <BookReaderClient initialBook={bookData} />;
}
