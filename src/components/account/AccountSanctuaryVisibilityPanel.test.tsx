import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AccountSanctuaryVisibilityPanel } from './AccountSanctuaryVisibilityPanel';

describe('AccountSanctuaryVisibilityPanel', () => {
  const baseProps = {
    isEditing: false,
    isPublic: false,
    showInDirectory: false,
    showStreak: true,
    showChallenge: false,
    showSavedBooks: true,
    showCustomShelves: false,
    onToggleIsPublic: vi.fn(),
    onToggleShowInDirectory: vi.fn(),
    onToggleShowStreak: vi.fn(),
    onToggleShowChallenge: vi.fn(),
    onToggleShowSavedBooks: vi.fn(),
    onToggleShowCustomShelves: vi.fn(),
  };

  it('renders View Mode public/private badges and telemetry visibility indicators', () => {
    const { rerender } = render(<AccountSanctuaryVisibilityPanel {...baseProps} />);

    expect(screen.getByTestId('public-profile-status-indicator')).toHaveTextContent(
      'Private Shield'
    );
    expect(screen.getByTestId('visibility-indicator-streak')).toHaveTextContent('Visible');
    expect(screen.getByTestId('visibility-indicator-challenge')).toHaveTextContent('Hidden');
    expect(screen.getByTestId('visibility-indicator-saved_books')).toHaveTextContent('Visible');
    expect(screen.getByTestId('visibility-indicator-custom_shelves')).toHaveTextContent('Hidden');

    rerender(<AccountSanctuaryVisibilityPanel {...baseProps} isPublic={true} />);
    expect(screen.getByTestId('public-profile-status-indicator')).toHaveTextContent(
      'Publicly Visible'
    );
    expect(screen.getByTestId('scholar-directory-status-indicator')).toHaveTextContent('Unlisted');

    rerender(
      <AccountSanctuaryVisibilityPanel {...baseProps} isPublic={true} showInDirectory={true} />
    );
    expect(screen.getByTestId('scholar-directory-status-indicator')).toHaveTextContent('Listed');
  });

  it('toggles public switch, double-opt-in directory switch, and all four granular visibility checkboxes in Edit Mode', () => {
    const onToggleIsPublic = vi.fn();
    const onToggleShowInDirectory = vi.fn();
    const onToggleShowStreak = vi.fn();
    const onToggleShowChallenge = vi.fn();
    const onToggleShowSavedBooks = vi.fn();
    const onToggleShowCustomShelves = vi.fn();

    const { rerender } = render(
      <AccountSanctuaryVisibilityPanel
        {...baseProps}
        isEditing={true}
        onToggleIsPublic={onToggleIsPublic}
        onToggleShowInDirectory={onToggleShowInDirectory}
        onToggleShowStreak={onToggleShowStreak}
        onToggleShowChallenge={onToggleShowChallenge}
        onToggleShowSavedBooks={onToggleShowSavedBooks}
        onToggleShowCustomShelves={onToggleShowCustomShelves}
      />
    );

    expect(
      screen.getByRole('switch', { name: /List in Public Scholar Directory/i })
    ).toBeDisabled();

    fireEvent.click(screen.getByRole('switch', { name: /Enable Public Scholar Profile/i }));
    expect(onToggleIsPublic).toHaveBeenCalledWith(true);

    rerender(
      <AccountSanctuaryVisibilityPanel
        {...baseProps}
        isEditing={true}
        isPublic={true}
        onToggleIsPublic={onToggleIsPublic}
        onToggleShowInDirectory={onToggleShowInDirectory}
        onToggleShowStreak={onToggleShowStreak}
        onToggleShowChallenge={onToggleShowChallenge}
        onToggleShowSavedBooks={onToggleShowSavedBooks}
        onToggleShowCustomShelves={onToggleShowCustomShelves}
      />
    );

    fireEvent.click(screen.getByRole('switch', { name: /List in Public Scholar Directory/i }));
    expect(onToggleShowInDirectory).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByLabelText(/Reading Streak/i));
    expect(onToggleShowStreak).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByLabelText(/Annual Goal/i));
    expect(onToggleShowChallenge).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByLabelText(/Saved Works/i));
    expect(onToggleShowSavedBooks).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByLabelText(/Custom Shelves/i));
    expect(onToggleShowCustomShelves).toHaveBeenCalledWith(true);
  });
});
