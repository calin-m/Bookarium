'use client';

import React, { useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogView } from '@/hooks/useCatalogFilters';
import type { AdvancedFilterDrawerProps } from '@/components/presentation/AdvancedFilterDrawer';
import type { TypewriterPlaceholderConfig } from '@/components/ui/TypewriterPlaceholder';
import { BookshelfMobileModal } from '@/components/presentation/bookshelf/BookshelfMobileModal';
import { CollectionBottomDock, type CollectionBottomDockProps } from '@/components/presentation/CollectionBottomDock';
import { CollectionFloatingSearch } from '@/components/presentation/CollectionFloatingSearch';
import { CollectionFilterDrawer, type CollectionFilterDrawerProps } from '@/components/presentation/CollectionFilterDrawer';
import { CollectionClearConfirmModal } from '@/components/presentation/CollectionClearConfirmModal';
import { RemoveOfflineBookModal } from '@/components/ui/RemoveOfflineBookModal';
import { CATALOG_SEARCH_TYPEWRITER } from '@/config/views.config';

const loadAdvancedFilterDrawer = () =>
  import('@/components/presentation/AdvancedFilterDrawer').then((mod) => ({
    default: mod.AdvancedFilterDrawer,
  }));
const loadDownloadDrawer = () =>
  import('@/components/presentation/DownloadDrawer').then((mod) => ({
    default: mod.DownloadDrawer,
  }));
const loadBookPreviewModal = () =>
  import('@/components/presentation/BookPreviewModal').then((mod) => ({
    default: mod.BookPreviewModal,
  }));

const AdvancedFilterDrawer = dynamic(loadAdvancedFilterDrawer, { ssr: false });
const DownloadDrawer = dynamic(loadDownloadDrawer, { ssr: false });
const BookPreviewModal = dynamic(loadBookPreviewModal, { ssr: false });

const DESKTOP_PREVIEW_MEDIA_QUERY = '(min-width: 1024px)';

function getServerDesktopPreviewSnapshot(): boolean {
  return false;
}

function getClientDesktopPreviewSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return Boolean(window.matchMedia(DESKTOP_PREVIEW_MEDIA_QUERY)?.matches);
  }
  return window.innerWidth >= 1024;
}

function subscribeDesktopPreviewViewport(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let mql: MediaQueryList | null = null;
  if (typeof window.matchMedia === 'function') {
    mql = window.matchMedia(DESKTOP_PREVIEW_MEDIA_QUERY);
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onStoreChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onStoreChange);
      }
    }
  }
  window.addEventListener('resize', onStoreChange);
  return () => {
    if (mql) {
      if (typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', onStoreChange);
      } else if (typeof mql.removeListener === 'function') {
        mql.removeListener(onStoreChange);
      }
    }
    window.removeEventListener('resize', onStoreChange);
  };
}

function useIsDesktopPreviewViewport(): boolean {
  return useSyncExternalStore(
    subscribeDesktopPreviewViewport,
    getClientDesktopPreviewSnapshot,
    getServerDesktopPreviewSnapshot
  );
}

export function preloadHomeOverlays(): Promise<unknown[]> {
  return Promise.all([
    loadAdvancedFilterDrawer(),
    loadDownloadDrawer(),
    loadBookPreviewModal(),
  ]);
}

