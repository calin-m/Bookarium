'use client';

import React, { useState, useEffect, useRef } from 'react';
import { RotateCw, BookOpen, X } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { useBookPassageShuffle } from '@/hooks/useBookPassageShuffle';
import { useFeaturedQuotes } from '@/hooks/queries/useBooks';
import { formatAuthorNames, formatPrimarySubject } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { StarRating } from '@/components/ui/StarRating';
import { ReadingStatusSelector } from '@/components/bookshelf/ReadingStatusSelector';
import { useBookshelfStore, useBookRating, useReadingStatus } from '@/stores/useBookshelfStore';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { getTabbableElementsInContainer, useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { evaluateContentAdvisory } from '@/lib/content-advisory';
import { prefersReducedMotion } from '@/lib/scroll-utils';
import { BookCard } from './BookCard';
import { NotablePassagesSpread } from './NotablePassagesSpread';
import { OpenBookLeftPageSpread } from './OpenBookLeftPageSpread';

export interface ElementRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface BookPreviewModalProps {
  book: CatalogBook | null;
  originRect?: ElementRect | null;
  isOpen: boolean;
  activeView?: 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks';
  isOffline?: boolean;
  onWillClose?: () => void;
  onClose: () => void;
  onReadBook?: (book: CatalogBook) => void;
}

export const BookPreviewModal: React.FC<BookPreviewModalProps> = ({
  book,
  originRect,
  isOpen,
  activeView,
  isOffline = false,
  onWillClose,
  onClose,
  onReadBook,
}) => {
  const [isGlidedIn, setIsGlidedIn] = useState(false);
  const [isCoverOpen, setIsCoverOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const willCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const isUnavailableOffline = isNetworkOffline && !isOffline;

  const rating = useBookRating(book?.id ?? 0);
  const status = useReadingStatus(book?.id ?? 0);
  const setBookRating = useBookshelfStore((s) => s.setBookRating);
  const setReadingStatus = useBookshelfStore((s) => s.setReadingStatus);

  const { country, evaluation, isRestricted } = useBookCopyright(book);
  const contentAdvisory = evaluateContentAdvisory(book?.subjects, book?.bookshelves);

  // Personal curation toolbar is restricted to Bookshelf (including its virtual Favorites & Downloaded shelves)
  // and completely hidden in the main catalog view
  const isCuratable = activeView === 'bookshelf';

  const isPlainTextBook = !book?.content_format || book.content_format === 'txt';
  const hasInlineBookQuotes = Boolean(book?.quotes && book.quotes.length >= 3);
  const { data: featuredQuotesMap, isLoading: isFeaturedQuotesLoading } = useFeaturedQuotes(
    book?.id ? [book.id] : [],
    { enabled: isOpen && isPlainTextBook && !isUnavailableOffline && !hasInlineBookQuotes }
  );
  const supabaseQuotes =
    (book?.id ? featuredQuotesMap?.[book.id] : undefined) ||
    book?.quotes;

  const {
    passages,
    currentPassage,
    prevPassage,
    activePassageIndex,
    prevPassageIndex,
    isTurningLeaf,
    isLoadingPassages,
    setIsTurningLeaf,
    shuffleNextPassage: handleShuffle,
  } = useBookPassageShuffle({
    id: book?.id ?? 0,
    title: book?.title ?? '',
    authors: book?.authors ?? [],
    subjects: book?.subjects ?? [],
    contentFormat: book?.content_format,
    supabaseQuotes,
    enabled: isOpen && !isUnavailableOffline && !isRestricted,
    deferContentFallback: !hasInlineBookQuotes && isFeaturedQuotesLoading,
  });

  // FLIP Origin Rect calculation with 1:1 Pixel-Perfect Dimensions & Continuous 450ms Fluid Landing Curve
  const flipData = React.useMemo(() => {
    const durationMs = prefersReducedMotion() ? 0 : 450;

    if (!originRect || typeof window === 'undefined') {
      return {
        initialTransform: 'translate3d(0px, 0px, 0px)',
        targetTransform: 'translate3d(0px, 0px, 0px)',
        durationMs,
        easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
        targetWidth: 320,
        targetHeight: 480,
      };
    }

    // Exact unscaled natural dimensions of the origin card in the grid
    const targetWidth = originRect.width > 0 ? Math.round(originRect.width) : 320;
    const targetHeight = originRect.height > 0 ? Math.round(originRect.height) : 480;

    // Viewport client dimensions (excluding scrollbars to prevent horizontal pop)
    const clientWidth = document.documentElement.clientWidth || window.innerWidth;
    const clientHeight = window.innerHeight;

    // The modal stage is flex-centered in the viewport
    const targetLeft = Math.round((clientWidth - targetWidth) / 2);
    const targetTop = Math.round((clientHeight - targetHeight) / 2);

    // Delta from modal center to exact origin card position in the document viewport
    const deltaX = Math.round(originRect.left - targetLeft);
    const deltaY = Math.round(originRect.top - targetTop);

    return {
      initialTransform: `translate3d(${deltaX}px, ${deltaY}px, 0px)`,
      targetTransform: 'translate3d(0px, 0px, 0px)',
      durationMs,
      easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
      targetWidth,
      targetHeight,
    };
  }, [originRect]);

  const clearClosingTimers = React.useCallback(() => {
    if (willCloseTimerRef.current !== null) {
      clearTimeout(willCloseTimerRef.current);
      willCloseTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearClosingTimers();
    };
  }, [clearClosingTimers]);

  // Reset transient glide/flip booleans synchronously when closing or switching away from an active book
  const isModalActive = isOpen && Boolean(book);
  const [prevIsModalActive, setPrevIsModalActive] = useState(isModalActive);
  if (prevIsModalActive !== isModalActive) {
    setPrevIsModalActive(isModalActive);
    if (!isModalActive) {
      setIsGlidedIn(false);
      setIsCoverOpen(false);
      setIsClosing(false);
    }
  }

  // Trigger unified continuous FLIP Glide-to-Center and 3D Cover Opening on Mount (and reset when closed externally)
  useEffect(() => {
    if (!isOpen || !book) {
      clearClosingTimers();
      return;
    }

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setIsGlidedIn(true);
        setIsCoverOpen(true);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [isOpen, book, clearClosingTimers]);

  // Exact Synchronized Reverse of Opening: Cover flips shut while stage glides back simultaneously
  const handleClose = React.useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    setIsTurningLeaf(false);
    setIsCoverOpen(false); // Cover rotates -180deg -> 0deg
    setIsGlidedIn(false);  // Stage glides & scales back to card slot
    clearClosingTimers();

    // Pre-reveal underlying card 160ms before touchdown so it's 100% solid upon modal unmount
    if (onWillClose) {
      willCloseTimerRef.current = setTimeout(() => {
        willCloseTimerRef.current = null;
        onWillClose();
      }, Math.max(0, flipData.durationMs - 160));
    }

    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
      setIsClosing(false);
    }, flipData.durationMs);
  }, [isClosing, clearClosingTimers, onClose, onWillClose, flipData.durationMs, setIsTurningLeaf]);


  // Freeze background scrolling without modifying body dimensions or scrollbars (zero layout shift),
  // while permitting native scrolling inside scrollable interior book spread containers
  useEffect(() => {
    if (!isOpen || !book) return;

    const preventScroll = (e: Event) => {
      const target = e.target as HTMLElement | null;
      let cur = target;
      while (cur && cur !== dialogRef.current) {
        if (cur.scrollHeight > cur.clientHeight + 1) {
          const overflowY = window.getComputedStyle(cur).overflowY;
          if (overflowY === 'auto' || overflowY === 'scroll') {
            return;
          }
        }
        cur = cur.parentElement;
      }
      e.preventDefault();
    };

    window.addEventListener('wheel', preventScroll, { passive: false });
    window.addEventListener('touchmove', preventScroll, { passive: false });

    return () => {
      window.removeEventListener('wheel', preventScroll);
      window.removeEventListener('touchmove', preventScroll);
    };
  }, [isOpen, book]);

  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen: Boolean(isOpen && book) && !isClosing,
    containerRef: dialogRef,
    onClose: handleClose,
  });

  // Once the 2-rAF opening sequence removes `inert` from active book faces,
  // move focus inside the dialog if focus is still outside (or on an inactive face).
  useEffect(() => {
    if (!isOpen || !book || !isCoverOpen || isClosing || !dialogRef.current) return;
    const dialogEl = dialogRef.current;
    const activeEl =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const hasValidActiveFocus =
      Boolean(activeEl && dialogEl.contains(activeEl)) &&
      (typeof activeEl?.closest !== 'function' ||
        (!activeEl.closest('[inert]') && !activeEl.closest('[aria-hidden="true"]')));
    if (hasValidActiveFocus) return;

    const tabbables = getTabbableElementsInContainer(dialogEl);
    if (tabbables.length > 0) {
      tabbables[0].focus({ preventScroll: true });
    }
  }, [isOpen, book, isCoverOpen, isClosing]);

  // Keyboard navigation: ArrowRight to shuffle passages
  useEffect(() => {
    if (!isOpen || isClosing) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && !isTurningLeaf) {
        handleShuffle();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isClosing, isTurningLeaf, handleShuffle]);

  if (!isOpen || !book) return null;

  const authorNames = formatAuthorNames(book.authors) || 'Anonymous';
  const primarySubject = formatPrimarySubject(book.subjects, 24);
  const fullPrimarySubject = formatPrimarySubject(book.subjects, 140);

  // Click on book stage: Close if not clicking interactive buttons
  const handleBookStageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('a') || target.closest('input')) {
      return;
    }
    handleClose();
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto overflow-x-hidden select-none overscroll-none"
      onClick={handleClose}
      onWheel={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${book.title}`}
      data-testid="book-preview-modal"
    >
      {/* Soft Ambient Backdrop: Fades smoothly in on open and out on close */}
      <div
        className={`absolute inset-0 bg-background/50 dark:bg-black/60 sepia:bg-black/60 backdrop-blur-sm pointer-events-none transition-all duration-700 ease-out motion-reduce:transition-none ${
          isGlidedIn && !isClosing ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Modal Viewport Container */}
      <div
        data-testid="preview-viewport-container"
        className="relative w-full max-w-5xl mx-auto flex flex-col items-center justify-center py-2 z-10 my-auto"
      >
        {/* 3D Realistic Stage with FLIP transition */}
        <div
          className={`relative cursor-pointer book-3d-stage modal-preview-3d-stage ${
            isCoverOpen ? 'book-open' : 'book-closed'
          } ${isCuratable ? 'is-curatable' : ''}`}
          style={{
            width: flipData.targetWidth ? `${flipData.targetWidth}px` : undefined,
            height: flipData.targetHeight ? `${flipData.targetHeight}px` : undefined,
            transform: isGlidedIn ? flipData.targetTransform : flipData.initialTransform,
            transition: `transform ${flipData.durationMs}ms ${flipData.easing}`,
            '--preview-card-width': `${flipData.targetWidth || 320}px`,
            '--preview-card-height': `${flipData.targetHeight || 480}px`,
          } as React.CSSProperties}
          onClick={handleBookStageClick}
          data-testid="preview-book-stage"
          title="Click to flip open or close volume"
        >
          {/* Standing Perspective Drop Shadows */}
          <div
            data-testid="preview-standing-shadow"
            className={`hidden lg:block absolute -bottom-7 -left-28 -right-28 h-10 bg-black/40 dark:bg-black/85 [html.sepia_&]:bg-black/75 rounded-full blur-2xl pointer-events-none transition-opacity duration-500 ${
              isCoverOpen ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <div
            className={`hidden lg:block absolute -bottom-3 left-2 right-2 h-6 bg-black/50 dark:bg-black/90 [html.sepia_&]:bg-black/80 rounded-full blur-md pointer-events-none transition-opacity duration-500 ${
              isCoverOpen ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {/* Closed State Perspective Floor Shadow: Dissolves into flat card resting shadow as it docks into grid */}
          <div
            className={`absolute -bottom-4 left-6 right-6 h-6 bg-black/35 dark:bg-black/80 [html.sepia_&]:bg-black/70 rounded-full blur-xl pointer-events-none transition-opacity duration-300 ${
              isGlidedIn && !isCoverOpen ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* 3D Rig */}
          <div className="book-3d-rig relative">
            {/* Desktop Open Book Spread Base (Right Page: only visible when spread is open to prevent corner bleed on close) */}
            <div
              data-testid="book-preview-open-spread"
              inert={!isCoverOpen || undefined}
              aria-hidden={!isCoverOpen}
              className={`hidden lg:flex absolute inset-0 rounded-r-lg rounded-l-none open-book-page-right border border-border p-4 sm:p-5 flex-col justify-between text-foreground z-0 overflow-hidden transition-opacity duration-300 ${
                isCoverOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <div key={`right-page-base-${book.id}-${activePassageIndex}`} className="animate-ink-appear flex flex-col justify-between h-full relative">
                <NotablePassagesSpread
                  passage={currentPassage}
                  title={book.title}
                  hasContentAdvisory={contentAdvisory.isMature}
                  cardHeight={flipData.targetHeight}
                  isRestricted={isRestricted}
                  isUnavailableOffline={isUnavailableOffline}
                  contentFormat={book.content_format}
                  country={country}
                  isLoading={isLoadingPassages && !isRestricted}
                  evaluation={evaluation}
                  headerAction={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClose();
                      }}
                      className="p-0.5 -mr-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label="Close preview"
                      title="Close preview"
                      data-testid="book-preview-close-btn"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  }
                />

                {/* Right Page Footer Actions */}
                <div className="pt-2 border-t border-border flex items-center justify-between gap-2 mt-2 shrink-0">
                  <Button
                    variant="outline"
                    size="chip"
                    onClick={handleShuffle}
                    disabled={isTurningLeaf || passages.length <= 1 || isRestricted}
                    title="Shuffle through passages from this volume"
                    aria-label="Shuffle passage"
                    className="group/shuf"
                  >
                    <RotateCw className={`w-3 h-3 transition-transform duration-500 motion-reduce:transition-none ${isTurningLeaf ? 'animate-spin motion-reduce:animate-none' : 'group-hover/shuf:rotate-180'}`} />
                    <span>Shuffle</span>
                  </Button>

                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-muted-foreground opacity-60">p. 2</span>
                    {onReadBook && (
                      isRestricted ? (
                        <Button
                          variant="outline"
                          size="chip"
                          disabled
                          className="opacity-60 cursor-not-allowed"
                          aria-label={`${book.title} is restricted in ${country}`}
                          title={evaluation?.reason || `Protected by copyright in ${country}`}
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Restricted</span>
                        </Button>
                      ) : isUnavailableOffline ? (
                        <Button
                          variant="outline"
                          size="chip"
                          disabled
                          className="opacity-60 cursor-not-allowed"
                          aria-label={`Read ${book.title} (Unavailable offline)`}
                          title="Not downloaded for offline reading"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Offline</span>
                        </Button>
                      ) : (
                        <Button
                          variant="primary"
                          size="chip"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClose();
                            onReadBook(book);
                          }}
                          aria-label={`Read ${book.title}`}
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Read</span>
                        </Button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Physical 3D Turning Leaf (Flips Right to Left across the spine on shuffle on desktop: 0deg -> -180deg) */}
            {isTurningLeaf && (
              <div
                key={`turning-leaf-${book.id}-${activePassageIndex}`}
                className="hidden lg:block book-turning-leaf"
                onAnimationEnd={() => setIsTurningLeaf(false)}
              >
                {/* Front Face of Turning Leaf: Outgoing Right Page quotes lifting away */}
                <div className="turning-leaf-face-front rounded-r-lg rounded-l-none open-book-page-right border border-border p-4 sm:p-5 flex flex-col justify-between text-foreground overflow-hidden">
                  <NotablePassagesSpread
                    passage={prevPassage}
                    title={book.title}
                    hasContentAdvisory={contentAdvisory.isMature}
                    cardHeight={flipData.targetHeight}
                    isRestricted={isRestricted}
                    isUnavailableOffline={isUnavailableOffline}
                    country={country}
                    isLoading={isLoadingPassages && !isRestricted}
                    evaluation={evaluation}
                  />

                  <div className="pt-2 flex items-center justify-end text-[10px] font-mono text-muted-foreground border-t border-border mt-2 shrink-0">
                    <span className="opacity-60">p. 2</span>
                  </div>
                </div>

                {/* Back Face of Turning Leaf: Incoming Left Page title & quotes landing onto left side */}
                <div className="turning-leaf-face-back rounded-l-lg rounded-r-none open-book-page-left border border-border p-4 sm:p-5 flex flex-col justify-between text-foreground overflow-hidden">
                  <OpenBookLeftPageSpread
                    bookId={book.id}
                    title={book.title}
                    authorDisplay={`by ${authorNames}`}
                    authors={book.authors}
                    authorPrefix="by "
                    isOffline={isNetworkOffline}
                    onNavigate={handleClose}
                    rightHeaderLabel={`ID #${book.id}`}
                    passage={currentPassage}
                    cardHeight={flipData.targetHeight}
                    primarySubject={primarySubject}
                    fullPrimarySubject={fullPrimarySubject}
                    isRestricted={isRestricted}
                    isUnavailableOffline={isUnavailableOffline}
                    country={country}
                    contentAdvisory={contentAdvisory}
                    restrictedBadgeTestId={`preview-restricted-badge-${book.id}`}
                    offlineBadgeTestId={`preview-offline-unavailable-badge-${book.id}`}
                    advisoryTestId={`preview-advisory-base-${book.id}`}
                    scrollableBody={true}
                  />
                </div>
              </div>
            )}

            {/* 3D Flipping Front Cover (Hinged on Left Spine: 0deg -> -180deg) */}
            <div
              className="relative book-3d-flipper z-10"
              style={{
                width: flipData.targetWidth ? `${flipData.targetWidth}px` : undefined,
                height: flipData.targetHeight ? `${flipData.targetHeight}px` : undefined,
                aspectRatio: !flipData.targetHeight ? '2/3' : undefined,
              }}
            >
              
              {/* FRONT FACE: THE EXACT SHARED CARD (Automatic Synchronized Layout) */}
              <div
                data-testid="book-preview-closed-cover"
                inert={isCoverOpen || undefined}
                aria-hidden={isCoverOpen}
                className="absolute inset-0 book-3d-face-front rounded-xl overflow-hidden cursor-pointer group"
                title="Click to flip open or close volume"
              >
                <div className="w-full h-full pointer-events-none">
                  <BookCard book={book} isOffline={isOffline} hideOfflineBadge />
                </div>

                {/* 3D Spine & Page Edge Accents: Dissolve smoothly into flat card as it docks into grid */}
                <div
                  className={`absolute left-0 top-0 bottom-0 w-3 bg-gradient-to-r from-black/40 via-black/20 to-transparent rounded-l-xl pointer-events-none z-30 transition-opacity duration-400 ${
                    isGlidedIn ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                <div
                  className={`absolute right-0 top-1 bottom-1 w-2 bg-gradient-to-l from-black/10 dark:from-white/20 sepia:from-white/20 to-transparent pointer-events-none z-30 transition-opacity duration-400 ${
                    isGlidedIn ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </div>

              {/* BACK FACE OF FRONT COVER: THE LEFT OPEN PAGE (Inside Spread) */}
              <div
                inert={!isCoverOpen || undefined}
                aria-hidden={!isCoverOpen}
                className="absolute inset-0 book-3d-face-back rounded-l-lg rounded-r-none open-book-page-left border border-border p-4 sm:p-5 flex flex-col justify-between text-foreground overflow-hidden"
              >
                <div key={`left-page-content-${book.id}-${isTurningLeaf ? prevPassageIndex : activePassageIndex}`} className="flex flex-col justify-between h-full relative">
                  <OpenBookLeftPageSpread
                    bookId={book.id}
                    title={book.title}
                    authorDisplay={`by ${authorNames}`}
                    authors={book.authors}
                    authorPrefix="by "
                    isOffline={isNetworkOffline}
                    onNavigate={handleClose}
                    rightHeaderLabel={`ID #${book.id}`}
                    passage={isTurningLeaf ? prevPassage : currentPassage}
                    cardHeight={flipData.targetHeight}
                    primarySubject={primarySubject}
                    fullPrimarySubject={fullPrimarySubject}
                    isRestricted={isRestricted}
                    isUnavailableOffline={isUnavailableOffline}
                    country={country}
                    contentAdvisory={contentAdvisory}
                    restrictedBadgeTestId={`preview-restricted-badge-left-${book.id}`}
                    offlineBadgeTestId={`preview-offline-unavailable-badge-left-${book.id}`}
                    advisoryTestId={`preview-advisory-${book.id}`}
                    scrollableBody={true}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Floating Personal Curation Bar (Ratings & Reading Status) */}
        {isCoverOpen && book && isCuratable && (
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="personal-curation-toolbar"
            className="mt-3 lg:-mt-4 flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3 bg-card text-foreground border border-border px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-300 z-30 w-fit max-w-[calc(100vw-2rem)]"
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-muted-foreground uppercase tracking-wider">
                Rating:
              </span>
              <StarRating
                value={rating}
                onChange={(newRating) => setBookRating(book.id, newRating)}
                size="md"
                showLabel
              />
            </div>

            <div className="h-4 w-px bg-border hidden sm:block" />

            <ReadingStatusSelector
              status={status}
              onChange={(newStatus) => setReadingStatus(book.id, newStatus)}
              bookId={book.id}
              bookTitle={book.title}
              size="sm"
            />
          </div>
        )}
      </div>
    </div>
  );
};


