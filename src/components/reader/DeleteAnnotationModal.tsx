'use client';

import React from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { QuoteDeletePreview } from './QuoteDeletePreview';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';

export interface DeleteAnnotationTarget {
  selectedText: string;
  note?: string | null;
}

export interface DeleteAnnotationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  annotation: DeleteAnnotationTarget | null;
  title?: string;
  headline?: string;
  description?: string;
  confirmLabel?: string;
  confirmTestId?: string;
  theme?: ReaderTheme;
  backdropClassName?: string;
}

/**
 * Reusable modal for confirming the deletion of a saved annotation or pinned bookmark,
 * rendering the passage preview, warning iconography, and destructive action controls.
 */
export const DeleteAnnotationModal: React.FC<DeleteAnnotationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  annotation,
  title = 'Delete Highlight?',
  headline = 'Are you sure you want to delete this highlight?',
  description = 'This removes this highlight and any attached note from your Notebook. This action cannot be undone.',
  confirmLabel = 'Delete Highlight',
  confirmTestId,
  theme,
  backdropClassName = 'bg-transparent backdrop-blur-none',
}) => {
  const activeTheme = theme ? getReaderTheme(theme) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="md"
      zIndexClassName="z-[10015]"
      backdropClassName={backdropClassName}
      surfaceClassName={activeTheme ? `${activeTheme.drawerBg} ${activeTheme.border}` : undefined}
      headerClassName={activeTheme ? activeTheme.border : undefined}
    >
      <div className="p-6 space-y-5" data-testid="delete-single-note-dialog">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-destructive/10 text-destructive shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-inherit text-sm sm:text-base">
              {headline}
            </p>
            <p className={`text-xs sm:text-sm leading-relaxed ${activeTheme ? activeTheme.textMuted : 'text-muted-foreground'}`}>
              {description}
            </p>
            {annotation && (
              <QuoteDeletePreview
                selectedText={annotation.selectedText}
                note={annotation.note}
                className={activeTheme ? `${activeTheme.pill} ${activeTheme.border}` : undefined}
                borderClassName={activeTheme ? activeTheme.border : undefined}
              />
            )}
          </div>
        </div>

        <div className={`flex items-center justify-end gap-3 pt-4 border-t ${activeTheme ? activeTheme.border : 'border-border'}`}>
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className={`text-xs font-mono uppercase ${activeTheme ? `${activeTheme.button} shadow-none` : ''}`}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            data-testid={confirmTestId}
            onClick={onConfirm}
            className="bg-destructive hover:bg-destructive/90 text-destructive-foreground border-transparent text-xs font-mono uppercase gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

