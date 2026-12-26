'use client';

/**
 * @module src/components/presentation/DiscoveryHubCoverImage
 * @scope Minimal `'use client'` cover thumbnail leaf for `(public)` ISR discovery hubs handling client-side `onError` fallback without hydrating full hub book grids.
 * @invariant Render root-relative `/covers/<bookId>.jpg` (`ROUTES.COVER_ASSET`), reset error state via render-phase comparison whenever `bookId` changes, and degrade cleanly to the `<BookOpen />` + title card placeholder on image error.
 * @rationale Isolating image error state into a tiny client leaf allows `DiscoveryHubView.tsx` to remain a pure Server Component, eliminating `CatalogBook[]` RSC flight serialization across all `9` ISR discovery hub route templates.
 * @adr ADR-090, ADR-092
 */

import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { ROUTES } from '@/config/routes';

export interface DiscoveryHubCoverImageProps {
  bookId: number;
  title: string;
}

export const DiscoveryHubCoverImage: React.FC<DiscoveryHubCoverImageProps> = ({
  bookId,
  title,
}) => {
  const [hasError, setHasError] = useState(false);
  const [prevBookId, setPrevBookId] = useState(bookId);

  if (bookId !== prevBookId) {
    setPrevBookId(bookId);
    setHasError(false);
  }

  if (hasError) {
    return (
      <div className="w-full h-full p-5 flex flex-col justify-center items-center text-center bg-muted/60">
        <BookOpen className="w-8 h-8 text-primary/60 mb-3" aria-hidden="true" />
        <span className="font-serif font-bold text-base line-clamp-3">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={ROUTES.COVER_ASSET(bookId)}
      alt={`${title} cover`}
      loading="lazy"
      onError={() => setHasError(true)}
      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
    />
  );
};
