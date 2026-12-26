import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumAuthorLinks } from './CompendiumAuthorLinks';

describe('CompendiumAuthorLinks', () => {
  it('links multiple raw Gutenberg authors without splitting comma names and calls stopPropagation/onNavigate', () => {
    const parentClick = vi.fn();
    const onNavigate = vi.fn();

    render(
      <div onClick={parentClick}>
        <CompendiumAuthorLinks
          authors={[{ name: 'Austen, Jane' }, 'Dickens, Charles']}
          prefix="by "
          suffix=" • 1813"
          onNavigate={onNavigate}
        />
      </div>
    );

    expect(screen.getByText('by')).toBeInTheDocument();
    expect(screen.getByText('• 1813')).toBeInTheDocument();

    const austenLink = screen.getByRole('link', { name: 'Jane Austen' });
    expect(austenLink).toHaveAttribute('href', '/compendium?author=Austen%2C%20Jane');
    expect(screen.getByRole('link', { name: 'Charles Dickens' })).toHaveAttribute(
      'href',
      '/compendium?author=Dickens%2C%20Charles'
    );

    fireEvent.click(austenLink);
    expect(parentClick).not.toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('keeps a single "Last, First" string author intact without comma splitting', () => {
    render(<CompendiumAuthorLinks authors="Shelley, Mary Wollstonecraft" />);

    const link = screen.getByRole('link', { name: 'Mary Wollstonecraft Shelley' });
    expect(link).toHaveAttribute(
      'href',
      '/compendium?author=Shelley%2C%20Mary%20Wollstonecraft'
    );
  });

  it('renders plain text for placeholder authors, empty lists, and offline mode', () => {
    const { rerender } = render(<CompendiumAuthorLinks authors={['Anonymous', 'Unknown']} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Anonymous')).toBeInTheDocument();
    expect(screen.getByText('Unknown')).toBeInTheDocument();

    rerender(<CompendiumAuthorLinks authors={[]} fallbackLabel="Classic Literature" />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Classic Literature')).toBeInTheDocument();

    rerender(<CompendiumAuthorLinks authors={[{ name: 'Austen, Jane' }]} isOffline={true} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Jane Austen')).toBeInTheDocument();
  });
});
