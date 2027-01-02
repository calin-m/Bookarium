import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { SeasonalChallengesCard } from './SeasonalChallengesCard';

describe('SeasonalChallengesCard', () => {
  beforeEach(() => {
    useBookshelfStore.setState({
      savedBooks: [],
      bookStatuses: {},
    });
    useReaderStore.setState({
      readingProgress: {},
    });
  });

  it('renders the active seasonal anthology, switches season tabs, and links picks to reader/compendium routes', () => {
    render(<SeasonalChallengesCard />);

    expect(screen.getByTestId('seasonal-challenges-card')).toBeInTheDocument();
    expect(screen.getByText('Seasonal Reading Anthologies')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Winter/i }));
    expect(screen.getByText('Gothic Hearth & Midnight Lore')).toBeInTheDocument();
    expect(screen.getByTestId('seasonal-challenge-progress-text')).toHaveTextContent('0 / 3 volumes');

    const pick = screen.getByTestId('seasonal-pick-84');
    expect(pick.querySelector('a[href="/read/84"]')).not.toBeNull();
    expect(pick.querySelector('a[href="/compendium?book=84"]')).not.toBeNull();
  });

  it('shows Seasonal Anthologist badge when 3 matching public-domain volumes are finished', () => {
    useBookshelfStore.setState({
      savedBooks: [
        { id: 84, title: 'Frankenstein', authors: [], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
        { id: 345, title: 'Dracula', authors: [], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
        { id: 43, title: 'Jekyll and Hyde', authors: [], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      ],
      bookStatuses: { 84: 'finished', 345: 'finished', 43: 'finished' },
    });

    render(<SeasonalChallengesCard />);
    fireEvent.click(screen.getByRole('tab', { name: /Winter/i }));

    expect(screen.getByTestId('seasonal-anthologist-badge')).toBeInTheDocument();
    expect(screen.getByTestId('seasonal-challenge-progress-text')).toHaveTextContent('3 / 3 volumes');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('supports ArrowLeft, ArrowRight, Home, and End roving focus across season tabs', () => {
    render(<SeasonalChallengesCard />);

    const tablist = screen.getByRole('tablist', { name: 'Anthology seasons' });
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs).toHaveLength(4);

    tabs[0].focus();
    fireEvent.click(tabs[0]);
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(tabs[1]);

    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(tabs[0]);

    fireEvent.keyDown(tablist, { key: 'End' });
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(tabs[3]);

    fireEvent.keyDown(tablist, { key: 'Home' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(tabs[0]);

    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[0].id);
    fireEvent.keyDown(tablist, { key: 'Tab' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  });
});
