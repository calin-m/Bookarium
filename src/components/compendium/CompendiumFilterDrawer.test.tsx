import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  CompendiumFilterDrawer,
  type CompendiumFilterDrawerProps,
} from './CompendiumFilterDrawer';

const makeProps = (
  overrides: Partial<CompendiumFilterDrawerProps> = {}
): CompendiumFilterDrawerProps => ({
  isOpen: true,
  onClose: vi.fn(),
  isAuthorView: false,
  activeTab: 'authors',
  selectedEraId: '',
  selectedLetter: '',
  minBooksInput: '',
  authorSort: 'books_desc',
  taxonomySort: 'books_desc',
  bibSort: 'popular',
  selectedTimelineBucketId: '',
  timelineBuckets: [
    {
      id: 'c19',
      label: '19th Century',
      rangeLabel: '1800–1899',
      startYear: 1800,
      endYear: 1899,
      authors: [],
    },
  ],
  browseMode: 'pagination',
  pageSize: 24,
  onApply: vi.fn(),
  onResetAll: vi.fn(),
  ...overrides,
});

describe('CompendiumFilterDrawer', () => {
  it('renders nothing when closed', () => {
    render(<CompendiumFilterDrawer {...makeProps({ isOpen: false })} />);
    expect(screen.queryByTestId('compendium-filter-drawer')).not.toBeInTheDocument();
  });

  it('stages numeric minBooks, era, sort, letter, browsing mode, and page size before applying', () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const onResetAll = vi.fn();

    render(<CompendiumFilterDrawer {...makeProps({ onApply, onClose, onResetAll })} />);
    expect(screen.getByTestId('compendium-filter-drawer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pages' })).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('compendium-drawer-min-books-input'), {
      target: { value: '17abc' },
    });
    expect(screen.getByTestId('compendium-drawer-min-books-input')).toHaveValue('17');

    fireEvent.click(screen.getByRole('button', { name: '15+' }));
    expect(screen.getByTestId('compendium-drawer-min-books-input')).toHaveValue('15');

    fireEvent.click(screen.getByRole('radio', { name: 'Name A–Z' }));
    fireEvent.click(screen.getByRole('button', { name: 'J' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }));
    fireEvent.click(screen.getByRole('button', { name: '48' }));

    fireEvent.click(screen.getByTestId('compendium-filter-apply-btn'));
    expect(onApply).toHaveBeenCalledWith({
      eraId: '',
      letter: 'J',
      minBooksInput: '15',
      authorSort: 'name_asc',
      taxonomySort: 'books_desc',
      bibSort: 'popular',
      timelineBucketId: '',
      browseMode: 'load_more',
      pageSize: 48,
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('compendium-filter-reset-btn'));
    expect(onResetAll).toHaveBeenCalledTimes(1);
  });

  it('adapts sections for Timeline, Reading Lists, and Author Bibliography views', () => {
    const { rerender } = render(
      <CompendiumFilterDrawer {...makeProps({ activeTab: 'timeline' })} />
    );
    expect(screen.getByRole('radio', { name: /19th Century/i })).toBeInTheDocument();
    expect(screen.getByTestId('compendium-drawer-min-books-input')).toBeInTheDocument();

    rerender(<CompendiumFilterDrawer {...makeProps({ activeTab: 'reading_lists' })} />);
    expect(screen.getByRole('radio', { name: 'Most Volumes' })).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-drawer-min-books-input')).not.toBeInTheDocument();

    rerender(<CompendiumFilterDrawer {...makeProps({ activeTab: 'genres' })} />);
    expect(screen.getByRole('radio', { name: 'Most Volumes' })).toBeInTheDocument();

    rerender(<CompendiumFilterDrawer {...makeProps({ activeTab: 'languages' })} />);
    expect(screen.getByRole('radio', { name: 'Name A–Z' })).toBeInTheDocument();

    rerender(<CompendiumFilterDrawer {...makeProps({ isAuthorView: true })} />);
    expect(screen.getByRole('radio', { name: 'Newest Added' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument();

    rerender(
      <CompendiumFilterDrawer {...makeProps({ isAuthorView: false, isCollectionView: true })} />
    );
    expect(screen.getByText('Collection Sort')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Newest Added' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument();
  });

  it('exercises Era radio, clear minBooks, Reading Lists sort, Timeline period, and Bibliography sort draft controls', () => {
    const onApply = vi.fn();
    const { rerender } = render(
      <CompendiumFilterDrawer
        {...makeProps({
          selectedEraId: 'victorian',
          minBooksInput: '10',
          onApply,
        })}
      />
    );

    fireEvent.click(screen.getByRole('radio', { name: /19th Century Victorian/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear minimum books' }));
    expect(screen.getByTestId('compendium-drawer-min-books-input')).toHaveValue('');
    fireEvent.click(screen.getByTestId('compendium-filter-apply-btn'));
    expect(onApply).toHaveBeenLastCalledWith(
      expect.objectContaining({ eraId: 'victorian', minBooksInput: '' })
    );

    rerender(
      <CompendiumFilterDrawer {...makeProps({ activeTab: 'timeline', onApply })} />
    );
    fireEvent.click(screen.getByRole('radio', { name: /19th Century/i }));
    fireEvent.click(screen.getByRole('radio', { name: 'All Periods' }));
    fireEvent.click(screen.getByTestId('compendium-filter-apply-btn'));
    expect(onApply).toHaveBeenLastCalledWith(
      expect.objectContaining({ timelineBucketId: '' })
    );

    rerender(
      <CompendiumFilterDrawer {...makeProps({ activeTab: 'reading_lists', onApply })} />
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Name Z–A' }));
    fireEvent.click(screen.getByTestId('compendium-filter-apply-btn'));
    expect(onApply).toHaveBeenLastCalledWith(
      expect.objectContaining({ taxonomySort: 'name_desc' })
    );

    rerender(
      <CompendiumFilterDrawer {...makeProps({ isAuthorView: true, onApply })} />
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Oldest Archive ID' }));
    fireEvent.click(screen.getByTestId('compendium-filter-apply-btn'));
    expect(onApply).toHaveBeenLastCalledWith(
      expect.objectContaining({ bibSort: 'ascending' })
    );
  });

  it('supports Arrow, Home, and End roving keyboard navigation across all radiogroups', () => {
    const onApply = vi.fn();
    const { rerender } = render(
      <CompendiumFilterDrawer {...makeProps({ activeTab: 'authors', onApply })} />
    );

    const eraGroup = screen.getByRole('radiogroup', { name: 'Historical era' });
    fireEvent.keyDown(eraGroup, { key: 'ArrowRight' });
    fireEvent.keyDown(eraGroup, { key: 'ArrowDown' });
    fireEvent.keyDown(eraGroup, { key: 'ArrowLeft' });
    fireEvent.keyDown(eraGroup, { key: 'ArrowUp' });
    fireEvent.keyDown(eraGroup, { key: 'End' });
    fireEvent.keyDown(eraGroup, { key: 'Home' });
    fireEvent.keyDown(eraGroup, { key: 'Tab' });
    const eraRadios = eraGroup.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(eraRadios[0]).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(eraRadios[0]);

    const sortGroup = screen.getByRole('radiogroup', { name: 'Author sort order' });
    fireEvent.keyDown(sortGroup, { key: 'ArrowRight' });
    const sortRadios = sortGroup.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(sortRadios[1]).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(sortRadios[1]);

    rerender(<CompendiumFilterDrawer {...makeProps({ activeTab: 'reading_lists', onApply })} />);
    const dirSortGroup = screen.getByRole('radiogroup', { name: 'Directory sort order' });
    fireEvent.keyDown(dirSortGroup, { key: 'End' });
    const dirRadios = dirSortGroup.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(dirRadios[dirRadios.length - 1]).toHaveAttribute('aria-checked', 'true');

    rerender(<CompendiumFilterDrawer {...makeProps({ activeTab: 'timeline', onApply })} />);
    const periodGroup = screen.getByRole('radiogroup', { name: 'Timeline historical period' });
    fireEvent.keyDown(periodGroup, { key: 'ArrowRight' });
    const periodRadios = periodGroup.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(periodRadios[1]).toHaveAttribute('aria-checked', 'true');

    rerender(<CompendiumFilterDrawer {...makeProps({ isAuthorView: true, onApply })} />);
    const bibGroup = screen.getByRole('radiogroup', { name: 'Bibliography sort order' });
    fireEvent.keyDown(bibGroup, { key: 'ArrowRight' });
    const bibRadios = bibGroup.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(bibRadios[1]).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(bibGroup, { key: 'Home' });
    expect(bibRadios[0]).toHaveAttribute('aria-checked', 'true');
  });
});
