'use client';

/**
 * @module src/components/ui/ConfirmActionModal
 * @scope Shared warning/primary confirmation dialog (`ConfirmActionModal`) built atop `<Modal>` for collection removals, session revocations, offline deletes, and account confirmations.
 * @invariant Compose `<Modal>` with elevated `z-[10015]` stacking and default transparent backdrop (`bg-transparent backdrop-blur-none`, overridable via `backdropClassName`), support optional semantic `heading` banners, `tone?: 'destructive' | 'primary'` routing destructive confirmations through `Button` `variant="destructive"`, default `buttonSize="sm"`, and async `isLoading` lockstates (disabling Cancel and displaying spinner feedback on Confirm) while keeping buttons explicitly typed (`type="button"`) with explicit test IDs.
 * @rationale Centralizing warning/primary confirmation typography, elevated stacking above parent modals/drawers, async loading locks, and backdrop pass-through prevents duplicate confirmation modal markup across cards, drawers, and account dialogs.
 * @adr ADR-080, ADR-086
 */

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';

export interface ConfirmActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  heading?: string;
  description: React.ReactNode;
  confirmLabel: React.ReactNode;
  cancelLabel?: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | 'full';
  buttonSize?: 'sm' | 'chip' | 'md';
  tone?: 'destructive' | 'primary';
  backdropClassName?: string;
  isLoading?: boolean;
  modalTestId?: string;
  dialogTestId?: string;
  confirmTestId?: string;
  cancelTestId?: string;
}

/**
 * Reusable destructive/warning confirmation dialog built on `<Modal />`.
 * Standardizes the icon badge, heading, description, optional preview slot,
 * and Cancel / Confirm action bar across the application.
 */
export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  heading,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  icon,
  children,
  maxWidth = 'sm',
  buttonSize = 'sm',
  tone = 'destructive',
  backdropClassName = 'bg-transparent backdrop-blur-none',
  isLoading = false,
  modalTestId,
  dialogTestId,
  confirmTestId,
  cancelTestId,
}) => {
  const isPrimaryTone = tone === 'primary';
  const iconBadgeClass = isPrimaryTone
    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400'
    : 'bg-destructive/10 text-destructive';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth={maxWidth}
      zIndexClassName="z-[10015]"
      backdropClassName={backdropClassName}
      testId={modalTestId}
    >
      <div className="p-6 space-y-4" data-testid={dialogTestId}>
        <div className="flex items-start gap-3.5">
          <div className={`p-2.5 rounded-xl shrink-0 ${iconBadgeClass}`}>
            {icon ?? <AlertTriangle className="w-5 h-5" />}
          </div>
          <div className="space-y-1.5 min-w-0 flex-1">
            {heading && (
              <p className="font-semibold text-foreground text-sm sm:text-base">{heading}</p>
            )}
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{description}</p>
            {children}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
          <Button
            type="button"
            variant="outline"
            size={buttonSize}
            disabled={isLoading}
            data-testid={cancelTestId}
            onClick={onClose}
            className={buttonSize === 'sm' ? 'text-xs font-mono uppercase' : undefined}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={isPrimaryTone ? 'primary' : 'destructive'}
            size={buttonSize}
            isLoading={isLoading}
            data-testid={confirmTestId}
            onClick={onConfirm}
            className={buttonSize === 'sm' ? 'text-xs font-mono uppercase gap-1.5' : undefined}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