export interface HomeOverlaysProps {
  activeView: CatalogView;
  selectedPreviewBook: CatalogBook | null;
  previewOriginRect: { top: number; left: number; width: number; height: number } | null;
  isPreviewOffline: boolean;
  isPreviewDownloading: boolean;
  onTogglePreviewOffline: (book: CatalogBook) => void | Promise<void>;
  onWillClosePreview: () => void;
  onClosePreview: () => void;
  onReadPreviewBook: (book: CatalogBook) => void;
  onDownloadFromMobileSheet: (book: CatalogBook) => void;
  selectedDownloadBook: CatalogBook | null;
  onCloseDownloadDrawer: () => void;
  isFilterDrawerOpen: boolean;
  onCloseFilterDrawer: () => void;
  era: AdvancedFilterDrawerProps['selectedEra'];
  onEraChange: NonNullable<AdvancedFilterDrawerProps['onEraChange']>;
  sort: AdvancedFilterDrawerProps['selectedSort'];
  onSortChange: NonNullable<AdvancedFilterDrawerProps['onSortChange']>;
  topic: AdvancedFilterDrawerProps['selectedTopic'];
  onTopicChange: NonNullable<AdvancedFilterDrawerProps['onTopicChange']>;
  bookshelf?: AdvancedFilterDrawerProps['selectedBookshelf'];
  onBookshelfChange?: NonNullable<AdvancedFilterDrawerProps['onBookshelfChange']>;
  language: AdvancedFilterDrawerProps['selectedLanguage'];
  onLanguageChange: NonNullable<AdvancedFilterDrawerProps['onLanguageChange']>;
  format: AdvancedFilterDrawerProps['selectedFormat'];
  onFormatChange: NonNullable<AdvancedFilterDrawerProps['onFormatChange']>;
  onApplyFilters: NonNullable<AdvancedFilterDrawerProps['onApplyFilters']>;
  onResetAllFilters: NonNullable<AdvancedFilterDrawerProps['onResetAll']>;
  catalogFilterCount: number;
  isCatalogSearchOpen: boolean;
  onCloseCatalogSearch: () => void;
  catalogSearchQuery: string;
  onCatalogSearchChange: (query: string) => void;
  onSubmitCatalogSearch: (query: string) => void;
  isCollectionViewActive: boolean;
  collectionSearchQuery: string;
  onCollectionSearchChange: (query: string) => void;
  isCollectionSearchOpen: boolean;
  onToggleCollectionSearch: () => void;
  onCloseCollectionSearch: () => void;
  isCollectionFilterDrawerOpen: boolean;
  onToggleCollectionFilterDrawer: () => void;
  onCloseCollectionFilterDrawer: () => void;
  collectionViewConfig: {
    collectionName?: string;
    searchPlaceholder?: string;
    searchTypewriter?: TypewriterPlaceholderConfig;
  };
  totalCollectionCount: number;
  collectionDrawerProps: Omit<CollectionFilterDrawerProps, 'isOpen' | 'onClose'>;
  collectionBottomDockProps: Pick<
    CollectionBottomDockProps,
    | 'activeFilterCount'
    | 'sortDirection'
    | 'onDirectionToggle'
    | 'isDirectionDisabled'
    | 'layoutMode'
    | 'onLayoutModeToggle'
  >;
  confirmClearType: 'shelf' | null;
  clearModalCopy: {
    title: string;
    heading: string;
    description: string;
    confirmLabel: string;
  };
  onCloseClearModal: () => void;
  onConfirmClearCollection: () => void | Promise<void>;
  bookToRemoveOffline: CatalogBook | null;
  onCloseRemoveOfflineModal: () => void;
  onConfirmRemoveOfflineBook: () => void | Promise<void>;
}

/**
 * Orchestrates Home modal, drawer, floating-search, dock, and confirmation overlays
 * with lazy client bundle splitting (`next/dynamic`) and render-phase open-latches so
 * closed overlays neither mount nor fetch chunks on cold page loads.
 */
