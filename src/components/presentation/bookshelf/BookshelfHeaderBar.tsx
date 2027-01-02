'use client';

import React, { useRef, useEffect } from 'react';
import { Plus, Edit2, Trash2, Lock, AlertTriangle } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import { attachHorizontalDragAndWheelScroll } from '@/lib/scroll-utils';

export interface BookshelfHeaderBarProps {
  user: User | null;
  cloudBookshelves: Bookshelf[];
  cloudBookshelfItems: BookshelfItem[];
  activeBookshelfId?: string | null;
  favoritesShelfId: string;
  favoritesCount: number;
  isViewingFavorites: boolean;
  downloadedShelfId: string;
  downloadedCount: number;
  totalBooksCount?: number;
  booksCount: number;
  activeShelf?: Bookshelf;
  isViewingDownloaded: boolean;
  effectiveShelfBooksCount: number;
  hasOnlyRestrictedBooks: boolean;
  country: string;
  onSelectShelf: (shelfId: string | null) => void;
  onOpenCreateShelf: () => void;
  onStartEditShelf: (shelf: Bookshelf) => void;
  onStartDeleteShelf: (shelfId: string) => void;
}

/**
 * Multi-shelf pill strip (`General`, always-visible `Favorites`, conditional `Downloaded`,
 * custom shelves), New Shelf trigger, custom shelf Edit/Delete controls, and regional
 * all-restricted banner shared across Bookshelf Shelf and Card views.
 */
