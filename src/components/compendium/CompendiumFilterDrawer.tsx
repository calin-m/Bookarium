'use client';

/**
 * @module src/components/compendium/CompendiumFilterDrawer
 * @scope Slide-in bottom-sheet filter & display drawer for `/compendium` built on `BottomSheetDrawerShell`, matching Catalog's `AdvancedFilterDrawer` with staged draft state, numeric type-in `minBooks` input (+ quick-fill chips), context-aware Era/Sort/Letter/Period/Bibliography sections, and `Pages` (default) vs. `Load More` browsing mode + `12/24/48` page-size controls.
 * @invariant Reuse `BottomSheetDrawerShell` (60fps GPU-composited slide-up sheet, backdrop scroll intercept, `useDialogFocusTrap`, `Reset All`, `Show Results (N)`), synchronize draft state cleanly during render via `prevSync` (zero `setState`-in-`useEffect`), clamp typed `minBooksInput` to digits (`0–999`), commit staged drafts atomically on `Show Results`, and perform `0` network calls.
 * @rationale Reusing the same bottom-sheet drawer architecture as Catalog and Collections gives `/compendium` consistent tactile mobile/desktop filtering while staging multi-field edits before re-slicing directory views.
 * @adr ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import { Filter, Sparkles, X } from 'lucide-react';
import { BottomSheetDrawerShell } from '@/components/ui/BottomSheetDrawerShell';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { LITERARY_ERAS } from '@/config/catalog-filters';
import type {
  CompendiumAuthorSort,
  CompendiumTaxonomySort,
  CompendiumTimelineBucket,
} from '@/lib/compendium-utils';
import type { CompendiumTab } from '@/components/compendium/CompendiumClient';

export type CompendiumBrowseMode = 'pagination' | 'load_more';
export type CompendiumPageSize = 12 | 24 | 48;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const MIN_BOOKS_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'Any', value: '' },
  { label: '5+', value: '5' },
  { label: '15+', value: '15' },
  { label: '30+', value: '30' },
  { label: '50+', value: '50' },
];
const AUTHOR_SORT_OPTIONS: ReadonlyArray<{ value: CompendiumAuthorSort; label: string }> = [
  { value: 'books_desc', label: 'Most Books' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'birth_asc', label: 'Earliest Born' },
  { value: 'death_desc', label: 'Latest Deceased' },
];
const TAXONOMY_SORT_OPTIONS: ReadonlyArray<{ value: CompendiumTaxonomySort; label: string }> = [
  { value: 'books_desc', label: 'Most Volumes' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
];
const BIB_SORT_OPTIONS: ReadonlyArray<{
  value: 'popular' | 'descending' | 'ascending';
  label: string;
}> = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'descending', label: 'Newest Added' },
  { value: 'ascending', label: 'Oldest Archive ID' },
];
const PAGE_SIZE_OPTIONS: readonly CompendiumPageSize[] = [12, 24, 48];

function sanitizeMinBooksInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 3);
}

export interface CompendiumFilterApplyPayload {
  eraId: string;
  letter: string;
  minBooksInput: string;
  authorSort: CompendiumAuthorSort;
  taxonomySort: CompendiumTaxonomySort;
  bibSort: 'popular' | 'descending' | 'ascending';
  timelineBucketId: string;
  browseMode: CompendiumBrowseMode;
  pageSize: CompendiumPageSize;
}

export interface CompendiumFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  isAuthorView: boolean;
  isCollectionView?: boolean;
  activeTab: CompendiumTab;
  selectedEraId: string;
  selectedLetter: string;
  minBooksInput: string;
  authorSort: CompendiumAuthorSort;
  taxonomySort: CompendiumTaxonomySort;
  bibSort: 'popular' | 'descending' | 'ascending';
  selectedTimelineBucketId: string;
  timelineBuckets: readonly CompendiumTimelineBucket[];
  browseMode: CompendiumBrowseMode;
  pageSize: CompendiumPageSize;
  onApply: (payload: CompendiumFilterApplyPayload) => void;
  onResetAll: () => void;
}

export const CompendiumFilterDrawer: React.FC<CompendiumFilterDrawerProps> = ({
  isOpen,
  onClose,
  isAuthorView,
  isCollectionView = false,
  activeTab,
  selectedEraId,
  selectedLetter,
  minBooksInput,
  authorSort,
  taxonomySort,
  bibSort,
  selectedTimelineBucketId,
  timelineBuckets,
  browseMode,
  pageSize,
  onApply,
  onResetAll,
}) => {
  const [draftEraId, setDraftEraId] = useState(selectedEraId);
  const [draftLetter, setDraftLetter] = useState(selectedLetter);
  const [draftMinBooksInput, setDraftMinBooksInput] = useState(minBooksInput);
  const [draftAuthorSort, setDraftAuthorSort] = useState(authorSort);
  const [draftTaxonomySort, setDraftTaxonomySort] = useState(taxonomySort);
  const [draftBibSort, setDraftBibSort] = useState(bibSort);
  const [draftTimelineBucketId, setDraftTimelineBucketId] = useState(selectedTimelineBucketId);
  const [draftBrowseMode, setDraftBrowseMode] = useState<CompendiumBrowseMode>(browseMode);
  const [draftPageSize, setDraftPageSize] = useState<CompendiumPageSize>(pageSize);

  // Sync draft state from props during render (React 19 pattern matching AdvancedFilterDrawer)
  const [prevSync, setPrevSync] = useState({
    isOpen,
    selectedEraId,
    selectedLetter,
    minBooksInput,
    authorSort,
    taxonomySort,
    bibSort,
    selectedTimelineBucketId,
    browseMode,
    pageSize,
  });

  if (
    prevSync.isOpen !== isOpen ||
    (isOpen &&
      (prevSync.selectedEraId !== selectedEraId ||
        prevSync.selectedLetter !== selectedLetter ||
        prevSync.minBooksInput !== minBooksInput ||
        prevSync.authorSort !== authorSort ||
        prevSync.taxonomySort !== taxonomySort ||
        prevSync.bibSort !== bibSort ||
        prevSync.selectedTimelineBucketId !== selectedTimelineBucketId ||
        prevSync.browseMode !== browseMode ||
        prevSync.pageSize !== pageSize))
  ) {
    setPrevSync({
      isOpen,
      selectedEraId,
      selectedLetter,
      minBooksInput,
      authorSort,
      taxonomySort,
      bibSort,
      selectedTimelineBucketId,
      browseMode,
      pageSize,
    });
    if (isOpen) {
      setDraftEraId(selectedEraId);
      setDraftLetter(selectedLetter);
      setDraftMinBooksInput(minBooksInput);
      setDraftAuthorSort(authorSort);
      setDraftTaxonomySort(taxonomySort);
      setDraftBibSort(bibSort);
      setDraftTimelineBucketId(selectedTimelineBucketId);
      setDraftBrowseMode(browseMode);
      setDraftPageSize(pageSize);
    }
  }

  const isDetailView = isAuthorView || isCollectionView;
  const showBrowseControls =
    !isDetailView &&
    (activeTab === 'authors' ||
      activeTab === 'reading_lists' ||
      activeTab === 'categories' ||
      activeTab === 'timeline');

  const stagedFilterCount = useMemo(() => {
    const parsedMin = parseInt(draftMinBooksInput, 10) || 0;
    if (isDetailView) {
      return draftBibSort !== 'popular' ? 1 : 0;
    }
    if (activeTab === 'authors') {
      return (
        (draftEraId ? 1 : 0) +
        (draftLetter ? 1 : 0) +
        (parsedMin > 0 ? 1 : 0) +
        (draftAuthorSort !== 'books_desc' ? 1 : 0)
      );
    }
    if (activeTab === 'timeline') {
      return (parsedMin > 0 ? 1 : 0) + (draftTimelineBucketId ? 1 : 0);
    }
    if (
      activeTab === 'reading_lists' ||
      activeTab === 'categories' ||
      activeTab === 'genres' ||
      activeTab === 'languages'
    ) {
      return draftTaxonomySort !== 'books_desc' ? 1 : 0;
    }
    return 0;
  }, [
    isDetailView,
    activeTab,
    draftEraId,
    draftLetter,
    draftMinBooksInput,
    draftAuthorSort,
    draftTaxonomySort,
    draftBibSort,
    draftTimelineBucketId,
  ]);

  const handleApply = () => {
    onApply({
      eraId: draftEraId,
      letter: draftLetter,
      minBooksInput: sanitizeMinBooksInput(draftMinBooksInput),
      authorSort: draftAuthorSort,
      taxonomySort: draftTaxonomySort,
      bibSort: draftBibSort,
      timelineBucketId: draftTimelineBucketId,
      browseMode: draftBrowseMode,
      pageSize: draftPageSize,
    });
    onClose();
  };

  const handleReset = () => {
    setDraftEraId('');
    setDraftLetter('');
    setDraftMinBooksInput('');
    setDraftAuthorSort('books_desc');
    setDraftTaxonomySort('books_desc');
    setDraftBibSort('popular');
    setDraftTimelineBucketId('');
    setDraftBrowseMode('pagination');
    setDraftPageSize(24);
    onResetAll();
  };

  const handleRadioGroupKeyDown = <T extends string>(
    event: React.KeyboardEvent<HTMLDivElement>,
    options: readonly T[],
    current: T,
    onSelect: (value: T) => void
  ) => {
    if (options.length === 0) return;
    let nextIndex = options.indexOf(current);
    if (nextIndex === -1) nextIndex = 0;

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      nextIndex = (nextIndex + 1) % options.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      nextIndex = (nextIndex - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      event.preventDefault();
      nextIndex = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      nextIndex = options.length - 1;
    } else {
      return;
    }

    onSelect(options[nextIndex]);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    buttons[nextIndex]?.focus();
  };

  return (
    <BottomSheetDrawerShell
      isOpen={isOpen}
      onClose={onClose}
      title="Compendium Filters & Display"
      titleId="compendium-filter-title"
      subtitle={
        stagedFilterCount > 0
          ? `${stagedFilterCount} active ${stagedFilterCount === 1 ? 'filter' : 'filters'}`
          : 'Customize atlas view'
      }
      icon={<Filter className="w-4 h-4" />}
      dialogTestId="compendium-filter-drawer"
      backdropTestId="compendium-filter-backdrop"
      closeBtnTestId="compendium-filter-close-btn"
      resetBtnTestId="compendium-filter-reset-btn"
      applyBtnTestId="compendium-filter-apply-btn"
      headerPaddingClass="p-4 sm:p-6"
      activeFilterCount={stagedFilterCount}
      onResetAll={handleReset}
      onApply={handleApply}
    >
      {/* Author Bibliography / Collection Sort */}
      {isDetailView && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            {isCollectionView ? 'Collection Sort' : 'Bibliography Sort'}
          </h4>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label={isCollectionView ? 'Collection sort order' : 'Bibliography sort order'}
            onKeyDown={(e) =>
              handleRadioGroupKeyDown(
                e,
                BIB_SORT_OPTIONS.map((o) => o.value),
                draftBibSort,
                setDraftBibSort
              )
            }
          >
            {BIB_SORT_OPTIONS.map((option) => {
              const selected = draftBibSort === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setDraftBibSort(option.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Minimum Books (Numeric Type-In + Quick-Fill Chips) */}
      {!isDetailView && (activeTab === 'authors' || activeTab === 'timeline') && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            Minimum Books Per Author
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-32">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={draftMinBooksInput}
                onChange={(e) => setDraftMinBooksInput(sanitizeMinBooksInput(e.target.value))}
                placeholder="Any (3+)"
                aria-label="Drawer minimum books"
                data-testid="compendium-drawer-min-books-input"
                className="w-full h-9 pl-3 pr-7 rounded-lg border border-border bg-background text-xs font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {draftMinBooksInput && (
                <button
                  type="button"
                  onClick={() => setDraftMinBooksInput('')}
                  aria-label="Clear minimum books"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Minimum books presets">
              {MIN_BOOKS_PRESETS.map((preset) => {
                const selected = draftMinBooksInput === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDraftMinBooksInput(preset.value)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-foreground text-background border-foreground font-semibold'
                        : 'bg-card border-border text-foreground hover:border-primary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Historical Era (Authors) */}
      {!isDetailView && activeTab === 'authors' && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Historical Era
          </h4>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Historical era"
            onKeyDown={(e) =>
              handleRadioGroupKeyDown(
                e,
                LITERARY_ERAS.map((era) => era.id),
                draftEraId,
                setDraftEraId
              )
            }
          >
            {LITERARY_ERAS.map((era) => {
              const selected = draftEraId === era.id;
              return (
                <button
                  key={era.id || 'all'}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setDraftEraId(era.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                >
                  {era.id ? era.label : 'All Eras'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Author Sort Order */}
      {!isDetailView && activeTab === 'authors' && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            Sort Order
          </h4>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Author sort order"
            onKeyDown={(e) =>
              handleRadioGroupKeyDown(
                e,
                AUTHOR_SORT_OPTIONS.map((o) => o.value),
                draftAuthorSort,
                setDraftAuthorSort
              )
            }
          >
            {AUTHOR_SORT_OPTIONS.map((option) => {
              const selected = draftAuthorSort === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setDraftAuthorSort(option.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Initial Letter Jump (Authors) */}
      {!isDetailView && activeTab === 'authors' && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            Initial Letter
          </h4>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by initial letter">
            <button
              type="button"
              aria-pressed={draftLetter === ''}
              onClick={() => setDraftLetter('')}
              className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                draftLetter === ''
                  ? 'border-primary bg-primary text-primary-foreground font-bold'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              All
            </button>
            {ALPHABET.map((letter) => (
              <button
                key={letter}
                type="button"
                aria-pressed={draftLetter === letter}
                onClick={() => setDraftLetter(draftLetter === letter ? '' : letter)}
                className={`w-8 h-8 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                  draftLetter === letter
                    ? 'border-primary bg-primary text-primary-foreground font-bold'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {letter}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reading Lists / Categories / Genres / Languages Sort */}
      {!isDetailView &&
        (activeTab === 'reading_lists' ||
          activeTab === 'categories' ||
          activeTab === 'genres' ||
          activeTab === 'languages') && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            Sort Order
          </h4>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Directory sort order"
            onKeyDown={(e) =>
              handleRadioGroupKeyDown(
                e,
                TAXONOMY_SORT_OPTIONS.map((o) => o.value),
                draftTaxonomySort,
                setDraftTaxonomySort
              )
            }
          >
            {TAXONOMY_SORT_OPTIONS.map((option) => {
              const selected = draftTaxonomySort === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setDraftTaxonomySort(option.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Historical Period (Timeline) */}
      {!isDetailView && activeTab === 'timeline' && timelineBuckets.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            Historical Period
          </h4>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Timeline historical period"
            onKeyDown={(e) =>
              handleRadioGroupKeyDown(
                e,
                ['', ...timelineBuckets.map((b) => b.id)],
                draftTimelineBucketId,
                setDraftTimelineBucketId
              )
            }
          >
            <button
              type="button"
              role="radio"
              aria-checked={draftTimelineBucketId === ''}
              tabIndex={draftTimelineBucketId === '' ? 0 : -1}
              onClick={() => setDraftTimelineBucketId('')}
              className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium border transition-colors cursor-pointer ${
                draftTimelineBucketId === ''
                  ? 'bg-foreground text-background border-foreground shadow-xs'
                  : 'bg-card border-border text-foreground hover:border-primary'
              }`}
            >
              All Periods
            </button>
            {timelineBuckets.map((bucket) => {
              const selected = draftTimelineBucketId === bucket.id;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setDraftTimelineBucketId(bucket.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-sans font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-foreground text-background border-foreground shadow-xs'
                      : 'bg-card border-border text-foreground hover:border-primary'
                  }`}
                >
                  {bucket.label} ({bucket.authors.length})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Display & Browsing Mode */}
      {showBrowseControls && (
        <div className="space-y-4 pt-4 border-t border-border">
          <div className="space-y-2">
            <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
              Browsing Mode
            </h4>
            <SegmentedControl<CompendiumBrowseMode>
              ariaLabel="Drawer browsing mode"
              value={draftBrowseMode}
              onChange={setDraftBrowseMode}
              className="inline-flex items-center bg-muted p-0.5 rounded-md border border-border"
              optionClassName="px-3 py-1 rounded text-xs font-mono font-bold transition-all cursor-pointer"
              activeClassName="bg-card text-primary shadow-xs"
              inactiveClassName="text-muted-foreground hover:text-foreground"
              options={[
                { value: 'pagination', label: 'Pages' },
                { value: 'load_more', label: 'Load More' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
              {draftBrowseMode === 'pagination' ? 'Items Per Page' : 'Items Per Batch'}
            </h4>
            <SegmentedControl<CompendiumPageSize>
              ariaLabel="Drawer items per page"
              value={draftPageSize}
              onChange={setDraftPageSize}
              className="inline-flex items-center bg-muted p-0.5 rounded-md border border-border"
              optionClassName="px-3 py-1 rounded text-xs font-mono font-bold transition-all cursor-pointer"
              activeClassName="bg-card text-primary shadow-xs"
              inactiveClassName="text-muted-foreground hover:text-foreground"
              options={PAGE_SIZE_OPTIONS.map((size) => ({
                value: size,
                label: `${size}`,
              }))}
            />
          </div>
        </div>
      )}
    </BottomSheetDrawerShell>
  );
};
