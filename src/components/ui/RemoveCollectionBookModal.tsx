'use client';

import React from 'react';
import { Heart, Library } from 'lucide-react';
import { ConfirmActionModal } from './ConfirmActionModal';

export type CollectionRemovalType = 'favorite' | 'bookshelf';

export interface RemoveCollectionBookModalProps {
  isOpen: boolean;
  collectionType: CollectionRemovalType | null;
  bookTitle?: string;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

export const RemoveCollectionBookModal: React.FC<RemoveCollectionBookModalProps> = ({
  isOpen,
  collectionType,
  bookTitle,
  onClose,
  onConfirm,
}) => {
  const isFavoriteRemoval = collectionType === 'favorite';
  const titleLabel = bookTitle ? `“${bookTitle}”` : 'this volume';

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <ConfirmActionModal
        isOpen={isOpen && collectionType !== null}
        onClose={onClose}
        onConfirm={onConfirm}
        title={isFavoriteRemoval ? 'Remove from Favorites' : 'Remove from Bookshelf'}
        heading={
          isFavoriteRemoval
            ? `Remove ${titleLabel} from favorites?`
            : `Remove ${titleLabel} from your bookshelf?`
        }
        description={
          isFavoriteRemoval
            ? 'This will remove this volume from your Favorites collection. Your bookshelf curation, reading progress, bookmarks, and notes will remain untouched.'
            : 'This will remove this volume from your Bookshelf collection. Your favorites, reading progress, bookmarks, and notes will remain untouched.'
        }
        icon={isFavoriteRemoval ? <Heart className="w-5 h-5" /> : <Library className="w-5 h-5" />}
        confirmLabel={isFavoriteRemoval ? 'Remove Favorite' : 'Remove from Shelf'}
        maxWidth="sm"
        buttonSize="chip"
        modalTestId={isFavoriteRemoval ? 'remove-favorite-modal' : 'remove-bookshelf-modal'}
        dialogTestId={isFavoriteRemoval ? 'remove-favorite-dialog' : 'remove-bookshelf-dialog'}
        cancelTestId="cancel-remove-collection-btn"
        confirmTestId="confirm-remove-collection-btn"
      />
    </div>
  );
};
