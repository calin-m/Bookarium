import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ReaderErrorView } from './ReaderErrorView';
import { getReaderTheme } from '@/config/reader-themes';
import { LegalRestrictionError } from '@/hooks/queries/useBookContent';

describe('ReaderErrorView Component', () => {
  it('renders error message and retry button for generic errors', () => {
    const activeTheme = getReaderTheme('light');
    const handleRetry = vi.fn();
    render(<ReaderErrorView activeTheme={activeTheme} onRetry={handleRetry} />);

    const errorMain = screen.getByTestId('reader-error-view');
    expect(errorMain).toBeInTheDocument();
    expect(errorMain).toHaveAttribute('id', 'main-content');
    expect(screen.getByText(/Unable to Load Masterwork Text/i)).toBeInTheDocument();
    expect(screen.getByText(/Bookarium's archive storage/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Return to Library/i })).toHaveAttribute('href', '/');

    const retryBtn = screen.getByRole('button', { name: /Retry Connection/i });
    expect(retryBtn).toBeInTheDocument();
    fireEvent.click(retryBtn);
    expect(handleRetry).toHaveBeenCalledTimes(1);
  });

  it('renders without retry button when onRetry is not provided', () => {
    const activeTheme = getReaderTheme('light');
    render(<ReaderErrorView activeTheme={activeTheme} />);

    expect(screen.queryByRole('button', { name: /Retry Connection/i })).not.toBeInTheDocument();
  });

  it('renders dedicated HTTP 451 legal restriction view when error is LegalRestrictionError', () => {
    const activeTheme = getReaderTheme('light');
    const legalErr = new LegalRestrictionError({
      country: 'GB',
      rule: 'LIFE_70',
      restrictingAuthor: 'George Orwell',
      restrictingDeathYear: 1950,
      publicDomainYear: 2021,
      reason: 'Protected under UK Life + 70 copyright statute.',
    });

    render(<ReaderErrorView activeTheme={activeTheme} error={legalErr} />);

    expect(screen.getByTestId('reader-legal-restriction-view')).toBeInTheDocument();
    expect(screen.getByText(/HTTP 451: Unavailable For Legal Reasons/i)).toBeInTheDocument();
    expect(screen.getByText(/Protected by Copyright in Your Jurisdiction/i)).toBeInTheDocument();
    expect(screen.getByText(/Protected under UK Life \+ 70 copyright statute\./i)).toBeInTheDocument();
    expect(screen.getByText('George Orwell')).toBeInTheDocument();
    expect(screen.getByText(/Projected Public Domain: 2021/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Bookarium enforces strict public domain compliance under the Berne Convention/i)
    ).toBeInTheDocument();

    const returnLink = screen.getByRole('link', { name: /Return to Library/i });
    expect(returnLink).toBeInTheDocument();
    expect(returnLink).toHaveAttribute('href', '/');

    const copyrightLink = screen.getByRole('link', { name: /Learn About Copyright Jurisdictions/i });
    expect(copyrightLink).toBeInTheDocument();
    expect(copyrightLink).toHaveAttribute('href', '/copyright');

    // Should NOT render retry connection button
    expect(screen.queryByRole('button', { name: /Retry Connection/i })).not.toBeInTheDocument();
  });

  it('renders legal restriction view for plain object with isLegalRestriction: true', () => {
    const activeTheme = getReaderTheme('sepia');
    const fakeLegalErr = {
      isLegalRestriction: true,
      details: {
        country: 'FR',
        rule: 'LIFE_70',
      },
    };

    render(<ReaderErrorView activeTheme={activeTheme} error={fakeLegalErr} />);

    expect(screen.getByTestId('reader-legal-restriction-view')).toBeInTheDocument();
    expect(screen.getByText(/Protected under local copyright law in FR\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Return to Library/i })).toBeInTheDocument();
  });

  it('renders authentic bookTitle and bookAuthor in legal restriction view when provided', () => {
    const activeTheme = getReaderTheme('light');
    const legalErr = new LegalRestrictionError({
      country: 'RO',
      rule: 'LIFE_70',
      reason: 'Protected under Romanian copyright law.',
    });

    render(
      <ReaderErrorView
        activeTheme={activeTheme}
        error={legalErr}
        bookTitle="The Silent Barrier"
        bookAuthor="Louis Tracy"
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'The Silent Barrier' })).toBeInTheDocument();
    expect(screen.getByText(/by Louis Tracy/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Protected by Copyright in Your Jurisdiction/i })).toBeInTheDocument();
  });

  it('renders authentic bookTitle and bookAuthor in generic error view when provided', () => {
    const activeTheme = getReaderTheme('light');

    render(
      <ReaderErrorView
        activeTheme={activeTheme}
        bookTitle="The Silent Barrier"
        bookAuthor="Louis Tracy"
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'The Silent Barrier' })).toBeInTheDocument();
    expect(screen.getByText(/by Louis Tracy/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Unable to Load Masterwork Text/i })).toBeInTheDocument();
  });

  it('renders calm archive download view when contentFormat is epub, html_zip, or none', () => {
    const activeTheme = getReaderTheme('light');
    const { rerender } = render(
      <ReaderErrorView
        activeTheme={activeTheme}
        bookId={1342}
        bookTitle="Illustrated Archive"
        bookAuthor="Jane Austen"
        contentFormat="epub"
      />
    );
    expect(screen.getByTestId('reader-format-notice')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Original EPUB Edition' })).toBeInTheDocument();
    expect(screen.getByTestId('reader-format-download-link')).toHaveAttribute(
      'href',
      '/api/books/content?id=1342&type=epub'
    );

    rerender(
      <ReaderErrorView
        activeTheme={activeTheme}
        bookId={1342}
        contentFormat="html_zip"
      />
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Original HTML Archive' })).toBeInTheDocument();
    expect(screen.getByTestId('reader-format-download-link')).toHaveAttribute(
      'href',
      '/api/books/content?id=1342&type=html_zip'
    );

    rerender(
      <ReaderErrorView
        activeTheme={activeTheme}
        bookId={1342}
        contentFormat="none"
      />
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Edition Currently Unavailable' })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('reader-format-download-link')).not.toBeInTheDocument();
  });

  it('renders HTTP 451 legal restriction view ahead of EPUB/HTML archive notice when both are present', () => {
    const activeTheme = getReaderTheme('light');
    render(
      <ReaderErrorView
        activeTheme={activeTheme}
        bookId={4010}
        bookTitle="Restricted Archive Work"
        bookAuthor="Modern Translator"
        contentFormat="epub"
        error={
          new LegalRestrictionError({
            country: 'DE',
            rule: 'LIFE_70',
            restrictingAuthor: 'Modern Translator',
            restrictingDeathYear: 1995,
            publicDomainYear: 2066,
            reason: 'Protected under Life + 70 in DE.',
          })
        }
      />
    );

    expect(screen.getByTestId('reader-legal-restriction-view')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-format-notice')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reader-format-download-link')).not.toBeInTheDocument();
  });
});


