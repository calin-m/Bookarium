'use client';

/**
 * @module src/components/ui/Modal
 * @scope Accessible portal modal shell (`Modal`, `ModalProps`) rendering backdrop blur, `role="dialog"`, header/surface style overrides (`headerClassName`, `surfaceClassName`), and `useDialogFocusTrap` keyboard isolation.
 * @invariant Return `null` cleanly during SSR (`typeof document === 'undefined'`), mount into `document.body` via `createPortal` with default `z-[10010]` (overridable via `zIndexClassName`), `aria-modal="true"`, accessible naming via `ariaLabelledBy` / `title` / `ariaLabel`, `data-no-swipe`, `text-inherit` heading cascading, `backdrop-blur-xs`, and `useDialogFocusTrap` (`inertBackground: true`) Escape/focus management whenever `isOpen` is active.
 * @rationale Isolating portal mounting, elevated z-index stacking above reader drawers/chrome, focus trapping, and swipe-blocking inside one shared dialog primitive prevents occluded modals, keyboard focus leaks, and tactile view-swipe collisions across reader and account modals.
 * @adr ADR-079, ADR-080, ADR-081
 */

import React, { useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motionTokens } from '@/components/motion/motion-config';
import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  zIndexClassName?: string;
  children: React.ReactNode;
  className?: string;
  surfaceClassName?: string;
  headerClassName?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | 'full';
  showCloseButton?: boolean;
  backdropClassName?: string;
  backdropTestId?: string;
  testId?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  ariaLabel,
  ariaLabelledBy,
  zIndexClassName = 'z-[10010]',
  children,
  className,
  surfaceClassName,
  headerClassName,
  maxWidth = '2xl',
  showCloseButton = true,
  backdropClassName,
  backdropTestId = 'modal-backdrop',
  testId,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen,
    containerRef: dialogRef,
    onClose,
    inertBackground: true,
  });

  const maxWidths = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '4xl': 'max-w-4xl',
    full: 'max-w-[95vw] h-[92vh]',
  };

  if (typeof document === 'undefined') {
    return null;
  }

  const resolvedAriaLabelledBy = ariaLabelledBy ?? (title ? titleId : undefined);
  const resolvedAriaLabel = !resolvedAriaLabelledBy ? ariaLabel : undefined;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          key="modal-dialog-container"
          ref={dialogRef}
          className={cn(
            'fixed inset-0 flex items-center justify-center p-4 sm:p-6 md:p-8',
            zIndexClassName
          )}
          role="dialog"
          aria-modal="true"
          aria-labelledby={resolvedAriaLabelledBy}
          aria-label={resolvedAriaLabel}
          data-testid={testId}
          data-no-swipe
        >
          {/* Fluid Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.fade }}
            className={cn('fixed inset-0 bg-black/60 backdrop-blur-xs', backdropClassName)}
            onClick={onClose}
            data-testid={backdropTestId}
          />

          {/* Fluid Modal Surface */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: motionTokens.duration.normal, ease: motionTokens.ease.smooth }}
            className={cn(
              'relative w-full max-h-[calc(100dvh-2rem)] sm:max-h-[90dvh] bg-card text-foreground rounded-2xl shadow-2xl border border-border z-10 flex flex-col overflow-hidden',
              maxWidths[maxWidth],
              surfaceClassName,
              className
            )}
          >
            {(title || showCloseButton) && (
              <div className={cn('shrink-0 flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-border', headerClassName)}>
                {title && (
                  <h2 id={titleId} className="text-base sm:text-lg font-semibold text-inherit">
                    {title}
                  </h2>
                )}
                {showCloseButton && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="ml-auto p-1.5 rounded-lg opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 sepia:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
                    aria-label="Close modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
