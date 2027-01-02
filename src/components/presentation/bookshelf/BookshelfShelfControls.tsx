'use client';

import React, { useState, useMemo, useEffect } from 'react';
import type { CatalogBook } from '@/types/book.types';
import { useHydratedBookshelf } from '@/stores/useBookshelfStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useJurisdiction } from '@/stores/useJurisdictionStore';
import { partitionBooksByJurisdiction } from '@/lib/copyright-engine';
import {
  DOWNLOADED_SHELF_ID,
  FAVORITES_SHELF_ID,
  resolveBookshelfViewState,
} from '@/lib/book-sorting';
import { BookshelfHeaderBar } from './BookshelfHeaderBar';
import { BookshelfManageModals } from './BookshelfManageModals';

export interface BookshelfShelfControlsProps {
  books: CatalogBook[];
  totalBooksCount: number;
  favoritesCount: number;
  downloadedCount: number;
  onModalOpenChange?: (isOpen: boolean) => void;
}

/**
 * Lifted shelf switcher header (`General`, always-visible `Favorites`, conditional
 * `Downloaded`, custom shelves, `+ New Shelf`, edit/delete controls) and shelf CRUD modals,
 * mounted above `BookGrid` so shelf navigation persists identically across Shelf and Cards views.
 */
export const BookshelfShelfControls: React.FC<BookshelfShelfControlsProps> = ({
  books,
  totalBooksCount,
  favoritesCount,
  downloadedCount,
  onModalOpenChange,
}) => {
  const user = useAuthStore((s) => s.user);
  const { country } = useJurisdiction();
  const {
    cloudBookshelves,
    cloudBookshelfItems,
    activeBookshelfId,
    setActiveBookshelfId,
    createCloudBookshelf,
    updateCloudBookshelf,
    deleteCloudBookshelf,
  } = useHydratedBookshelf();

  const [isCreatingShelf, setIsCreatingShelf] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');
  const [newShelfIsPublic, setNewShelfIsPublic] = useState(true);
  const [editingShelfId, setEditingShelfId] = useState<string | null>(null);
  const [editingShelfName, setEditingShelfName] = useState('');
  const [editingShelfIsPublic, setEditingShelfIsPublic] = useState(true);
  const [deletingShelfId, setDeletingShelfId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasOpenModal = isCreatingShelf || Boolean(editingShelfId) || Boolean(deletingShelfId);

  useEffect(() => {
    onModalOpenChange?.(hasOpenModal);
  }, [hasOpenModal, onModalOpenChange]);

  const {
    activeShelf,
    isViewingDownloaded,
    isViewingFavorites,
  } = useMemo(
    () =>
      resolveBookshelfViewState({
        cloudBookshelves,
        activeBookshelfId,
        downloadedShelfId: DOWNLOADED_SHELF_ID,
        favoritesShelfId: FAVORITES_SHELF_ID,
      }),
    [cloudBookshelves, activeBookshelfId]
  );

  const { downloadableBooks, restrictedBooks } = useMemo(
    () => partitionBooksByJurisdiction(books, country),
    [books, country]
  );

  const handleCreateShelf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShelfName.trim() || isSubmitting) return;

    try {
      setIsSubmitting(true);
      const newShelf = await createCloudBookshelf(
        newShelfName.trim(),
        user?.id || '',
        newShelfIsPublic
      );
      if (newShelf) {
        setActiveBookshelfId(newShelf.id);
        setNewShelfName('');
        setNewShelfIsPublic(true);
        setIsCreatingShelf(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRenameShelf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShelfId || !editingShelfName.trim() || isSubmitting) return;

    try {
      setIsSubmitting(true);
      await updateCloudBookshelf(
        editingShelfId,
        editingShelfName.trim(),
        user?.id || '',
        editingShelfIsPublic
      );
      setEditingShelfId(null);
      setEditingShelfName('');
      setEditingShelfIsPublic(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteShelf = async () => {
    if (!deletingShelfId || isSubmitting) return;

    try {
      setIsSubmitting(true);
      await deleteCloudBookshelf(deletingShelfId, user?.id || '');
      setDeletingShelfId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full" data-testid="bookshelf-shelf-controls">
      <BookshelfHeaderBar
        user={user}
        cloudBookshelves={cloudBookshelves}
        cloudBookshelfItems={cloudBookshelfItems}
        activeBookshelfId={activeBookshelfId}
        favoritesShelfId={FAVORITES_SHELF_ID}
        favoritesCount={favoritesCount}
        isViewingFavorites={isViewingFavorites}
        downloadedShelfId={DOWNLOADED_SHELF_ID}
        downloadedCount={downloadedCount}
        totalBooksCount={totalBooksCount}
        booksCount={books.length}
        activeShelf={activeShelf}
        isViewingDownloaded={isViewingDownloaded}
        effectiveShelfBooksCount={books.length}
        hasOnlyRestrictedBooks={
          books.length > 0 && downloadableBooks.length === 0 && restrictedBooks.length > 0
        }
        country={country}
        onSelectShelf={setActiveBookshelfId}
        onOpenCreateShelf={() => setIsCreatingShelf(true)}
        onStartEditShelf={(shelf) => {
          setEditingShelfId(shelf.id);
          setEditingShelfName(shelf.name);
          setEditingShelfIsPublic(shelf.is_public ?? true);
        }}
        onStartDeleteShelf={setDeletingShelfId}
      />

      <BookshelfManageModals
        isCreatingShelf={isCreatingShelf}
        newShelfName={newShelfName}
        newShelfIsPublic={newShelfIsPublic}
        onNewShelfNameChange={setNewShelfName}
        onNewShelfIsPublicChange={setNewShelfIsPublic}
        onCloseCreateShelf={() => {
          setIsCreatingShelf(false);
          setNewShelfName('');
          setNewShelfIsPublic(true);
        }}
        onCreateShelf={handleCreateShelf}
        editingShelfId={editingShelfId}
        editingShelfName={editingShelfName}
        editingShelfIsPublic={editingShelfIsPublic}
        onEditingShelfNameChange={setEditingShelfName}
        onEditingShelfIsPublicChange={setEditingShelfIsPublic}
        onCloseRenameShelf={() => {
          setEditingShelfId(null);
          setEditingShelfName('');
          setEditingShelfIsPublic(true);
        }}
        onRenameShelf={handleRenameShelf}
        deletingShelfId={deletingShelfId}
        deletingShelfName={
          deletingShelfId
            ? cloudBookshelves.find((s) => s.id === deletingShelfId)?.name
            : undefined
        }
        onCloseDeleteShelf={() => setDeletingShelfId(null)}
        onDeleteShelf={handleDeleteShelf}
        isSubmitting={isSubmitting}
      />
    </div>
  );
};