export const BookshelfHeaderBar: React.FC<BookshelfHeaderBarProps> = ({
  user,
  cloudBookshelves,
  cloudBookshelfItems,
  activeBookshelfId,
  favoritesShelfId,
  favoritesCount,
  isViewingFavorites,
  downloadedShelfId,
  downloadedCount,
  totalBooksCount,
  booksCount,
  activeShelf,
  isViewingDownloaded,
  effectiveShelfBooksCount,
  hasOnlyRestrictedBooks,
  country,
  onSelectShelf,
  onOpenCreateShelf,
  onStartEditShelf,
  onStartDeleteShelf,
}) => {
  const shelfRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = shelfRowRef.current;
    if (!el) return;
    return attachHorizontalDragAndWheelScroll(el);
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-2 min-h-[32px]">
      <div
        ref={shelfRowRef}
        data-testid="bookshelf-shelves-strip"
        data-no-swipe
        className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth flex-1 min-w-0 select-none py-1 px-1 touch-pan-x"
      >
        {user && cloudBookshelves.length > 0 ? (
          <>
            {cloudBookshelves.map((shelf, index) => {
              const isActive =
                !isViewingDownloaded &&
                !isViewingFavorites &&
                (activeBookshelfId === shelf.id || (!activeBookshelfId && Boolean(shelf.is_default)));
              const shelfDisplayName = shelf.is_default ? 'General' : shelf.name;
              const isGeneral = shelf.is_default || index === 0;
              return (
                <React.Fragment key={shelf.id}>
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onSelectShelf(shelf.id)}
                    aria-label={shelfDisplayName}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium border transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap ${
                      isActive
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-card hover:bg-muted text-muted-foreground hover:text-foreground border-border'
                    }`}
                  >
                    <span>{shelfDisplayName}</span>
                    {!shelf.is_default && shelf.is_public === false && (
                      <Lock
                        className="w-2.5 h-2.5 text-amber-500 inline ml-1 shrink-0"
                        data-testid="private-shelf-badge"
                      />
                    )}
                    {shelf.is_default && (
                      <span className="ml-1.5 opacity-70 text-[10px]">
                        ({totalBooksCount ?? booksCount})
                      </span>
                    )}
                    {!shelf.is_default && (
                      <span className="ml-1.5 opacity-70 text-[10px]">
                        ({cloudBookshelfItems.filter((item) => item.bookshelf_id === shelf.id).length})
                      </span>
                    )}
                  </button>
                  {isGeneral && (
                    <button
                      type="button"
                      aria-pressed={isViewingFavorites}
                      onClick={() => onSelectShelf(favoritesShelfId)}
                      aria-label="Favorites"
                      data-testid="favorites-shelf-pill"
                      className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium border transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap ${
                        isViewingFavorites
                          ? 'bg-rose-700 text-white border-rose-700 shadow-sm'
                          : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 sepia:text-rose-300 border-rose-500/30'
                      }`}
                    >
                      <span>Favorites</span>
                      <span className="ml-1.5 opacity-80 text-[10px]">({favoritesCount})</span>
                    </button>
                  )}
                  {isGeneral && downloadedCount > 0 && (
                    <button
                      type="button"
                      aria-pressed={isViewingDownloaded}
                      onClick={() => onSelectShelf(downloadedShelfId)}
                      aria-label="Downloaded"
                      data-testid="downloaded-shelf-pill"
                      className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium border transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap ${
                        isViewingDownloaded
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                          : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      <span>Downloaded</span>
                      <span className="ml-1.5 opacity-80 text-[10px]">({downloadedCount})</span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}

            <button
              type="button"
              onClick={onOpenCreateShelf}
              className="px-2.5 py-1.5 rounded-full text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-muted border border-dashed border-border transition-colors flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
              title="Create New Shelf"
              aria-label="Create New Shelf"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Shelf</span>
            </button>
          </>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={!isViewingDownloaded && !isViewingFavorites}
              onClick={() => onSelectShelf(null)}
              aria-label="General"
              className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium border transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap ${
                !isViewingDownloaded && !isViewingFavorites
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card hover:bg-muted text-muted-foreground hover:text-foreground border-border'
              }`}
            >
              <span>General</span>
              <span className="ml-1.5 opacity-70 text-[10px]">
                ({totalBooksCount ?? booksCount})
              </span>
            </button>
            <button
              type="button"
              aria-pressed={isViewingFavorites}
              onClick={() => onSelectShelf(favoritesShelfId)}
              aria-label="Favorites"
              data-testid="favorites-shelf-pill"
              className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium border transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap ${
                isViewingFavorites
                  ? 'bg-rose-700 text-white border-rose-700 shadow-sm'
                  : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 sepia:text-rose-300 border-rose-500/30'
              }`}
            >
              <span>Favorites</span>
              <span className="ml-1.5 opacity-80 text-[10px]">({favoritesCount})</span>
            </button>
            {downloadedCount > 0 && (
              <button
                type="button"
                aria-pressed={isViewingDownloaded}
                onClick={() => onSelectShelf(downloadedShelfId)}
                aria-label="Downloaded"
                data-testid="downloaded-shelf-pill"
                className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-medium border transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap ${
                  isViewingDownloaded
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                    : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300 border-emerald-500/30'
                }`}
              >
                <span>Downloaded</span>
                <span className="ml-1.5 opacity-80 text-[10px]">({downloadedCount})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Actions Cluster: Shelf Management (Edit/Delete) & Offline Downloads */}
      {((user && activeShelf && !activeShelf.is_default && !isViewingDownloaded && !isViewingFavorites) ||
        effectiveShelfBooksCount > 0) && (
        <div className="flex items-center gap-2 flex-wrap" data-testid="shelf-action-controls">
          {user && activeShelf && !activeShelf.is_default && !isViewingDownloaded && !isViewingFavorites && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onStartEditShelf(activeShelf)}
                className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted border border-border transition-colors cursor-pointer shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                title={`Rename ${activeShelf.name}`}
                aria-label={`Rename ${activeShelf.name}`}
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onStartDeleteShelf(activeShelf.id)}
                className="h-8 w-8 flex items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 border border-destructive/20 transition-colors cursor-pointer shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                title={`Delete ${activeShelf.name}`}
                aria-label={`Delete ${activeShelf.name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {hasOnlyRestrictedBooks && (
            <div className="flex items-center gap-1.5">
              <div
                role="status"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 sepia:text-amber-400 select-none cursor-default"
                title={`All titles on this shelf are protected by copyright in ${country}`}
                aria-label={`All Restricted in ${country}`}
                data-testid="all-restricted-offline-notice"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="hidden sm:inline font-medium">All Restricted in {country}</span>
                <span className="sm:hidden font-medium">Restricted ({country})</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
