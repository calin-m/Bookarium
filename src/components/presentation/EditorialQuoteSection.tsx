'use client';

import React, { useMemo, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Quote, BookOpen, ArrowRight } from 'lucide-react';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  selectDailyClassicFromPool,
  selectHourlyHeroFromPool,
  type FeaturedHeroBook,
} from '@/config/featured-books';
import { ROUTES } from '@/config/routes';
import { useReaderStore } from '@/stores/useReaderStore';
import { useJurisdiction } from '@/stores/useJurisdictionStore';
import { useFeaturedQuotes, useQuoteEnrichedBooks } from '@/hooks/queries/useBooks';
import type { CatalogBook } from '@/types/book.types';

const subscribeHourly = (callback: () => void) => {
  const interval = setInterval(callback, 60 * 1000);
  return () => clearInterval(interval);
};

const getCurrentHourlyTimestamp = () => {
  return Math.floor(Date.now() / (1000 * 60 * 60)) * (1000 * 60 * 60);
};

const getHourlyTimestampSnapshot = () => getCurrentHourlyTimestamp();
const getHourlyTimestampServerSnapshot = () => getCurrentHourlyTimestamp();

export interface EditorialQuoteSectionProps {
  heroBookId?: number;
  className?: string;
}

export const EditorialQuoteSection: React.FC<EditorialQuoteSectionProps> = ({
  heroBookId,
  className = '',
}) => {
  const router = useRouter();
  const { country } = useJurisdiction();

  const hourlyTimestamp = useSyncExternalStore(
    subscribeHourly,
    getHourlyTimestampSnapshot,
    getHourlyTimestampServerSnapshot
  );

  const { data: quoteEnrichedBooks, isPoolSettled } = useQuoteEnrichedBooks();

  const book: FeaturedHeroBook & { rawBook?: CatalogBook } = useMemo(() => {
    const activeHeroId =
      heroBookId ?? selectHourlyHeroFromPool(quoteEnrichedBooks, hourlyTimestamp, country).id;
    return selectDailyClassicFromPool(quoteEnrichedBooks, activeHeroId, hourlyTimestamp, country);
  }, [heroBookId, country, hourlyTimestamp, quoteEnrichedBooks]);

  const hasEnrichedPool = Boolean(quoteEnrichedBooks && quoteEnrichedBooks.length > 0);
  const hasExistingQuotes = Array.isArray(book.quotes) && book.quotes.length >= 1;
  const { data: featuredQuotesMap } = useFeaturedQuotes([book.id], {
    enabled: isPoolSettled && !hasEnrichedPool && !hasExistingQuotes,
  });

  // Strictly prioritize canonicalSpread / database quotes (public.books.quotes) without post-hydration text shifts
  const displayQuote = useMemo(() => {
    const dbQuotes = featuredQuotesMap?.[book.id] || book.quotes;
    const candidatePassage =
      Array.isArray(dbQuotes) && dbQuotes.length > 0 ? dbQuotes[0] : undefined;
    const rawExcerpt =
      candidatePassage?.quoteExcerpt || candidatePassage?.openingLine || book.quoteExcerpt || '';
    return rawExcerpt.replace(/^[“"'\s]+|[”"'\s]+$/g, '');
  }, [featuredQuotesMap, book.id, book.quotes, book.quoteExcerpt]);

  const handleStartReading = () => {
    const bookPayload: CatalogBook = {
      id: book.id,
      title: book.title,
      authors: [
        {
          name: book.author,
          birth_year: book.authorBirthYear ?? null,
          death_year: book.authorDeathYear ?? null,
        },
      ],
      translators: book.translators || [],
      subjects: [book.primarySubject || 'Classic Literature'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 50000,
    };
    useReaderStore.getState().openReader(bookPayload);
    router.push(ROUTES.READ(book.id));
  };

  return (
    <section
      aria-label="Classic of the Day"
      className={`bg-muted border-t border-border py-10 sm:py-16 transition-colors duration-theme ${className}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        {!isPoolSettled && (
          <div
            aria-hidden="true"
            data-testid="editorial-classic-skeleton"
            className="pointer-events-none absolute inset-0 mx-4 sm:mx-6 lg:mx-8 grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center bg-card rounded-2xl p-6 sm:p-12 border border-border shadow-booksaw"
          >
            <div className="md:col-span-4 flex justify-center">
              <Skeleton className="w-48 aspect-[2/3] rounded-lg" />
            </div>
            <div className="md:col-span-8 space-y-4">
              <Skeleton className="w-8 h-8 rounded-full" />
              <div className="space-y-2.5">
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-5/6" />
                <Skeleton className="h-6 w-2/3" />
              </div>
              <Skeleton className="h-3.5 w-48" />
              <Skeleton className="h-9 w-36" />
            </div>
          </div>
        )}
        <div
          data-testid="editorial-classic-body"
          aria-busy={!isPoolSettled}
          className={`relative overflow-hidden grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center bg-card rounded-2xl p-6 sm:p-12 border border-border shadow-booksaw ${
            isPoolSettled ? 'animate-ink-appear' : 'opacity-0'
          }`}
        >
          <AmbientSanctuaryGlow tone="warm" scale="card" />

          {/* Left Cover Spine Card */}
          <div className="md:col-span-4 relative z-10 flex justify-center">
            <div
              data-testid="editorial-classic-card"
              role="button"
              tabIndex={0}
              onClick={handleStartReading}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleStartReading();
                }
              }}
              aria-label={`Featured classic volume: ${book.title} by ${book.author}`}
              className="w-48 aspect-[2/3] rounded-lg bg-gradient-to-br from-stone-900 to-stone-800 text-white p-5 flex flex-col justify-between shadow-booksaw-hover border-r-2 border-stone-700 cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-transform focus:outline-hidden focus:ring-2 focus:ring-primary"
            >
              <div className="text-[10px] font-mono uppercase tracking-widest text-primary-400 font-semibold">
                Classic of the Day
              </div>
              <div>
                <h4 className="font-serif font-bold text-lg leading-tight line-clamp-3">
                  {book.title}
                </h4>
                <p className="text-xs text-stone-300 font-mono mt-1">
                  {book.author}
                </p>
              </div>
              <div className="text-[10px] font-mono text-success">
                Public Domain • {book.year}
              </div>
            </div>
          </div>

          {/* Right Quote & Reader Handoff */}
          <div className="md:col-span-8 relative z-10 space-y-4 text-left">
            <Quote className="w-8 h-8 text-primary-500/40" aria-hidden="true" />
            <blockquote className="text-xl sm:text-2xl font-serif italic text-foreground leading-snug">
              &ldquo;{displayQuote}&rdquo;
            </blockquote>
            <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
              {book.author} • Preserved for Public Humanity
            </p>
            <div className="pt-2">
              <Button
                variant="primary"
                size="sm"
                onClick={handleStartReading}
                className="font-mono text-xs uppercase tracking-wider gap-2 px-5 py-2.5 rounded bg-primary-600 hover:bg-primary-700 text-white font-bold"
                aria-label={`Start reading ${book.title} by ${book.author}`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Start Reading</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

