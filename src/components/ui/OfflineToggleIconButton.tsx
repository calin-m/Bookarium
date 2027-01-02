'use client';

import React from 'react';
import { HardDriveDownload, Loader2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type OfflineToggleIconButtonVariant = 'mobile-sheet' | 'spine' | 'bookmark-card';

interface VariantConfig {
  baseClass: string;
  restrictedClass: string;
  unavailableClass: string;
  defaultIdleClass: string;
  iconSizeClass: string;
  hoverTrashDisplayClass: string;
}

const OFFLINE_TOGGLE_VARIANTS: Record<OfflineToggleIconButtonVariant, VariantConfig> = {
  'mobile-sheet': {
    baseClass:
      'p-2.5 rounded-xl border transition-colors shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
    restrictedClass:
      'p-2.5 rounded-xl border border-border text-muted-foreground/50 opacity-50 cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
    unavailableClass: 'border-border text-muted-foreground/50 opacity-50 cursor-not-allowed',
    defaultIdleClass:
      'border-border text-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 sepia:hover:text-emerald-400 cursor-pointer',
    iconSizeClass: 'w-4 h-4',
    hoverTrashDisplayClass: 'group-hover/offline-btn:inline',
  },
  spine: {
    baseClass:
      'min-w-6 min-h-6 p-1.5 rounded-lg border transition-colors flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
    restrictedClass:
      'min-w-6 min-h-6 p-1.5 rounded-lg border border-border text-muted-foreground/50 opacity-50 cursor-not-allowed flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
    unavailableClass: 'border-border text-muted-foreground/50 opacity-50 cursor-not-allowed',
    defaultIdleClass:
      'border-border text-muted-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 sepia:hover:text-emerald-400 cursor-pointer',
    iconSizeClass: 'w-3 h-3',
    hoverTrashDisplayClass: 'group-hover/offline-btn:block',
  },
  'bookmark-card': {
    baseClass:
      'relative h-7 w-7 sm:h-8 sm:w-8 after:content-[\'\'] after:absolute after:-inset-1.5 sm:after:inset-0 flex items-center justify-center rounded border transition-colors shrink-0 active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
    restrictedClass:
      'relative h-7 w-7 sm:h-8 sm:w-8 after:content-[\'\'] after:absolute after:-inset-1.5 sm:after:inset-0 flex items-center justify-center rounded border border-border bg-background text-muted-foreground/50 opacity-50 cursor-not-allowed shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
    unavailableClass:
      'border-border bg-background text-muted-foreground/50 opacity-50 cursor-not-allowed',
    defaultIdleClass:
      'border-border bg-background text-muted-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 sepia:hover:text-emerald-400 cursor-pointer',
    iconSizeClass: 'w-3.5 h-3.5',
    hoverTrashDisplayClass: 'group-hover/offline-btn:inline',
  },
};

export interface OfflineToggleIconButtonProps {
  variant: OfflineToggleIconButtonVariant;
  isOffline: boolean;
  isDownloading: boolean;
  isUnavailableOffline: boolean;
  isRestricted?: boolean;
  hideWhenRestricted?: boolean;
  ariaLabel: string;
  title?: string;
  restrictedAriaLabel?: string;
  restrictedTitle?: string;
  dataTestId?: string;
  className?: string;
  stopPropagation?: boolean;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

/**
 * Shared 4-state (Restricted, Downloading, Offline-Hover-Trash, Available) offline toggle
 * icon button preserving per-surface sizing, test IDs, tooltip hooks, and ARIA contracts.
 */
export const OfflineToggleIconButton: React.FC<OfflineToggleIconButtonProps> = ({
  variant,
  isOffline,
  isDownloading,
  isUnavailableOffline,
  isRestricted = false,
  hideWhenRestricted = false,
  ariaLabel,
  title,
  restrictedAriaLabel,
  restrictedTitle,
  dataTestId,
  className,
  stopPropagation = false,
  onClick,
  onMouseEnter,
  onMouseLeave,
}) => {
  const styles = OFFLINE_TOGGLE_VARIANTS[variant];

  if (isRestricted) {
    if (hideWhenRestricted) {
      return null;
    }
    return (
      <button
        type="button"
        disabled
        className={cn(styles.restrictedClass, className)}
        title={restrictedTitle}
        aria-label={restrictedAriaLabel}
        data-testid={dataTestId}
      >
        <HardDriveDownload className={styles.iconSizeClass} />
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={isDownloading || isUnavailableOffline}
      onClick={(e) => {
        if (stopPropagation) {
          e.stopPropagation();
        }
        onClick?.();
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      data-testid={dataTestId}
      aria-label={ariaLabel}
      title={title}
      className={cn(
        styles.baseClass,
        isDownloading
          ? 'border-primary/40 bg-primary/10 text-primary cursor-wait'
          : isUnavailableOffline
            ? styles.unavailableClass
            : isOffline
              ? 'group/offline-btn border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400 hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive cursor-pointer'
              : styles.defaultIdleClass,
        className
      )}
    >
      {isDownloading ? (
        <Loader2 className={cn(styles.iconSizeClass, 'animate-spin motion-reduce:animate-none')} />
      ) : isOffline ? (
        <>
          <HardDriveDownload
            className={cn(styles.iconSizeClass, 'group-hover/offline-btn:hidden')}
          />
          <Trash2 className={cn(styles.iconSizeClass, 'hidden', styles.hoverTrashDisplayClass)} />
        </>
      ) : (
        <HardDriveDownload className={styles.iconSizeClass} />
      )}
    </button>
  );
};
