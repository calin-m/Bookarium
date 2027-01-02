'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { BookOpen, Heart, Library } from 'lucide-react';
import { resolveShelfRowLayout } from '@/config/spine-styles';

const SymposiumInviteModal = dynamic(
  () => import('@/components/symposium/SymposiumInviteModal').then((mod) => mod.SymposiumInviteModal),
  { ssr: false }
);
import type { CatalogBook } from '@/types/book.types';
import { useHydratedBookshelf } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTouchDevice } from '@/hooks/useTouchDevice';
import { useJurisdiction } from '@/stores/useJurisdictionStore';
import { isBookPublicDomainInJurisdiction } from '@/lib/copyright-engine';
import {
  DOWNLOADED_SHELF_ID,
  FAVORITES_SHELF_ID,
  resolveBookshelfViewState,
  filterCustomShelfBooks,
  chunkBooksIntoShelfRows,
} from '@/lib/book-sorting';
import { Button } from '@/components/ui/Button';
import { BookshelfSpine } from './bookshelf/BookshelfSpine';
import { BookshelfMobileModal } from './bookshelf/BookshelfMobileModal';
import { CollectionEmptyState, COLLECTION_EMPTY_ACTION_CLASS } from './CollectionEmptyState';
import { RemoveOfflineBookModal } from '@/components/ui/RemoveOfflineBookModal';
import { useOfflineToggleConfirm } from '@/hooks/useOfflineToggleConfirm';
import { ROUTES } from '@/config/routes';

export { DOWNLOADED_SHELF_ID, FAVORITES_SHELF_ID };

