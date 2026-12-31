import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumDirectoryFilterBar } from './CompendiumDirectoryFilterBar';

describe('CompendiumDirectoryFilterBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stages draft input and commits atomically on submit, supporting Escape and clear controls', () => {
    const onCommitFilters = vi.fn();
    const onClearQuery = vi.fn();
    const onClearMinBooks = vi.fn();
    const onResetFilters = vi.fn();
    const onSelectLetter = vi.fn();

    render(
      <CompendiumDirectoryFilterBar
        activeTab="authors"
        query=""
        minBooksInput=""
        selectedEraId=""
        selectedLetter=""
        authorSort="books_desc"
        taxonomySort="books_desc"
        activeFilterCount={0}
        activeTabCounts={{ filtered: 12, total: 50 }}
        onCommitFilters={onCommitFilters}
        onClearQuery={onClearQuery}
        onClearMinBooks={onClearMinBooks}
        onResetFilters={onResetFilters}
        onSelectLetter={onSelectLetter}
      />
    );

    const filterForm = screen.getByTestId('compendium-filter-form');
    expect(filterForm).toHaveClass('hidden', 'sm:flex');
    const searchInput = screen.getByTestId('compendium-search-input');
    fireEvent.change(searchInput, { target: { value: 'Austen' } });
    expect(onCommitFilters).not.toHaveBeenCalled();

    const minBooksInput = screen.getByTestId('compendium-min-books-input');
    fireEvent.change(minBooksInput, { target: { value: '5a' } });
    expect(minBooksInput).toHaveValue('5');

    fireEvent.submit(screen.getByTestId('compendium-filter-form'));
    expect(onCommitFilters).toHaveBeenCalledWith({
      query: 'Austen',
      minBooksInput: '5',
      eraId: '',
      authorSort: 'books_desc',
      taxonomySort: 'books_desc',
    });

    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(onClearQuery).toHaveBeenCalledTimes(1);

    const azBar = screen.getByLabelText('Filter authors by initial letter');
    expect(azBar).not.toHaveAttribute('data-no-swipe');
    expect(azBar).toHaveClass('hidden', 'sm:flex');
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(onSelectLetter).toHaveBeenCalledWith('A');
  });

  it('toggles active letter off and hides form on eras tab', () => {
    const onSelectLetter = vi.fn();
    const onResetFilters = vi.fn();

    const { rerender } = render(
      <CompendiumDirectoryFilterBar
        activeTab="authors"
        query="Jane"
        minBooksInput="2"
        selectedEraId=""
        selectedLetter="J"
        authorSort="name_asc"
        taxonomySort="books_desc"
        activeFilterCount={2}
        activeTabCounts={{ filtered: 3, total: 100 }}
        onCommitFilters={vi.fn()}
        onClearQuery={vi.fn()}
        onClearMinBooks={vi.fn()}
        onResetFilters={onResetFilters}
        onSelectLetter={onSelectLetter}
      />
    );

    expect(screen.getByTestId('compendium-filter-count-badge')).toHaveTextContent('3 / 100');
    fireEvent.click(screen.getByRole('button', { name: 'J' }));
    expect(onSelectLetter).toHaveBeenCalledWith('');

    fireEvent.click(screen.getByTestId('compendium-clear-filters-btn'));
    expect(onResetFilters).toHaveBeenCalledTimes(1);

    rerender(
      <CompendiumDirectoryFilterBar
        activeTab="eras"
        query=""
        minBooksInput=""
        selectedEraId=""
        selectedLetter=""
        authorSort="books_desc"
        taxonomySort="books_desc"
        activeFilterCount={0}
        activeTabCounts={null}
        onCommitFilters={vi.fn()}
        onClearQuery={vi.fn()}
        onClearMinBooks={vi.fn()}
        onResetFilters={onResetFilters}
        onSelectLetter={onSelectLetter}
      />
    );

    expect(screen.queryByTestId('compendium-filter-form')).not.toBeInTheDocument();
  });

  it('shows taxonomy sort dropdown on genres and languages tabs', () => {
    const { rerender } = render(
      <CompendiumDirectoryFilterBar
        activeTab="genres"
        query=""
        minBooksInput=""
        selectedEraId=""
        selectedLetter=""
        authorSort="books_desc"
        taxonomySort="books_desc"
        activeFilterCount={0}
        activeTabCounts={{ filtered: 32, total: 32 }}
        onCommitFilters={vi.fn()}
        onClearQuery={vi.fn()}
        onClearMinBooks={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectLetter={vi.fn()}
      />
    );
    expect(screen.getByTestId('compendium-taxonomy-sort-select')).toBeInTheDocument();

    rerender(
      <CompendiumDirectoryFilterBar
        activeTab="languages"
        query=""
        minBooksInput=""
        selectedEraId=""
        selectedLetter=""
        authorSort="books_desc"
        taxonomySort="name_asc"
        activeFilterCount={1}
        activeTabCounts={{ filtered: 20, total: 20 }}
        onCommitFilters={vi.fn()}
        onClearQuery={vi.fn()}
        onClearMinBooks={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectLetter={vi.fn()}
      />
    );
    expect(screen.getByTestId('compendium-taxonomy-sort-select')).toHaveValue('name_asc');

    rerender(
      <CompendiumDirectoryFilterBar
        activeTab="observatory"
        query=""
        minBooksInput=""
        selectedEraId=""
        selectedLetter=""
        authorSort="books_desc"
        taxonomySort="books_desc"
        activeFilterCount={0}
        activeTabCounts={null}
        onCommitFilters={vi.fn()}
        onClearQuery={vi.fn()}
        onClearMinBooks={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectLetter={vi.fn()}
      />
    );
    expect(screen.queryByTestId('compendium-filter-form')).not.toBeInTheDocument();
  });
});
