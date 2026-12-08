'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useCursorTooltip } from '@/hooks/useCursorTooltip';
import {
  CursorTooltip,
  CopyBookLinkIndicator,
  CopyBookLinkBlock,
} from '@/components/ui/CursorTooltip';
import {
  BookOpen,
  Download,
  Library,
  Heart,
  Sparkles,
  HardDriveDownload,
  Star,
  AlertTriangle,
  Loader2,
  Trash2,
  WifiOff,
  Handshake,
} from 'lucide-react';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';
import type { CatalogBook } from '@/types/book.types';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookRating, useBookshelfStore } from '@/stores/useBookshelfStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useFellowshipStore, resolveBookSymposiumState } from '@/stores/useFellowshipStore';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { CopyrightNoticeBanner } from '@/components/presentation/CopyrightNoticeBanner';
import { OfflineUnavailableNotice } from '@/components/presentation/OfflineUnavailableNotice';
import { StarRating } from '@/components/ui/StarRating';
import { Select } from '@/components/ui/Select';
import { RemoveCollectionBookModal, type CollectionRemovalType } from '@/components/ui/RemoveCollectionBookModal';
import { ShelfBookCoverPreview, type ShelfCoverAura } from './ShelfBookCoverPreview';
import {
  resolveSpineVisualSpec,
  type SpineVisualSpec,
  type SpineLeanDirection,
} from '@/config/spine-styles';
import { formatAuthorNames } from '@/lib/utils';
import { ROUTES } from '@/config/routes';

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
  shelfIndex?: number;
  rowLength?: number;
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

const READING_STATUS_LABELS = {
  want_to_read: 'Want to Read',
  currently_reading: 'Reading',
  finished: 'Finished',
} as const;

