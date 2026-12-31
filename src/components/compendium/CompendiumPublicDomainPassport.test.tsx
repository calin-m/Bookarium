import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumPublicDomainPassport } from './CompendiumPublicDomainPassport';
import type { CatalogBook } from '@/types/book.types';

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [{ name: 'Garnett, Constance', birth_year: 1861, death_year: 1946 }],
  subjects: ['Courtship -- Fiction'],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
};

describe('CompendiumPublicDomainPassport', () => {
  it('renders 4-rule grid, anchor year, user region pill, and expands/resets country breakdown', () => {
    const { rerender } = render(
      <CompendiumPublicDomainPassport
        book={sampleBook}
        country="RO"
        isRestricted={false}
      />
    );

    expect(screen.getByTestId('dossier-copyright-passport')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Public Domain Passport' })).toBeInTheDocument();
    expect(screen.getByTestId('dossier-passport-anchor')).toHaveTextContent('1946');
    expect(screen.getByTestId('dossier-passport-user-region')).toHaveTextContent('Your Region:');

    const toggle = screen.getByTestId('dossier-passport-countries-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('dossier-passport-regions-panel')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('dossier-passport-regions-panel')).toHaveTextContent('Romania');
    expect(screen.getByRole('link', { name: /Copyright & Takedown Policy/i })).toHaveAttribute(
      'href',
      '/copyright'
    );

    rerender(
      <CompendiumPublicDomainPassport
        book={{ ...sampleBook, id: 84, title: 'Frankenstein' }}
        country="RO"
        isRestricted={true}
        restrictionReason="Protected under Life+80 in this jurisdiction."
      />
    );

    expect(screen.getByTestId('dossier-passport-countries-toggle')).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    const restrictionBanner = screen.getByText(
      'Protected under Life+80 in this jurisdiction.'
    );
    expect(restrictionBanner).toBeInTheDocument();
    expect(restrictionBanner.className).toContain('sepia:text-amber-300');
  });
});