export interface BookshelfRackProps {
  books: CatalogBook[];
  onBookClick?: (book: CatalogBook) => void;
  onDownloadClick?: (book: CatalogBook) => void;
  onBrowseCatalog?: () => void;
  searchQuery?: string;
  onClearSearch?: () => void;
  showShelfControls?: boolean;
  isViewingFavorites?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

/**
 * Calculates deterministic shelf capacity given a measured or viewport width,
 * accounting for Tailwind container constraints (max-w-7xl = 1280px) and shelf padding.
 */
export function calculateShelfCapacity(viewportWidth: number): number {
  // Container is constrained by max-w-7xl (1280px) and horizontal padding (32px to 64px)
  const effectiveContainerWidth = Math.min(viewportWidth, 1280);
  const containerPadding = effectiveContainerWidth >= 1024 ? 64 : effectiveContainerWidth >= 640 ? 48 : 32;
  const contentWidth = effectiveContainerWidth - containerPadding;
  // Subtract shelf side bevel padding (approx 48px)
  const availableWidth = Math.max(300, contentWidth - 48);
  // Average book spine width (48px) + gap (14px) = 62px
  return Math.max(6, Math.floor(availableWidth / 62));
}

export const BookshelfRack: React.FC<BookshelfRackProps> = ({
  books,
  onBookClick,
  onDownloadClick,
  onBrowseCatalog,
  searchQuery,
  onClearSearch,
  showShelfControls = true,
  isViewingFavorites: isViewingFavoritesProp,
  emptyTitle,
  emptyDescription,
}) => {
  const router = useRouter();
  const {
    isSaved: checkIsSaved,
    isFavorite: checkIsFavorite,
    toggleSaveBook: toggleSave,
    toggleFavoriteBook: toggleFavorite,
    cloudBookshelves,
    cloudBookshelfItems,
    activeBookshelfId,
    moveBookToShelf,
  } = useHydratedBookshelf();
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const { country } = useJurisdiction();
  const readingProgress = useReaderStore((s) => s.readingProgress);
  const {
    isBookOffline,
    downloadBook,
    removeBook,
    downloadingBookId,
  } = useOfflineBooks();
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const isTouchDevice = useTouchDevice();

  const {
    bookToRemoveOffline,
    handleToggleOfflineBook: handleToggleOffline,
    closeRemoveOfflineModal,
    confirmRemoveOfflineBook,
  } = useOfflineToggleConfirm<CatalogBook>({
    removeBook,
    isBookOffline,
    downloadBook,
  });

  const [selectedMobileBook, setSelectedMobileBook] = useState<CatalogBook | null>(null);
  const [activeSpineBookId, setActiveSpineBookId] = useState<number | null>(null);
  const [symposiumBook, setSymposiumBook] = useState<CatalogBook | null>(null);
  const [isSymposiumModalOpen, setIsSymposiumModalOpen] = useState(false);
  const [hasOpenedSymposiumModal, setHasOpenedSymposiumModal] = useState(false);
  const openModalTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleOpenSymposium = useCallback((book: CatalogBook) => {
    setSymposiumBook(book);
    setHasOpenedSymposiumModal(true);
    setIsSymposiumModalOpen(true);
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);
  const [shelfCapacity, setShelfCapacity] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      return calculateShelfCapacity(window.innerWidth);
    }
    return 18;
  });

  useEffect(() => {
    return () => {
      if (openModalTimerRef.current) {
        clearTimeout(openModalTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const updateCapacity = () => {
      if (!containerRef.current) return;
      const width = containerRef.current.clientWidth;
      // Subtract shelf side bevel padding (approx 48px)
      const availableWidth = Math.max(300, width - 48);
      // Average book spine width (48px) + gap (14px) = 62px
      const capacity = Math.max(6, Math.floor(availableWidth / 62));
      setShelfCapacity(capacity);
    };

    updateCapacity();

    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      const observer = new ResizeObserver(updateCapacity);
      observer.observe(containerRef.current);
      return () => observer.disconnect();
    }
  }, []);

  const closeMobileSheet = () => {
    if (openModalTimerRef.current) {
      clearTimeout(openModalTimerRef.current);
      openModalTimerRef.current = null;
    }
    setSelectedMobileBook(null);
    setActiveSpineBookId(null);
  };

  const handleSpineClick = useCallback(
    (book: CatalogBook) => {
      const isRestricted = !isBookPublicDomainInJurisdiction(book, country).isAllowed;
      const isUnavailableOffline = isNetworkOffline && !isBookOffline(book.id);
      const hasTouchTabletViewport =
        typeof window !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        (navigator.maxTouchPoints || 0) > 0 &&
        window.innerWidth <= 1366;
      const isTouchOrCompact =
        isTouchDevice ||
        hasTouchTabletViewport ||
        (typeof window !== 'undefined' && window.innerWidth < 1024);

      if (isTouchOrCompact || isRestricted || isUnavailableOffline) {
        if (openModalTimerRef.current) {
          clearTimeout(openModalTimerRef.current);
        }
        setActiveSpineBookId(book.id);
        openModalTimerRef.current = setTimeout(() => {
          setSelectedMobileBook(book);
        }, 120);
      } else {
        if (onBookClick) onBookClick(book);
        else router.push(ROUTES.READ(book.id));
      }
    },
    [country, isNetworkOffline, isBookOffline, isTouchDevice, onBookClick, router]
  );

  const {
    defaultShelf,
    currentActiveShelfId,
    activeShelf,
    isViewingDownloaded,
    isViewingFavorites: isViewingFavoritesState,
    isViewingGeneral,
  } = resolveBookshelfViewState({
    cloudBookshelves,
    activeBookshelfId,
    downloadedShelfId: DOWNLOADED_SHELF_ID,
    favoritesShelfId: FAVORITES_SHELF_ID,
  });
  const isViewingFavorites = isViewingFavoritesProp ?? isViewingFavoritesState;
  const effectiveIsViewingDownloaded = showShelfControls && isViewingDownloaded;
  const effectiveIsViewingFavorites = showShelfControls && isViewingFavorites;

  // On 'General', 'Favorites', and 'Downloaded' shelves, use caller-provided books directly.
  // On custom shelves, filter to only the books assigned to that shelf.
  const effectiveShelfBooks = useMemo(() => {
    if (effectiveIsViewingFavorites) {
      return books;
    }
    if (effectiveIsViewingDownloaded) {
      return books.filter((b) => isBookOffline(b.id));
    }
    if (!showShelfControls || cloudBookshelves.length <= 1 || isViewingGeneral) {
      return books;
    }
    return filterCustomShelfBooks(books, cloudBookshelfItems, currentActiveShelfId);
  }, [
    effectiveIsViewingFavorites,
    effectiveIsViewingDownloaded,
    isBookOffline,
    showShelfControls,
    cloudBookshelves.length,
    isViewingGeneral,
    cloudBookshelfItems,
    currentActiveShelfId,
    books,
  ]);

  // Chunk books into sequential (Bookshelf page) or balanced compact (Catalog) rows
  const shelves = useMemo(
    () => chunkBooksIntoShelfRows(effectiveShelfBooks, shelfCapacity, !showShelfControls),
    [effectiveShelfBooks, shelfCapacity, showShelfControls]
  );

  const shelfRowLayouts = useMemo(
    () => shelves.map((shelfBooks) => resolveShelfRowLayout(shelfBooks, shelfCapacity)),
    [shelves, shelfCapacity]
  );

  const activeShelfDisplayName = effectiveIsViewingFavorites
    ? 'Favorites'
    : effectiveIsViewingDownloaded
    ? 'Downloaded'
    : (activeShelf?.is_default ? 'General' : (activeShelf?.name || 'General'));
  const resolvedAssignableShelfId =
    isViewingFavorites || isViewingDownloaded ? undefined : currentActiveShelfId;

  return (
    <div
      className={`relative w-full pt-1 sm:pt-2${effectiveShelfBooks.length > 0 ? ' pb-6' : ''}`}
      data-testid="bookshelf-rack"
      ref={containerRef}
    >
      <div className="w-full space-y-6 sm:space-y-8">
      {/* Hardwood Shelf Rails with tactile page turn */}
      <div
        key={
          showShelfControls
            ? `shelf-content-${
                effectiveIsViewingFavorites
                  ? 'favorites'
                  : effectiveIsViewingDownloaded
                  ? 'downloaded'
                  : isViewingGeneral
                  ? 'general'
                  : currentActiveShelfId || 'general'
              }`
            : 'shelf-content-catalog'
        }
        className="animate-page-turn w-full"
        data-testid="shelf-content-container"
      >
        {effectiveShelfBooks.length === 0 ? (
          <CollectionEmptyState
            icon={
              effectiveIsViewingFavorites ? (
                <Heart className="w-8 h-8" />
              ) : showShelfControls ? (
                <Library className="w-8 h-8" />
              ) : (
                <BookOpen className="w-8 h-8" />
              )
            }
            iconContainerClassName={
              effectiveIsViewingFavorites
                ? 'bg-destructive/10 text-destructive'
                : 'bg-primary/10 text-primary'
            }
            title={
              emptyTitle ??
              (searchQuery?.trim()
                ? !showShelfControls
                  ? `No volumes found matching "${searchQuery}"`
                  : `No books found matching "${searchQuery}" on "${activeShelfDisplayName}"`
                : effectiveIsViewingFavorites
                ? 'No favorite books yet'
                : !showShelfControls
                ? 'No volumes found'
                : `No books found on "${activeShelfDisplayName}"`)
            }
            description={
              emptyDescription ??
              (searchQuery?.trim()
                ? !showShelfControls
                  ? 'Try searching for different keywords or clear the search filter.'
                  : 'Try searching for different keywords or clear the search query to see all books on this shelf.'
                : effectiveIsViewingFavorites
                ? 'Click the heart icon on any work to save it to your favorites.'
                : !showShelfControls
                ? 'Try adjusting your search criteria or explore other categories in the catalog.'
                : isViewingGeneral
                ? 'Save your favorite books from the catalog to curate your personal classic library.'
                : 'Add books to this shelf using the "Move to Shelf" selector on book spine hover cards.')
            }
            onExploreCatalog={
              !(searchQuery?.trim() && onClearSearch) && showShelfControls
                ? () => {
                    if (onBrowseCatalog) {
                      onBrowseCatalog();
                    } else {
                      router.push(ROUTES.HOME);
                    }
                  }
                : undefined
            }
            actions={
              (searchQuery?.trim() && onClearSearch) || (showShelfControls && !user) ? (
                <>
                  {searchQuery?.trim() && onClearSearch && (
                    <Button
                      variant="outline"
                      size="md"
                      onClick={onClearSearch}
                      className={COLLECTION_EMPTY_ACTION_CLASS}
                    >
                      <span>Clear Search</span>
                    </Button>
                  )}
                  {showShelfControls && !user && (
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => openAuthModal('sign_in')}
                      className={COLLECTION_EMPTY_ACTION_CLASS}
                    >
                      <span>Sign In</span>
                    </Button>
                  )}
                </>
              ) : undefined
            }
          />
        ) : (
          shelves.map((shelfBooks, shelfIndex) => {
            const rowLayout = shelfRowLayouts[shelfIndex];

            return (
              <div key={`shelf-${shelfIndex}`} className="relative z-10 hover:z-[45] focus-within:z-[45] w-full mb-8">
                {/* Built-In Recessed Wall Alcove & Theme-Matched Wood Sill */}
                <div className="relative w-full rounded-2xl shelf-ambient-niche overflow-hidden sm:overflow-visible">
                  <div
                    aria-hidden="true"
                    className="shelf-wall-recess pointer-events-none absolute inset-0 rounded-2xl z-0"
                  />
                  {/* Shelf Items Row */}
                  <div
                    data-testid={`shelf-items-row-${shelfIndex}`}
                    className="flex items-end overflow-x-auto sm:overflow-visible no-scrollbar pt-10 px-4 sm:px-8 snap-x relative z-10 min-h-[320px]"
                  >
                    <div className="mx-auto flex w-max sm:w-full sm:justify-center items-end gap-[1px]">
                      {shelfBooks.map((book, bookIndex) => {
                        const itemLayout = rowLayout[bookIndex];

                        return (
                          <BookshelfSpine
                            key={book.id}
                            book={book}
                            bookIndex={bookIndex}
                            rowLength={shelfBooks.length}
                            isFirstRow={shelfIndex === 0}
                            spec={itemLayout.spec}
                            hasTallerLeftNeighbor={itemLayout.hasTallerLeftNeighbor}
                            isTallerThanRightNeighbor={itemLayout.isTallerThanRightNeighbor}
                            isTallerThanLeftNeighbor={itemLayout.isTallerThanLeftNeighbor}
                            leanDirection={itemLayout.leanDirection}
                            leanDegrees={itemLayout.leanDegrees}
                            leanGapPx={itemLayout.leanGapPx}
                            microTiltDeg={itemLayout.microTiltDeg}
                            toneVarianceFilter={itemLayout.toneVarianceFilter}
                            readingProgress={readingProgress[book.id]}
                            isSaved={checkIsSaved(book.id)}
                            isFavorite={checkIsFavorite(book.id)}
                            isOffline={isBookOffline(book.id)}
                            isDownloadingOffline={downloadingBookId === book.id}
                            onToggleSave={toggleSave}
                            onToggleFavorite={toggleFavorite}
                            onToggleOffline={
                              !book.content_format ||
                              book.content_format !== 'none' ||
                              isBookOffline(book.id)
                                ? handleToggleOffline
                                : undefined
                            }
                            onSpineClick={handleSpineClick}
                            onBookClick={onBookClick}
                            onDownloadClick={onDownloadClick}
                            onInviteSymposiumClick={handleOpenSymposium}
                            cloudBookshelves={cloudBookshelves}
                            cloudBookshelfItems={cloudBookshelfItems}
                            defaultShelfId={defaultShelf?.id}
                            currentActiveShelfId={resolvedAssignableShelfId}
                            userId={user?.id}
                            onMoveBookToShelf={moveBookToShelf}
                            isActive={activeSpineBookId === book.id}
                          />
                        );
                      })}
                    </div>
                    <div
                      aria-hidden="true"
                      className="shelf-contact-shadow pointer-events-none absolute inset-x-0 bottom-0 z-15"
                    />
                  </div>

                  {/* Uninterrupted Solid Timber Shelf Plank */}
                  <div className="shelf-wood-ledge w-full h-[18px] rounded-b-2xl relative z-20 border-t border-black/15 dark:border-black/30 sepia:border-black/30" />
                </div>
              </div>
            );
          })
        )}
      </div>
      </div>

      {/* Mobile/Restricted In-Shelf Quick-Action Centered Floating Modal */}
      <BookshelfMobileModal
        selectedMobileBook={selectedMobileBook}
        onClose={closeMobileSheet}
        readingProgress={selectedMobileBook ? readingProgress[selectedMobileBook.id] : undefined}
        isSaved={selectedMobileBook ? checkIsSaved(selectedMobileBook.id) : false}
        isFavorite={selectedMobileBook ? checkIsFavorite(selectedMobileBook.id) : false}
        isOffline={selectedMobileBook ? isBookOffline(selectedMobileBook.id) : false}
        isDownloadingOffline={Boolean(selectedMobileBook && downloadingBookId === selectedMobileBook.id)}
        onToggleSave={toggleSave}
        onToggleFavorite={toggleFavorite}
        onToggleOffline={
          selectedMobileBook &&
          (!selectedMobileBook.content_format ||
            selectedMobileBook.content_format !== 'none' ||
            isBookOffline(selectedMobileBook.id))
            ? handleToggleOffline
            : undefined
        }
        onBookClick={onBookClick}
        onDownloadClick={onDownloadClick}
        onInviteSymposiumClick={handleOpenSymposium}
        cloudBookshelves={cloudBookshelves}
        cloudBookshelfItems={cloudBookshelfItems}
        defaultShelfId={defaultShelf?.id}
        currentActiveShelfId={resolvedAssignableShelfId}
        userId={user?.id}
        onMoveBookToShelf={moveBookToShelf}
      />

      {/* Remove Single Offline Copy Confirmation Modal */}
      <RemoveOfflineBookModal
        isOpen={Boolean(bookToRemoveOffline)}
        bookTitle={bookToRemoveOffline?.title}
        onClose={closeRemoveOfflineModal}
        onConfirm={confirmRemoveOfflineBook}
      />

      {hasOpenedSymposiumModal && (
        <SymposiumInviteModal
          isOpen={isSymposiumModalOpen}
          onClose={() => setIsSymposiumModalOpen(false)}
          bookId={symposiumBook?.id}
          bookTitle={symposiumBook?.title}
        />
      )}
    </div>
  );
};
