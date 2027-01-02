'use client';

import React, { useEffect } from 'react';
import { BookOpen, AlertTriangle, WifiOff } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { useOfflineCoverImage } from '@/hooks/useOfflineCoverImage';
import { useCoverPalette } from '@/hooks/useCoverPalette';
import {
  extractBookFormats,
  formatAuthorNames,
  getBookCoverStateClasses,
} from '@/lib/utils';

export interface ShelfCoverAura {
  cssVars: React.CSSProperties;
  intensity: number;
}

export interface ShelfBookCoverPreviewProps {
  book: CatalogBook;
  isOffline?: boolean;
  isRestricted: boolean;
  isUnavailableOffline: boolean;
  country: string;
  size?: 'sm' | 'md';
  onAuraResolved?: (aura: ShelfCoverAura | null) => void;
  className?: string;
}

/**
 * Shared lazy-mounted miniature book cover & adaptive aura extractor used strictly when
 * inspecting a spine (hover/focus preview card on desktop or `BookshelfMobileModal` on touch)
 * so resting shelf spines incur zero IndexedDB or image network overhead.
 */
export const ShelfBookCoverPreview: React.FC<ShelfBookCoverPreviewProps> = ({
  book,
  isOffline = false,
  isRestricted,
  isUnavailableOffline,
  country,
  size = 'sm',
  onAuraResolved,
  className = '',
}) => {
  const formats = extractBookFormats(book.formats, book.id);
  const {
    imageError,
    activeCoverUrl,
    isCheckingLocalCache,
    handleImageError,
    handleImageLoad,
  } = useOfflineCoverImage(book.id, isOffline, formats.coverImage);

  const {
    coverImgRef,
    resolvedCoverPalette,
    auraCssVars,
    handleCoverImageLoad,
  } = useCoverPalette({
    bookId: book.id,
    activeCoverUrl,
    imageError,
    isRestricted,
    isUnavailableOffline,
    onImageLoadComplete: handleImageLoad,
  });

  useEffect(() => {
    if (!onAuraResolved) return;
    if (!resolvedCoverPalette) {
      onAuraResolved(null);
      return;
    }
    onAuraResolved({
      cssVars: auraCssVars,
      intensity: resolvedCoverPalette.intensity,
    });
  }, [onAuraResolved, resolvedCoverPalette, auraCssVars]);

  const sizeClass = size === 'md' ? 'w-16 h-24 rounded-md' : 'w-14 h-[84px] rounded';
  const shortAuthor = formatAuthorNames(book.authors) || 'Anonymous';

  return (
    <div
      data-testid={`shelf-cover-preview-${book.id}`}
      className={`relative shrink-0 overflow-hidden bg-muted border border-border shadow-xs select-none ${sizeClass} ${
        isRestricted || isUnavailableOffline ? 'cursor-not-allowed' : ''
      } ${className}`.trim()}
    >
      {activeCoverUrl && !imageError ? (
        <img
          ref={coverImgRef}
          src={activeCoverUrl}
          alt={`Cover of ${book.title}`}
          width={size === 'md' ? 64 : 56}
          height={size === 'md' ? 96 : 84}
          decoding="async"
          loading="lazy"
          onLoad={handleCoverImageLoad}
          onError={handleImageError}
          className={`w-full h-full object-cover ${getBookCoverStateClasses({
            isRestricted,
            isUnavailableOffline,
          })}`}
        />
      ) : isCheckingLocalCache ? (
        <div
          aria-hidden="true"
          data-testid={`shelf-cover-loading-${book.id}`}
          className="w-full h-full bg-muted/60 animate-pulse motion-reduce:animate-none"
        />
      ) : (
        <div
          data-testid={`shelf-cover-fallback-${book.id}`}
          className="w-full h-full bg-gradient-to-br from-stone-900 via-stone-800 to-stone-950 text-white p-1.5 flex flex-col justify-between text-left"
        >
          <div className="flex items-center justify-between gap-0.5 text-[7px] font-mono uppercase tracking-wider opacity-85">
            {isRestricted ? (
              <span className="text-amber-400 inline-flex items-center gap-0.5">
                <AlertTriangle className="w-2 h-2 shrink-0" />
                {country}
              </span>
            ) : isUnavailableOffline ? (
              <span className="text-amber-400 inline-flex items-center gap-0.5">
                <WifiOff className="w-2 h-2 shrink-0" />
                OFF
              </span>
            ) : (
              <BookOpen className="w-2.5 h-2.5 text-amber-300/80" />
            )}
          </div>
          <span className="font-serif font-bold text-[8px] leading-tight line-clamp-3">
            {book.title}
          </span>
          <span className="font-serif italic text-[7px] text-stone-300 line-clamp-1">
            {shortAuthor}
          </span>
        </div>
      )}
    </div>
  );
};
