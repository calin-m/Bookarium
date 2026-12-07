'use client';

import React from 'react';
import { WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface OfflineUnavailableNoticeProps {
  variant?: 'compact' | 'dense' | 'badge';
  label?: string;
  message?: string;
  title?: string;
  ariaLabel?: string;
  descriptionClassName?: string;
  iconClassName?: string;
  testId?: string;
  className?: string;
}

/**
 * Shared `Unavailable Offline` / `Not Downloaded` banner and pill component matching
 * `CopyrightNoticeBanner` across bookshelf hover cards, mobile sheets, reading ledgers, and symposium pacts.
 */
export const OfflineUnavailableNotice: React.FC<OfflineUnavailableNoticeProps> = ({
  variant = 'compact',
  label,
  message,
  title,
  ariaLabel,
  descriptionClassName,
  iconClassName,
  testId,
  className = '',
}) => {
  if (variant === 'badge') {
    return (
      <span
        data-testid={testId}
        title={title}
        aria-label={ariaLabel}
        className={cn(
          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 sepia:text-amber-300 border border-amber-500/30 whitespace-nowrap',
          className
        )}
      >
        <WifiOff className={cn('w-2.5 h-2.5 shrink-0', iconClassName)} aria-hidden="true" />
        <span>{label || 'Not Downloaded'}</span>
      </span>
    );
  }

  const isDense = variant === 'dense';
  return (
    <div
      data-testid={testId}
      className={cn(
        'bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 sepia:text-amber-200',
        isDense ? 'p-2 rounded-lg text-[10px] space-y-0.5' : 'p-3 rounded-xl text-xs space-y-1',
        className
      )}
    >
      <div
        className={cn(
          'flex items-center text-amber-800 dark:text-amber-300 sepia:text-amber-300',
          isDense
            ? 'gap-1 font-semibold'
            : 'gap-1.5 font-mono font-bold uppercase tracking-wider text-[10px]'
        )}
      >
        <WifiOff
          className={cn(isDense ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5', 'shrink-0', iconClassName)}
          aria-hidden="true"
        />
        <span>{label || 'Unavailable Offline'}</span>
      </div>
      <p
        className={cn(
          'text-muted-foreground font-sans',
          isDense ? 'line-clamp-2' : 'text-[11px] leading-relaxed',
          descriptionClassName
        )}
      >
        {message ||
          (isDense
            ? 'Connect to the internet to read or download this volume.'
            : 'This volume has not been saved to your device. Reconnect to the internet to read or download it.')}
      </p>
    </div>
  );
};
