'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Highlighter,
  Trash2,
  Download,
  Layers,
  Clock,
} from 'lucide-react';
import { NotebookQuoteCard } from './NotebookQuoteCard';
import { NotebookFilterStrip } from './notebook/NotebookFilterStrip';
import { NotebookVolumeGroup } from './notebook/NotebookVolumeGroup';
import { NotebookExportModal } from './notebook/NotebookExportModal';
import { CollectionEmptyState } from './CollectionEmptyState';
import { CollectionToolbar } from './CollectionToolbar';
import { CollectionBottomDock } from './CollectionBottomDock';
import { CollectionFloatingSearch } from './CollectionFloatingSearch';
import { CollectionFilterDrawer } from './CollectionFilterDrawer';
import { DeleteAnnotationModal } from '@/components/reader/DeleteAnnotationModal';
import { runPreservingScrollPosition } from '@/lib/scroll-utils';
import { type MarginaliaSourceFilter } from '@/stores/useAnnotationStore';
import { useNotebookViewController } from '@/hooks/useNotebookViewController';
import { useMobileViewportCardFocus } from '@/hooks/useMobileViewportCardFocus';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Pagination } from '@/components/ui/Pagination';
import { SectionHeader } from '@/components/ui/SectionHeader';
import {
  NOTEBOOK_SEARCH_TYPEWRITER,
  NOTEBOOK_MOBILE_SEARCH_TYPEWRITER,
} from '@/config/views.config';
import {
  type NotebookDisplayItem,
  type NotebookChronoSortOption,
  type NotebookVolumeSortOption,
  type NotebookVolumeBaseSort,
  type NotebookChronoBaseSort,
  NOTEBOOK_VOLUME_BASE_SORT_OPTIONS,
  NOTEBOOK_CHRONO_BASE_SORT_OPTIONS,
  resolveVolumeSort,
  resolveChronoSort,
} from '@/lib/notebook-sorting';

export {
  type NotebookDisplayItem,
  type NotebookChronoSortOption,
  type NotebookVolumeSortOption,
  type NotebookVolumeBaseSort,
  type NotebookChronoBaseSort,
  NOTEBOOK_VOLUME_BASE_SORT_OPTIONS,
  NOTEBOOK_CHRONO_BASE_SORT_OPTIONS,
  resolveVolumeSort,
  resolveChronoSort,
};

export interface NotebookViewProps {
  onBrowseCatalog?: () => void;
}

