'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCursorTooltip } from '@/hooks/useCursorTooltip';
import {
  CursorTooltip,
  CopyBookLinkButton,
} from '@/components/ui/CursorTooltip';
import { BookStatusBadge } from '@/components/presentation/BookStatusBadge';
import { BookCardTopicPills } from '@/components/presentation/BookCardTopicPills';
import { BookIdCopyChip } from '@/components/presentation/BookIdCopyChip';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';
import {
  BookOpen,
  Download,
  Library,
  Heart,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import {
  extractBookFormats,
  formatAuthorNames,
  formatDownloadCount,
  getBookCoverStateClasses,
} from '@/lib/utils';
import {
  useBookshelfStore,
  useIsBookSaved,
  useIsBookFavorite,
  useBookRating,
} from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StarRating } from '@/components/ui/StarRating';
import { ROUTES } from '@/config/routes';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { removeOfflineBook } from '@/lib/offline-storage';
import { useOfflineToggleConfirm } from '@/hooks/useOfflineToggleConfirm';
import { useOfflineCoverImage } from '@/hooks/useOfflineCoverImage';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useCoverPalette } from '@/hooks/useCoverPalette';
import { RemoveOfflineBookModal } from '@/components/ui/RemoveOfflineBookModal';
import { RemoveCollectionBookModal, type CollectionRemovalType } from '@/components/ui/RemoveCollectionBookModal';

export interface BookCardProps {
  book: CatalogBook;
  isOffline?: boolean;
  hideOfflineBadge?: boolean;
  onDownloadClick?: (book: CatalogBook) => void;
  onRemoveOfflineClick?: (book: CatalogBook) => void;
  onPreviewClick?: (book: CatalogBook, rect?: { top: number; left: number; width: number; height: number }) => void;
  isPreviewActive?: boolean;
  activeView?: 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks';
  onTopicClick?: (topic: string) => void;
}