export const BookshelfSpine: React.FC<BookshelfSpineProps> = ({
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
  shelfIndex: _shelfIndex,
  rowLength,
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
  const router = useRouter();
  const rating = useBookRating(book.id);
  const setBookRating = useBookshelfStore((s) => s.setBookRating);
  const readingStatus = useBookshelfStore((s) => s.bookStatuses[book.id] ?? null);
  const hasPlacedBookmark = useReaderStore((s) => {
    const pos = s.readingPositions[book.id];
    return Boolean((pos?.bookmarkRow && pos.bookmarkRow > 0) || pos?.bookmarkText);
  });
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
  const [previewAura, setPreviewAura] = useState<ShelfCoverAura | null>(null);

  const handleAuraResolved = useCallback((aura: ShelfCoverAura | null) => {
    setPreviewAura(aura);
  }, []);

  const authorName = book.authors[0]
    ? book.authors[0].name.split(',')[0].trim()
    : 'Anonymous';
  const progressPercent = readingProgress !== undefined ? Math.round(readingProgress) : null;
  const hasSilkRibbon = hasPlacedBookmark || readingStatus === 'currently_reading';
  const isFinished =
    readingStatus === 'finished' || (progressPercent !== null && progressPercent >= 100);
  const hasSymposium = hasActiveSymposium || hasPendingSymposium;

  const {
    mousePos,
    showTooltip,
    hoveredAction,
    setHoveredAction,
    setShowTooltip,
    handleMouseMove,
    handleMouseLeave,
  } = useCursorTooltip<'read' | 'offline' | 'download' | 'symposium' | 'bookshelf' | 'favorite'>({
    initialAction: null,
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

  const fullAuthorName = formatAuthorNames(book.authors) || authorName;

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
      key={book.id}
      className={`group relative spine-lean-outer shrink-0 cursor-pointer select-none focus:outline-hidden origin-bottom mb-0 ${
        isActive ? 'z-30' : isLeaning ? 'z-[5] hover:z-50' : 'z-10 hover:z-50'
      }`}
      style={outerStyle}
      onMouseEnter={() => setHasPreviewActivated(true)}
      onFocus={() => setHasPreviewActivated(true)}
      onClick={() => onSpineClick(book)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSpineClick(book);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`Read ${book.title} by ${authorName}`}
      data-testid={`shelf-book-${book.id}`}
      data-active-spine={isActive ? 'true' : undefined}
      data-leaning={isLeaning ? leanDirection : undefined}
      data-archetype={archetype}
      data-texture={materialTexture}
    >
      {/* Fine-Press Cloth Spine (draws toward viewer on hover along existing lean so inclined spines never jitter) */}
      <div
        data-surface={palette.isLightSurface ? 'light' : 'dark'}
        style={bodyStyle}
        className={`relative w-full h-full rounded-t-[2px] book-spine-surface ${palette.swatchClass} spine-pull-transition spine-lean-body ${spineOriginClass} flex flex-col justify-between px-1.5 pt-2.5 pb-2 sm:px-2 sm:pb-2.5 overflow-hidden ${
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

          <span className="font-serif text-[9px] uppercase tracking-wider [writing-mode:vertical-rl] line-clamp-1 max-h-[46px] text-[color:var(--spine-muted-ink)] shrink-0">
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

      {/* Plumb (0 deg) Hover Floating Card Preview / Quick Actions (Desktop Hover) */}
      <div
        data-testid={`spine-hover-card-${book.id}`}
        className={`absolute ${horizontalPositionClass} bottom-full mb-3 hidden lg:group-hover:flex flex-col w-72 p-3 bg-card rounded-xl shadow-2xl border border-border z-50 text-left pointer-events-auto cursor-default transition-all animate-in fade-in zoom-in-95 duration-150 ring-1 ring-black/10 after:content-[''] after:absolute after:inset-x-0 after:top-full after:h-6`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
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
              <span
                className="text-[10px] uppercase font-mono tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1 font-semibold"
                title={evaluation.reason || `Protected by copyright in ${country}`}
                data-testid={`spine-card-restricted-${book.id}`}
              >
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> Protected ({country})
              </span>
            ) : isUnavailableOffline ? (
              <span
                className="text-[10px] uppercase font-mono tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1 font-semibold"
                title="Not downloaded for offline reading"
                data-testid={`spine-card-offline-unavailable-${book.id}`}
              >
                <WifiOff className="w-2.5 h-2.5 shrink-0" /> Not Downloaded
              </span>
            ) : (
              <span className="text-[10px] uppercase font-mono tracking-wider text-primary flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" /> Public Domain
              </span>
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
              <CopyBookLinkBlock
                bookId={book.id}
                testId={`spine-copy-meta-${book.id}`}
                tooltipText={`${book.title} — by ${fullAuthorName}`}
                ariaLabel={`Copy link to ${book.title} by ${fullAuthorName}`}
                className="rounded-md -mx-1 px-1 py-0.5 mb-1.5 hover:bg-muted/60"
              >
                <h4 className="font-serif font-bold text-foreground group-hover/copy:text-primary transition-colors text-xs line-clamp-2 leading-tight mb-0.5">
                  {book.title}
                </h4>
                <p className="text-[11px] text-muted-foreground flex items-center min-w-0">
                  <span className="truncate">{fullAuthorName}</span>
                  <CopyBookLinkIndicator bookId={book.id} />
                </p>
              </CopyBookLinkBlock>

              <div className="mb-1" onClick={(e) => e.stopPropagation()}>
                <StarRating
                  value={rating}
                  onChange={(newRating) => setBookRating(book.id, newRating)}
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
              reason={evaluation.reason || ruleDescription}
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
                title={evaluation.reason || `Protected by copyright in ${country}`}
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
                  setPendingRemoval('bookshelf');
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
                  setPendingRemoval('favorite');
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
          {cloudBookshelves.length > 1 && onMoveBookToShelf && (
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
                  currentActiveShelfId ||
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
        className="hidden sm:flex"
        testId={`spine-tooltip-${book.id}`}
      >
        {tooltipContent?.icon}
        <span>{tooltipContent?.text}</span>
      </CursorTooltip>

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
};
