import { notFound } from 'next/navigation';
import { BookReaderClient } from '@/components/reader/BookReaderClient';
import {
  isConfirmedMissingBook,
  parseStrictReaderBookId,
  resolveReaderRequestBook,
} from './reader-layout-utils';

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

  const { isClientTransition, bookData } = await resolveReaderRequestBook(bookId);

  if (!isClientTransition && !bookData && isConfirmedMissingBook(bookId)) {
    notFound();
  }

  return <BookReaderClient initialBook={bookData} />;
}
