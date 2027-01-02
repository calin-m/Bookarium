'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { SlidersHorizontal, ArrowUp, ArrowDown, Layers, Clock } from 'lucide-react';
import { BottomSheetDrawerShell } from '@/components/ui/BottomSheetDrawerShell';
import type { SortOption } from './CollectionSortDropdown';

export interface ShelfOption {
  id: string;
  label: string;
  count?: number;
}

export interface CollectionFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  activeFilterCount?: number;
  onResetAll?: () => void;
  onApply?: () => void;

  // Shelf / Category / Status Section
  shelfOptions?: ShelfOption[];
  selectedShelfId?: string;
  onSelectShelf?: (id: string) => void;
  shelfSectionTitle?: string;

  // Dynamic Category Chips (Bookshelf subjects & reading lists)
  categoryOptions?: ShelfOption[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  categorySectionTitle?: string;

  // View Mode Section (e.g. Notebook)
  viewMode?: 'book' | 'chronological';
  onViewModeChange?: (mode: 'book' | 'chronological') => void;

  // Sort Fields Section
  sortOptions?: SortOption[];
  selectedSort?: string;
  onSortChange?: (sort: string) => void;
  sortSectionTitle?: string;

  // Sort Direction Section
  sortDirection?: 'asc' | 'desc';
  onDirectionToggle?: () => void;
  onDirectionChange?: (dir: 'asc' | 'desc') => void;
  isDirectionDisabled?: boolean;
}

