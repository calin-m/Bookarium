'use client';

/**
 * @module src/components/account/AccountLibraryDefaultsSubPanel
 * @scope Preferences Studio card exposing cloud-synced default view layouts and page sizes for Catalog (`catalogViewMode`, `catalogPageSize`), Bookshelf (`bookshelfViewMode`), and Compendium (`compendiumBrowseMode`, `compendiumPageSize`).
 * @invariant Render accessible `aria-pressed` segmented button controls synced via `on*` callbacks from `ConnectedAccountPreferencesSection` with zero direct store imports.
 * @rationale Grouping Catalog, Bookshelf, and Compendium browsing defaults inside `/account` gives scholars one durable place to configure library presentation across devices.
 * @adr ADR-009, ADR-080, ADR-093
 */

import React from 'react';
import { Compass, LayoutGrid, Library } from 'lucide-react';
import type {
  BookshelfViewMode,
  CatalogPageSizePref,
  CatalogViewModePref,
  CompendiumBrowseModePref,
  CompendiumPageSizePref,
} from '@/stores/usePreferencesStore';

export interface AccountLibraryDefaultsSubPanelProps {
  catalogViewMode: CatalogViewModePref;
  onCatalogViewModeChange: (mode: CatalogViewModePref) => void;
  catalogPageSize: CatalogPageSizePref;
  onCatalogPageSizeChange: (size: CatalogPageSizePref) => void;
  bookshelfViewMode: BookshelfViewMode;
  onBookshelfViewModeChange: (mode: BookshelfViewMode) => void;
  compendiumBrowseMode: CompendiumBrowseModePref;
  onCompendiumBrowseModeChange: (mode: CompendiumBrowseModePref) => void;
  compendiumPageSize: CompendiumPageSizePref;
  onCompendiumPageSizeChange: (size: CompendiumPageSizePref) => void;
}

const OPTION_BASE =
  'px-3 py-2 rounded-xl border text-xs font-mono font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const optionClasses = (active: boolean) =>
  `${OPTION_BASE} ${
    active
      ? 'bg-primary/10 border-primary text-primary shadow-xs'
      : 'bg-muted/30 border-border hover:bg-muted text-muted-foreground'
  }`;

export const AccountLibraryDefaultsSubPanel: React.FC<AccountLibraryDefaultsSubPanelProps> = ({
  catalogViewMode,
  onCatalogViewModeChange,
  catalogPageSize,
  onCatalogPageSizeChange,
  bookshelfViewMode,
  onBookshelfViewModeChange,
  compendiumBrowseMode,
  onCompendiumBrowseModeChange,
  compendiumPageSize,
  onCompendiumPageSizeChange,
}) => {
  return (
    <div
      id="preferences-subpanel-library"
      data-testid="preferences-library-defaults-panel"
      className="bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs space-y-6"
    >
      <div className="border-b border-border pb-4 space-y-1">
        <h2 className="text-sm font-mono uppercase tracking-wider text-muted-foreground font-bold flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>Library &amp; Browsing Defaults</span>
        </h2>
        <p className="text-xs font-sans text-muted-foreground">
          Default layouts and page sizes synced across your devices for Catalog, Bookshelf, and Compendium.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Catalog Defaults */}
        <div className="space-y-4 p-4 rounded-2xl border border-border bg-muted/20">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-foreground">
            <LayoutGrid className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>Catalog</span>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono text-muted-foreground block">
              Default Layout
            </span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Catalog default layout">
              <button
                type="button"
                aria-pressed={catalogViewMode === 'grid'}
                data-testid="pref-catalog-view-grid"
                onClick={() => onCatalogViewModeChange('grid')}
                className={optionClasses(catalogViewMode === 'grid')}
              >
                Grid
              </button>
              <button
                type="button"
                aria-pressed={catalogViewMode === 'shelf'}
                data-testid="pref-catalog-view-shelf"
                onClick={() => onCatalogViewModeChange('shelf')}
                className={optionClasses(catalogViewMode === 'shelf')}
              >
                Shelf
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono text-muted-foreground block">
              Books Per Page
            </span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Catalog books per page">
              {([6, 12, 24] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={catalogPageSize === size}
                  data-testid={`pref-catalog-size-${size}`}
                  onClick={() => onCatalogPageSizeChange(size)}
                  className={optionClasses(catalogPageSize === size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bookshelf Defaults */}
        <div className="space-y-4 p-4 rounded-2xl border border-border bg-muted/20">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-foreground">
            <Library className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>Bookshelf</span>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono text-muted-foreground block">
              Default Layout
            </span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Bookshelf default layout">
              <button
                type="button"
                aria-pressed={bookshelfViewMode === 'shelf'}
                data-testid="pref-bookshelf-view-shelf"
                onClick={() => onBookshelfViewModeChange('shelf')}
                className={optionClasses(bookshelfViewMode === 'shelf')}
              >
                Shelf
              </button>
              <button
                type="button"
                aria-pressed={bookshelfViewMode === 'grid'}
                data-testid="pref-bookshelf-view-grid"
                onClick={() => onBookshelfViewModeChange('grid')}
                className={optionClasses(bookshelfViewMode === 'grid')}
              >
                Grid
              </button>
            </div>
          </div>
        </div>

        {/* Compendium Defaults */}
        <div className="space-y-4 p-4 rounded-2xl border border-border bg-muted/20">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-foreground">
            <Compass className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>Compendium</span>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono text-muted-foreground block">
              Browsing Mode
            </span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Compendium browsing mode">
              <button
                type="button"
                aria-pressed={compendiumBrowseMode === 'pagination'}
                data-testid="pref-compendium-mode-pagination"
                onClick={() => onCompendiumBrowseModeChange('pagination')}
                className={optionClasses(compendiumBrowseMode === 'pagination')}
              >
                Pagination
              </button>
              <button
                type="button"
                aria-pressed={compendiumBrowseMode === 'load_more'}
                data-testid="pref-compendium-mode-load_more"
                onClick={() => onCompendiumBrowseModeChange('load_more')}
                className={optionClasses(compendiumBrowseMode === 'load_more')}
              >
                Load More
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-mono text-muted-foreground block">
              Items Per Page
            </span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Compendium items per page">
              {([12, 24, 48] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={compendiumPageSize === size}
                  data-testid={`pref-compendium-size-${size}`}
                  onClick={() => onCompendiumPageSizeChange(size)}
                  className={optionClasses(compendiumPageSize === size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
