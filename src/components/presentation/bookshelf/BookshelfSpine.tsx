'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  Star,
  WifiOff,
  Handshake,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookRating, useBookshelfStore } from '@/stores/useBookshelfStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useFellowshipStore, resolveBookSymposiumState } from '@/stores/useFellowshipStore';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { RemoveCollectionBookModal, type CollectionRemovalType } from '@/components/ui/RemoveCollectionBookModal';
import { BookshelfSpineHoverCard } from './BookshelfSpineHoverCard';
import {
  resolveSpineVisualSpec,
  type SpineVisualSpec,
  type SpineLeanDirection,
} from '@/config/spine-styles';

export interface BookshelfSpineProps {
  book: CatalogBook;
  bookIndex: number;
  readingProgress?: number;
  isSaved: boolean;
  isFavorite: boolean;
  isOffline?: boolean;
  isDownloadingOffline?: boolean;
  onToggleSave: (book: CatalogBook) => void;
  onToggleFavorite: (book: CatalogBook) => void;
  onToggleOffline?: (book: CatalogBook) => void;
  onSpineClick: (book: CatalogBook) => void;
  onBookClick?: (book: CatalogBook) => void;
  onDownloadClick?: (book: CatalogBook) => void;
  onInviteSymposiumClick?: (book: CatalogBook) => void;
  cloudBookshelves?: Bookshelf[];
  cloudBookshelfItems?: BookshelfItem[];
  defaultShelfId?: string;
  currentActiveShelfId?: string;
  userId?: string;
  onMoveBookToShelf?: (bookId: number, targetShelfId: string, userId: string) => Promise<boolean | void>;
  isActive?: boolean;
  rowLength?: number;
  isFirstRow?: boolean;
  spec?: SpineVisualSpec;
  hasTallerLeftNeighbor?: boolean;
  isTallerThanRightNeighbor?: boolean;
  isTallerThanLeftNeighbor?: boolean;
  leanDirection?: SpineLeanDirection;
  leanDegrees?: number;
  leanGapPx?: number;
  microTiltDeg?: number;
  toneVarianceFilter?: string;
}

