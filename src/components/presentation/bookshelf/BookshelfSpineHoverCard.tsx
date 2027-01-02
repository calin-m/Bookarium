'use client';

import React, { useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCursorTooltip } from '@/hooks/useCursorTooltip';
import {
  CursorTooltip,
  CopyBookLinkButton,
} from '@/components/ui/CursorTooltip';
import { BookStatusBadge } from '@/components/presentation/BookStatusBadge';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';
import {
  BookOpen,
  Download,
  Library,
  Heart,
  HardDriveDownload,
  Loader2,
  Trash2,
  Handshake,
} from 'lucide-react';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';
import type { CatalogBook } from '@/types/book.types';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import type { CollectionRemovalType } from '@/components/ui/RemoveCollectionBookModal';
import { useReaderStore } from '@/stores/useReaderStore';
import { CopyrightNoticeBanner } from '@/components/presentation/CopyrightNoticeBanner';
import { OfflineUnavailableNotice } from '@/components/presentation/OfflineUnavailableNotice';
import { StarRating } from '@/components/ui/StarRating';
import { Select } from '@/components/ui/Select';
import { ShelfBookCoverPreview, type ShelfCoverAura } from './ShelfBookCoverPreview';
import { formatAuthorNames } from '@/lib/utils';
import { ROUTES } from '@/config/routes';

const READING_STATUS_LABELS = {
  want_to_read: 'Want to Read',
  currently_reading: 'Reading',
  finished: 'Finished',
} as const;

export interface BookshelfSpineHoverCardProps {
  book: CatalogBook;
  fallbackAuthorName: string;
  horizontalPositionClass: string;
  isFirstRow?: boolean;
  onEscapeDismiss?: () => void;
  formatBadgeLabel?: string;
  progressPercent: number | null;
  rating: number | null;
  readingStatus: keyof typeof READING_STATUS_LABELS | null;
  country: string;
  isRestricted: boolean;
  evaluationReason?: string;
  ruleDescription: string;
  isOffline: boolean;
  isDownloadingOffline: boolean;
  isUnavailableOffline: boolean;
  isNetworkOffline: boolean;
  isSaved: boolean;
  isFavorite: boolean;
  hasSymposium: boolean;
  hasActiveSymposium: boolean;
  hasPendingSymposium: boolean;
  symCompanionLabel?: string | null;
  hasPreviewActivated: boolean;
  cloudBookshelves: Bookshelf[];
  cloudBookshelfItems: BookshelfItem[];
  defaultShelfId?: string;
  currentActiveShelfId?: string;
  userId?: string;
  onSetBookRating: (bookId: number, rating: number | null) => void;
  onBookClick?: (book: CatalogBook) => void;
  onDownloadClick?: (book: CatalogBook) => void;
  onInviteSymposiumClick?: (book: CatalogBook) => void;
  onToggleOffline?: (book: CatalogBook) => void;
  onToggleSave: (book: CatalogBook) => void;
  onToggleFavorite: (book: CatalogBook) => void;
  onRequestRemoval: (type: CollectionRemovalType) => void;
  onMoveBookToShelf?: (bookId: number, targetShelfId: string, userId: string) => Promise<boolean | void>;
}

/**
 * Unconditionally mounted sibling desktop hover/focus floating quick-actions card for `BookshelfSpine`.
 * Keeps `ShelfBookCoverPreview` lazy behind `hasPreviewActivated` while guaranteeing accessible keyboard
 * and quick-action controls outside the spine button DOM element.
 */
