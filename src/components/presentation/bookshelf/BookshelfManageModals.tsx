'use client';

import React from 'react';
import { BookOpen, Edit2, Trash2, X, Globe, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export interface BookshelfManageModalsProps {
  isCreatingShelf: boolean;
  newShelfName: string;
  newShelfIsPublic?: boolean;
  onNewShelfNameChange: (name: string) => void;
  onNewShelfIsPublicChange?: (isPublic: boolean) => void;
  onCloseCreateShelf: () => void;
  onCreateShelf: (e: React.FormEvent) => void;
  editingShelfId: string | null;
  editingShelfName: string;
  editingShelfIsPublic?: boolean;
  onEditingShelfNameChange: (name: string) => void;
  onEditingShelfIsPublicChange?: (isPublic: boolean) => void;
  onCloseRenameShelf: () => void;
  onRenameShelf: (e: React.FormEvent) => void;
  deletingShelfId: string | null;
  deletingShelfName?: string;
  onCloseDeleteShelf: () => void;
  onDeleteShelf: () => void;
  isClearingOfflineShelf?: boolean;
  onCloseClearOfflineShelf?: () => void;
  onConfirmClearOfflineShelf?: () => void;
  isSubmitting: boolean;
}

interface ShelfFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  title: string;
  icon: React.ReactNode;
  inputId: string;
  inputLabel: string;
  placeholder: string;
  value: string;
  onChange: (name: string) => void;
  isPublic: boolean;
  onIsPublicChange?: (isPublic: boolean) => void;
  submitLabel: string;
  isSubmitting: boolean;
}

const ShelfFormModal: React.FC<ShelfFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  title,
  icon,
  inputId,
  inputLabel,
  placeholder,
  value,
  onChange,
  isPublic,
  onIsPublicChange,
  submitLabel,
  isSubmitting,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    ariaLabel={title}
    maxWidth="sm"
    showCloseButton={false}
    backdropClassName="bg-transparent backdrop-blur-none"
    className="p-6 space-y-4 ring-1 ring-black/10 dark:ring-white/10 sepia:ring-white/10"
  >
    <div className="flex items-center justify-between border-b border-border pb-3">
      <div className="flex items-center gap-2 text-sm font-mono font-bold text-foreground">
        {icon}
        <span>{title}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="text-muted-foreground hover:text-foreground cursor-pointer"
        aria-label="Close"
      >
        <X className="w-4 h-4" />
      </button>
    </div>

    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={inputId} className="text-xs font-mono text-foreground font-bold">
          {inputLabel}
        </label>
        <Input
          id={inputId}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onClear={() => onChange('')}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && value) {
              e.stopPropagation();
              e.preventDefault();
              onChange('');
            }
          }}
          placeholder={placeholder}
          className="text-base sm:text-xs font-mono"
          autoFocus
          required
        />
      </div>

      <div className="pt-2 border-t border-border">
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => onIsPublicChange?.(e.target.checked)}
            className="mt-0.5 rounded border-border text-primary focus:ring-primary/20"
          />
          <div className="space-y-0.5 min-w-0">
            <span className="text-xs font-mono font-bold text-foreground flex items-center gap-1.5">
              {isPublic ? (
                <>
                  <Globe className="w-3.5 h-3.5 text-success" />
                  <span>Public Shelf</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Private Shelf</span>
                </>
              )}
            </span>
            <p className="text-[11px] text-muted-foreground font-sans leading-tight">
              {isPublic
                ? 'Visible on your public scholar profile when custom shelves are enabled.'
                : 'Private to you only. Never visible to visitors on your public profile.'}
            </p>
          </div>
        </label>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          isLoading={isSubmitting}
          disabled={!value.trim()}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  </Modal>
);

export const BookshelfManageModals: React.FC<BookshelfManageModalsProps> = ({
  isCreatingShelf,
  newShelfName,
  newShelfIsPublic = true,
  onNewShelfNameChange,
  onNewShelfIsPublicChange,
  onCloseCreateShelf,
  onCreateShelf,
  editingShelfId,
  editingShelfName,
  editingShelfIsPublic = true,
  onEditingShelfNameChange,
  onEditingShelfIsPublicChange,
  onCloseRenameShelf,
  onRenameShelf,
  deletingShelfId,
  deletingShelfName,
  onCloseDeleteShelf,
  onDeleteShelf,
  isClearingOfflineShelf = false,
  onCloseClearOfflineShelf,
  onConfirmClearOfflineShelf,
  isSubmitting,
}) => {
  return (
    <>
      {/* Create Shelf Modal */}
      <ShelfFormModal
        isOpen={isCreatingShelf}
        onClose={onCloseCreateShelf}
        onSubmit={onCreateShelf}
        title="Create New Bookshelf"
        icon={<BookOpen className="w-4 h-4 text-primary" />}
        inputId="shelf-name-input"
        inputLabel="Shelf Name"
        placeholder="e.g. Philosophy & Logic"
        value={newShelfName}
        onChange={onNewShelfNameChange}
        isPublic={newShelfIsPublic}
        onIsPublicChange={onNewShelfIsPublicChange}
        submitLabel="Create Shelf"
        isSubmitting={isSubmitting}
      />

      {/* Rename Shelf Modal */}
      <ShelfFormModal
        isOpen={Boolean(editingShelfId)}
        onClose={onCloseRenameShelf}
        onSubmit={onRenameShelf}
        title="Rename Bookshelf"
        icon={<Edit2 className="w-4 h-4 text-primary" />}
        inputId="edit-shelf-name-input"
        inputLabel="New Shelf Name"
        placeholder="Shelf Name"
        value={editingShelfName}
        onChange={onEditingShelfNameChange}
        isPublic={editingShelfIsPublic}
        onIsPublicChange={onEditingShelfIsPublicChange}
        submitLabel="Save"
        isSubmitting={isSubmitting}
      />

      {/* Delete Shelf Modal */}
      <ConfirmActionModal
        isOpen={Boolean(deletingShelfId)}
        onClose={onCloseDeleteShelf}
        onConfirm={onDeleteShelf}
        title="Delete Bookshelf"
        description={
          deletingShelfName
            ? `Are you sure you want to delete “${deletingShelfName}”? Your books will remain safely preserved on your General bookshelf.`
            : 'Are you sure you want to delete this custom shelf? Your books will remain safely preserved on your General bookshelf.'
        }
        icon={<Trash2 className="w-5 h-5" />}
        confirmLabel="Delete Shelf"
        maxWidth="sm"
        buttonSize="sm"
        isLoading={isSubmitting}
      />

      {/* Clear Offline Shelf Modal */}
      <ConfirmActionModal
        isOpen={isClearingOfflineShelf}
        onClose={onCloseClearOfflineShelf || (() => {})}
        onConfirm={onConfirmClearOfflineShelf || (() => {})}
        title="Clear Offline Shelf"
        description="Are you sure you want to remove all offline downloads for this shelf? You can always download them again whenever you are online."
        icon={<Trash2 className="w-5 h-5" />}
        confirmLabel="Clear Offline Downloads"
        maxWidth="sm"
        buttonSize="sm"
        isLoading={isSubmitting}
        modalTestId="clear-offline-shelf-modal"
      />
    </>
  );
};