export const HomeOverlays: React.FC<HomeOverlaysProps> = ({
  activeView,
  selectedPreviewBook,
  previewOriginRect,
  isPreviewOffline,
  isPreviewDownloading,
  onTogglePreviewOffline,
  onWillClosePreview,
  onClosePreview,
  onReadPreviewBook,
  onDownloadFromMobileSheet,
  selectedDownloadBook,
  onCloseDownloadDrawer,
  isFilterDrawerOpen,
  onCloseFilterDrawer,
  era,
  onEraChange,
  sort,
  onSortChange,
  topic,
  onTopicChange,
  bookshelf = '',
  onBookshelfChange,
  language,
  onLanguageChange,
  format,
  onFormatChange,
  onApplyFilters,
  onResetAllFilters,
  catalogFilterCount,
  isCatalogSearchOpen,
  onCloseCatalogSearch,
  catalogSearchQuery,
  onCatalogSearchChange,
  onSubmitCatalogSearch,
  isCollectionViewActive,
  collectionSearchQuery,
  onCollectionSearchChange,
  isCollectionSearchOpen,
  onToggleCollectionSearch,
  onCloseCollectionSearch,
  isCollectionFilterDrawerOpen,
  onToggleCollectionFilterDrawer,
  onCloseCollectionFilterDrawer,
  collectionViewConfig,
  totalCollectionCount,
  collectionDrawerProps,
  collectionBottomDockProps,
  confirmClearType,
  clearModalCopy,
  onCloseClearModal,
  onConfirmClearCollection,
  bookToRemoveOffline,
  onCloseRemoveOfflineModal,
  onConfirmRemoveOfflineBook,
}) => {
  const isPreviewOpen = Boolean(selectedPreviewBook);
  const isDownloadOpen = Boolean(selectedDownloadBook);
  const [hasOpenedPreview, setHasOpenedPreview] = React.useState(isPreviewOpen);
  const [hasOpenedDownload, setHasOpenedDownload] = React.useState(isDownloadOpen);
  const [hasOpenedFilter, setHasOpenedFilter] = React.useState(isFilterDrawerOpen);
  const [hasOpenedCollectionFilter, setHasOpenedCollectionFilter] = React.useState(
    isCollectionFilterDrawerOpen
  );

  if (isPreviewOpen && !hasOpenedPreview) {
    setHasOpenedPreview(true);
  }
  if (isDownloadOpen && !hasOpenedDownload) {
    setHasOpenedDownload(true);
  }
  if (isFilterDrawerOpen && !hasOpenedFilter) {
    setHasOpenedFilter(true);
  }
  if (isCollectionFilterDrawerOpen && !hasOpenedCollectionFilter) {
    setHasOpenedCollectionFilter(true);
  }

  const isDesktopPreview = useIsDesktopPreviewViewport();

  return (
    <>
      {/* Desktop 3D Open Book Preview Spread Modal (>= 1024px) OR Mobile Sheet (< 1024px) */}
      {hasOpenedPreview && isDesktopPreview && (
        <BookPreviewModal
          book={selectedPreviewBook}
          originRect={previewOriginRect}
          isOpen={isPreviewOpen}
          activeView={activeView}
          isOffline={isPreviewOffline}
          onWillClose={onWillClosePreview}
          onClose={onClosePreview}
          onReadBook={onReadPreviewBook}
        />
      )}

      {hasOpenedPreview && !isDesktopPreview && (
        <BookshelfMobileModal
          className="lg:hidden"
          selectedMobileBook={selectedPreviewBook}
          onClose={onClosePreview}
          activeView={activeView}
          onBookClick={onReadPreviewBook}
          onDownloadClick={onDownloadFromMobileSheet}
          isOffline={isPreviewOffline}
          isDownloadingOffline={isPreviewDownloading}
          onToggleOffline={onTogglePreviewOffline}
        />
      )}

      {/* Download Hub Drawer */}
      {hasOpenedDownload && (
        <DownloadDrawer
          book={selectedDownloadBook}
          isOpen={isDownloadOpen}
          onClose={onCloseDownloadDrawer}
        />
      )}

      {/* Advanced Filter Drawer */}
      {hasOpenedFilter && (
        <AdvancedFilterDrawer
          isOpen={isFilterDrawerOpen}
          onClose={onCloseFilterDrawer}
          selectedEra={era}
          onEraChange={onEraChange}
          selectedSort={sort}
          onSortChange={onSortChange}
          selectedTopic={topic}
          onTopicChange={onTopicChange}
          selectedBookshelf={bookshelf}
          onBookshelfChange={onBookshelfChange}
          selectedLanguage={language}
          onLanguageChange={onLanguageChange}
          selectedFormat={format}
          onFormatChange={onFormatChange}
          onApplyFilters={onApplyFilters}
          onResetAll={onResetAllFilters}
          activeFilterCount={catalogFilterCount}
        />
      )}

      {/* Floating Search for Catalog */}
      {activeView === 'catalog' && (
        <CollectionFloatingSearch
          isOpen={isCatalogSearchOpen}
          onClose={onCloseCatalogSearch}
          searchQuery={catalogSearchQuery}
          onSearchChange={onCatalogSearchChange}
          submitOnEnter={true}
          contentAnchorId="catalog-section"
          onSubmit={onSubmitCatalogSearch}
          searchPlaceholder="Search 78,000+ books by title, author, or #ID..."
          searchTypewriter={CATALOG_SEARCH_TYPEWRITER}
          searchAriaLabel="Search catalog"
          clearAriaLabel="Clear catalog search"
        />
      )}

      {/* Mobile Floating Search for Bookshelf */}
      {isCollectionViewActive && (
        <CollectionFloatingSearch
          isOpen={isCollectionSearchOpen}
          onClose={onCloseCollectionSearch}
          searchQuery={collectionSearchQuery}
          onSearchChange={onCollectionSearchChange}
          contentAnchorId="catalog-section"
          searchPlaceholder={collectionViewConfig.searchPlaceholder || 'Search collection...'}
          searchTypewriter={collectionViewConfig.searchTypewriter}
          searchAriaLabel={`Search ${collectionViewConfig.collectionName}`}
          clearAriaLabel={`Clear ${collectionViewConfig.collectionName} search`}
        />
      )}

      {/* Mobile Filter & Sort Drawer for Bookshelf */}
      {isCollectionViewActive && hasOpenedCollectionFilter && (
        <CollectionFilterDrawer
          isOpen={isCollectionFilterDrawerOpen}
          onClose={onCloseCollectionFilterDrawer}
          {...collectionDrawerProps}
          shelfSectionTitle="Bookshelves"
          sortSectionTitle="Sort By"
        />
      )}

      {/* Mobile Capsule Bottom Dock for Bookshelf */}
      {isCollectionViewActive && totalCollectionCount > 0 && (
        <CollectionBottomDock
          searchQuery={collectionSearchQuery}
          isSearchOpen={isCollectionSearchOpen}
          onSearchToggle={onToggleCollectionSearch}
          activeFilterCount={collectionBottomDockProps.activeFilterCount}
          isFiltersOpen={isCollectionFilterDrawerOpen}
          onOpenFilters={onToggleCollectionFilterDrawer}
          modeType="direction"
          sortDirection={collectionBottomDockProps.sortDirection}
          onDirectionToggle={collectionBottomDockProps.onDirectionToggle}
          isDirectionDisabled={collectionBottomDockProps.isDirectionDisabled}
          layoutMode={collectionBottomDockProps.layoutMode}
          onLayoutModeToggle={collectionBottomDockProps.onLayoutModeToggle}
        />
      )}

      {/* Clear Shelf / Favorites Confirmation Modal */}
      <CollectionClearConfirmModal
        isOpen={confirmClearType !== null}
        title={clearModalCopy.title}
        heading={clearModalCopy.heading}
        description={clearModalCopy.description}
        confirmLabel={clearModalCopy.confirmLabel}
        onClose={onCloseClearModal}
        onConfirm={onConfirmClearCollection}
      />

      <RemoveOfflineBookModal
        isOpen={Boolean(bookToRemoveOffline)}
        bookTitle={bookToRemoveOffline?.title}
        onClose={onCloseRemoveOfflineModal}
        onConfirm={onConfirmRemoveOfflineBook}
      />
    </>
  );
};
