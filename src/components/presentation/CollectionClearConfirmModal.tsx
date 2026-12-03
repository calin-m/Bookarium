'use client';

import React from 'react';
import { Trash2, AlertTriangle } from 'lucide-react';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';

export interface CollectionClearConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  heading: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

/**
 * Confirmation modal for clearing the user's personal Bookshelf, custom shelf,
 * Downloaded shelf, or Favorites collection.
 */
export const CollectionClearConfirmModal: React.FC<
  CollectionClearConfirmModalProps
> = ({
  isOpen,
  onClose,
  title,
  heading,
  description,
  confirmLabel,
  onConfirm,
}) => {
  return (
    <ConfirmActionModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title={title}
      heading={heading}
      description={description}
      icon={<AlertTriangle className="w-5 h-5" />}
      maxWidth="md"
      buttonSize="sm"
      dialogTestId="clear-confirmation-dialog"
      confirmLabel={
        <>
          <Trash2 className="w-3.5 h-3.5" />
          {confirmLabel}
        </>
      }
    />
  );
};
