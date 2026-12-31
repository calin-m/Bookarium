import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumAcademicCitations } from './CompendiumAcademicCitations';
import type { CatalogBook } from '@/types/book.types';

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Courtship -- Fiction'],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
};

describe('CompendiumAcademicCitations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('switches between MLA/APA/Chicago/BibTeX styles and copies citation with confirmation', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(<CompendiumAcademicCitations book={sampleBook} />);

    expect(screen.getByTestId('dossier-citations')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Academic Citations' })).toBeInTheDocument();
    expect(screen.getByText('MLA Citation')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'BibTeX' }));
    expect(screen.getByText('BIBTEX Citation')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('dossier-copy-citation-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('@book{austen_pg1342'));
    expect(screen.getByText('Copied')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'APA' }));
    expect(screen.getByText('APA Citation')).toBeInTheDocument();
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  });
});