export const BookshelfSpine: React.FC<BookshelfSpineProps> = React.memo(({
  book,
  bookIndex,
  readingProgress,
  isSaved,
  isFavorite,
  isOffline = false,
  isDownloadingOffline = false,
  onToggleSave,
  onToggleFavorite,
  onToggleOffline,
  onSpineClick,
  onBookClick,
  onDownloadClick,
  onInviteSymposiumClick,
  cloudBookshelves = [],
  cloudBookshelfItems = [],
  defaultShelfId,
  currentActiveShelfId,
  userId,
  onMoveBookToShelf,
  isActive = false,
  rowLength,
  isFirstRow = false,
  spec: specProp,
  hasTallerLeftNeighbor = false,
  isTallerThanRightNeighbor = false,
  isTallerThanLeftNeighbor = false,
  leanDirection = 'none',
  leanDegrees = 0,
  leanGapPx = 0,
  microTiltDeg = 0,
  toneVarianceFilter,
}) => {
  const rating = useBookRating(book.id);
  const setBookRating = useBookshelfStore((s) => s.setBookRating);
  const readingStatus = useBookshelfStore((s) => s.bookStatuses[book.id] ?? null);
  const hasPlacedBookmark = useReaderStore((s) => {
    const pos = s.readingPositions[book.id];
    return Boolean((pos?.bookmarkRow && pos.bookmarkRow > 0) || pos?.bookmarkText);
  });
  const spineTriggerRef = useRef<HTMLDivElement>(null);
  const authUserId = useAuthStore((s) => s.user?.id);
  const symposiums = useFellowshipStore((s) => s.symposiums);
  const { hasActiveSymposium, hasPendingSymposium, companionLabel: symCompanionLabel } = useMemo(
    () => resolveBookSymposiumState(symposiums, book.id, authUserId),
    [symposiums, book.id, authUserId]
  );

  const resolvedSpec = useMemo(() => specProp ?? resolveSpineVisualSpec(book), [specProp, book]);
  const {
    palette,
    archetype,
    materialTexture,
    textureClass,
    textureOffsetPx,
    heightPx,
    widthPx,
    titleLines,
    titleScale,
    formatBadgeLabel,
  } = resolvedSpec;

  const { country, evaluation, isRestricted, ruleDescription } = useBookCopyright(book);
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const isUnavailableOffline = isNetworkOffline && !isOffline;
  const [pendingRemoval, setPendingRemoval] = useState<CollectionRemovalType | null>(null);
  const [hasPreviewActivated, setHasPreviewActivated] = useState(false);

  const authorName = book.authors[0]
    ? book.authors[0].name.split(',')[0].trim()
    : 'Anonymous';
  const progressPercent = readingProgress !== undefined ? Math.round(readingProgress) : null;
  const hasSilkRibbon = hasPlacedBookmark || readingStatus === 'currently_reading';
  const isFinished =
    readingStatus === 'finished' || (progressPercent !== null && progressPercent >= 100);
  const hasSymposium = hasActiveSymposium || hasPendingSymposium;

  const horizontalPositionClass =
    rowLength !== undefined && rowLength > 3 && bookIndex <= 1
      ? 'left-0 translate-x-0'
      : rowLength !== undefined && rowLength > 3 && bookIndex >= rowLength - 2
        ? 'right-0 translate-x-0'
        : 'left-1/2 -translate-x-1/2';

  const titleClampClass =
    titleLines === 2 ? 'line-clamp-2 max-h-[124px] leading-tight' : 'line-clamp-1 max-h-[128px] truncate';

  const titleScaleClass =
    titleScale === 'pocket'
      ? 'text-[11px] sm:text-[11.5px] font-medium tracking-[0.04em]'
      : titleScale === 'folio'
        ? 'text-xs sm:text-[14px] font-semibold tracking-[0.02em]'
        : 'text-xs sm:text-[13px] font-semibold tracking-wide';

  const topPillTone = palette.isLightSurface
    ? 'bg-amber-700/12 border-amber-800/25 text-amber-900'
    : 'bg-amber-300/15 border-amber-200/35 text-amber-100';

  const topAlertIconTone = palette.isLightSurface ? 'text-amber-800' : 'text-amber-200';

  const isLeaning = leanDirection !== 'none';
  const spineOriginClass =
    leanDirection === 'left'
      ? 'origin-bottom-left'
      : leanDirection === 'right'
        ? 'origin-bottom-right'
        : 'origin-bottom';

  const outerStyle: React.CSSProperties & Record<string, string | undefined> = {
    height: `${heightPx}px`,
    width: `${widthPx}px`,
    '--spine-lean-ml': leanDirection === 'left' && leanGapPx > 0 ? `${leanGapPx}px` : undefined,
    '--spine-lean-mr': leanDirection === 'right' && leanGapPx > 0 ? `${leanGapPx}px` : undefined,
  };

  const resolvedBodyDeg = isActive
    ? '0deg'
    : leanDirection === 'left'
      ? `-${leanDegrees}deg`
      : leanDirection === 'right'
        ? `${leanDegrees}deg`
        : microTiltDeg !== 0
          ? `${microTiltDeg}deg`
          : '0deg';

  const bodyStyle: React.CSSProperties & Record<string, string | undefined> = {
    '--spine-lean-deg': resolvedBodyDeg,
    filter:
      !isRestricted && !isUnavailableOffline && toneVarianceFilter ? toneVarianceFilter : undefined,
  };

  return (
    <div
      className={`group relative spine-lean-outer shrink-0 select-none origin-bottom mb-0 ${
        isActive
          ? 'z-30 focus-within:z-50'
          : isLeaning
            ? 'z-[5] hover:z-50 focus-within:z-50'
            : 'z-10 hover:z-50 focus-within:z-50'
      }`}
      style={outerStyle}
      onMouseEnter={() => setHasPreviewActivated(true)}
      onFocus={() => setHasPreviewActivated(true)}
      data-testid={`shelf-book-${book.id}`}
      data-active-spine={isActive ? 'true' : undefined}
      data-leaning={isLeaning ? leanDirection : undefined}
      data-archetype={archetype}
      data-texture={materialTexture}
    >
      {/* Fine-Press Cloth Spine (draws toward viewer on hover along existing lean so inclined spines never jitter) */}
      <div
        ref={spineTriggerRef}
        role="button"
        tabIndex={0}
        data-spine-trigger="true"
        onClick={() => onSpineClick(book)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSpineClick(book);
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            const row = e.currentTarget.closest('[data-testid^="shelf-items-row-"]');
            if (!row) return;
            const triggers = Array.from(
              row.querySelectorAll<HTMLElement>('[data-spine-trigger="true"]')
            );
            const idx = triggers.indexOf(e.currentTarget);
            if (idx === -1) return;
            const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
            if (nextIdx >= 0 && nextIdx < triggers.length) {
              e.preventDefault();
              triggers[nextIdx].focus();
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.blur();
          }
        }}
        aria-label={`Read ${book.title} by ${authorName}`}
        data-surface={palette.isLightSurface ? 'light' : 'dark'}
        style={bodyStyle}
        className={`relative w-full h-full rounded-t-[2px] book-spine-surface ${palette.swatchClass} spine-pull-transition spine-lean-body ${spineOriginClass} flex flex-col justify-between px-1.5 pt-2.5 pb-2 sm:px-2 sm:pb-2.5 overflow-hidden cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
          isActive
            ? '-translate-y-1 scale-[1.07] rotate-0 shadow-[inset_0_1px_0_rgba(255,252,245,0.22),0_24px_38px_-6px_rgba(20,15,11,0.48),0_8px_16px_-4px_rgba(20,15,11,0.28)] z-30'
            : 'translate-y-0 scale-100 shadow-sm lg:group-hover:-translate-y-1 lg:group-hover:scale-[1.07] lg:group-hover:shadow-[inset_0_1px_0_rgba(255,252,245,0.22),0_24px_38px_-6px_rgba(20,15,11,0.48),0_8px_16px_-4px_rgba(20,15,11,0.28)]'
        } ${
          isRestricted || isUnavailableOffline
            ? 'opacity-70 grayscale-[35%] group-hover:opacity-95 group-hover:grayscale-0 ring-1 ring-amber-600/40'
            : ''
        }`}
      >
        {/* Top Hardcover Board Bevel & Classic Woven Silk Headband */}
        <div
          aria-hidden="true"
          className="spine-crown-bevel absolute top-0 inset-x-0 pointer-events-none z-15"
        />
        {archetype === 'classic-rule' && (
          <div
            aria-hidden="true"
            className="spine-woven-headband absolute top-[2.5px] inset-x-0 pointer-events-none z-15"
          />
        )}

        {/* Matte Hinge Roll-Off & Genre-Driven Material Texture */}
        <div className="absolute inset-0 rounded-t-[2px] book-spine-convex pointer-events-none z-10" />
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-t-[2px] ${textureClass} pointer-events-none z-10`}
          style={{ backgroundPosition: `${textureOffsetPx}px ${(textureOffsetPx * 2) % 24}px` }}
        />

        {/* Quarter-Bound Tonal Lower Cloth Cap */}
        {archetype === 'quarter-bound' && (
          <div
            aria-hidden="true"
            className="spine-quarter-band absolute bottom-0 inset-x-0 pointer-events-none z-10"
          />
        )}

        {/* Directional Cast Shadow from Taller Left Neighbor */}
        {hasTallerLeftNeighbor && leanDirection === 'none' && (
          <div
            aria-hidden="true"
            className="spine-neighbor-shadow absolute inset-y-0 left-0 pointer-events-none z-15"
          />
        )}

        {/* Subtle Exposed Right & Left Cover-Board / Page-Block Depth Slivers on Taller Volumes */}
        {isTallerThanRightNeighbor && leanDirection !== 'right' && (
          <div
            aria-hidden="true"
            className="spine-board-edge absolute inset-y-0 right-0 pointer-events-none z-15"
          />
        )}
        {isTallerThanLeftNeighbor && leanDirection !== 'left' && (
          <div
            aria-hidden="true"
            className="spine-board-edge-left absolute inset-y-0 left-0 pointer-events-none z-15"
          />
        )}

        {/* Blind-Debossed Head Hinge Groove & Priority Badges */}
        <div className="w-full flex flex-col items-center gap-1 pt-0.5 shrink-0 z-20">
          <div className="w-full flex flex-col gap-[3px]" aria-hidden="true">
            <div className="book-spine-groove w-full" />
            {archetype === 'debossed-groove' && <div className="book-spine-groove w-full" />}
          </div>

          {isRestricted ? (
            <div
              className={`flex items-center justify-center gap-0.5 px-1 py-[1px] rounded border text-[8px] font-mono mt-0.5 ${topPillTone}`}
              title={`Protected by copyright in ${country}`}
              data-testid={`spine-restricted-badge-${book.id}`}
            >
              <AlertTriangle className={`w-2 h-2 shrink-0 ${topAlertIconTone}`} />
              <span className="truncate">{country}</span>
            </div>
          ) : isUnavailableOffline ? (
            <div
              className={`flex items-center justify-center gap-0.5 px-1 py-[1px] rounded border text-[8px] font-mono mt-0.5 ${topPillTone}`}
              title="Not downloaded for offline reading"
              data-testid={`spine-offline-unavailable-badge-${book.id}`}
            >
              <WifiOff className={`w-2 h-2 shrink-0 ${topAlertIconTone}`} />
              <span className="truncate">OFF</span>
            </div>
          ) : hasSymposium ? (
            <div
              className={`flex items-center justify-center px-1 py-[1px] rounded border mt-0.5 ${topPillTone}`}
              title={
                hasActiveSymposium && symCompanionLabel
                  ? `In Symposium with ${symCompanionLabel}`
                  : symCompanionLabel
                    ? `Symposium Pact Pending (${symCompanionLabel})`
                    : 'Symposium Session'
              }
              data-testid={`spine-symposium-badge-${book.id}`}
            >
              <Handshake className={`w-2.5 h-2.5 shrink-0 ${topAlertIconTone}`} />
            </div>
          ) : null}
        </div>

        {/* Quiet Editorial Rating Stamp */}
        {rating && (
          <div
            className="flex items-center justify-center gap-0.5 mb-0.5 z-20 shrink-0"
            title={`Rated ${rating}/5 stars`}
          >
            <Star
              className={`w-2.5 h-2.5 ${
                palette.isLightSurface
                  ? 'fill-amber-700 text-amber-800'
                  : 'fill-amber-300 text-amber-300'
              }`}
            />
            <span className="font-mono text-[9px] font-bold text-[color:var(--spine-muted-ink)]">
              {rating}
            </span>
          </div>
        )}

        {/* Top-to-Bottom Vertical Editorial Title & Author Typography (No Volume Numerals) */}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-1.5 overflow-hidden my-1 z-20 w-full">
          <span
            className={`font-serif ${titleScaleClass} [writing-mode:vertical-rl] text-[color:var(--spine-ink)] ${titleClampClass}`}
          >
            {book.title}
          </span>

          {archetype === 'classic-rule' && (
            <div
              aria-hidden="true"
              className="w-3 h-px bg-[color:var(--spine-rule)] shrink-0"
            />
          )}

          <span className="font-serif text-[10px] uppercase tracking-wider [writing-mode:vertical-rl] line-clamp-1 max-h-[46px] text-[color:var(--spine-muted-ink)] shrink-0">
            {authorName}
          </span>
        </div>

        {/* Tail Hinge Groove & Recessed Archival Colophon Pips */}
        <div className="w-full flex flex-col items-center gap-1 pt-1 shrink-0 z-20 relative">
          <div className="w-full flex flex-col gap-[3px]" aria-hidden="true">
            <div className="book-spine-groove w-full" />
            {archetype === 'debossed-groove' && <div className="book-spine-groove w-full" />}
          </div>

          <div className="flex items-center justify-center gap-1 min-h-[7px] pt-0.5">
            {isOffline && (
              <span
                aria-hidden="true"
                data-testid={`spine-offline-dot-${book.id}`}
                className={`w-[5px] h-[5px] rounded-full ring-1 ${
                  palette.isLightSurface
                    ? 'bg-emerald-700/80 ring-emerald-900/20'
                    : 'bg-emerald-400/80 ring-emerald-200/25'
                }`}
              />
            )}
            {isFavorite && (
              <span
                aria-hidden="true"
                data-testid={`spine-favorite-dot-${book.id}`}
                className={`w-[5px] h-[5px] rounded-full ring-1 ${
                  palette.isLightSurface
                    ? 'bg-rose-700/75 ring-rose-900/20'
                    : 'bg-rose-400/80 ring-rose-200/25'
                }`}
              />
            )}
            {isFinished && (
              <span
                aria-hidden="true"
                data-testid={`spine-finished-dot-${book.id}`}
                className={`w-[5px] h-[5px] rounded-full ring-1 ${
                  palette.isLightSurface
                    ? 'bg-amber-700/80 ring-amber-900/20'
                    : 'bg-amber-300/85 ring-amber-100/25'
                }`}
              />
            )}
            {!isOffline && !isFavorite && !isFinished && (
              <div className="w-[5px] h-[5px] border border-[color:var(--spine-rule)]" />
            )}
          </div>
        </div>

        {/* Restrained Archival Silk Bookmark Ribbon (strictly active Bookmark or Currently Reading) */}
        {hasSilkRibbon && (
          <svg
            aria-hidden="true"
            data-testid={`spine-bookmark-ribbon-${book.id}`}
            viewBox="0 0 12 20"
            className={`absolute bottom-0 right-1.5 z-25 w-2 h-3.5 pointer-events-none ${
              palette.isLightSurface ? 'text-[#7c3518]/90' : 'text-amber-300/90'
            }`}
            fill="currentColor"
          >
            <path d="M0 0 H12 V20 L6 15 L0 20 Z" />
          </svg>
        )}

        {/* Clean Minimal Reading Progress Hairline */}
        {progressPercent !== null && progressPercent > 0 && (
          <div
            aria-hidden="true"
            data-testid={`spine-progress-bar-${book.id}`}
            className={`absolute bottom-0 left-0 h-[2px] z-30 pointer-events-none ${
              palette.isLightSurface ? 'bg-[#7c3518]/85' : 'bg-amber-300/85'
            }`}
            style={{ width: `${Math.min(100, Math.max(8, progressPercent))}%` }}
          />
        )}
      </div>

      {/* Unconditionally mounted floating desktop hover/focus quick-actions card */}
      <BookshelfSpineHoverCard
        book={book}
        fallbackAuthorName={authorName}
        horizontalPositionClass={horizontalPositionClass}
        isFirstRow={isFirstRow}
        onEscapeDismiss={() => {
          if (spineTriggerRef.current) {
            spineTriggerRef.current.focus();
            spineTriggerRef.current.blur();
          }
        }}
        formatBadgeLabel={formatBadgeLabel ?? undefined}
        progressPercent={progressPercent}
        rating={rating}
        readingStatus={readingStatus}
        country={country}
        isRestricted={isRestricted}
        evaluationReason={evaluation.reason}
        ruleDescription={ruleDescription}
        isOffline={isOffline}
        isDownloadingOffline={isDownloadingOffline}
        isUnavailableOffline={isUnavailableOffline}
        isNetworkOffline={isNetworkOffline}
        isSaved={isSaved}
        isFavorite={isFavorite}
        hasSymposium={hasSymposium}
        hasActiveSymposium={hasActiveSymposium}
        hasPendingSymposium={hasPendingSymposium}
        symCompanionLabel={symCompanionLabel}
        hasPreviewActivated={hasPreviewActivated}
        cloudBookshelves={cloudBookshelves}
        cloudBookshelfItems={cloudBookshelfItems}
        defaultShelfId={defaultShelfId}
        currentActiveShelfId={currentActiveShelfId}
        userId={userId}
        onSetBookRating={setBookRating}
        onBookClick={onBookClick}
        onDownloadClick={onDownloadClick}
        onInviteSymposiumClick={onInviteSymposiumClick}
        onToggleOffline={onToggleOffline}
        onToggleSave={onToggleSave}
        onToggleFavorite={onToggleFavorite}
        onRequestRemoval={setPendingRemoval}
        onMoveBookToShelf={onMoveBookToShelf}
      />

      <RemoveCollectionBookModal
        isOpen={pendingRemoval !== null}
        collectionType={pendingRemoval}
        bookTitle={book.title}
        onClose={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval === 'favorite') {
            onToggleFavorite(book);
          } else if (pendingRemoval === 'bookshelf') {
            onToggleSave(book);
          }
          setPendingRemoval(null);
        }}
      />
    </div>
  );
});

BookshelfSpine.displayName = 'BookshelfSpine';