export const NotebookView: React.FC<NotebookViewProps> = ({ onBrowseCatalog }) => {
  const {
    router,
    annotations,
    fellowAnnotations,
    isFellowMarginaliaTruncated,
    marginaliaSourceFilter,
    setMarginaliaSourceFilter,
    addAnnotation,
    user,
    resolveBookDetails,
    primeReaderForBook,
    isBookOffline,
    isOffline,
    searchQuery,
    setSearchQuery,
    selectedColor,
    setSelectedColor,
    groupMode,
    setGroupMode,
    chronoSort,
    setChronoSort,
    volumeSort,
    setVolumeSort,
    volumeBaseSort,
    chronoBaseSort,
    safeCurrentPage,
    totalPages,
    totalItems,
    pageSize,
    isConfirmClearOpen,
    setIsConfirmClearOpen,
    annotationToDelete,
    setAnnotationToDelete,
    reflectionToDelete,
    setReflectionToDelete,
    editingAnnotationId,
    setEditingAnnotationId,
    activeAnnotationId,
    setActiveAnnotationId,
    isBottomSearchOpen,
    setIsBottomSearchOpen,
    isFilterDrawerOpen,
    setIsFilterDrawerOpen,
    currentNotebookBaseSort,
    currentNotebookSortDir,
    isCurrentNotebookDirDisabled,
    handleNotebookDirectionToggle,
    handleNotebookBaseSortChange,
    pairedAllAnnotations,
    sourceFilteredAnnotations,
    filteredAnnotations,
    sortedAnnotations,
    sortedGroupedByVolume,
    paginatedAnnotations,
    paginatedGroupedByVolume,
    uniqueBookCount,
    drawerMarginaliaOptions,
    activeFilterCount,
    handlePageChange,
    handleSaveNote,
    handleUpdateColor,
    handleDelete,
    handleConfirmDeleteReflection,
    handleJumpToReader,
    handleConfirmClearAll,
  } = useNotebookViewController();

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Single-column mobile scroll focus zone (< 1024px) and tactile dismissal
  useMobileViewportCardFocus<string>({
    containerId: 'notebook-content-anchor',
    cardDataAttribute: 'data-notebook-quote-id',
    parseCardId: (raw) => raw || null,
    onActiveIdChange: setActiveAnnotationId,
    focusBandRatio: 0.46,
    reevaluateKey: `${totalItems}:${groupMode}:${safeCurrentPage}`,
  });

  return (
    <section id="literary-notebook-section" className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-12 [overflow-anchor:none]" aria-label="Literary Commonplace Notebook">
      {/* Booksaw Centered Section Header */}
        <SectionHeader
          titleAs="h1"
          eyebrow="MARGINALIA & REFLECTIONS"
          title="Literary Notebook"
          subtitle={
            annotations.length > 0
              ? `You have saved ${annotations.length} highlight${annotations.length === 1 ? '' : 's'} across ${uniqueBookCount} literary volume${uniqueBookCount === 1 ? '' : 's'}.`
              : 'You have 0 highlights saved in your Notebook'
          }
        >
          {(annotations.length > 0 || fellowAnnotations.length > 0) && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsExportModalOpen(true)}
                data-testid="notebook-export-open-btn"
                className="gap-1.5 text-xs font-mono uppercase"
              >
                <Download className="w-3.5 h-3.5" />
                Export Notebook
              </Button>
              {annotations.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsConfirmClearOpen(true)}
                  className="text-destructive border-border hover:border-destructive hover:bg-destructive/10 gap-1.5 text-xs font-mono uppercase"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All Highlights
                </Button>
              )}
            </div>
          )}
        </SectionHeader>

      {annotations.length === 0 && fellowAnnotations.length === 0 ? (
        /* Empty State */
        <CollectionEmptyState
          icon={<Highlighter className="w-8 h-8" />}
          iconContainerClassName="bg-amber-500/10 text-amber-500"
          headingAs="h2"
          title="Your Notebook is Empty"
          description="When reading any volume in the catalog, select inspiring sentences to highlight them in editorial pastel shades and jot down your notes."
          onExploreCatalog={onBrowseCatalog}
        />
      ) : (
        /* Notebook Content */
        <div className="space-y-6">
          {/* Controls Bar */}
          <CollectionToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search highlights, notes, books, authors, or #ID..."
            searchTypewriter={NOTEBOOK_SEARCH_TYPEWRITER}
            searchAriaLabel="Search quotes"
            searchTestId="notebook-search-input"
            sortValue={currentNotebookBaseSort}
            onSortChange={handleNotebookBaseSortChange}
            sortOptions={
              groupMode === 'volume'
                ? NOTEBOOK_VOLUME_BASE_SORT_OPTIONS
                : NOTEBOOK_CHRONO_BASE_SORT_OPTIONS
            }
            sortAriaLabel={
              groupMode === 'volume' ? 'Sort book groups' : 'Sort quotes chronologically'
            }
            sortDirection={currentNotebookSortDir}
            onDirectionToggle={handleNotebookDirectionToggle}
            isDirectionDisabled={isCurrentNotebookDirDisabled}
            singleRowOnMobile={true}
            hiddenOnMobile={true}
            extraControls={
              <button
                type="button"
                data-testid="notebook-view-mode-toggle"
                onClick={() => setGroupMode(groupMode === 'volume' ? 'chronological' : 'volume')}
                aria-label={
                  groupMode === 'volume'
                    ? 'Current mode: Grouped by Book. Click to switch to Chronological order'
                    : 'Current mode: Chronological order. Click to switch to Grouped by Book'
                }
                title={
                  groupMode === 'volume'
                    ? 'Switch to Chronological order'
                    : 'Switch to Grouped by Book'
                }
                className={`h-8 w-8 flex items-center justify-center rounded-lg border font-mono text-xs transition-all shadow-booksaw cursor-pointer shrink-0 select-none active:scale-95 ${
                  groupMode === 'chronological'
                    ? 'border-primary/40 bg-primary/5 text-primary'
                    : 'border-border bg-card hover:border-primary/40 hover:text-primary text-foreground'
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {groupMode === 'volume' ? (
                    <motion.div
                      key="volume"
                      initial={{ opacity: 0, scale: 0.8, rotate: -15, y: 1 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
                      exit={{ opacity: 0, scale: 0.8, rotate: 15, y: -1 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex items-center justify-center pointer-events-none"
                    >
                      <Layers className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="chronological"
                      initial={{ opacity: 0, scale: 0.8, rotate: -15, y: 1 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
                      exit={{ opacity: 0, scale: 0.8, rotate: 15, y: -1 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex items-center justify-center pointer-events-none"
                    >
                      <Clock className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </button>
            }
          />

          {/* Color & Symposium Source Filter Tabs */}
          <NotebookFilterStrip
            selectedColor={selectedColor}
            onSelectColor={setSelectedColor}
            marginaliaSourceFilter={marginaliaSourceFilter}
            onSelectSourceFilter={setMarginaliaSourceFilter}
            ownCount={annotations.length}
            fellowCount={fellowAnnotations.length}
            pairedAllCount={pairedAllAnnotations.length}
            sourceFilteredItems={sourceFilteredAnnotations}
          />
          {isFellowMarginaliaTruncated && marginaliaSourceFilter !== 'mine' && (
            <p
              role="status"
              data-testid="fellow-marginalia-truncation-notice"
              className="text-xs font-sans text-muted-foreground bg-muted/40 border border-border rounded-xl px-3.5 py-2"
            >
              Showing the 5,000 most recent shared symposium notes.
            </p>
          )}

          {/* Zero Results State */}
          {(groupMode === 'volume' ? sortedGroupedByVolume.length === 0 : sortedAnnotations.length === 0) && (
            <div className="py-12 text-center bg-card/60 border border-dashed border-border rounded-xl space-y-3">
              <p className="text-sm font-serif italic text-muted-foreground">
                {(groupMode === 'volume' ? volumeSort : chronoSort) === 'downloaded'
                  ? 'No passages from downloaded volumes match your current filter.'
                  : 'No passages match your current search or color filter.'}
              </p>
              {(searchQuery || selectedColor !== 'all' || (groupMode === 'volume' ? volumeSort : chronoSort) === 'downloaded') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedColor('all');
                    if (groupMode === 'volume') {
                      setVolumeSort('recent');
                    } else {
                      setChronoSort('date_desc');
                    }
                  }}
                  className="text-xs font-mono uppercase"
                >
                  Reset Filters
                </Button>
              )}
            </div>
          )}

          {/* Main Notebook Content with Anchor and tactile page turn */}
          <div
            id="notebook-content-anchor"
            key={`notebook-content-${groupMode}-${selectedColor}-${safeCurrentPage}`}
            className="space-y-6 animate-page-turn [overflow-anchor:none]"
          >
            {/* Grouped by Volume Display */}
            {groupMode === 'volume' && sortedGroupedByVolume.length > 0 && (
              <div className="space-y-8">
                {paginatedGroupedByVolume.map((group) => (
                  <NotebookVolumeGroup
                    key={group.bookId}
                    group={group}
                    isUnavailableOffline={isOffline && !isBookOffline(group.bookId)}
                    isNetworkOffline={isOffline}
                    onOpenVolume={(bookId) => {
                      primeReaderForBook(bookId);
                      router.push(`/read/${bookId}`);
                    }}
                    renderQuoteCard={renderQuoteCard}
                  />
                ))}
              </div>
            )}

            {/* Chronological Stream Display */}
            {groupMode === 'chronological' && sortedAnnotations.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {paginatedAnnotations.map((ann) => renderQuoteCard(ann))}
              </div>
            )}
          </div>

          {/* Pagination Controls */}
          <Pagination
            currentPage={safeCurrentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            totalItems={totalItems}
            pageSize={pageSize}
            className="mt-8"
          />
        </div>
      )}

      {/* Commonplace Notebook Export Modal */}
      <NotebookExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        annotations={annotations}
        fellowAnnotations={fellowAnnotations}
        filteredAnnotations={filteredAnnotations}
        hasActiveFilters={activeFilterCount > 0}
        resolveBookDetails={resolveBookDetails}
      />

      {/* Clear All Confirmation Modal */}
      <ConfirmActionModal
        isOpen={isConfirmClearOpen}
        onClose={() => setIsConfirmClearOpen(false)}
        onConfirm={handleConfirmClearAll}
        title="Clear All Highlights?"
        heading="Are you sure you want to clear all highlights and notes?"
        description={`This will permanently remove all ${annotations.length} highlights and attached notes across your entire library. This action cannot be undone.`}
        confirmLabel={
          <>
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Highlights
          </>
        }
        maxWidth="md"
        buttonSize="sm"
        dialogTestId="clear-all-notes-dialog"
      />

      {/* Delete Single Annotation Confirmation Modal */}
      <DeleteAnnotationModal
        isOpen={annotationToDelete !== null}
        onClose={() => setAnnotationToDelete(null)}
        onConfirm={async () => {
          if (annotationToDelete) {
            await handleDelete(annotationToDelete.id);
            setAnnotationToDelete(null);
          }
        }}
        annotation={annotationToDelete}
        title="Delete Highlight?"
        description="This removes this highlight and any attached note from your Notebook. This action cannot be undone."
      />

      {/* Delete Single Personal Reflection Confirmation Modal */}
      <ConfirmActionModal
        isOpen={reflectionToDelete !== null}
        onClose={() => setReflectionToDelete(null)}
        onConfirm={handleConfirmDeleteReflection}
        title="Delete Note?"
        heading="Are you sure you want to delete your note?"
        description="This removes only your written note. The highlight will remain safely preserved in your Notebook."
        confirmLabel={
          <>
            <Trash2 className="w-3.5 h-3.5" />
            Delete Note
          </>
        }
        maxWidth="md"
        buttonSize="sm"
        dialogTestId="delete-reflection-dialog"
        confirmTestId="confirm-delete-reflection-btn"
      >
        {reflectionToDelete?.note && (
          <div className="mt-2 p-3 rounded-lg bg-muted/40 border border-border text-xs">
            <span className="font-mono text-[10px] uppercase text-primary block mb-1">
              Note to be deleted:
            </span>
            <p className="font-sans text-foreground/90 whitespace-pre-wrap line-clamp-4">
              {reflectionToDelete.note}
            </p>
          </div>
        )}
      </ConfirmActionModal>

      {/* Mobile Floating Search */}
      <CollectionFloatingSearch
        isOpen={isBottomSearchOpen}
        onClose={() => setIsBottomSearchOpen(false)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        contentAnchorId="notebook-content-anchor"
        searchPlaceholder="Search highlights, notes, or #ID..."
        searchTypewriter={NOTEBOOK_MOBILE_SEARCH_TYPEWRITER}
        searchAriaLabel="Search notebook"
        clearAriaLabel="Clear notebook search"
      />

      {/* Mobile Filter & Sort Drawer */}
      <CollectionFilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        title="Notebook Filters & Sort"
        subtitle={activeFilterCount > 0 ? `${activeFilterCount} active filters` : 'Highlight source and sort order'}
        activeFilterCount={activeFilterCount}
        shelfOptions={drawerMarginaliaOptions}
        selectedShelfId={marginaliaSourceFilter}
        onSelectShelf={(id) => setMarginaliaSourceFilter(id as MarginaliaSourceFilter)}
        shelfSectionTitle="Highlight Source"
        viewMode={groupMode === 'volume' ? 'book' : 'chronological'}
        onViewModeChange={(mode) => setGroupMode(mode === 'book' ? 'volume' : 'chronological')}
        sortOptions={
          groupMode === 'volume'
            ? NOTEBOOK_VOLUME_BASE_SORT_OPTIONS
            : NOTEBOOK_CHRONO_BASE_SORT_OPTIONS
        }
        selectedSort={currentNotebookBaseSort}
        onSortChange={handleNotebookBaseSortChange}
        sortSectionTitle={
          groupMode === 'volume' ? 'Sort Volume Groups' : 'Sort Highlights Chronologically'
        }
        sortDirection={currentNotebookSortDir}
        onDirectionToggle={handleNotebookDirectionToggle}
        onDirectionChange={(dir) => {
          runPreservingScrollPosition(() => {
            if (groupMode === 'volume') {
              setVolumeSort(resolveVolumeSort(volumeBaseSort, dir));
            } else {
              setChronoSort(resolveChronoSort(chronoBaseSort, dir));
            }
          });
        }}
        isDirectionDisabled={isCurrentNotebookDirDisabled}
        onResetAll={() => {
          setSearchQuery('');
          setSelectedColor('all');
          setMarginaliaSourceFilter('all');
          setGroupMode('volume');
          setVolumeSort('recent');
          setChronoSort('date_desc');
        }}
      />

      {/* Mobile Capsule Bottom Dock */}
      {(annotations.length > 0 || fellowAnnotations.length > 0) && (
        <CollectionBottomDock
          searchQuery={searchQuery}
          isSearchOpen={isBottomSearchOpen}
          onSearchToggle={() => setIsBottomSearchOpen((prev) => !prev)}
          activeFilterCount={activeFilterCount}
          isFiltersOpen={isFilterDrawerOpen}
          onOpenFilters={() => setIsFilterDrawerOpen((prev) => !prev)}
          modeType="view_mode"
          viewMode={groupMode === 'volume' ? 'book' : 'chronological'}
          onViewModeToggle={() => setGroupMode(groupMode === 'volume' ? 'chronological' : 'volume')}
        />
      )}
    </section>
  );

  // Quote Card Renderer
  function renderQuoteCard(ann: NotebookDisplayItem) {
    const { title, author, authors, isRestricted, country } = resolveBookDetails(ann);

    return (
      <NotebookQuoteCard
        key={ann.id}
        annotation={ann}
        pairedFellowAnnotation={ann.pairedFellowAnnotation}
        matchingOwnAnnotation={ann.matchingOwnAnnotation}
        bookTitle={title}
        bookAuthor={author}
        bookAuthors={authors}
        isNetworkOffline={isOffline}
        isRestricted={isRestricted}
        isUnavailableOffline={isOffline && !isBookOffline(ann.bookId)}
        jurisdictionCountry={country}
        isActive={activeAnnotationId === ann.id}
        onActivate={(id) => setActiveAnnotationId(id)}
        isEditing={editingAnnotationId === ann.id}
        onStartEdit={(target) => setEditingAnnotationId(target.id)}
        onCancelEdit={() => setEditingAnnotationId(null)}
        onSaveNote={handleSaveNote}
        onUpdateColor={handleUpdateColor}
        onRequestDeleteReflection={(target) => setReflectionToDelete(target)}
        onRequestDeleteAnnotation={(target) => setAnnotationToDelete(target)}
        onJumpToReader={handleJumpToReader}
        onSaveFellowAsOwn={async (fellow, noteText, color) => {
          await addAnnotation(
            {
              bookId: fellow.bookId,
              bookTitle: title,
              bookAuthor: author,
              chapterIndex: fellow.chapterIndex,
              chapterPage: fellow.chapterPage,
              selectedText: fellow.selectedText,
              color: color || ann.matchingOwnAnnotation?.color || 'yellow',
              note: noteText,
            },
            user?.id
          );
        }}
      />
    );
  }
};
