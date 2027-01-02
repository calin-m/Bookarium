import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumBottomDock, type CompendiumBottomDockProps } from './CompendiumBottomDock';

const makeProps = (overrides: Partial<CompendiumBottomDockProps> = {}): CompendiumBottomDockProps => ({
  isVisible: true,
  isDossierOpen: false,
  isAuthorView: false,
  activeTab: 'authors',
  query: '',
  onQueryChange: vi.fn(),
  onBackToDirectory: vi.fn(),
  isFiltersOpen: false,
  onOpenFilters: vi.fn(),
  activeFilterCount: 0,
  showFiltersButton: true,
  showQuickSortButton: true,
  quickSortLabel: 'Sort authors A–Z',
  onQuickSortToggle: vi.fn(),
  ...overrides,
});

describe('CompendiumBottomDock', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('hides cleanly when Book Dossier dialog is open', () => {
    render(<CompendiumBottomDock {...makeProps({ isDossierOpen: true })} />);
    expect(screen.queryByTestId('compendium-bottom-dock')).not.toBeInTheDocument();
  });

  it('guards the floating dock container with data-no-swipe="true"', () => {
    render(<CompendiumBottomDock {...makeProps()} />);
    const dock = screen.getByTestId('compendium-bottom-dock');
    expect(dock.closest('[data-no-swipe="true"]')).not.toBeNull();
  });

  it('toggles floating Search popover, syncs query, clears, and dismisses with Escape', () => {
    const onQueryChange = vi.fn();
    const { rerender } = render(<CompendiumBottomDock {...makeProps({ onQueryChange })} />);

    fireEvent.click(screen.getByTestId('compendium-dock-search-btn'));
    const input = screen.getByLabelText('Quick filter compendium');
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'austen' } });
    expect(onQueryChange).toHaveBeenCalledWith('austen');

    rerender(<CompendiumBottomDock {...makeProps({ query: 'austen', onQueryChange })} />);
    fireEvent.click(screen.getByLabelText('Clear filter'));
    expect(onQueryChange).toHaveBeenCalledWith('');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('compendium-dock-search-panel')).not.toBeInTheDocument();
  });

  it('opens slide-in filter drawer with active badge count and supports Quick Sort toggle', () => {
    const onOpenFilters = vi.fn();
    const onQuickSortToggle = vi.fn();

    render(
      <CompendiumBottomDock
        {...makeProps({
          activeFilterCount: 2,
          onOpenFilters,
          onQuickSortToggle,
        })}
      />
    );

    expect(screen.getByTestId('compendium-dock-filters-badge')).toHaveTextContent('2');
    expect(screen.getByTestId('compendium-dock-filters-btn')).toHaveClass('w-10', 'h-10');
    fireEvent.click(screen.getByTestId('compendium-dock-filters-btn'));
    expect(onOpenFilters).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('compendium-dock-sort-btn'));
    expect(onQuickSortToggle).toHaveBeenCalledTimes(1);
  });

  it('switches to Back to Directory button in Author view', () => {
    const onBackToDirectory = vi.fn();

    render(
      <CompendiumBottomDock
        {...makeProps({ isAuthorView: true, onBackToDirectory })}
      />
    );

    fireEvent.click(screen.getByTestId('compendium-dock-back-btn'));
    expect(onBackToDirectory).toHaveBeenCalledTimes(1);
  });

  it('mutes Scroll to top at top of page and scrolls smoothly when scrolled down', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { rerender } = render(<CompendiumBottomDock {...makeProps()} />);

    const topBtn = screen.getByTestId('compendium-dock-top-btn');
    expect(topBtn).toBeDisabled();

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 400 });
    fireEvent.scroll(window);
    rerender(<CompendiumBottomDock {...makeProps()} />);
    expect(screen.getByTestId('compendium-dock-top-btn')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('compendium-dock-top-btn'));
    expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  });

  it('hides the empty dock at scroll top on Historical Eras when no primary actions exist, and reveals once scrolled', () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const { rerender } = render(
      <CompendiumBottomDock
        {...makeProps({
          activeTab: 'eras',
          showFiltersButton: false,
          showQuickSortButton: false,
        })}
      />
    );

    expect(screen.getByTestId('compendium-bottom-dock')).toHaveClass('opacity-0');

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 300 });
    fireEvent.scroll(window);
    rerender(
      <CompendiumBottomDock
        {...makeProps({
          activeTab: 'eras',
          showFiltersButton: false,
          showQuickSortButton: false,
        })}
      />
    );
    expect(screen.getByTestId('compendium-bottom-dock')).not.toHaveClass('opacity-0');
    expect(screen.getByTestId('compendium-dock-top-btn')).not.toBeDisabled();

    // COMP-12: Collection detail view shows Back to Directory button and hides inline search
    rerender(
      <CompendiumBottomDock
        {...makeProps({ isCollectionView: true, isAuthorView: false })}
      />
    );
    expect(screen.getByTestId('compendium-dock-back-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-dock-search-btn')).not.toBeInTheDocument();

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    fireEvent.scroll(window);
    rerender(
      <CompendiumBottomDock
        {...makeProps({
          activeTab: 'observatory',
          isCollectionView: false,
          isAuthorView: false,
          showFiltersButton: false,
          showQuickSortButton: false,
        })}
      />
    );
    expect(screen.getByTestId('compendium-bottom-dock')).toHaveClass('opacity-0');
  });
});
