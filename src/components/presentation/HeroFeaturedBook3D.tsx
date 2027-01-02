'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Sparkles, Quote, RotateCw, BookOpen, X } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { FeaturedHeroBook } from '@/config/featured-books';
import { ROUTES } from '@/config/routes';
import { Button } from '@/components/ui/Button';
import { useBookPassageShuffle } from '@/hooks/useBookPassageShuffle';
import { useFeaturedQuotes } from '@/hooks/queries/useBooks';
import { usePerformanceTier } from '@/hooks/usePerformanceTier';
import { useTouchDevice } from '@/hooks/useTouchDevice';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { resolveSpreadQuoteLayout } from '@/lib/gutenberg/passages';
import { HeroFeaturedBook2DCard } from './HeroFeaturedBook2DCard';
import { OpenBookLeftPageSpread } from './OpenBookLeftPageSpread';

export interface HeroFeaturedBook3DProps {
  featuredBook: FeaturedHeroBook & { rawBook?: CatalogBook };
  onReadFeaturedBook?: (book: CatalogBook | FeaturedHeroBook) => void;
  /**
   * `false` while the shared quote pool is still resolving: quote areas stay invisible (space reserved)
   * so static fallback text is never swapped for database text in place, then reveal once.
   */
  isQuoteDataReady?: boolean;
}

/**
 * Standing 3D Featured Book presentation with realistic 3D open-cover hinge,
 * leaf-flip animations, and dynamic multi-chapter quote shuffling.
 */