export const CollectionFilterDrawer: React.FC<CollectionFilterDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  activeFilterCount = 0,
  onResetAll,
  onApply,
  shelfOptions,
  selectedShelfId,
  onSelectShelf,
  shelfSectionTitle = 'Shelves & Categories',
  categoryOptions,
  selectedCategory = '',
  onSelectCategory,
  categorySectionTitle = 'Categories & Genres',
  viewMode,
  onViewModeChange,
  sortOptions,
  selectedSort,
  onSortChange,
  sortSectionTitle = 'Sort Order',
  sortDirection,
  onDirectionToggle,
  onDirectionChange,
  isDirectionDisabled = false,
}) => {
  const handleRadioGroupKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const idx = radios.indexOf(e.target as HTMLButtonElement);
    if (idx === -1 || radios.length === 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % radios.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + radios.length) % radios.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = radios.length - 1;
    if (nextIdx === -1) return;
    e.preventDefault();
    radios[nextIdx].focus();
    radios[nextIdx].click();
  };

  const handleApplyClick = () => {
    onApply?.();
    onClose();
  };

  return (
    <BottomSheetDrawerShell
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      titleId="collection-filter-drawer-title"
      subtitle={subtitle || (activeFilterCount > 0 ? `${activeFilterCount} active filters` : 'Customize collection view')}
      icon={<SlidersHorizontal className="w-4 h-4" />}
      dialogTestId="collection-filter-drawer"
      backdropTestId="collection-filter-drawer-backdrop"
      closeBtnTestId="collection-filter-drawer-close-btn"
      resetBtnTestId="collection-filter-reset-btn"
      applyBtnTestId="collection-filter-apply-btn"
      activeFilterCount={activeFilterCount}
      onResetAll={onResetAll}
      onApply={handleApplyClick}
    >
      {/* Section: View Mode (When applicable, e.g. Notebook) */}
      {viewMode && onViewModeChange && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
            Presentation Layout
          </h4>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Presentation Layout" onKeyDown={handleRadioGroupKeyDown}>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'book'}
              tabIndex={viewMode === 'book' ? 0 : -1}
              onClick={() => onViewModeChange('book')}
              className={`px-3 py-2 rounded-lg text-xs font-sans font-medium flex items-center gap-2 border transition-colors cursor-pointer ${
                viewMode === 'book'
                  ? 'bg-foreground text-background border-foreground shadow-xs'
                  : 'bg-card border-border text-foreground hover:border-primary'
              }`}
              data-testid="filter-viewmode-book-btn"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Grouped by Book</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'chronological'}
              tabIndex={viewMode === 'chronological' ? 0 : -1}
              onClick={() => onViewModeChange('chronological')}
              className={`px-3 py-2 rounded-lg text-xs font-sans font-medium flex items-center gap-2 border transition-colors cursor-pointer ${
                viewMode === 'chronological'
                  ? 'bg-foreground text-background border-foreground shadow-xs'
                  : 'bg-card border-border text-foreground hover:border-primary'
              }`}
              data-testid="filter-viewmode-chrono-btn"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Chronological Stream</span>
            </button>
          </div>
        </div>
      )}

      {/* Section: Shelves / Categories / Statuses */}
      {shelfOptions && shelfOptions.length > 0 && onSelectShelf && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
            {shelfSectionTitle}
          </h4>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={shelfSectionTitle} onKeyDown={handleRadioGroupKeyDown}>
            {shelfOptions.map((opt, idx) => {
              const isSelected = selectedShelfId === opt.id;
              const isTabbable = shelfOptions.some((o) => o.id === selectedShelfId) ? isSelected : idx === 0;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isTabbable ? 0 : -1}
                  onClick={() => onSelectShelf(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                  data-testid={`filter-shelf-${opt.id}`}
                >
                  <span>{opt.label}</span>
                  {opt.count !== undefined && (
                    <span className={`text-[10px] font-mono font-bold ${isSelected ? 'text-background/80' : 'text-muted-foreground'}`}>
                      ({opt.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section: Categories & Genres (when books provide local taxonomy metadata) */}
      {categoryOptions && categoryOptions.length >= 2 && onSelectCategory && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
            {categorySectionTitle}
          </h4>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={categorySectionTitle} onKeyDown={handleRadioGroupKeyDown}>
            <button
              type="button"
              role="radio"
              aria-checked={!selectedCategory}
              tabIndex={!selectedCategory ? 0 : -1}
              onClick={() => onSelectCategory('')}
              className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
                !selectedCategory
                  ? 'bg-foreground text-background border-foreground shadow-xs'
                  : 'bg-card border-border text-foreground hover:border-primary'
              }`}
              data-testid="filter-category-all"
            >
              <span>All Categories</span>
            </button>
            {categoryOptions.map((cat) => {
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => onSelectCategory(isSelected ? '' : cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                  data-testid={`filter-category-${cat.id}`}
                >
                  <span>{cat.label}</span>
                  {cat.count !== undefined && (
                    <span className={`text-[10px] font-mono font-bold ${isSelected ? 'text-background/80' : 'text-muted-foreground'}`}>
                      ({cat.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section: Sort Criteria */}
      {sortOptions && sortOptions.length > 0 && onSortChange && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
            {sortSectionTitle}
          </h4>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={sortSectionTitle} onKeyDown={handleRadioGroupKeyDown}>
            {sortOptions.map((sort, idx) => {
              const isSelected = selectedSort === sort.value;
              const isTabbable = sortOptions.some((o) => o.value === selectedSort) ? isSelected : idx === 0;
              return (
                <button
                  key={sort.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isTabbable ? 0 : -1}
                  onClick={() => onSortChange(sort.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                  data-testid={`filter-sort-${sort.value}`}
                >
                  <span>{sort.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section: Sort Direction */}
      <AnimatePresence initial={false}>
        {sortDirection && (onDirectionToggle || onDirectionChange) && !isDirectionDisabled && (
          <motion.div
            initial={{ opacity: 0, height: 0, scale: 0.96 }}
            animate={{ opacity: 1, height: 'auto', scale: 1 }}
            exit={{ opacity: 0, height: 0, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-2.5 overflow-hidden"
          >
            <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
              Sort Direction
            </h4>
            <div className="flex gap-2" role="radiogroup" aria-label="Sort Direction" onKeyDown={handleRadioGroupKeyDown}>
              <button
                type="button"
                role="radio"
                aria-checked={sortDirection === 'asc'}
                tabIndex={sortDirection === 'asc' ? 0 : -1}
                onClick={() => {
                  if (sortDirection !== 'asc') {
                    if (onDirectionChange) onDirectionChange('asc');
                    else onDirectionToggle?.();
                  }
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-sans font-medium flex items-center gap-2 border transition-all cursor-pointer active:scale-95 ${
                  sortDirection === 'asc'
                    ? 'bg-foreground text-background border-foreground shadow-xs'
                    : 'bg-card border-border text-foreground hover:border-primary'
                }`}
                data-testid="filter-direction-asc-btn"
              >
                <motion.span
                  animate={{ scale: sortDirection === 'asc' ? 1.15 : 1, y: sortDirection === 'asc' ? -1 : 0 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="inline-flex"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </motion.span>
                <span>Ascending</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={sortDirection === 'desc'}
                tabIndex={sortDirection === 'desc' ? 0 : -1}
                onClick={() => {
                  if (sortDirection !== 'desc') {
                    if (onDirectionChange) onDirectionChange('desc');
                    else onDirectionToggle?.();
                  }
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-sans font-medium flex items-center gap-2 border transition-all cursor-pointer active:scale-95 ${
                  sortDirection === 'desc'
                    ? 'bg-foreground text-background border-foreground shadow-xs'
                    : 'bg-card border-border text-foreground hover:border-primary'
                }`}
                data-testid="filter-direction-desc-btn"
              >
                <motion.span
                  animate={{ scale: sortDirection === 'desc' ? 1.15 : 1, y: sortDirection === 'desc' ? 1 : 0 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="inline-flex"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </motion.span>
                <span>Descending</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </BottomSheetDrawerShell>
  );
};
