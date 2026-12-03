'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmActionModal } from './ConfirmActionModal';

export interface RemoveOfflineBookModalProps {
  isOpen: boolean;
  bookTitle?: string;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  isLoading?: boolean;
}

export const RemoveOfflineBookModal: React.FC<RemoveOfflineBookModalProps> = ({
  isOpen,
  bookTitle,
  onClose,
  onConfirm,
  isLoading = false,
}) => {
  return (
    <ConfirmActionModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Remove Downloaded Copy"
      heading={`Remove ${bookTitle ? `“${bookTitle}”` : 'this volume'} from offline storage?`}
      description="This will remove the downloaded text from this device to free up storage space. Your bookshelf curation, favorites, bookmarks, and notes will remain untouched. You can re-download this volume at any time."
      icon={<Trash2 className="w-5 h-5" />}
      confirmLabel="Remove Download"
      maxWidth="sm"
      buttonSize="chip"
      isLoading={isLoading}
      modalTestId="remove-offline-book-modal"
      dialogTestId="remove-offline-book-dialog"
    />
  );
};