export const HeroFeaturedBook3D: React.FC<HeroFeaturedBook3DProps> = ({
  featuredBook,
  onReadFeaturedBook,
  isQuoteDataReady = true,
}) => {
  const [pinState, setPinState] = useState<'auto' | 'open' | 'closed'>('auto');
  const [isHovered, setIsHovered] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [kinematics, setKinematics] = useState<{ scale: number; tx: number }>({
    scale: 0.70,
    tx: 75,
  });

  // Dynamically compute fluid scale and centering translation across arbitrary tablet/desktop resolutions
  useEffect(() => {
    const updateKinematics = () => {
      if (typeof window === 'undefined') return;
      const width = window.innerWidth;
      if (width < 1024) return;
      // On wide desktop (2xl: 1536px+), HeroSearch switches to 2xl:justify-end with generous desktop margins
      if (width >= 1536) {
        setKinematics({ scale: 0.84, tx: 115 });
        return;
      }
      // Container max-w-7xl (80rem = 1280px) minus 64px padding = 1216px max content
      const contWidth = Math.min(width - 64, 1216);
      const fr = Math.max(0, (contWidth - 616) / 12);
      const colWidth = 5 * fr + 224;
      // Guarantee >= 20px clearance inside the right screen edge and > 40px clearance from left search text
      const targetScale = Math.min(0.84, Math.max(0.60, (colWidth / 2 + 12) / 320));
      // T shifts the spine rightward so the open 2-page spread remains centered around the closed card
      const targetTx = Math.round(160 * targetScale * 0.75);
      setKinematics({
        scale: Number(targetScale.toFixed(2)),
        tx: targetTx,
      });
    };

    updateKinematics();
    window.addEventListener('resize', updateKinematics, { passive: true });
    return () => window.removeEventListener('resize', updateKinematics);
  }, []);

  // The ink-appear transition is reserved for user-initiated page turns; initial paint stays static.
  const [hasShuffled, setHasShuffled] = useState(false);
  const isBookOpen = pinState === 'open' || (pinState === 'auto' && isHovered);

  const existingQuotes = featuredBook.quotes || featuredBook.rawBook?.quotes;
  const rawPoolQuotes = featuredBook.rawBook?.quotes ?? existingQuotes;
  const hasExistingQuotes = Array.isArray(rawPoolQuotes) && rawPoolQuotes.length >= 3;
  const hasInitialCoverQuote = Array.isArray(existingQuotes) && existingQuotes.length >= 1;
  const { data: featuredQuotesMap } = useFeaturedQuotes([featuredBook.id], {
    enabled: !hasExistingQuotes && (!hasInitialCoverQuote || isBookOpen || hasShuffled),
  });
  const supabaseBookQuotes = useMemo(() => {
    const dbQuotes = featuredQuotesMap?.[featuredBook.id];
    if (Array.isArray(dbQuotes) && dbQuotes.length > 0 && !hasExistingQuotes) {
      const isHeroClassicIncipit =
        existingQuotes?.[0]?.chapterLabel === 'Chapter I • The Opening Incipit';
      if (isHeroClassicIncipit) {
        return [existingQuotes[0], ...dbQuotes];
      }
      return dbQuotes;
    }
    return existingQuotes;
  }, [featuredQuotesMap, featuredBook.id, existingQuotes, hasExistingQuotes]);

  const {
    passages,
    currentPassage,
    prevPassage,
    activePassageIndex,
    prevPassageIndex,
    isTurningLeaf,
    setIsTurningLeaf,
    shuffleNextPassage: hookShuffleNextPassage,
  } = useBookPassageShuffle({
    id: featuredBook.id,
    title: featuredBook.title,
    authors: featuredBook.rawBook?.authors || [{ name: featuredBook.author }],
    subjects: featuredBook.rawBook?.subjects || [featuredBook.primarySubject],
    supabaseQuotes: supabaseBookQuotes,
    enabled: false,
  });

  const shuffleNextPassage = (e?: React.MouseEvent) => {
    setHasShuffled(true);
    hookShuffleNextPassage(e);
  };
  const inkWrapperClass = hasShuffled ? 'animate-ink-appear' : '';
  // Quote areas: on initial paint with isQuoteDataReady=true, render statically without delay.
  // If isQuoteDataReady is explicitly false (e.g. while a custom book is loading), hold invisible at opacity-0.
  const [initialReady] = useState(isQuoteDataReady);
  const quoteRevealClass = !isQuoteDataReady
    ? 'opacity-0'
    : hasShuffled
    ? ''
    : initialReady
    ? ''
    : 'animate-ink-appear';

  const currentLayout = resolveSpreadQuoteLayout(currentPassage, {
    title: featuredBook.title,
    hasCommentary: Boolean(currentPassage.commentary),
  });

  // Close open book when clicking or tapping anywhere outside the 3D book stage
  useEffect(() => {
    if (!isBookOpen) return;

    const handlePointerDownOutside = (e: MouseEvent | TouchEvent | PointerEvent) => {
      const target = e.target as Node | null;
      if (stageRef.current && target && !stageRef.current.contains(target)) {
        setPinState('closed');
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    document.addEventListener('touchstart', handlePointerDownOutside, { passive: true });

    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      document.removeEventListener('touchstart', handlePointerDownOutside);
    };
  }, [isBookOpen]);

  const togglePinState = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return;
    }
    setPinState(isBookOpen ? 'closed' : 'open');
  };

  const handleBookClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (
      target.closest('button') ||
      target.closest('a') ||
      target.closest('[data-copy-book-id]')
    ) {
      return;
    }
    e.stopPropagation();
    togglePinState();
  };

  const isTouchDevice = useTouchDevice();
  const { isOffline } = useNetworkStatus();

  const handleHoverChange = (hovered: boolean) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    if (isTouchDevice) return;
    setIsHovered(hovered);
    if (pinState === 'closed') {
      setPinState('auto');
    }
  };

  const { allowHeavyMotion, tier } = usePerformanceTier();

  // Static 2D Presentation for Low-Tier Hardware or Reduced-Motion Preference
  if (!allowHeavyMotion || tier === 'low') {
    return (
      <HeroFeaturedBook2DCard
        featuredBook={featuredBook}
        coverQuote={currentLayout.coverQuote}
        coverLineClampClass={currentLayout.coverLineClampClass}
        quoteRevealClass={quoteRevealClass}
        isTurningLeaf={isTurningLeaf}
        canShuffle={passages.length > 1}
        onReadFeaturedBook={onReadFeaturedBook}
        onShuffle={shuffleNextPassage}
      />
    );
  }

  const renderLeftPageContent = (passage: typeof currentPassage, maxWidthClass: string) => (
    <OpenBookLeftPageSpread
      bookId={featuredBook.id}
      title={featuredBook.title}
      authorDisplay={`by ${featuredBook.author} (${featuredBook.year})`}
      authors={featuredBook.rawBook?.authors ?? [featuredBook.author]}
      authorPrefix="by "
      authorSuffix={featuredBook.year ? ` (${featuredBook.year})` : undefined}
      rightHeaderLabel={passage.chapterLabel || featuredBook.volumeNumber}
      passage={passage}
      hasCommentary={Boolean(passage.commentary)}
      primarySubject={featuredBook.primarySubject}
      fullPrimarySubject={featuredBook.primarySubject}
      subjectMaxWidthClass={maxWidthClass}
      enableCopyMeta={true}
      copyMetaTestId={`hero-3d-copy-meta-${featuredBook.id}`}
      copyTooltipAuthor={featuredBook.author}
      bodyTestId="hero-book-left-page-body"
      quotesContainerTestId="hero-book-left-quotes"
      secondaryQuoteTestId="hero-book-secondary-quote"
      tertiaryQuoteTestId="hero-book-tertiary-quote"
      quoteRevealClass={quoteRevealClass}
    />
  );

  const renderRightPageBody = (passage: typeof currentPassage) => {
    const { rightQuotes, rightLineClampClass } = resolveSpreadQuoteLayout(passage, {
      title: featuredBook.title,
      hasCommentary: Boolean(passage.commentary),
    });
    const cleanPrimary = rightQuotes[0] || '';
    const cleanSecond = rightQuotes[1];
    const cleanThird = rightQuotes[2];

    return (
      <div
        data-testid="hero-book-right-page-body"
        className={`flex-1 min-h-0 flex flex-col justify-around gap-2 py-0.5 overflow-hidden ${quoteRevealClass}`}
      >
        <div className="p-2.5 sm:p-3 rounded-lg bg-card/60 border border-border shadow-xs">
          <Quote className="w-3.5 h-3.5 text-primary/60 mb-1 shrink-0" />
          <p
            className={`text-xs sm:text-[13px] font-serif italic text-foreground leading-relaxed text-pretty ${rightLineClampClass}`}
          >
            &ldquo;{cleanPrimary}&rdquo;
          </p>
        </div>

        {cleanSecond && (
          <div
            data-testid="hero-book-right-quote-2"
            className="p-2.5 sm:p-3 rounded-lg bg-card/60 border border-border shadow-xs"
          >
            <Quote className="w-3.5 h-3.5 text-primary/60 mb-1 shrink-0" />
            <p className={`text-xs sm:text-[13px] font-serif italic text-foreground leading-relaxed text-pretty ${rightLineClampClass}`}>
              &ldquo;{cleanSecond}&rdquo;
            </p>
          </div>
        )}

        {cleanThird && (
          <div
            data-testid="hero-book-right-quote-3"
            className="p-2.5 sm:p-3 rounded-lg bg-card/60 border border-border shadow-xs"
          >
            <Quote className="w-3.5 h-3.5 text-amber-500/70 mb-1 shrink-0" />
            <p className={`text-xs sm:text-[13px] font-serif italic text-foreground leading-relaxed text-pretty ${rightLineClampClass}`}>
              &ldquo;{cleanThird}&rdquo;
            </p>
          </div>
        )}

        {passage.commentary && (
          <p
            data-testid="hero-book-commentary"
            className="text-[11px] font-serif italic text-muted-foreground leading-snug px-1 line-clamp-2"
          >
            {passage.commentary}
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      ref={stageRef}
      data-testid="hero-featured-book-3d-stage"
      style={{
        '--hero-open-scale': kinematics.scale,
        '--hero-open-tx': `${kinematics.tx}px`,
      } as React.CSSProperties}
      className={`relative group lg:cursor-pointer book-3d-stage hero-3d-stage ${
        pinState === 'open' ? 'book-open' : pinState === 'closed' ? 'book-closed' : ''
      }`}
      onClick={handleBookClick}
      onMouseEnter={() => handleHoverChange(true)}
      onMouseLeave={() => handleHoverChange(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && isBookOpen && !isTurningLeaf) {
          e.preventDefault();
          shuffleNextPassage();
        } else if (e.key === 'Escape' && isBookOpen) {
          e.preventDefault();
          setPinState('closed');
        }
      }}
    >
      <button
        type="button"
        data-testid="hero-book-pin-toggle-btn"
        aria-expanded={isBookOpen}
        aria-label={isBookOpen ? 'Click to close volume' : 'Click to pin open volume'}
        onClick={(e) => {
          e.stopPropagation();
          togglePinState();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && isBookOpen && !isTurningLeaf) {
            e.preventDefault();
            e.stopPropagation();
            shuffleNextPassage();
          }
        }}
        className="hidden lg:block absolute top-2 left-2 z-30 px-2.5 py-1 rounded-md bg-card text-foreground border border-primary text-xs font-mono shadow-md opacity-0 pointer-events-none focus-visible:opacity-100 focus-visible:pointer-events-auto"
      >
        {isBookOpen ? 'Close volume' : 'Open volume'}
      </button>

      <div className="book-3d-rig relative">
        {/* Desktop Open Book Spread Base (Right Page: straight left spine, rounded right outer edge) */}
        <div
          inert={!isBookOpen || undefined}
          aria-hidden={!isBookOpen}
          className="hidden lg:flex absolute inset-0 rounded-r-lg rounded-l-none open-book-page-right border border-border p-6 flex-col justify-between text-foreground z-0 overflow-hidden"
        >
          <div
            key={`right-page-base-${featuredBook.id}-${activePassageIndex}`}
            className={`${inkWrapperClass} flex flex-col justify-between h-full relative`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono tracking-widest uppercase text-muted-foreground mb-2 pb-1 border-b border-border shrink-0">
              <span className="truncate pr-2">{currentPassage.chapterLabel || 'Notable Passage'}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="opacity-60">p. 2</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPinState('closed');
                  }}
                  className="p-0.5 -mr-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  aria-label="Close volume"
                  title="Close volume"
                  data-testid="hero-book-close-btn"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {renderRightPageBody(currentPassage)}

            {/* Right Page Footer Actions */}
            <div className="pt-2.5 mt-1 border-t border-border flex items-center justify-between gap-2 shrink-0">
              <Button
                variant="outline"
                size="chip"
                disabled={isTurningLeaf || passages.length <= 1}
                onClick={(e) => {
                  e.stopPropagation();
                  shuffleNextPassage(e);
                }}
                title="Shuffle to Next Passage in this Book"
                aria-label="Shuffle to Next Passage in this Book"
                data-testid="hero-book-shuffle-btn"
                className="group/shuf"
              >
                <RotateCw
                  className={`w-3 h-3 transition-transform duration-500 motion-reduce:transition-none ${
                    isTurningLeaf ? 'animate-spin motion-reduce:animate-none' : 'group-hover/shuf:rotate-180'
                  }`}
                />
                <span>Shuffle</span>
              </Button>

              {onReadFeaturedBook && (
                <Button
                  variant="primary"
                  size="chip"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReadFeaturedBook(featuredBook.rawBook || featuredBook);
                  }}
                  aria-label="Read"
                  data-testid="hero-book-read-btn"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Read</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Physical 3D Turning Leaf (Flips Right to Left across the spine on shuffle: 0deg -> -180deg) */}
        {isTurningLeaf && (
          <div
            key={`turning-leaf-${featuredBook.id}-${activePassageIndex}`}
            className="hidden lg:block book-turning-leaf"
            onAnimationEnd={() => setIsTurningLeaf(false)}
          >
            {/* Front Face of Turning Leaf: Outgoing Right Page quote lifting away */}
            <div className="turning-leaf-face-front rounded-r-lg rounded-l-none open-book-page-right border border-border p-6 flex flex-col justify-between text-foreground overflow-hidden">
              <div className="flex items-center justify-between text-[10px] font-mono tracking-widest uppercase text-muted-foreground mb-2 pb-1 border-b border-border shrink-0">
                <span className="truncate pr-2">{prevPassage.chapterLabel || 'Notable Passage'}</span>
                <span className="opacity-60 shrink-0">p. 2</span>
              </div>

              {renderRightPageBody(prevPassage)}
            </div>

            {/* Back Face of Turning Leaf: Incoming Left Page title & quote landing onto left side */}
            <div className="turning-leaf-face-back rounded-l-lg rounded-r-none open-book-page-left border border-border p-6 flex flex-col justify-between text-foreground overflow-hidden">
              {renderLeftPageContent(currentPassage, 'max-w-[160px]')}
            </div>
          </div>
        )}

        {/* 3D Flipping Front Cover (Hinged on Left Spine) */}
        <div className="relative w-64 sm:w-72 md:w-80 aspect-[2/3] book-3d-flipper z-10">
          {/* FRONT FACE: Physical Hardcover Book (Closed State) */}
          <div className="absolute inset-0 book-3d-face-front rounded-r-lg rounded-l-sm bg-gradient-to-r from-stone-900 via-stone-800 to-stone-950 p-6 flex flex-col justify-between text-white shadow-[25px_25px_50px_rgba(0,0,0,0.18),0_10px_20px_rgba(0,0,0,0.08)] border-r-2 border-stone-700 overflow-hidden">
            {/* 3D Spine & Page Edge Accents */}
            <div className="absolute left-0 top-0 bottom-0 w-3 bg-gradient-to-r from-black/40 via-black/20 to-transparent rounded-l-sm pointer-events-none" />
            <div className="absolute right-0 top-1 bottom-1 w-2 bg-gradient-to-l from-white/30 to-transparent pointer-events-none" />

            <div
              key={`front-face-content-${featuredBook.id}-${activePassageIndex}`}
              className={`${inkWrapperClass} flex flex-col justify-between h-full relative z-10`}
            >
              {/* Header */}
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono tracking-widest uppercase text-primary-300 mb-3 pb-2 border-b border-white/10">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-primary-400" /> Featured Book
                  </span>
                  <span className="text-stone-400 font-mono tracking-widest text-[10px]">
                    {featuredBook.volumeNumber}
                  </span>
                </div>

                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white leading-tight mb-1.5 text-balance">
                  {!isOffline ? (
                    <Link
                      href={ROUTES.COMPENDIUM_BOOK(featuredBook.id)}
                      prefetch={false}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:text-primary-200 transition-colors lg:pointer-events-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary-300 rounded-xs"
                    >
                      {featuredBook.title}
                    </Link>
                  ) : (
                    featuredBook.title
                  )}
                </h2>
                <p className="text-xs font-mono uppercase tracking-wider text-stone-300">
                  {featuredBook.author} • {featuredBook.year}
                </p>
              </div>

              {/* Center Quote Excerpt */}
              <div className={`my-3 p-3 rounded bg-stone-900 border border-stone-800 ${quoteRevealClass}`}>
                <p
                  data-testid="hero-book-cover-quote"
                  className={`text-xs font-serif italic text-stone-200 leading-relaxed text-pretty ${currentLayout.coverLineClampClass}`}
                >
                  &ldquo;{currentLayout.coverQuote}&rdquo;
                </p>
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-emerald-400 font-bold uppercase tracking-wider">
                  {featuredBook.license}
                </span>
                <div className="flex items-center gap-1.5 lg:hidden">
                  <Button
                    variant="outline"
                    size="chip"
                    disabled={isTurningLeaf || passages.length <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      shuffleNextPassage(e);
                    }}
                    title="Next Passage"
                    aria-label="Next passage"
                    data-testid="hero-book-mobile-shuffle-btn"
                    className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    <RotateCw
                      className={`w-3 h-3 ${isTurningLeaf ? 'animate-spin motion-reduce:animate-none' : ''}`}
                    />
                  </Button>
                  {onReadFeaturedBook && (
                    <Button
                      variant="primary"
                      size="chip"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReadFeaturedBook(featuredBook.rawBook || featuredBook);
                      }}
                      aria-label="Read"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Read</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* BACK FACE: Inside Left Page (Visible when rotated -180deg on desktop hover) */}
          <div
            inert={!isBookOpen || undefined}
            aria-hidden={!isBookOpen}
            className="absolute inset-0 book-3d-face-back rounded-l-lg rounded-r-none open-book-page-left border border-border p-6 flex flex-col justify-between text-foreground overflow-hidden"
          >
            <div
              key={`left-page-content-${featuredBook.id}-${isTurningLeaf ? prevPassageIndex : activePassageIndex}`}
              className="flex flex-col justify-between h-full relative"
            >
              {renderLeftPageContent(isTurningLeaf ? prevPassage : currentPassage, 'max-w-[140px]')}
            </div>
          </div>
        </div>

        {/* Ambient Floor Shadow - Closed State */}
        <div
          className={`absolute -bottom-4 left-6 right-6 h-6 bg-black/15 dark:bg-black/40 sepia:bg-black/40 rounded-full blur-xl pointer-events-none transition-opacity duration-700 ${
            pinState === 'open' ? 'opacity-0' : pinState === 'closed' ? 'opacity-100' : 'group-hover:opacity-0'
          }`}
        />
        {/* Ambient Floor Shadow - Open 2-Page Spread State */}
        <div
          className={`hidden lg:block absolute -bottom-6 -left-52 -right-12 h-8 bg-black/20 dark:bg-black/50 sepia:bg-black/50 rounded-full blur-2xl pointer-events-none transition-opacity duration-700 ${
            pinState === 'open' ? 'opacity-100' : pinState === 'closed' ? 'opacity-0' : 'opacity-0 group-hover:opacity-100'
          }`}
        />
      </div>
    </div>
  );
};

