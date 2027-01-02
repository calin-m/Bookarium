'use client';

/**
 * @module src/components/compendium/CompendiumDirectoryFilterBar
 * @scope Inline search, minimum-books, historical-era, sort filter form (`data-testid="compendium-filter-form"`) and A–Z initial-letter jump bar for `/compendium` directory browsing.
 * @invariant Stage `draftQuery`, `draftMinBooksInput`, `draftEraId`, `draftAuthorSort`, and `draftTaxonomySort` locally and sync from committed props during render via `prevInlineSync` (zero `setState`-in-`useEffect`), isolating keystrokes from the parent directory grid until `<form>` submit (`Filter` button or `Enter`); keep immediate clear on `Escape` and clear buttons; hide the form when `activeTab === 'eras'` or `activeTab === 'observatory'` and on `< 640px` mobile screens (`hidden sm:flex`) in favor of `CompendiumBottomDock` + `CompendiumFilterDrawer`; hide the inline A–Z jump bar on `< 640px` mobile screens (`hidden sm:flex`) to avoid duplicating the drawer grid; and omit `data-no-swipe` from the wrapped A–Z jump bar so horizontal view swipes stay uninterrupted.
 * @rationale Isolating draft input state inside its own leaf component prevents typing in the Compendium filter box from re-rendering 48 author cards or timeline buckets on every keystroke.
 * @adr ADR-080, ADR-090, ADR-093
 */

import React, { useState } from 'react';
import { Filter, Hourglass, Search, X } from 'lucide-react';
import { LITERARY_ERAS } from '@/config/catalog-filters';
import type { CompendiumAuthorSort, CompendiumTaxonomySort } from '@/lib/compendium-utils';
import type { CompendiumTab } from '@/components/compendium/CompendiumClient';
import {
  CollectionSortDropdown,
  type SortOption,
} from '@/components/presentation/CollectionSortDropdown';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const AUTHOR_SORT_OPTIONS: SortOption[] = [
  { value: 'books_desc', label: 'Most Books' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'birth_asc', label: 'Earliest Born' },
  { value: 'death_desc', label: 'Latest Deceased' },
];

