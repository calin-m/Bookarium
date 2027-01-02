'use client';

/**
 * @module src/components/compendium/CompendiumBottomDock
 * @scope Floating bottom capsule dock for `/compendium` built on `AmbientCapsuleDock` and `useAmbientDockScrollState`, offering quick Search (or Back to Directory in `?author=` / `?collection=` modes), a slide-in `CompendiumFilterDrawer` trigger with active counter badge, 1-tap Quick Sort toggle, and context-aware Scroll to Top.
 * @invariant Reuse `AmbientCapsuleDock` + `useAmbientDockScrollState` + `resolveAccessibleScrollBehavior('smooth')`, delegate multi-field filtering to `<CompendiumFilterDrawer />` via `onOpenFilters` (mirroring `CatalogMobileBottomDock`), hide cleanly whenever `isDossierOpen` is true while the full-page inline book dossier view is open, hide the empty disabled Scroll-to-Top capsule at scroll top when no primary actions are available (e.g. `Historical Eras`, `Observatory`), keep pinned awake when `isAtTop && hasPrimaryActions` or while Search/Filter drawer is open, dismiss open Search popover on `Escape` or outside `pointerdown`, and perform `0` network calls.
 * @rationale Adapting Bookarium's shared frosted capsule dock gives `/compendium` mobile-friendly one-handed search, drawer filtering, sorting, and back-to-top ergonomics consistent with Catalog, Bookshelf, Notebook, and Account.
 * @adr ADR-080, ADR-093
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAmbientDockScrollState } from '@/hooks/useAmbientDockScrollState';
import { AmbientCapsuleDock } from '@/components/ui/AmbientCapsuleDock';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';
import type { CompendiumTab } from '@/components/compendium/CompendiumClient';

export interface CompendiumBottomDockProps {
  isVisible?: boolean;
  isDossierOpen?: boolean;
  isAuthorView: boolean;
  isCollectionView?: boolean;
  activeTab: CompendiumTab;
  query: string;
  onQueryChange: (next: string) => void;
  onBackToDirectory: () => void;
  isFiltersOpen: boolean;
  onOpenFilters: () => void;
  activeFilterCount: number;
  showFiltersButton: boolean;
  showQuickSortButton: boolean;
  quickSortLabel: string;
  onQuickSortToggle: () => void;
  threshold?: number;
  idleTimeoutMs?: number;
}

export const CompendiumBottomDock: React.FC<CompendiumBottomDockProps> = ({
  isVisible,
  isDossierOpen = false,
  isAuthorView,
  isCollectionView = false,
  activeTab,
  query,
  onQueryChange,
  onBackToDirectory,
  isFiltersOpen,
  onOpenFilters,
  activeFilterCount,
  showFiltersButton,
  showQuickSortButton,
  quickSortLabel,
  onQuickSortToggle,
  threshold = 200,
  idleTimeoutMs = 1600,
}) => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const {
    effectiveVisible,
    isAtTop,
    isDockDimmed,
    handlePointerEnter,
    handlePointerLeave,
    handlePointerDown,
  } = useAmbientDockScrollState({
    isVisible: isDossierOpen ? false : isVisible,
    threshold,
    idleTimeoutMs,
    isPinnedAwake: isSearchOpen || isFiltersOpen,
  });

  useEffect(() => {
    if (isSearchOpen) {
      searchInputRef.current?.focus();
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isSearchOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSearchOpen(false);
      }
    };
    const handleOutsidePointer = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleOutsidePointer);
    };
  }, [isSearchOpen]);

  if (isDossierOpen) {
    return null;
  }

  const isDetailView = isAuthorView || isCollectionView;
  const showSearchButton =
    !isDetailView && activeTab !== 'eras' && activeTab !== 'observatory';
  const hasPrimaryActions =
    isDetailView || showSearchButton || showFiltersButton || showQuickSortButton;

  return (
    <div ref={containerRef} data-no-swipe="true">
      {effectiveVisible && isSearchOpen && showSearchButton && (
        <div
          data-testid="compendium-dock-search-panel"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] inset-x-0 mx-auto w-[min(92vw,24rem)] z-40 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-2.5 shadow-xl"
        >
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={
                activeTab === 'timeline'
                  ? 'Filter dated authors…'
                  : `Filter ${activeTab.replace('_', ' ')}…`
              }
              aria-label="Quick filter compendium"
              className="w-full h-9 pl-9 pr-8 rounded-xl border border-border bg-background text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear filter"
                className="absolute right-2 p-1 rounded-full text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <AmbientCapsuleDock
        effectiveVisible={effectiveVisible && (hasPrimaryActions || !isAtTop)}
        isDockDimmed={isDockDimmed && !(isAtTop && hasPrimaryActions)}
        asideTestId="compendium-bottom-dock"
        auraTestId="compendium-dock-ambient-aura"
        ariaLabel="Compendium quick controls"
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
      >
        {isDetailView ? (
          <>
            <button
              type="button"
              data-testid="compendium-dock-back-btn"
              onClick={onBackToDirectory}
              aria-label="Back to directory"
              title="Back to directory"
              className="w-10 h-10 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="h-4 w-[1px] bg-border" />
          </>
        ) : showSearchButton ? (
          <>
            <button
              type="button"
              data-testid="compendium-dock-search-btn"
              onClick={() => setIsSearchOpen((prev) => !prev)}
              aria-label={isSearchOpen ? 'Close search' : 'Search compendium'}
              aria-expanded={isSearchOpen}
              title={query ? `Filter: "${query}"` : 'Search compendium'}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isSearchOpen || query.trim().length > 0
                  ? 'text-primary bg-primary/10'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>
            <div className="h-4 w-[1px] bg-border" />
          </>
        ) : null}

        {showFiltersButton && (
          <>
            <button
              type="button"
              data-testid="compendium-dock-filters-btn"
              onClick={() => {
                setIsSearchOpen(false);
                onOpenFilters();
              }}
              aria-label={isFiltersOpen ? 'Close filters' : 'Open filters'}
              aria-expanded={isFiltersOpen}
              title={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters & Display'}
              className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isFiltersOpen || activeFilterCount > 0
                  ? 'text-primary bg-primary/10'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              {activeFilterCount > 0 && (
                <span
                  data-testid="compendium-dock-filters-badge"
                  className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] flex items-center justify-center font-mono font-bold bg-primary text-primary-foreground border border-background shadow-xs pointer-events-none"
                >
                  {activeFilterCount}
                </span>
              )}
            </button>
            <div className="h-4 w-[1px] bg-border" />
          </>
        )}

        {showQuickSortButton && (
          <>
            <button
              type="button"
              data-testid="compendium-dock-sort-btn"
              onClick={onQuickSortToggle}
              aria-label={quickSortLabel}
              title={quickSortLabel}
              className="w-10 h-10 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
            <div className="h-4 w-[1px] bg-border" />
          </>
        )}

        <button
          type="button"
          data-testid="compendium-dock-top-btn"
          onClick={
            isAtTop
              ? undefined
              : () =>
                  window.scrollTo({
                    top: 0,
                    behavior: resolveAccessibleScrollBehavior('smooth'),
                  })
          }
          disabled={isAtTop}
          aria-disabled={isAtTop}
          aria-label="Scroll to top"
          title={isAtTop ? 'Already at top' : 'Scroll to top'}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
            isAtTop
              ? 'opacity-25 pointer-events-none text-muted-foreground'
              : 'text-muted-foreground hover:text-primary hover:bg-muted cursor-pointer'
          }`}
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      </AmbientCapsuleDock>
    </div>
  );
};
