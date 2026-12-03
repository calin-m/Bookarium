'use client';

/**
 * @module src/hooks/useOfflineToggleConfirm
 * @scope Dependency-injected offline download trigger and `RemoveOfflineBookModal` confirmation state controller (`bookToRemoveOffline`, `isRemoveOfflineModalOpen`, `requestRemoveOfflineBook`, `handleToggleOfflineBook`, `closeRemoveOfflineModal`, `confirmRemoveOfflineBook`) shared across card, drawer, rack, bookmark, and Home surfaces.
 * @invariant Gate every offline book deletion behind explicit user confirmation state before calling injected `removeBook(bookId)`, trigger individual volume downloads via `downloadBook(book)`, and keep zero direct IndexedDB singleton hooks inside reusable UI cards.
 * @rationale Centralizing offline removal confirmation prevents duplicate modal state machines across 7 presentation surfaces without violating Project Gutenberg individual-only download policy.
 * @adr ADR-069, ADR-086
 */

import { useCallback, useState } from 'react';
import type { CatalogBook } from '@/types/book.types';

export interface OfflineToggleConfirmBook {
  id: number;
  title: string;
}

export interface UseOfflineToggleConfirmOptions<
  TBook extends OfflineToggleConfirmBook = CatalogBook,
> {
  removeBook: (bookId: number) => Promise<void> | void;
  isBookOffline?: (bookId: number) => boolean;
  downloadBook?: (book: TBook) => Promise<unknown> | void;
}

/**
 * Dependency-injected offline toggle & confirmation state controller shared by card,
 * drawer, rack, bookmark, and Home modal call sites without duplicating IndexedDB hooks.
 */
export function useOfflineToggleConfirm<
  TBook extends OfflineToggleConfirmBook = CatalogBook,
>({
  removeBook,
  isBookOffline,
  downloadBook,
}: UseOfflineToggleConfirmOptions<TBook>) {
  const [bookToRemoveOffline, setBookToRemoveOffline] = useState<TBook | null>(null);

  const requestRemoveOfflineBook = useCallback((book: TBook) => {
    setBookToRemoveOffline(book);
  }, []);

  const handleToggleOfflineBook = useCallback(
    async (book: TBook) => {
      if (isBookOffline?.(book.id)) {
        setBookToRemoveOffline(book);
      } else {
        await downloadBook?.(book);
      }
    },
    [isBookOffline, downloadBook]
  );

  const closeRemoveOfflineModal = useCallback(() => {
    setBookToRemoveOffline(null);
  }, []);

  const confirmRemoveOfflineBook = useCallback(async () => {
    if (!bookToRemoveOffline) return;
    await removeBook(bookToRemoveOffline.id);
    setBookToRemoveOffline(null);
  }, [bookToRemoveOffline, removeBook]);

  return {
    bookToRemoveOffline,
    isRemoveOfflineModalOpen: Boolean(bookToRemoveOffline),
    requestRemoveOfflineBook,
    handleToggleOfflineBook,
    closeRemoveOfflineModal,
    confirmRemoveOfflineBook,
  };
}
