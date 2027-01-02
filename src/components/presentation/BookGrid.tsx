'use client';

import React, { useState } from 'react';
import type { CatalogBook } from '@/types/book.types';
import { BookCard } from './BookCard';
import { BookshelfRack } from './BookshelfRack';
import { CollectionEmptyState, COLLECTION_EMPTY_ACTION_CLASS } from './CollectionEmptyState';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Skeleton } from '@/components/ui/Skeleton';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { useAuthStore } from '@/stores/useAuthStore';
import { LayoutGrid, Library, RotateCcw, AlertTriangle, BookOpen, Heart, ChevronLeft, ChevronRight, Loader2, Info } from 'lucide-react';

export type BookViewMode = 'grid' | 'shelf';

interface CatalogPaginationBarProps {
  page: number;
  hasNextPage: boolean;
  isDisabled?: boolean;
  onPageChange?: (page: number) => void;
  onPrefetchNextPage?: () => void;
}

const CatalogPaginationBar: React.FC<CatalogPaginationBarProps> = ({
  page,
  hasNextPage,
  isDisabled = false,
  onPageChange,
  onPrefetchNextPage,
}) => (
  <div
    data-testid="catalog-pagination-bar"
    className="flex items-center justify-center gap-3 pt-5 sm:pt-6 border-t border-border"
  >
    <Button
      variant="outline"
      size="sm"
      disabled={isDisabled || page <= 1}
      onClick={!isDisabled && onPageChange ? () => onPageChange(page - 1) : undefined}
      className={
        isDisabled ? 'gap-1.5 text-xs font-medium opacity-50 cursor-not-allowed' : 'gap-1.5 text-xs font-medium'
      }
      aria-label="Previous page"
    >
      <ChevronLeft className="w-4 h-4" />
      Previous
    </Button>

    <span className="text-xs font-mono px-3 text-muted-foreground">
      Page {page}
    </span>

    <Button
      variant="outline"
      size="sm"
      disabled={isDisabled || !hasNextPage}
      onClick={!isDisabled && onPageChange ? () => onPageChange(page + 1) : undefined}
      onMouseEnter={!isDisabled && hasNextPage ? onPrefetchNextPage : undefined}
      onFocus={!isDisabled && hasNextPage ? onPrefetchNextPage : undefined}
      className={
        isDisabled ? 'gap-1.5 text-xs font-medium opacity-50 cursor-not-allowed' : 'gap-1.5 text-xs font-medium'
      }
      aria-label="Next page"
    >
      Next
      <ChevronRight className="w-4 h-4" />
    </Button>
  </div>
);

