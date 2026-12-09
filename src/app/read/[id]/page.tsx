import { notFound } from 'next/navigation';
import { BookReaderClient } from '@/components/reader/BookReaderClient';
import {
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

  const { bookData, isConfirmedMissing } = await resolveReaderRequestBook(bookId);

  if (isConfirmedMissing) {
    notFound();
  }

  return <BookReaderClient initialBook={bookData} />;
}
