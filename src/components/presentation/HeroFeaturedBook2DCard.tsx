'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, Quote, RotateCw, BookOpen } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { FeaturedHeroBook } from '@/config/featured-books';
import { ROUTES } from '@/config/routes';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Button } from '@/components/ui/Button';
import { CopyBookLinkButton } from '@/components/ui/CursorTooltip';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';
import { formatCleanQuote } from '@/lib/gutenberg/passages';

export interface HeroFeaturedBook2DCardProps {
  featuredBook: FeaturedHeroBook & { rawBook?: CatalogBook };
  onReadFeaturedBook?: (book: CatalogBook | FeaturedHeroBook) => void;
  coverQuote?: string;
  coverLineClampClass: string;
  quoteRevealClass: string;
  isTurningLeaf: boolean;
  canShuffle: boolean;
  onShuffle: (e?: React.MouseEvent) => void;
}

/**
 * Static 2D Featured Book card presentation for low-tier hardware or reduced-motion preferences.
 */
export const HeroFeaturedBook2DCard: React.FC<
  HeroFeaturedBook2DCardProps
> = ({
  featuredBook,
  onReadFeaturedBook,
  coverQuote,
  coverLineClampClass,
  quoteRevealClass,
  isTurningLeaf,
  canShuffle,
  onShuffle,
}) => {
  const { isOffline } = useNetworkStatus();
  return (
    <div
      data-testid="hero-featured-book-2d"
      className="w-full max-w-sm sm:max-w-md mx-auto p-5 sm:p-6 rounded-2xl bg-card border border-border shadow-md space-y-4 text-foreground transition-colors duration-theme"
    >
      <div className="flex items-center justify-between border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-primary">
            Featured Classic
          </span>
        </div>
        <span className="text-[10px] font-mono text-muted-foreground uppercase">
          {featuredBook.volumeNumber}
        </span>
      </div>

      <div className="space-y-1.5 rounded-md -mx-1 px-1 py-0.5">
        <h2 className="text-xl sm:text-2xl font-serif font-bold text-foreground tracking-tight line-clamp-2" title={featuredBook.title}>
          {!isOffline ? (
            <Link
              href={ROUTES.COMPENDIUM_BOOK(featuredBook.id)}
              prefetch={false}
              title={featuredBook.title}
              className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
            >
              {featuredBook.title}
            </Link>
          ) : (
            <span>{featuredBook.title}</span>
          )}
        </h2>
        <div className="text-xs sm:text-sm font-sans text-muted-foreground flex items-center min-w-0 gap-0.5">
          <p className="truncate min-w-0" title={featuredBook.author}>
            <CompendiumAuthorLinks
              authors={featuredBook.rawBook?.authors ?? [featuredBook.author]}
              isOffline={isOffline}
              suffix={featuredBook.year ? ` • ${featuredBook.year}` : undefined}
            />
          </p>
          <CopyBookLinkButton
            bookId={featuredBook.id}
            title={featuredBook.title}
            author={featuredBook.author}
            testId={`hero-2d-copy-meta-${featuredBook.id}`}
          />
        </div>
      </div>

      <div
        className={`p-3.5 rounded-xl bg-muted/50 border border-border space-y-1.5 ${quoteRevealClass}`}
      >
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground uppercase">
          <Quote className="w-3 h-3 text-primary/70 shrink-0" />
          <span>Opening Line</span>
        </div>
        <p
          className={`text-xs sm:text-[13px] font-serif italic text-foreground leading-relaxed ${coverLineClampClass}`}
        >
          &ldquo;
          {coverQuote || formatCleanQuote(featuredBook.openingLine)}
          &rdquo;
        </p>
      </div>

      <div className="pt-1 flex items-center justify-between gap-3">
        <Button
          data-testid="hero-book-read-btn"
          onClick={() =>
            onReadFeaturedBook?.(featuredBook.rawBook || featuredBook)
          }
          className="flex-1 flex items-center justify-center gap-2 h-10 text-xs font-mono tracking-wider uppercase font-bold"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Read Volume</span>
        </Button>
        <Button
          data-testid="hero-book-shuffle-btn"
          variant="outline"
          disabled={isTurningLeaf || !canShuffle}
          onClick={onShuffle}
          title="Next Passage"
          aria-label="Next passage"
          className="h-10 px-3 shrink-0"
        >
          <RotateCw
            className={`w-3.5 h-3.5 ${isTurningLeaf ? 'animate-spin motion-reduce:animate-none' : ''}`}
          />
        </Button>
      </div>
    </div>
  );
};
