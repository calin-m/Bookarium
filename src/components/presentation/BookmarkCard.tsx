'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Trash2, Bookmark as BookmarkIcon, RotateCcw, Lock, AlertTriangle, Handshake, WifiOff, Heart, Library, Download } from 'lucide-react';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';
import type { ActiveReadingVolume, LedgerItemStatus, CatalogBook, Book } from '@/types/book.types';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import {
  CopyBookLinkIndicator,
  handleCopyBookLinkClick,
} from '@/components/ui/CursorTooltip';
import { OfflineUnavailableNotice } from '@/components/presentation/OfflineUnavailableNotice';
import { RemoveCollectionBookModal, type CollectionRemovalType } from '@/components/ui/RemoveCollectionBookModal';
import { ROUTES } from '@/config/routes';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfStore, useIsBookSaved, useIsBookFavorite } from '@/stores/useBookshelfStore';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  useFellowshipStore,
  resolveBookSymposiumState,
} from '@/stores/useFellowshipStore';
import { toCatalogBook } from '@/lib/adapters/book.adapter';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useOfflineCoverImage } from '@/hooks/useOfflineCoverImage';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useCoverPalette } from '@/hooks/useCoverPalette';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import { formatAuthorName, formatAuthorNames, formatRelativeTime } from '@/lib/utils';

const SymposiumInviteModal = dynamic(
  () => import('@/components/symposium/SymposiumInviteModal').then((mod) => mod.SymposiumInviteModal),
  { ssr: false }
);

export interface BookmarkCardProps {
  volume: ActiveReadingVolume;
  isOffline?: boolean;
  isDownloadingOffline?: boolean;
  isActive?: boolean;
  onActivate?: (bookId: number) => void;
  onDeactivate?: (bookId: number) => void;
  onToggleOffline?: (book: CatalogBook | Book) => void;
  onSelectFormats?: (book: CatalogBook | Book) => void;
  onResume?: (bookId: number) => void;
  onStatusChange?: (bookId: number, status: LedgerItemStatus) => void;
  onClear?: (bookId: number) => void;
}

