import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { HomeOverlays, type HomeOverlaysProps } from './HomeOverlays';
import type { CatalogBook } from '@/types/book.types';

vi.mock('@/components/presentation/BookPreviewModal', () => ({
  BookPreviewModal: ({ isOpen, book }: { isOpen: boolean; book: CatalogBook | null }) =>
    isOpen ? <div data-testid="preview-modal-mock">{book?.title}</div> : null,
}));

vi.mock('@/components/presentation/DownloadDrawer', () => ({
  DownloadDrawer: ({ isOpen, book }: { isOpen: boolean; book: CatalogBook | null }) =>
    isOpen ? <div data-testid="download-drawer-mock">{book?.title}</div> : null,
}));

vi.mock('@/components/presentation/AdvancedFilterDrawer', () => ({
  AdvancedFilterDrawer: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="filter-drawer-mock">Filters</div> : null,
}));

vi.mock('@/components/presentation/bookshelf/BookshelfMobileModal', () => ({
  BookshelfMobileModal: ({
    selectedMobileBook,
    className,
  }: {
    selectedMobileBook: CatalogBook | null;
    className?: string;
  }) =>
    selectedMobileBook ? (
      <div data-testid="mobile-sheet-mock" className={className}>
        {selectedMobileBook.title}
      </div>
    ) : null,
}));

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: [],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: { 'image/jpeg': '/api/books/content?id=1342&type=cover' },
  download_count: 50000,
};

const baseProps: HomeOverlaysProps = {
  activeView: 'catalog',
  selectedPreviewBook: null,
  previewOriginRect: null,
  isPreviewOffline: false,
  isPreviewDownloading: false,
  onTogglePreviewOffline: vi.fn(),
  onWillClosePreview: vi.fn(),
  onClosePreview: vi.fn(),
  onReadPreviewBook: vi.fn(),
  onDownloadFromMobileSheet: vi.fn(),
  selectedDownloadBook: null,
  onCloseDownloadDrawer: vi.fn(),
  isFilterDrawerOpen: false,
  onCloseFilterDrawer: vi.fn(),
  era: '',
  onEraChange: vi.fn(),
  sort: 'popular',
  onSortChange: vi.fn(),
  topic: '',
  onTopicChange: vi.fn(),
  language: '',
  onLanguageChange: vi.fn(),
  format: '',
  onFormatChange: vi.fn(),
  onApplyFilters: vi.fn(),
  onResetAllFilters: vi.fn(),
  catalogFilterCount: 0,
  isCatalogSearchOpen: false,
  onCloseCatalogSearch: vi.fn(),
  catalogSearchQuery: '',
  onCatalogSearchChange: vi.fn(),
  onSubmitCatalogSearch: vi.fn(),
  isCollectionViewActive: false,
  collectionSearchQuery: '',
  onCollectionSearchChange: vi.fn(),
  isCollectionSearchOpen: false,
  onToggleCollectionSearch: vi.fn(),
  onCloseCollectionSearch: vi.fn(),
  isCollectionFilterDrawerOpen: false,
  onToggleCollectionFilterDrawer: vi.fn(),
  onCloseCollectionFilterDrawer: vi.fn(),
  collectionViewConfig: {
    collectionName: 'Bookshelf',
    searchPlaceholder: 'Search bookshelf...',
  },
  totalCollectionCount: 0,
  collectionDrawerProps: {
    title: 'Bookshelf Filters & Sort',
    subtitle: 'Customize shelf view',
    activeFilterCount: 0,
    sortOptions: [],
    selectedSort: 'recent',
    onSortChange: vi.fn(),
    sortDirection: 'desc',
    onDirectionToggle: vi.fn(),
    onDirectionChange: vi.fn(),
    isDirectionDisabled: true,
    onResetAll: vi.fn(),
  },
  collectionBottomDockProps: {
    activeFilterCount: 0,
    sortDirection: 'desc',
    onDirectionToggle: vi.fn(),
    isDirectionDisabled: true,
  },
  confirmClearType: null,
  clearModalCopy: {
    title: 'Clear Shelf',
    heading: 'Are you sure?',
    description: 'Clears shelf.',
    confirmLabel: 'Confirm Clear',
  },
  onCloseClearModal: vi.fn(),
  onConfirmClearCollection: vi.fn(),
  bookToRemoveOffline: null,
  onCloseRemoveOfflineModal: vi.fn(),
  onConfirmRemoveOfflineBook: vi.fn(),
};

describe('HomeOverlays', () => {
  it('renders desktop preview wrapper (hidden lg:contents), mobile sheet (lg:hidden), and catalog search', async () => {
    render(
      <HomeOverlays
        {...baseProps}
        selectedPreviewBook={sampleBook}
        selectedDownloadBook={sampleBook}
        isFilterDrawerOpen={true}
        isCatalogSearchOpen={true}
      />
    );

    const preview = await screen.findByTestId('preview-modal-mock');
    expect(preview.parentElement).toHaveClass('hidden', 'lg:contents');
    expect(screen.getByTestId('mobile-sheet-mock')).toHaveClass('lg:hidden');
    expect(await screen.findByTestId('download-drawer-mock')).toBeInTheDocument();
    expect(await screen.findByTestId('filter-drawer-mock')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search catalog' })).toBeInTheDocument();
  });

  it('renders collection overlays, bottom dock (with layoutMode), clear modal, and remove offline modal when active', () => {
    const onConfirmRemoveOfflineBook = vi.fn();
    const onConfirmClearCollection = vi.fn();
    const onLayoutModeToggle = vi.fn();

    render(
      <HomeOverlays
        {...baseProps}
        collectionBottomDockProps={{
          ...baseProps.collectionBottomDockProps,
          layoutMode: 'grid',
          onLayoutModeToggle,
        }}
        activeView="bookshelf"
        isCollectionViewActive={true}
        totalCollectionCount={3}
        isCollectionSearchOpen={true}
        isCollectionFilterDrawerOpen={true}
        confirmClearType="shelf"
        bookToRemoveOffline={sampleBook}
        onConfirmClearCollection={onConfirmClearCollection}
        onConfirmRemoveOfflineBook={onConfirmRemoveOfflineBook}
      />
    );

    expect(screen.getByRole('searchbox', { name: 'Search Bookshelf' })).toBeInTheDocument();
    expect(screen.getByText('Bookshelf Filters & Sort')).toBeInTheDocument();
    expect(screen.getByText('Clear Shelf')).toBeInTheDocument();

    const layoutToggle = screen.getByTestId('collection-dock-layout-mode-btn');
    expect(layoutToggle).toHaveAttribute('aria-label', 'Switch to bookshelf rack layout');
    fireEvent.click(layoutToggle);
    expect(onLayoutModeToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Clear' }));
    expect(onConfirmClearCollection).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Download' }));
    expect(onConfirmRemoveOfflineBook).toHaveBeenCalledTimes(1);
  });
});
