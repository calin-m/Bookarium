import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AccountScholarBioField } from './AccountScholarBioField';

describe('AccountScholarBioField', () => {
  it('renders View Mode indicator with empty fallback and source attribution when linked', () => {
    const { rerender } = render(
      <AccountScholarBioField
        isEditing={false}
        bio=""
        bioBookId={null}
        bioBookTitle={null}
        bioBookAuthor={null}
        onBioChange={vi.fn()}
        onClearBioAttribution={vi.fn()}
        onOpenHighlightPicker={vi.fn()}
      />
    );

    expect(screen.getByTestId('scholar-bio-indicator')).toHaveTextContent(
      /No literary motto or scholar bio added yet/i
    );
    expect(screen.queryByTestId('scholar-bio-source-indicator')).not.toBeInTheDocument();

    rerender(
      <AccountScholarBioField
        isEditing={false}
        bio="  It is a truth universally acknowledged.  "
        bioBookId={1342}
        bioBookTitle="Pride and Prejudice"
        bioBookAuthor="Jane Austen"
        onBioChange={vi.fn()}
        onClearBioAttribution={vi.fn()}
        onOpenHighlightPicker={vi.fn()}
      />
    );

    expect(screen.getByTestId('scholar-bio-indicator')).toHaveTextContent(
      'It is a truth universally acknowledged.'
    );
    expect(screen.getByTestId('scholar-bio-source-indicator')).toHaveTextContent(
      /From Pride and Prejudice by Jane Austen/i
    );
  });

  it('renders Edit Mode textarea, counter, picker trigger, and attribution removal action', () => {
    const onBioChange = vi.fn();
    const onClearBioAttribution = vi.fn();
    const onOpenHighlightPicker = vi.fn();

    render(
      <AccountScholarBioField
        isEditing={true}
        bio="Call me Ishmael."
        bioBookId={2701}
        bioBookTitle={null}
        bioBookAuthor={null}
        onBioChange={onBioChange}
        onClearBioAttribution={onClearBioAttribution}
        onOpenHighlightPicker={onOpenHighlightPicker}
      />
    );

    fireEvent.click(screen.getByTestId('pick-highlight-bio-btn'));
    expect(onOpenHighlightPicker).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/Scholar Bio & Literary Motto/i), {
      target: { value: 'Updated motto' },
    });
    expect(onBioChange).toHaveBeenCalledWith('Updated motto');

    expect(screen.getByTestId('scholar-bio-attribution-edit-pill')).toHaveTextContent(
      'Volume #2701'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove highlighted book link' }));
    expect(onClearBioAttribution).toHaveBeenCalledTimes(1);
  });
});