export const BookmarkCard: React.FC<BookmarkCardProps> = ({
  volume,
  isOffline,
  isDownloadingOffline = false,
  isActive = false,
  onActivate,
  onDeactivate,
  onToggleOffline,
  onSelectFormats,
  onResume,
  onStatusChange,
  onClear,
}) => {
  const router = useRouter();
  const { book, progressPercent, chapterIndex, globalPage, bookmarkRow, lastReadAt, status } = volume;
  const {
    imageError,
    activeCoverUrl,
    isCheckingLocalCache,
    handleImageError,
    handleImageLoad,
  } = useOfflineCoverImage(
    book.id,
    isOffline,
    book.coverUrl
  );
  const [isSymposiumModalOpen, setIsSymposiumModalOpen] = useState(false);
  const [hasOpenedSymposiumModal, setHasOpenedSymposiumModal] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<CollectionRemovalType | null>(null);
  const roundedProgress = Math.min(100, Math.max(0, Math.round(progressPercent)));

  const { country, evaluation, isRestricted } = useBookCopyright(book);
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const isUnavailableOffline = isNetworkOffline && !isOffline;
  const isSaved = useIsBookSaved(book.id);
  const isFavorite = useIsBookFavorite(book.id);
  const toggleSaveBook = useBookshelfStore((s) => s.toggleSaveBook);
  const toggleFavoriteBook = useBookshelfStore((s) => s.toggleFavoriteBook);
  const authUserId = useAuthStore((s) => s.user?.id);
  const symposiums = useFellowshipStore((s) => s.symposiums);
  const {
    hasActiveSymposium,
    hasPendingSymposium,
    companionLabel: symCompanionLabel,
  } = React.useMemo(
    () => resolveBookSymposiumState(symposiums, book.id, authUserId),
    [symposiums, book.id, authUserId]
  );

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

  const handleResume = () => {
    if (isRestricted || isUnavailableOffline) return;
    useReaderStore.getState().openReader(book);
    if (onResume) {
      onResume(book.id);
    } else {
      router.push(ROUTES.READ(book.id));
    }
  };

  const statusBadges: Record<
    LedgerItemStatus,
    { label: string; className: string; selectBorderClass: string }
  > = {
    in_progress: {
      label: 'In Progress',
      className: 'bg-primary/10 text-primary border-border',
      selectBorderClass: 'border-primary/40 focus:ring-primary',
    },
    completed: {
      label: 'Completed',
      className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400 border-emerald-500/30',
      selectBorderClass: 'border-emerald-500/40 focus:ring-emerald-500',
    },
    on_hold: {
      label: 'On Hold',
      className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 sepia:text-amber-400 border-amber-500/30',
      selectBorderClass: 'border-amber-500/40 focus:ring-amber-500',
    },
  };

  const currentBadge = statusBadges[status] || statusBadges.in_progress;

  return (
    <article
      onClick={() => onActivate?.(book.id)}
      onMouseLeave={() => {
        if (typeof window === 'undefined' || window.innerWidth >= 1024) {
          onDeactivate?.(book.id);
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          onDeactivate?.(book.id);
        }
      }}
      data-bookmark-card-id={book.id}
      data-active={isActive ? 'true' : 'false'}
      className={`group relative bg-card rounded-xl border transition-all duration-300 p-4 sm:p-5 flex flex-col justify-between overflow-hidden ${
        isActive
          ? 'border-primary/50 ring-2 ring-primary/50 shadow-booksaw-hover'
          : 'border-border shadow-booksaw hover:shadow-booksaw-hover'
      }`}
      aria-label={`Reading ledger entry for ${book.title}`}
    >
      {/* Cover-Biased Atmospheric Aura Backdrop */}
      <div
        aria-hidden="true"
        data-testid="bookmark-card-cover-aura"
        style={auraCssVars}
        className={`pointer-events-none absolute inset-0 z-0 rounded-[inherit] transition-opacity duration-500 motion-reduce:transition-none ${
          resolvedCoverPalette ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          data-testid="bookmark-card-cover-aura-fill"
          className="h-full w-full rounded-[inherit] bookmark-card-cover-aura"
          style={{ opacity: resolvedCoverPalette?.intensity ?? 0 }}
        />
      </div>

      {/* Authentic Notched Bookmark Ribbon Marker */}
      <svg
        data-testid="bookmark-card-ribbon"
        viewBox="0 0 16 28"
        className={`absolute top-0 right-[22px] sm:right-7 z-10 w-4 h-7 drop-shadow-2xs origin-top transition-transform duration-300 group-hover:scale-y-110 pointer-events-none ${
          status === 'completed'
            ? 'text-emerald-500'
            : status === 'on_hold'
            ? 'text-amber-500'
            : 'text-primary'
        }`}
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M0 0 H16 V28 L8 22 L0 28 Z" />
        <path d="M0 0 H16 V2 H0 Z" fill="black" fillOpacity="0.15" />
      </svg>

      <div className="relative z-10 space-y-4">
        {/* Top Meta: Cover + Title + Authors */}
        <div className="flex items-start gap-3 sm:gap-4">
          <div
            data-testid="bookmark-card-cover"
            className={`group/cover relative w-16 h-24 shrink-0 rounded overflow-hidden bg-muted border border-border shadow-2xs select-none ${
              isRestricted || isUnavailableOffline ? 'cursor-not-allowed' : ''
            }`}
          >
            {activeCoverUrl && !imageError ? (
              <img
                ref={coverImgRef}
                src={activeCoverUrl}
                alt={`Cover of ${book.title}`}
                loading="lazy"
                onLoad={handleCoverImageLoad}
                onError={handleImageError}
                className={`w-full h-full object-cover transition-transform duration-300 ${
                  isRestricted
                    ? 'grayscale opacity-80 contrast-[1.05]'
                    : isUnavailableOffline
                    ? 'opacity-65 grayscale-[35%]'
                    : 'group-hover/cover:scale-105'
                }`}
              />
            ) : isCheckingLocalCache ? (
              <div
                aria-hidden="true"
                data-testid={`bookmark-card-cover-loading-${book.id}`}
                className="w-full h-full bg-muted/60 animate-pulse motion-reduce:animate-none"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-2 bg-gradient-to-br from-primary-900/10 to-primary-800/20 text-center">
                <BookmarkIcon className="w-5 h-5 text-primary-500/60 mb-1" />
                <span className="text-[9px] font-mono uppercase text-muted-foreground line-clamp-2">
                  {book.title}
                </span>
              </div>
            )}
            {isRestricted ? (
              <div
                className="absolute inset-0 bg-background/50 backdrop-blur-[1px] flex items-center justify-center"
                title={evaluation.reason || `Protected by copyright in ${country}`}
              >
                <div className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 sepia:text-amber-400 shadow-xs">
                  <Lock className="w-3.5 h-3.5" />
                </div>
              </div>
            ) : isUnavailableOffline ? (
              <div
                className="absolute inset-0 bg-background/50 backdrop-blur-[1px] flex items-center justify-center"
                title="Not downloaded for offline reading"
                data-testid={`bookmark-card-offline-overlay-${book.id}`}
              >
                <div className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 sepia:text-amber-400 shadow-xs">
                  <WifiOff className="w-3.5 h-3.5" />
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-1.5 sm:gap-2 mb-1.5 pr-[34px] sm:pr-10">
              <div className="relative flex items-center gap-1.5 flex-wrap min-w-0">
                <span
                  data-testid="bookmark-card-status-badge"
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider font-semibold border whitespace-nowrap ${currentBadge.className}`}
                >
                  {currentBadge.label}
                </span>
                {isRestricted ? (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 sepia:text-amber-400 border border-amber-500/30 whitespace-nowrap"
                    title={evaluation.reason || `Protected by copyright in ${country}`}
                    aria-label={`Protected in ${country}`}
                  >
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>Protected ({country})</span>
                  </span>
                ) : isUnavailableOffline ? (
                  <OfflineUnavailableNotice
                    variant="badge"
                    testId={`bookmark-card-unavailable-offline-badge-${book.id}`}
                    title="Not downloaded for offline reading"
                    ariaLabel="Not downloaded for offline reading"
                    className="px-2.5 tracking-wider sepia:text-amber-400"
                  />
                ) : null}
              </div>

              <div
                className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {onSelectFormats && (
                  <div className="w-7 sm:w-8 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => onSelectFormats(book)}
                      aria-label={`Download formats for ${book.title}`}
                      title="Download formats"
                      data-testid="bookmark-card-download-btn"
                      className="relative h-6 w-6 rounded-full border flex items-center justify-center transition-all duration-200 cursor-pointer touch-manipulation after:absolute after:-inset-1 after:content-[''] bg-background/80 border-border text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  </div>
                )}
                <div className="w-7 sm:w-8 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (isFavorite) {
                        setPendingRemoval('favorite');
                      } else {
                        toggleFavoriteBook(toCatalogBook(book));
                      }
                    }}
                    aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    data-testid="bookmark-card-favorite-btn"
                    className={`relative h-6 w-6 rounded-full border flex items-center justify-center transition-all duration-200 cursor-pointer touch-manipulation after:absolute after:-inset-1 after:content-[''] ${
                      isFavorite
                        ? 'bg-destructive border-destructive text-destructive-foreground shadow-2xs'
                        : 'bg-background border-border text-muted-foreground hover:text-destructive hover:border-destructive/40'
                    }`}
                  >
                    <Heart className={`w-3 h-3 ${isFavorite ? 'fill-current' : ''}`} />
                  </button>
                </div>
                <div className="w-7 sm:w-8 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (isSaved) {
                        setPendingRemoval('bookshelf');
                      } else {
                        toggleSaveBook(toCatalogBook(book));
                      }
                    }}
                    aria-label={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
                    title={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
                    data-testid="bookmark-card-bookshelf-btn"
                    className={`relative h-6 w-6 rounded-full border flex items-center justify-center transition-all duration-200 cursor-pointer touch-manipulation after:absolute after:-inset-1 after:content-[''] ${
                      isSaved
                        ? 'bg-primary border-primary text-primary-foreground shadow-2xs'
                        : 'bg-background border-border text-muted-foreground hover:text-primary hover:border-primary/40'
                    }`}
                  >
                    <Library className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-md -mx-1 px-1 py-0.5 pr-4">
              <h3 className="font-serif font-bold text-base text-foreground leading-snug line-clamp-2 min-h-[2.75rem] transition-colors">
                {isRestricted || isUnavailableOffline ? (
                  <span className="opacity-85">
                    {book.title}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleResume();
                    }}
                    className={`text-left w-full line-clamp-2 cursor-pointer transition-colors hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs ${
                      isActive
                        ? 'text-primary'
                        : 'group-hover:text-primary'
                    }`}
                  >
                    <span className={isActive ? 'text-primary' : undefined}>
                      {book.title}
                    </span>
                  </button>
                )}
              </h3>

              <div className="font-sans text-xs text-muted-foreground flex items-center min-w-0 mt-1 gap-0.5">
                <p className="truncate min-w-0">
                  {Array.isArray(book.authors) && book.authors.length > 0 ? (
                    book.authors.map((author, idx) => {
                      const rawName = author?.trim() || '';
                      const label = formatAuthorName(rawName) || 'Anonymous';
                      const canLink = Boolean(rawName && !isPlaceholderAuthor(rawName) && !isNetworkOffline);
                      return (
                        <React.Fragment key={`${rawName}-${idx}`}>
                          {idx > 0 ? ', ' : null}
                          {canLink ? (
                            <Link
                              href={ROUTES.COMPENDIUM_AUTHOR(rawName)}
                              prefetch={false}
                              onClick={(e) => e.stopPropagation()}
                              className="hover:text-primary hover:underline underline-offset-2 transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary rounded-xs"
                            >
                              {label}
                            </Link>
                          ) : (
                            <span>{label}</span>
                          )}
                        </React.Fragment>
                      );
                    })
                  ) : (
                    <span>Anonymous</span>
                  )}
                </p>
                <button
                  type="button"
                  data-testid={`bookmark-card-copy-meta-${book.id}`}
                  data-copy-book-id={book.id}
                  data-tooltip={`${book.title} — by ${formatAuthorNames(book.authors) || 'Anonymous'}`}
                  aria-label={`Copy link to ${book.title} by ${formatAuthorNames(book.authors) || 'Anonymous'}`}
                  onClick={(e) => handleCopyBookLinkClick(e, book.id)}
                  className="group/copy relative inline-flex items-center shrink-0 rounded cursor-pointer transition-colors hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary after:absolute after:-inset-1 after:content-['']"
                >
                  <CopyBookLinkIndicator bookId={book.id} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Reading Progress & Coordinates */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-muted-foreground">Progress</span>
            <span className="font-bold text-foreground">{roundedProgress}%</span>
          </div>

          {/* Accessible Progress Bar */}
          <div
            role="progressbar"
            aria-valuenow={roundedProgress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${book.title} reading progress`}
            className="w-full h-2 rounded-full bg-muted overflow-hidden"
          >
            <div
              className={`h-full transition-all duration-500 ${
                status === 'completed'
                  ? 'bg-emerald-500'
                  : status === 'on_hold'
                  ? 'bg-amber-500'
                  : 'bg-primary'
              }`}
              style={{ width: `${roundedProgress}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground pt-1">
            <span>
              {chapterIndex > 0 ? `Chapter ${chapterIndex}` : 'Start'} • Page {globalPage || 1}
              {bookmarkRow && bookmarkRow > 0 ? ` • Line ${bookmarkRow + 1}` : ''}
            </span>
            <span
              title={
                lastReadAt && !Number.isNaN(new Date(lastReadAt).getTime())
                  ? `Last read: ${new Date(lastReadAt).toLocaleString()}`
                  : undefined
              }
            >
              {formatRelativeTime(lastReadAt)}
            </span>
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 pt-4 sm:pt-5 mt-4 border-t border-border min-w-0">
        {isRestricted ? (
          <Button
            variant="outline"
            size="sm"
            disabled
            className="h-7 sm:h-8 flex-[1.65] sm:flex-1 min-w-0 px-2 sm:px-4 gap-1 sm:gap-1.5 font-mono text-[11px] sm:text-xs uppercase tracking-normal sm:tracking-wider font-bold opacity-60 cursor-not-allowed border-amber-500/40 text-amber-700 dark:text-amber-400 sepia:text-amber-400"
            aria-label={`Reading restricted for ${book.title} in ${country}`}
            title={evaluation.reason || `Protected by copyright in ${country}`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Restricted</span>
          </Button>
        ) : isUnavailableOffline ? (
          <Button
            variant="outline"
            size="sm"
            disabled
            className="h-7 sm:h-8 flex-[1.65] sm:flex-1 min-w-0 px-2 sm:px-4 gap-1 sm:gap-1.5 font-mono text-[11px] sm:text-xs uppercase tracking-normal sm:tracking-wider font-bold opacity-60 cursor-not-allowed"
            aria-label={`Resume reading ${book.title} (Unavailable offline)`}
            title="Not downloaded for offline reading"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Offline</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={handleResume}
            aria-label={
              status === 'completed'
                ? `Read ${book.title} again from beginning`
                : `Resume reading ${book.title}`
            }
            title={
              status === 'completed'
                ? 'Read again from the beginning'
                : `Resume reading (${chapterIndex > 0 ? `Chapter ${chapterIndex}` : 'Start'} • Page ${
                    globalPage || 1
                  }${bookmarkRow && bookmarkRow > 0 ? ` • Line ${bookmarkRow + 1}` : ''})`
            }
            className="h-7 sm:h-8 flex-[1.65] sm:flex-1 min-w-0 px-2 sm:px-4 gap-1 sm:gap-1.5 font-mono text-[11px] sm:text-xs uppercase tracking-normal sm:tracking-wider font-bold"
          >
            {status === 'completed' ? (
              <>
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Read Again</span>
              </>
            ) : (
              <>
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Resume</span>
              </>
            )}
          </Button>
        )}

        {onStatusChange && (
          <Select
            value={status}
            onChange={(e) => onStatusChange(book.id, e.target.value as LedgerItemStatus)}
            aria-label={`Change reading status for ${book.title}`}
            title="Change reading status"
            className={`h-7 sm:h-8 px-1.5 sm:px-2 rounded border ${currentBadge.selectBorderClass} bg-background text-foreground font-mono text-[11px] sm:text-xs flex-1 sm:flex-none min-w-[68px] max-w-[96px] sm:w-auto sm:max-w-[110px] truncate focus:outline-none focus:ring-1 transition-colors`}
          >
            <option value="in_progress" className="bg-background text-foreground">Reading</option>
            <option value="completed" className="bg-background text-foreground">Finished</option>
            <option value="on_hold" className="bg-background text-foreground">On Hold</option>
          </Select>
        )}

        {!isRestricted && onToggleOffline && (
          <OfflineToggleIconButton
            variant="bookmark-card"
            isOffline={Boolean(isOffline)}
            isDownloading={Boolean(isDownloadingOffline)}
            isUnavailableOffline={Boolean(isUnavailableOffline)}
            onClick={() => onToggleOffline(book)}
            dataTestId="bookmark-card-offline-toggle-btn"
            ariaLabel={
              isDownloadingOffline
                ? `Downloading ${book.title} for offline reading`
                : isOffline
                  ? `Remove offline copy of ${book.title}`
                  : `Save ${book.title} for offline reading`
            }
            title={
              isDownloadingOffline
                ? 'Saving for offline reading...'
                : isUnavailableOffline
                  ? 'Connect to the internet to save for offline reading'
                  : isOffline
                    ? 'Offline copy ready (Click to remove)'
                    : 'Save for offline reading'
            }
          />
        )}

        {!isRestricted && book.contentFormat !== 'none' && (
          <button
            type="button"
            disabled={isNetworkOffline}
            onClick={() => {
              setHasOpenedSymposiumModal(true);
              setIsSymposiumModalOpen(true);
            }}
            data-testid="bookmark-card-invite-symposium-btn"
            data-symposium-state={
              hasActiveSymposium ? 'active' : hasPendingSymposium ? 'pending' : 'none'
            }
            aria-label={
              hasActiveSymposium && symCompanionLabel
                ? `Symposium on ${book.title} with ${symCompanionLabel}`
                : hasPendingSymposium && symCompanionLabel
                  ? `Symposium Pact Pending on ${book.title} with ${symCompanionLabel}`
                  : `Invite Fellow to Symposium on ${book.title}`
            }
            title={
              isNetworkOffline
                ? 'Connect to the internet to invite a Fellow'
                : hasActiveSymposium && symCompanionLabel
                  ? `In Symposium with ${symCompanionLabel}`
                  : hasPendingSymposium && symCompanionLabel
                    ? `Symposium Pact Pending with ${symCompanionLabel}`
                    : 'Invite Fellow to Symposium'
            }
            className={`relative h-7 w-7 sm:h-8 sm:w-8 after:content-[''] after:absolute after:-inset-1.5 sm:after:inset-0 flex items-center justify-center rounded border transition-colors active:scale-95 shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
              isNetworkOffline
                ? 'border-border bg-background text-muted-foreground opacity-50 cursor-not-allowed'
                : hasActiveSymposium || hasPendingSymposium
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 sepia:text-amber-300 hover:bg-amber-500/20 cursor-pointer'
                  : 'border-border bg-background text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5 cursor-pointer'
            }`}
          >
            <Handshake className="w-3.5 h-3.5" />
          </button>
        )}

        {onClear && (
          <button
            type="button"
            onClick={() => onClear(book.id)}
            aria-label={`Remove ${book.title} from reading ledger`}
            title="Remove from Ledger"
            className="relative h-7 w-7 sm:h-8 sm:w-8 after:content-[''] after:absolute after:-inset-1.5 sm:after:inset-0 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors active:scale-95 cursor-pointer shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {hasOpenedSymposiumModal && (
        <SymposiumInviteModal
          isOpen={isSymposiumModalOpen}
          onClose={() => setIsSymposiumModalOpen(false)}
          bookId={book.id}
          bookTitle={book.title}
        />
      )}

      <RemoveCollectionBookModal
        isOpen={pendingRemoval !== null}
        collectionType={pendingRemoval}
        bookTitle={book.title}
        onClose={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval === 'favorite') {
            toggleFavoriteBook(toCatalogBook(book));
          } else if (pendingRemoval === 'bookshelf') {
            toggleSaveBook(toCatalogBook(book));
          }
          setPendingRemoval(null);
        }}
      />
    </article>
  );
};

