'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen,
  Download,
  Library,
  Heart,
  X,
  CheckCircle2,
  Trash2,
  Handshake,
} from 'lucide-react';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';
import type { CatalogBook } from '@/types/book.types';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import { useShallow } from 'zustand/react/shallow';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useFellowshipStore, resolveBookSymposiumState } from '@/stores/useFellowshipStore';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { CopyrightNoticeBanner } from '@/components/presentation/CopyrightNoticeBanner';
import { OfflineUnavailableNotice } from '@/components/presentation/OfflineUnavailableNotice';
import { StarRating } from '@/components/ui/StarRating';
import { ReadingStatusSelector } from '@/components/bookshelf/ReadingStatusSelector';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { CopyBookLinkButton } from '@/components/ui/CursorTooltip';
import { BookStatusBadge } from '@/components/presentation/BookStatusBadge';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';
import { RemoveCollectionBookModal, type CollectionRemovalType } from '@/components/ui/RemoveCollectionBookModal';
import { ShelfBookCoverPreview, type ShelfCoverAura } from './ShelfBookCoverPreview';
import { resolveSpineFormatBadgeLabel } from '@/config/spine-styles';
import { motionTokens } from '@/components/motion/motion-config';
import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { useHasMounted } from '@/hooks/useHasMounted';
import { formatAuthorNames } from '@/lib/utils';
import { ROUTES } from '@/config/routes';

export interface BookshelfMobileModalProps {
  selectedMobileBook: CatalogBook | null;
  isClosingMobileSheet?: boolean;
  onClose: () => void;
  readingProgress?: number;
  isSaved?: boolean;
  isFavorite?: boolean;
  isOffline?: boolean;
  isDownloadingOffline?: boolean;
  onToggleSave?: (book: CatalogBook) => void;
  onToggleFavorite?: (book: CatalogBook) => void;
  onToggleOffline?: (book: CatalogBook) => void;
  onBookClick?: (book: CatalogBook) => void;
  onDownloadClick?: (book: CatalogBook) => void;
  onInviteSymposiumClick?: (book: CatalogBook) => void;
  cloudBookshelves?: Bookshelf[];
  cloudBookshelfItems?: BookshelfItem[];
  defaultShelfId?: string;
  currentActiveShelfId?: string;
  userId?: string;
  onMoveBookToShelf?: (bookId: number, targetShelfId: string, userId: string) => Promise<boolean | void>;
  activeView?: 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks';
  className?: string;
}

