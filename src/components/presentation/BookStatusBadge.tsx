/**
 * @module src/components/presentation/BookStatusBadge
 * @scope Pure Server/Client-safe status badge primitive (`BookStatusBadge`) rendering `Protected (XX)`, `Not Downloaded`, and `Public Domain` pills or inline toplines with unified light, dark, and sepia contrast tokens.
 * @invariant Contain zero `'use client'`, store, or browser API imports so SSR and client cards share identical markup; enforce accessible `sepia:text-amber-300`/`sepia:text-amber-400` and `sepia:text-emerald-300` contrast tokens across themes.
 * @rationale Consolidating 8 hand-rolled `<Lock>`/`<AlertTriangle>`/`<WifiOff>` status pills and toplines prevents sepia contrast regressions and guarantees consistent copyright/offline status copy across cards, shelves, notebooks, and compendium dossiers.
 * @adr ADR-079, ADR-080, ADR-089, ADR-093
 */

import React from 'react';
import { AlertTriangle, CheckCircle2, Lock, Sparkles, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BookStatusBadgeProps {
  status: 'restricted' | 'offline' | 'public-domain';
  variant?: 'pill' | 'topline';
  country?: string;
  label?: string;
  title?: string;
  ariaLabel?: string;
  iconStyle?: 'lock' | 'alert' | 'none';
  tone?: 'default' | 'dark-surface';
  size?: 'xs' | 'sm' | 'md';
  iconClassName?: string;
  testId?: string;
  className?: string;
}

function resolveDefaultLabel(
  status: BookStatusBadgeProps['status'],
  country?: string
): string {
  if (status === 'restricted') {
    return country ? `Protected (${country})` : 'Protected';
  }
  if (status === 'offline') {
    return 'Not Downloaded';
  }
  return country ? `Public Domain (${country})` : 'Public Domain';
}

function renderStatusIcon(
  status: BookStatusBadgeProps['status'],
  variant: 'pill' | 'topline',
  iconStyle: 'lock' | 'alert' | 'none',
  sizeClass: string,
  iconClassName?: string
): React.ReactNode {
  if (iconStyle === 'none') return null;
  const cls = cn(sizeClass, 'shrink-0', iconClassName);
  if (status === 'restricted') {
    return iconStyle === 'alert' ? (
      <AlertTriangle className={cls} aria-hidden="true" />
    ) : (
      <Lock className={cls} aria-hidden="true" />
    );
  }
  if (status === 'offline') {
    return <WifiOff className={cls} aria-hidden="true" />;
  }
  return variant === 'pill' ? (
    <CheckCircle2 className={cls} aria-hidden="true" />
  ) : (
    <Sparkles className={cls} aria-hidden="true" />
  );
}

/**
 * Shared copyright and offline-availability status badge supporting rounded `pill`
 * and inline uppercase `topline` variants across light, dark, and sepia themes.
 */
export const BookStatusBadge: React.FC<BookStatusBadgeProps> = ({
  status,
  variant = 'pill',
  country,
  label,
  title,
  ariaLabel,
  iconStyle,
  tone = 'default',
  size = 'sm',
  iconClassName,
  testId,
  className,
}) => {
  const resolvedLabel = label ?? resolveDefaultLabel(status, country);
  const resolvedIconStyle =
    iconStyle ?? (variant === 'topline' && status === 'restricted' ? 'alert' : 'lock');

  const iconSizeClass =
    size === 'xs' ? 'w-2 h-2' : size === 'md' ? 'w-3 h-3' : 'w-2.5 h-2.5';

  const variantClasses =
    variant === 'pill'
      ? cn(
          'inline-flex items-center rounded-full font-mono border whitespace-nowrap',
          size === 'xs'
            ? 'gap-0.5 px-1.5 py-0.5 text-[9px] font-semibold'
            : size === 'md'
              ? 'gap-1 px-2 py-0.5 text-[11px]'
              : 'gap-1 px-2 py-0.5 text-[10px] font-semibold',
          status === 'public-domain'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400 sepia:text-amber-300'
        )
      : cn(
          'inline-flex items-center gap-1 font-mono uppercase tracking-wider',
          status === 'public-domain'
            ? tone === 'dark-surface'
              ? 'text-primary-400'
              : 'text-primary'
            : tone === 'dark-surface'
              ? 'text-amber-400'
              : 'text-amber-600 dark:text-amber-400 sepia:text-amber-400 font-semibold'
        );

  return (
    <span
      data-testid={testId}
      title={title}
      aria-label={ariaLabel}
      className={cn(variantClasses, className)}
    >
      {resolvedIconStyle === 'none' ? (
        resolvedLabel
      ) : (
        <>
          {renderStatusIcon(status, variant, resolvedIconStyle, iconSizeClass, iconClassName)}
          <span>{resolvedLabel}</span>
        </>
      )}
    </span>
  );
};