const TAXONOMY_SORT_OPTIONS: SortOption[] = [
  { value: 'books_desc', label: 'Most Volumes' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
];

const ERA_FILTER_OPTIONS: SortOption[] = [
  { value: '', label: 'All Eras' },
  ...LITERARY_ERAS.filter((era) => era.id).map((era) => ({
    value: era.id,
    label: era.label,
  })),
];

export interface CompendiumInlineFilterCommit {
  query: string;
  minBooksInput: string;
  eraId: string;
  authorSort: CompendiumAuthorSort;
  taxonomySort: CompendiumTaxonomySort;
}

export interface CompendiumDirectoryFilterBarProps {
  activeTab: CompendiumTab;
  query: string;
  minBooksInput: string;
  selectedEraId: string;
  selectedLetter: string;
  authorSort: CompendiumAuthorSort;
  taxonomySort: CompendiumTaxonomySort;
  activeFilterCount: number;
  activeTabCounts: { filtered: number; total: number } | null;
  onCommitFilters: (next: CompendiumInlineFilterCommit) => void;
  onClearQuery: () => void;
  onClearMinBooks: () => void;
  onResetFilters: () => void;
  onSelectLetter: (letter: string) => void;
}

export const CompendiumDirectoryFilterBar: React.FC<CompendiumDirectoryFilterBarProps> = ({
  activeTab,
  query,
  minBooksInput,
  selectedEraId,
  selectedLetter,
  authorSort,
  taxonomySort,
  activeFilterCount,
  activeTabCounts,
  onCommitFilters,
  onClearQuery,
  onClearMinBooks,
  onResetFilters,
  onSelectLetter,
}) => {
  const [draftQuery, setDraftQuery] = useState(query);
  const [draftMinBooksInput, setDraftMinBooksInput] = useState(minBooksInput);
  const [draftEraId, setDraftEraId] = useState(selectedEraId);
  const [draftAuthorSort, setDraftAuthorSort] = useState<CompendiumAuthorSort>(authorSort);
  const [draftTaxonomySort, setDraftTaxonomySort] = useState<CompendiumTaxonomySort>(taxonomySort);

  const [prevInlineSync, setPrevInlineSync] = useState({
    query,
    minBooksInput,
    selectedEraId,
    authorSort,
    taxonomySort,
  });
  if (
    prevInlineSync.query !== query ||
    prevInlineSync.minBooksInput !== minBooksInput ||
    prevInlineSync.selectedEraId !== selectedEraId ||
    prevInlineSync.authorSort !== authorSort ||
    prevInlineSync.taxonomySort !== taxonomySort
  ) {
    setPrevInlineSync({ query, minBooksInput, selectedEraId, authorSort, taxonomySort });
    setDraftQuery(query);
    setDraftMinBooksInput(minBooksInput);
    setDraftEraId(selectedEraId);
    setDraftAuthorSort(authorSort);
    setDraftTaxonomySort(taxonomySort);
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onCommitFilters({
      query: draftQuery,
      minBooksInput: draftMinBooksInput,
      eraId: draftEraId,
      authorSort: draftAuthorSort,
      taxonomySort: draftTaxonomySort,
    });
  };

  return (
    <>
      {activeTab !== 'eras' && activeTab !== 'observatory' && (
        <form
          onSubmit={handleSubmit}
          data-testid="compendium-filter-form"
          className="relative z-10 hidden sm:flex flex-col md:flex-row md:items-center items-stretch justify-between gap-2 sm:gap-3 p-2.5 sm:p-3 bg-card border border-border rounded-xl shadow-booksaw"
        >
          <Input
            variant="search"
            type="text"
            data-testid="compendium-search-input"
            containerClassName="flex-1 min-w-0 md:min-w-[220px]"
            icon={<Search className="w-4 h-4" aria-hidden="true" />}
            iconWrapperClassName="left-3 top-1/2 -translate-y-1/2 justify-center"
            value={draftQuery}
            onChange={(e) => setDraftQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDraftQuery('');
                onClearQuery();
              }
            }}
            onClear={() => {
              setDraftQuery('');
              onClearQuery();
            }}
            showClear={Boolean(draftQuery.trim() || query.trim())}
            clearAriaLabel="Clear search"
            clearTitle="Clear search (Esc)"
            clearButtonClassName="right-2.5 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            clearIcon={<X className="w-3.5 h-3.5" />}
            rightAdornment={
              (query.trim() || activeFilterCount > 0) && activeTabCounts ? (
                <span
                  data-testid="compendium-filter-count-badge"
                  className="text-[10px] sm:text-[11px] font-mono font-medium px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground border border-border select-none"
                  aria-live="polite"
                >
                  {activeTabCounts.filtered} / {activeTabCounts.total}
                </span>
              ) : undefined
            }
            placeholder={
              activeTab === 'timeline'
                ? 'Filter dated authors…'
                : `Filter ${activeTab.replace('_', ' ')}…`
            }
            aria-label={
              activeTab === 'timeline'
                ? 'Filter dated authors'
                : `Filter ${activeTab.replace('_', ' ')}`
            }
            className={`w-full h-9 pl-9 ${
              (query.trim() || activeFilterCount > 0) && activeTabCounts ? 'pr-24' : 'pr-8'
            } text-xs font-sans rounded-lg border border-border bg-background hover:border-primary/40 focus:outline-hidden focus:border-primary focus:ring-1 focus:ring-primary text-foreground placeholder:text-muted-foreground/70 placeholder:truncate transition-all shadow-2xs`}
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(activeTab === 'authors' || activeTab === 'timeline') && (
              <div className="relative w-28 sm:w-32 shrink-0">
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={draftMinBooksInput}
                  onChange={(e) =>
                    setDraftMinBooksInput(e.target.value.replace(/\D/g, '').slice(0, 3))
                  }
                  onClear={() => {
                    setDraftMinBooksInput('');
                    onClearMinBooks();
                  }}
                  showClear={Boolean(draftMinBooksInput || minBooksInput)}
                  clearAriaLabel="Clear minimum books"
                  clearButtonClassName="right-1.5 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  clearIcon={<X className="w-3 h-3" />}
                  placeholder="Min books"
                  aria-label="Minimum books per author"
                  data-testid="compendium-min-books-input"
                  className="w-full h-9 pl-3 pr-7 text-xs font-mono rounded-lg border border-border bg-background hover:border-primary/40 focus:outline-hidden focus:border-primary focus:ring-1 focus:ring-primary text-foreground placeholder:text-muted-foreground/70 transition-all shadow-2xs"
                />
              </div>
            )}

            {activeTab === 'authors' && (
              <>
                <CollectionSortDropdown
                  value={draftEraId}
                  onChange={setDraftEraId}
                  options={ERA_FILTER_OPTIONS}
                  ariaLabel="Filter authors by historical era"
                  icon={<Hourglass className="w-3.5 h-3.5" aria-hidden="true" />}
                  dataTestId="compendium-era-dropdown"
                  selectTestId="compendium-era-select"
                  className="min-w-[130px] sm:min-w-[155px]"
                />

                <CollectionSortDropdown
                  value={draftAuthorSort}
                  onChange={(val) => setDraftAuthorSort(val as CompendiumAuthorSort)}
                  options={AUTHOR_SORT_OPTIONS}
                  ariaLabel="Sort authors"
                  dataTestId="compendium-author-sort-dropdown"
                  selectTestId="compendium-author-sort-select"
                  className="min-w-[135px] sm:min-w-[160px]"
                />
              </>
            )}

            {(activeTab === 'reading_lists' ||
              activeTab === 'categories' ||
              activeTab === 'genres' ||
              activeTab === 'languages') && (
              <CollectionSortDropdown
                value={draftTaxonomySort}
                onChange={(val) => setDraftTaxonomySort(val as CompendiumTaxonomySort)}
                options={TAXONOMY_SORT_OPTIONS}
                ariaLabel="Sort directory items"
                dataTestId="compendium-taxonomy-sort-dropdown"
                selectTestId="compendium-taxonomy-sort-select"
                className="min-w-[140px] sm:min-w-[165px]"
              />
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                data-testid="compendium-apply-filters-btn"
                className="h-9 px-3.5 text-xs font-mono uppercase tracking-wider font-bold gap-1.5 rounded-lg shrink-0"
              >
                <Filter className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Filter</span>
              </Button>

              {(activeFilterCount > 0 || Boolean(query.trim())) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onResetFilters}
                  data-testid="compendium-clear-filters-btn"
                  aria-label="Clear compendium filters"
                  title="Clear compendium filters"
                  className="h-9 px-2.5 rounded-lg shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </form>
      )}

      {activeTab === 'authors' && (
        <div
          className="hidden sm:flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Filter authors by initial letter"
        >
          <button
            type="button"
            aria-pressed={selectedLetter === ''}
            onClick={() => onSelectLetter('')}
            className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
              selectedLetter === ''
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
              aria-pressed={selectedLetter === letter}
              onClick={() => onSelectLetter(selectedLetter === letter ? '' : letter)}
              className={`w-7 h-7 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                selectedLetter === letter
                  ? 'border-primary bg-primary text-primary-foreground font-bold'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {letter}
            </button>
          ))}
        </div>
      )}
    </>
  );
};