export const BookshelfSpineHoverCard: React.FC<BookshelfSpineHoverCardProps> = React.memo(({
  book,
  fallbackAuthorName,
  horizontalPositionClass,
  isFirstRow = false,
  onEscapeDismiss,
  formatBadgeLabel,
  progressPercent,
  rating,
  readingStatus,
  country,
  isRestricted,
  evaluationReason,
  ruleDescription,
  isOffline,
  isDownloadingOffline,
  isUnavailableOffline,
  isNetworkOffline,
  isSaved,
  isFavorite,
  hasSymposium,
  hasActiveSymposium,
  hasPendingSymposium,
  symCompanionLabel,
  hasPreviewActivated,
  cloudBookshelves,
  cloudBookshelfItems,
  defaultShelfId,
  currentActiveShelfId,
  userId,
  onSetBookRating,
  onBookClick,
  onDownloadClick,
  onInviteSymposiumClick,
  onToggleOffline,
  onToggleSave,
  onToggleFavorite,
  onRequestRemoval,
  onMoveBookToShelf,
}) => {
  const router = useRouter();
  const [previewAura, setPreviewAura] = useState<ShelfCoverAura | null>(null);

  const handleAuraResolved = useCallback((aura: ShelfCoverAura | null) => {
    setPreviewAura(aura);
  }, []);

  const {
    mousePos,
    showTooltip,
    hoveredAction,
    setHoveredAction,
    setShowTooltip,
    tooltipRef,
    handleMouseMove,
    handleMouseLeave,
  } = useCursorTooltip<'read' | 'offline' | 'download' | 'symposium' | 'bookshelf' | 'favorite'>({
    initialAction: null,
    imperativePositioning: true,
  });

  const tooltipContent = useMemo(() => {
    switch (hoveredAction) {
      case 'read':
        return {
          icon: <BookOpen className="w-3 h-3 text-primary shrink-0" />,
          text: isRestricted ? `Restricted in ${country}` : isUnavailableOffline ? 'Unavailable Offline' : 'Open Reader',
        };
      case 'offline':
        return {
          icon: isDownloadingOffline ? (
            <Loader2 className="w-3 h-3 text-primary animate-spin motion-reduce:animate-none shrink-0" />
          ) : isOffline ? (
            <Trash2 className="w-3 h-3 text-destructive shrink-0" />
          ) : (
            <HardDriveDownload className="w-3 h-3 text-emerald-500 shrink-0" />
          ),
          text: isRestricted
            ? `Protected in ${country}`
            : isUnavailableOffline
              ? 'Unavailable Offline'
              : isDownloadingOffline
                ? 'Saving for Offline...'
                : isOffline
                  ? 'Remove Offline Copy'
                  : 'Save for Offline Reading',
        };
      case 'download':
        return {
          icon: <Download className="w-3 h-3 text-primary shrink-0" />,
          text: isRestricted
            ? `Protected in ${country}`
            : isUnavailableOffline
              ? 'Unavailable Offline'
              : 'Download Formats (TXT, HTML, EPUB, Offline)',
        };
      case 'symposium':
        return {
          icon: <Handshake className="w-3 h-3 text-amber-500 shrink-0" />,
          text: isNetworkOffline
            ? 'Connect to invite a Fellow'
            : hasActiveSymposium && symCompanionLabel
              ? `In Symposium with ${symCompanionLabel}`
              : hasPendingSymposium && symCompanionLabel
                ? `Symposium Pending (${symCompanionLabel})`
                : 'Invite Fellow to Symposium',
        };
      case 'bookshelf':
        return {
          icon: <Library className="w-3 h-3 text-primary shrink-0" />,
          text: isSaved ? 'Remove from Bookshelf' : 'Save to Bookshelf',
        };
      case 'favorite':
        return {
          icon: <Heart className={`w-3 h-3 text-destructive shrink-0 ${isFavorite ? 'fill-current' : ''}`} />,
          text: isFavorite ? 'Remove from Favorites' : 'Add to Favorites',
        };
      default:
        return null;
    }
  }, [
    hoveredAction,
    isOffline,
    isDownloadingOffline,
    isSaved,
    isFavorite,
    country,
    isRestricted,
    isUnavailableOffline,
    isNetworkOffline,
    hasActiveSymposium,
    hasPendingSymposium,
    symCompanionLabel,
  ]);

  const fullAuthorName = formatAuthorNames(book.authors) || fallbackAuthorName;

  return (
    <>
      {/* Plumb (0 deg) Hover Floating Card Preview / Quick Actions (Desktop Hover & Focus) */}
      <div
        data-testid={`spine-hover-card-${book.id}`}
        className={`absolute ${horizontalPositionClass} ${
          isFirstRow
            ? "top-full mt-3 after:content-[''] after:absolute after:inset-x-0 after:bottom-full after:h-6"
            : "bottom-full mb-3 after:content-[''] after:absolute after:inset-x-0 after:top-full after:h-6"
        } hidden lg:group-hover:flex lg:group-focus-within:flex flex-col w-72 p-3 bg-card rounded-xl shadow-2xl border border-border z-50 text-left pointer-events-auto cursor-default transition-all animate-in fade-in zoom-in-95 duration-150 ring-1 ring-black/10`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onEscapeDismiss?.();
            return;
          }
          e.stopPropagation();
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {/* Subtle Cover-Derived Aura Backdrop Layer */}
        <span
          aria-hidden="true"
          style={previewAura?.cssVars}
          className={`pointer-events-none absolute inset-0 z-0 rounded-[inherit] overflow-hidden transition-opacity duration-500 motion-reduce:transition-none ${
            previewAura ? 'opacity-80' : 'opacity-0'
          }`}
        >
          <span
            className="block h-full w-full bookmark-card-cover-aura"
            style={{ opacity: previewAura?.intensity ?? 0 }}
          />
        </span>

        <div className="relative z-10 flex flex-col">
          <div className="flex items-start justify-between gap-1.5 mb-2">
            {isRestricted ? (
              <BookStatusBadge
                status="restricted"
                variant="topline"
                country={country}
                title={evaluationReason || `Protected by copyright in ${country}`}
                testId={`spine-card-restricted-${book.id}`}
              />
            ) : isUnavailableOffline ? (
              <BookStatusBadge
                status="offline"
                variant="topline"
                title="Not downloaded for offline reading"
                testId={`spine-card-offline-unavailable-${book.id}`}
              />
            ) : (
              <BookStatusBadge status="public-domain" variant="topline" />
            )}
            <div className="flex items-center gap-1.5 shrink-0">
              {formatBadgeLabel && (
                <span className="text-[9px] font-mono font-semibold uppercase px-1.5 py-[1px] rounded bg-muted/80 text-muted-foreground border border-border">
                  {formatBadgeLabel}
                </span>
              )}
              {progressPercent !== null && (
                <span className="text-[10px] font-medium text-muted-foreground">
                  {progressPercent}% read
                </span>
              )}
            </div>
          </div>

          {/* Side-by-side Cover Thumbnail + Title/Author + Rating */}
          <div className="flex items-start gap-2.5 mb-2">
            {hasPreviewActivated ? (
              <ShelfBookCoverPreview
                book={book}
                isOffline={isOffline}
                isRestricted={isRestricted}
                isUnavailableOffline={isUnavailableOffline}
                country={country}
                size="sm"
                onAuraResolved={handleAuraResolved}
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-14 h-[84px] shrink-0 rounded bg-muted/50 border border-border/60"
              />
            )}

            <div className="flex-1 min-w-0">
              <div className="rounded-md -mx-1 px-1 py-0.5 mb-1.5">
                <h4 className="font-serif font-bold text-foreground text-xs line-clamp-2 leading-tight mb-0.5" title={book.title}>
                  {!isNetworkOffline ? (
                    <Link
                      href={ROUTES.COMPENDIUM_BOOK(book.id)}
                      prefetch={false}
                      title={book.title}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                    >
                      {book.title}
                    </Link>
                  ) : (
                    <span>{book.title}</span>
                  )}
                </h4>
                <div className="text-[11px] text-muted-foreground flex items-center min-w-0 gap-0.5">
                  <p className="truncate min-w-0" title={fullAuthorName}>
                    <CompendiumAuthorLinks
                      authors={book.authors}
                      isOffline={isNetworkOffline}
                      fallbackLabel={fallbackAuthorName}
                    />
                  </p>
                  <CopyBookLinkButton
                    bookId={book.id}
                    title={book.title}
                    author={fullAuthorName}
                    testId={`spine-copy-meta-${book.id}`}
                  />
                </div>
              </div>

              <div className="mb-1" onClick={(e) => e.stopPropagation()}>
                <StarRating
                  value={rating}
                  onChange={(newRating) => onSetBookRating(book.id, newRating)}
                  size="sm"
                  showLabel
                />
              </div>

              {readingStatus && (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded text-[9px] font-mono uppercase tracking-wider bg-muted/70 text-foreground/80 border border-border">
                  {READING_STATUS_LABELS[readingStatus]}
                </span>
              )}
            </div>
          </div>

          {isRestricted ? (
            <CopyrightNoticeBanner
              variant="dense"
              country={country}
              reason={evaluationReason || ruleDescription}
              descriptionClassName="line-clamp-2"
              testId={`spine-restricted-banner-${book.id}`}
              className="mb-2"
            />
          ) : isUnavailableOffline ? (
            <OfflineUnavailableNotice
              variant="dense"
              testId={`spine-offline-unavailable-banner-${book.id}`}
              className="mb-2"
            />
          ) : null}

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1.5 pt-2 border-t border-border">
            {isRestricted ? (
              <button
                type="button"
                disabled
                className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-lg border border-border bg-muted/50 text-muted-foreground text-[11px] font-medium opacity-60 cursor-not-allowed"
                title={evaluationReason || `Protected by copyright in ${country}`}
                aria-label={`${book.title} is restricted in ${country}`}
              >
                <BookOpen className="w-3 h-3" />
                <span>Restricted</span>
              </button>
            ) : isUnavailableOffline ? (
              <button
                type="button"
                disabled
                className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-lg border border-border bg-muted/50 text-muted-foreground text-[11px] font-medium opacity-60 cursor-not-allowed"
                title="Not downloaded for offline reading"
                aria-label={`Open reader for ${book.title} (Unavailable offline)`}
              >
                <BookOpen className="w-3 h-3" />
                <span>Offline</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  useReaderStore.getState().openReader(book);
                  if (onBookClick) onBookClick(book);
                  else router.push(ROUTES.READ(book.id));
                }}
                onMouseEnter={() => {
                  setHoveredAction('read');
                  setShowTooltip(true);
                }}
                onMouseLeave={() => {
                  setShowTooltip(false);
                  setHoveredAction(null);
                }}
                className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-primary hover:opacity-90 text-primary-foreground text-[11px] font-medium transition-opacity cursor-pointer"
                aria-label={`Open reader for ${book.title}`}
              >
                <BookOpen className="w-3 h-3" />
                <span>Read</span>
              </button>
            )}

            <OfflineToggleIconButton
              variant="spine"
              isOffline={isOffline}
              isDownloading={isDownloadingOffline}
              isUnavailableOffline={isUnavailableOffline}
              isRestricted={isRestricted}
              restrictedTitle={`Offline storage unavailable for protected titles in ${country}`}
              restrictedAriaLabel={`Offline storage unavailable for ${book.title}`}
              stopPropagation={true}
              onClick={() => onToggleOffline?.(book)}
              onMouseEnter={() => {
                setHoveredAction('offline');
                setShowTooltip(true);
              }}
              onMouseLeave={() => {
                setShowTooltip(false);
                setHoveredAction(null);
              }}
              ariaLabel={
                isDownloadingOffline
                  ? `Downloading ${book.title} for offline reading`
                  : isOffline
                    ? `Remove offline copy of ${book.title}`
                    : `Download ${book.title} for offline reading`
              }
            />

            <button
              type="button"
              disabled={isRestricted || isUnavailableOffline}
              onClick={(e) => {
                e.stopPropagation();
                if (onDownloadClick) onDownloadClick(book);
              }}
              onMouseEnter={() => {
                setHoveredAction('download');
                setShowTooltip(true);
              }}
              onMouseLeave={() => {
                setShowTooltip(false);
                setHoveredAction(null);
              }}
              className={`p-1 rounded-lg border border-border transition-colors flex items-center justify-center ${
                isRestricted || isUnavailableOffline
                  ? 'text-muted-foreground/50 opacity-50 cursor-not-allowed'
                  : 'hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer'
              }`}
              title={
                isRestricted
                  ? `Download unavailable in ${country}`
                  : isUnavailableOffline
                    ? 'Connect to the internet to download formats'
                    : 'Download Formats (TXT, HTML, EPUB, Offline)'
              }
              aria-label={`Download formats for ${book.title}`}
            >
              <Download className="w-3 h-3" />
            </button>

            {onInviteSymposiumClick && !isRestricted && book.content_format !== 'none' && (
              <button
                type="button"
                disabled={isNetworkOffline}
                data-testid={`spine-hover-symposium-btn-${book.id}`}
                data-symposium-state={
                  hasActiveSymposium ? 'active' : hasPendingSymposium ? 'pending' : 'none'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onInviteSymposiumClick(book);
                }}
                onMouseEnter={() => {
                  setHoveredAction('symposium');
                  setShowTooltip(true);
                }}
                onMouseLeave={() => {
                  setShowTooltip(false);
                  setHoveredAction(null);
                }}
                className={`p-1 rounded-lg border transition-colors flex items-center justify-center ${
                  isNetworkOffline
                    ? 'border-border text-muted-foreground/50 opacity-50 cursor-not-allowed'
                    : hasSymposium
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 sepia:text-amber-300 hover:bg-amber-500/20 cursor-pointer'
                      : 'border-border hover:bg-muted text-muted-foreground hover:text-primary cursor-pointer'
                }`}
                aria-label={
                  hasActiveSymposium && symCompanionLabel
                    ? `Symposium on ${book.title} with ${symCompanionLabel}`
                    : hasPendingSymposium && symCompanionLabel
                      ? `Symposium Pact Pending on ${book.title} with ${symCompanionLabel}`
                      : `Invite Fellow to Symposium on ${book.title}`
                }
              >
                <Handshake className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isSaved) {
                  onRequestRemoval('bookshelf');
                } else {
                  onToggleSave(book);
                }
              }}
              onMouseEnter={() => {
                setHoveredAction('bookshelf');
                setShowTooltip(true);
              }}
              onMouseLeave={() => {
                setShowTooltip(false);
                setHoveredAction(null);
              }}
              className={`p-1 rounded-lg border transition-colors flex items-center justify-center cursor-pointer ${
                isSaved
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border hover:bg-muted text-muted-foreground hover:text-foreground'
              }`}
              aria-label={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
            >
              <Library className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isFavorite) {
                  onRequestRemoval('favorite');
                } else {
                  onToggleFavorite(book);
                }
              }}
              onMouseEnter={() => {
                setHoveredAction('favorite');
                setShowTooltip(true);
              }}
              onMouseLeave={() => {
                setShowTooltip(false);
                setHoveredAction(null);
              }}
              className={`p-1 rounded-lg border transition-colors flex items-center justify-center cursor-pointer ${
                isFavorite
                  ? 'border-destructive bg-destructive/10 text-destructive'
                  : 'border-border hover:bg-muted text-muted-foreground hover:text-foreground'
              }`}
              aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Heart className={`w-3 h-3 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Move to Shelf selector for multi-shelf users */}
          {cloudBookshelves.length > 1 && onMoveBookToShelf && isSaved && (
            <div
              className="pt-2 mt-2 border-t border-border flex items-center justify-between gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[10px] font-mono text-muted-foreground">Shelf:</span>
              <Select
                aria-label={`Move ${book.title} to shelf`}
                value={
                  cloudBookshelfItems.find((i) => i.book_id === book.id)?.bookshelf_id ||
                  defaultShelfId ||
                  (cloudBookshelves.some((s) => s.id === currentActiveShelfId)
                    ? currentActiveShelfId
                    : '') ||
                  ''
                }
                onChange={async (e) => {
                  const targetShelfId = e.target.value;
                  if (targetShelfId) {
                    await onMoveBookToShelf(book.id, targetShelfId, userId || '');
                  }
                }}
                className="text-base sm:text-[10px] font-mono bg-card text-foreground border border-border rounded px-1.5 py-0.5 max-w-[160px] truncate hover:border-primary transition-colors focus:outline-hidden"
              >
                {cloudBookshelves.map((shelf) => (
                  <option key={shelf.id} value={shelf.id}>
                    {shelf.is_default ? 'General (All)' : shelf.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </div>

      {/* Unconstrained Portal Cursor Tooltip (Follows cursor at 12px offset, identical to BookCard) */}
      <CursorTooltip
        isVisible={showTooltip && Boolean(tooltipContent)}
        mousePos={mousePos}
        tooltipRef={tooltipRef}
        className="hidden sm:flex"
        testId={`spine-tooltip-${book.id}`}
      >
        {tooltipContent?.icon}
        <span>{tooltipContent?.text}</span>
      </CursorTooltip>
    </>
  );
});

BookshelfSpineHoverCard.displayName = 'BookshelfSpineHoverCard';
