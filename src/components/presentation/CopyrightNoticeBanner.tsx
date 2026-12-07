'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CopyrightNoticeBannerProps {
  country: string;
  ruleDescription?: string;
  reason?: string;
  publicDomainYear?: number;
  title?: string;
  subtext?: string;
  compact?: boolean;
  variant?: 'default' | 'compact' | 'dense';
  descriptionClassName?: string;
  testId?: string;
  className?: string;
}

export const CopyrightNoticeBanner: React.FC<CopyrightNoticeBannerProps> = ({
  country,
  ruleDescription,
  reason,
  publicDomainYear,
  title,
  subtext,
  compact = false,
  variant,
  descriptionClassName,
  testId = 'copyright-notice-banner',
  className = '',
}) => {
  const resolvedVariant = variant ?? (compact ? 'compact' : 'default');
  const isDense = resolvedVariant === 'dense';
  const isCompact = resolvedVariant === 'compact';

  const displayTitle =
    title ||
    (isCompact || isDense
      ? `Restricted in ${country}`
      : 'Downloads Withheld Under Local Copyright Law');
  const descriptionText =
    reason ||
    (ruleDescription
      ? `This edition is protected by copyright in ${country} under ${ruleDescription}.`
      : `Protected under local copyright law in ${country}.`);
  const pdYearText = publicDomainYear
    ? isCompact || isDense
      ? ` Scheduled to enter the public domain on January 1, ${publicDomainYear}.`
      : ` This volume is scheduled to enter the public domain in your jurisdiction on January 1, ${publicDomainYear}.`
    : '';

  return (
    <div
      data-testid={testId}
      className={cn(
        'bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 sepia:text-amber-200',
        isDense
          ? 'rounded-lg p-2 text-[10px] space-y-0.5'
          : isCompact
          ? 'rounded-xl p-3 text-xs space-y-1'
          : 'rounded-xl p-4 space-y-2.5',
        className
      )}
    >
      <div
        className={cn(
          'flex items-center font-semibold text-amber-800 dark:text-amber-300 sepia:text-amber-300',
          isDense ? 'gap-1' : isCompact ? 'gap-2 text-xs' : 'gap-2 font-serif text-sm'
        )}
      >
        <AlertTriangle
          className={cn(
            isDense
              ? 'w-2.5 h-2.5 shrink-0'
              : isCompact
              ? 'w-3.5 h-3.5 text-amber-600 dark:text-amber-400 sepia:text-amber-400 shrink-0'
              : 'w-4 h-4 text-amber-600 dark:text-amber-400 sepia:text-amber-400 shrink-0'
          )}
        />
        <span>{displayTitle}</span>
      </div>

      <p
        className={cn(
          isDense || isCompact
            ? 'leading-relaxed text-muted-foreground font-sans'
            : 'text-xs font-sans leading-relaxed',
          isCompact && 'text-[11px]',
          descriptionClassName
        )}
      >
        {descriptionText}
        {pdYearText}
      </p>

      {subtext && resolvedVariant === 'default' && (
        <p className="text-[11px] font-mono text-muted-foreground">
          {subtext}
        </p>
      )}
    </div>
  );
};

