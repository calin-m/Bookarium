'use client';

import React from 'react';
import Link from 'next/link';
import { Compass, BookOpen } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { buttonVariants } from '@/components/ui/Button';

export interface PrivateProfileNoticeProps {
  username?: string;
}

export const PrivateProfileNotice: React.FC<PrivateProfileNoticeProps> = () => {
  return (
    <div
      role="region"
      aria-label="Scholar Sanctuary Not Found"
      className="max-w-xl mx-auto my-12 px-4 text-center"
    >
      <div className="bg-card border border-border rounded-3xl p-8 sm:p-12 shadow-booksaw space-y-6 relative overflow-hidden">
        {/* Subtle background decoration */}
        <AmbientSanctuaryGlow tone="warm" scale="compact" />

        {/* Neutral Literary Medallion */}
        <div className="relative z-10 mx-auto w-16 h-16 rounded-2xl bg-muted/60 border border-border text-muted-foreground flex items-center justify-center shadow-inner">
          <Compass className="w-8 h-8 text-primary/80" />
        </div>

        {/* Text Content */}
        <div className="relative z-10 space-y-2">
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-foreground">
            Scholar Sanctuary Not Found
          </h1>
          <p className="text-sm text-muted-foreground font-sans leading-relaxed max-w-md mx-auto">
            This scholar sanctuary does not exist or has not been made public by its owner.
          </p>
        </div>

        {/* Classical Epigraph */}
        <div className="relative z-10 border-t border-b border-border py-3.5 my-2">
          <p className="font-serif italic text-xs text-muted-foreground">
            &ldquo;In a library we are surrounded by many hundreds of dear friends, imprisoned by an enchanter in their paper and leathern boxes.&rdquo;
          </p>
          <span className="block text-[10px] font-mono uppercase tracking-widest text-muted-foreground/80 mt-1">
            — Ralph Waldo Emerson
          </span>
        </div>

        {/* Action CTAs */}
        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className={buttonVariants({
              variant: 'primary',
              size: 'md',
              isLink: true,
              className: 'w-full sm:w-auto font-mono text-xs uppercase gap-2',
            })}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Explore Public Domain Library</span>
          </Link>
          <Link
            href={ROUTES.COMPENDIUM}
            prefetch={false}
            className={buttonVariants({
              variant: 'outline',
              size: 'md',
              isLink: true,
              className: 'w-full sm:w-auto font-mono text-xs uppercase gap-2',
            })}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Browse Compendium</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
