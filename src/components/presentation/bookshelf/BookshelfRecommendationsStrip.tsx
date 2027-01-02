'use client';

/**
 * @module src/components/presentation/bookshelf/BookshelfRecommendationsStrip
 * @scope Lazy-loaded keyless "What to Read Next" recommendation strip rendered below the Personal Bookshelf pagination using strictly shared 32-genre `topic=` + `sort=popular` Edge CDN queries and 100% client-side exclusion and ranking.
 * @invariant Gate outbound `useBooks` fetches behind a one-way `IntersectionObserver` (`rootMargin: '200px'`, defaulting to `true` when unavailable); pass strictly `{ topic: activeGenre.topicId, sort: 'popular' }` (omitting `limit`, `exclude_ids`, and compound facets so requests hit shared default 24-item Edge CDN keys); collapse cleanly to `null` when offline, errored, or zero unseen volumes remain.
 * @rationale Sharing canonical 32-genre CDN cache keys with normal Catalog browsing delivers personalized shelf discovery with near-zero Supabase egress and Vercel Origin Transfer.
 * @adr ADR-038, ADR-080, ADR-090
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { BookCard } from '@/components/presentation/BookCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { useBooks } from '@/hooks/queries/useBooks';
import {
  deriveShelfTasteProfile,
  rankShelfRecommendations,
  MAX_SHELF_RECOMMENDATIONS,
} from '@/lib/shelf-recommendations';
import type { CatalogBook, ReadingStatus } from '@/types/book.types';

export interface BookshelfRecommendationsStripProps {
  savedBooks: CatalogBook[];
  favoriteBooks: CatalogBook[];
  favoriteBookIds: number[];
  bookRatings: Record<number, number>;
  bookStatuses: Record<number, ReadingStatus>;
  isOffline?: boolean;
  onPreviewClick?: (
    book: CatalogBook,
    rect?: { top: number; left: number; width: number; height: number }
  ) => void;
  onDownloadClick?: (book: CatalogBook) => void;
  onTopicClick?: (topic: string) => void;
}

export const BookshelfRecommendationsStrip: React.FC<BookshelfRecommendationsStripProps> = ({
  savedBooks,
  favoriteBooks,
  favoriteBookIds,
  bookRatings,
  bookStatuses,
  isOffline = false,
  onPreviewClick,
  onDownloadClick,
  onTopicClick,
}) => {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [hasEnteredViewport, setHasEnteredViewport] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );
  const [selectedGenreSlot, setSelectedGenreSlot] = useState<'primary' | 'secondary'>('primary');

  const profile = useMemo(
    () =>
      deriveShelfTasteProfile({
        savedBooks,
        favoriteBooks,
        favoriteBookIds,
        bookRatings,
        bookStatuses,
      }),
    [savedBooks, favoriteBooks, favoriteBookIds, bookRatings, bookStatuses]
  );

  const activeGenre = useMemo(() => {
    if (!profile) return null;
    if (selectedGenreSlot === 'secondary' && profile.secondaryGenre) {
      return profile.secondaryGenre;
    }
    return profile.primaryGenre;
  }, [profile, selectedGenreSlot]);

  useEffect(() => {
    if (hasEnteredViewport || isOffline || !profile) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEnteredViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasEnteredViewport, isOffline, profile]);

  const { data, isLoading, isError } = useBooks(
    {
      topic: activeGenre?.topicId,
      sort: 'popular',
    },
    {
      enabled: hasEnteredViewport && !isOffline && Boolean(activeGenre),
    }
  );

  const candidateResults = data?.results;
  const ranked = useMemo(() => {
    if (!profile || !candidateResults) return [];
    const effectiveProfile =
      activeGenre && activeGenre.slug !== profile.primaryGenre.slug
        ? { ...profile, primaryGenre: activeGenre }
        : profile;
    return rankShelfRecommendations(candidateResults, effectiveProfile, MAX_SHELF_RECOMMENDATIONS);
  }, [candidateResults, profile, activeGenre]);

  if (isOffline || !profile || !activeGenre) {
    return null;
  }

  if (hasEnteredViewport && (isError || (!isLoading && ranked.length === 0))) {
    return null;
  }

  return (
    <section
      ref={sentinelRef}
      data-testid="bookshelf-recommendations-strip"
      aria-label="What to Read Next"
      className="mt-12 pt-8 border-t border-border/70 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-primary">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>CURATED FROM YOUR SHELF</span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-normal tracking-tight text-foreground">
            What to Read Next
          </h2>
        </div>

        {profile.secondaryGenre && (
          <div className="flex items-center gap-2" role="group" aria-label="Recommendation genre">
            <button
              type="button"
              onClick={() => setSelectedGenreSlot('primary')}
              aria-pressed={activeGenre.slug === profile.primaryGenre.slug}
              className={`px-3 py-1 rounded-full text-xs font-mono border transition-colors cursor-pointer ${
                activeGenre.slug === profile.primaryGenre.slug
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40'
              }`}
            >
              {profile.primaryGenre.label}
            </button>
            <button
              type="button"
              onClick={() => setSelectedGenreSlot('secondary')}
              aria-pressed={activeGenre.slug === profile.secondaryGenre.slug}
              className={`px-3 py-1 rounded-full text-xs font-mono border transition-colors cursor-pointer ${
                activeGenre.slug === profile.secondaryGenre.slug
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40'
              }`}
            >
              {profile.secondaryGenre.label}
            </button>
          </div>
        )}
      </div>

      {!hasEnteredViewport || isLoading ? (
        <div
          data-testid="bookshelf-recommendations-skeleton"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4"
        >
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="aspect-[3/4] w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {ranked.map(({ book }) => (
            <BookCard
              key={book.id}
              book={book}
              activeView="catalog"
              onPreviewClick={onPreviewClick}
              onDownloadClick={onDownloadClick}
              onTopicClick={onTopicClick}
            />
          ))}
        </div>
      )}
    </section>
  );
};
