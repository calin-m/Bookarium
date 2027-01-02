import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { GutenbergInfoModal } from './GutenbergInfoModal';

describe('GutenbergInfoModal', () => {
  it('renders null when not open', () => {
    const { container } = render(
      <GutenbergInfoModal
        isOpen={false}
        onClose={vi.fn()}
        bookId={1342}
        title="Pride and Prejudice"
        author="Jane Austen"
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders volume metadata, title, and handles close action', () => {
    const handleClose = vi.fn();
    render(
      <GutenbergInfoModal
        isOpen={true}
        onClose={handleClose}
        bookId={1342}
        title="Pride and Prejudice"
        author="Jane Austen"
        theme="sepia"
      />
    );

    expect(screen.getByRole('dialog', { name: 'Pride and Prejudice' })).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('by Jane Austen')).toBeInTheDocument();
    expect(screen.getByText('#1342')).toBeInTheDocument();
    expect(screen.getByText('Public Domain (US) · Regional checks apply')).toBeInTheDocument();
    expect(screen.getByText(/check local copyright laws before redistributing/i)).toBeInTheDocument();
    expect(screen.getByText(/not affiliated with or endorsed by Project Gutenberg \(PGLAF\)/i)).toBeInTheDocument();
    expect(screen.getByText('Archive Source:')).toBeInTheDocument();
    expect(screen.queryByText('Archive Host:')).not.toBeInTheDocument();
    const licenseLink = screen.getByRole('link', { name: /Project Gutenberg™ License/i });
    expect(licenseLink).toHaveAttribute('href', 'https://www.gutenberg.org/policy/license.html');

    const closeBtn = screen.getByLabelText('Close Information Modal');
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalled();
  });

  it('triggers onClose when clicking backdrop', () => {
    const handleClose = vi.fn();
    render(
      <GutenbergInfoModal
        isOpen={true}
        onClose={handleClose}
        bookId={1342}
        title="Pride and Prejudice"
        author="Jane Austen"
      />
    );

    const backdrop = screen.getByTestId('gutenberg-info-modal-backdrop');
    fireEvent.click(backdrop);
    expect(handleClose).toHaveBeenCalled();
  });

  it('renders content advisory banner when subjects indicate mature historical content', () => {
    render(
      <GutenbergInfoModal
        isOpen={true}
        onClose={vi.fn()}
        bookId={9999}
        title="Fanny Hill"
        author="John Cleland"
        subjects={['Erotic literature', 'Fiction']}
      />
    );

    expect(screen.getByTestId('reader-info-content-advisory')).toBeInTheDocument();
    expect(screen.getByText('Historical Content Advisory')).toBeInTheDocument();
    expect(screen.getByText(/Erotic literature/i)).toBeInTheDocument();
  });
});