export const BookshelfMobileModal: React.FC<BookshelfMobileModalProps> = ({
  selectedMobileBook,
  onClose,
  readingProgress,
  isSaved,
  isFavorite,
  isOffline = false,
  isDownloadingOffline = false,
  onToggleSave,
  onToggleFavorite,
  onToggleOffline,
  onBookClick,
  onDownloadClick,
  onInviteSymposiumClick,
  cloudBookshelves = [],
  cloudBookshelfItems = [],
  defaultShelfId,
  currentActiveShelfId,
  userId,
  onMoveBookToShelf,
  activeView,
  className = '',
}) => {
  const router = useRouter();
  const hasMounted = useHasMounted();
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const isUnavailableOffline = isNetworkOffline && !isOffline;

  const selectedBookId = selectedMobileBook?.id ?? null;
  const storeIsSaved = useBookshelfStore((s) =>
    selectedBookId !== null ? s.savedBooks.some((b) => b.id === selectedBookId) : false
  );
  const storeIsFavorite = useBookshelfStore((s) =>
    selectedBookId !== null ? s.favoriteBooks.some((b) => b.id === selectedBookId) : false
  );
  const rawRating = useBookshelfStore((s) =>
    selectedBookId !== null ? (s.bookRatings[selectedBookId] ?? null) : null
  );
  const rawStatus = useBookshelfStore((s) =>
    selectedBookId !== null ? (s.bookStatuses[selectedBookId] ?? null) : null
  );
  const { toggleSaveBook, toggleFavoriteBook, setBookRating, setReadingStatus } =
    useBookshelfStore(
      useShallow((s) => ({
        toggleSaveBook: s.toggleSaveBook,
        toggleFavoriteBook: s.toggleFavoriteBook,
        setBookRating: s.setBookRating,
        setReadingStatus: s.setReadingStatus,
      }))
    );

  const effectiveIsSaved =
    isSaved !== undefined ? isSaved : hasMounted ? storeIsSaved : false;

  const effectiveIsFavorite =
    isFavorite !== undefined ? isFavorite : hasMounted ? storeIsFavorite : false;

  const handleToggleSave = onToggleSave || toggleSaveBook;
  const handleToggleFavorite = onToggleFavorite || toggleFavoriteBook;

  const currentRating = hasMounted ? rawRating : null;
  const currentStatus = hasMounted ? rawStatus : null;
  const isCuratable = activeView === undefined || activeView === 'bookshelf';

  const { country, evaluation, isRestricted, ruleDescription, reason, publicDomainYear } = useBookCopyright(selectedMobileBook);
  const authUserId = useAuthStore((s) => s.user?.id);
  const symposiums = useFellowshipStore((s) => s.symposiums);
  const { hasActiveSymposium, hasPendingSymposium, companionLabel: symCompanionLabel } = useMemo(
    () =>
      selectedMobileBook
        ? resolveBookSymposiumState(symposiums, selectedMobileBook.id, authUserId)
        : { matchingSymposium: null, hasActiveSymposium: false, hasPendingSymposium: false, companionLabel: null },
    [symposiums, selectedMobileBook, authUserId]
  );
  const formatBadgeLabel = selectedMobileBook
    ? resolveSpineFormatBadgeLabel(selectedMobileBook.content_format)
    : null;
  const [modalAura, setModalAura] = useState<ShelfCoverAura | null>(null);
  const handleAuraResolved = useCallback((aura: ShelfCoverAura | null) => {
    setModalAura(aura);
  }, []);
  const [pendingRemoval, setPendingRemoval] = React.useState<CollectionRemovalType | null>(null);
  const [previousMobileBookId, setPreviousMobileBookId] = React.useState<number | null>(
    selectedMobileBook?.id ?? null
  );
  const selectedMobileBookId = selectedMobileBook?.id ?? null;
  if (selectedMobileBookId !== previousMobileBookId) {
    setPreviousMobileBookId(selectedMobileBookId);
    setPendingRemoval(null);
    setModalAura(null);
  }

  const dialogRef = React.useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen: Boolean(selectedMobileBook) && !pendingRemoval,
    containerRef: dialogRef,
    onClose,
    autoFocus: false,
  });

  if (!hasMounted) return null;

  return createPortal(
    <AnimatePresence>
      {selectedMobileBook && (
        <>
          {/* Transparent Backdrop to capture outside taps without dimming */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.fade }}
            className={`fixed inset-0 bg-transparent z-50 cursor-pointer ${className}`.trim()}
            onClick={onClose}
            aria-hidden="true"
            data-testid="mobile-sheet-backdrop"
          />

          <div
            className={`fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto pointer-events-none ${className}`.trim()}
            data-testid="mobile-book-action-sheet"
          >
            {/* Centered Floating Action Card with Fluid Scale In/Out Transition */}
            <motion.div
              ref={dialogRef}
              data-no-swipe="true"
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
              className="relative w-full max-w-sm bg-card text-foreground border border-border rounded-2xl p-5 shadow-2xl z-10 pointer-events-auto my-auto overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-label={`Book actions for ${selectedMobileBook.title}`}
            >
              {/* Subtle Cover-Derived Aura Backdrop */}
              <span
                aria-hidden="true"
                style={modalAura?.cssVars}
                className={`pointer-events-none absolute inset-0 z-0 rounded-[inherit] transition-opacity duration-500 motion-reduce:transition-none ${
                  modalAura ? 'opacity-75' : 'opacity-0'
                }`}
              >
                <span
                  className="block h-full w-full bookmark-card-cover-aura"
                  style={{ opacity: modalAura?.intensity ?? 0 }}
                />
              </span>

              <div className="relative z-10 space-y-4">
              {/* Top Grab Handle, Cover Preview & Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <ShelfBookCoverPreview
                    book={selectedMobileBook}
                    isOffline={isOffline}
                    isRestricted={isRestricted}
                    isUnavailableOffline={isUnavailableOffline}
                    country={country}
                    size="md"
                    onAuraResolved={handleAuraResolved}
                  />
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-primary">
                      {isRestricted ? (
                        <BookStatusBadge
                          status="restricted"
                          variant="topline"
                          country={country}
                          size="md"
                          iconClassName="text-amber-500"
                          testId={`mobile-restricted-badge-${selectedMobileBook.id}`}
                        />
                      ) : isUnavailableOffline ? (
                        <BookStatusBadge
                          status="offline"
                          variant="topline"
                          size="md"
                          iconClassName="text-amber-500"
                          testId={`mobile-offline-unavailable-badge-${selectedMobileBook.id}`}
                        />
                      ) : (
                        <BookStatusBadge status="public-domain" variant="topline" size="md" />
                      )}
                      {formatBadgeLabel && (
                        <span className="text-[9px] font-mono font-semibold uppercase px-1.5 py-[1px] rounded bg-muted/80 text-muted-foreground border border-border">
                          {formatBadgeLabel}
                        </span>
                      )}
                      {isOffline && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleOffline?.(selectedMobileBook);
                          }}
                          className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-success font-semibold flex items-center gap-0.5 border border-emerald-500/30 hover:border-destructive/60 hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer group/offline"
                          title="Downloaded for offline reading — Click to remove"
                          aria-label={`Downloaded for offline reading. Click to remove ${selectedMobileBook.title} from offline storage.`}
                        >
                          <CheckCircle2 className="w-2.5 h-2.5 shrink-0 group-hover/offline:hidden" />
                          <Trash2 className="w-2.5 h-2.5 shrink-0 hidden group-hover/offline:inline" />
                          <span className="group-hover/offline:hidden">Downloaded</span>
                          <span className="hidden group-hover/offline:inline">Remove</span>
                        </button>
                      )}
                      {readingProgress !== undefined && (
                        <span className="text-muted-foreground ml-1">
                          • {Math.round(readingProgress)}% read
                        </span>
                      )}
                    </div>
                    <div className="rounded-md -mx-1 px-1 py-0.5">
                      <h3 className="font-serif font-bold text-base text-foreground line-clamp-4 leading-snug" title={selectedMobileBook.title}>
                        {!isNetworkOffline ? (
                          <Link
                            href={ROUTES.COMPENDIUM_BOOK(selectedMobileBook.id)}
                            prefetch={false}
                            title={selectedMobileBook.title}
                            onClick={(e) => {
                              e.stopPropagation();
                              onClose();
                            }}
                            className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                          >
                            {selectedMobileBook.title}
                          </Link>
                        ) : (
                          <span>{selectedMobileBook.title}</span>
                        )}
                      </h3>
                      <div className="text-xs text-muted-foreground font-sans flex items-center flex-wrap leading-snug mt-0.5 gap-0.5">
                        <span className="line-clamp-2 min-w-0" title={formatAuthorNames(selectedMobileBook.authors) || 'Anonymous'}>
                          <CompendiumAuthorLinks
                            authors={selectedMobileBook.authors}
                            isOffline={isNetworkOffline}
                            onNavigate={onClose}
                          />
                        </span>
                        <CopyBookLinkButton
                          bookId={selectedMobileBook.id}
                          title={selectedMobileBook.title}
                          author={formatAuthorNames(selectedMobileBook.authors) || 'Anonymous'}
                          testId={`mobile-modal-copy-meta-${selectedMobileBook.id}`}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0 cursor-pointer"
                  aria-label="Close action sheet"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Regional Copyright Notice Banner if Restricted, or Offline Notice Banner if Not Downloaded */}
              {isRestricted ? (
                <CopyrightNoticeBanner
                  country={country}
                  ruleDescription={ruleDescription}
                  reason={reason}
                  publicDomainYear={publicDomainYear}
                  compact
                  testId="mobile-restricted-notice"
                />
              ) : isUnavailableOffline ? (
                <OfflineUnavailableNotice
                  variant="compact"
                  testId="mobile-offline-unavailable-notice"
                />
              ) : null}

              {/* Quick Actions Row */}
              <div className="flex items-center gap-2 pt-1">
                {isRestricted ? (
                  <Button
                    variant="outline"
                    size="md"
                    disabled
                    className="flex-1 font-mono text-xs uppercase tracking-wider font-bold gap-1.5 opacity-60 cursor-not-allowed"
                    title={evaluation?.reason || `Protected by copyright in ${country}`}
                    aria-label={`${selectedMobileBook.title} is restricted in ${country}`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Restricted</span>
                  </Button>
                ) : isUnavailableOffline ? (
                  <Button
                    variant="outline"
                    size="md"
                    disabled
                    className="flex-1 font-mono text-xs uppercase tracking-wider font-bold gap-1.5 opacity-60 cursor-not-allowed"
                    title="Not downloaded for offline reading"
                    aria-label={`Read ${selectedMobileBook.title} (Unavailable offline)`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Offline</span>
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="md"
                    className="flex-1 font-mono text-xs uppercase tracking-wider font-bold gap-1.5"
                    onClick={() => {
                      const target = selectedMobileBook;
                      onClose();
                      useReaderStore.getState().openReader(target);
                      if (onBookClick) onBookClick(target);
                      else router.push(ROUTES.READ(target.id));
                    }}
                    aria-label={`Read ${selectedMobileBook.title}`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Read Volume</span>
                  </Button>
                )}

                <OfflineToggleIconButton
                  variant="mobile-sheet"
                  isOffline={isOffline}
                  isDownloading={isDownloadingOffline}
                  isUnavailableOffline={isUnavailableOffline}
                  isRestricted={isRestricted}
                  restrictedTitle={`Offline storage unavailable for protected titles in ${country}`}
                  restrictedAriaLabel={`Offline storage unavailable for ${selectedMobileBook.title}`}
                  onClick={() => onToggleOffline?.(selectedMobileBook)}
                  ariaLabel={
                    isDownloadingOffline
                      ? 'Downloading for offline reading'
                      : isOffline
                        ? 'Remove offline copy'
                        : 'Save for offline reading'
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

                <button
                  type="button"
                  disabled={isRestricted || isUnavailableOffline}
                  onClick={() => {
                    if (onDownloadClick) onDownloadClick(selectedMobileBook);
                    onClose();
                  }}
                  className={`p-2.5 rounded-xl border border-border transition-colors shrink-0 ${
                    isRestricted || isUnavailableOffline
                      ? 'text-muted-foreground/50 opacity-50 cursor-not-allowed'
                      : 'hover:bg-muted text-foreground cursor-pointer'
                  }`}
                  title={
                    isRestricted
                      ? `Download unavailable in ${country}`
                      : isUnavailableOffline
                      ? 'Connect to the internet to download this volume'
                      : undefined
                  }
                  aria-label={`Download ${selectedMobileBook.title}`}
                >
                  <Download className="w-4 h-4" />
                </button>

                {onInviteSymposiumClick && !isRestricted && selectedMobileBook.content_format !== 'none' && (
                  <button
                    type="button"
                    disabled={isNetworkOffline}
                    data-testid="mobile-modal-invite-symposium-btn"
                    data-symposium-state={
                      hasActiveSymposium ? 'active' : hasPendingSymposium ? 'pending' : 'none'
                    }
                    onClick={() => {
                      const target = selectedMobileBook;
                      onClose();
                      onInviteSymposiumClick(target);
                    }}
                    title={
                      isNetworkOffline
                        ? 'Connect to the internet to invite a Fellow'
                        : hasActiveSymposium && symCompanionLabel
                          ? `In Symposium with ${symCompanionLabel}`
                          : hasPendingSymposium && symCompanionLabel
                            ? `Symposium Pact Pending with ${symCompanionLabel}`
                            : 'Invite Fellow to Symposium'
                    }
                    aria-label={
                      hasActiveSymposium && symCompanionLabel
                        ? `Symposium on ${selectedMobileBook.title} with ${symCompanionLabel}`
                        : hasPendingSymposium && symCompanionLabel
                          ? `Symposium Pact Pending on ${selectedMobileBook.title} with ${symCompanionLabel}`
                          : `Invite Fellow to Symposium on ${selectedMobileBook.title}`
                    }
                    className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                      isNetworkOffline
                        ? 'border-border text-muted-foreground/50 opacity-50 cursor-not-allowed'
                        : hasActiveSymposium || hasPendingSymposium
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 sepia:text-amber-300 hover:bg-amber-500/20 cursor-pointer'
                          : 'border-border hover:bg-muted text-foreground cursor-pointer'
                    }`}
                  >
                    <Handshake className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (effectiveIsSaved) {
                      setPendingRemoval('bookshelf');
                    } else {
                      handleToggleSave(selectedMobileBook);
                    }
                  }}
                  className={`p-2.5 rounded-xl border transition-colors shrink-0 cursor-pointer ${
                    effectiveIsSaved
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border hover:bg-muted text-foreground'
                  }`}
                  aria-label={effectiveIsSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
                >
                  <Library className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (effectiveIsFavorite) {
                      setPendingRemoval('favorite');
                    } else {
                      handleToggleFavorite(selectedMobileBook);
                    }
                  }}
                  className={`p-2.5 rounded-xl border transition-colors shrink-0 cursor-pointer ${
                    effectiveIsFavorite
                      ? 'border-destructive bg-destructive/10 text-destructive'
                      : 'border-border hover:bg-muted text-foreground'
                  }`}
                  aria-label={effectiveIsFavorite ? 'Remove from favorites' : 'Add to favorites'}
                >
                  <Heart className={`w-4 h-4 ${effectiveIsFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>

              {/* Personal Curation: Status & Rating */}
              {isCuratable && (
                <div className="pt-3 border-t border-border space-y-2.5" data-testid="mobile-curation-section">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                      My Rating
                    </span>
                    <StarRating
                      value={currentRating}
                      onChange={(newRating) => setBookRating(selectedMobileBook.id, newRating)}
                      size="sm"
                      aria-label={`Rate ${selectedMobileBook.title}`}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-semibold block">
                      Reading Status
                    </span>
                    <ReadingStatusSelector
                      status={currentStatus}
                      onChange={(newStatus) => setReadingStatus(selectedMobileBook.id, newStatus)}
                      bookId={selectedMobileBook.id}
                      bookTitle={selectedMobileBook.title}
                      size="sm"
                    />
                  </div>
                </div>
              )}

              {/* Move to Shelf selector for multi-shelf users */}
              {cloudBookshelves.length > 1 && onMoveBookToShelf && effectiveIsSaved && (
                <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-muted-foreground">Shelf:</span>
                  <Select
                    aria-label={`Move ${selectedMobileBook.title} to shelf`}
                    value={
                      cloudBookshelfItems.find((i) => i.book_id === selectedMobileBook.id)?.bookshelf_id ||
                      defaultShelfId ||
                      (cloudBookshelves.some((s) => s.id === currentActiveShelfId)
                        ? currentActiveShelfId
                        : '') ||
                      ''
                    }
                    onChange={async (e) => {
                      const targetShelfId = e.target.value;
                      if (targetShelfId) {
                        await onMoveBookToShelf(selectedMobileBook.id, targetShelfId, userId || '');
                      }
                    }}
                    className="text-base sm:text-xs font-mono bg-card text-foreground border border-border rounded-lg px-2.5 py-1 max-w-[200px] truncate hover:border-primary transition-colors focus:outline-hidden"
                  >
                    {cloudBookshelves.map((shelf) => (
                      <option key={shelf.id} value={shelf.id}>
                        {shelf.is_default ? 'General (All)' : shelf.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <RemoveCollectionBookModal
                isOpen={pendingRemoval !== null}
                collectionType={pendingRemoval}
                bookTitle={selectedMobileBook.title}
                onClose={() => setPendingRemoval(null)}
                onConfirm={() => {
                  if (pendingRemoval === 'favorite') {
                    handleToggleFavorite(selectedMobileBook);
                  } else if (pendingRemoval === 'bookshelf') {
                    handleToggleSave(selectedMobileBook);
                  }
                  setPendingRemoval(null);
                }}
              />
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
};