export interface BookGridProps {
  books?: CatalogBook[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  page?: number;
  onPageChange?: (page: number) => void;
  onPrefetchNextPage?: () => void;
  hasNextPage?: boolean;
  onDownloadClick?: (book: CatalogBook) => void;
  onRemoveOfflineClick?: (book: CatalogBook) => void;
  onPreviewClick?: (book: CatalogBook, rect?: { top: number; left: number; width: number; height: number }) => void;
  activePreviewBookId?: number | null;
  emptyTitle?: string;
  emptyDescription?: string;
  viewMode?: BookViewMode;
  onViewModeChange?: (mode: BookViewMode) => void;
  initialViewMode?: BookViewMode;
  showViewToggle?: boolean;
  onBrowseCatalog?: () => void;
  searchQuery?: string;
  onClearSearch?: () => void;
  activeView?: 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks';
  showShelfControls?: boolean;
  isViewingFavorites?: boolean;
  onTopicClick?: (topic: string) => void;
  pageSize?: number;
}

export const BookGrid: React.FC<BookGridProps> = ({
  books = [],
  isLoading = false,
  isError = false,
  onRetry,
  page = 1,
  onPageChange,
  onPrefetchNextPage,
  hasNextPage = true,
  onDownloadClick,
  onRemoveOfflineClick,
  onPreviewClick,
  activePreviewBookId = null,
  emptyTitle = 'No public domain books found',
  emptyDescription = 'Try adjusting your search criteria or topic selection.',
  viewMode: controlledViewMode,
  onViewModeChange,
  initialViewMode = 'grid',
  showViewToggle = true,
  onBrowseCatalog,
  searchQuery,
  onClearSearch,
  activeView,
  showShelfControls,
  isViewingFavorites = false,
  onTopicClick,
  pageSize = 12,
}) => {
  const [internalViewMode, setInternalViewMode] = useState<BookViewMode>(initialViewMode);
  const activeViewMode = controlledViewMode ?? internalViewMode;
  const shouldShowShelfControls = showShelfControls ?? (activeView === 'bookshelf');
  const { isBookOffline } = useOfflineBooks();
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  const handleViewToggle = (mode: BookViewMode) => {
    if (onViewModeChange) {
      onViewModeChange(mode);
    } else {
      setInternalViewMode(mode);
    }
  };

  if (isLoading) {
    const skeletonCount = Math.max(1, pageSize);
    return (
      <div className="space-y-6 py-8" data-testid="book-grid-loading">
        <div
          className="flex items-center justify-center gap-2.5 p-3.5 bg-muted/70 border border-border rounded-xl text-xs font-mono text-muted-foreground text-center shadow-xs"
          title="Live public domain database query in progress"
        >
          <Loader2 className="w-4 h-4 text-primary animate-spin motion-reduce:animate-none shrink-0" />
          <span>
            Fetching Page <span className="text-foreground font-bold">{page}</span> from the public domain archive... Deep page queries calculate relational offsets across 78,000+ volumes and may take a moment.
          </span>
          <span className="inline-flex items-center text-primary ml-1" title="Live public domain catalog query in progress">
            <Info className="w-3.5 h-3.5 animate-bounce motion-reduce:animate-none text-primary/90 shrink-0" />
          </span>
        </div>
        {activeViewMode === 'shelf' ? (
          <div
            data-testid="book-shelf-skeleton"
            className="relative w-full rounded-2xl shelf-ambient-niche overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="shelf-wall-recess pointer-events-none absolute inset-0 rounded-2xl z-0"
            />
            <div className="relative z-10 flex items-end justify-center gap-[1px] pt-10 px-4 sm:px-8 min-h-[320px]">
              {Array.from({ length: Math.min(10, skeletonCount) }).map((_, i) => (
                <div key={i} className="relative flex flex-col items-stretch">
                  <div
                    aria-hidden="true"
                    className="spine-crown-bevel w-full rounded-t-[2px] opacity-60"
                  />
                  <Skeleton
                    className={`w-10 sm:w-12 rounded-t-none rounded-b-none border-x border-border/50 ${
                      i % 3 === 0 ? 'h-56' : i % 3 === 1 ? 'h-64' : 'h-48'
                    }`}
                  />
                </div>
              ))}
              <div
                aria-hidden="true"
                className="shelf-contact-shadow pointer-events-none absolute inset-x-0 bottom-0 z-15"
              />
            </div>
            <div className="shelf-wood-ledge w-full h-[18px] rounded-b-2xl relative z-20 border-t border-black/15 dark:border-black/30 sepia:border-black/30" />
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-6">
            {Array.from({ length: skeletonCount }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3.5 animate-pulse motion-reduce:animate-none min-h-[360px] sm:min-h-[420px]"
                data-testid="book-skeleton"
              >
                <div className="aspect-[3/4] w-full bg-muted rounded-lg" />
                <div className="space-y-2">
                  <div className="h-4 bg-muted rounded w-3/4" />
                  <div className="h-3 bg-muted rounded w-1/2" />
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <div className="h-4 w-14 bg-muted rounded-full" />
                    <div className="h-4 w-12 bg-muted rounded-full" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-auto">
                  <div className="h-8 bg-muted rounded-lg" />
                  <div className="h-8 bg-muted rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        )}
        {onPageChange && (
          <CatalogPaginationBar
            page={page}
            hasNextPage={hasNextPage}
            isDisabled={true}
          />
        )}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto">
        <div className="w-12 h-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-foreground font-serif">
          Failed to fetch books
        </h3>
        <p className="text-xs text-muted-foreground font-sans">
          There was an issue connecting to the public domain archive. Please check your internet
          connection and retry.
        </p>
        {onRetry && (
          <Button variant="primary" size="sm" onClick={onRetry} className="gap-2 mx-auto">
            <RotateCcw className="w-3.5 h-3.5" />
            Retry Query
          </Button>
        )}
      </div>
    );
  }

  const paginationBar = onPageChange ? (
    <CatalogPaginationBar
      page={page}
      hasNextPage={hasNextPage}
      onPageChange={onPageChange}
      onPrefetchNextPage={onPrefetchNextPage}
    />
  ) : null;

  if (activeViewMode !== 'shelf' && books.length === 0) {
    const isFavoritesEmpty = activeView === 'bookshelf' && isViewingFavorites;
    const isBookshelfGridEmpty = activeView === 'bookshelf';
    const emptyState = (
      <CollectionEmptyState
        icon={
          isFavoritesEmpty ? (
            <Heart className="w-8 h-8" />
          ) : isBookshelfGridEmpty ? (
            <Library className="w-8 h-8" />
          ) : (
            <BookOpen className="w-8 h-8" />
          )
        }
        iconContainerClassName={
          isFavoritesEmpty
            ? 'bg-destructive/10 text-destructive'
            : isBookshelfGridEmpty
            ? 'bg-primary/10 text-primary'
            : 'bg-muted text-muted-foreground'
        }
        title={emptyTitle}
        description={emptyDescription}
        onExploreCatalog={
          isBookshelfGridEmpty && !onClearSearch ? onBrowseCatalog : undefined
        }
        actions={
          onClearSearch || (isBookshelfGridEmpty && !user) ? (
            <>
              {onClearSearch && (
                <Button
                  variant="outline"
                  size="md"
                  onClick={onClearSearch}
                  className={COLLECTION_EMPTY_ACTION_CLASS}
                >
                  <span>Clear Search</span>
                </Button>
              )}
              {isBookshelfGridEmpty && !user && (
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
    );

    if (onPageChange && page > 1) {
      return (
        <div className="space-y-6 sm:space-y-8" data-testid="book-grid-container">
          {emptyState}
          {paginationBar}
        </div>
      );
    }

    return emptyState;
  }

  return (
    <div className="space-y-6 sm:space-y-8" data-testid="book-grid-container">
      {/* Optional In-Section View Mode Switcher Header */}
      {showViewToggle && (
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
            {books.length} Volumes Available
          </div>

          <SegmentedControl<BookViewMode>
            value={activeViewMode}
            onChange={handleViewToggle}
            toggleOnActiveClick={true}
            className="flex items-center bg-muted rounded-lg border border-border overflow-hidden"
            optionClassName="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded text-xs font-mono transition-all cursor-pointer"
            activeClassName="bg-card text-foreground shadow-xs font-bold ring-2 ring-inset ring-muted"
            inactiveClassName="text-muted-foreground hover:text-foreground"
            options={[
              {
                value: 'grid',
                icon: <LayoutGrid className="w-3.5 h-3.5" />,
                label: <span className="hidden sm:inline">Cover Grid</span>,
                ariaLabel: 'Grid cover view',
              },
              {
                value: 'shelf',
                icon: <Library className="w-3.5 h-3.5" />,
                label: <span className="hidden sm:inline">Bookshelf Rack</span>,
                ariaLabel: 'Bookshelf spine view',
              },
            ]}
          />
        </div>
      )}

      {/* Main Content: Grid vs. Shelf with smooth page fade */}
      <div key={`catalog-page-${page}-${activeViewMode}`} className="animate-page-turn [overflow-anchor:none] relative" id="book-grid-content">
        {activeViewMode === 'shelf' ? (
          <BookshelfRack
            books={books}
            onDownloadClick={onDownloadClick}
            onBrowseCatalog={onBrowseCatalog}
            searchQuery={searchQuery}
            onClearSearch={onClearSearch}
            showShelfControls={shouldShowShelfControls}
            isViewingFavorites={isViewingFavorites}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-6">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                isOffline={isBookOffline(book.id)}
                onDownloadClick={onDownloadClick}
                onRemoveOfflineClick={onRemoveOfflineClick}
                onPreviewClick={onPreviewClick}
                isPreviewActive={activePreviewBookId === book.id}
                activeView={activeView}
                onTopicClick={onTopicClick}
              />
            ))}
          </div>
        )}
      </div>

      {/* Pagination Bar */}
      {paginationBar}
    </div>
  );
};