export const BookCard: React.FC<BookCardProps> = React.memo(({
  book,
  isOffline = false,
  hideOfflineBadge = false,
  onDownloadClick,
  onRemoveOfflineClick,
  onPreviewClick,
  isPreviewActive = false,
  activeView,
  onTopicClick,
}) => {
  const router = useRouter();
  const cardRef = React.useRef<HTMLDivElement>(null);
  const formats = extractBookFormats(book.formats, book.id);
  const {
    imageError,
    activeCoverUrl,
    isCheckingLocalCache,
    handleImageError,
    handleImageLoad,
  } = useOfflineCoverImage(
    book.id,
    isOffline,
    formats.coverImage
  );
  const [pendingRemoval, setPendingRemoval] = React.useState<CollectionRemovalType | null>(null);
  const {
    isRemoveOfflineModalOpen,
    requestRemoveOfflineBook,
    closeRemoveOfflineModal,
    confirmRemoveOfflineBook,
  } = useOfflineToggleConfirm<CatalogBook>({ removeBook: removeOfflineBook });
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const isUnavailableOffline = isNetworkOffline && !isOffline;

  const isSaved = useIsBookSaved(book.id);
  const isFavorite = useIsBookFavorite(book.id);
  const toggleSave = useBookshelfStore((s) => s.toggleSaveBook);
  const toggleFavorite = useBookshelfStore((s) => s.toggleFavoriteBook);
  const rating = useBookRating(book.id);

  const { country, evaluation, isRestricted } = useBookCopyright(book);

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

  const authorNames = formatAuthorNames(book.authors) || 'Anonymous';

  const {
    mousePos,
    showTooltip,
    hoveredAction,
    setHoveredAction,
    setShowTooltip,
    tooltipRef,
    handleMouseEnter,
    handleMouseMove,
    handleMouseLeave,
  } = useCursorTooltip<'preview' | 'favorite' | 'bookshelf'>({
    initialAction: 'preview',
    imperativePositioning: true,
  });

  const tooltipContent = React.useMemo(() => {
    if (hoveredAction === 'favorite') {
      return {
        icon: <Heart className={`w-3 h-3 text-destructive shrink-0 ${isFavorite ? 'fill-current' : ''}`} />,
        text: isFavorite ? 'Remove from Favorites' : 'Add to Favorites',
      };
    }
    if (hoveredAction === 'bookshelf') {
      return {
        icon: <Library className="w-3 h-3 text-primary shrink-0" />,
        text: isSaved ? 'Remove from Bookshelf' : 'Add to Bookshelf',
      };
    }
    return {
      icon: <BookOpen className="w-3 h-3 text-primary shrink-0" />,
      text: 'Click to preview quotes',
    };
  }, [hoveredAction, isFavorite, isSaved]);

  const handleCoverClick = (e: React.MouseEvent | React.KeyboardEvent) => {
    if (isRestricted) {
      if (onPreviewClick) {
        const cardEl = cardRef.current || ((e.currentTarget as HTMLElement).closest('[data-testid^="book-card-"]') as HTMLElement);
        onPreviewClick(book, cardEl ? cardEl.getBoundingClientRect() : undefined);
      } else {
        onDownloadClick?.(book);
      }
      return;
    }
    if (onPreviewClick) {
      const cardEl = cardRef.current || ((e.currentTarget as HTMLElement).closest('[data-testid^="book-card-"]') as HTMLElement);
      if (cardEl) {
        const rect = cardEl.getBoundingClientRect();
        onPreviewClick(book, {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        });
      } else {
        onPreviewClick(book);
      }
      return;
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      if (isUnavailableOffline) return;
      useReaderStore.getState().openReader(book);
      router.push(ROUTES.READ(book.id));
      return;
    }
  };

  return (
    <Card
      ref={cardRef}
      variant="default"
      style={auraCssVars}
      className={`group relative flex flex-col h-full min-w-0 bg-card border border-border shadow-booksaw hover:shadow-booksaw-hover rounded-xl transition-[box-shadow,border-color,opacity,ring] duration-300 ease-out ${
        isPreviewActive
          ? 'max-lg:opacity-100 max-lg:ring-2 max-lg:ring-primary/60 max-lg:border-primary/60 lg:opacity-0 lg:pointer-events-none'
          : 'opacity-100'
      }`}
      data-testid={`book-card-${book.id}`}
    >
      {/* Top Cover Visual with Booksaw Directional Depth & Accessible Cover Action Button */}
      <div
        onMouseEnter={onPreviewClick ? handleMouseEnter : undefined}
        onMouseMove={onPreviewClick ? handleMouseMove : undefined}
        onMouseLeave={onPreviewClick ? handleMouseLeave : undefined}
        className="relative aspect-[3/4] w-full rounded-t-xl overflow-hidden flex items-center justify-center select-none"
      >
        <button
          type="button"
          onClick={handleCoverClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleCoverClick(e);
            }
          }}
          aria-label={
            onPreviewClick
              ? `Click to preview quotes for ${book.title}`
              : isRestricted && onDownloadClick
                ? `Download options for ${book.title}`
                : `Open ${book.title} in Focus Reader`
          }
          data-cursor-tooltip-zone={onPreviewClick ? 'true' : undefined}
          className="relative z-10 w-full h-full flex items-center justify-center p-2.5 sm:p-3 border-b border-border bg-muted dark:bg-secondary/30 sepia:bg-secondary/30 cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
        >
          {/* Cover-Centered Ambient Stage Halo Backdrop */}
          <div
            aria-hidden="true"
            data-testid="book-card-cover-aura"
            className={`pointer-events-none absolute inset-0 z-0 transition-opacity duration-500 motion-reduce:transition-none ${
              resolvedCoverPalette ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div
              data-testid="book-card-cover-aura-fill"
              className="h-full w-full book-card-cover-halo group-hover:scale-105 transition-transform duration-500 motion-reduce:transition-none"
              style={{ opacity: resolvedCoverPalette?.intensity ?? 0 }}
            />
          </div>

          {activeCoverUrl && !imageError ? (
            <div className="relative z-10 w-full h-full flex items-center justify-center group-hover:scale-[1.03] transition-transform duration-300">
              <img
                ref={coverImgRef}
                src={activeCoverUrl}
                alt={`Cover of ${book.title}`}
                width={300}
                height={400}
                decoding="async"
                className={`max-w-full max-h-full w-auto h-auto object-contain rounded-sm shadow-md transition-opacity duration-300 ${getBookCoverStateClasses({
                  isRestricted,
                  isUnavailableOffline,
                })}`}
                loading="lazy"
                onLoad={handleCoverImageLoad}
                onError={handleImageError}
              />
            </div>
          ) : isCheckingLocalCache ? (
            <div
              aria-hidden="true"
              data-testid={`book-card-cover-loading-${book.id}`}
              className="relative z-10 w-full h-full rounded-md bg-muted/60 animate-pulse motion-reduce:animate-none"
            />
          ) : (
            <div className="relative z-10 w-full h-full rounded-md text-left bg-gradient-to-br from-stone-900 via-stone-800 to-stone-950 text-white p-4 flex flex-col justify-between shadow-xs border border-stone-700">
              <div>
                <div className="flex items-center gap-1 text-[10px] uppercase font-mono tracking-widest font-semibold mb-2">
                  {isRestricted ? (
                    <BookStatusBadge
                      status="restricted"
                      variant="topline"
                      tone="dark-surface"
                      country={country}
                      iconClassName="w-3 h-3"
                    />
                  ) : isUnavailableOffline ? (
                    <BookStatusBadge
                      status="offline"
                      variant="topline"
                      tone="dark-surface"
                      iconClassName="w-3 h-3"
                    />
                  ) : (
                    <BookStatusBadge
                      status="public-domain"
                      variant="topline"
                      tone="dark-surface"
                      iconClassName="w-3 h-3"
                    />
                  )}
                </div>
                <span
                  aria-hidden="true"
                  className="block font-serif font-bold text-sm sm:text-base line-clamp-4 leading-snug"
                  title={book.title}
                >
                  {book.title}
                </span>
              </div>
              <p
                className="text-xs text-stone-300 font-serif italic line-clamp-2"
                title={authorNames}
              >
                {authorNames}
              </p>
            </div>
          )}
        </button>

        {/* Unconstrained Portal Cursor Tooltip (Follows cursor exactly at 12px offset, free from any card transform or clipping) */}
        {Boolean(onPreviewClick) && (
          <CursorTooltip
            isVisible={showTooltip}
            mousePos={mousePos}
            tooltipRef={tooltipRef}
            className="hidden lg:flex"
          >
            {tooltipContent.icon}
            <span>{tooltipContent.text}</span>
          </CursorTooltip>
        )}

        {/* Interactive Downloaded Availability Indicator (Top-Left) */}
        {isOffline && !hideOfflineBadge && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onRemoveOfflineClick) {
                onRemoveOfflineClick(book);
              } else {
                requestRemoveOfflineBook(book);
              }
            }}
            className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono uppercase tracking-wider font-semibold bg-card/95 backdrop-blur-xs text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400 border border-emerald-500/40 shadow-xs group-hover:border-destructive/50 group-hover:text-destructive group-hover:bg-destructive/5 hover:border-destructive/60 hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            data-testid={`book-card-offline-badge-${book.id}`}
            title="Downloaded for offline reading — Click to remove"
            aria-label={`Downloaded for offline reading. Click to remove ${book.title} from offline storage.`}
          >
            <CheckCircle2 className="w-2.5 h-2.5 shrink-0 group-hover:hidden" />
            <Trash2 className="w-2.5 h-2.5 shrink-0 hidden group-hover:inline" />
            <span className="group-hover:hidden">Downloaded</span>
            <span className="hidden group-hover:inline">Remove</span>
          </button>
        )}

        {/* Quick Action Overlay Badges (Top-Right) with >=44px Hitboxes */}
        <div
          className="absolute top-2.5 right-2.5 flex flex-col gap-2.5 z-20"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isFavorite) {
                setPendingRemoval('favorite');
              } else {
                toggleFavorite(book);
              }
            }}
            onMouseEnter={() => {
              setHoveredAction('favorite');
              setShowTooltip(true);
            }}
            onMouseLeave={() => setHoveredAction('preview')}
            className={`relative touch-manipulation p-2 rounded-full border transition-all shadow-xs after:absolute after:-inset-1.5 after:content-[''] ${
              isFavorite
                ? 'bg-destructive border-destructive text-destructive-foreground scale-105'
                : 'bg-card border-border text-muted-foreground hover:text-destructive'
            }`}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isSaved) {
                setPendingRemoval('bookshelf');
              } else {
                toggleSave(book);
              }
            }}
            onMouseEnter={() => {
              setHoveredAction('bookshelf');
              setShowTooltip(true);
            }}
            onMouseLeave={() => setHoveredAction('preview')}
            className={`relative touch-manipulation p-2 rounded-full border transition-all shadow-xs after:absolute after:-inset-1.5 after:content-[''] ${
              isSaved
                ? 'bg-primary border-primary text-primary-foreground scale-105'
                : 'bg-card border-border text-muted-foreground hover:text-primary'
            }`}
            aria-label={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
          >
            <Library className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Book Metadata Content */}
      <div className="relative p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3 min-w-0">
        {/* Subtle Top-Down Cover Atmosphere Spill */}
        <div
          aria-hidden="true"
          data-testid="book-card-meta-spill"
          className={`pointer-events-none absolute inset-0 z-0 rounded-b-xl overflow-hidden transition-opacity duration-500 motion-reduce:transition-none ${
            resolvedCoverPalette ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            data-testid="book-card-meta-spill-fill"
            className="h-full w-full book-card-meta-spill"
            style={{ opacity: resolvedCoverPalette?.intensity ?? 0 }}
          />
        </div>

        {/* Top Header: Title, Author & Copy Link */}
        <div className="relative z-10 rounded-md -mx-1 px-1 py-0.5">
          <h3 className="font-serif font-bold text-foreground text-xs sm:text-base leading-snug line-clamp-2 min-h-[2.1rem] sm:min-h-[2.75rem] group-hover:text-primary transition-colors text-balance" title={book.title}>
            {!isNetworkOffline ? (
              <Link
                href={ROUTES.COMPENDIUM_BOOK(book.id)}
                prefetch={false}
                title={book.title}
                onClick={(e) => e.stopPropagation()}
                className="line-clamp-2 hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              >
                {book.title}
              </Link>
            ) : isRestricted || isUnavailableOffline ? (
              <span className="opacity-85">{book.title}</span>
            ) : (
              <Link
                href={ROUTES.READ(book.id)}
                prefetch={false}
                title={book.title}
                onClick={(e) => {
                  e.stopPropagation();
                  useReaderStore.getState().openReader(book);
                }}
                className="line-clamp-2 hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              >
                {book.title}
              </Link>
            )}
          </h3>
          <div className="text-[11px] sm:text-xs text-muted-foreground font-sans flex items-center min-w-0 mt-0.5 gap-0.5">
            <p className="truncate min-w-0" title={authorNames}>
              <CompendiumAuthorLinks authors={book.authors} isOffline={isNetworkOffline} />
            </p>
            <CopyBookLinkButton
              bookId={book.id}
              title={book.title}
              author={authorNames}
              testId={`book-card-copy-meta-${book.id}`}
            />
          </div>
        </div>

        {/* Bottom Section: Tag Pills anchored directly above Divider Line & Footer */}
        <div className="relative z-20 space-y-1.5 sm:space-y-2">
          <BookCardTopicPills
            bookId={book.id}
            bookTitle={book.title}
            subjects={book.subjects}
            bookshelves={book.bookshelves}
            onTopicClick={onTopicClick}
          />

          <div className="space-y-1.5 sm:space-y-2 pt-1.5 sm:pt-2 border-t border-border">
          {(() => {
            const isInteractiveRating = activeView === 'bookshelf' && !isRestricted;
            const ratingContent = rating ? (
              <StarRating value={rating} readOnly size="sm" showLabel compactOnMobile />
            ) : (
              <span className="font-mono text-[10px] sm:text-[11px] truncate">{formatDownloadCount(book.download_count)} reads</span>
            );
            return (
              <div className="flex items-center justify-between gap-1.5 min-w-0 text-[10px] sm:text-xs text-muted-foreground">
                {isInteractiveRating ? (
                  <button
                    type="button"
                    onClick={handleCoverClick}
                    aria-label={`Click to rate or change reading status for ${book.title}`}
                    className="min-w-0 flex items-center cursor-pointer hover:opacity-80 transition-opacity rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                    title="Click to rate or change reading status"
                  >
                    {ratingContent}
                  </button>
                ) : (
                  <div className="min-w-0 flex items-center">
                    {ratingContent}
                  </div>
                )}
                {isRestricted ? (
                  <BookStatusBadge
                    status="restricted"
                    variant="topline"
                    iconStyle="none"
                    country={country}
                    title={evaluation.reason || `Protected in ${country} under local copyright law`}
                    className="text-[9px] sm:text-[10px] font-medium shrink-0 whitespace-nowrap"
                  />
                ) : isUnavailableOffline ? (
                  <BookStatusBadge
                    status="offline"
                    variant="topline"
                    iconStyle="none"
                    title="Not downloaded for offline reading"
                    testId={`book-card-unavailable-offline-${book.id}`}
                    className="text-[9px] sm:text-[10px] font-medium shrink-0 whitespace-nowrap"
                  />
                ) : (
                  <BookIdCopyChip bookId={book.id} />
                )}
              </div>
            );
          })()}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
            {isRestricted ? (
              <Button
                variant="outline"
                size="chip"
                disabled
                className="w-full opacity-60 cursor-not-allowed text-xs"
                aria-label={`${book.title} is restricted in ${country}`}
                title={evaluation.reason || `Protected by copyright in ${country}`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Restricted</span>
              </Button>
            ) : isUnavailableOffline ? (
              <Button
                variant="outline"
                size="chip"
                disabled
                className="w-full opacity-60 cursor-not-allowed text-xs"
                aria-label={`Read ${book.title} (Unavailable offline)`}
                title="Not downloaded for offline reading"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Offline</span>
              </Button>
            ) : (
              <Button
                as={Link}
                href={ROUTES.READ(book.id)}
                prefetch={false}
                onClick={() => useReaderStore.getState().openReader(book)}
                variant="primary"
                size="chip"
                className="w-full"
                aria-label={`Read ${book.title}`}
                title={`Read ${book.title} in Focus Reader`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Read</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="chip"
              disabled={isRestricted || isUnavailableOffline}
              onClick={() => onDownloadClick?.(book)}
              className={`w-full ${isRestricted || isUnavailableOffline ? 'opacity-60 cursor-not-allowed' : ''}`}
              aria-label={
                isRestricted
                  ? `Download unavailable for ${book.title} in ${country}`
                  : isUnavailableOffline
                  ? `Download unavailable for ${book.title} (Offline)`
                  : `Download options for ${book.title}`
              }
              title={
                isRestricted
                  ? evaluation.reason || `Download unavailable in ${country}`
                  : isUnavailableOffline
                  ? 'Connect to the internet to download this volume'
                  : 'Download options (TXT, HTML, EPUB, Offline)'
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>Get</span>
            </Button>
          </div>
        </div>
      </div>
    </div>

    <RemoveOfflineBookModal
      isOpen={isRemoveOfflineModalOpen}
      bookTitle={book.title}
      onClose={closeRemoveOfflineModal}
      onConfirm={confirmRemoveOfflineBook}
    />

    <RemoveCollectionBookModal
      isOpen={pendingRemoval !== null}
      collectionType={pendingRemoval}
      bookTitle={book.title}
      onClose={() => setPendingRemoval(null)}
      onConfirm={() => {
        if (pendingRemoval === 'favorite') {
          toggleFavorite(book);
        } else if (pendingRemoval === 'bookshelf') {
          toggleSave(book);
        }
        setPendingRemoval(null);
      }}
    />
  </Card>
);
});

BookCard.displayName = 'BookCard';
