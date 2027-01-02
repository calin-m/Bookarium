import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { DeleteAnnotationModal } from './DeleteAnnotationModal';

describe('DeleteAnnotationModal', () => {
  const mockAnnotation = {
    selectedText: 'Life is what happens when you are busy making other plans.',
    note: 'Inspirational quote',
  };

  it('renders correctly when open with quote text and note preview', () => {
    render(
      <DeleteAnnotationModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        annotation={mockAnnotation}
      />
    );

    expect(screen.getByTestId('delete-single-note-dialog')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveClass('z-[10015]');
    expect(screen.getByTestId('modal-backdrop')).toHaveClass('bg-transparent', 'backdrop-blur-none');
    expect(screen.getByText('Delete Highlight?')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to delete this highlight\?/i)).toBeInTheDocument();
    expect(screen.getByText(/Life is what happens/i)).toBeInTheDocument();
    expect(screen.getByText('Inspirational quote')).toBeInTheDocument();
  });

  it('calls onClose when Cancel button is clicked', () => {
    const handleClose = vi.fn();
    render(
      <DeleteAnnotationModal
        isOpen={true}
        onClose={handleClose}
        onConfirm={vi.fn()}
        annotation={mockAnnotation}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('calls onConfirm when Delete Highlight button is clicked', () => {
    const handleConfirm = vi.fn();
    render(
      <DeleteAnnotationModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={handleConfirm}
        annotation={mockAnnotation}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Delete Highlight/i }));
    expect(handleConfirm).toHaveBeenCalledTimes(1);
  });

  it('supports custom title, headline, description, confirmLabel, and confirmTestId overrides', () => {
    const handleConfirm = vi.fn();
    render(
      <DeleteAnnotationModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={handleConfirm}
        annotation={mockAnnotation}
        title="Custom Delete Title"
        headline="Custom headline confirmation prompt?"
        description="Custom description warning message."
        confirmLabel="Clear Bookmark"
        confirmTestId="custom-confirm-action-btn"
      />
    );

    expect(screen.getByText('Custom Delete Title')).toBeInTheDocument();
    expect(screen.getByText('Custom headline confirmation prompt?')).toBeInTheDocument();
    expect(screen.getByText('Custom description warning message.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('custom-confirm-action-btn'));
    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('custom-confirm-action-btn')).toHaveTextContent('Clear Bookmark');
  });

  it('applies optional reader theme surface tokens and standalone backdrop override when supplied', () => {
    render(
      <DeleteAnnotationModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        annotation={mockAnnotation}
        theme="dark"
        backdropClassName="bg-black/40 backdrop-blur-xs"
      />
    );

    expect(screen.getByTestId('modal-backdrop')).toHaveClass('bg-black/40', 'backdrop-blur-xs');
    expect(screen.getByTestId('delete-single-note-dialog').closest('.rounded-2xl')).toHaveClass('bg-[#161b26]');
  });
});

