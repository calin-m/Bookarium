import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AccountLibraryDefaultsSubPanel } from './AccountLibraryDefaultsSubPanel';

describe('AccountLibraryDefaultsSubPanel', () => {
  it('renders accessible defaults and emits updates for Catalog, Bookshelf, and Compendium', () => {
    const props = {
      catalogViewMode: 'grid' as const,
      onCatalogViewModeChange: vi.fn(),
      catalogPageSize: 12 as const,
      onCatalogPageSizeChange: vi.fn(),
      bookshelfViewMode: 'shelf' as const,
      onBookshelfViewModeChange: vi.fn(),
      compendiumBrowseMode: 'pagination' as const,
      onCompendiumBrowseModeChange: vi.fn(),
      compendiumPageSize: 24 as const,
      onCompendiumPageSizeChange: vi.fn(),
    };

    render(<AccountLibraryDefaultsSubPanel {...props} />);

    expect(screen.getByTestId('pref-catalog-view-grid')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('pref-catalog-size-12')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('pref-bookshelf-view-shelf')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('pref-compendium-mode-pagination')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByTestId('pref-compendium-size-24')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('pref-catalog-view-shelf'));
    fireEvent.click(screen.getByTestId('pref-catalog-size-24'));
    fireEvent.click(screen.getByTestId('pref-bookshelf-view-grid'));
    fireEvent.click(screen.getByTestId('pref-compendium-mode-load_more'));
    fireEvent.click(screen.getByTestId('pref-compendium-size-48'));

    expect(props.onCatalogViewModeChange).toHaveBeenCalledWith('shelf');
    expect(props.onCatalogPageSizeChange).toHaveBeenCalledWith(24);
    expect(props.onBookshelfViewModeChange).toHaveBeenCalledWith('grid');
    expect(props.onCompendiumBrowseModeChange).toHaveBeenCalledWith('load_more');
    expect(props.onCompendiumPageSizeChange).toHaveBeenCalledWith(48);
  });
});
